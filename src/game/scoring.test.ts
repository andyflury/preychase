import { describe, expect, it } from 'vitest';
import { SCORE } from '../tuning.ts';
import { catchPoints } from './scoring.ts';

describe('catchPoints', () => {
  it('gives the full bonus at once and the base at the escape time', () => {
    expect(SCORE.bonusShare).toBe(0.5);
    expect(catchPoints(150, 0, 80)).toBe(230);
    expect(catchPoints(150, 80, 80)).toBe(150);
    expect(catchPoints(100, 0, 80)).toBe(150);
  });

  it('falls linearly in between and rounds to tens', () => {
    expect(catchPoints(150, 40, 80)).toBe(190);
    expect(catchPoints(100, 20, 80)).toBe(140);
    expect(catchPoints(200, 60, 110)).toBe(250);
    for (let t = 0; t <= 80; t += 3) expect(catchPoints(150, t, 80) % SCORE.roundTo).toBe(0);
  });

  it('never drops below the base, even after the escape time', () => {
    expect(catchPoints(150, 95, 80)).toBe(150);
  });

  it('never rises with time', () => {
    let last = Infinity;
    for (let t = 0; t <= 80; t += 0.5) {
      const p = catchPoints(150, t, 80);
      expect(p).toBeLessThanOrEqual(last);
      last = p;
    }
  });
});
