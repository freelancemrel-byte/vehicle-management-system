import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, passwordChangeRequired } from "@/lib/auth";
import { numIn, reqStr, dbError } from "@/lib/validate";
import { generateEan13, isValidBarcode } from "@/lib/barcode";
import { canManageMasters, uid } from "@/lib/api-helpers";
import { today } from "@/lib/types";

export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!canManageMasters(me)) return forbidden();
  const p = await req.json();
  if (!reqStr(p.sku, 60) || !reqStr(p.name, 200)) return badRequest("SKU and product name are required.");
  if (numIn(p.purchasePrice ?? 0, 0, 10000000) === null || numIn(p.salePrice ?? 0, 0, 10000000) === null ||
      numIn(p.stockQty ?? 0, 0, 1000000) === null || numIn(p.minStock ?? 0, 0, 1000000) === null)
    return badRequest("Prices and stock values must be valid non-negative numbers.");
  if (p.barcode && !isValidBarcode(p.barcode)) return badRequest("Invalid barcode format.");
  const db = getDb();
  try {
    const id = uid();
    let barcode = p.barcode ? String(p.barcode).trim() : "";
    if (!barcode) {
      // Auto-generate a unique EAN-13 barcode
      for (let attempt = 0; attempt < 20 && !barcode; attempt++) {
        const candidate = generateEan13(Date.now() % 1000000000 + attempt * 7919);
        if (!db.prepare("SELECT id FROM products WHERE barcode = ?").get(candidate)) barcode = candidate;
      }
    }
    db.prepare(`INSERT INTO products (id,sku,barcode,name,category,unit,purchasePrice,salePrice,stockQty,minStock,supplier,garageId,active)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)`)
      .run(id, p.sku, barcode, p.name, p.category || "General", p.unit || "Piece", Number(p.purchasePrice || 0),
        Number(p.salePrice || 0), Number(p.stockQty || 0), Number(p.minStock || 0), p.supplier || null, p.garageId || null);
    if (Number(p.stockQty || 0) > 0)
      db.prepare("INSERT INTO stock_movements (id,productId,type,qty,reason,createdBy,createdAt) VALUES (?,?,?,?,?,?,?)")
        .run(uid(), id, "IN", Number(p.stockQty), "Opening stock", me.name, today());
  } catch (e: any) { return badRequest(dbError(e)); }
  return Response.json({ ok: true }, { status: 201 });
}

/** Stock in / out / adjustment + price updates */
export async function PATCH(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!canManageMasters(me)) return forbidden();
  const { id, stockDelta, reason, salePrice, purchasePrice, minStock, active } = await req.json();
  const db = getDb();
  const prod = db.prepare("SELECT * FROM products WHERE id = ?").get(id) as any;
  if (!prod) return badRequest("Product not found.");
  if (stockDelta !== undefined) {
    if (numIn(stockDelta, -1000000, 1000000) === null) return badRequest("Invalid stock quantity.");
    const delta = Number(stockDelta);
    if (prod.stockQty + delta < 0) return badRequest("Stock cannot go below zero.");
    db.transaction(() => {
      db.prepare("UPDATE products SET stockQty = stockQty + ? WHERE id = ?").run(delta, id);
      db.prepare("INSERT INTO stock_movements (id,productId,type,qty,reason,createdBy,createdAt) VALUES (?,?,?,?,?,?,?)")
        .run(uid(), id, delta >= 0 ? "IN" : "OUT", Math.abs(delta), reason || "Manual adjustment", me.name, today());
    })();
  }
  if (salePrice !== undefined) db.prepare("UPDATE products SET salePrice = ? WHERE id = ?").run(Number(salePrice), id);
  if (purchasePrice !== undefined) db.prepare("UPDATE products SET purchasePrice = ? WHERE id = ?").run(Number(purchasePrice), id);
  if (minStock !== undefined) db.prepare("UPDATE products SET minStock = ? WHERE id = ?").run(Number(minStock), id);
  if (active !== undefined) db.prepare("UPDATE products SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
  return Response.json({ ok: true });
}
