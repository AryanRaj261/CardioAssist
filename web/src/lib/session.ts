import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "cardioassist_session";

export interface SessionUser {
  id: string;
  email: string;
  role: "user" | "manager" | "admin";
  exp: number;
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be set (minimum 16 characters).");
  }
  return secret;
}

export function signSession(user: Omit<SessionUser, "exp">): string {
  const payload: SessionUser = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expected = createHmac("sha256", getSessionSecret()).update(encoded).digest();
    const actual = Buffer.from(sig, "base64url");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionUser;
    if (!parsed.id || !parsed.email || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE_NAME)?.value);
}

function shouldUseSecureCookie(): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  return (process.env.APP_PUBLIC_URL ?? "").startsWith("https://");
}

export async function setSessionCookie(user: Omit<SessionUser, "exp">): Promise<void> {
  const token = signSession(user);
  const jar = await cookies();
  jar.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    maxAge: 0,
  });
}

export const PENDING_PIN_COOKIE_NAME = "cardioassist_pending_pin";

export function signPendingPin(user: Omit<SessionUser, "exp">): string {
  const payload = {
    ...user,
    purpose: "pending_pin",
    exp: Math.floor(Date.now() / 1000) + 60 * 5, // 5 min TTL
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export async function setPendingPinCookie(user: Omit<SessionUser, "exp">): Promise<void> {
  const token = signPendingPin(user);
  const jar = await cookies();
  jar.set(PENDING_PIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    maxAge: 60 * 5,
  });
}

export async function getPendingPinUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(PENDING_PIN_COOKIE_NAME)?.value;
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expected = createHmac("sha256", getSessionSecret()).update(encoded).digest();
    const actual = Buffer.from(sig, "base64url");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      return null;
    }
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionUser & { purpose?: string };
    if (
      parsed.purpose !== "pending_pin" ||
      !parsed.id ||
      !parsed.email ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { id: parsed.id, email: parsed.email, role: parsed.role, exp: parsed.exp };
  } catch {
    return null;
  }
}

export async function clearPendingPinCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(PENDING_PIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    maxAge: 0,
  });
}
