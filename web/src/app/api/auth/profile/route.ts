import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { getApiBaseUrl } from "@/lib/proxy";
import { resolveRequestAuth } from "@/lib/requestAuth";

export async function GET(req: Request) {
  const auth = await resolveRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  const res = await fetch(`${getApiBaseUrl()}/auth/me-profile`, {
    headers: auth.headers,
    cache: "no-store",
  });
  return NextResponse.json(await res.json(), { status: res.status });
}

export async function PATCH(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const auth = await resolveRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  const body = await req.json();
  const res = await fetch(`${getApiBaseUrl()}/auth/profile`, {
    method: "PATCH",
    headers: { ...auth.headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return NextResponse.json(await res.json(), { status: res.status });
}
