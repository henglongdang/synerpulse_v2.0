import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { deps } from './lib/deps';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './lib/errors';
import { csrfGuard, loadHousehold, requireAuth } from './lib/http';
import { apiLimiter } from './lib/rateLimit';
import { expressTrustProxy, proxySummary } from './lib/proxy';
import { loadSession } from './modules/auth/session';
import { authRouter } from './modules/auth/routes';
import { householdRouter, householdsRootRouter } from './modules/households/routes';
import { accountsRouter } from './modules/accounts/routes';
import { categoriesRouter } from './modules/categories/routes';
import { transactionsRouter } from './modules/transactions/routes';
import { planningRouter } from './modules/planning/routes';
import { dashboardRouter } from './modules/dashboard/routes';
import { rulesRouter } from './modules/rules/routes';
import { activityRouter, notificationsRouter } from './modules/activity/routes';
import { importsRouter } from './modules/imports/routes';
import { privacyRouter } from './modules/privacy/routes';
import { telemetryRouter } from './modules/telemetry/routes';
import { splitsRouter } from './modules/splits/routes';
import { providerStatuses } from './services/providers';
import { DEMO_PASSWORD } from '@synerpulse/shared';
import { SAMPLE_USERS } from './db/seed';

/** What each sample role can do, shown on the sign-in page's demo buttons. */
const DEMO_ROLE_SUMMARY: Record<(typeof SAMPLE_USERS)[number]['role'], string> = {
  owner: 'Full access to every page and setting',
  admin: 'Manages budgets, bills, accounts and members',
  contributor: 'Adds entries; edits only Groceries and Dining out',
  viewer: 'Reads and comments; can’t change anything',
};

/** Written into apps/web/index.html, replaced with the public origin when the page is served. */
export const ORIGIN_PLACEHOLDER = '__SYNERPULSE_ORIGIN__';

export function createApp() {
  const { config } = deps();
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy !== false) app.set('trust proxy', expressTrustProxy(config.trustProxy));

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'"], // inline style attributes used for chart geometry
          'img-src': ["'self'", 'data:', 'blob:'],
          'font-src': ["'self'", 'data:'],
          'connect-src': ["'self'"],
          'frame-ancestors': ["'none'"],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
          'manifest-src': ["'self'"],
          'worker-src': ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      xFrameOptions: { action: 'deny' }, // matches the CSP's frame-ancestors 'none'
      referrerPolicy: { policy: 'same-origin' },
      hsts: config.isProd ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );

  // Minimal access log — method, path and status only (never bodies or query strings).
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api')) logger.info({ m: req.method, p: req.path.replace(/[0-9a-f-]{36}/gi, ':id'), s: res.statusCode, ms: Date.now() - start }, 'request');
    });
    next();
  });

  const api = Router();
  api.use(express.json({ limit: '1.2mb' })); // CSV imports are the largest JSON payload (≤1 MB)
  api.use(cookieParser());
  api.use(apiLimiter);
  api.use(csrfGuard);
  api.use(loadSession);
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store'); // financial data must not be cached by browsers or proxies
    next();
  });

  // `database` lets monitoring catch a production server that lost its DATABASE_URL: the embedded
  // database lives on the instance disk, which many hosts wipe on every restart.
  // `proxy` (no addresses) shows from outside whether rate limits see real visitors (S4-7).
  api.get('/health', (req, res) =>
    res.json({ ok: true, database: config.databaseUrl ? 'postgres' : 'embedded', proxy: proxySummary(config.trustProxy, req) }),
  );
  api.get('/integrations', requireAuth, (_req, res) => res.json({ providers: providerStatuses() }));
  // Public demo availability (the demo credentials are intentionally public, and only these are exposed).
  api.get('/demo', (_req, res) =>
    res.json(
      config.demoMode
        ? {
            enabled: true,
            // `email` (the owner) is kept for older clients; `accounts` lists one sign-in per role.
            email: SAMPLE_USERS[0].email,
            password: DEMO_PASSWORD,
            resetHours: config.demoResetHours,
            accounts: SAMPLE_USERS.map((u) => ({ role: u.role, name: u.name, email: u.email, summary: DEMO_ROLE_SUMMARY[u.role] })),
          }
        : { enabled: false },
    ),
  );
  // Public server facts the sign-in pages need. In development the console transport is the intended email channel.
  api.get('/meta', (_req, res) => res.json({ emailDelivery: !config.isProd || deps().email.transport === 'smtp' }));
  api.use('/', telemetryRouter);
  api.use('/auth', authRouter);
  api.use('/me', privacyRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/', householdsRootRouter);

  const hh = Router({ mergeParams: true });
  hh.use(loadHousehold);
  hh.use('/accounts', accountsRouter);
  hh.use('/categories', categoriesRouter);
  hh.use('/transactions', transactionsRouter);
  hh.use('/rules', rulesRouter);
  hh.use('/activity', activityRouter);
  hh.use('/imports', importsRouter);
  hh.use('/', planningRouter);
  hh.use('/', dashboardRouter);
  hh.use('/', splitsRouter);
  hh.use('/', householdRouter);
  api.use('/households/:householdId', requireAuth, hh);

  api.use(notFoundHandler);
  app.use('/api', api);

  // Single-origin production deploy: serve the built web app with SPA fallback.
  if (config.webDistDir && fs.existsSync(path.join(config.webDistDir, 'index.html'))) {
    const dist = config.webDistDir;
    // Link-preview tags need absolute URLs, so the public origin is filled in once at startup.
    const indexHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8').replaceAll(ORIGIN_PLACEHOLDER, config.appOrigin);
    const sendIndex = (res: express.Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(indexHtml);
    };
    app.get('/index.html', (_req, res) => sendIndex(res));
    app.use(
      express.static(dist, {
        index: false,
        setHeaders(res, file) {
          if (/[\\/]assets[\\/]/.test(file)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          else res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );
    app.get(/^(?!\/api\/).*/, (req, res) => {
      // A missing file (robots.txt, favicon.ico, sitemap.xml, an old asset) is a real 404, not the
      // app's HTML with status 200. App routes never end in a file extension.
      if (/\.[a-z0-9]+$/i.test(req.path)) {
        res.status(404).type('text/plain').send('Not found');
        return;
      }
      sendIndex(res);
    });
  }

  app.use(errorHandler);
  return app;
}
