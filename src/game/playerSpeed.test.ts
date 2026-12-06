import { describe, expect, it } from 'vitest';
import { FLEE } from '../tuning.ts';
import { rushing, SpeedEstimator } from './playerSpeed.ts';

/** A seeded uniform random in [0, 1). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * Walks straight along x at `speed` for `seconds` at `fps`, with uniform tracking jitter of ±`jitter` metres per axis
 * and a sideways sway of `sway` metres at 2 Hz; returns the speed readings after the first second.
 */
function walk(speed: number, seconds: number, fps: number, jitter = 0, sway = 0, seed = 1): number[] {
  const random = seeded(seed);
  const estimator = new SpeedEstimator();
  const dt = 1 / fps;
  const readings: number[] = [];
  for (let i = 0; i * dt < seconds; i++) {
    const t = i * dt;
    const x = speed * t + (random() * 2 - 1) * jitter;
    const z = sway * Math.sin(2 * Math.PI * 2 * t) + (random() * 2 - 1) * jitter;
    const v = estimator.update(x, z, i === 0 ? 0 : dt);
    if (t >= 1) readings.push(v);
  }
  return readings;
}

describe('SpeedEstimator', () => {
  it('reads close to zero for a still camera with tracking jitter', () => {
    for (const fps of [30, 60, 90]) expect(Math.max(...walk(0, 5, fps, 0.01))).toBeLessThan(0.15);
  });

  it('tracks a steady walk at any frame rate', () => {
    for (const fps of [30, 60, 90]) {
      const r = walk(0.8, 5, fps, 0.01);
      expect(Math.min(...r)).toBeGreaterThan(0.65);
      expect(Math.max(...r)).toBeLessThan(0.95);
    }
  });

  it('keeps a normal child walk with jitter and sway below the rush speed', () => {
    for (const speed of [0.6, 0.75, 0.9]) expect(Math.max(...walk(speed, 6, 60, 0.015, 0.04, speed * 10))).toBeLessThan(FLEE.rushSpeed);
  });

  it('reaches the rush speed within a second of rushing', () => {
    const estimator = new SpeedEstimator();
    let x = 0;
    let t = 0;
    for (; t < 2; t += 1 / 60) estimator.update(x, 0, 1 / 60);
    for (; t < 3; t += 1 / 60) estimator.update((x += 1.3 / 60), 0, 1 / 60);
    expect(estimator.speed).toBeGreaterThan(FLEE.rushSpeed);
  });

  it('ignores a single tracking jump', () => {
    const estimator = new SpeedEstimator();
    let worst = 0;
    for (let i = 0; i < 300; i++) worst = Math.max(worst, estimator.update(i < 150 ? 0 : 0.5, 0, 1 / 60));
    expect(worst).toBeLessThan(0.05);
  });
});

describe('rushing', () => {
  it('needs both nearness and speed', () => {
    expect(rushing(2, 1.3)).toBe(true);
    expect(rushing(FLEE.alertDistance + 0.1, 2)).toBe(false);
    expect(rushing(1, 0.8)).toBe(false);
  });
});
