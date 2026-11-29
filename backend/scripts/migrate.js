import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool, closePool } from '../src/db/pool.js';
import { getEnv } from '../src/config/env.js';
import { logger } from '../src/utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

export async function runMigrations(pool = getPool()) {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;
    `);

    const files = (await fs.readdir(MIGRATIONS_DIR))
      .filter((f) => f.endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b));

    const { rows: appliedRows } = await client.query('SELECT filename FROM schema_migrations');
    const appliedSet = new Set(appliedRows.map((r) => r.filename));

    const executed = [];
    for (const filename of files) {
      if (appliedSet.has(filename)) {
        logger.info(`Skipping already-applied migration: ${filename}`);
        continue;
      }

      const sqlPath = path.join(MIGRATIONS_DIR, filename);
      const sql = await fs.readFile(sqlPath, 'utf8');

      logger.info(`Applying migration: ${filename}`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
        await client.query('COMMIT');
        executed.push(filename);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return executed;
  } finally {
    client.release();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const cfg = getEnv();
  if (!cfg.databaseUrl) {
    console.error('ERROR: DATABASE_URL must be set in backend/.env before running migrations.');
    process.exit(1);
  }

  runMigrations()
    .then((applied) => {
      console.log(
        applied.length > 0
          ? `Successfully applied ${applied.length} migration(s): ${applied.join(', ')}`
          : 'Database schema is already up to date.'
      );
      return closePool();
    })
    .catch(async (err) => {
      logger.error('Migration failed', err);
      await closePool();
      process.exit(1);
    });
}
