import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, isAdmin, passwordChangeRequired } from "@/lib/auth";
import { numIn } from "@/lib/validate";
import { uid, today } from "@/lib/types";

/** Generate invoice/bill for a completed (or approved) service request from its line items. */
export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!["Admin", "Maintenance Incharge", "Secretary", "CEO Office"].includes(me.role)) return forbidden();
  const { requestId, discount = 0, taxPercent = 0 } = await req.json();
  const db = getDb();
  const r = db.prepare("SELECT * FROM service_requests WHERE id = ?").get(requestId) as any;
  if (!r) return badRequest("Service request not found.");
  if (r.status !== "Completed") return badRequest("Invoice can only be generated for a completed service request.");
  if (numIn(discount, 0, 10000000) === null || numIn(taxPercent, 0, 100) === null)
    return badRequest("Invalid discount or tax percent.");
  const existing = db.prepare("SELECT * FROM invoices WHERE requestId = ? AND status != 'Cancelled'").get(requestId) as any;
  if (existing) return badRequest(`Invoice ${existing.invoiceNumber} already exists for this request.`);
  const items = db.prepare("SELECT * FROM request_items WHERE requestId = ?").all(requestId) as any[];
  const subtotal = items.length ? items.reduce((s, i) => s + i.total, 0) : (r.actualCost ?? r.estimatedCost);
  const disc = Number(discount || 0), taxP = Number(taxPercent || 0);
  if (disc > subtotal) return badRequest("Discount cannot exceed the subtotal.");
  const taxAmount = Math.round((subtotal - disc) * taxP) / 100;
  const total = subtotal - disc + taxAmount;
  const count = (db.prepare("SELECT COUNT(*) AS c FROM invoices").get() as any).c;
  const invoiceNumber = `INV-${today().slice(0, 4)}-${String(count + 1).padStart(4, "0")}`;
  try {
    db.prepare(`INSERT INTO invoices (id,invoiceNumber,requestId,departmentId,subtotal,discount,taxPercent,taxAmount,total,status,issuedAt,createdBy)
      VALUES (?,?,?,?,?,?,?,?,?,'Issued',?,?)`)
      .run(uid(), invoiceNumber, requestId, r.departmentId, subtotal, disc, taxP, taxAmount, total, today(), me.name);
  } catch {
    return badRequest("An invoice already exists for this request.");
  }
  return Response.json({ ok: true, invoiceNumber, total }, { status: 201 });
}
export async function PATCH(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!["Admin", "Secretary", "CEO Office"].includes(me.role) && !isAdmin(me)) return forbidden();
  const { id, status } = await req.json();
  if (!["Issued", "Paid", "Cancelled"].includes(status)) return badRequest("Invalid invoice status.");
  const inv = getDb().prepare("SELECT departmentId FROM invoices WHERE id = ?").get(id) as any;
  if (!inv) return badRequest("Invoice not found.");
  if (me.role === "Secretary" && inv.departmentId !== me.departmentId)
    return forbidden("You can only manage invoices of your department.");
  getDb().prepare("UPDATE invoices SET status = ? WHERE id = ?").run(status, id);
  return Response.json({ ok: true });
}
