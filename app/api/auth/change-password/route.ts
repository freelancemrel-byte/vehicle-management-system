import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, badRequest, setSessionCookie } from "@/lib/auth";

export async function POST(req: Request) {
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const { currentPassword, newPassword } = await req.json().catch(() => ({}));
  if (!newPassword || String(newPassword).length < 8)
    return badRequest("New password must be at least 8 characters.");
  const row = getDb().prepare("SELECT passwordHash FROM users WHERE id = ?").get(me.id) as any;
  if (!bcrypt.compareSync(String(currentPassword || ""), row.passwordHash))
    return badRequest("Current password is incorrect.");
  if (String(newPassword) === String(currentPassword))
    return badRequest("New password must be different from the current password.");
  const db = getDb();
  db.prepare("UPDATE users SET passwordHash = ?, mustChangePassword = 0, tokenVersion = tokenVersion + 1 WHERE id = ?")
    .run(bcrypt.hashSync(String(newPassword), 12), me.id);
  const tv = db.prepare("SELECT tokenVersion FROM users WHERE id = ?").get(me.id) as any;
  await setSessionCookie({ ...me, mustChangePassword: false, tokenVersion: tv.tokenVersion });
  return Response.json({ ok: true });
}
