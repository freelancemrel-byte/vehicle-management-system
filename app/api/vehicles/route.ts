import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, passwordChangeRequired } from "@/lib/auth";
import { numIn, reqStr, isDate, dbError } from "@/lib/validate";
import { canManageMasters, deptAllowed, uid } from "@/lib/api-helpers";

export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!canManageMasters(me)) return forbidden();
  const v = await req.json();
  if (!reqStr(v.plateNumber, 30) || !reqStr(v.make, 60) || !reqStr(v.model, 60))
    return badRequest("Plate, make and model are required.");
  if (numIn(v.year, 1980, 2100) === null || numIn(v.odometer, 0, 10000000) === null ||
      numIn(v.serviceIntervalKm, 100, 100000) === null || numIn(v.serviceIntervalMonths, 1, 60) === null)
    return badRequest("Invalid year, odometer or service interval.");
  for (const d of [v.insuranceExpiry, v.registrationExpiry, v.lastServiceDate])
    if (d && !isDate(d)) return badRequest("Invalid date format.");
  if (!deptAllowed(me, v.departmentId)) return forbidden("You can only add vehicles in your department.");
  if (v.driverId) {
    const drv = getDb().prepare("SELECT departmentId FROM drivers WHERE id = ?").get(v.driverId) as any;
    if (!drv) return badRequest("Selected driver not found.");
    if (drv.departmentId !== v.departmentId)
      return badRequest("Driver and vehicle must belong to the same department.");
  }
  try {
    getDb().prepare(`INSERT INTO vehicles (id,plateNumber,make,model,year,type,departmentId,driverId,status,odometer,fuelType,
      insuranceExpiry,registrationExpiry,lastServiceDate,lastServiceOdometer,serviceIntervalKm,serviceIntervalMonths)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(uid(), v.plateNumber, v.make, v.model, v.year, v.type, v.departmentId, v.driverId || null, v.status, v.odometer,
        v.fuelType, v.insuranceExpiry, v.registrationExpiry, v.lastServiceDate, v.lastServiceOdometer,
        v.serviceIntervalKm, v.serviceIntervalMonths);
  } catch (e: any) { return badRequest(dbError(e)); }
  return Response.json({ ok: true }, { status: 201 });
}

export async function PATCH(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  const { id, driverId, odometer, status } = await req.json();
  const db = getDb();
  const veh = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(id) as any;
  if (!veh) return badRequest("Vehicle not found.");
  if (!deptAllowed(me, veh.departmentId)) return forbidden();
  if (odometer !== undefined) {
    if (numIn(odometer, 0, 10000000) === null) return badRequest("Invalid odometer value.");
    if (me.role === "Driver") {
      const drv = db.prepare("SELECT id FROM drivers WHERE userId = ?").get(me.id) as any;
      if (!drv || veh.driverId !== drv.id)
        return forbidden("Drivers can only update the odometer of their own assigned vehicle.");
    }
    db.prepare("UPDATE vehicles SET odometer = ? WHERE id = ?").run(Number(odometer), id);
  }
  if (status !== undefined) {
    if (!canManageMasters(me)) return forbidden("Only Admin/Secretary/Maintenance can change vehicle status.");
    if (!["Available", "Out of Service"].includes(status))
      return badRequest("Status can only be set to Available or Out of Service here (Assigned/In Maintenance are automatic).");
    if (veh.status === "In Maintenance")
      return badRequest("Vehicle is in maintenance — complete the service request first.");
    const next = status === "Available" && veh.driverId ? "Assigned" : status;
    db.prepare("UPDATE vehicles SET status = ? WHERE id = ?").run(next, id);
  }
  if (driverId !== undefined) {
    if (!canManageMasters(me)) return forbidden("Only Admin/Secretary/Maintenance can assign drivers.");
    if (driverId) {
      const drv = db.prepare("SELECT departmentId FROM drivers WHERE id = ?").get(driverId) as any;
      if (!drv) return badRequest("Selected driver not found.");
      if (drv.departmentId !== veh.departmentId)
        return badRequest("Driver and vehicle must belong to the same department.");
    }
    const status = veh.status === "In Maintenance" ? veh.status : driverId ? "Assigned" : "Available";
    db.prepare("UPDATE vehicles SET driverId = ?, status = ? WHERE id = ?").run(driverId || null, status, id);
  }
  return Response.json({ ok: true });
}
