import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, isAdmin, badRequest, passwordChangeRequired } from "@/lib/auth";
import { reqStr, str } from "@/lib/validate";

export async function PUT(req: Request) {
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  if (!isAdmin(me)) return forbidden("Only Admin can change organization settings.");
  const o = await req.json();
  if (!reqStr(o.name, 200)) return badRequest("Organization name is required.");
  if (!/^#[0-9a-fA-F]{6}$/.test(o.primaryColor || "")) return badRequest("Brand color must be a hex color like #1877f2.");
  if (o.logoDataUrl) {
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(o.logoDataUrl))
      return badRequest("Logo must be a PNG, JPG or WebP image.");
    if (o.logoDataUrl.length > 700000) return badRequest("Logo image is too large (max ~500 KB).");
  }
  for (const k of ["licenseNumber","registrationNumber","address","phone","email","currency","tagline","taxNumber","website","city","country","invoiceFooter","bankDetails"])
    if (str(o[k] ?? "", 500) === null) return badRequest(`Field ${k} is too long.`);
  getDb().prepare(`UPDATE organization SET name=?,logoDataUrl=?,primaryColor=?,licenseNumber=?,
    registrationNumber=?,address=?,phone=?,email=?,currency=?,tagline=?,taxNumber=?,website=?,
    city=?,country=?,invoiceFooter=?,bankDetails=? WHERE id=1`)
    .run(o.name, o.logoDataUrl || "", o.primaryColor, o.licenseNumber || "", o.registrationNumber || "",
      o.address || "", o.phone || "", o.email || "", o.currency || "KWD", o.tagline || "",
      o.taxNumber || "", o.website || "", o.city || "", o.country || "",
      o.invoiceFooter || "", o.bankDetails || "");
  return Response.json({ ok: true });
}
