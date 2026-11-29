/**
 * Split expenses & settle up (session 6).
 *
 * The paper's interviews found shared costs being settled outside the tools ("a spreadsheet and
 * WhatsApp to confirm shared grocery payments"), and its personas include roommates and co-parents
 * whom single-user tools ignore. A split records who paid an expense and each person's share;
 * settlements record money paid between members. Balances are derived, never stored:
 *
 *   net(member) = what others owe them for expenses they paid
 *               − what they owe others for expenses others paid
 *               + settlements they paid − settlements they received
 *
 * Positive: the household owes the member. Everything is integer cents.
 */
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { BalancesDTO, MemberBalanceDTO, SettlementDTO, SplitActivityDTO, SplitDTO } from '@synerpulse/shared';
import type { Executor } from '../../db/client';
import { accounts, householdMembers, settlements, transactions, transactionSplits, users } from '../../db/schema';

/** Splits that count: the expense still exists (not soft-deleted) and sits on a shared account. */
function liveSplitFilter(householdId: string) {
  return and(eq(transactionSplits.householdId, householdId), isNull(transactions.deletedAt), eq(accounts.visibility, 'shared'));
}

export async function getSplit(exec: Executor, householdId: string, transactionId: string): Promise<SplitDTO | null> {
  const rows = await exec
    .select({ paidBy: transactionSplits.paidBy, userId: transactionSplits.userId, shareCents: transactionSplits.shareCents, name: users.name })
    .from(transactionSplits)
    .innerJoin(users, eq(users.id, transactionSplits.userId))
    .where(and(eq(transactionSplits.householdId, householdId), eq(transactionSplits.transactionId, transactionId)));
  if (!rows.length) return null;
  const payerId = rows[0]!.paidBy;
  const [payer] = await exec.select({ name: users.name }).from(users).where(eq(users.id, payerId));
  return {
    transactionId,
    paidBy: { id: payerId, name: payer?.name ?? 'Former member' },
    shares: rows
      .map((r) => ({ userId: r.userId, name: r.name, amountCents: Number(r.shareCents) }))
      .sort((a, b) => (a.userId === payerId ? -1 : b.userId === payerId ? 1 : a.name.localeCompare(b.name))),
  };
}

/** Greedy settle-up: repeatedly pay the largest debt to the largest credit. At most n−1 payments. */
export function suggestSettlements(members: MemberBalanceDTO[]): BalancesDTO['suggestions'] {
  const debtors = members.filter((m) => m.netCents < 0).map((m) => ({ ...m, left: -m.netCents }));
  const creditors = members.filter((m) => m.netCents > 0).map((m) => ({ ...m, left: m.netCents }));
  const out: BalancesDTO['suggestions'] = [];
  for (;;) {
    debtors.sort((a, b) => b.left - a.left);
    creditors.sort((a, b) => b.left - a.left);
    const d = debtors[0];
    const c = creditors[0];
    if (!d || !c || d.left === 0 || c.left === 0) break;
    const amount = Math.min(d.left, c.left);
    out.push({ from: { id: d.userId, name: d.name }, to: { id: c.userId, name: c.name }, amountCents: amount });
    d.left -= amount;
    c.left -= amount;
    if (d.left === 0) debtors.shift();
    if (c.left === 0) creditors.shift();
  }
  return out;
}

export async function householdBalances(exec: Executor, householdId: string): Promise<BalancesDTO> {
  const [members, splitRows, settlementRows] = await Promise.all([
    exec
      .select({ userId: householdMembers.userId, name: users.name })
      .from(householdMembers)
      .innerJoin(users, eq(users.id, householdMembers.userId))
      .where(eq(householdMembers.householdId, householdId)),
    exec
      .select({
        transactionId: transactionSplits.transactionId,
        paidBy: transactionSplits.paidBy,
        userId: transactionSplits.userId,
        shareCents: transactionSplits.shareCents,
        date: transactions.date,
        description: transactions.description,
        amountCents: transactions.amountCents,
      })
      .from(transactionSplits)
      .innerJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(liveSplitFilter(householdId)),
    exec.select().from(settlements).where(eq(settlements.householdId, householdId)).orderBy(desc(settlements.date), desc(settlements.createdAt)),
  ]);

  // Names for everyone mentioned, including people who have since left the household.
  const ids = new Set<string>(members.map((m) => m.userId));
  for (const r of splitRows) ids.add(r.paidBy).add(r.userId);
  for (const s of settlementRows) ids.add(s.fromUserId).add(s.toUserId).add(s.createdBy ?? s.fromUserId);
  const nameRows = ids.size ? await exec.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, [...ids])) : [];
  const nameOf = new Map(nameRows.map((r) => [r.id, r.name]));
  const name = (id: string) => nameOf.get(id) ?? 'Former member';

  const net = new Map<string, number>(members.map((m) => [m.userId, 0]));
  const add = (id: string, cents: number) => net.set(id, (net.get(id) ?? 0) + cents);
  const perTxn = new Map<string, SplitActivityDTO>();
  for (const r of splitRows) {
    const share = Number(r.shareCents);
    let a = perTxn.get(r.transactionId);
    if (!a) {
      a = { transactionId: r.transactionId, date: r.date, description: r.description, totalCents: Math.abs(Number(r.amountCents)), paidBy: { id: r.paidBy, name: name(r.paidBy) }, owedToPayerCents: 0 };
      perTxn.set(r.transactionId, a);
    }
    if (r.userId === r.paidBy) continue;
    add(r.paidBy, share);
    add(r.userId, -share);
    a.owedToPayerCents += share;
  }
  for (const s of settlementRows) {
    add(s.fromUserId, Number(s.amountCents));
    add(s.toUserId, -Number(s.amountCents));
  }

  const memberBalances: MemberBalanceDTO[] = [...net.entries()]
    .filter(([id, cents]) => cents !== 0 || members.some((m) => m.userId === id))
    .map(([id, cents]) => ({ userId: id, name: name(id), netCents: cents }))
    .sort((a, b) => b.netCents - a.netCents || a.name.localeCompare(b.name));

  return {
    members: memberBalances,
    suggestions: suggestSettlements(memberBalances),
    recentSplits: [...perTxn.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 20),
    settlements: settlementRows.slice(0, 20).map(
      (s): SettlementDTO => ({
        id: s.id,
        from: { id: s.fromUserId, name: name(s.fromUserId) },
        to: { id: s.toUserId, name: name(s.toUserId) },
        amountCents: Number(s.amountCents),
        date: s.date,
        note: s.note,
        createdBy: s.createdBy ? { id: s.createdBy, name: name(s.createdBy) } : null,
        createdAt: s.createdAt.toISOString(),
      }),
    ),
  };
}

