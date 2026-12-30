import { NextResponse, type NextRequest } from "next/server";

/** CSRF defence-in-depth: mutating API calls must come from our own origin. */
export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/") && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const origin = req.headers.get("origin");
    if (origin) {
      try {
        if (new URL(origin).host !== req.nextUrl.host)
          return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
      } catch {
        return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
      }
    }
    const type = req.headers.get("content-type") || "";
    if (!type.includes("application/json"))
      return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }
  return NextResponse.next();
}
export const config = { matcher: "/api/:path*" };
