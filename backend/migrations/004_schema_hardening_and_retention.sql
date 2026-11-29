-- ============================================================================
-- CluckSense Migration 004: Schema Hardening, Idempotent Upserts & Retention
--
-- Changes:
--   1. Drops `acknowledged_by`, `acknowledged_at`, and `inspection_notes` from
--      `alerts`. Alerts are immutable behavioral warning indicators.
--   2. Drops `UNIQUE (camera_id, track_id)` on `chickens` so tracker IDs can
--      be reused across time; adds `(camera_id, track_id, last_seen DESC)` index
--      supporting the 10-minute track reuse window in the backend.
--   3. Verifies `(camera_id, "timestamp")` uniqueness on `camera_counts` for
--      `INSERT ... ON CONFLICT (camera_id, "timestamp") DO UPDATE`.
--   4. Deduplicates and adds `UNIQUE (alert_id, recipient_user_id)` on
--      `sms_queue` for `INSERT ... ON CONFLICT (alert_id, recipient_user_id) DO NOTHING`.
--   5. Adds retention indexes and `cleanup_retention_data()` covering
--      `camera_counts`, `sms_queue`, expired `refresh_tokens`, and `audit_logs`.
--   6. Scrubs any historical mobile keys from `audit_logs.metadata` and enforces
--      a database CHECK constraint forbidding mobile numbers in `audit_logs.metadata`.
--   7. Preserves Row Level Security with zero public policies on every table.
-- ============================================================================

-- 1. Remove acknowledged fields and inspection_notes from alerts
ALTER TABLE alerts DROP COLUMN IF EXISTS acknowledged_by;
ALTER TABLE alerts DROP COLUMN IF EXISTS acknowledged_at;
ALTER TABLE alerts DROP COLUMN IF EXISTS inspection_notes;

-- 2. Allow non-unique (camera_id, track_id) on chickens with 10-minute lookup index
ALTER TABLE chickens DROP CONSTRAINT IF EXISTS chickens_camera_track_unique;
CREATE INDEX IF NOT EXISTS idx_chickens_camera_track_last_seen
  ON chickens(camera_id, track_id, last_seen DESC);

-- 3. Ensure camera_counts uniqueness on (camera_id, "timestamp") for ON CONFLICT DO UPDATE
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.camera_counts'::regclass
      AND conname = 'camera_counts_camera_minute_unique'
  ) THEN
    ALTER TABLE camera_counts
      ADD CONSTRAINT camera_counts_camera_minute_unique UNIQUE (camera_id, "timestamp");
  END IF;
END
$$;

-- 4. Deduplicate existing sms_queue rows (if any) and enforce UNIQUE (alert_id, recipient_user_id)
DO $$
BEGIN
  DELETE FROM sms_queue older
  USING sms_queue newer
  WHERE older.alert_id IS NOT NULL
    AND older.recipient_user_id IS NOT NULL
    AND older.alert_id = newer.alert_id
    AND older.recipient_user_id = newer.recipient_user_id
    AND (
      older.created_at < newer.created_at
      OR (older.created_at = newer.created_at AND older.id::text < newer.id::text)
    );
END
$$;

ALTER TABLE sms_queue DROP CONSTRAINT IF EXISTS sms_queue_alert_recipient_unique;
ALTER TABLE sms_queue
  ADD CONSTRAINT sms_queue_alert_recipient_unique UNIQUE (alert_id, recipient_user_id);

-- 5. Indexes for fast retention cleanup on sms_queue and refresh_tokens
CREATE INDEX IF NOT EXISTS idx_sms_queue_created_at ON sms_queue(created_at);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);

-- 6. Scrub any legacy mobile keys from audit_logs.metadata and enforce no-mobile CHECK
DO $$
BEGIN
  UPDATE audit_logs
  SET metadata = metadata
    - 'mobile'
    - 'mobileNumber'
    - 'mobile_number'
    - 'mobileMasked'
    - 'mobile_masked'
    - 'phone'
    - 'phoneNumber'
    - 'phone_number'
    - 'msisdn'
    - 'contact'
    - 'contactNumber'
    - 'contact_number'
  WHERE metadata ?| ARRAY[
    'mobile',
    'mobileNumber',
    'mobile_number',
    'mobileMasked',
    'mobile_masked',
    'phone',
    'phoneNumber',
    'phone_number',
    'msisdn',
    'contact',
    'contactNumber',
    'contact_number'
  ];

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.audit_logs'::regclass
      AND conname = 'audit_logs_metadata_no_mobile_check'
  ) THEN
    ALTER TABLE audit_logs
      ADD CONSTRAINT audit_logs_metadata_no_mobile_check CHECK (
        metadata::text !~* '(\+?63\s*9\d{2}[\d\s*-]{5,10}|09\d{2}[\d\s*-]{5,10}|"mobile[^"]*"\s*:|"phone[^"]*"\s*:|"msisdn"\s*:)'
      );
  END IF;
END
$$;

-- 7. Extended retention cleanup function covering camera_counts, sms_queue,
--    expired refresh_tokens, and audit_logs
DO $$
BEGIN
  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.cleanup_retention_data(
      p_camera_counts_days INTEGER DEFAULT 30,
      p_sms_queue_days INTEGER DEFAULT 30,
      p_audit_logs_days INTEGER DEFAULT 90,
      p_revoked_token_days INTEGER DEFAULT 7
    )
    RETURNS JSONB
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $body$
    DECLARE
      deleted_camera_counts INTEGER := 0;
      deleted_sms_queue INTEGER := 0;
      deleted_refresh_tokens INTEGER := 0;
      deleted_audit_logs INTEGER := 0;
    BEGIN
      DELETE FROM public.camera_counts
      WHERE "timestamp" < NOW() - make_interval(days => GREATEST(1, p_camera_counts_days));
      GET DIAGNOSTICS deleted_camera_counts = ROW_COUNT;

      DELETE FROM public.sms_queue
      WHERE created_at < NOW() - make_interval(days => GREATEST(1, p_sms_queue_days));
      GET DIAGNOSTICS deleted_sms_queue = ROW_COUNT;

      DELETE FROM public.refresh_tokens
      WHERE expires_at <= NOW()
         OR (
           revoked_at IS NOT NULL
           AND revoked_at < NOW() - make_interval(days => GREATEST(1, p_revoked_token_days))
         );
      GET DIAGNOSTICS deleted_refresh_tokens = ROW_COUNT;

      DELETE FROM public.audit_logs
      WHERE created_at < NOW() - make_interval(days => GREATEST(1, p_audit_logs_days));
      GET DIAGNOSTICS deleted_audit_logs = ROW_COUNT;

      RETURN jsonb_build_object(
        'cameraCounts', deleted_camera_counts,
        'smsQueue', deleted_sms_queue,
        'refreshTokens', deleted_refresh_tokens,
        'auditLogs', deleted_audit_logs
      );
    END;
    $body$;
  $fn$;

  REVOKE ALL ON FUNCTION public.cleanup_retention_data(INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.cleanup_retention_data(INTEGER, INTEGER, INTEGER, INTEGER) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.cleanup_retention_data(INTEGER, INTEGER, INTEGER, INTEGER) FROM authenticated;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;

    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'clucksense_purge_camera_counts_30d') THEN
      PERFORM cron.unschedule('clucksense_purge_camera_counts_30d');
    END IF;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'clucksense_purge_retention_daily') THEN
      PERFORM cron.unschedule('clucksense_purge_retention_daily');
    END IF;

    PERFORM cron.schedule(
      'clucksense_purge_retention_daily',
      '15 18 * * *',
      $cron$SELECT public.cleanup_retention_data(30, 30, 90, 7);$cron$
    );
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR undefined_table OR invalid_schema_name THEN
    RAISE NOTICE 'pg_cron unavailable for current DB role; Express retention scheduler and npm run sms:purge will execute retention cleanup.';
END
$$;
