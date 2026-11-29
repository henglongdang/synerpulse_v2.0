import { Router } from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { createSettlementSchema, formatCents, setSplitSchema } from '@synerpulse/shared';
import { householdMembers, settlements, transactionSplits } from '../../db/schema';
import { db } from '../../lib/deps';
import { newId } from '../../lib/crypto';
import { badRequest, forbidden, notFound, parse } from '../../lib/errors';
import { currentHousehold, currentUser, idParam, requireCap } from '../../lib/http';
import { logActivity } from '../../lib/activity';
import { notify } from '../notifications/service';
import { canEditTxn, getVisibleTransaction } from '../transactions/service';
import { getSplit, householdBalances } from './service';

export const splitsRouter = Router({ mergeParams: true });

splitsRouter.get('/transactions/:txnId/split', async (req, res) => {
  const h = currentHousehold(req);
  const id = idParam(req, 'txnId', 'Transaction');
  await getVisibleTransaction(db(), h, currentUser(req), id);
  res.json({ split: await getSplit(db(), h.id, id) });
});

/** Create or replace the split of an expense. Shares must add up to the expense exactly. */
splitsRouter.put('/transactions/:txnId/split', async (req, res) => {
  const h = currentHousehold(req);
  const user = currentUser(req);
  const id = idParam(req, 'txnId', 'Transaction');
  const row = await getVisibleTransaction(db(), h, user, id);
  if (!canEditTxn(h, user, { ...row.t, accountVisibility: row.accountVisibility, accountOwner: row.accountOwner })) throw forbidden('You can’t edit this entry');
  if (row.t.type !== 'expense') throw badRequest('Only expenses can be split');
  if (row.accountVisibility !== 'shared') throw badRequest('Expenses on private accounts can’t be split, because the others can’t see them');
  const input = parse(setSplitSchema, req.body);
  const total = Math.abs(Number(row.t.amountCents));
  const sum = input.shares.reduce((s, x) => s + x.amountCents, 0);
  if (sum !== total) {
    throw badRequest(`Shares add up to ${formatCents(sum, h.currency)}, but the expense is ${formatCents(total, h.currency)}`, {
      shares: ['Shares must add up to the expense'],
    });
  }
  const people = [...new Set([input.paidBy, ...input.shares.map((s) => s.userId)])];
  const found = await db()
    .select({ userId: householdMembers.userId })
    .from(householdMembers)
    .where(and(eq(householdMembers.householdId, h.id), inArray(householdMembers.userId, people)));
  if (found.length !== people.length) throw notFound('Member');
  if (!input.shares.some((s) => s.userId !== input.paidBy)) throw badRequest('Include at least one person other than the payer');

  await db().transaction(async (tx) => {
    await tx.delete(transactionSplits).where(eq(transactionSplits.transactionId, id));
    await tx.insert(transactionSplits).values(
      input.shares.map((s) => ({ transactionId: id, householdId: h.id, paidBy: input.paidBy, userId: s.userId, shareCents: s.amountCents, createdBy: user.id })),
    );
    await logActivity(tx, {
      householdId: h.id,
      actorId: user.id,
      entityType: 'transaction',
      entityId: id,
      action: 'split',
      summary: `split “${row.t.description}” (${formatCents(total, h.currency)}) between ${input.shares.length} people`,
    });
    for (const s of input.shares) {
      if (s.userId === user.id || s.userId === input.paidBy) continue;
      await notify(tx, {
        userId: s.userId,
        householdId: h.id,
        type: 'system',
        title: `Your share of “${row.t.description}” is ${formatCents(s.amountCents, h.currency)}`,
        body: `${user.name} split this expense. See who owes what under Household → Split & settle.`,
        link: '/household?tab=splits',
      });
    }
  });
  res.json({ split: await getSplit(db(), h.id, id) });
});

splitsRouter.delete('/transactions/:txnId/split', async (req, res) => {
  const h = currentHousehold(req);
  const user = currentUser(req);
  const id = idParam(req, 'txnId', 'Transaction');
  const row = await getVisibleTransaction(db(), h, user, id);
  if (!canEditTxn(h, user, { ...row.t, accountVisibility: row.accountVisibility, accountOwner: row.accountOwner })) throw forbidden('You can’t edit this entry');
  await db().transaction(async (tx) => {
    const removed = await tx.delete(transactionSplits).where(eq(transactionSplits.transactionId, id)).returning({ userId: transactionSplits.userId });
    if (removed.length) {
      await logActivity(tx, { householdId: h.id, actorId: user.id, entityType: 'transaction', entityId: id, action: 'unsplit', summary: `removed the split on “${row.t.description}”` });
    }
  });
  res.status(204).end();
});

splitsRouter.get('/balances', async (req, res) => {
  res.json({ balances: await householdBalances(db(), currentHousehold(req).id) });
});

/** Record a payment between two members that settles (part of) a balance. */
splitsRouter.post('/settlements', requireCap('transactions.create'), async (req, res) => {
  const h = currentHousehold(req);
  const user = currentUser(req);
  const input = parse(createSettlementSchema, req.body);
  const found = await db()
    .select({ userId: householdMembers.userId })
    .from(householdMembers)
    .where(and(eq(householdMembers.householdId, h.id), inArray(householdMembers.userId, [input.fromUserId, input.toUserId])));
  if (found.length !== 2) throw notFound('Member');
  const id = newId();
  await db().transaction(async (tx) => {
    await tx.insert(settlements).values({ id, householdId: h.id, fromUserId: input.fromUserId, toUserId: input.toUserId, amountCents: input.amountCents, date: input.date, note: input.note || null, createdBy: user.id });
    await logActivity(tx, {
      householdId: h.id,
      actorId: user.id,
      entityType: 'settlement',
      entityId: id,
      action: 'settled',
      summary: `recorded a ${formatCents(input.amountCents, h.currency)} settle-up payment`,
      metadata: { fromUserId: input.fromUserId, toUserId: input.toUserId },
    });
    for (const uid of [input.fromUserId, input.toUserId]) {
      if (uid === user.id) continue;
      await notify(tx, {
        userId: uid,
        householdId: h.id,
        type: 'system',
        title: `${formatCents(input.amountCents, h.currency)} settle-up recorded`,
        body: `${user.name} recorded a payment that settles shared costs.`,
        link: '/household?tab=splits',
      });
    }
  });
  res.status(201).json({ balances: await householdBalances(db(), h.id) });
});

splitsRouter.delete('/settlements/:settlementId', async (req, res) => {
  const h = currentHousehold(req);
  const user = currentUser(req);
  const id = idParam(req, 'settlementId', 'Settlement');
  const [s] = await db().select().from(settlements).where(and(eq(settlements.id, id), eq(settlements.householdId, h.id)));
  if (!s) throw notFound('Settlement');
  if (s.createdBy !== user.id && h.role !== 'owner' && h.role !== 'admin') throw forbidden('Only the person who recorded it, or an admin, can remove it');
  await db().transaction(async (tx) => {
    await tx.delete(settlements).where(eq(settlements.id, id));
    await logActivity(tx, { householdId: h.id, actorId: user.id, entityType: 'settlement', entityId: id, action: 'settlement_removed', summary: `removed a ${formatCents(Number(s.amountCents), h.currency)} settle-up payment` });
  });
  res.status(204).end();
});
