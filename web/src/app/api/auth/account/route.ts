import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { clearSessionCookie, getSessionUser } from "@/lib/session";

export async function DELETE(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const res = await fetch(`${getApiBaseUrl()}/auth/account`, {
      method: "DELETE",
      headers: { ...buildInternalHeaders(user, req), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }
    await clearSessionCookie();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ detail: "Unable to delete account." }, { status: 502 });
  }
}
