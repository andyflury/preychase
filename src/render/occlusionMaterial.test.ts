import { Matrix4, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { OCCLUSION } from '../tuning.ts';
import { depthUvFromNdc, normViewFromNdc, occlusionAlpha, occlusionTap } from './occlusionMaterial.ts';

describe('normViewFromNdc', () => {
  it('puts the origin at the top left of the view with y growing downward', () => {
    expect(normViewFromNdc(-1, 1).toArray()).toEqual([0, 0]);
    expect(normViewFromNdc(1, -1).toArray()).toEqual([1, 1]);
    expect(normViewFromNdc(1, 1).toArray()).toEqual([1, 0]);
    expect(normViewFromNdc(0, 0).toArray()).toEqual([0.5, 0.5]);
  });
});

describe('depthUvFromNdc', () => {
  // A portrait view on a landscape depth buffer: depth u = 1 - view v, depth v = view u, given column-major like XRRigidTransform.matrix.
  const rotated = new Matrix4().fromArray([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1]);

  it('applies the column-major matrix to (x, y, 0, 1)', () => {
    const uv = depthUvFromNdc(0.3, -0.6, rotated);
    const view = normViewFromNdc(0.3, -0.6);
    const expected = new Vector4(view.x, view.y, 0, 1).applyMatrix4(rotated);
    expect(uv.x).toBeCloseTo(expected.x, 12);
    expect(uv.y).toBeCloseTo(expected.y, 12);
  });

  it('maps the view corners through the rotation', () => {
    expect(depthUvFromNdc(-1, 1, rotated).toArray()).toEqual([1, 0]); // top left
    expect(depthUvFromNdc(-1, -1, rotated).toArray()).toEqual([0, 0]); // bottom left
    expect(depthUvFromNdc(1, 1, rotated).toArray()).toEqual([1, 1]); // top right
  });

  it('is the identity mapping of normalized view coordinates for an identity matrix', () => {
    expect(depthUvFromNdc(0.5, 0.5, new Matrix4()).toArray()).toEqual([0.75, 0.25]);
  });
});

describe('occlusionTap', () => {
  const real = 2;
  const start = real + OCCLUSION.bias;
  const end = start + OCCLUSION.fadeBand;

  it('is exactly 1 in front of the fade band and exactly 0 behind it', () => {
    expect(occlusionTap(1, real)).toBe(1);
    expect(occlusionTap(start, real)).toBe(1);
    expect(occlusionTap(end, real)).toBe(0);
    expect(occlusionTap(5, real)).toBe(0);
  });

  it('fades smoothly and monotonically across the band', () => {
    expect(occlusionTap((start + end) / 2, real)).toBeCloseTo(0.5, 12);
    let previous = 1;
    for (let i = 1; i <= 20; i++) {
      const a = occlusionTap(start + (OCCLUSION.fadeBand * i) / 20, real);
      expect(a).toBeLessThanOrEqual(previous);
      previous = a;
    }
  });
});

describe('occlusionAlpha', () => {
  it('is exactly 1 when every sample is behind the fragment', () => {
    expect(occlusionAlpha(1.5, [2, 2.4, 3, 1000])).toBe(1);
  });

  it('is the share of samples that leave the fragment visible across an edge', () => {
    expect(occlusionAlpha(3, [1.2, 1.2, 4, 4])).toBe(0.5);
    expect(occlusionAlpha(3, [1.2, 4, 4, 4])).toBe(0.75);
    expect(occlusionAlpha(3, [1.2, 1.2, 1.2, 1.2])).toBe(0);
  });

  it('is 1 when no depth map is valid', () => {
    expect(occlusionAlpha(5, [1, 1, 1, 1], false)).toBe(1);
  });
});
