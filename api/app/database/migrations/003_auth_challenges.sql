-- Migration 003: Passwordless auth challenges (6-digit email OTP & magic links)
CREATE TABLE IF NOT EXISTS auth_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('email_otp', 'magic_link')),
    token_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_challenges_email_purpose
    ON auth_challenges (email, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_challenges_token_hash
    ON auth_challenges (token_hash);
