import { describe, expect, it } from 'vitest';
import { StabilityDetector } from './stability.ts';

const at = (x: number, y: number, z: number) => ({ x, y, z });

describe('StabilityDetector', () => {
  it('becomes stable after the hold time with small jitter', () => {
    const d = new StabilityDetector(0.03, 1);
    let last = d.push(0, at(0, 0, 0));
    for (let i = 1; i <= 10; i++) last = d.push(i / 10, at(0.01 * Math.sin(i * 4), 0.005, -0.01));
    expect(last.stable).toBe(true);
    expect(d.mean().y).toBeCloseTo(0.005, 2);
  });

  it('reports partial progress before the hold time', () => {
    const d = new StabilityDetector(0.03, 1);
    d.push(0, at(0, 0, 0));
    const s = d.push(0.5, at(0, 0, 0));
    expect(s.stable).toBe(false);
    expect(s.progress).toBeCloseTo(0.5);
  });

  it('restarts the hold when a sample jumps beyond the jitter', () => {
    const d = new StabilityDetector(0.03, 1);
    d.push(0, at(0, 0, 0));
    d.push(0.9, at(0, 0, 0));
    expect(d.push(1.0, at(0.2, 0, 0)).progress).toBe(0);
    expect(d.push(1.5, at(0.2, 0, 0)).stable).toBe(false);
    expect(d.push(2.0, at(0.2, 0, 0)).stable).toBe(true);
    expect(d.mean().x).toBeCloseTo(0.2);
  });

  it('restarts the hold after a reset', () => {
    const d = new StabilityDetector(0.03, 1);
    d.push(0, at(0, 0, 0));
    d.reset();
    expect(d.push(0.9, at(0, 0, 0)).progress).toBe(0);
  });
});
