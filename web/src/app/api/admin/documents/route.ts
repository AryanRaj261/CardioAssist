import { NextResponse } from "next/server";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  if (user.role !== "admin") {
    return NextResponse.json({ detail: "Administrator role required." }, { status: 403 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/admin/documents`, {
      headers: buildInternalHeaders(user, req),
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Admin service unavailable." }, { status: 502 });
  }
}
