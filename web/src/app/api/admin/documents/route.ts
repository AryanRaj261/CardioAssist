import { NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/proxy";
import { resolveRequestAuth } from "@/lib/requestAuth";

export async function GET(req: Request) {
  const auth = await resolveRequestAuth(req);
  if (!auth) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  if (auth.role !== "admin") {
    return NextResponse.json({ detail: "Administrator role required." }, { status: 403 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/admin/documents`, {
      headers: auth.headers,
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Admin service unavailable." }, { status: 502 });
  }
}
