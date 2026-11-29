/**
 * Spending calendar and weekly budget (session 6).
 *
 * The paper's evaluation found households wanting weekly as well as monthly views, and asking
 * "when does the money go out?". The calendar returns each day's spending plus the bills and
 * income due that month; the weekly budget spreads each month's plan over the days of a week.
 */
import { and, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import {
  addDays,
  addMonths,
  daysInMonth,
  endOfMonth,
  startOfWeek,
  type CalendarBillDTO,
  type CalendarDayDTO,
  type Scope,
  type SpendingCalendarDTO,
  type WeekBudgetDTO,
  type WeekBudgetLineDTO,
} from '@synerpulse/shared';
import type { Executor } from '../../db/client';
import { accounts, categories, recurringItems, transactions } from '../../db/schema';
import { accountVisibility } from '../accounts/service';
import { occurrences } from './recurrence';
import { listRecurring, planForMonth, spendByCategory } from './service';

async function dailyTotals(exec: Executor, householdId: string, userId: string, scope: Scope, from: string, to: string) {
  return exec
    .select({
      date: transactions.date,
      spend: sql<number>`coalesce(sum(case when ${transactions.type} = 'expense' then -${transactions.amountCents} else 0 end), 0)::bigint`,
      income: sql<number>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.amountCents} else 0 end), 0)::bigint`,
      count: sql<number>`count(*) filter (where ${transactions.type} in ('expense','income'))::int`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(and(eq(transactions.householdId, householdId), isNull(transactions.deletedAt), gte(transactions.date, from), lte(transactions.date, to), accountVisibility(householdId, userId, scope)))
    .groupBy(transactions.date);
}

export async function spendingCalendar(exec: Executor, householdId: string, userId: string, scope: Scope, month: string, today: string): Promise<SpendingCalendarDTO> {
  const from = `${month}-01`;
  const to = endOfMonth(from);
  const histFrom = addMonths(from, -3);
  const [rows, history, recurring, posted] = await Promise.all([
    dailyTotals(exec, householdId, userId, scope, from, to),
    dailyTotals(exec, householdId, userId, scope, histFrom, addDays(from, -1)),
    listRecurring(exec, householdId, userId, { scope, activeOnly: true }),
    // Bills and income already posted this month (from a schedule).
    exec
      .select({ date: transactions.date, label: recurringItems.label, amountCents: transactions.amountCents, kind: recurringItems.kind })
      .from(transactions)
      .innerJoin(recurringItems, eq(recurringItems.id, transactions.recurringId))
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(and(eq(transactions.householdId, householdId), isNull(transactions.deletedAt), gte(transactions.date, from), lte(transactions.date, to), accountVisibility(householdId, userId, scope))),
  ]);
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const days: CalendarDayDTO[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const r = byDate.get(d);
    days.push({ date: d, spendCents: Number(r?.spend ?? 0), incomeCents: Number(r?.income ?? 0), count: r?.count ?? 0 });
  }
  const bills: CalendarBillDTO[] = posted.map((p) => ({ date: p.date, label: p.label, amountCents: Math.abs(Number(p.amountCents)), kind: p.kind === 'income' ? 'income' : 'bill', status: 'paid' }));
  // Still to come: scheduled occurrences after today (or the whole month, for a future month).
  const scheduleFrom = today >= from ? addDays(today, 1) : from;
  for (const r of recurring) {
    if (scheduleFrom > to) break;
    for (const d of occurrences({ frequency: r.frequency, nextDate: r.nextDate, endDate: r.endDate }, scheduleFrom, to, 40)) {
      bills.push({ date: d, label: r.label, amountCents: r.amountCents, kind: r.kind === 'income' ? 'income' : 'bill', status: 'scheduled' });
    }
  }
  bills.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.label.localeCompare(b.label)));
  const histDays = Math.max(1, Math.round((Date.parse(from) - Date.parse(histFrom)) / 86_400_000));
  const histSpend = history.reduce((s, r) => s + Number(r.spend), 0);
  return {
    month,
    days,
    bills,
    totalSpendCents: days.reduce((s, d) => s + d.spendCents, 0),
    typicalDailySpendCents: Math.round(histSpend / histDays),
  };
}

/** The household's shared budget for the Monday–Sunday week containing `date`. */
export async function weekBudget(exec: Executor, householdId: string, userId: string, date: string, today: string): Promise<WeekBudgetDTO> {
  const start = startOfWeek(date);
  const end = addDays(start, 6);
  const months = [...new Set([start.slice(0, 7), end.slice(0, 7)])];
  const [cats, spent, prevSpent, bills, ...plans] = await Promise.all([
    exec.select().from(categories).where(eq(categories.householdId, householdId)),
    spendByCategory(exec, householdId, userId, 'household', start, end, 'expense'),
    spendByCategory(exec, householdId, userId, 'household', addDays(start, -7), addDays(start, -1), 'expense'),
    exec
      .select({ categoryId: recurringItems.categoryId })
      .from(recurringItems)
      .where(and(eq(recurringItems.householdId, householdId), eq(recurringItems.kind, 'bill'), eq(recurringItems.active, true))),
    ...months.map((m) => planForMonth(exec, householdId, m)),
  ]);
  const billCategories = new Set(bills.map((b) => b.categoryId).filter((x): x is string => Boolean(x)));
  const budgetOf = (month: string, categoryId: string) => {
    const p = plans[months.indexOf(month)];
    const item = p?.items.find((i) => i.categoryId === categoryId);
    return item ? Number(item.amountCents) : 0;
  };
  const lines: WeekBudgetLineDTO[] = [];
  let excluded = 0;
  for (const c of cats) {
    if (c.group === 'income') continue;
    if (billCategories.has(c.id)) {
      if (budgetOf(start.slice(0, 7), c.id) > 0 || (spent.get(c.id) ?? 0) > 0) excluded++;
      continue;
    }
    // Each day carries its own month's daily share, so a week spanning two months is exact.
    let allowance = 0;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const m = d.slice(0, 7);
      allowance += budgetOf(m, c.id) / daysInMonth(Number(m.slice(0, 4)), Number(m.slice(5, 7)));
    }
    const sp = spent.get(c.id) ?? 0;
    if (allowance === 0 && sp === 0) continue;
    lines.push({ categoryId: c.id, categoryName: c.name, group: c.group as WeekBudgetLineDTO['group'], allowanceCents: Math.round(allowance), spentCents: sp });
  }
  lines.sort((a, b) => b.spentCents - a.spentCents || b.allowanceCents - a.allowanceCents);
  const sumMap = (m: Map<string | null, number>) => [...m.entries()].filter(([k]) => !k || !billCategories.has(k)).reduce((s, [, v]) => s + v, 0);
  const elapsedDays = today < start ? 0 : today > end ? 7 : Math.round((Date.parse(today) - Date.parse(start)) / 86_400_000) + 1;
  return {
    start,
    end,
    elapsedDays,
    totalAllowanceCents: lines.reduce((s, l) => s + l.allowanceCents, 0),
    totalSpentCents: sumMap(spent),
    previousWeekSpentCents: sumMap(prevSpent),
    excludedBillCategories: excluded,
    lines,
  };
}
