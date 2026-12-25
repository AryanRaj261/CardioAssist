import { NextResponse } from "next/server";

export async function GET() {
  const googleEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
  const githubEnabled = Boolean(
    process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
  );
  const demoEnabled = Boolean(
    (process.env.ALLOW_DEMO_LOGIN === "true" || process.env.NODE_ENV !== "production") &&
      process.env.DEMO_USER_EMAIL &&
      process.env.DEMO_USER_PASSWORD
  );
  const keycloakEnabled = Boolean(
    (process.env.NEXT_PUBLIC_AUTH_MODE ?? "local") !== "local" &&
      process.env.NEXT_PUBLIC_KEYCLOAK_URL
  );

  return NextResponse.json(
    {
      password: true,
      emailOtp: true,
      magicLink: true,
      google: googleEnabled,
      github: githubEnabled,
      keycloak: keycloakEnabled,
      demo: demoEnabled,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
