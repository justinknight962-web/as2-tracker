import { describe, expect, it } from 'vitest';
import { compareStats, parseStats, sumStats } from './stats';

describe('build stats', () => {
  it('parses "Stat: value" and percentage lines and reports bad lines', () => {
    const { stats, errors } = parseStats('Attack: 120\nCrit = 5%\n\nAttack: +30\nnonsense\nAccuracy: 1,5');
    expect(Object.fromEntries(stats)).toEqual({ Attack: 150, 'Crit %': 5, Accuracy: 1.5 });
    expect(errors).toEqual(['Line 5: “nonsense” is not “Stat: number”.']);
  });
  it('adds up several items and compares two builds', () => {
    const a = sumStats(['Attack: 10', 'Attack: 5\nDefence: 3']);
    const b = sumStats(['Attack: 20', 'HP: 100']);
    expect(compareStats(a, b)).toEqual([
      { stat: 'Attack', a: 15, b: 20, diff: 5 },
      { stat: 'Defence', a: 3, b: 0, diff: -3 },
      { stat: 'HP', a: 0, b: 100, diff: 100 },
    ]);
  });
});
