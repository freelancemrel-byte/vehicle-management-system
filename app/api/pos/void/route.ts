import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, passwordChangeRequired } from "@/lib/auth";
import { uid, today } from "@/lib/types";

/** Void a POS sale: Manager/CEO/Admin only, reason required, stock restored atomically. */
export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!["Admin", "Department Manager", "CEO Office"].includes(me.role))
    return forbidden("Only Department Manager, CEO Office or Admin can void a POS sale.");
  const { saleId, reason } = await req.json().catch(() => ({}));
  if (!saleId || !String(reason || "").trim())
    return badRequest("Sale and void reason are required.");
  const db = getDb();
  const run = db.transaction((): { status: number; body: any } => {
    const sale = db.prepare("SELECT * FROM pos_sales WHERE id = ?").get(saleId) as any;
    if (!sale) return { status: 400, body: { error: "Sale not found." } };
    if (me.role === "Department Manager" && sale.departmentId !== me.departmentId)
      return { status: 403, body: { error: "You can only void sales of your department." } };
    const res = db.prepare(
      "UPDATE pos_sales SET status = 'Voided', voidReason = ?, voidedBy = ? WHERE id = ? AND status = 'Completed'"
    ).run(String(reason).slice(0, 500), me.name, saleId);
    if (res.changes !== 1)
      return { status: 409, body: { error: "Sale is already voided." } };
    const items = db.prepare("SELECT * FROM pos_sale_items WHERE saleId = ?").all(saleId) as any[];
    for (const it of items) {
      db.prepare("UPDATE products SET stockQty = stockQty + ? WHERE id = ?").run(it.qty, it.productId);
      db.prepare("INSERT INTO stock_movements (id,productId,type,qty,reason,refId,createdBy,createdAt) VALUES (?,?,?,?,?,?,?,?)")
        .run(uid(), it.productId, "IN", it.qty, `POS void ${sale.saleNumber}: ${String(reason).slice(0, 200)}`, saleId, me.name, today());
    }
    return { status: 200, body: { ok: true } };
  });
  const result = run.immediate();
  return Response.json(result.body, { status: result.status });
}
