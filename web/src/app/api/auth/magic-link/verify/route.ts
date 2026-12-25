import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { setSessionCookie } from "@/lib/session";

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  try {
    const body = await req.json();
    const res = await fetch(`${getApiBaseUrl()}/auth/magic-link/verify`, {
      method: "POST",
      headers: { ...buildInternalHeaders(null, req), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }
    await setSessionCookie({ id: data.id, email: data.email, role: data.role });
    return NextResponse.json(data, { status: 200 });
  } catch {
    return NextResponse.json({ detail: "Unable to verify magic link." }, { status: 502 });
  }
}
