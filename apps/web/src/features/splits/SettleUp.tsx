/**
 * Household → Split & settle (session 6): who owes whom across every split expense, the fewest
 * payments that settle everyone up, and a log of split expenses and settle-up payments.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, HandCoins, Trash2 } from 'lucide-react';
import type { BalancesDTO } from '@synerpulse/shared/client';
import { api, ApiError } from '../../lib/api';
import { useHousehold } from '../../lib/session';
import { useInvalidate, useMembers } from '../../lib/queries';
import { useToast } from '../../lib/toast';
import { localToday, money, shortDate } from '../../lib/format';
import { Avatar, Button, Dialog, EmptyState, ErrorState, Field, FormError, Input, MoneyInput, Select, Skeleton } from '../../components/ui';

type Prefill = { fromUserId: string; toUserId: string; amountCents: number };

export function SettleUp() {
  const { base, hid, currency, can, household, me } = useHousehold();
  const invalidate = useInvalidate();
  const toast = useToast();
  const [record, setRecord] = useState<Prefill | null>(null);
  const q = useQuery({ queryKey: ['balances', hid], queryFn: () => api.get<{ balances: BalancesDTO }>(`${base}/balances`).then((r) => r.balances) });
  if (q.isLoading) return <Skeleton h={200} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const b = q.data!;
  const first = (name: string) => name.split(' ')[0];
  const canRecord = can('transactions.create');
  const nothingYet = !b.recentSplits.length && !b.settlements.length;

  return (
    <div className="grid-main-side">
      <div className="stack" style={{ gap: 20 }}>
        <section className="card" aria-labelledby="bal-title">
          <div className="card-head">
            <h2 id="bal-title">Who owes whom</h2>
          </div>
          {nothingYet ? (
            <EmptyState art="split" title="Nothing split yet">
              Open an expense in the ledger and choose <strong>Split</strong> to share it. Balances across every split appear here, and you can record payments to settle up.
            </EmptyState>
          ) : (
            <>
              <ul className="list">
                {b.members.map((m) => (
                  <li key={m.userId} className="row balance-row">
                    <Avatar id={m.userId} name={m.name} />
                    <div className="row-main">
                      <div className="row-title">
                        {m.name}
                        {m.userId === me.user.id ? <span className="muted"> (you)</span> : null}
                      </div>
                      <div className="row-meta">{m.netCents > 0 ? 'Is owed' : m.netCents < 0 ? 'Owes' : 'All square'}</div>
                    </div>
                    <span className={`balance-amount ${m.netCents > 0 ? 'owed' : m.netCents < 0 ? 'owes' : ''}`}>
                      {m.netCents === 0 ? money(0, currency) : money(m.netCents, currency, { signed: true })}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="card-body stack-sm">
                <h3 style={{ fontSize: 'var(--text-base)' }}>Settle up</h3>
                {b.suggestions.length === 0 ? (
                  <p className="small muted">Everyone is square.</p>
                ) : (
                  <>
                    <p className="small muted">
                      The fewest payments that clear every balance{b.suggestions.length > 1 ? ` (${b.suggestions.length})` : ''}:
                    </p>
                    <ul className="list">
                      {b.suggestions.map((s, i) => (
                        <li key={i} className="row">
                          <div className="row-main cluster" style={{ gap: 8 }}>
                            <strong>{first(s.from.name)}</strong>
                            <ArrowRight size={16} aria-label="pays" />
                            <strong>{first(s.to.name)}</strong>
                          </div>
                          <span className="row-amount num">{money(s.amountCents, currency)}</span>
                          {canRecord && (
                            <Button size="sm" onClick={() => setRecord({ fromUserId: s.from.id, toUserId: s.to.id, amountCents: s.amountCents })}>
                              Record
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </>
          )}
        </section>

        <section className="card" aria-labelledby="splits-title">
          <div className="card-head">
            <h2 id="splits-title">Split expenses</h2>
          </div>
          {b.recentSplits.length === 0 ? (
            <p className="card-body small muted">No split expenses yet.</p>
          ) : (
            <ul className="list">
              {b.recentSplits.map((s) => (
                <li key={s.transactionId} className="row">
                  <span className="num small muted" style={{ width: 56 }}>
                    {shortDate(s.date)}
                  </span>
                  <div className="row-main">
                    <Link className="row-title" to={`/ledger?txn=${s.transactionId}`}>
                      {s.description}
                    </Link>
                    <div className="row-meta">
                      {first(s.paidBy.name)} paid {money(s.totalCents, currency)} · others owe {money(s.owedToPayerCents, currency)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="stack" style={{ gap: 20 }}>
        <section className="card" aria-labelledby="pay-title">
          <div className="card-head">
            <h2 id="pay-title">Settle-up payments</h2>
            {canRecord && (
              <Button size="sm" icon={<HandCoins size={16} />} onClick={() => setRecord({ fromUserId: me.user.id, toUserId: '', amountCents: 0 })}>
                Record
              </Button>
            )}
          </div>
          {b.settlements.length === 0 ? (
            <p className="card-body small muted">Payments between members (cash, a bank transfer, a payment app) show here once recorded.</p>
          ) : (
            <ul className="list">
              {b.settlements.map((s) => (
                <li key={s.id} className="row">
                  <div className="row-main">
                    <div className="row-title">
                      {first(s.from.name)} paid {first(s.to.name)}
                    </div>
                    <div className="row-meta">
                      {shortDate(s.date)}
                      {s.note ? ` · ${s.note}` : ''}
                    </div>
                  </div>
                  <span className="row-amount num">{money(s.amountCents, currency)}</span>
                  {(s.createdBy?.id === me.user.id || household.role === 'owner' || household.role === 'admin') && (
                    <button
                      className="icon-btn icon-btn-sm"
                      aria-label={`Remove the ${money(s.amountCents, currency)} payment from ${s.from.name}`}
                      onClick={async () => {
                        try {
                          await api.delete(`${base}/settlements/${s.id}`);
                          invalidate();
                          void q.refetch();
                        } catch (e) {
                          toast.error(e instanceof ApiError ? e.message : 'Could not remove it');
                        }
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <p className="xs muted">
          Settle-ups record money that changed hands outside SynerPulse. They change who owes whom, not your account balances. If the money moved between accounts tracked here, log that as a transfer too.
        </p>
      </div>

      {record && (
        <RecordDialog
          prefill={record}
          onClose={() => setRecord(null)}
          onSaved={() => {
            setRecord(null);
            invalidate();
            void q.refetch();
            toast.success('Payment recorded');
          }}
        />
      )}
    </div>
  );
}

function RecordDialog({ prefill, onClose, onSaved }: { prefill: Prefill; onClose: () => void; onSaved: () => void }) {
  const { base } = useHousehold();
  const members = useMembers();
  const [fromUserId, setFrom] = useState(prefill.fromUserId);
  const [toUserId, setTo] = useState(prefill.toUserId);
  const [amount, setAmount] = useState<number | null>(prefill.amountCents || null);
  const [date, setDate] = useState(localToday());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const fe = error instanceof ApiError ? error : null;
  return (
    <Dialog
      open
      onClose={onClose}
      title="Record a settle-up payment"
      footer={
        <div className="form-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await api.post(`${base}/settlements`, { fromUserId, toUserId, amountCents: amount ?? 0, date, note: note || null });
                onSaved();
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Record payment
          </Button>
        </div>
      }
    >
      <div className="form-grid">
        <FormError error={fe && !fe.details ? fe : null} />
        <div className="form-row">
          <Field label="Who paid">
            <Select value={fromUserId} onChange={(e) => setFrom(e.target.value)}>
              {(members.data ?? []).map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="To whom" error={fe?.field('toUserId')}>
            <Select value={toUserId} onChange={(e) => setTo(e.target.value)}>
              <option value="" disabled>
                Choose…
              </option>
              {(members.data ?? [])
                .filter((m) => m.userId !== fromUserId)
                .map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        <div className="form-row">
          <Field label="Amount" error={fe?.field('amountCents')}>
            <MoneyInput value={amount} onChange={(v) => setAmount(v ?? null)} />
          </Field>
          <Field label="Date" error={fe?.field('date')}>
            <Input type="date" value={date} max={localToday()} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Note (optional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Cash, bank transfer, payment app" />
        </Field>
      </div>
    </Dialog>
  );
}
