import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  if (user.role !== "admin") {
    return NextResponse.json({ detail: "Administrator role required." }, { status: 403 });
  }
  const { id } = await context.params;
  try {
    const body = await req.json();
    const res = await fetch(`${getApiBaseUrl()}/admin/users/${encodeURIComponent(id)}/role`, {
      method: "PATCH",
      headers: { ...buildInternalHeaders(user, req), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Admin service unavailable." }, { status: 502 });
  }
}
