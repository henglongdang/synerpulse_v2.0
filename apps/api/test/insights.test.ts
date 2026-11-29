import { describe, expect, it } from 'vitest';
import type { SmartTipDTO } from '@synerpulse/shared';
import { dropRepeatedCategoryTips } from '../src/modules/insights/service';

const tip = (id: string, kind: SmartTipDTO['kind']): SmartTipDTO => ({ id, kind, severity: 'info', title: id, detail: '', basis: '' });

describe('smart tips: one tip per category (S4-3)', () => {
  it('drops "higher than usual" when the same category is over or near its budget', () => {
    const tips = [
      tip('over:ent', 'over_limit'),
      tip('near:groc', 'near_limit'),
      tip('usual:ent', 'above_usual'),
      tip('usual:groc', 'above_usual'),
      tip('usual:transport', 'above_usual'),
      tip('goal:g1', 'goal_behind'),
    ];
    expect(dropRepeatedCategoryTips(tips).map((t) => t.id)).toEqual(['over:ent', 'near:groc', 'usual:transport', 'goal:g1']);
  });

  it('keeps "higher than usual" in the personal view, where budget tips are not shown', () => {
    const tips = [tip('usual:ent', 'above_usual')];
    expect(dropRepeatedCategoryTips(tips)).toEqual(tips);
  });
});
