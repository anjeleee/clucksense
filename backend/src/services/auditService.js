import { query } from '../config/db.js';
import { formatInManila } from '../utils/timezone.js';

const FORBIDDEN_METADATA_KEY_RE =
  /mobile|phone|msisdn|contact|tel|sms_to|recipient_number/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

const PHONE_PATTERNS = [
  /(?:\+?63|0)\s*9\d{1,2}[\s-]*\*{2,}[\s-]*\d{2}\b/g,
  /(?:\+?63|0)\s*9[\d\s-]{8,13}\b/g,
  /\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,5}\b/g,
  /\b\d{3,4}\*{3,}\d{2,4}\b/g,
  /\b(?:\d[\s-]?){10,15}\b/g
];

function scrubPhoneStrings(raw) {
  const trimmed = raw.trim();
  if (!trimmed || UUID_RE.test(trimmed) || ISO_TIMESTAMP_RE.test(trimmed)) {
    return raw;
  }

  let cleaned = raw;
  for (const pattern of PHONE_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[REDACTED]');
  }
  return cleaned;
}

/**
 * Recursively strips any mobile/phone keys and redacts phone-like values (raw or masked)
 * so `audit_logs.metadata` can NEVER contain a mobile number.
 */
export function sanitizeAuditMetadata(input) {
  if (input === null || input === undefined) {
    return {};
  }

  const walk = (value) => {
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') return scrubPhoneStrings(value);
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (Array.isArray(value)) return value.map((item) => walk(item));
    if (typeof value === 'object') {
      const out = {};
      for (const [key, val] of Object.entries(value)) {
        if (FORBIDDEN_METADATA_KEY_RE.test(key)) {
          continue;
        }
        out[key] = walk(val);
      }
      return out;
    }
    return undefined;
  };

  const sanitized = walk(input);
  return sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized)
    ? sanitized
    : {};
}

/**
 * Persists an administrative audit event (account created, disabled, enabled,
 * password reset/changed, withdrawal data deleted, mobile updated/cleared,
 * test SMS sent, farm created/updated).
 * Metadata MUST never contain raw passwords, tokens, or mobile numbers (raw or masked).
 */
export async function recordAuditLog(
  {
    actorUserId = null,
    actorUsername = 'system',
    targetUserId = null,
    targetUsername = '',
    farmId = null,
    action,
    metadata = {}
  },
  dbClient = null
) {
  const exec = dbClient ? (sql, params) => dbClient.query(sql, params) : query;
  const safeMetadata = sanitizeAuditMetadata(metadata);

  const { rows } = await exec(
    `INSERT INTO audit_logs (
       actor_user_id, actor_username, target_user_id, target_username,
       farm_id, action, metadata
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
     RETURNING id, actor_user_id, actor_username, target_user_id, target_username,
               farm_id, action, metadata, created_at`,
    [
      actorUserId,
      actorUsername,
      targetUserId,
      targetUsername,
      farmId,
      action,
      JSON.stringify(safeMetadata)
    ]
  );

  return rows[0];
}

export function serializeAuditLog(row) {
  let metadata = row.metadata || {};
  if (typeof metadata === 'string') {
    try {
      metadata = JSON.parse(metadata);
    } catch {
      metadata = {};
    }
  }

  return {
    id: row.id,
    actorUserId: row.actor_user_id || null,
    actorUsername: row.actor_username,
    targetUserId: row.target_user_id || null,
    targetUsername: row.target_username,
    farmId: row.farm_id || null,
    farmName: row.farm_name || null,
    action: row.action,
    metadata: sanitizeAuditMetadata(metadata),
    createdAt: row.created_at,
    createdAtManila: formatInManila(row.created_at)
  };
}
