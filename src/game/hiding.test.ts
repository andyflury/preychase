import { describe, expect, it } from 'vitest';
import { HIDING } from '../tuning.ts';
import { chooseFleeSpot, chooseHidingSpot, coverAt, HidingMemory, probeHeights, type HidingCandidate, type HidingProbe } from './hiding.ts';

/** A probe for a camera at the origin looking along -z: points with z > -0.5 are out of view, a wall at z = -3 hides what lies behind it for x < 0, and the floor map blocks x > 2. */
const probe: HidingProbe = {
  depthAt: (x, _y, z) => {
    if (z > -0.5) return null;
    const own = -z;
    return { own, real: x < 0 && own > 3 ? 3 : own + 0.02 };
  },
  lineBlocked: (x) => x > 2,
};

const heights = probeHeights(0.5);
const player = { x: 0, z: 0 };
const spot = (x: number, z: number, pathLength = 1): HidingCandidate => ({ cell: Math.round(x * 100 + z), x, z, pathLength });

describe('probeHeights', () => {
  it('spreads the probes from the low height up to the animal height', () => {
    expect(heights[0]).toBeCloseTo(HIDING.probeLow);
    expect(heights.at(-1)).toBeCloseTo(0.5);
    expect(heights.length).toBe(HIDING.probes);
  });
});

describe('coverAt', () => {
  it('tells hidden, out of view, blocked and visible apart', () => {
    expect(coverAt(probe, -1, -4, 0, heights).cover).toBe('hidden');
    expect(coverAt(probe, 0, 1, 0, heights).cover).toBe('outOfView');
    expect(coverAt(probe, 2.5, -2, 0, heights).cover).toBe('blocked');
    expect(coverAt(probe, 1, -2, 0, heights).cover).toBe('visible');
  });

  it('reports the hidden share of a partly hidden spot', () => {
    const half: HidingProbe = { depthAt: (_x, y) => ({ own: 3, real: y < 0.4 ? 2 : 4 }), lineBlocked: () => false };
    const result = coverAt(half, 0, -3, 0, heights);
    expect(result.cover).toBe('visible');
    expect(result.hiddenShare).toBeCloseTo(2 / 3);
  });

  it('needs real depth nearer than the margin', () => {
    const close: HidingProbe = { depthAt: () => ({ own: 3, real: 3 - HIDING.margin / 2 }), lineBlocked: () => false };
    expect(coverAt(close, 0, -3, 0, heights).cover).toBe('visible');
  });
});

describe('chooseHidingSpot', () => {
  it('prefers hidden in view over out of view over visible', () => {
    const { best, scored } = chooseHidingSpot([spot(1, -2), spot(0.5, 1.5), spot(-1, -4)], probe, player, 0, heights);
    expect(best?.cover).toBe('hidden');
    expect(scored.map((s) => s.cover)).toEqual(['visible', 'outOfView', 'hidden']);
    expect(scored[1]!.score).toBeGreaterThan(scored[0]!.score);
  });

  it('prefers farther spots and shorter paths among equal cover', () => {
    const { best } = chooseHidingSpot([spot(0.5, 1.5), spot(0.5, 3)], probe, player, 0, heights);
    expect(best?.z).toBe(3);
    const shorter = chooseHidingSpot([spot(0.5, 2, 6), spot(-0.5, 2, 1)], probe, player, 0, heights);
    expect(shorter.best?.x).toBe(-0.5);
  });

  it('never picks a spot next to the player', () => {
    const { best } = chooseHidingSpot([spot(0.3, 0.5)], probe, player, 0, heights);
    expect(best).toBeNull();
  });
});

describe('chooseFleeSpot', () => {
  const fox = { x: 0, z: -2 };

  it('runs away from the player rather than past them', () => {
    const { best, scored } = chooseFleeSpot([spot(0, 2.5), spot(0, -4)], probe, player, fox, 0, heights, 2);
    expect(scored[0]!.cover).toBe('outOfView');
    expect(best?.z).toBe(-4);
  });

  it('prefers hidden spots at the same distance', () => {
    const { best } = chooseFleeSpot([spot(1, -4), spot(-1, -4)], probe, player, fox, 0, heights, 3);
    expect(best?.cover).toBe('hidden');
  });

  it('keeps the minimum distance from the player when it can, else takes the best spot', () => {
    const near = spot(-0.5, -2.9);
    const far = spot(1.5, -3);
    const both = chooseFleeSpot([near, far], probe, player, fox, 0, heights, 3);
    expect(both.scored[0]!.score).toBeGreaterThan(both.scored[1]!.score);
    expect(both.best?.x).toBe(1.5);
    expect(chooseFleeSpot([near], probe, player, fox, 0, heights, 3).best?.x).toBe(-0.5);
    expect(chooseFleeSpot([], probe, player, fox, 0, heights, 3).best).toBeNull();
  });
});

describe('HidingMemory', () => {
  it('keeps the newest cells up to its size and forgets old ones', () => {
    const memory = new HidingMemory();
    for (let i = 0; i < HIDING.memorySize + 2; i++) memory.remember(i, i);
    expect(memory.cells(HIDING.memorySize + 2)).toEqual(Array.from({ length: HIDING.memorySize }, (_, i) => i + 2));
    memory.forget(5);
    expect(memory.cells(20)).not.toContain(5);
    expect(memory.cells(HIDING.memorySeconds + 100)).toEqual([]);
  });
});
