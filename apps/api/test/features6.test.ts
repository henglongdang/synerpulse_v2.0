/**
 * Session 6 features: split expenses & settle up, the spending calendar, the weekly budget and the
 * forecast's low-income range. Runs against the fictional sample household (owner Merriwyn, admin
 * Pellan, contributor Lunetta limited to Groceries + Dining out, viewer Lirien).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, allocateEvenly, daysInMonth, startOfWeek, todayInZone } from '@synerpulse/shared';
import { client, createTestEnv, registerUser, type Client, type TestEnv } from './helpers';
import { seed, SAMPLE_PASSWORD, SAMPLE_USERS } from '../src/db/seed';
import { suggestSettlements } from '../src/modules/splits/service';

const TZ = 'America/Los_Angeles';
let env: TestEnv;
let hid: string;
let base: string;
const people: Record<'merriwyn' | 'pellan' | 'lunetta' | 'lirien', { c: Client; id: string }> = {} as never;

async function signIn(i: number) {
  const c = client(env.app);
  const r = await c.post('/api/auth/login', { email: SAMPLE_USERS[i]!.email, password: SAMPLE_PASSWORD });
  expect(r.status).toBe(200);
  return { c, id: r.body.user.id as string };
}
const net = (b: { members: { userId: string; netCents: number }[] }, id: string) => b.members.find((m) => m.userId === id)?.netCents ?? 0;

beforeAll(async () => {
  env = await createTestEnv();
  ({ householdId: hid } = await seed(env.database.db, { timezone: TZ }));
  base = `/api/households/${hid}`;
  people.merriwyn = await signIn(0);
  people.pellan = await signIn(1);
  people.lunetta = await signIn(2);
  people.lirien = await signIn(3);
});
afterAll(() => env.close());

async function newSharedExpense(c: Client, amountCents: number, description: string, category = 'Groceries') {
  const accounts = (await c.get(`${base}/accounts`)).body.accounts as { id: string; name: string }[];
  const cats = (await c.get(`${base}/categories`)).body.categories as { id: string; name: string }[];
  const res = await c.post(`${base}/transactions`, {
    accountId: accounts.find((a) => a.name === 'Joint Checking')!.id,
    type: 'expense',
    amountCents,
    date: todayInZone(TZ),
    description,
    categoryId: cats.find((x) => x.name === category)!.id,
  });
  expect(res.status).toBe(201);
  return res.body.transaction as { id: string; version: number };
}

describe('split expenses & settle up', () => {
  it('seeds balances that reconcile: splits minus settlements', async () => {
    const b = (await people.merriwyn.c.get(`${base}/balances`)).body.balances;
    expect(b.members.reduce((s: number, m: { netCents: number }) => s + m.netCents, 0)).toBe(0); // money is conserved
    expect(b.recentSplits).toHaveLength(3);
    expect(b.settlements).toHaveLength(1);
    // Merriwyn owes Pellan half the brake repair; Pellan and Lunetta owe Merriwyn for two dinners; Pellan paid Merriwyn $40.
    expect(net(b, people.lunetta.id)).toBeLessThan(0);
    expect(b.suggestions.length).toBeLessThanOrEqual(b.members.filter((m: { netCents: number }) => m.netCents !== 0).length - 1);
  });

  it('splits an expense, notifies the others, and moves the balances by exactly their shares', async () => {
    const before = (await people.merriwyn.c.get(`${base}/balances`)).body.balances;
    const t = await newSharedExpense(people.merriwyn.c, 90_01, 'Shared groceries run');
    const shares = allocateEvenly(90_01, 3);
    const res = await people.merriwyn.c.put(`${base}/transactions/${t.id}/split`, {
      paidBy: people.merriwyn.id,
      shares: [people.merriwyn.id, people.pellan.id, people.lunetta.id].map((userId, i) => ({ userId, amountCents: shares[i] })),
    });
    expect(res.status).toBe(200);
    expect(res.body.split.paidBy.id).toBe(people.merriwyn.id);
    expect(res.body.split.shares.reduce((s: number, x: { amountCents: number }) => s + x.amountCents, 0)).toBe(90_01);
    const after = (await people.merriwyn.c.get(`${base}/balances`)).body.balances;
    expect(net(after, people.merriwyn.id) - net(before, people.merriwyn.id)).toBe(shares[1]! + shares[2]!);
    expect(net(after, people.lunetta.id) - net(before, people.lunetta.id)).toBe(-shares[2]!);
    const notes = (await people.lunetta.c.get('/api/notifications')).body.items as { title: string }[];
    expect(notes.some((n) => n.title.includes('Shared groceries run'))).toBe(true);
    expect((await people.merriwyn.c.get(`${base}/transactions/${t.id}`)).body.transaction.isSplit).toBe(true);
  });

  it('validates the split', async () => {
    const t = await newSharedExpense(people.merriwyn.c, 50_00, 'Validation target');
    const url = `${base}/transactions/${t.id}/split`;
    const sumWrong = await people.merriwyn.c.put(url, { paidBy: people.merriwyn.id, shares: [{ userId: people.merriwyn.id, amountCents: 20_00 }, { userId: people.pellan.id, amountCents: 20_00 }] });
    expect(sumWrong.status).toBe(400);
    expect(sumWrong.body.error.details.shares).toBeDefined();
    const payerOnly = await people.merriwyn.c.put(url, { paidBy: people.merriwyn.id, shares: [{ userId: people.merriwyn.id, amountCents: 25_00 }, { userId: people.merriwyn.id, amountCents: 25_00 }] });
    expect(payerOnly.status).toBe(400); // duplicate person
    const outsider = await registerUser(env.app);
    const stranger = await people.merriwyn.c.put(url, { paidBy: people.merriwyn.id, shares: [{ userId: people.merriwyn.id, amountCents: 25_00 }, { userId: outsider.id, amountCents: 25_00 }] });
    expect(stranger.status).toBe(404);
    // Viewers can't split; outsiders can't even see the entry.
    expect((await people.lirien.c.put(url, { paidBy: people.merriwyn.id, shares: [{ userId: people.merriwyn.id, amountCents: 25_00 }, { userId: people.lirien.id, amountCents: 25_00 }] })).status).toBe(403);
    expect((await outsider.c.get(url)).status).toBe(404);
  });

  it('refuses to split income or private-account entries', async () => {
    const accounts = (await people.pellan.c.get(`${base}/accounts`)).body.accounts as { id: string; name: string; visibility: string }[];
    const priv = accounts.find((a) => a.visibility === 'private')!;
    const p = await people.pellan.c.post(`${base}/transactions`, { accountId: priv.id, type: 'expense', amountCents: 10_00, date: todayInZone(TZ), description: 'Private coffee' });
    expect(p.status).toBe(201);
    const res = await people.pellan.c.put(`${base}/transactions/${p.body.transaction.id}/split`, { paidBy: people.pellan.id, shares: [{ userId: people.pellan.id, amountCents: 5_00 }, { userId: people.merriwyn.id, amountCents: 5_00 }] });
    expect(res.status).toBe(400);
  });

  it('drops the split when the amount changes, and says so in the history', async () => {
    const t = await newSharedExpense(people.merriwyn.c, 30_00, 'Will change');
    await people.merriwyn.c.put(`${base}/transactions/${t.id}/split`, { paidBy: people.merriwyn.id, shares: [{ userId: people.merriwyn.id, amountCents: 15_00 }, { userId: people.pellan.id, amountCents: 15_00 }] });
    expect((await people.merriwyn.c.patch(`${base}/transactions/${t.id}`, { expectedVersion: t.version, description: 'Renamed only' })).status).toBe(200);
    expect((await people.merriwyn.c.get(`${base}/transactions/${t.id}/split`)).body.split).not.toBeNull(); // a rename keeps it
    expect((await people.merriwyn.c.patch(`${base}/transactions/${t.id}`, { expectedVersion: t.version + 1, amountCents: 31_00 })).status).toBe(200);
    expect((await people.merriwyn.c.get(`${base}/transactions/${t.id}/split`)).body.split).toBeNull();
    const history = (await people.merriwyn.c.get(`${base}/transactions/${t.id}/history`)).body.revisions as { changes: { field: string }[] }[];
    expect(history.some((r) => r.changes.some((c) => c.field === 'split'))).toBe(true);
  });

  it('records and removes a settle-up payment', async () => {
    const before = (await people.merriwyn.c.get(`${base}/balances`)).body.balances;
    const res = await people.lunetta.c.post(`${base}/settlements`, { fromUserId: people.lunetta.id, toUserId: people.merriwyn.id, amountCents: 12_34, date: todayInZone(TZ), note: 'Venmo' });
    expect(res.status).toBe(201);
    expect(net(res.body.balances, people.lunetta.id) - net(before, people.lunetta.id)).toBe(12_34);
    const id = res.body.balances.settlements.find((s: { note: string }) => s.note === 'Venmo').id;
    expect((await people.pellan.c.delete(`${base}/settlements/${id}`)).status).toBe(204); // admins may remove
    expect(net((await people.merriwyn.c.get(`${base}/balances`)).body.balances, people.lunetta.id)).toBe(net(before, people.lunetta.id));
    expect((await people.lirien.c.post(`${base}/settlements`, { fromUserId: people.lirien.id, toUserId: people.merriwyn.id, amountCents: 1_00, date: todayInZone(TZ) })).status).toBe(403);
    expect((await people.merriwyn.c.post(`${base}/settlements`, { fromUserId: people.merriwyn.id, toUserId: people.merriwyn.id, amountCents: 1_00, date: todayInZone(TZ) })).status).toBe(400);
  });

  it('suggests the fewest payments, largest debts first', () => {
    const s = suggestSettlements([
      { userId: 'a', name: 'A', netCents: 60_00 },
      { userId: 'b', name: 'B', netCents: 10_00 },
      { userId: 'c', name: 'C', netCents: -45_00 },
      { userId: 'd', name: 'D', netCents: -25_00 },
    ]);
    expect(s.map((x) => `${x.from.id}>${x.to.id}:${x.amountCents}`)).toEqual(['c>a:4500', 'd>a:1500', 'd>b:1000']);
    expect(suggestSettlements([{ userId: 'a', name: 'A', netCents: 0 }])).toEqual([]);
  });
});

describe('spending calendar', () => {
  it('returns every day of the month, totals that match the budget, and the bills still to come', async () => {
    const today = todayInZone(TZ);
    const month = today.slice(0, 7);
    const cal = (await people.merriwyn.c.get(`${base}/calendar?month=${month}`)).body.calendar;
    expect(cal.days).toHaveLength(daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7))));
    expect(cal.totalSpendCents).toBe(cal.days.reduce((s: number, d: { spendCents: number }) => s + d.spendCents, 0));
    expect(cal.typicalDailySpendCents).toBeGreaterThan(0);
    for (const b of cal.bills as { date: string; status: string }[]) {
      expect(b.date.slice(0, 7)).toBe(month);
      expect(b.status === 'scheduled' ? b.date > today : true).toBe(true);
    }
    expect((await people.merriwyn.c.get(`${base}/calendar?month=2026-13`)).status).toBe(400);
  });
});

describe('weekly budget', () => {
  it('spreads the monthly plan over the week and leaves bill-paid categories out', async () => {
    const today = todayInZone(TZ);
    const w = (await people.merriwyn.c.get(`${base}/budget-week?date=${today}`)).body.week;
    expect(w.start).toBe(startOfWeek(today));
    expect(w.end).toBe(addDays(w.start, 6));
    expect(w.elapsedDays).toBeGreaterThanOrEqual(1);
    expect(w.excludedBillCategories).toBeGreaterThan(0); // Housing (rent), Childcare, ...
    expect(w.lines.some((l: { categoryName: string }) => l.categoryName === 'Housing')).toBe(false);
    const groceries = w.lines.find((l: { categoryName: string }) => l.categoryName === 'Groceries');
    // Groceries are budgeted at $820/month in the current month: about 7/30 of that per week.
    expect(groceries.allowanceCents).toBeGreaterThan(17_000);
    expect(groceries.allowanceCents).toBeLessThan(20_000);
    expect(w.totalAllowanceCents).toBe(w.lines.reduce((s: number, l: { allowanceCents: number }) => s + l.allowanceCents, 0));
  });
});

describe('forecast range', () => {
  it('adds a low-income projection only when income is expected and irregular', async () => {
    const expected = (await people.merriwyn.c.post(`${base}/forecast`, { horizonMonths: 3 })).body.forecast;
    expect(expected.lowIncome).not.toBeNull(); // Pellan's freelance income has a lower minimum
    expect(expected.lowIncome.periods).toHaveLength(expected.baseline.periods.length);
    expect(expected.lowIncome.endBalanceCents).toBeLessThan(expected.baseline.endBalanceCents);
    const conservative = (await people.merriwyn.c.post(`${base}/forecast`, { horizonMonths: 3, incomeMode: 'conservative' })).body.forecast;
    expect(conservative.lowIncome).toBeNull();
    const withScenario = (await people.merriwyn.c.post(`${base}/forecast`, { horizonMonths: 3, adjustments: [{ kind: 'expense_change', categoryId: null, basisPoints: -1000 }] })).body.forecast;
    expect(withScenario.lowIncome.endBalanceCents).toBeLessThan(withScenario.scenario.endBalanceCents); // the range follows the scenario
  });
});
