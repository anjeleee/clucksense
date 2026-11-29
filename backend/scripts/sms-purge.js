import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertRequiredEnv } from '../src/config/env.js';
import { closePool } from '../src/config/db.js';
import { runRetentionPurge } from '../src/services/retentionService.js';
import { logger } from '../src/utils/logger.js';

const __filename = fileURLToPath(import.meta.url);

function parseCliDays(argv, flagName) {
  const prefix = `--${flagName}=`;
  const match = argv.find((arg) => arg.startsWith(prefix));
  if (!match) return undefined;
  const num = Number(match.slice(prefix.length));
  if (!Number.isFinite(num) || num < 1) {
    throw new Error(`Invalid value for --${flagName}: expected a positive integer number of days.`);
  }
  return Math.floor(num);
}

/**
 * Purges expired rows across `sms_queue`, `refresh_tokens`, `audit_logs`, and
 * `camera_counts`. Used by `npm run sms:purge` and automated tests.
 */
export async function runSmsPurgeScript(options = {}) {
  return runRetentionPurge(options);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  (async () => {
    try {
      assertRequiredEnv({ requireDb: true });
      const argv = process.argv.slice(2);
      const summary = await runSmsPurgeScript({
        cameraCountsDays: parseCliDays(argv, 'camera-counts-days'),
        smsQueueDays: parseCliDays(argv, 'sms-days'),
        refreshTokenRevokedDays: parseCliDays(argv, 'refresh-revoked-days'),
        auditLogDays: parseCliDays(argv, 'audit-days')
      });

      logger.info(
        `Retention purge complete: sms_queue=${summary.smsQueue.deletedCount}, refresh_tokens=${summary.refreshTokens.deletedCount}, audit_logs=${summary.auditLogs.deletedCount}, camera_counts=${summary.cameraCounts.deletedCount}`
      );
      await closePool();
    } catch (err) {
      logger.error('sms:purge failed', err);
      await closePool().catch(() => {});
      process.exit(1);
    }
  })();
}
