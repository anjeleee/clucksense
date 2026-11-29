import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { getPool, closePool } from '../src/config/db.js';
import { getEnv } from '../src/config/env.js';
import { validatePasswordStrength } from '../src/utils/password.js';

const __filename = fileURLToPath(import.meta.url);
const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,64}$/;

/**
 * Creates a super_admin researcher account (`farm_id = NULL`).
 * Exported for automated testing and invoked interactively via `npm run create-superadmin`.
 */
export async function createSuperAdminAccount(pool, { username, password }) {
  const trimmedUsername = typeof username === 'string' ? username.trim() : '';
  if (!USERNAME_PATTERN.test(trimmedUsername)) {
    throw new Error(
      'Username must be 3-64 characters (letters, numbers, dots, hyphens, underscores).'
    );
  }

  const pwdError = validatePasswordStrength(password);
  if (pwdError) {
    throw new Error(pwdError);
  }

  const existing = await pool.query(
    'SELECT id FROM users WHERE LOWER(username) = LOWER($1)',
    [trimmedUsername]
  );
  if (existing.rows.length > 0) {
    throw new Error(`Username "${trimmedUsername}" already exists.`);
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const { rows } = await pool.query(
    `INSERT INTO users (
       farm_id, username, password_hash, role,
       mobile_number_encrypted, sms_opt_in, active, must_change_password
     )
     VALUES (NULL, $1, $2, 'super_admin', NULL, FALSE, TRUE, FALSE)
     RETURNING id, username, role, farm_id, active, must_change_password, created_at`,
    [trimmedUsername, passwordHash]
  );

  const created = rows[0];

  // Record creation in audit_logs when table exists
  try {
    await pool.query(
      `INSERT INTO audit_logs (
         actor_user_id, actor_username, target_user_id, target_username,
         farm_id, action, metadata
       )
       VALUES ($1, 'cli:create-superadmin', $1, $2, NULL, 'user_created', $3::jsonb)`,
      [created.id, created.username, JSON.stringify({ role: 'super_admin', source: 'cli' })]
    );
  } catch {
    // Ignore if migration 003 hasn't created audit_logs yet
  }

  return created;
}

function askQuestion(rl, promptText) {
  return new Promise((resolve) => {
    rl.question(promptText, (answer) => resolve(answer));
  });
}

function askHiddenPassword(promptText) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(promptText, (answer) => {
        rl.close();
        resolve(answer);
      });
      return;
    }

    process.stdout.write(promptText);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const onData = (ch) => {
      if (ch === '\u0003') {
        process.stdout.write('\n');
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        process.exit(1);
      }
      if (ch === '\r' || ch === '\n') {
        process.stdout.write('\n');
        stdin.removeListener('data', onData);
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        resolve(value);
        return;
      }
      if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          process.stdout.write('\b \b');
        }
        return;
      }
      value += ch;
      process.stdout.write('*');
    };

    stdin.on('data', onData);
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const cfg = getEnv();
  if (!cfg.databaseUrl) {
    console.error('ERROR: DATABASE_URL must be set in backend/.env before creating a super_admin.');
    process.exit(1);
  }

  (async () => {
    console.log('CluckSense CLI: Create Super Admin (Researcher) Account');
    console.log('Hint: Use a generic username (for example researcher01), not a personal name.');
    console.log('Password requirement: at least 10 characters.\n');

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const username = (await askQuestion(rl, 'Super Admin username: ')).trim();
    rl.close();

    const password = await askHiddenPassword('Password (min 10 chars): ');
    const confirm = await askHiddenPassword('Confirm password: ');

    if (password !== confirm) {
      throw new Error('Passwords do not match.');
    }

    const created = await createSuperAdminAccount(getPool(), { username, password });
    console.log(`\nCreated super_admin account "${created.username}" (ID: ${created.id}).`);
    await closePool();
  })().catch(async (err) => {
    console.error(`\nFailed to create super_admin: ${err.message}`);
    await closePool();
    process.exit(1);
  });
}
