import { NextResponse } from "next/server";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "manager" && user.role !== "admin") {
    return NextResponse.json({ detail: "Manager or Admin role required." }, { status: 403 });
  }

  try {
    const upstream = await fetch(`${getApiBaseUrl()}/realtime/activity-stream`, {
      headers: {
        ...buildInternalHeaders(user, req),
        Accept: "text/event-stream",
      },
      cache: "no-store",
      signal: req.signal,
    });
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { detail: "Live activity stream unavailable." },
        { status: upstream.status || 502 }
      );
    }

    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch {
    return NextResponse.json({ detail: "Live activity stream unavailable." }, { status: 502 });
  }
}
