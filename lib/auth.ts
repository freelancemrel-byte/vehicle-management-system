import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { getDb } from "./db";
import type { Role } from "./types";

export interface SessionUser {
  id: string; name: string; email: string; role: Role; departmentId?: string;
  mustChangePassword?: boolean; tokenVersion?: number;
}

const SECRET = (() => {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 32 && !s.includes("change-this")) return s;
  // No valid JWT_SECRET: generate one and persist it next to the database so the
  // app always starts and sessions survive restarts. Setting JWT_SECRET in .env
  // is still recommended for production.
  try {
    const fs = require("fs"); const path = require("path");
    const crypto = require("crypto");
    const dir = path.dirname(process.env.DATABASE_PATH ||
      path.join(process.cwd(), "data", "vms.db"));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, ".jwt-secret");
    if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
    const generated = crypto.randomBytes(48).toString("hex");
    fs.writeFileSync(file, generated, { mode: 0o600 });
    console.warn("[VMS] JWT_SECRET not set - generated and saved to data/.jwt-secret. " +
      "Set JWT_SECRET in .env for production.");
    return generated;
  } catch {
    return "dev-only-secret-not-for-production-change-me";
  }
})();
export const COOKIE = "vms_session";

export function signSession(user: SessionUser): string {
  return jwt.sign(user, SECRET, { expiresIn: "12h" });
}

export async function setSessionCookie(user: SessionUser) {
  const store = await cookies();
  store.set(COOKIE, signSession(user), {
    httpOnly: true, sameSite: "lax", path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 12,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const payload = jwt.verify(token, SECRET) as SessionUser;
    // Re-check user still exists and is active (revocation on deactivate)
    const row = getDb().prepare("SELECT id,name,email,role,departmentId,active,tokenVersion,mustChangePassword FROM users WHERE id = ?").get(payload.id) as any;
    if (!row || !row.active) return null;
    if ((payload.tokenVersion ?? 0) !== (row.tokenVersion ?? 0)) return null; // revoked (password change / forced logout)
    return { id: row.id, name: row.name, email: row.email, role: row.role,
      departmentId: row.departmentId || undefined, mustChangePassword: !!row.mustChangePassword,
      tokenVersion: row.tokenVersion ?? 0 };
  } catch {
    return null;
  }
}

export function unauthorized() {
  return Response.json({ error: "Unauthorized. Please login." }, { status: 401 });
}
export function forbidden(msg = "You do not have permission for this action.") {
  return Response.json({ error: msg }, { status: 403 });
}
export function badRequest(msg: string) {
  return Response.json({ error: msg }, { status: 400 });
}

// Role helpers
export const isAdmin = (u: SessionUser) => u.role === "Admin";
export const canManageMasters = (u: SessionUser) =>
  ["Admin", "Secretary", "Maintenance Incharge"].includes(u.role);
export const canSeeAllDepartments = (u: SessionUser) =>
  ["Admin", "Maintenance Incharge", "CEO Office"].includes(u.role);


/** Block state-changing actions until the seeded/default password is changed. */
export function passwordChangeRequired(u: SessionUser) {
  return u.mustChangePassword
    ? Response.json({ error: "Please change your default password first.", code: "MUST_CHANGE_PASSWORD" }, { status: 403 })
    : null;
}
