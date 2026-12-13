import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorHandler } from './src/middleware/error.ts';
import adminRouter from './src/routes/admin.ts';
import authRouter from './src/routes/auth.ts';
import bookingsRouter from './src/routes/bookings.ts';
import dashboardRouter from './src/routes/dashboard.ts';
import reportsRouter from './src/routes/reports.ts';
import usersRouter from './src/routes/users.ts';
import vehicleTypesRouter from './src/routes/vehicleTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

app.set('trust proxy', 1);

// Security headers (CSP, X-Frame-Options, and COOP disabled for iframe preview & Firebase Auth popup)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: false,
    xFrameOptions: false,
  }),
);

// Strict origin CORS allowlist (never wildcard * on authenticated routes)
const allowedOrigins = new Set<string>(['http://localhost:3000', 'http://127.0.0.1:3000']);
if (process.env['APP_URL']) {
  allowedOrigins.add(process.env['APP_URL'].replace(/\/$/, ''));
}
if (process.env['CORS_ORIGIN']) {
  for (const origin of process.env['CORS_ORIGIN'].split(',')) {
    const trimmed = origin.trim().replace(/\/$/, '');
    if (trimmed) allowedOrigins.add(trimmed);
  }
}

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/$/, '');
      if (allowedOrigins.has(cleanOrigin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  }),
);

app.use(express.json({ limit: '1mb' }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded. Please slow down and try again.' },
});

app.use('/api', apiLimiter);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'vehicle-service-manager' });
});

// Mount REST API modules
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/vehicle-types', vehicleTypesRouter);
app.use('/api/bookings', bookingsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/reports', reportsRouter);
app.use('/api', adminRouter);

// API 404 fallback
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Centralized error handler
app.use(errorHandler);

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vehicle Service Manager server listening on 0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
