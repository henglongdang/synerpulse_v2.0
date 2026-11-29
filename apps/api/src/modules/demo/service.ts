import { eq, inArray, like, sql } from 'drizzle-orm';
import { DEMO_EMAIL_DOMAIN } from '@synerpulse/shared';
import type { DB } from '../../db/client';
import { accounts, households, settlements, transactionSplits, users } from '../../db/schema';
import { SAMPLE_HOUSEHOLD_NAME, seed } from '../../db/seed';
import { deps } from '../../lib/deps';
import { logger } from '../../lib/logger';

/**
 * Public demo lifecycle: the fictional sample household is (re)created from the seed script.
 * Resetting deletes the sample household(s) and the demo users (their sessions go with them),
 * then seeds a fresh copy, so whatever visitors changed is undone.
 */
export async function resetDemo(db: DB, timezone: string = deps().config.demoTimezone): Promise<void> {
  const sampleHouseholds = (await db.select({ id: households.id }).from(households).where(eq(households.isSample, true))).map((h) => h.id);
  await db.transaction(async (tx) => {
    if (sampleHouseholds.length) {
      await tx.delete(accounts).where(inArray(accounts.householdId, sampleHouseholds));
      await tx.delete(households).where(inArray(households.id, sampleHouseholds));
    }
    await tx.delete(users).where(like(users.email, `%@${DEMO_EMAIL_DOMAIN}`));
  });
  // The server usually runs in UTC; the demo household gets a real zone so its "today" matches visitors' (S4-1).
  await seed(db, { timezone });
}

/**
 * Seeds the demo if missing, and resets it once it is older than `maxAgeHours`.
 * Age-based (not a fixed timer) so it stays correct on hosts that sleep idle services.
 * Returns what it did.
 */
export async function ensureDemo(db: DB, maxAgeHours: number, now = new Date(), timezone: string = deps().config.demoTimezone): Promise<'created' | 'reset' | 'fresh'> {
  const [existing] = await db
    .select({ id: households.id, name: households.name, createdAt: households.createdAt, timezone: households.timezone })
    .from(households)
    .where(eq(households.isSample, true))
    .limit(1);
  if (!existing) {
    await resetDemo(db, timezone);
    return 'created';
  }
  const expired = maxAgeHours > 0 && now.getTime() - existing.createdAt.getTime() >= maxAgeHours * 3_600_000;
  // A demo seeded before split & settle existed (session 6) has neither splits nor settlements;
  // re-seed it so a deploy shows the feature at once rather than after the next daily reset.
  const [splitCount] = await db.select({ n: sql<number>`count(*)::int` }).from(transactionSplits).where(eq(transactionSplits.householdId, existing.id));
  const [settlementCount] = await db.select({ n: sql<number>`count(*)::int` }).from(settlements).where(eq(settlements.householdId, existing.id));
  const predatesSplits = (splitCount?.n ?? 0) === 0 && (settlementCount?.n ?? 0) === 0;
  // A demo seeded with older sample names (renamed in session 7) is replaced at once too.
  const outdatedNames = existing.name !== SAMPLE_HOUSEHOLD_NAME;
  // A changed DEMO_TIMEZONE takes effect at once instead of at the next scheduled reset.
  if (expired || existing.timezone !== timezone || predatesSplits || outdatedNames) {
    await resetDemo(db, timezone);
    return 'reset';
  }
  return 'fresh';
}

export function startDemoScheduler(): () => void {
  const { config, db } = deps();
  if (!config.demoMode) return () => {};
  const check = () =>
    ensureDemo(db, config.demoResetHours)
      .then((r) => r !== 'fresh' && logger.info(`Demo household ${r}`))
      .catch((e) => logger.error({ err: e.message }, 'demo check failed'));
  void check();
  const timer = setInterval(() => void check(), 3_600_000);
  timer.unref();
  return () => clearInterval(timer);
}
