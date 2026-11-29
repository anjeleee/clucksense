import http from 'node:http';
import { assertRequiredEnv } from './config/env.js';
import { parseEncryptionKey } from './utils/crypto.js';
import { createApp } from './app.js';
import { initSocketServer } from './realtime/socket.js';
import { startRetentionScheduler } from './services/retentionService.js';
import { closePool } from './config/db.js';
import { logger } from './utils/logger.js';

const cfg = assertRequiredEnv({ requireDb: true });
parseEncryptionKey(cfg.encryptionKey);

const app = createApp();
const server = http.createServer(app);
initSocketServer(server);
const stopRetention = startRetentionScheduler();

server.listen(cfg.port, () => {
  logger.info(`CluckSense backend listening on port ${cfg.port} (display timezone: Asia/Manila)`);
});

async function shutdown(signal) {
  logger.info(`Received ${signal}; shutting down CluckSense server...`);
  stopRetention();
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
