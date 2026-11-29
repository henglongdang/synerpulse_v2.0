/**
 * Spending calendar (session 6): a month grid, Monday first, each day shaded by how much was spent
 * (one sequential hue; days with no spending stay paper-white), dots for bills and income due, and a
 * weekly total at the end of each row. Each day is a button that opens its details, and the table
 * view lists every day (dataviz rule: every chart has a table view).
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { scaleLinear } from 'd3-scale';
import type { SpendingCalendarDTO } from '@synerpulse/shared/client';
import { money } from '../lib/format';
import { TableView } from './charts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function SpendingCalendar({ cal, currency, today, dayLink }: { cal: SpendingCalendarDTO; currency: string; today: string; dayLink: (date: string) => string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const first = cal.days[0]?.date ?? `${cal.month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  // Scale to ordinary days, not the extremes: a rent day would otherwise flatten every other day
  // into the same pale shade. The top of the scale is the larger of the 90th-percentile spending day
  // and twice the median one; bigger days (rent, a repair) simply cap at the darkest shade.
  const spending = cal.days.map((d) => d.spendCents).filter((v) => v > 0).sort((a, b) => a - b);
  const quantile = (q: number) => (spending.length ? spending[Math.min(spending.length - 1, Math.floor(q * spending.length))]! : 0);
  const max = Math.max(1, quantile(0.9), quantile(0.5) * 2);
  const shade = scaleLinear<string>().domain([0, max]).range(['#dcf6e0', '#0c3e28']).clamp(true);
  const billsOn = (date: string) => cal.bills.filter((b) => b.date === date);
  type Cell = { kind: 'blank' } | { kind: 'day'; day: SpendingCalendarDTO['days'][number] };
  const cells: Cell[] = [...Array.from({ length: lead }, (): Cell => ({ kind: 'blank' })), ...cal.days.map((day): Cell => ({ kind: 'day', day }))];
  while (cells.length % 7) cells.push({ kind: 'blank' });
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const sel = selected ? cal.days.find((d) => d.date === selected) : null;
  const fmt = (c: number) => money(c, currency, { noCents: true });
  const dayName = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

  return (
    <div className="spend-cal">
      <div className="spend-cal-grid" role="grid" aria-label={`Daily spending, ${cal.month}`}>
        <div className="spend-cal-row spend-cal-head" role="row">
          {WEEKDAYS.map((d) => (
            <span key={d} role="columnheader">
              {d}
            </span>
          ))}
          <span role="columnheader" className="spend-cal-weekhead">
            Week
          </span>
        </div>
        {weeks.map((week, wi) => {
          const weekTotal = week.reduce((s, c) => s + (c.kind === 'day' ? c.day.spendCents : 0), 0);
          return (
            <div key={wi} className="spend-cal-row" role="row">
              {week.map((c, ci) => {
                if (c.kind === 'blank') return <span key={ci} className="spend-cal-blank" role="gridcell" />;
                const d = c.day;
                const future = d.date > today;
                const bills = billsOn(d.date);
                const dark = d.spendCents > max * 0.45;
                const label = `${dayName(d.date)}: ${future ? 'upcoming' : `${fmt(d.spendCents)} spent, ${d.count} ${d.count === 1 ? 'entry' : 'entries'}`}${
                  bills.length ? `; ${bills.map((b) => `${b.label} ${fmt(b.amountCents)}`).join(', ')}` : ''
                }`;
                return (
                  <span key={ci} role="gridcell">
                    <button
                      type="button"
                      className={`spend-cal-day${future ? ' future' : ''}${d.date === today ? ' today' : ''}${selected === d.date ? ' selected' : ''}`}
                      style={!future && d.spendCents > 0 ? { background: shade(d.spendCents), color: dark ? 'var(--ink-on-dark)' : 'var(--ink-900)' } : undefined}
                      aria-label={label}
                      aria-pressed={selected === d.date}
                      onClick={() => setSelected((s) => (s === d.date ? null : d.date))}
                    >
                      <span className="spend-cal-num">{Number(d.date.slice(8, 10))}</span>
                      {bills.length > 0 && (
                        <span className="spend-cal-dots" aria-hidden>
                          {bills.slice(0, 3).map((b, i) => (
                            <span key={i} className={`spend-cal-dot ${b.kind}`} />
                          ))}
                        </span>
                      )}
                    </button>
                  </span>
                );
              })}
              <span role="gridcell" className="spend-cal-week num">
                {weekTotal > 0 ? fmt(weekTotal) : '—'}
              </span>
            </div>
          );
        })}
      </div>

      <div className="spend-cal-legend">
        <span className="spend-cal-ramp">
          <span>Less</span>
          <span className="ramp" aria-hidden />
          <span>{money(max, currency, { noCents: true })}+ spent</span>
        </span>
        <span className="legend-item">
          <span className="spend-cal-dot bill" aria-hidden /> Bill due
        </span>
        <span className="legend-item">
          <span className="spend-cal-dot income" aria-hidden /> Income due
        </span>
      </div>

      {sel && (
        <div className="spend-cal-detail" role="status">
          <div className="spread">
            <strong>{dayName(sel.date)}</strong>
            {sel.date <= today && sel.count > 0 && (
              <Link className="small" to={dayLink(sel.date)}>
                See the day’s entries
              </Link>
            )}
          </div>
          {sel.date <= today && (
            <div className="small muted">
              {fmt(sel.spendCents)} spent{sel.incomeCents ? ` · ${fmt(sel.incomeCents)} received` : ''} · {sel.count} {sel.count === 1 ? 'entry' : 'entries'}
              {cal.typicalDailySpendCents > 0 && sel.spendCents > 0 ? ` · ${sel.spendCents >= cal.typicalDailySpendCents ? 'above' : 'below'} a typical day (${fmt(cal.typicalDailySpendCents)})` : ''}
            </div>
          )}
          {billsOn(sel.date).map((b, i) => (
            <div key={i} className="small spread">
              <span>
                <span className={`spend-cal-dot ${b.kind}`} aria-hidden /> {b.label} <span className="muted">· {b.status === 'paid' ? 'paid' : 'scheduled'}</span>
              </span>
              <span className="num">
                {b.kind === 'bill' ? '−' : '+'}
                {fmt(b.amountCents)}
              </span>
            </div>
          ))}
          {sel.date > today && billsOn(sel.date).length === 0 && <div className="small muted">Nothing scheduled.</div>}
        </div>
      )}

      <TableView
        caption={`Daily spending, ${cal.month}`}
        columns={['Date', 'Spent', 'Received', 'Entries', 'Bills and income due']}
        rows={cal.days.map((d) => [
          d.date,
          d.date > today ? '—' : fmt(d.spendCents),
          d.date > today ? '—' : fmt(d.incomeCents),
          d.date > today ? '—' : d.count,
          billsOn(d.date)
            .map((b) => `${b.label} ${b.kind === 'bill' ? '−' : '+'}${fmt(b.amountCents)}`)
            .join('; ') || '—',
        ])}
      />
    </div>
  );
}
