# CardioAssist — Keycloak OIDC & RBAC Setup Guide

CardioAssist supports **Keycloak 26** (OIDC Authorization Code Flow + PKCE `S256`, RS256 JWKS verification, 2FA/TOTP, optional Google SSO) on its real stack: **Next.js 15 + FastAPI + PostgreSQL 16**.

## 1. Roles & Permissions Matrix

| Role | Default? | Permissions | Dashboards |
| :--- | :---: | :--- | :--- |
| **`USER`** | Yes | `read:own_profile`, `update:own_profile`, `create:assessment`, `read:own_resources` | `/dashboard`, `/assess`, `/history`, `/profile` |
| **`MANAGER`** | No | All `USER` permissions + `view:management_dashboard`, `view:aggregate_metrics`, `manage:permitted_records` | Above + `/manager` *(cannot assign `ADMIN`)* |
| **`ADMIN`** | No | All `MANAGER` permissions + `manage:users`, `assign:roles`, `delete:records`, `manage:guidelines` | Above + `/admin` |

Users can **never** self-assign `ADMIN` or `MANAGER`: `PATCH /auth/profile` enforces `extra="forbid"` (returns HTTP `422` if `role` is sent), and role assignment on `PATCH /admin/users/{id}/role` strictly requires an `ADMIN` token verified against JWKS and PostgreSQL.

## 2. Files Added

- Realm import: [keycloak/realm-cardioassist.json](../keycloak/realm-cardioassist.json)
- Docker Compose service: [docker-compose.yml](../docker-compose.yml) (`keycloak`)
- DB migration: [004_keycloak_rbac.sql](../api/app/database/migrations/004_keycloak_rbac.sql) (`keycloak_sub UNIQUE`, `full_name`, `email_verified`, `password_hash` nullable, `role IN ('user','manager','admin')`)
- FastAPI JWT + RBAC: [keycloak.py](../api/app/core/keycloak.py) (`require_auth`, `require_role`, `require_permission`) & [rbac.py](../api/app/routers/rbac.py)
- Next.js client/server auth:
  - [keycloak.ts](../web/src/lib/keycloak.ts) (`keycloak-js` PKCE `S256`, memory-only tokens — zero `localStorage`)
  - [verifyJwt.ts](../web/src/lib/verifyJwt.ts) (`jose` remote JWKS verifier)
  - [AuthProvider.tsx](../web/src/components/AuthProvider.tsx) (auto-refresh, session state, login/register/logout)
  - [ProtectedRoute.tsx](../web/src/components/ProtectedRoute.tsx)
  - Dashboards: `/manager`, `/unauthorized`, enhanced `/admin` (3-role selector), enhanced `/login` & `/signup`

## 3. Quick Start with Docker Compose

```bash
cp .env.example .env
# Set strong passwords/secrets in .env:
#   POSTGRES_PASSWORD, INTERNAL_API_SECRET, SESSION_SECRET, KEYCLOAK_ADMIN_PASSWORD

docker compose up --build
```

Create the `keycloak` schema once if reusing an existing PostgreSQL volume:
```bash
docker compose exec db psql -U cardioassist -d cardioassist -c "CREATE SCHEMA IF NOT EXISTS keycloak;"
docker compose restart keycloak
```

## 4. Keycloak Configuration (Auto-Imported)

The realm file automatically creates:
- **Realm:** `cardioassist`
- **Public PKCE Client:** `cardioassist-web` (`pkce.code.challenge.method = S256`, audience mapper adds `cardioassist-api`)
- **Audience Client:** `cardioassist-api` (`bearerOnly: true`)
- **Roles:** `USER` (default via `default-roles-cardioassist`), `MANAGER`, `ADMIN`
- **Features:** Self-registration, email login, verify email, forgot/reset password, brute-force lockout (5 attempts), strong password policy, TOTP 2FA policy.

### Enabling Optional Google Login
1. In Google Cloud Console, create an OAuth 2.0 Web Client with redirect URI:
   `https://<your-domain>/realms/cardioassist/broker/google/endpoint`
2. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`.
3. In Keycloak Admin Console → **Identity providers → Google**, enable it.

### Enabling Mandatory 2FA (TOTP)
In Keycloak Admin Console → **Authentication → Required actions**, toggle **Configure OTP** to **Default Action** (already enabled in the realm import).

### Creating an Admin User
1. Open Keycloak Admin Console → `cardioassist` realm → **Users → Add user**.
2. Set email/username and mark **Email verified = ON**.
3. Under **Credentials**, set a password.
4. Under **Role mapping → Assign role**, assign `ADMIN` (or `MANAGER`).
5. On first sign-in to CardioAssist, the backend automatically syncs `keycloak_sub` into PostgreSQL with `password_hash = NULL`.

## 5. Production Security Checklist

- Set `AUTH_MODE=keycloak` and `NEXT_PUBLIC_AUTH_MODE=keycloak` in production if disabling local fallback logins.
- Set `KEYCLOAK_HTTP_ENABLED=false` behind HTTPS Caddy/TLS termination (never run `start-dev` in production).
- Set `KEYCLOAK_PUBLIC_URL=https://auth.yourdomain.com`, `KEYCLOAK_ISSUER=https://auth.yourdomain.com/realms/cardioassist`, and `APP_PUBLIC_URL=https://yourdomain.com`.
- Restrict `CORS_ALLOWED_ORIGINS` strictly to your HTTPS origin(s).
- Never put client secrets in `NEXT_PUBLIC_*` environment variables.
