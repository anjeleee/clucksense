-- ============================================================================
-- CluckSense Migration 001: Multi-Farm Behavioral Anomaly Monitoring Schema
-- Target: Supabase PostgreSQL (Database ONLY via pooled DATABASE_URL + `pg`)
--
-- Security & Storage Invariants:
--   1. Row Level Security (RLS) enabled on EVERY table with NO public policies.
--   2. Every farm-owned row carries `farm_id` with composite foreign keys where
--      applicable so cross-farm references are impossible at the DB layer.
--   3. Mobile numbers (`mobile_number_encrypted`) are NEVER required for an
--      account (`NULL` allowed) and encrypted at rest with AES-256-GCM.
--   4. Camera `rtsp_url_encrypted` is encrypted at rest with AES-256-GCM.
--   5. All timestamps use `TIMESTAMPTZ` (displayed in `Asia/Manila`, UTC+8).
--   6. Storage kept small:
--        - Never store per-frame tracking rows.
--        - `tracking_records` stores ONLY flagged tracks (1 row/sec for the
--          60 seconds before an alert), while `alerts.trail` keeps the JSONB trail.
--        - `camera_counts` is sampled at most once per minute per camera.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Farms
CREATE TABLE IF NOT EXISTS farms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  location_label TEXT NOT NULL,
  sms_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sms_daily_limit INTEGER NOT NULL DEFAULT 20 CHECK (sms_daily_limit >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users
--    - super_admin: researchers, `farm_id IS NULL`
--    - manager / staff: strictly one farm (`farm_id IS NOT NULL`)
--    - `mobile_number_encrypted` is strictly optional (`NULL` allowed)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id UUID REFERENCES farms(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'manager', 'staff')),
  mobile_number_encrypted TEXT NULL,
  sms_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_role_farm_check CHECK (
    (role = 'super_admin' AND farm_id IS NULL) OR
    (role IN ('manager', 'staff') AND farm_id IS NOT NULL)
  ),
  CONSTRAINT users_id_farm_unique UNIQUE (id, farm_id)
);

-- 3. Duty Assignments (links farm staff/managers to on-duty dates for a farm)
CREATE TABLE IF NOT EXISTS duty_assignments (
  user_id UUID NOT NULL,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  duty_date DATE NOT NULL,
  PRIMARY KEY (user_id, farm_id, duty_date),
  CONSTRAINT duty_assignments_user_farm_fk
    FOREIGN KEY (user_id, farm_id) REFERENCES users(id, farm_id) ON DELETE CASCADE
);

-- 4. Cameras
--    - `rtsp_url_encrypted` encrypted at rest with AES-256-GCM; never returned by API.
--    - `mjpeg_stream_url` optional internal HTTP MJPEG feed served by ML service.
CREATE TABLE IF NOT EXISTS cameras (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  rtsp_url_encrypted TEXT NOT NULL,
  location_label TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'offline', 'degraded', 'maintenance')),
  last_checked_at TIMESTAMPTZ,
  mjpeg_stream_url TEXT,
  CONSTRAINT cameras_id_farm_unique UNIQUE (id, farm_id)
);

-- 5. Chickens (flagged/tracked bird entities per camera)
CREATE TABLE IF NOT EXISTS chickens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  camera_id UUID NOT NULL,
  track_id INTEGER NOT NULL,
  first_seen TIMESTAMPTZ NOT NULL,
  last_seen TIMESTAMPTZ NOT NULL,
  CONSTRAINT chickens_camera_farm_fk
    FOREIGN KEY (camera_id, farm_id) REFERENCES cameras(id, farm_id) ON DELETE CASCADE,
  CONSTRAINT chickens_id_camera_farm_unique UNIQUE (id, camera_id, farm_id),
  CONSTRAINT chickens_camera_track_unique UNIQUE (camera_id, track_id)
);

-- 6. Tracking Records
--    Storage bound: ONLY written for flagged tracks — 1 row per second for the
--    60 seconds preceding an alert (never per-frame tracking data).
CREATE TABLE IF NOT EXISTS tracking_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  chicken_id UUID NOT NULL,
  camera_id UUID NOT NULL,
  "timestamp" TIMESTAMPTZ NOT NULL,
  center_x REAL NOT NULL,
  center_y REAL NOT NULL,
  speed REAL NOT NULL CHECK (speed >= 0),
  CONSTRAINT tracking_records_chicken_camera_farm_fk
    FOREIGN KEY (chicken_id, camera_id, farm_id)
    REFERENCES chickens(id, camera_id, farm_id) ON DELETE CASCADE,
  CONSTRAINT tracking_records_one_per_second_unique UNIQUE (chicken_id, "timestamp")
);

-- 7. Camera Counts
--    Storage bound: sampled once per minute (`timestamp` truncated to the minute);
--    rows older than 30 days are purged by scheduled cleanup (see Migration 002).
CREATE TABLE IF NOT EXISTS camera_counts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  camera_id UUID NOT NULL,
  "timestamp" TIMESTAMPTZ NOT NULL,
  chicken_count INTEGER NOT NULL CHECK (chicken_count >= 0),
  CONSTRAINT camera_counts_camera_farm_fk
    FOREIGN KEY (camera_id, farm_id) REFERENCES cameras(id, farm_id) ON DELETE CASCADE,
  CONSTRAINT camera_counts_camera_minute_unique UNIQUE (camera_id, "timestamp")
);

-- 8. Alert Types
--    Behavior warning indicators for closer physical inspection — NEVER diagnoses.
CREATE TABLE IF NOT EXISTS alert_types (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (
    code IN ('isolation', 'prolonged_inactivity', 'erratic_movement', 'unclassified')
  ),
  description TEXT NOT NULL,
  rule_summary TEXT NOT NULL
);

-- 9. Alerts
--    Stores the pre-alert JSONB `trail` directly inside the alert row.
CREATE TABLE IF NOT EXISTS alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  camera_id UUID NOT NULL,
  chicken_id UUID REFERENCES chickens(id) ON DELETE SET NULL,
  track_id INTEGER NOT NULL,
  alert_type_id INTEGER NOT NULL REFERENCES alert_types(id) ON DELETE RESTRICT,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reconstruction_error REAL CHECK (reconstruction_error IS NULL OR reconstruction_error >= 0),
  last_known_x REAL,
  last_known_y REAL,
  trail JSONB NOT NULL DEFAULT '[]'::jsonb,
  chicken_count INTEGER NOT NULL DEFAULT 0 CHECK (chicken_count >= 0),
  sms_status TEXT NOT NULL DEFAULT 'none' CHECK (
    sms_status IN ('pending', 'sent', 'delivered', 'failed', 'skipped', 'none')
  ),
  acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  inspection_notes TEXT,
  CONSTRAINT alerts_camera_farm_fk
    FOREIGN KEY (camera_id, farm_id) REFERENCES cameras(id, farm_id) ON DELETE CASCADE
);

-- 10. SMS Queue (TextBee Android SMS Gateway outbox & delivery tracking)
CREATE TABLE IF NOT EXISTS sms_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  alert_id UUID REFERENCES alerts(id) ON DELETE CASCADE,
  recipient_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'sent', 'delivered', 'failed', 'skipped')
  ),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  provider_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  error TEXT
);

-- 11. SMS Usage (per-farm daily SMS counter enforced against `farms.sms_daily_limit`)
CREATE TABLE IF NOT EXISTS sms_usage (
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  usage_date DATE NOT NULL,
  sent_count INTEGER NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  PRIMARY KEY (farm_id, usage_date)
);

-- 12. Migration Tracking Table
CREATE TABLE IF NOT EXISTS schema_migrations (
  filename TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Indexes on `farm_id`, `detected_at`, and `camera_id` (plus time-series lookups)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_users_farm_id ON users(farm_id);
CREATE INDEX IF NOT EXISTS idx_duty_assignments_farm_id ON duty_assignments(farm_id, duty_date);
CREATE INDEX IF NOT EXISTS idx_cameras_farm_id ON cameras(farm_id);

CREATE INDEX IF NOT EXISTS idx_chickens_farm_id ON chickens(farm_id);
CREATE INDEX IF NOT EXISTS idx_chickens_camera_id ON chickens(camera_id);

CREATE INDEX IF NOT EXISTS idx_tracking_records_farm_id ON tracking_records(farm_id);
CREATE INDEX IF NOT EXISTS idx_tracking_records_camera_id ON tracking_records(camera_id, "timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_tracking_records_chicken_id ON tracking_records(chicken_id, "timestamp" ASC);

CREATE INDEX IF NOT EXISTS idx_camera_counts_farm_id ON camera_counts(farm_id);
CREATE INDEX IF NOT EXISTS idx_camera_counts_camera_id ON camera_counts(camera_id, "timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_camera_counts_timestamp ON camera_counts("timestamp");

CREATE INDEX IF NOT EXISTS idx_alerts_farm_id ON alerts(farm_id);
CREATE INDEX IF NOT EXISTS idx_alerts_detected_at ON alerts(detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_camera_id ON alerts(camera_id);
CREATE INDEX IF NOT EXISTS idx_alerts_farm_detected_at ON alerts(farm_id, detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_farm_camera_detected ON alerts(farm_id, camera_id, detected_at DESC);

CREATE INDEX IF NOT EXISTS idx_sms_queue_farm_id ON sms_queue(farm_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sms_queue_alert_id ON sms_queue(alert_id);
CREATE INDEX IF NOT EXISTS idx_sms_usage_farm_id ON sms_usage(farm_id, usage_date DESC);

-- ============================================================================
-- Row Level Security (RLS) on EVERY table with NO public policies
-- ============================================================================
ALTER TABLE farms ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE duty_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE cameras ENABLE ROW LEVEL SECURITY;
ALTER TABLE chickens ENABLE ROW LEVEL SECURITY;
ALTER TABLE tracking_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE camera_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE alert_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
  END IF;
END
$$;
