/**
 * Spot illustrations for empty states, onboarding and the offline screen (session 6).
 *
 * One consistent style, drawn on a 160×120 grid: a soft mint blob behind, objects outlined in
 * forest ink (2px, round joins), white and light-leaf fills, and at most two accents (Pulse green,
 * Signal blue) from the logo palette. They are decorative: always `aria-hidden`, and the empty
 * state's heading and text carry the meaning. These are original drawings, not the logo
 * (brand/README.md forbids redrawing the logo).
 */
import type { ReactNode } from 'react';

export type IllustrationName = 'ledger' | 'goals' | 'calendar' | 'inbox' | 'activity' | 'offline' | 'split' | 'budget' | 'forecast';

const INK = 'var(--forest-800)';
const LEAF = 'var(--leaf-300)';
const MINT = 'var(--leaf-100)';
const PULSE = 'var(--pulse-500)';
const SIGNAL = 'var(--signal-600)';
const PAPER = 'var(--surface)';

const stroke = { stroke: INK, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

function Frame({ children }: { children: ReactNode }) {
  return (
    <svg className="illustration" viewBox="0 0 160 120" width="160" height="120" aria-hidden focusable="false">
      <path d="M26 72c-6-26 14-50 46-54s60 8 64 34-14 50-50 52-54-6-60-32z" fill={MINT} />
      {children}
    </svg>
  );
}

const ART: Record<IllustrationName, ReactNode> = {
  // A receipt with ledger lines and a pen.
  ledger: (
    <>
      <path d="M54 22h46v74l-6-4-6 4-6-4-6 4-6-4-6 4-6-4-4 4z" fill={PAPER} {...stroke} />
      <path d="M62 36h30M62 46h22M62 56h30M62 66h16" {...stroke} />
      <circle cx="90" cy="76" r="4" fill={PULSE} />
      <path d="M108 40l14-14 6 6-14 14-8 2z" fill={LEAF} {...stroke} />
    </>
  ),
  // A savings jar with coins and a flag on top.
  goals: (
    <>
      <path d="M58 44h44v6c6 4 8 10 8 18v18c0 6-4 10-10 10H60c-6 0-10-4-10-10V68c0-8 2-14 8-18z" fill={PAPER} {...stroke} />
      <path d="M56 38h48v6H56z" fill={LEAF} {...stroke} />
      <circle cx="72" cy="80" r="7" fill={PULSE} {...stroke} />
      <circle cx="88" cy="74" r="7" fill={LEAF} {...stroke} />
      <path d="M80 38V16" {...stroke} />
      <path d="M80 16h16l-4 5 4 5H80" fill={SIGNAL} {...stroke} />
    </>
  ),
  // A month calendar with one day ringed and a check.
  calendar: (
    <>
      <rect x="46" y="28" width="68" height="62" rx="6" fill={PAPER} {...stroke} />
      <path d="M46 44h68" {...stroke} />
      <path d="M60 22v12M100 22v12" {...stroke} />
      {[0, 1, 2, 3].map((c) => [0, 1, 2].map((r) => <rect key={`${c}${r}`} x={54 + c * 14} y={52 + r * 12} width="8" height="6" rx="1.5" fill={MINT} />))}
      <circle cx="96" cy="67" r="8" fill="none" stroke={SIGNAL} strokeWidth="2" />
      <circle cx="116" cy="86" r="11" fill={PULSE} {...stroke} />
      <path d="M111 86l4 4 7-8" {...stroke} />
    </>
  ),
  // A bell with a check: all caught up.
  inbox: (
    <>
      <path d="M62 78c4-4 4-10 4-20 0-10 6-18 14-18s14 8 14 18c0 10 0 16 4 20z" fill={PAPER} {...stroke} />
      <path d="M74 84a6 6 0 0012 0" {...stroke} />
      <path d="M80 34v6" {...stroke} />
      <circle cx="104" cy="44" r="11" fill={PULSE} {...stroke} />
      <path d="M99 44l4 4 7-8" {...stroke} />
      <path d="M46 56c-2-6 0-12 4-16M114 70c3 4 3 9 1 13" stroke={LEAF} strokeWidth="2" strokeLinecap="round" fill="none" />
    </>
  ),
  // Two speech bubbles: a conversation around an entry.
  activity: (
    <>
      <path d="M44 34h48a6 6 0 016 6v22a6 6 0 01-6 6H62l-10 9v-9h-8a6 6 0 01-6-6V40a6 6 0 016-6z" fill={PAPER} {...stroke} />
      <path d="M50 46h30M50 55h20" {...stroke} />
      <path d="M118 56H86a6 6 0 00-6 6v16a6 6 0 006 6h22l9 8v-8h1a6 6 0 006-6V62a6 6 0 00-6-6z" fill={LEAF} {...stroke} />
      <circle cx="92" cy="70" r="2.5" fill={INK} />
      <circle cx="102" cy="70" r="2.5" fill={INK} />
      <circle cx="112" cy="70" r="2.5" fill={INK} />
    </>
  ),
  // A cloud with the connection crossed out.
  offline: (
    <>
      <path d="M52 82a16 16 0 012-32 22 22 0 0142-6 16 16 0 0114 38z" fill={PAPER} {...stroke} />
      <path d="M70 66a16 16 0 0120 0M74 72a9 9 0 0112 0" {...stroke} />
      <circle cx="80" cy="77" r="2" fill={INK} />
      <path d="M58 44l44 40" stroke={SIGNAL} strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  // Two people with a coin passing between them.
  split: (
    <>
      <circle cx="54" cy="46" r="10" fill={LEAF} {...stroke} />
      <path d="M38 84c0-12 7-20 16-20s16 8 16 20z" fill={PAPER} {...stroke} />
      <circle cx="106" cy="46" r="10" fill={PAPER} {...stroke} />
      <path d="M90 84c0-12 7-20 16-20s16 8 16 20z" fill={LEAF} {...stroke} />
      <path d="M68 34c8-8 16-8 24 0" stroke={SIGNAL} strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M88 29l4 5-6 1" stroke={SIGNAL} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="80" cy="60" r="8" fill={PULSE} {...stroke} />
      <path d="M80 56v8" {...stroke} />
    </>
  ),
  // A gauge with a needle short of the limit.
  budget: (
    <>
      <path d="M44 84a36 36 0 0172 0z" fill={PAPER} {...stroke} />
      <path d="M52 84a28 28 0 0140-25" stroke={PULSE} strokeWidth="8" strokeLinecap="round" fill="none" />
      <path d="M80 84l18-22" {...stroke} />
      <circle cx="80" cy="84" r="4" fill={INK} />
      <path d="M110 60l6-4" stroke={SIGNAL} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  // A rising line with a dashed projection.
  forecast: (
    <>
      <rect x="40" y="26" width="80" height="62" rx="6" fill={PAPER} {...stroke} />
      <path d="M50 76l14-10 12 4 14-14" {...stroke} />
      <path d="M90 56l10-6 12-8" stroke={SIGNAL} strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" fill="none" />
      <circle cx="90" cy="56" r="4" fill={PULSE} {...stroke} />
      <path d="M50 82h60" stroke={LEAF} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
};

export function Illustration({ name }: { name: IllustrationName }) {
  return <Frame>{ART[name]}</Frame>;
}
