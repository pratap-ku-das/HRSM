import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { createV1Router } from './v1/api.js';
import { createRazorpayWebhookRouter } from './v1/subscription/webhookRoute.js';
import { razorpayService } from './v1/subscription/razorpayClient.js';
import { ensureDefaultPlans } from './v1/subscription/subscriptionManager.js';
import { provisionCompanyWorkspace, registerCompanySchema } from './v1/tenantProvisioning.js';
import { normalizeDatabaseUrl } from './databaseUrl.js';
import { startNotificationWorkers } from './v1/pushNotifications.js';

dotenv.config();

const app = express();
const databaseUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
const prisma = new PrismaClient(databaseUrl ? { datasourceUrl: databaseUrl } : undefined);
const PORT = Number(process.env.PORT || 3001);

// Railway terminates HTTPS in front of this service. Trust exactly that proxy hop so
// rate limiting uses the real client IP instead of rejecting X-Forwarded-For.
app.set('trust proxy', 1);

// --------------------------------------------------------
// SECURITY MIDDLEWARE
// --------------------------------------------------------

// SEC-FIX: Restrict CORS to known origins. Set WEB_APP_URL (comma-separated) in Railway.
// Android native clients do not send an Origin header and are unaffected by CORS.
const allowedOriginsRaw = process.env.WEB_APP_URL || process.env.APP_BASE_URL || 'http://localhost:5173';
const allowedOrigins = allowedOriginsRaw.split(',').map((s) => s.trim()).filter(Boolean);
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests without Origin header (mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      callback(new Error(`CORS: Origin not allowed — ${origin}`));
    },
    credentials: true,
  })
);

// SEC-FIX: Add security headers via helmet.
// contentSecurityPolicy is disabled because the SPA uses inline styles from Vite/Tailwind;
// configure it with a nonce in a future hardening phase.
// crossOriginEmbedderPolicy is disabled because Razorpay checkout loads in an iframe.
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

app.use(express.json({
  limit: '1mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  }
}));
// Secure Razorpay Webhook listener (receives POST /api/webhooks/razorpay)
app.use('/api', createRazorpayWebhookRouter(prisma));
app.use('/api/v1', createV1Router(prisma));
app.get(['/downloads/OrbitHR.apk', '/downloads/orbithr-android.apk'], (_req, res) => {
  const apkPath = path.resolve('public/downloads/OrbitHR.apk');
  if (!existsSync(apkPath)) {
    return res.status(404).json({ error: 'Android APK package not found on server.' });
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Cache-Control', 'no-cache');
  res.download(apkPath, 'OrbitHR.apk');
});

// Healthcheck
app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'OK', database: 'CONNECTED', timestamp: new Date().toISOString() });
  } catch (error: any) {
    res.status(500).json({ status: 'ERROR', database: 'DISCONNECTED', message: error.message });
  }
});

// --------------------------------------------------------
// AUTHENTICATION & COMPANY REGISTRATION
// --------------------------------------------------------

// SEC-FIX: The legacy passwordless login endpoint is retired.
// It returned a full user+company object for any valid email without verifying a password.
// All clients must use POST /api/v1/auth/login which requires email + password.
app.post('/api/auth/login', (_req, res) => {
  res.status(410).json({
    error: 'This endpoint has been retired. Use POST /api/v1/auth/login with your email and password.',
  });
});

const registerCompanyLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many company registration attempts. Please try again later.' },
});

app.post('/api/auth/register-company', registerCompanyLimiter, async (req, res) => {
  try {
    const parsed = registerCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return res.status(400).json({ error: firstIssue?.message || 'Invalid registration details.' });
    }
    const result = await provisionCompanyWorkspace(prisma, parsed.data, req.ip || '127.0.0.1');
    return res.json(result);
  } catch (error: any) {
    if (error?.status && error.status < 500) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('[REGISTER_COMPANY_ERROR]', error?.message || error);
    return res.status(500).json({ error: 'Company registration failed. Please try again or contact support.' });
  }
});

// Retired insecure prototype. Attendance must use the authenticated v1 challenge,
// employee face match and single-use proof-token flow.
app.post('/api/attendance/mobile-verify', (_req, res) => {
  res.status(410).json({ error: 'This endpoint has been retired. Use /api/v1/me/face/challenge, /api/v1/me/face/verify and /api/v1/me/attendance/punch.' });
});

// The pre-v1 REST surface (/api/employees, /api/settings/:companyId, ...) has been
// removed; web and Android clients use /api/v1 exclusively. Unknown API paths get a
// JSON 404 rather than Express's default HTML page.
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found. Use /api/v1.' });
});

const distPath = path.resolve('dist');

// Explicit SEO Endpoints for Search Engine Bots (Googlebot, Bingbot)
app.get('/robots.txt', (_req, res) => {
  const robotsDist = path.join(distPath, 'robots.txt');
  const robotsPublic = path.resolve('public', 'robots.txt');
  const target = existsSync(robotsDist) ? robotsDist : existsSync(robotsPublic) ? robotsPublic : null;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'all');
  if (target) {
    res.sendFile(target);
  } else {
    res.send("User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /app/\nSitemap: https://hr.balajione.dev/sitemap.xml\n");
  }
});

app.get('/sitemap.xml', (_req, res) => {
  const sitemapDist = path.join(distPath, 'sitemap.xml');
  const sitemapPublic = path.resolve('public', 'sitemap.xml');
  const target = existsSync(sitemapDist) ? sitemapDist : existsSync(sitemapPublic) ? sitemapPublic : null;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'all');
  if (target) {
    res.sendFile(target);
  } else {
    res.status(404).send('<?xml version="1.0" encoding="UTF-8"?><error>Sitemap not found</error>');
  }
});

if (existsSync(path.join(distPath, 'index.html'))) {
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/downloads/')) return next();
    return res.sendFile(path.join(distPath, 'index.html'));
  });
}

const startServer = async () => {
  try {
    await prisma.$connect();
    await ensureDefaultPlans(prisma).catch((err) =>
      console.warn('[SUBSCRIPTION_PLAN_INIT_WARN]', err?.message)
    );
    if (razorpayService.isConfigured()) {
      console.log(`[RAZORPAY_INIT] Razorpay client active with Key ID: ${razorpayService.getKeyId()}`);
    } else {
      console.log('[RAZORPAY_INIT] Razorpay credentials not detected; subscriptions will operate in test mode.');
    }
    const stopNotificationWorkers = startNotificationWorkers(prisma);
    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`HRMS PostgreSQL backend running on port ${PORT}`);
    });

    let shuttingDown = false;
    const shutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      stopNotificationWorkers();
      console.log(`${signal} received; shutting down.`);
      server.close(async () => {
        await prisma.$disconnect();
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10_000).unref();
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (error) {
    console.error('Backend startup failed: PostgreSQL is unavailable.', error instanceof Error ? error.message : 'Unknown error');
    await prisma.$disconnect();
    process.exit(1);
  }
};

export { app, prisma };

if (process.env.NODE_ENV !== 'test') {
  void startServer();
}
