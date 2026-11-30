import dotenv from 'dotenv';

dotenv.config();

const isTest = process.env.NODE_ENV === 'test';

const TEST_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_JWT_SECRET = 'test-only-clucksense-jwt-secret-min-32-chars-long';
const TEST_ML_API_KEY = 'test-only-ml-service-shared-key';

export function getEnv() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const port = Number(process.env.PORT || 4000);
  const databaseUrl =
    process.env.DATABASE_URL ||
    (isTest ? 'postgresql://test:test@localhost:5432/clucksense_test' : '');
  const databaseSsl =
    process.env.DATABASE_SSL !== undefined
      ? process.env.DATABASE_SSL === 'true'
      : databaseUrl.includes('supabase.com') || databaseUrl.includes('pooler.supabase.com');

  const jwtSecret = process.env.JWT_SECRET || (isTest ? TEST_JWT_SECRET : '');
  const jwtExpiresIn = process.env.JWT_EXPIRES_IN || '15m';
  const refreshTtlDays = Number(process.env.REFRESH_TTL_DAYS || 7);
  const superAdminRefreshTtlHours = Number(process.env.SUPER_ADMIN_REFRESH_TTL_HOURS || 12);
  const encryptionKey = process.env.ENCRYPTION_KEY || (isTest ? TEST_ENCRYPTION_KEY : '');
  const mlServiceApiKey = process.env.ML_SERVICE_API_KEY || (isTest ? TEST_ML_API_KEY : '');
  const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
  const allowedOrigins = corsOrigin
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const rawSameSite = (process.env.COOKIE_SAME_SITE || '').trim().toLowerCase();
  const cookieSameSite = ['lax', 'strict', 'none'].includes(rawSameSite)
    ? rawSameSite
    : nodeEnv === 'production'
      ? 'none'
      : 'lax';

  const rawTrustProxy = (process.env.TRUST_PROXY || '').trim().toLowerCase();
  const trustProxy =
    rawTrustProxy === 'false' || rawTrustProxy === '0'
      ? false
      : rawTrustProxy === 'true'
        ? 1
        : Number.isInteger(Number(rawTrustProxy)) && Number(rawTrustProxy) > 0
          ? Number(rawTrustProxy)
          : nodeEnv === 'production'
            ? 1
            : false;

  const textbeeEnabled = process.env.TEXTBEE_ENABLED === 'true';
  const textbeeBaseUrl = (process.env.TEXTBEE_BASE_URL || 'https://api.textbee.dev/api/v1').replace(
    /\/+$/,
    ''
  );
  const textbeeApiKey = process.env.TEXTBEE_API_KEY || '';
  const textbeeDeviceId = process.env.TEXTBEE_DEVICE_ID || '';

  const parsePositiveInt = (raw, fallback) => {
    const num = Number(raw);
    return Number.isFinite(num) && num >= 1 ? Math.floor(num) : fallback;
  };

  const retention = {
    cameraCountsDays: parsePositiveInt(process.env.CAMERA_COUNTS_RETENTION_DAYS, 30),
    smsQueueDays: parsePositiveInt(process.env.SMS_QUEUE_RETENTION_DAYS, 30),
    refreshTokenRevokedDays: parsePositiveInt(process.env.REFRESH_TOKEN_RETENTION_DAYS, 7),
    auditLogDays: parsePositiveInt(process.env.AUDIT_LOG_RETENTION_DAYS, 90)
  };

  return {
    nodeEnv,
    port,
    databaseUrl,
    databaseSsl,
    jwtSecret,
    jwtExpiresIn,
    refreshTtlDays,
    superAdminRefreshTtlHours,
    encryptionKey,
    mlServiceApiKey,
    corsOrigin,
    allowedOrigins,
    cookieSameSite,
    trustProxy,
    retention,
    textbee: {
      enabled: textbeeEnabled,
      baseUrl: textbeeBaseUrl,
      apiKey: textbeeApiKey,
      deviceId: textbeeDeviceId
    }
  };
}

// Compatibility proxy for modules importing `{ env }` directly
export const env = new Proxy(
  {},
  {
    get(_target, prop) {
      const cfg = getEnv();
      const map = {
        NODE_ENV: cfg.nodeEnv,
        PORT: cfg.port,
        DATABASE_URL: cfg.databaseUrl,
        DATABASE_SSL: cfg.databaseSsl,
        JWT_SECRET: cfg.jwtSecret,
        JWT_EXPIRES_IN: cfg.jwtExpiresIn,
        ENCRYPTION_KEY: cfg.encryptionKey,
        ML_SERVICE_API_KEY: cfg.mlServiceApiKey,
        CORS_ORIGIN: cfg.corsOrigin
      };
      return prop in map ? map[prop] : cfg[prop];
    }
  }
);

export function assertRequiredEnv({ requireDb = true } = {}) {
  const cfg = getEnv();
  const missing = [];

  if (requireDb && !cfg.databaseUrl) missing.push('DATABASE_URL');
  if (!cfg.jwtSecret || cfg.jwtSecret.length < 32) {
    missing.push('JWT_SECRET (must be at least 32 characters)');
  }
  if (!cfg.encryptionKey) missing.push('ENCRYPTION_KEY (64 hex chars or 32-byte base64)');
  if (!cfg.mlServiceApiKey || cfg.mlServiceApiKey.length < 16) {
    missing.push('ML_SERVICE_API_KEY (must be at least 16 characters)');
  }

  if (missing.length > 0) {
    throw new Error(`Missing or invalid required environment variables: ${missing.join(', ')}`);
  }

  return cfg;
}
