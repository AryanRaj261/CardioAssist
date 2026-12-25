import type { SessionUser } from "./session";

export function getApiBaseUrl(): string {
  return process.env.API_INTERNAL_URL ?? "http://api:8000";
}

export function buildInternalHeaders(
  user?: SessionUser | null,
  req?: Request
): Record<string, string> {
  const secret = process.env.INTERNAL_API_SECRET ?? "";
  const headers: Record<string, string> = {
    "X-Internal-Secret": secret,
  };
  if (user) {
    headers["X-User-Id"] = user.id;
    headers["X-User-Role"] = user.role;
  }
  const realIp = req?.headers.get("x-real-ip") ?? req?.headers.get("x-forwarded-for");
  if (realIp) {
    headers["X-Real-IP"] = realIp.split(",")[0].trim();
  }
  return headers;
}
