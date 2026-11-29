import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';
import { isValidTimeZone } from '@synerpulse/shared';
import { parseTrustProxy } from './lib/proxy';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1')
  .optional();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  /** postgres://… for PostgreSQL. When unset, an embedded PGlite database is used (development). */
  DATABASE_URL: z.string().optional(),
  /** Directory for the embedded PGlite database, or "memory://" for an ephemeral one. */
  PGLITE_DIR: z.string().default('./data/pglite'),
  /** Production refuses to start on the embedded database unless this is true (accounts would vanish on hosts with ephemeral disks). */
  ALLOW_EMBEDDED_DB: bool,
  /** Max PostgreSQL connections per process (keep small on low-memory hosts). */
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(5),
  /** Public origin of the web app (CSRF origin check, links in emails). Defaults to the URL Render assigns (RENDER_EXTERNAL_URL), then to the local dev server. */
  APP_ORIGIN: z.string().url().optional(),
  RENDER_EXTERNAL_URL: z.string().url().optional(),
  /** Set to "true" by Render on every service. */
  RENDER: z.string().optional(),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  COOKIE_SECURE: bool,
  /** true (1 hop), false, a hop count, or "cloudflare" (1 hop + Cloudflare edges; use on Render). See lib/proxy.ts. */
  TRUST_PROXY: z.string().optional(),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(20).default(5),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** When set, the API also serves the built web app from this directory (single-origin deploy). */
  WEB_DIST_DIR: z.string().optional(),
  EMAIL_TRANSPORT: z.enum(['console', 'smtp', 'disabled']).default('console'),
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().default('SynerPulse <no-reply@synerpulse.local>'),
  RATE_LIMIT_ENABLED: bool,
  /** Background alert sweep interval (minutes). 0 disables the scheduler. */
  ALERT_SWEEP_MINUTES: z.coerce.number().int().min(0).max(1440).default(60),
  /** Public demo: load the fictional sample household at startup, lock its accounts, reset it on a schedule. */
  DEMO_MODE: bool,
  DEMO_RESET_HOURS: z.coerce.number().min(0).max(720).default(24),
  /** Time zone of the demo household (servers usually run in UTC). A change resets the demo at the next check. */
  DEMO_TIMEZONE: z.string().refine(isValidTimeZone, { message: 'Unknown time zone' }).default('America/Los_Angeles'),
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const e = parsed.data;
  const isProd = e.NODE_ENV === 'production';
  if (isProd && e.EMAIL_TRANSPORT === 'smtp' && !e.SMTP_URL) {
    throw new Error('EMAIL_TRANSPORT=smtp requires SMTP_URL');
  }
  return {
    env: e.NODE_ENV,
    isProd,
    isTest: e.NODE_ENV === 'test',
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    pgliteDir: e.PGLITE_DIR,
    allowEmbeddedDb: e.ALLOW_EMBEDDED_DB ?? false,
    dbPoolMax: e.DB_POOL_MAX,
    appOrigin: (e.APP_ORIGIN ?? e.RENDER_EXTERNAL_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
    sessionTtlMs: e.SESSION_TTL_DAYS * 86_400_000,
    cookieSecure: e.COOKIE_SECURE ?? isProd,
    trustProxy: parseTrustProxy(e.TRUST_PROXY, e.RENDER === 'true'),
    uploadDir: path.resolve(e.UPLOAD_DIR),
    maxUploadBytes: Math.round(e.MAX_UPLOAD_MB * 1024 * 1024),
    logLevel: e.NODE_ENV === 'test' ? 'silent' : e.LOG_LEVEL,
    webDistDir: e.WEB_DIST_DIR ? path.resolve(e.WEB_DIST_DIR) : undefined,
    emailTransport: e.EMAIL_TRANSPORT,
    smtpUrl: e.SMTP_URL,
    emailFrom: e.EMAIL_FROM,
    rateLimitEnabled: e.RATE_LIMIT_ENABLED ?? e.NODE_ENV !== 'test',
    alertSweepMinutes: e.NODE_ENV === 'test' ? 0 : e.ALERT_SWEEP_MINUTES,
    demoMode: e.DEMO_MODE ?? false,
    demoResetHours: e.DEMO_RESET_HOURS,
    demoTimezone: e.DEMO_TIMEZONE,
  };
}
