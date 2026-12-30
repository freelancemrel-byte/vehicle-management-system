import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, passwordChangeRequired } from "@/lib/auth";
import { numIn, str } from "@/lib/validate";
import { uid, today } from "@/lib/types";

/** POS is available to Secretary and above (everyone except Driver). */
const POS_ROLES = ["Admin", "Secretary", "Department Manager", "Maintenance Incharge", "CEO Office"];

export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!POS_ROLES.includes(me.role))
    return forbidden("POS store is only available to Secretary and above roles.");
  const body = await req.json().catch(() => ({}));
  const rawItems: any[] = Array.isArray(body.items) ? body.items : [];
  if (!rawItems.length) return badRequest("Cart is empty.");
  if (rawItems.length > 100) return badRequest("Too many items in cart.");
  if (numIn(body.discount ?? 0, 0, 10000000) === null || numIn(body.taxPercent ?? 0, 0, 100) === null ||
      numIn(body.amountPaid ?? 0, 0, 10000000) === null)
    return badRequest("Invalid discount, tax or amount paid.");
  if (!["Cash", "Card", "Transfer"].includes(body.paymentMethod || "Cash"))
    return badRequest("Invalid payment method.");
  if (str(body.customerName ?? "", 120) === null || str(body.customerPhone ?? "", 40) === null)
    return badRequest("Customer details too long.");

  // Discount authority by role (prevents free-product abuse at the counter)
  const discountCapPct: Record<string, number> = {
    Secretary: 10, "Maintenance Incharge": 15, "Department Manager": 25,
    "CEO Office": 100, Admin: 100,
  };
  const db = getDb();
  // Idempotency: a retried/double-clicked checkout returns the original sale
  const idempotencyKey = typeof body.idempotencyKey === "string" && body.idempotencyKey.length <= 80
    ? body.idempotencyKey : null;
  if (idempotencyKey) {
    const existing = db.prepare("SELECT * FROM pos_sales WHERE idempotencyKey = ?").get(idempotencyKey) as any;
    if (existing) {
      if (existing.soldById !== me.id)
        return badRequest("Invalid idempotency key.");
      return Response.json({ ok: true, duplicate: true, saleId: existing.id,
        saleNumber: existing.saleNumber, subtotal: existing.subtotal, discount: existing.discount,
        taxAmount: existing.taxAmount, total: existing.total, changeAmount: existing.changeAmount });
    }
  }
  const run = db.transaction((): { status: number; body: any } => {
    // Resolve items by productId or barcode; price always from catalog (server-side)
    const items: any[] = [];
    for (const it of rawItems) {
      const qty = Number(it.qty || 1);
      if (numIn(qty, 0.01, 100000) === null) return { status: 400, body: { error: "Invalid quantity." } };
      if (it.barcode !== undefined && (typeof it.barcode !== "string" || it.barcode.length > 32))
        return { status: 400, body: { error: "Invalid barcode." } };
      const prod = (it.productId
        ? db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(it.productId)
        : db.prepare("SELECT * FROM products WHERE barcode = ? AND active = 1").get(String(it.barcode || ""))) as any;
      if (!prod) return { status: 400, body: { error: `Product not found: ${it.barcode || it.productId || ""}` } };
      if (it.productId && it.barcode && prod.barcode !== it.barcode)
        return { status: 400, body: { error: "Barcode does not match the selected product." } };
      // Fractional quantity only for measurable units (litre/kg/etc.), not pieces
      if (!Number.isInteger(qty) && !/litre|liter|kg|gram|ml/i.test(prod.unit))
        return { status: 400, body: { error: `${prod.name} is sold per ${prod.unit} — quantity must be a whole number.` } };
      const existing = items.find((x) => x.productId === prod.id);
      if (existing) { existing.qty += qty; existing.total = existing.qty * existing.unitPrice; }
      else items.push({ productId: prod.id, name: prod.name, barcode: prod.barcode || "",
        qty, unitPrice: prod.salePrice, total: qty * prod.salePrice, stockQty: prod.stockQty });
    }
    for (const it of items)
      if (it.stockQty < it.qty)
        return { status: 400, body: { error: `Insufficient stock for ${it.name}: available ${it.stockQty}, required ${it.qty}.` } };

    const subtotal = items.reduce((s, i) => s + i.total, 0);
    const discount = Number(body.discount || 0);
    if (discount > subtotal) return { status: 400, body: { error: "Discount cannot exceed subtotal." } };
    const cap = discountCapPct[me.role] ?? 0;
    if (subtotal > 0 && (discount / subtotal) * 100 > cap)
      return { status: 403, body: { error: `Your role (${me.role}) can give maximum ${cap}% discount. Manager approval required for more.` } };
    const taxPercent = Number(body.taxPercent || 0);
    const taxAmount = Math.round((subtotal - discount) * taxPercent) / 100;
    const total = subtotal - discount + taxAmount;
    const amountPaid = Number(body.amountPaid ?? total);
    if (amountPaid < total) return { status: 400, body: { error: `Amount paid (${amountPaid}) is less than total (${total}).` } };
    const method = body.paymentMethod || "Cash";
    if (method !== "Cash" && Math.abs(amountPaid - total) > 0.005)
      return { status: 400, body: { error: "Card/Transfer payment must equal the total exactly (no change)." } };
    if (method === "Cash" && amountPaid > total + 500)
      return { status: 400, body: { error: "Amount paid looks incorrect (change would exceed 500). Please re-check." } };
    const changeAmount = Math.round((amountPaid - total) * 100) / 100;

    const count = (db.prepare("SELECT COUNT(*) AS c FROM pos_sales").get() as any).c;
    const saleNumber = `POS-${today().slice(0, 4)}-${String(count + 1).padStart(4, "0")}`;
    const saleId = uid();
    db.prepare(`INSERT INTO pos_sales (id,saleNumber,customerName,customerPhone,subtotal,discount,taxPercent,
      taxAmount,total,paymentMethod,amountPaid,changeAmount,soldBy,soldById,departmentId,createdAt,status,idempotencyKey)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'Completed', ?)`)
      .run(saleId, saleNumber, String(body.customerName || "Walk-in Customer").trim() || "Walk-in Customer",
        body.customerPhone || null, subtotal, discount, taxPercent, taxAmount, total,
        body.paymentMethod || "Cash", amountPaid, changeAmount, me.name, me.id,
        me.departmentId || null, today(), idempotencyKey);
    for (const it of items) {
      const res = db.prepare("UPDATE products SET stockQty = stockQty - ? WHERE id = ? AND stockQty >= ?")
        .run(it.qty, it.productId, it.qty);
      if (res.changes !== 1) throw new Error("STOCK_RACE");
      db.prepare("INSERT INTO pos_sale_items (id,saleId,productId,name,barcode,qty,unitPrice,total) VALUES (?,?,?,?,?,?,?,?)")
        .run(uid(), saleId, it.productId, it.name, it.barcode, it.qty, it.unitPrice, it.total);
      db.prepare("INSERT INTO stock_movements (id,productId,type,qty,reason,refId,createdBy,createdAt) VALUES (?,?,?,?,?,?,?,?)")
        .run(uid(), it.productId, "OUT", it.qty, `POS sale ${saleNumber}`, saleId, me.name, today());
    }
    return { status: 201, body: { ok: true, saleId, saleNumber, subtotal, discount, taxAmount, total, changeAmount } };
  });
  try {
    const result = run.immediate();
    return Response.json(result.body, { status: result.status });
  } catch (e: any) {
    if (e?.message === "STOCK_RACE")
      return Response.json({ error: "Stock changed concurrently. Please refresh and retry." }, { status: 409 });
    throw e;
  }
}
