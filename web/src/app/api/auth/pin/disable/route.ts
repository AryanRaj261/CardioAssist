import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

export async function DELETE(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const res = await fetch(`${getApiBaseUrl()}/auth/pin`, {
      method: "DELETE",
      headers: { ...buildInternalHeaders(user, req), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Unable to disable Verification PIN." }, { status: 502 });
  }
}
