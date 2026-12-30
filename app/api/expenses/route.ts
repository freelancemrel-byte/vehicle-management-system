import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, passwordChangeRequired } from "@/lib/auth";
import { numIn, isDate, str } from "@/lib/validate";
import { deptAllowed, uid } from "@/lib/api-helpers";

export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  const e = await req.json();
  if (!e.vehicleId || numIn(e.amount, 0.01, 10000000) === null)
    return badRequest("Vehicle and a valid positive amount are required.");
  if (!isDate(e.date)) return badRequest("Valid date is required.");
  if (str(e.description ?? "", 500) === null || str(e.vendor ?? "", 200) === null)
    return badRequest("Description/vendor too long.");
  const veh = getDb().prepare("SELECT departmentId FROM vehicles WHERE id = ?").get(e.vehicleId) as any;
  if (!veh) return badRequest("Vehicle not found.");
  if (!deptAllowed(me, veh.departmentId)) return forbidden("You can only record expenses for your department vehicles.");
  if (e.garageId && !getDb().prepare("SELECT id FROM garages WHERE id = ?").get(e.garageId))
    return badRequest("Selected garage not found.");
  getDb().prepare(`INSERT INTO expenses (id,vehicleId,departmentId,date,category,description,amount,vendor,garageId,odometer,recordedBy)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(uid(), e.vehicleId, veh.departmentId, e.date, e.category, e.description || "", Number(e.amount),
      e.vendor || null, e.garageId || null, e.odometer ?? null, me.name);
  return Response.json({ ok: true }, { status: 201 });
}
