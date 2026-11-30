import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { getEnv } from './config/env.js';
import authRoutes from './routes/auth.js';
import farmRoutes from './routes/farms.js';
import userRoutes from './routes/users.js';
import auditLogRoutes from './routes/auditLogs.js';
import { meDutyRouter, farmDutyRouter } from './routes/duty.js';
import cameraRoutes from './routes/cameras.js';
import alertRoutes from './routes/alerts.js';
import liveRoutes from './routes/live.js';
import statsRoutes from './routes/stats.js';
import dashboardRoutes from './routes/dashboard.js';
import mlRoutes from './routes/ml.js';
import { HttpError } from './utils/httpError.js';
import { logger } from './utils/logger.js';

export function createApp() {
  const cfg = getEnv();
  const app = express();

  if (cfg.trustProxy) {
    app.set('trust proxy', cfg.trustProxy);
  }

  const allowedOrigins = cfg.allowedOrigins;

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  app.use(
    cors({
      origin: allowedOrigins.length > 0 ? allowedOrigins : true,
      credentials: true
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '256kb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: cfg.nodeEnv === 'test' ? 5000 : 240,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' }
  });

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: cfg.nodeEnv === 'test' ? 1000 : 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' }
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'clucksense-backend',
      timezone: 'Asia/Manila',
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api/auth/login', loginLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/farms', farmRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/audit-logs', auditLogRoutes);
  app.use('/api/me', meDutyRouter);
  app.use('/api/duty', farmDutyRouter);
  app.use('/api/cameras', cameraRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api/live', liveRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/ml', mlRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized error handler: never leaks stack traces, DB credentials, keys, or raw numbers
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }

    logger.error('Unhandled API error', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
