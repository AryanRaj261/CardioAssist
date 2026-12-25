import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ detail: "Invalid report ID." }, { status: 400 });
  }

  try {
    const body = await req.json().catch(() => ({ ttl_minutes: 60 }));
    const res = await fetch(`${getApiBaseUrl()}/report/${encodeURIComponent(id)}/share`, {
      method: "POST",
      headers: { ...buildInternalHeaders(user, req), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }
    // Always point the returned share URL at the current public origin.
    const origin = (process.env.APP_PUBLIC_URL ?? new URL(req.url).origin).replace(/\/$/, "");
    const rawPath = new URL(String(data.share_url)).pathname;
    return NextResponse.json({ ...data, share_url: `${origin}${rawPath}` }, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Could not create share link." }, { status: 502 });
  }
}
