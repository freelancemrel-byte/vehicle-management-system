import { getSessionUser, unauthorized } from "@/lib/auth";
import { loadDataForUser } from "@/lib/data";
export async function GET() {
  try {
    const me = await getSessionUser();
    if (!me) return unauthorized();
    return Response.json({ user: me, data: loadDataForUser(me) });
  } catch (e: any) {
    console.error("[VMS] bootstrap error:", e);
    return Response.json({ error: "Server error: " + (e?.message || "unknown") }, { status: 500 });
  }
}
