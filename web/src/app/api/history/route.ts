import { NextResponse } from "next/server";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/history`, {
      headers: buildInternalHeaders(user, req),
      cache: "no-store",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ detail: "History service unavailable." }, { status: 502 });
  }
}
