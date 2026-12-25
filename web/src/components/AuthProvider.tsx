"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getKeycloakConfig, getKeycloakInstance } from "@/lib/keycloak";

export type AppRole = "user" | "manager" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  role: AppRole;
  fullName?: string | null;
  keycloakSub?: string | null;
  permissions: string[];
  source: "keycloak" | "local";
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  keycloakConfigured: boolean;
  loginWithKeycloak: (redirectPath?: string) => Promise<void>;
  registerWithKeycloak: () => Promise<void>;
  logout: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
  refreshSession: () => Promise<void>;
  hasRole: (...roles: AppRole[]) => boolean;
  hasPermission: (permission: string) => boolean;
}

const ROLE_PERMISSIONS: Record<AppRole, string[]> = {
  user: ["read:own_profile", "update:own_profile", "create:assessment", "read:own_resources"],
  manager: [
    "read:own_profile",
    "update:own_profile",
    "create:assessment",
    "read:own_resources",
    "view:management_dashboard",
    "view:aggregate_metrics",
    "manage:permitted_records",
  ],
  admin: [
    "read:own_profile",
    "update:own_profile",
    "create:assessment",
    "read:own_resources",
    "view:management_dashboard",
    "view:aggregate_metrics",
    "manage:permitted_records",
    "manage:users",
    "assign:roles",
    "delete:records",
    "manage:guidelines",
  ],
};

function parseRoleFromToken(tokenParsed: Record<string, unknown> | undefined): AppRole {
  const roles = new Set<string>();
  const realm = (tokenParsed?.realm_access as { roles?: string[] } | undefined)?.roles ?? [];
  realm.forEach((r) => roles.add(r.toLowerCase()));
  const aud = process.env.NEXT_PUBLIC_KEYCLOAK_AUDIENCE ?? "cardioassist-api";
  const clientRoles =
    ((tokenParsed?.resource_access as Record<string, { roles?: string[] }> | undefined)?.[aud]
      ?.roles) ?? [];
  clientRoles.forEach((r) => roles.add(r.toLowerCase()));
  if (roles.has("admin")) return "admin";
  if (roles.has("manager")) return "manager";
  return "user";
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  // Access token is kept strictly in React ref memory — NEVER localStorage.
  const tokenRef = useRef<string | null>(null);
  const keycloakConfigured = useMemo(() => Boolean(getKeycloakConfig()), []);
  const initStartedRef = useRef(false);

  const loadLocalSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        return;
      }
      const data = await res.json();
      if (!data?.user) {
        setUser(null);
        return;
      }
      const role: AppRole =
        data.user.role === "admin" || data.user.role === "manager" ? data.user.role : "user";
      setUser({
        id: data.user.id,
        email: data.user.email,
        role,
        permissions: ROLE_PERMISSIONS[role],
        source: "local",
      });
    } catch {
      setUser(null);
    }
  }, []);

  const syncKeycloakUser = useCallback(async (kcToken: string, parsed: Record<string, unknown>) => {
    tokenRef.current = kcToken;
    try {
      const res = await fetch("/api/auth/profile", {
        headers: { Authorization: `Bearer ${kcToken}` },
        cache: "no-store",
      });
      if (res.ok) {
        const p = await res.json();
        const role: AppRole =
          p.role === "admin" || p.role === "manager" ? p.role : "user";
        setUser({
          id: p.id,
          email: p.email,
          fullName: p.full_name ?? null,
          keycloakSub: p.keycloak_sub ?? String(parsed.sub ?? ""),
          role,
          permissions: Array.isArray(p.permissions) ? p.permissions : ROLE_PERMISSIONS[role],
          source: "keycloak",
        });
        return;
      }
    } catch {
      // Fallback to verified in-memory token claims if profile sync temporarily fails.
    }
    const role = parseRoleFromToken(parsed);
    setUser({
      id: String(parsed.sub ?? ""),
      email: String(parsed.email ?? ""),
      fullName: typeof parsed.name === "string" ? parsed.name : null,
      keycloakSub: String(parsed.sub ?? ""),
      role,
      permissions: ROLE_PERMISSIONS[role],
      source: "keycloak",
    });
  }, []);

  useEffect(() => {
    if (initStartedRef.current) return;
    initStartedRef.current = true;

    const kc = getKeycloakInstance();
    if (!kc) {
      void loadLocalSession().finally(() => setLoading(false));
      return;
    }

    kc.init({
      onLoad: "check-sso",
      pkceMethod: "S256",
      checkLoginIframe: false,
      silentCheckSsoRedirectUri: undefined,
    })
      .then(async (authenticated) => {
        if (authenticated && kc.token && kc.tokenParsed) {
          await syncKeycloakUser(kc.token, kc.tokenParsed as Record<string, unknown>);
        } else {
          await loadLocalSession();
        }
      })
      .catch(async () => {
        await loadLocalSession();
      })
      .finally(() => setLoading(false));

    kc.onTokenExpired = () => {
      kc.updateToken(30)
        .then((refreshed) => {
          if (refreshed && kc.token && kc.tokenParsed) {
            void syncKeycloakUser(kc.token, kc.tokenParsed as Record<string, unknown>);
          }
        })
        .catch(() => {
          tokenRef.current = null;
          setUser(null);
        });
    };
  }, [loadLocalSession, syncKeycloakUser]);

  // Periodic background token refresh (Keycloak only).
  useEffect(() => {
    const kc = getKeycloakInstance();
    if (!kc || user?.source !== "keycloak") return;
    const timer = window.setInterval(() => {
      kc.updateToken(45)
        .then((refreshed) => {
          if (refreshed && kc.token) {
            tokenRef.current = kc.token;
          }
        })
        .catch(() => {
          tokenRef.current = null;
          setUser(null);
        });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [user?.source]);

  const loginWithKeycloak = useCallback(async (redirectPath?: string) => {
    const kc = getKeycloakInstance();
    if (!kc) throw new Error("Keycloak is not configured.");
    const redirectUri = `${window.location.origin}${redirectPath ?? "/dashboard"}`;
    await kc.login({ redirectUri });
  }, []);

  const registerWithKeycloak = useCallback(async () => {
    const kc = getKeycloakInstance();
    if (!kc) throw new Error("Keycloak is not configured.");
    await kc.register({ redirectUri: `${window.location.origin}/dashboard` });
  }, []);

  const logout = useCallback(async () => {
    tokenRef.current = null;
    const kc = getKeycloakInstance();
    if (kc && user?.source === "keycloak" && kc.authenticated) {
      setUser(null);
      await kc.logout({ redirectUri: `${window.location.origin}/login` });
      return;
    }
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }, [user?.source]);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const kc = getKeycloakInstance();
    if (!kc || !kc.authenticated) return null;
    try {
      await kc.updateToken(30);
      tokenRef.current = kc.token ?? null;
      return tokenRef.current;
    } catch {
      tokenRef.current = null;
      setUser(null);
      return null;
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const kc = getKeycloakInstance();
    if (kc && kc.authenticated && kc.token && kc.tokenParsed) {
      await syncKeycloakUser(kc.token, kc.tokenParsed as Record<string, unknown>);
      return;
    }
    await loadLocalSession();
  }, [loadLocalSession, syncKeycloakUser]);

  const hasRole = useCallback(
    (...roles: AppRole[]) => (user ? roles.includes(user.role) : false),
    [user]
  );

  const hasPermission = useCallback(
    (perm: string) => (user ? user.permissions.includes(perm) : false),
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      keycloakConfigured,
      loginWithKeycloak,
      registerWithKeycloak,
      logout,
      getAccessToken,
      refreshSession,
      hasRole,
      hasPermission,
    }),
    [
      user,
      loading,
      keycloakConfigured,
      loginWithKeycloak,
      registerWithKeycloak,
      logout,
      getAccessToken,
      refreshSession,
      hasRole,
      hasPermission,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>.");
  }
  return ctx;
}
