import { getDb } from "@/lib/db";
export async function GET() {
  try {
    const db = getDb();
    const users = (db.prepare("SELECT COUNT(*) c FROM users").get() as any).c;
    const vehicles = (db.prepare("SELECT COUNT(*) c FROM vehicles").get() as any).c;
    return Response.json({ ok: true, database: "initialized", users, vehicles });
  } catch (e: any) {
    return Response.json({ ok: false, error: e?.message }, { status: 500 });
  }
}
