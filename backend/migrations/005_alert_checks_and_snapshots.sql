-- ============================================================================
-- CluckSense Migration 005: Farm Staff Alert Checks & Captured Alert Snapshots
--
-- Changes:
--   1. Creates `alert_checks` table to track shared farm-wide alert check status
--      (`new`, `checking`, `checked`) and optional shift handoff notes between
--      staff and managers, without re-adding legacy columns onto `alerts`.
--   2. Adds lightweight `snapshot_data` TEXT column on `alerts` for compact
--      captured alert frame snapshots (validated base64 image data URI or safe
--      relative path; never raw RTSP or internal MJPEG URLs).
--   3. Enables Row Level Security on `alert_checks` with zero public policies.
-- ============================================================================

-- 1. Shared alert check / staff communication table
CREATE TABLE IF NOT EXISTS alert_checks (
  alert_id UUID PRIMARY KEY REFERENCES alerts(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'checking', 'checked')),
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by_username TEXT,
  note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alert_checks_farm_status ON alert_checks(farm_id, status);
CREATE INDEX IF NOT EXISTS idx_alert_checks_updated_by ON alert_checks(updated_by);

-- 2. Optional compact snapshot stored per flagged alert
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS snapshot_data TEXT NULL;

-- 3. Row Level Security on alert_checks with zero public policies
ALTER TABLE alert_checks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE alert_checks FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE alert_checks FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE alert_checks FROM authenticated;
  END IF;
END
$$;
