import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, passwordChangeRequired } from "@/lib/auth";
import { reqStr, str, numIn } from "@/lib/validate";
import { deptAllowed, uid } from "@/lib/api-helpers";
import { today } from "@/lib/types";

export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  const r = await req.json();
  if (!r.vehicleId || !reqStr(r.title, 200)) return badRequest("Vehicle and title are required.");
  if (str(r.description ?? "", 2000) === null) return badRequest("Description is too long.");
  if (r.odometer !== undefined && numIn(r.odometer, 0, 10000000) === null)
    return badRequest("Invalid odometer value.");
  const db = getDb();
  const veh = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(r.vehicleId) as any;
  if (!veh) return badRequest("Vehicle not found.");
  if (!deptAllowed(me, veh.departmentId))
    return forbidden("You can only raise requests for your department vehicles.");
  if (me.role === "Driver") {
    const drv = db.prepare("SELECT id FROM drivers WHERE userId = ?").get(me.id) as any;
    if (!drv || veh.driverId !== drv.id)
      return forbidden("Drivers can only raise requests for their own assigned vehicle.");
  }
  // Validate + price line items from catalog (server-side, never trust client prices)
  const rawItems: any[] = Array.isArray(r.items) ? r.items : [];
  if (rawItems.length > 100) return badRequest("Too many line items (max 100).");
  const items: any[] = [];
  for (const it of rawItems) {
    const qty = Number(it.qty || 1);
    if (numIn(qty, 0.01, 100000) === null) return badRequest("Item quantity is invalid.");
    if (it.itemType === "Product") {
      const prod = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(it.refId) as any;
      if (!prod) return badRequest("Selected product not found.");
      items.push({ itemType: "Product", refId: prod.id, name: prod.name, qty, unitPrice: prod.salePrice, total: qty * prod.salePrice });
    } else {
      const svc = db.prepare("SELECT * FROM services_catalog WHERE id = ? AND active = 1").get(it.refId) as any;
      if (!svc) return badRequest("Selected service not found.");
      items.push({ itemType: "Service", refId: svc.id, name: svc.name, qty, unitPrice: svc.price, total: qty * svc.price });
    }
  }
  const itemsTotal = items.reduce((s, i) => s + i.total, 0);
  let requestNumber = "";
  const history = [{ stage: "Raised", actorName: me.name, role: me.role, action: "Raised", at: today() }];
  const requestId = uid();
  db.transaction(() => {
    const count = (db.prepare("SELECT COUNT(*) AS c FROM service_requests").get() as any).c;
    requestNumber = `SR-${today().slice(0, 4)}-${String(count + 1).padStart(4, "0")}`;
    db.prepare(`INSERT INTO service_requests (id,requestNumber,vehicleId,departmentId,raisedById,raisedByName,title,description,
      category,priority,estimatedCost,odometer,status,createdAt,history) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(requestId, requestNumber, r.vehicleId, veh.departmentId, me.id, me.name, r.title, r.description || "",
        r.category || "Periodic Maintenance", r.priority || "Normal",
        items.length ? itemsTotal : Number(r.estimatedCost || 0),
        Number(r.odometer || veh.odometer), "Pending Department Manager", today(), JSON.stringify(history));
    for (const it of items)
      db.prepare("INSERT INTO request_items (id,requestId,itemType,refId,name,qty,unitPrice,total) VALUES (?,?,?,?,?,?,?,?)")
        .run(uid(), requestId, it.itemType, it.refId, it.name, it.qty, it.unitPrice, it.total);
  }).immediate();
  return Response.json({ ok: true, requestNumber }, { status: 201 });
}
