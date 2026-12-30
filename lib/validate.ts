/** Shared input validation — every API route validates before touching the DB. */
export const isNum = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
export const numIn = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
export const str = (v: unknown, max = 500) =>
  typeof v === "string" && v.length <= max ? v.trim() : null;
export const reqStr = (v: unknown, max = 500) => {
  const s = str(v, max);
  return s && s.length > 0 ? s : null;
};
export const isEmail = (v: unknown) =>
  typeof v === "string" && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const isDate = (v: unknown) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
/** Safe DB error: never leak raw SQLite messages to clients. */
export function dbError(e: any): string {
  const m = String(e?.message || "");
  if (m.includes("UNIQUE constraint")) return "A record with this unique value (SKU/code/plate/email) already exists.";
  if (m.includes("FOREIGN KEY")) return "Referenced record does not exist.";
  if (m.includes("CHECK constraint")) return "Invalid value for one of the fields.";
  return "Could not save. Please check the values and try again.";
}
