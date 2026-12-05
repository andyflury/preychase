import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { depthUvFromNdc } from '../render/occlusionMaterial.ts';
import { simDepthLayout } from './simDepth.ts';

const FOV = 65;
const DEPTH_ASPECT = 160 / 90;

/** The view camera and the depth camera the simulation derives from it, both at an arbitrary pose. */
function cameras(viewAspect: number) {
  const view = new PerspectiveCamera(FOV, viewAspect, 0.05, 60);
  view.position.set(0.3, 1.1, -0.2);
  view.rotation.set(MathUtils.degToRad(-30), MathUtils.degToRad(20), 0, 'YXZ');
  view.updateMatrixWorld();
  const layout = simDepthLayout(viewAspect, Math.tan(MathUtils.degToRad(FOV / 2)), DEPTH_ASPECT);
  const depth = new PerspectiveCamera(MathUtils.radToDeg(2 * Math.atan(layout.tanY)), layout.tanX / layout.tanY, 0.05, 60);
  depth.position.copy(view.position);
  depth.quaternion.copy(view.quaternion).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), layout.roll));
  depth.updateMatrixWorld();
  return { view, depth, layout };
}

describe.each([
  ['landscape', 1280 / 720],
  ['portrait', 412 / 915],
])('simDepthLayout, %s view', (_, aspect) => {
  const { view, depth, layout } = cameras(aspect);

  it('maps a point seen in the view to where the depth camera sees it, row 0 at the bottom of the depth image', () => {
    for (const p of [new Vector3(-0.5, 0.2, -3), new Vector3(1, 0, -2.5), new Vector3(0.1, 0.9, -1.5)]) {
      const ndc = p.clone().project(view);
      const uv = depthUvFromNdc(ndc.x, ndc.y, layout.uvFromView);
      const d = p.clone().project(depth);
      expect(uv.x).toBeCloseTo(d.x * 0.5 + 0.5, 6);
      expect(uv.y).toBeCloseTo(d.y * 0.5 + 0.5, 6);
      // Both cameras share the view axis, so planar depth is the same.
      expect(-p.clone().applyMatrix4(depth.matrixWorldInverse).z).toBeCloseTo(-p.clone().applyMatrix4(view.matrixWorldInverse).z, 6);
    }
  });

  it('covers the whole view', () => {
    for (const [x, y] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
      const uv = depthUvFromNdc(x, y, layout.uvFromView);
      for (const c of [uv.x, uv.y]) {
        expect(c).toBeGreaterThanOrEqual(-1e-9);
        expect(c).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });
});

describe('simDepthLayout rotation', () => {
  it('is axis-aligned for a landscape view and turned a quarter for a portrait view', () => {
    const e = (aspect: number) => simDepthLayout(aspect, 0.6, DEPTH_ASPECT).uvFromView.elements;
    const landscape = e(16 / 9);
    expect(Math.abs(landscape[4]!)).toBeLessThan(1e-9);
    expect(Math.abs(landscape[1]!)).toBeLessThan(1e-9);
    const portrait = e(9 / 16);
    expect(Math.abs(portrait[0]!)).toBeLessThan(1e-9);
    expect(Math.abs(portrait[5]!)).toBeLessThan(1e-9);
  });
});
