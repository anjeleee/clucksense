import crypto from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

// Unambiguous character pools (excludes easily confused 0/O, 1/l/I)
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%*-_';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

function randomChar(charset) {
  return charset[crypto.randomInt(0, charset.length)];
}

/**
 * Generates a cryptographically strong temporary password (default 14 chars, >= 10 chars)
 * containing uppercase, lowercase, digits, and a symbol. Shown ONCE to the account creator.
 */
export function generateTemporaryPassword(length = 14) {
  const targetLen = Math.max(MIN_PASSWORD_LENGTH, length);
  const chars = [
    randomChar(UPPER),
    randomChar(UPPER),
    randomChar(LOWER),
    randomChar(LOWER),
    randomChar(DIGITS),
    randomChar(DIGITS),
    randomChar(SYMBOLS)
  ];

  while (chars.length < targetLen) {
    chars.push(randomChar(ALL_CHARS));
  }

  // Fisher-Yates shuffle using crypto.randomInt
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

export function validatePasswordStrength(password) {
  if (typeof password !== 'string') {
    return 'Password is required.';
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} characters long.`;
  }
  return null;
}

/**
 * Generates an opaque 32-byte base64url refresh token and its SHA-256 hex digest.
 * Only the hash is persisted in PostgreSQL (`refresh_tokens.token_hash`).
 */
export function generateOpaqueRefreshToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashOpaqueToken(token);
  return { token, tokenHash };
}

export function hashOpaqueToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}
