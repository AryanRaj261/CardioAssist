import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function GET(
  req: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  if (provider !== "google" && provider !== "github") {
    return NextResponse.json({ detail: "Unsupported OAuth provider." }, { status: 404 });
  }

  const publicUrl = (process.env.APP_PUBLIC_URL ?? new URL(req.url).origin).replace(/\/$/, "");
  const redirectUri = `${publicUrl}/api/auth/oauth/${provider}/callback`;
  const state = randomBytes(24).toString("base64url");
  const secure = publicUrl.startsWith("https://");

  const jar = await cookies();
  let authUrl: string;

  if (provider === "google") {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
      return NextResponse.redirect(`${publicUrl}/login?oauth_error=google_not_configured`);
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      prompt: "select_account",
    });
    authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  } else {
    const clientId = process.env.GITHUB_CLIENT_ID;
    if (!clientId || !process.env.GITHUB_CLIENT_SECRET) {
      return NextResponse.redirect(`${publicUrl}/login?oauth_error=github_not_configured`);
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "read:user user:email",
      state,
    });
    authUrl = `https://github.com/login/oauth/authorize?${params.toString()}`;
  }

  jar.set("cardioassist_oauth_state", `${provider}:${state}`, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 600,
  });

  return NextResponse.redirect(authUrl);
}
