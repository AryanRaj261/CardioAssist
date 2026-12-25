import { NextResponse } from "next/server";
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
    if (verified.role !== "manager" && verified.role !== "admin") {
      return NextResponse.json({ detail: "Manager or Admin role required." }, { status: 403 });
    }
    const res = await fetch(`${getApiBaseUrl()}/manager/overview`, {
      headers: { ...buildInternalHeaders(null, req), Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  if (user.role !== "manager" && user.role !== "admin") {
    return NextResponse.json({ detail: "Manager or Admin role required." }, { status: 403 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/manager/overview`, {
      headers: buildInternalHeaders(user, req),
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Manager service unavailable." }, { status: 502 });
  }
}
