import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, isAdmin, passwordChangeRequired } from "@/lib/auth";
import { isEmail, reqStr, dbError } from "@/lib/validate";
import { uid } from "@/lib/api-helpers";
const ROLES = ["Admin","Driver","Secretary","Department Manager","Maintenance Incharge","CEO Office"];
export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!isAdmin(me)) return forbidden("Only Admin can create users.");
  const u = await req.json();
  if (!reqStr(u.name, 120) || !isEmail(u.email) || !ROLES.includes(u.role))
    return badRequest("Valid name, email and role are required.");
  if (["Driver", "Secretary", "Department Manager"].includes(u.role) && !u.departmentId)
    return badRequest("Department is required for Driver, Secretary and Department Manager roles.");
  const password = u.password || "ChangeMe@123";
  if (String(password).length < 8) return badRequest("Password must be at least 8 characters.");
  try {
    getDb().prepare("INSERT INTO users (id,name,email,passwordHash,role,departmentId,phone,active,mustChangePassword) VALUES (?,?,?,?,?,?,?,1,1)")
      .run(uid(), u.name, u.email, bcrypt.hashSync(String(password), 12), u.role, u.departmentId || null, u.phone || null);
  } catch (e: any) { return badRequest(dbError(e)); }
  return Response.json({ ok: true }, { status: 201 });
}
export async function PATCH(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!isAdmin(me)) return forbidden("Only Admin can manage users.");
  const { id, active, role, departmentId } = await req.json();
  const db = getDb();
  if (role && !ROLES.includes(role)) return badRequest("Invalid role.");
  if (id === me.id && (active === false || (role && role !== "Admin")))
    return badRequest("You cannot deactivate or demote your own admin account.");
  const target = db.prepare("SELECT role, active FROM users WHERE id = ?").get(id) as any;
  if (!target) return badRequest("User not found.");
  if (target.role === "Admin" && (active === false || (role && role !== "Admin"))) {
    const admins = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='Admin' AND active=1").get() as any).c;
    if (admins <= 1) return badRequest("Cannot remove the last active admin.");
  }
  if (active === false) db.prepare("UPDATE users SET tokenVersion = tokenVersion + 1 WHERE id = ?").run(id);
  if (active !== undefined) db.prepare("UPDATE users SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
  if (role) db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, id);
  if (departmentId !== undefined) db.prepare("UPDATE users SET departmentId = ? WHERE id = ?").run(departmentId || null, id);
  return Response.json({ ok: true });
}
