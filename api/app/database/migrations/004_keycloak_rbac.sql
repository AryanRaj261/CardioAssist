-- Migration 004: Keycloak OIDC profile sync & ADMIN / MANAGER / USER RBAC
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS keycloak_sub TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Keycloak-only users must not store passwords in PostgreSQL.
ALTER TABLE users
  ALTER COLUMN password_hash DROP NOT NULL;

-- Expand RBAC role constraint to include 'manager'.
ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS ck_users_role_valid;

ALTER TABLE users
  ADD CONSTRAINT ck_users_role_valid CHECK (role IN ('user', 'manager', 'admin'));

CREATE INDEX IF NOT EXISTS idx_users_keycloak_sub
  ON users (keycloak_sub);
