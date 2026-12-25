import { timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import {
  clearSessionCookie,
  setPendingPinCookie,
  setSessionCookie,
} from "@/lib/session";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export async function GET(
  req: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  const reqUrl = new URL(req.url);
  const publicUrl = (process.env.APP_PUBLIC_URL ?? reqUrl.origin).replace(/\/$/, "");
  const redirectUri = `${publicUrl}/api/auth/oauth/${provider}/callback`;

  if (provider !== "google" && provider !== "github") {
    return NextResponse.redirect(`${publicUrl}/login?oauth_error=unsupported_provider`);
  }

  const code = reqUrl.searchParams.get("code");
  const state = reqUrl.searchParams.get("state");
  const jar = await cookies();
  const storedState = jar.get("cardioassist_oauth_state")?.value ?? "";
  jar.set("cardioassist_oauth_state", "", { path: "/", maxAge: 0 });

  if (!code || !state || !safeEqual(storedState, `${provider}:${state}`)) {
    return NextResponse.redirect(`${publicUrl}/login?oauth_error=invalid_state`);
  }

  try {
    let verifiedEmail: string | null = null;

    if (provider === "google") {
      const clientId = process.env.GOOGLE_CLIENT_ID ?? "";
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET ?? "";
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) {
        return NextResponse.redirect(`${publicUrl}/login?oauth_error=token_exchange_failed`);
      }
      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return NextResponse.redirect(`${publicUrl}/login?oauth_error=token_missing`);
      }
      const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const userInfo = (await userRes.json()) as { email?: string; email_verified?: boolean };
      if (userInfo.email && userInfo.email_verified !== false) {
        verifiedEmail = userInfo.email;
      }
    } else {
      const clientId = process.env.GITHUB_CLIENT_ID ?? "";
      const clientSecret = process.env.GITHUB_CLIENT_SECRET ?? "";
      const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      });
      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return NextResponse.redirect(`${publicUrl}/login?oauth_error=token_exchange_failed`);
      }
      const emailRes = await fetch("https://api.github.com/user/emails", {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: "application/vnd.github+json",
        },
      });
      const emails = (await emailRes.json()) as Array<{
        email: string;
        primary: boolean;
        verified: boolean;
      }>;
      const primary =
        emails.find((e) => e.primary && e.verified) ?? emails.find((e) => e.verified);
      verifiedEmail = primary?.email ?? null;
    }

    if (!verifiedEmail) {
      return NextResponse.redirect(`${publicUrl}/login?oauth_error=no_verified_email`);
    }

    const apiRes = await fetch(`${getApiBaseUrl()}/auth/oauth-exchange`, {
      method: "POST",
      headers: { ...buildInternalHeaders(null, req), "Content-Type": "application/json" },
      body: JSON.stringify({ email: verifiedEmail, provider }),
      cache: "no-store",
    });
    if (!apiRes.ok) {
      return NextResponse.redirect(`${publicUrl}/login?oauth_error=account_sync_failed`);
    }
    const user = (await apiRes.json()) as {
      id: string;
      email: string;
      role: "user" | "manager" | "admin";
      pin_enabled?: boolean;
    };
    const sessionUser = { id: user.id, email: user.email, role: user.role };
    if (user.pin_enabled) {
      // Hold user in a 5-min pending-PIN state until they pass /verify-pin.
      await clearSessionCookie();
      await setPendingPinCookie(sessionUser);
      return NextResponse.redirect(`${publicUrl}/verify-pin`);
    }
    await setSessionCookie(sessionUser);
    return NextResponse.redirect(`${publicUrl}/verify-pin?setup=1`);
  } catch {
    return NextResponse.redirect(`${publicUrl}/login?oauth_error=oauth_failed`);
  }
}
