export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getDb } = await import("./lib/db");
    getDb(); // create tables + seed demo data on first run
    console.log("[VMS] Database initialized.");
  }
}
