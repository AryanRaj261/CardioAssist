import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  req: Request,
  context: { params: Promise<{ linkId: string }> }
) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  const { linkId } = await context.params;
  if (!UUID_RE.test(linkId)) {
    return NextResponse.json({ detail: "Invalid share link ID." }, { status: 400 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/report/share/${encodeURIComponent(linkId)}`, {
      method: "DELETE",
      headers: buildInternalHeaders(user, req),
      cache: "no-store",
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Could not revoke share link." }, { status: 502 });
  }
}
