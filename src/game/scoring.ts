import { SCORE } from '../tuning.ts';

/**
 * Points for catching an animal worth `base` points after `elapsed` of its `escapeSeconds`: the base plus a time bonus of
 * SCORE.bonusShare × base when caught at once, falling linearly to nothing at escapeSeconds; rounded to SCORE.roundTo.
 */
export function catchPoints(base: number, elapsed: number, escapeSeconds: number): number {
  const left = Math.min(1, Math.max(0, 1 - elapsed / escapeSeconds));
  return Math.round((base * (1 + SCORE.bonusShare * left)) / SCORE.roundTo) * SCORE.roundTo;
}
