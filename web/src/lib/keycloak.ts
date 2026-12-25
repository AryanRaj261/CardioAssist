"use client";

import Keycloak from "keycloak-js";

export interface KeycloakPublicConfig {
  url: string;
  realm: string;
  clientId: string;
}

export function getKeycloakConfig(): KeycloakPublicConfig | null {
  const mode = process.env.NEXT_PUBLIC_AUTH_MODE ?? "local";
  const url = process.env.NEXT_PUBLIC_KEYCLOAK_URL;
  const realm = process.env.NEXT_PUBLIC_KEYCLOAK_REALM ?? "cardioassist";
  const clientId = process.env.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID ?? "cardioassist-web";

  if (mode === "local" || !url) {
    return null;
  }
  return { url, realm, clientId };
}

let singleton: Keycloak | null = null;

/**
 * Return singleton keycloak-js instance configured for Authorization Code Flow + PKCE (S256).
 * Tokens stay strictly inside JS heap memory — never written to localStorage or sessionStorage.
 */
export function getKeycloakInstance(): Keycloak | null {
  if (typeof window === "undefined") return null;
  const cfg = getKeycloakConfig();
  if (!cfg) return null;

  if (!singleton) {
    singleton = new Keycloak({
      url: cfg.url,
      realm: cfg.realm,
      clientId: cfg.clientId,
    });
  }
  return singleton;
}
