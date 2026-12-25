import { NextResponse } from "next/server";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ detail: "Invalid report ID." }, { status: 400 });
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/report/${encodeURIComponent(id)}`, {
      headers: buildInternalHeaders(user, req),
      cache: "no-store",
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Report unavailable." }));
      return NextResponse.json(err, { status: res.status });
    }
    const bytes = await res.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="cardioassist-${id}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ detail: "PDF export unavailable." }, { status: 502 });
  }
}
