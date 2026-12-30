import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, passwordChangeRequired } from "@/lib/auth";
import { canManageMasters, deptAllowed, uid } from "@/lib/api-helpers";
export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!canManageMasters(me)) return forbidden();
  const d = await req.json();
  if (!d.name || !d.licenseNumber) return badRequest("Name and licence number are required.");
  if (!deptAllowed(me, d.departmentId)) return forbidden();
  getDb().prepare("INSERT INTO drivers (id,name,licenseNumber,licenseExpiry,phone,departmentId) VALUES (?,?,?,?,?,?)")
    .run(uid(), d.name, d.licenseNumber, d.licenseExpiry, d.phone || "", d.departmentId);
  return Response.json({ ok: true }, { status: 201 });
}
