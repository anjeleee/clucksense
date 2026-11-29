import pg from 'pg';
import { getEnv } from './env.js';
import { logger } from '../utils/logger.js';

const { Pool } = pg;

let pool = null;

/**
 * Returns the singleton `pg` Pool connected via the pooled Supabase PostgreSQL DATABASE_URL.
 * No Supabase SDK, Auth, Realtime, or Storage is ever used.
 */
export function getPool() {
  if (!pool) {
    const cfg = getEnv();
    if (!cfg.databaseUrl) {
      throw new Error('DATABASE_URL is not configured.');
    }

    pool = new Pool({
      connectionString: cfg.databaseUrl,
      ssl: cfg.databaseSsl ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000
    });

    pool.on('error', (err) => {
      logger.error('PostgreSQL pool idle client error', err);
    });
  }
  return pool;
}

/**
 * Allows test suites to inject an isolated in-memory Pool (e.g., pg-mem).
 */
export function setPool(customPool) {
  pool = customPool;
}

/**
 * Execute a parameterized SQL query without leaking credentials or parameters in logs.
 */
export async function query(text, params = []) {
  const activePool = getPool();
  return activePool.query(text, params);
}

/**
 * Execute multiple SQL statements inside a transaction.
 */
export async function transaction(callback) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (pool) {
    const poolToClose = pool;
    pool = null;
    if (typeof poolToClose.end === 'function') {
      await poolToClose.end();
    }
  }
}

export default { query, transaction, getPool, setPool, closePool };
