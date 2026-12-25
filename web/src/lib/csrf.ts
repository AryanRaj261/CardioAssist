import { NextResponse } from "next/server";

/**
 * Verify same-origin on cookie-authenticated mutation requests (defense-in-depth CSRF check).
 * Rejects mismatched browser Origin headers with 403; allows same-origin requests
 * and non-browser clients that omit Origin.
 */
export function rejectCrossOrigin(req: Request): NextResponse | null {
  const origin = req.headers.get("origin");
  if (!origin) return null;

  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!host) return null;

  try {
    const originHost = new URL(origin).host;
    if (originHost === host) return null;
    const configured = process.env.APP_PUBLIC_URL;
    if (configured && new URL(configured).host === originHost) return null;
  } catch {
    // fall through to 403
  }
  return NextResponse.json({ detail: "Cross-origin request blocked." }, { status: 403 });
}
