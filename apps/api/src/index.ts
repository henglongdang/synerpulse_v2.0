import { bootstrap } from './bootstrap';
import { loadConfig } from './config';
import { createApp } from './app';
import { deps } from './lib/deps';
import { logger } from './lib/logger';
import { startAlertScheduler } from './modules/alerts/service';
import { purgeExpiredSessions } from './modules/auth/session';
import { startDemoScheduler } from './modules/demo/service';

async function main() {
  const preflight = loadConfig();
  if (preflight.isProd && !preflight.databaseUrl && !preflight.allowEmbeddedDb) {
    // Without PostgreSQL the embedded database lives on the instance disk. Hosts such as Render's
    // free plan wipe that disk on every restart, deploy and wake from sleep, so accounts would
    // silently vanish ("I registered, now it says I have no account"). Refuse instead.
    logger.fatal(
      'DATABASE_URL is not set. Refusing to start in production on the embedded database, because accounts would be lost whenever the instance restarts. Attach PostgreSQL (DATABASE_URL), or set ALLOW_EMBEDDED_DB=true for a throwaway trial on a persistent disk. See docs/DEPLOYMENT.md.',
    );
    process.exit(1);
  }
  const { database, config } = await bootstrap({ config: preflight });
  const app = createApp();
  const server = app.listen(config.port, () => {
    logger.info(
      `SynerPulse API listening on :${config.port} (${config.env}${config.demoMode ? ', public demo on' : ''}) · database: ${database.driver}${database.driver === 'pglite' ? ` (${config.pgliteDir})` : ''} · email: ${deps().email.transport}${config.webDistDir ? ` · serving web app from ${config.webDistDir}` : ''}`,
    );
  });
  if (config.isProd && database.driver === 'pglite') {
    logger.warn(
      'DATABASE_URL is not set: running the EMBEDDED database inside this process. Fine for a quick trial, but it needs ~300-400 MB of extra RAM and data lives on the instance disk. Attach PostgreSQL (DATABASE_URL) for real use — see docs/DEPLOYMENT.md.',
    );
  }
  const stopScheduler = startAlertScheduler();
  const stopDemo = startDemoScheduler();
  const purge = setInterval(() => void purgeExpiredSessions().catch(() => undefined), 6 * 3_600_000);
  purge.unref();

  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    stopScheduler();
    stopDemo();
    server.close(() => {
      void database.close().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err: { message: err.message, stack: err.stack } }, 'failed to start');
  process.exit(1);
});
