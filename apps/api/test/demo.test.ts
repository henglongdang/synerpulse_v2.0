import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { client, createTestEnv, registerUser, type Client, type TestEnv } from './helpers';
import { ensureDemo, resetDemo } from '../src/modules/demo/service';
import { eq } from 'drizzle-orm';
import { SAMPLE_HOUSEHOLD_NAME, SAMPLE_PASSWORD, SAMPLE_USERS } from '../src/db/seed';
import { households, settlements, transactionSplits } from '../src/db/schema';

let env: TestEnv;
let merriwyn: Client;
let hid: string;

async function signInMary() {
  const c = client(env.app);
  const r = await c.post('/api/auth/login', { email: SAMPLE_USERS[0].email, password: SAMPLE_PASSWORD });
  expect(r.status).toBe(200);
  return c;
}

beforeAll(async () => {
  env = await createTestEnv();
  await resetDemo(env.database.db);
  merriwyn = await signInMary();
  hid = (await merriwyn.get('/api/auth/me')).body.households[0].id;
});
afterAll(() => env.close());

describe('public demo accounts', () => {
  it('can explore and edit the demo household’s finances', async () => {
    const accounts = (await merriwyn.get(`/api/households/${hid}/accounts`)).body.accounts;
    const res = await merriwyn.post(`/api/households/${hid}/transactions`, {
      accountId: accounts[0].id,
      type: 'expense',
      amountCents: 1234,
      date: accounts[0].openingDate,
      description: 'Visitor test entry',
    });
    expect(res.status).toBe(201);
  });

  it.each([
    ['change the password', (c: Client) => c.post('/api/auth/password/change', { currentPassword: SAMPLE_PASSWORD, newPassword: 'hijacked-password' })],
    ['rename the profile', (c: Client) => c.patch('/api/auth/me', { name: 'Hijacked' })],
    ['delete the account', (c: Client) => c.delete('/api/me', { password: SAMPLE_PASSWORD })],
    ['delete the household', (c: Client) => c.delete(`/api/households/${hid}`, { confirmName: 'Fenwhistle-Sorrelind Household' })],
    ['rename the household', (c: Client) => c.patch(`/api/households/${hid}`, { name: 'Hijacked' })],
    ['invite outsiders', (c: Client) => c.post(`/api/households/${hid}/invitations`, { role: 'viewer' })],
    ['create another household', (c: Client) => c.post('/api/households', { name: 'Elsewhere' })],
  ])('cannot %s (403 demo_locked)', async (_what, act) => {
    const res = await act(merriwyn);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('demo_locked');
  });

  it('cannot sign other visitors out or remove members', async () => {
    const sessions = (await merriwyn.get('/api/auth/sessions')).body.sessions;
    expect((await merriwyn.delete(`/api/auth/sessions/${sessions[0].id}`)).status).toBe(403);
    const members = (await merriwyn.get(`/api/households/${hid}/members`)).body.members;
    const pellan = members.find((m: { email: string }) => m.email === SAMPLE_USERS[1].email);
    expect((await merriwyn.delete(`/api/households/${hid}/members/${pellan.userId}`)).status).toBe(403);
  });

  it('never emails password-reset links for demo accounts', async () => {
    const before = env.email.outbox.length;
    const res = await client(env.app).post('/api/auth/password/forgot', { email: SAMPLE_USERS[0].email });
    expect(res.status).toBe(200);
    expect(env.email.outbox.length).toBe(before);
  });

  it('does not restrict ordinary accounts', async () => {
    const u = await registerUser(env.app);
    expect((await u.c.post('/api/households', { name: 'Mine' })).status).toBe(201);
    expect((await u.c.patch('/api/auth/me', { name: 'Renamed' })).status).toBe(200);
  });

  it('reset restores the original sample and signs visitors out', async () => {
    expect((await merriwyn.get(`/api/households/${hid}/transactions?q=Visitor`)).body.total).toBe(1);
    await resetDemo(env.database.db);
    expect((await merriwyn.get('/api/auth/me')).status).toBe(401);
    const fresh = await signInMary();
    const newHid = (await fresh.get('/api/auth/me')).body.households[0].id;
    expect((await fresh.get(`/api/households/${newHid}/transactions?q=Visitor`)).body.total).toBe(0);
    expect((await fresh.get(`/api/households/${newHid}/members`)).body.members).toHaveLength(4);
  });

  it('resets by age, so it stays correct on hosts that sleep idle servers', async () => {
    expect(await ensureDemo(env.database.db, 24)).toBe('fresh');
    expect(await ensureDemo(env.database.db, 24, new Date(Date.now() + 25 * 3_600_000))).toBe('reset');
    expect(await ensureDemo(env.database.db, 0, new Date(Date.now() + 999 * 3_600_000))).toBe('fresh'); // 0 = never reset
  });

  it('seeds the demo in DEMO_TIMEZONE, and a changed zone resets it at once (S4-1)', async () => {
    const tzOf = async () => {
      const c = await signInMary();
      return (await c.get('/api/auth/me')).body.households[0].timezone as string;
    };
    await resetDemo(env.database.db, 'America/Los_Angeles');
    expect(await tzOf()).toBe('America/Los_Angeles');
    expect(await ensureDemo(env.database.db, 24, new Date(), 'America/Los_Angeles')).toBe('fresh');
    expect(await ensureDemo(env.database.db, 24, new Date(), 'Europe/Berlin')).toBe('reset');
    expect(await tzOf()).toBe('Europe/Berlin');
    // The test config's default zone (America/Los_Angeles) is what the scheduler uses.
    expect(await ensureDemo(env.database.db, 24)).toBe('reset');
    expect(await tzOf()).toBe('America/Los_Angeles');
  });

  it('back-dates members, keeps a realistic card balance and uses fictional merchants (S4-5, S4-15)', async () => {
    const c = await signInMary();
    const h = (await c.get('/api/auth/me')).body.households[0].id;
    const members = (await c.get(`/api/households/${h}/members`)).body.members as { joinedAt: string }[];
    const sixMonthsAgo = Date.now() - 150 * 86_400_000;
    for (const m of members) expect(new Date(m.joinedAt).getTime()).toBeLessThan(sixMonthsAgo);
    const accounts = (await c.get(`/api/households/${h}/accounts`)).body.accounts as { type: string; balanceCents: number; creditLimitCents: number | null }[];
    const card = accounts.find((a) => a.type === 'credit_card')!;
    expect(card.balanceCents).toBeLessThan(0); // owes money: not drifting into credit
    expect(-card.balanceCents).toBeLessThan(card.creditLimitCents!);
    expect((await c.get(`/api/households/${h}/transactions?q=Fortnite`)).body.total).toBe(0);
  });

  it('re-seeds a demo that predates split & settle, so a deploy shows the feature at once', async () => {
    await resetDemo(env.database.db, 'America/Los_Angeles');
    expect(await ensureDemo(env.database.db, 24, new Date(), 'America/Los_Angeles')).toBe('fresh');
    // Simulate an older demo: no splits and no settlements.
    await env.database.db.delete(transactionSplits);
    await env.database.db.delete(settlements);
    expect(await ensureDemo(env.database.db, 24, new Date(), 'America/Los_Angeles')).toBe('reset');
    expect(await ensureDemo(env.database.db, 24, new Date(), 'America/Los_Angeles')).toBe('fresh');
  });

  it('re-seeds a demo that still carries older sample names', async () => {
    await resetDemo(env.database.db, 'America/Los_Angeles');
    await env.database.db.update(households).set({ name: 'Okafor-Lin Household' }).where(eq(households.isSample, true));
    expect(await ensureDemo(env.database.db, 24, new Date(), 'America/Los_Angeles')).toBe('reset');
    const [h] = await env.database.db.select({ name: households.name }).from(households).where(eq(households.isSample, true));
    expect(h!.name).toBe(SAMPLE_HOUSEHOLD_NAME);
  });

  it('exposes the demo login only when demo mode is on', async () => {
    const res = await request(env.app).get('/api/demo');
    expect(res.body).toEqual({ enabled: false });
  });
});
