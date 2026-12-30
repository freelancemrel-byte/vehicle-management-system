import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { setSessionCookie, badRequest } from "@/lib/auth";

// Simple in-memory login rate limit: 10 attempts / 15 min / email
const attempts = new Map<string, { count: number; resetAt: number }>();

export async function POST(req: Request) {
  const { email, password } = await req.json().catch(() => ({}));
  if (!email || !password) return badRequest("Email and password are required.");
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${ip}:${String(email).toLowerCase()}`;
  const now = Date.now();
  const rec = attempts.get(key);
  if (rec && rec.resetAt > now && rec.count >= 10)
    return Response.json({ error: "Too many login attempts. Try again after 15 minutes." }, { status: 429 });
  if (!rec || rec.resetAt <= now) {
    if (attempts.size > 10000) attempts.clear();
    attempts.set(key, { count: 0, resetAt: now + 15 * 60 * 1000 });
  }

  const user = getDb().prepare("SELECT * FROM users WHERE lower(email) = ?").get(String(email).toLowerCase()) as any;
  // Always run bcrypt (dummy hash if no user) to avoid timing-based user enumeration
  const DUMMY = "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";
  const passwordOk = bcrypt.compareSync(String(password), user?.passwordHash || DUMMY);
  const ok = user && user.active && passwordOk;
  if (!ok) {
    attempts.get(key)!.count++;
    return Response.json({ error: "Invalid email or password." }, { status: 401 });
  }
  attempts.delete(key);
  const session = { id: user.id, name: user.name, email: user.email, role: user.role,
    departmentId: user.departmentId || undefined, tokenVersion: user.tokenVersion ?? 0,
    mustChangePassword: !!user.mustChangePassword };
  await setSessionCookie(session);
  return Response.json({ user: session });
}
