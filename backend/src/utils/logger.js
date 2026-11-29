const SENSITIVE_KEY_PATTERN =
  /password|secret|token|api[_-]?key|authorization|encryption[_-]?key|database[_-]?url|rtsp|mobile|phone|cookie/i;

function scrubString(value) {
  if (typeof value !== 'string') return value;
  return value
    // Scrub Postgres connection strings
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, 'postgresql://[REDACTED]')
    // Scrub RTSP URLs completely
    .replace(/rtsp:\/\/[^\s"']+/gi, 'rtsp://[REDACTED]')
    // Scrub Bearer tokens
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    // Scrub PH mobile numbers (09xxxxxxxxx or +639xxxxxxxxx)
    .replace(/(?:\+63|0)9\d{9}\b/g, (match) => {
      if (match.startsWith('+63')) {
        return `${match.slice(0, 6)}*****${match.slice(-2)}`;
      }
      return `${match.slice(0, 4)}*****${match.slice(-2)}`;
    });
}

export function redactSensitive(input, seen = new WeakSet()) {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return scrubString(input);
  if (typeof input !== 'object') return input;

  if (seen.has(input)) return '[Circular]';
  seen.add(input);

  if (input instanceof Error) {
    return {
      name: input.name,
      message: scrubString(input.message),
      code: input.code
    };
  }

  if (Array.isArray(input)) {
    return input.map((item) => redactSensitive(item, seen));
  }

  const sanitized = {};
  for (const [key, val] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = redactSensitive(val, seen);
    }
  }
  return sanitized;
}

export const logger = {
  info(message, meta) {
    if (process.env.NODE_ENV === 'test') return;
    const timestamp = new Date().toISOString();
    if (meta !== undefined) {
      console.log(`[${timestamp}] INFO: ${scrubString(String(message))}`, redactSensitive(meta));
    } else {
      console.log(`[${timestamp}] INFO: ${scrubString(String(message))}`);
    }
  },
  warn(message, meta) {
    if (process.env.NODE_ENV === 'test') return;
    const timestamp = new Date().toISOString();
    if (meta !== undefined) {
      console.warn(`[${timestamp}] WARN: ${scrubString(String(message))}`, redactSensitive(meta));
    } else {
      console.warn(`[${timestamp}] WARN: ${scrubString(String(message))}`);
    }
  },
  error(message, meta) {
    if (process.env.NODE_ENV === 'test') return;
    const timestamp = new Date().toISOString();
    if (meta !== undefined) {
      console.error(`[${timestamp}] ERROR: ${scrubString(String(message))}`, redactSensitive(meta));
    } else {
      console.error(`[${timestamp}] ERROR: ${scrubString(String(message))}`);
    }
  }
};
