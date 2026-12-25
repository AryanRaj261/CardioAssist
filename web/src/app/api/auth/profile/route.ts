import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";
import { verifyKeycloakBearerToken } from "@/lib/verifyJwt";

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    const verified = await verifyKeycloakBearerToken(token);
    if (!verified) {
      return NextResponse.json({ detail: "Invalid or expired access token." }, { status: 401 });
    }
    const res = await fetch(`${getApiBaseUrl()}/auth/me-profile`, {
      headers: { ...buildInternalHeaders(null, req), Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  const res = await fetch(`${getApiBaseUrl()}/auth/me-profile`, {
    headers: buildInternalHeaders(user, req),
    cache: "no-store",
  });
  return NextResponse.json(await res.json(), { status: res.status });
}

export async function PATCH(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const body = await req.json();

  const authHeader = req.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    const verified = await verifyKeycloakBearerToken(token);
    if (!verified) {
      return NextResponse.json({ detail: "Invalid or expired access token." }, { status: 401 });
    }
    const res = await fetch(`${getApiBaseUrl()}/auth/profile`, {
      method: "PATCH",
      headers: {
        ...buildInternalHeaders(null, req),
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  const res = await fetch(`${getApiBaseUrl()}/auth/profile`, {
    method: "PATCH",
    headers: { ...buildInternalHeaders(user, req), "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return NextResponse.json(await res.json(), { status: res.status });
}
