import { query } from '../config/db.js';
import { getEnv } from '../config/env.js';
import { logger } from '../utils/logger.js';

export const CAMERA_COUNTS_RETENTION_DAYS = 30;
export const SMS_QUEUE_RETENTION_DAYS = 30;
export const REFRESH_TOKEN_REVOKED_RETENTION_DAYS = 7;
export const AUDIT_LOG_RETENTION_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes `camera_counts` rows older than `retentionDays` (default 30 days)
 * to keep Supabase PostgreSQL storage small.
 */
export async function purgeExpiredCameraCounts(
  retentionDays = getEnv().retention?.cameraCountsDays ?? CAMERA_COUNTS_RETENTION_DAYS,
  now = new Date()
) {
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);
  const res = await query('DELETE FROM camera_counts WHERE "timestamp" < $1', [cutoff]);
  const deletedCount = res.rowCount || 0;

  if (deletedCount > 0) {
    logger.info(
      `Purged ${deletedCount} expired camera_counts row(s) older than ${retentionDays} days`
    );
  }

  return { deletedCount, cutoff };
}

/**
 * Deletes `sms_queue` rows older than `retentionDays` (default 30 days).
 */
export async function purgeExpiredSmsQueue(
  retentionDays = getEnv().retention?.smsQueueDays ?? SMS_QUEUE_RETENTION_DAYS,
  now = new Date()
) {
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);
  const res = await query('DELETE FROM sms_queue WHERE created_at < $1', [cutoff]);
  const deletedCount = res.rowCount || 0;

  if (deletedCount > 0) {
    logger.info(`Purged ${deletedCount} expired sms_queue row(s) older than ${retentionDays} days`);
  }

  return { deletedCount, cutoff };
}

/**
 * Deletes expired `refresh_tokens` (`expires_at <= NOW()`) as well as revoked
 * refresh tokens older than `revokedRetentionDays` (default 7 days).
 */
export async function purgeExpiredRefreshTokens(
  revokedRetentionDays =
    getEnv().retention?.refreshTokenRevokedDays ?? REFRESH_TOKEN_REVOKED_RETENTION_DAYS,
  now = new Date()
) {
  const revokedCutoff = new Date(now.getTime() - revokedRetentionDays * DAY_MS);
  const res = await query(
    `DELETE FROM refresh_tokens
     WHERE expires_at <= $1
        OR (revoked_at IS NOT NULL AND revoked_at < $2)`,
    [now, revokedCutoff]
  );
  const deletedCount = res.rowCount || 0;

  if (deletedCount > 0) {
    logger.info(`Purged ${deletedCount} expired or stale revoked refresh_tokens row(s)`);
  }

  return { deletedCount, now, revokedCutoff };
}

/**
 * Deletes `audit_logs` rows older than `retentionDays` (default 90 days).
 */
export async function purgeExpiredAuditLogs(
  retentionDays = getEnv().retention?.auditLogDays ?? AUDIT_LOG_RETENTION_DAYS,
  now = new Date()
) {
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);
  const res = await query('DELETE FROM audit_logs WHERE created_at < $1', [cutoff]);
  const deletedCount = res.rowCount || 0;

  if (deletedCount > 0) {
    logger.info(
      `Purged ${deletedCount} expired audit_logs row(s) older than ${retentionDays} days`
    );
  }

  return { deletedCount, cutoff };
}

/**
 * Runs the full CluckSense retention purge across:
 * - `camera_counts`
 * - `sms_queue`
 * - expired `refresh_tokens`
 * - `audit_logs`
 */
export async function runRetentionPurge(options = {}) {
  const envRetention = getEnv().retention || {};
  const now = options.now instanceof Date ? options.now : new Date();

  const cameraCountsDays =
    options.cameraCountsDays ?? envRetention.cameraCountsDays ?? CAMERA_COUNTS_RETENTION_DAYS;
  const smsQueueDays =
    options.smsQueueDays ?? envRetention.smsQueueDays ?? SMS_QUEUE_RETENTION_DAYS;
  const refreshTokenRevokedDays =
    options.refreshTokenRevokedDays ??
    envRetention.refreshTokenRevokedDays ??
    REFRESH_TOKEN_REVOKED_RETENTION_DAYS;
  const auditLogDays =
    options.auditLogDays ?? envRetention.auditLogDays ?? AUDIT_LOG_RETENTION_DAYS;

  const [cameraCounts, smsQueue, refreshTokens, auditLogs] = await Promise.all([
    purgeExpiredCameraCounts(cameraCountsDays, now),
    purgeExpiredSmsQueue(smsQueueDays, now),
    purgeExpiredRefreshTokens(refreshTokenRevokedDays, now),
    purgeExpiredAuditLogs(auditLogDays, now)
  ]);

  return {
    cameraCounts,
    smsQueue,
    refreshTokens,
    auditLogs,
    totalDeleted:
      cameraCounts.deletedCount +
      smsQueue.deletedCount +
      refreshTokens.deletedCount +
      auditLogs.deletedCount
  };
}

/**
 * Starts a background scheduled cleanup in Express (every 6 hours by default),
 * complementing the `pg_cron` job registered in Migration 004 and `npm run sms:purge`.
 */
export function startRetentionScheduler(intervalMs = 6 * 60 * 60 * 1000) {
  const runSafe = async () => {
    try {
      await runRetentionPurge();
    } catch (err) {
      logger.warn('Scheduled retention cleanup error', err);
    }
  };

  // Run initial pass shortly after boot, then periodically
  const initialTimer = setTimeout(runSafe, 5_000);
  initialTimer.unref?.();

  const periodicTimer = setInterval(runSafe, intervalMs);
  periodicTimer.unref?.();

  return () => {
    clearTimeout(initialTimer);
    clearInterval(periodicTimer);
  };
}
