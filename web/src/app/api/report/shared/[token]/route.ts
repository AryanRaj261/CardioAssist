import { NextResponse } from "next/server";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";

export async function GET(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!token || token.length < 20 || token.length > 256) {
    return NextResponse.json({ detail: "Share link not found." }, { status: 404 });
  }

  try {
    const res = await fetch(
      `${getApiBaseUrl()}/report/shared/${encodeURIComponent(token)}`,
      {
        headers: buildInternalHeaders(null, req),
        cache: "no-store",
      }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Share link unavailable." }));
      return NextResponse.json(err, { status: res.status });
    }
    const bytes = await res.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="cardioassist-shared-report.pdf"',
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch {
    return NextResponse.json({ detail: "Shared report service unavailable." }, { status: 502 });
  }
}
