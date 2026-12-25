import { buildInternalHeaders } from "./proxy";
import { getSessionUser } from "./session";
import { verifyKeycloakBearerToken, type RbacRole } from "./verifyJwt";

export interface ResolvedAuth {
  role: RbacRole;
  headers: Record<string, string>;
  source: "keycloak" | "cookie";
}

/**
 * Unified auth resolver for Next.js API proxy routes.
 * Accepts EITHER a verified Keycloak RS256 Bearer JWT OR the local HttpOnly session cookie.
 * Always forwards X-Internal-Secret and X-Real-IP to FastAPI.
 */
export async function resolveRequestAuth(req: Request): Promise<ResolvedAuth | null> {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    const verified = await verifyKeycloakBearerToken(token);
    if (!verified) return null;
    return {
      role: verified.role,
      headers: {
        ...buildInternalHeaders(null, req),
        Authorization: `Bearer ${token}`,
      },
      source: "keycloak",
    };
  }

  const user = await getSessionUser();
  if (!user) return null;
  return {
    role: user.role,
    headers: buildInternalHeaders(user, req),
    source: "cookie",
  };
}
