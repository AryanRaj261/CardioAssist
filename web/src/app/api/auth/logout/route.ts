import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { clearSessionCookie } from "@/lib/session";

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
