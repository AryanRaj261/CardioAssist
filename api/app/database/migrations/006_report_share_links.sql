-- Migration 006: Expiring read-only shareable doctor report links (SHA-256 hashed tokens)
CREATE TABLE IF NOT EXISTS report_share_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_report_share_links_owner
    ON report_share_links (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_report_share_links_token_hash
    ON report_share_links (token_hash);
