import { NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/proxy";
import { resolveRequestAuth } from "@/lib/requestAuth";

export async function GET(req: Request) {
  const auth = await resolveRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  if (auth.role !== "manager" && auth.role !== "admin") {
    return NextResponse.json({ detail: "Manager or Admin role required." }, { status: 403 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/manager/overview`, {
      headers: auth.headers,
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Manager service unavailable." }, { status: 502 });
  }
}
