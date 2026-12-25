import { NextResponse } from "next/server";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";

export async function GET(req: Request) {
  try {
    const res = await fetch(`${getApiBaseUrl()}/report/sample-pdf`, {
      headers: buildInternalHeaders(null, req),
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({ detail: "Sample PDF unavailable." }, { status: res.status });
    }
    const bytes = await res.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="sample-demo-lab-report.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ detail: "Sample PDF unavailable." }, { status: 502 });
  }
}
