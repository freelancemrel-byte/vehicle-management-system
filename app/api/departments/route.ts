import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, isAdmin, passwordChangeRequired } from "@/lib/auth";
import { uid } from "@/lib/api-helpers";
export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!isAdmin(me)) return forbidden("Only Admin can add departments.");
  const d = await req.json();
  if (!d.name) return badRequest("Department name is required.");
  getDb().prepare("INSERT INTO departments (id,name,code) VALUES (?,?,?)")
    .run(uid(), d.name, d.code || d.name.slice(0, 3).toUpperCase());
  return Response.json({ ok: true }, { status: 201 });
}
