-- ============================================================================
-- CluckSense Migration 003: Account Governance, Rotating Sessions & Audit Logs
--
-- Security & Policy Invariants:
--   1. `farms.managers_can_create_staff` defaults to FALSE (only super_admin
--      may enable it; during the pilot only researchers create accounts).
--   2. Accounts are disabled (`users.active = FALSE`), not casually deleted,
--      except for explicit super_admin withdrawal data deletion.
--   3. New/reset accounts receive a generated temporary password and must
--      change it on first login (`must_change_password = TRUE`).
--   4. Accounts lock for 15 minutes after 5 consecutive failed sign-ins
--      (`failed_login_attempts`, `locked_until`).
--   5. `refresh_tokens` stores SHA-256 hashes of rotating httpOnly cookies
--      (up to 7 days for staff/managers, max 12 hours for super_admin).
--   6. `audit_logs` records account & farm administration actions (visible
--      only to super_admin).
--   7. Row Level Security enabled on EVERY new table with NO public policies.
-- ============================================================================

-- 1. Farm permission flag for manager staff creation (default FALSE)
ALTER TABLE farms
  ADD COLUMN IF NOT EXISTS managers_can_create_staff BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. User lifecycle, temporary password, and brute-force lockout fields
ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ NULL;

-- 3. Rotating Refresh Tokens (opaque token stored as SHA-256 hash only)
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  family_id UUID NOT NULL,
  stay_signed_in BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  replaced_by_id UUID NULL REFERENCES refresh_tokens(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens(family_id);

-- 4. Audit Logs (visible strictly to super_admin)
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_username TEXT NOT NULL,
  target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  target_username TEXT NOT NULL,
  farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (
    action IN (
      'user_created',
      'user_disabled',
      'user_enabled',
      'password_reset',
      'password_changed',
      'user_data_deleted',
      'mobile_updated',
      'mobile_cleared',
      'test_sms_sent',
      'farm_created',
      'farm_updated'
    )
  ),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_user ON audit_logs(target_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_farm_id ON audit_logs(farm_id);

-- 5. Enable Row Level Security on new tables with NO public policies
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE refresh_tokens FROM PUBLIC;
REVOKE ALL ON TABLE audit_logs FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE refresh_tokens FROM anon;
    REVOKE ALL ON TABLE audit_logs FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE refresh_tokens FROM authenticated;
    REVOKE ALL ON TABLE audit_logs FROM authenticated;
  END IF;
END
$$;
