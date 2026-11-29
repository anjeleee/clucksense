import { query } from '../config/db.js';
import { getEnv } from '../config/env.js';
import { BEHAVIOR_META } from '../constants/domain.js';
import { decryptField, maskMobileNumber, toE164ForSms } from '../utils/crypto.js';
import { formatInManila, getManilaDateString } from '../utils/timezone.js';
import { logger } from '../utils/logger.js';

/**
 * Enqueues SMS notifications for eligible opted-in on-duty farm recipients using
 * `INSERT ... ON CONFLICT (alert_id, recipient_user_id) DO NOTHING` so retries
 * never create duplicate outbox entries.
 * Never reads, stores, or logs raw mobile numbers in `sms_queue` or responses.
 *
 * @param {object} alert
 * @param {object|null} dbClient
 * @returns {Promise<{queuedCount: number, skippedReason: string|null}>}
 */
export async function queueAlertSms(alert, dbClient = null) {
  if (!alert?.id || !alert?.farmId) {
    return { queuedCount: 0, skippedReason: 'missing_alert_context' };
  }

  const exec = dbClient ? (sql, params) => dbClient.query(sql, params) : query;

  const farmRes = await exec(
    `SELECT id, name, sms_enabled, sms_daily_limit
     FROM farms
     WHERE id = $1 AND active = TRUE`,
    [alert.farmId]
  );
  if (farmRes.rows.length === 0) {
    return { queuedCount: 0, skippedReason: 'farm_unavailable' };
  }

  const farm = farmRes.rows[0];
  if (!farm.sms_enabled) {
    return { queuedCount: 0, skippedReason: 'sms_disabled' };
  }

  const detectedAt = alert.detectedAt ? new Date(alert.detectedAt) : new Date();
  const manilaDate = getManilaDateString(detectedAt);

  const usageRes = await exec(
    `SELECT sent_count
     FROM sms_usage
     WHERE farm_id = $1 AND usage_date = $2`,
    [farm.id, manilaDate]
  );
  const sentToday = Number(usageRes.rows[0]?.sent_count || 0);
  const dailyLimit = Math.max(0, Number(farm.sms_daily_limit || 0));
  const remainingQuota = Math.max(0, dailyLimit - sentToday);

  if (remainingQuota <= 0) {
    await exec(
      `UPDATE alerts
       SET sms_status = 'skipped'
       WHERE id = $1 AND farm_id = $2 AND sms_status = 'none'`,
      [alert.id, farm.id]
    );
    return { queuedCount: 0, skippedReason: 'daily_limit_reached' };
  }

  const recipientsRes = await exec(
    `SELECT u.id
     FROM users u
     JOIN duty_assignments da
       ON da.user_id = u.id
      AND da.farm_id = u.farm_id
      AND da.duty_date = $2
     WHERE u.farm_id = $1
       AND u.active = TRUE
       AND u.sms_opt_in = TRUE
       AND u.mobile_number_encrypted IS NOT NULL
     ORDER BY u.id ASC`,
    [farm.id, manilaDate]
  );

  const eligibleRecipients = recipientsRes.rows.slice(0, remainingQuota);
  if (eligibleRecipients.length === 0) {
    await exec(
      `UPDATE alerts
       SET sms_status = 'skipped'
       WHERE id = $1 AND farm_id = $2 AND sms_status = 'none'`,
      [alert.id, farm.id]
    );
    return { queuedCount: 0, skippedReason: 'no_eligible_recipients' };
  }

  const behaviorMeta =
    BEHAVIOR_META[alert.behaviorType] || BEHAVIOR_META.unclassified;
  const behaviorLabel = alert.behaviorLabel || behaviorMeta.label;
  const cameraLabel = alert.cameraName || 'Pen camera';
  const detectedManila = alert.detectedAtManila || formatInManila(detectedAt);
  const message = `[CluckSense Warning] ${farm.name} | ${cameraLabel}: ${behaviorLabel} indicator flagged at ${detectedManila}. Possible anomaly, please inspect pen (not a diagnosis).`;

  const beforeRes = await exec(
    'SELECT COUNT(*) AS count FROM sms_queue WHERE alert_id = $1',
    [alert.id]
  );
  const beforeCount = Number(beforeRes.rows[0]?.count || 0);

  for (const recipient of eligibleRecipients) {
    await exec(
      `INSERT INTO sms_queue (
         farm_id, alert_id, recipient_user_id, message, status, attempts
       )
       VALUES ($1, $2, $3, $4, 'pending', 0)
       ON CONFLICT (alert_id, recipient_user_id) DO NOTHING`,
      [farm.id, alert.id, recipient.id, message]
    );
  }

  const afterRes = await exec(
    'SELECT COUNT(*) AS count FROM sms_queue WHERE alert_id = $1',
    [alert.id]
  );
  const afterCount = Number(afterRes.rows[0]?.count || 0);
  const queuedCount = Math.max(0, afterCount - beforeCount);

  if (queuedCount > 0) {
    await exec(
      `UPDATE alerts
       SET sms_status = 'pending'
       WHERE id = $1 AND farm_id = $2 AND sms_status = 'none'`,
      [alert.id, farm.id]
    );
  }

  return { queuedCount, skippedReason: null };
}

/**
 * SMS notification hook called after saving and emitting a new alert.
 * Queues eligible on-duty opted-in recipients idempotently via `sms_queue`
 * without blocking or failing alert ingestion.
 *
 * @param {object} alert
 * @returns {Promise<void>}
 */
export async function notifyAlert(alert) {
  if (!alert?.id || !alert?.farmId) {
    return;
  }
  await queueAlertSms(alert);
}

/**
 * Sends a single test SMS for super_admin mobile registration verification.
 * Decrypts mobile strictly in memory, calls TextBee HTTP API when configured,
 * or returns a simulated confirmation when TextBee is disabled.
 * Never logs or returns the full phone number or TextBee API key.
 */
export async function sendTestSms({ mobileEncrypted, username, fetchImpl = globalThis.fetch }) {
  const plainMobile = decryptField(mobileEncrypted);
  const masked = maskMobileNumber(plainMobile);
  const e164 = toE164ForSms(plainMobile);
  const nowManila = formatInManila(new Date());
  const message = `CluckSense test SMS (${nowManila}): Number registered for ${username}. Alerts are warning indicators for closer inspection, never a diagnosis.`;

  const cfg = getEnv();
  if (cfg.textbee.enabled && cfg.textbee.apiKey && cfg.textbee.deviceId) {
    const endpoint = `${cfg.textbee.baseUrl}/gateway/devices/${encodeURIComponent(
      cfg.textbee.deviceId
    )}/send-sms`;

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.textbee.apiKey
      },
      body: JSON.stringify({
        recipients: [e164],
        message
      })
    });

    if (!response.ok) {
      logger.warn(`TextBee test SMS failed for ${masked} (HTTP ${response.status})`);
      return {
        status: 'failed',
        mobileMasked: masked,
        message: 'TextBee gateway could not deliver the test SMS right now.'
      };
    }

    logger.info(`TextBee test SMS dispatched to ${masked}`);
    return {
      status: 'sent',
      mobileMasked: masked,
      message: `Test SMS sent via TextBee to ${masked}.`
    };
  }

  logger.info(`Simulated test SMS to ${masked} (TextBee gateway not yet enabled)`);
  return {
    status: 'simulated',
    mobileMasked: masked,
    message: `Test SMS simulated for ${masked} (enable TEXTBEE_ENABLED to dispatch via SIM gateway).`
  };
}

export default { queueAlertSms, notifyAlert, sendTestSms };
