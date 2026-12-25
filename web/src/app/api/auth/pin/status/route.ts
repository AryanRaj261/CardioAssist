import { NextResponse } from "next/server";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getPendingPinUser, getSessionUser } from "@/lib/session";

export async function GET(req: Request) {
  const sessionUser = await getSessionUser();
  const pendingUser = sessionUser ? null : await getPendingPinUser();
  const active = sessionUser ?? pendingUser;

  if (!active) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/auth/pin/status`, {
      headers: buildInternalHeaders(active, req),
      cache: "no-store",
    });
    const data = await res.json();
    return NextResponse.json(
      { ...data, pending_verification: Boolean(pendingUser), role: active.role, email: active.email },
      { status: res.status }
    );
  } catch {
    return NextResponse.json({ detail: "PIN service unavailable." }, { status: 502 });
  }
}
