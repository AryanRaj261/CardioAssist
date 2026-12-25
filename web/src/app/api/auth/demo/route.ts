import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { setSessionCookie } from "@/lib/session";

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;

  const allowed =
    process.env.ALLOW_DEMO_LOGIN === "true" || process.env.NODE_ENV !== "production";
  if (!allowed) {
    return NextResponse.json(
      { detail: "Demo login is disabled in production." },
      { status: 403 }
    );
  }

  const demoEmail = process.env.DEMO_USER_EMAIL;
  const demoPassword = process.env.DEMO_USER_PASSWORD;
  if (!demoEmail || !demoPassword) {
    return NextResponse.json(
      { detail: "Demo login credentials are not configured in environment." },
      { status: 503 }
    );
  }

  try {
    const res = await fetch(`${getApiBaseUrl()}/auth/login`, {
      method: "POST",
      headers: { ...buildInternalHeaders(null, req), "Content-Type": "application/json" },
      body: JSON.stringify({ email: demoEmail, password: demoPassword }),
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(
        { detail: "Demo account is not provisioned yet. Please sign up with email." },
        { status: res.status }
      );
    }
    await setSessionCookie({ id: data.id, email: data.email, role: data.role });
    return NextResponse.json(data, { status: 200 });
  } catch {
    return NextResponse.json({ detail: "Auth service unavailable." }, { status: 502 });
  }
}
