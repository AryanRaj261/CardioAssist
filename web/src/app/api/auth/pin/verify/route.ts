import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import {
  clearPendingPinCookie,
  getPendingPinUser,
  getSessionUser,
  setSessionCookie,
} from "@/lib/session";

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const pending = await getPendingPinUser();
  const active = pending ?? (await getSessionUser());
  if (!active) {
    return NextResponse.json(
      { detail: "Verification session expired. Please sign in again." },
      { status: 401 }
    );
  }
  try {
    const body = await req.json();
    const res = await fetch(`${getApiBaseUrl()}/auth/pin/verify`, {
      method: "POST",
      headers: { ...buildInternalHeaders(active, req), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }
    if (pending) {
      await clearPendingPinCookie();
      await setSessionCookie({ id: data.id, email: data.email, role: data.role });
    }
    return NextResponse.json(data, { status: 200 });
  } catch {
    return NextResponse.json({ detail: "PIN verification service unavailable." }, { status: 502 });
  }
}
