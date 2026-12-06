import { describe, expect, it } from 'vitest';
import { DEPTH } from '../tuning.ts';
import { DepthMap, median3x3, metresFromRaw } from './depth.ts';

describe('metresFromRaw', () => {
  it('scales raw values to metres', () => {
    const out = metresFromRaw(new Uint16Array([400, 1500, 8000]), 0.001, new Float32Array(3));
    expect(Array.from(out)).toEqual([0.4, 1.5, 8].map(Math.fround));
  });

  it('maps no data and readings beyond the maximum to far', () => {
    const out = metresFromRaw(new Uint16Array([0, 8001, 23000]), 0.001, new Float32Array(3));
    expect(Array.from(out)).toEqual([DEPTH.farMeters, DEPTH.farMeters, DEPTH.farMeters]);
  });

  it('reads float32 data', () => {
    const out = metresFromRaw(new Float32Array([0, 2.5, 9]), 1, new Float32Array(3));
    expect(Array.from(out)).toEqual([DEPTH.farMeters, 2.5, DEPTH.farMeters]);
  });
});

function bruteMedian(src: Float32Array, w: number, h: number, x: number, y: number): number {
  const values: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = Math.min(w - 1, Math.max(0, x + dx));
      const cy = Math.min(h - 1, Math.max(0, y + dy));
      values.push(src[cy * w + cx]!);
    }
  }
  return values.sort((a, b) => a - b)[4]!;
}

describe('median3x3', () => {
  it('matches a sorted 3×3 window everywhere, edges repeated', () => {
    const w = 13;
    const h = 7;
    let seed = 7;
    const src = Float32Array.from({ length: w * h }, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
    const out = median3x3(src, w, h, new Float32Array(w * h));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) expect(out[y * w + x]).toBe(bruteMedian(src, w, h, x, y));
  });

  it('removes a lone spurious reading and fills a lone hole', () => {
    const src = new Float32Array(25).fill(2);
    src[6] = DEPTH.farMeters;
    src[18] = 0.5;
    const out = median3x3(src, 5, 5, new Float32Array(25));
    expect(Array.from(out)).toEqual(new Array(25).fill(2));
  });

  it('keeps a straight edge between a near object and the wall behind it in place, without in-between depths', () => {
    const w = 8;
    const h = 4;
    const src = Float32Array.from({ length: w * h }, (_, i) => (i % w < 3 ? 1.2 : 3.5));
    const out = median3x3(src, w, h, new Float32Array(w * h));
    expect(Array.from(out)).toEqual(Array.from(src));
  });

  it('keeps a floor-like depth gradient unchanged', () => {
    const w = 4;
    const h = 6;
    const src = Float32Array.from({ length: w * h }, (_, i) => 4 - Math.floor(i / w) * 0.4);
    expect(Array.from(median3x3(src, w, h, new Float32Array(w * h)))).toEqual(Array.from(src));
  });
});

describe('DepthMap', () => {
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  it('takes a map handed out again as the same map, matrices included', () => {
    const map = new DepthMap();
    const raw = Uint16Array.from({ length: 160 * 90 }, (_, i) => 500 + (i % 997));
    map.update(raw, 0.001, 160, 90, identity, identity, identity);
    expect(map.version).toBe(1);
    const moved = identity.slice();
    moved[12] = 2;
    map.update(raw.slice(), 0.001, 160, 90, identity, identity, moved);
    expect(map.version).toBe(1);
    expect(map.cameraWorld.elements[12]).toBe(0);
    const next = raw.map((v) => v + 1);
    map.update(next, 0.001, 160, 90, identity, identity, moved);
    expect(map.version).toBe(2);
    expect(map.cameraWorld.elements[12]).toBe(2);
  });
});
