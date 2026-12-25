import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/documents`, {
      headers: buildInternalHeaders(user, req),
      cache: "no-store",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Document service unavailable." }, { status: 502 });
  }
}

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "admin") {
    return NextResponse.json({ detail: "Administrator role required." }, { status: 403 });
  }
  try {
    const formData = await req.formData();
    const res = await fetch(`${getApiBaseUrl()}/documents`, {
      method: "POST",
      headers: buildInternalHeaders(user, req),
      body: formData,
      cache: "no-store",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Document ingestion unavailable." }, { status: 502 });
  }
}
