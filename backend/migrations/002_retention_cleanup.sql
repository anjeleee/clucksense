-- ============================================================================
-- CluckSense Migration 002: Storage Bounds & 30-Day camera_counts Cleanup
--
-- 1. Enforces minute-boundary timestamps on `camera_counts` (1 row/min max).
-- 2. Creates `cleanup_old_camera_counts()` to delete `camera_counts` rows
--    older than 30 days.
-- 3. Registers a daily scheduled job via Supabase `pg_cron` (when available),
--    complemented by the Node.js retention scheduler in the Express backend.
-- ============================================================================

-- Normalize camera_counts.timestamp to exact 1-minute resolution on insert/update
CREATE OR REPLACE FUNCTION normalize_camera_count_minute()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW."timestamp" := date_trunc('minute', NEW."timestamp");
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_camera_counts_minute ON camera_counts;
CREATE TRIGGER trg_camera_counts_minute
  BEFORE INSERT OR UPDATE ON camera_counts
  FOR EACH ROW
  EXECUTE FUNCTION normalize_camera_count_minute();

-- Delete camera_counts older than 30 days to keep Supabase storage small
CREATE OR REPLACE FUNCTION cleanup_old_camera_counts()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.camera_counts
  WHERE "timestamp" < NOW() - INTERVAL '30 days';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION normalize_camera_count_minute() FROM PUBLIC;
REVOKE ALL ON FUNCTION cleanup_old_camera_counts() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION normalize_camera_count_minute() FROM anon;
    REVOKE ALL ON FUNCTION cleanup_old_camera_counts() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION normalize_camera_count_minute() FROM authenticated;
    REVOKE ALL ON FUNCTION cleanup_old_camera_counts() FROM authenticated;
  END IF;
END
$$;

-- Schedule daily cleanup at 18:15 UTC (02:15 AM Asia/Manila) via pg_cron on Supabase
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;

    IF EXISTS (
      SELECT 1
      FROM cron.job
      WHERE jobname = 'clucksense_purge_camera_counts_30d'
    ) THEN
      PERFORM cron.unschedule('clucksense_purge_camera_counts_30d');
    END IF;

    PERFORM cron.schedule(
      'clucksense_purge_camera_counts_30d',
      '15 18 * * *',
      $cron$SELECT public.cleanup_old_camera_counts();$cron$
    );
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR undefined_table OR invalid_schema_name THEN
    RAISE NOTICE 'pg_cron unavailable for current DB role; Express retention scheduler will execute cleanup_old_camera_counts().';
END
$$;
