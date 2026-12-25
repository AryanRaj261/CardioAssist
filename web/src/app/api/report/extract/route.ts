import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  try {
    const formData = await req.formData();
    const res = await fetch(`${getApiBaseUrl()}/report/extract`, {
      method: "POST",
      headers: buildInternalHeaders(user, req),
      body: formData,
      cache: "no-store",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Report reader unavailable." }, { status: 502 });
  }
}
