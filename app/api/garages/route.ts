import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, passwordChangeRequired } from "@/lib/auth";
import { canManageMasters, uid } from "@/lib/api-helpers";
export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!canManageMasters(me)) return forbidden();
  const g = await req.json();
  if (!g.name) return badRequest("Workshop/garage name is required.");
  getDb().prepare("INSERT INTO garages (id,name,type,address,contactPerson,phone,email,specialties,active) VALUES (?,?,?,?,?,?,?,?,1)")
    .run(uid(), g.name, g.type, g.address || "", g.contactPerson || "", g.phone || "", g.email || null, g.specialties || "");
  return Response.json({ ok: true }, { status: 201 });
}
