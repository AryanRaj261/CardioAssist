import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

export type RbacRole = "user" | "manager" | "admin";

export interface VerifiedJwtUser {
  sub: string;
  email: string;
  name?: string;
  emailVerified: boolean;
  role: RbacRole;
  claims: JWTPayload;
}

let jwksCache: { url: string; getter: ReturnType<typeof createRemoteJWKSet> } | null = null;

function getJwks(url: string) {
  if (!jwksCache || jwksCache.url !== url) {
    jwksCache = { url, getter: createRemoteJWKSet(new URL(url)) };
  }
  return jwksCache.getter;
}

function extractRole(claims: JWTPayload, audience: string): RbacRole {
  const roles = new Set<string>();
  const realmAccess = claims.realm_access as { roles?: string[] } | undefined;
  realmAccess?.roles?.forEach((r) => roles.add(r.toLowerCase()));

  const resourceAccess = claims.resource_access as
    | Record<string, { roles?: string[] }>
    | undefined;
  resourceAccess?.[audience]?.roles?.forEach((r) => roles.add(r.toLowerCase()));

  if (roles.has("admin")) return "admin";
  if (roles.has("manager")) return "manager";
  return "user";
}

/**
 * Verify a Keycloak RS256 Bearer JWT using `jose` against Keycloak's JWKS endpoint.
 * Validates cryptographic signature, issuer, audience, and expiration.
 */
export async function verifyKeycloakBearerToken(
  token: string
): Promise<VerifiedJwtUser | null> {
  const issuer = process.env.KEYCLOAK_ISSUER ?? "";
  const audience = process.env.KEYCLOAK_AUDIENCE ?? "cardioassist-api";
  const jwksUrl =
    process.env.KEYCLOAK_JWKS_URL ||
    (issuer ? `${issuer.replace(/\/$/, "")}/protocol/openid-connect/certs` : "");

  if (!issuer || !jwksUrl || !token) return null;

  try {
    const { payload } = await jwtVerify(token, getJwks(jwksUrl), {
      issuer,
      audience,
      algorithms: ["RS256"],
    });
    const sub = payload.sub;
    const email = typeof payload.email === "string" ? payload.email : null;
    if (!sub || !email) return null;

    return {
      sub,
      email: email.toLowerCase(),
      name: typeof payload.name === "string" ? payload.name : undefined,
      emailVerified: Boolean(payload.email_verified),
      role: extractRole(payload, audience),
      claims: payload,
    };
  } catch {
    return null;
  }
}
