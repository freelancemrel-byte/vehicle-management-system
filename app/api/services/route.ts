import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, passwordChangeRequired } from "@/lib/auth";
import { numIn, reqStr, dbError } from "@/lib/validate";
import { canManageMasters, uid } from "@/lib/api-helpers";
export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!canManageMasters(me)) return forbidden();
  const s = await req.json();
  if (!reqStr(s.code, 60) || !reqStr(s.name, 200)) return badRequest("Service code and name are required.");
  if (numIn(s.price ?? 0, 0, 10000000) === null || numIn(s.durationMinutes ?? 60, 1, 10080) === null)
    return badRequest("Invalid price or duration.");
  try {
    getDb().prepare(`INSERT INTO services_catalog (id,code,name,category,price,durationMinutes,description,active)
      VALUES (?,?,?,?,?,?,?,1)`)
      .run(uid(), s.code, s.name, s.category || "General", Number(s.price || 0),
        Number(s.durationMinutes || 60), s.description || null);
  } catch (e: any) { return badRequest(dbError(e)); }
  return Response.json({ ok: true }, { status: 201 });
}
export async function PATCH(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!canManageMasters(me)) return forbidden();
  const { id, price, active } = await req.json();
  const db = getDb();
  if (price !== undefined) db.prepare("UPDATE services_catalog SET price = ? WHERE id = ?").run(Number(price), id);
  if (active !== undefined) db.prepare("UPDATE services_catalog SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
  return Response.json({ ok: true });
}
