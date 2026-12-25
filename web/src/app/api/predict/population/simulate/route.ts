import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { getApiBaseUrl } from "@/lib/proxy";
import { resolveRequestAuth } from "@/lib/requestAuth";

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const auth = await resolveRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const res = await fetch(`${getApiBaseUrl()}/predict/population/simulate`, {
      method: "POST",
      headers: { ...auth.headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json(
      { detail: "BRFSS population simulation service unavailable." },
      { status: 502 }
    );
  }
}
