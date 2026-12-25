import { NextResponse } from "next/server";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";

export async function GET(req: Request) {
  try {
    const res = await fetch(`${getApiBaseUrl()}/metrics`, {
      headers: buildInternalHeaders(null, req),
      cache: "no-store",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Metrics unavailable." }, { status: 502 });
  }
}
