/**
 * Split an expense between household members (session 6). Shown as a tab in the entry drawer for
 * expenses on shared accounts. Shares must add up to the expense exactly; "Split equally" uses
 * exact-cent allocation so the cents always add up.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { allocateEvenly, type MemberDTO, type SplitDTO, type TransactionDTO } from '@synerpulse/shared/client';
import { api } from '../../lib/api';
import { useHousehold } from '../../lib/session';
import { useInvalidate, useMembers } from '../../lib/queries';
import { useToast } from '../../lib/toast';
import { money } from '../../lib/format';
import { Avatar, Button, EmptyState, ErrorState, FormError, MoneyInput, Select, Skeleton } from '../../components/ui';

export function SplitPanel({ txn }: { txn: TransactionDTO }) {
  const { base, hid, currency } = useHousehold();
  const members = useMembers();
  const invalidate = useInvalidate();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const q = useQuery({ queryKey: ['split', hid, txn.id], queryFn: () => api.get<{ split: SplitDTO | null }>(`${base}/transactions/${txn.id}/split`).then((r) => r.split) });

  if (q.isLoading || members.isLoading) return <Skeleton h={80} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const split = q.data ?? null;
  const total = Math.abs(txn.amountCents);

  if (editing)
    return (
      <SplitEditor
        txn={txn}
        members={members.data ?? []}
        existing={split}
        onCancel={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          void q.refetch();
          invalidate();
          toast.success('Split saved. Balances are under Household → Split & settle.');
        }}
      />
    );

  if (!split)
    return (
      <EmptyState
        art="split"
        title="Not split"
        action={
          txn.canEdit ? (
            <Button size="sm" variant="primary" icon={<Users size={16} />} onClick={() => setEditing(true)}>
              Split this expense
            </Button>
          ) : undefined
        }
      >
        Shared this cost with someone? Split it, and SynerPulse keeps a running tally of who owes whom.
      </EmptyState>
    );

  return (
    <div className="stack-sm">
      <p className="small">
        <strong>{split.paidBy.name}</strong> paid {money(total, currency)}. Each person’s share:
      </p>
      <ul className="list">
        {split.shares.map((s) => (
          <li key={s.userId} className="row">
            <Avatar id={s.userId} name={s.name} />
            <div className="row-main">
              <div className="row-title">{s.name}</div>
              <div className="row-meta">{s.userId === split.paidBy.id ? 'Paid, keeps their own share' : `Owes ${split.paidBy.name.split(' ')[0]}`}</div>
            </div>
            <span className="row-amount num">{money(s.amountCents, currency)}</span>
          </li>
        ))}
      </ul>
      {txn.canEdit && (
        <div className="cluster">
          <Button size="sm" onClick={() => setEditing(true)}>
            Change split
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await api.delete(`${base}/transactions/${txn.id}/split`);
              void q.refetch();
              invalidate();
              toast.success('Split removed');
            }}
          >
            Remove split
          </Button>
        </div>
      )}
    </div>
  );
}

function SplitEditor({ txn, members, existing, onCancel, onSaved }: { txn: TransactionDTO; members: MemberDTO[]; existing: SplitDTO | null; onCancel: () => void; onSaved: () => void }) {
  const { base, currency, me } = useHousehold();
  const total = Math.abs(txn.amountCents);
  const defaultPayer = existing?.paidBy.id ?? (members.some((m) => m.userId === txn.createdBy?.id) ? txn.createdBy!.id : me.user.id);
  const [paidBy, setPaidBy] = useState(defaultPayer);
  const [included, setIncluded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(members.map((m) => [m.userId, existing ? existing.shares.some((s) => s.userId === m.userId) : m.role !== 'viewer'])),
  );
  const [amounts, setAmounts] = useState<Record<string, number | null>>(() => Object.fromEntries((existing?.shares ?? []).map((s) => [s.userId, s.amountCents])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const people = members.filter((m) => included[m.userId]);

  const splitEqually = useMemo(
    () => () => {
      const parts = allocateEvenly(total, Math.max(1, people.length));
      setAmounts(Object.fromEntries(people.map((p, i) => [p.userId, parts[i] ?? 0])));
    },
    [people, total],
  );
  // A new split starts as an equal split among the people ticked by default.
  useEffect(() => {
    if (!existing) splitEqually();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sum = people.reduce((s, p) => s + (amounts[p.userId] ?? 0), 0);
  const mismatch = sum !== total;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.put(`${base}/transactions/${txn.id}/split`, { paidBy, shares: people.map((p) => ({ userId: p.userId, amountCents: amounts[p.userId] ?? 0 })) });
      onSaved();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="split-editor">
      <FormError error={error} />
      <label className="field">
        <span className="field-label">Who paid</span>
        <Select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name}
            </option>
          ))}
        </Select>
      </label>
      <fieldset className="split-people" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label" style={{ marginBottom: 6 }}>
          Shared between
        </legend>
        {members.map((m) => (
          <div key={m.userId} className="split-person">
            <input
              type="checkbox"
              id={`share-${m.userId}`}
              checked={Boolean(included[m.userId])}
              onChange={(e) => {
                setIncluded((x) => ({ ...x, [m.userId]: e.target.checked }));
                if (!e.target.checked) setAmounts((a) => ({ ...a, [m.userId]: null }));
              }}
            />
            <label htmlFor={`share-${m.userId}`}>
              <Avatar id={m.userId} name={m.name} />
              <span className="truncate">{m.name}</span>
            </label>
            <MoneyInput aria-label={`${m.name}’s share`} value={included[m.userId] ? amounts[m.userId] ?? null : null} disabled={!included[m.userId]} onChange={(v) => setAmounts((a) => ({ ...a, [m.userId]: v ?? null }))} />
          </div>
        ))}
      </fieldset>
      <div className="spread">
        <Button size="sm" variant="ghost" onClick={splitEqually} disabled={!people.length}>
          Split equally
        </Button>
        <span className={`split-total num ${mismatch ? 'mismatch' : ''}`} role="status">
          {money(sum, currency)} of {money(total, currency)}
          {mismatch ? ` · ${money(Math.abs(total - sum), currency)} ${sum < total ? 'left to assign' : 'too much'}` : ' · adds up'}
        </span>
      </div>
      <div className="form-actions">
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={mismatch || people.length < 2} onClick={save}>
          Save split
        </Button>
      </div>
    </div>
  );
}
