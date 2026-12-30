/** Generate a valid EAN-13 barcode (with check digit) from a numeric seed. */
export function generateEan13(seed: number): string {
  const base = String(890100000000 + (seed % 899999999)).padStart(12, "0").slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(base[i]) * (i % 2 ? 3 : 1);
  const check = (10 - (sum % 10)) % 10;
  return base + check;
}
export function isValidBarcode(v: unknown): boolean {
  return typeof v === "string" && /^[A-Za-z0-9-]{4,32}$/.test(v.trim());
}
