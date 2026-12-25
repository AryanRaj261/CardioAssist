import { NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/proxy";
import { resolveRequestAuth } from "@/lib/requestAuth";

export async function GET(req: Request) {
  const auth = await resolveRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/report/shares`, {
      headers: auth.headers,
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Share link service unavailable." }, { status: 502 });
  }
}
