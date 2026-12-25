import path from "path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

let keycloakOrigin = "";
if (process.env.NEXT_PUBLIC_KEYCLOAK_URL) {
  try {
    keycloakOrigin = new URL(process.env.NEXT_PUBLIC_KEYCLOAK_URL).origin;
  } catch {
    keycloakOrigin = "";
  }
}

const connectOrigins = [
  "'self'",
  "https://accounts.google.com",
  "https://oauth2.googleapis.com",
  "https://www.googleapis.com",
  "https://github.com",
  "https://api.github.com",
  ...(keycloakOrigin ? [keycloakOrigin] : []),
].join(" ");

const scriptSrc = isDev
  ? "'self' 'unsafe-inline' 'unsafe-eval'"
  : "'self' 'unsafe-inline'";

const CSP_HEADER = [
  "default-src 'self'",
  `script-src ${scriptSrc}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  `connect-src ${connectOrigins}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  `form-action 'self' https://accounts.google.com https://github.com${keycloakOrigin ? ` ${keycloakOrigin}` : ""}`,
].join("; ");

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname),
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: CSP_HEADER },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
