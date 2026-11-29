import crypto from 'node:crypto';
import { getEnv } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const VERSION_PREFIX = 'v1';

export function parseEncryptionKey(rawKey) {
  const source = rawKey ?? getEnv().encryptionKey;
  if (!source || typeof source !== 'string') {
    throw new Error('ENCRYPTION_KEY is required for AES-256-GCM encryption.');
  }
  const trimmed = source.trim();

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  const fromBase64 = Buffer.from(trimmed, 'base64');
  if (fromBase64.length === 32) {
    return fromBase64;
  }

  throw new Error(
    'ENCRYPTION_KEY must decode to exactly 32 bytes (provide a 64-character hex string or 44-character base64 key).'
  );
}

/**
 * Encrypts sensitive strings (mobile numbers, RTSP URLs) at rest using AES-256-GCM.
 * Format: v1:<iv_base64>:<authTag_base64>:<ciphertext_base64>
 */
export function encryptField(plaintext, rawKey) {
  if (typeof plaintext !== 'string' || plaintext.trim().length === 0) {
    throw new Error('Plaintext value to encrypt must be a non-empty string.');
  }

  const key = parseEncryptionKey(rawKey);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_BYTES });

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    VERSION_PREFIX,
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64')
  ].join(':');
}

/**
 * Decrypts AES-256-GCM encrypted strings strictly on the server (e.g., when sending SMS via TextBee).
 * Never pass decrypted values to HTTP responses or logs.
 */
export function decryptField(payload, rawKey) {
  if (typeof payload !== 'string') {
    throw new Error('Encrypted payload must be a string.');
  }

  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION_PREFIX) {
    throw new Error('Unsupported or malformed encrypted payload format.');
  }

  const [, ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(dataB64, 'base64');

  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) {
    throw new Error('Invalid IV or authentication tag length in encrypted payload.');
  }

  const key = parseEncryptionKey(rawKey);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_BYTES });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Normalizes and validates Philippine (09xxxxxxxxx / +639xxxxxxxxx) or E.164 mobile numbers.
 */
export function normalizeMobileNumber(raw) {
  if (typeof raw !== 'string') {
    throw new Error('Mobile number must be a string.');
  }
  const compact = raw.trim().replace(/[\s()-]/g, '');

  // Standard 11-digit PH mobile number e.g. 09171234523
  if (/^09\d{9}$/.test(compact)) {
    return compact;
  }

  // +639xxxxxxxxx PH mobile number
  if (/^\+639\d{9}$/.test(compact)) {
    return compact;
  }

  // General E.164 fallback (+ followed by 10-15 digits)
  if (/^\+[1-9]\d{9,14}$/.test(compact)) {
    return compact;
  }

  throw new Error('Invalid mobile number format. Expected PH format (e.g., 09171234523 or +639171234523).');
}

/**
 * Converts a normalized mobile number to E.164 solely in memory when calling TextBee SMS API.
 */
export function toE164ForSms(mobile) {
  const normalized = normalizeMobileNumber(mobile);
  if (normalized.startsWith('09') && normalized.length === 11) {
    return `+63${normalized.slice(1)}`;
  }
  return normalized;
}

/**
 * Masks a mobile number so the full number is NEVER returned by any API.
 * Example: "09171234523" -> "0917*****23", "+639171234523" -> "+63917*****23"
 */
export function maskMobileNumber(raw) {
  if (typeof raw !== 'string') return '***********';
  const compact = raw.trim().replace(/[\s()-]/g, '');

  if (compact.startsWith('+63') && compact.length >= 12) {
    const prefix = compact.slice(0, 6); // "+63917"
    const suffix = compact.slice(-2); // "23"
    const stars = '*'.repeat(Math.max(4, compact.length - 8));
    return `${prefix}${stars}${suffix}`;
  }

  if (compact.length >= 8) {
    const prefixLen = compact.startsWith('+') ? 5 : 4; // "0917"
    const prefix = compact.slice(0, prefixLen);
    const suffix = compact.slice(-2); // "23"
    const stars = '*'.repeat(Math.max(4, compact.length - prefixLen - 2));
    return `${prefix}${stars}${suffix}`;
  }

  return '*******';
}

/**
 * Validates an RTSP URL prior to encryption.
 */
export function validateRtspUrl(raw) {
  if (typeof raw !== 'string') {
    throw new Error('RTSP URL must be a string.');
  }
  const trimmed = raw.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid RTSP URL syntax.');
  }
  if (parsed.protocol !== 'rtsp:' && parsed.protocol !== 'rtsps:') {
    throw new Error('Camera stream source must use rtsp:// or rtsps:// protocol.');
  }
  if (!parsed.hostname) {
    throw new Error('RTSP URL must include a hostname or IP address.');
  }
  return trimmed;
}

/**
 * Returns a constant masked placeholder for RTSP URLs so credentials/IPs/paths are never exposed.
 */
export function maskRtspUrl() {
  return 'rtsp://••••••••';
}

/**
 * Keyed HMAC-SHA256 blind index for deduplicating encrypted values within a farm without storing plaintext.
 */
export function computeBlindIndex(scopeId, normalizedValue, rawKey) {
  const key = parseEncryptionKey(rawKey);
  return crypto
    .createHmac('sha256', key)
    .update(`${scopeId}:${normalizedValue}`)
    .digest('hex');
}
