import { MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { simDepthLayout } from '../sim/simDepth.ts';
import { DEPTH } from '../tuning.ts';
import { depthGeometry, projectToView, realDepthAt, unprojectDepthPixel } from './depthPoints.ts';
import type { DepthSnapshot } from './world.ts';

const W = 160;
const H = 90;
const FOV = 65;

/**
 * A snapshot of a floor at y = 0 and a wall at z = -3 seen from a camera at 1.1 m looking down and to the side,
 * rendered by ray casting through the depth camera the simulation derives from the view (row 0 at the bottom of the depth image).
 */
function scene(viewAspect: number) {
  const view = new PerspectiveCamera(FOV, viewAspect, 0.05, 60);
  view.position.set(0.3, 1.1, 0.2);
  view.rotation.set(MathUtils.degToRad(-35), MathUtils.degToRad(15), 0, 'YXZ');
  view.updateMatrixWorld();
  const layout = simDepthLayout(viewAspect, Math.tan(MathUtils.degToRad(FOV / 2)), W / H);
  const depthCamera = new PerspectiveCamera(MathUtils.radToDeg(2 * Math.atan(layout.tanY)), layout.tanX / layout.tanY, 0.05, 60);
  depthCamera.position.copy(view.position);
  depthCamera.quaternion.copy(view.quaternion).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), layout.roll));
  depthCamera.updateMatrixWorld();

  const metres = new Float32Array(W * H);
  const viewInverse = view.matrixWorld.clone().invert();
  const dir = new Vector3();
  const hit = new Vector3();
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      dir.set(((px + 0.5) / W) * 2 - 1, ((py + 0.5) / H) * 2 - 1, 0.5).unproject(depthCamera).sub(view.position).normalize();
      const tFloor = dir.y < 0 ? -view.position.y / dir.y : Infinity;
      const tWall = dir.z < 0 ? (-3 - view.position.z) / dir.z : Infinity;
      const t = Math.min(tFloor, tWall);
      if (!Number.isFinite(t)) {
        metres[py * W + px] = DEPTH.farMeters;
        continue;
      }
      hit.copy(view.position).addScaledVector(dir, t).applyMatrix4(viewInverse);
      metres[py * W + px] = -hit.z;
    }
  }
  const snapshot: DepthSnapshot = {
    valid: true,
    version: 1,
    width: W,
    height: H,
    metres,
    uvFromView: layout.uvFromView,
    projection: view.projectionMatrix.clone(),
    cameraWorld: view.matrixWorld.clone(),
  };
  return { view, snapshot };
}

describe.each([
  ['portrait', 412 / 915],
  ['landscape', 915 / 412],
])('depth points, %s view', (_, aspect) => {
  const { view, snapshot } = scene(aspect);
  const geometry = depthGeometry(snapshot);

  it('unprojects every pixel onto the floor or the wall', () => {
    const p = new Vector3();
    let floor = 0;
    let wall = 0;
    for (let py = 0; py < H; py += 3) {
      for (let px = 0; px < W; px += 3) {
        if (!unprojectDepthPixel(snapshot, geometry, px, py, p)) continue;
        if (Math.abs(p.y) < 1e-3) floor++;
        else if (Math.abs(p.z + 3) < 1e-3) wall++;
        else throw new Error(`pixel ${px},${py} unprojects to ${p.toArray()}`);
      }
    }
    expect(floor).toBeGreaterThan(100);
    expect(wall).toBeGreaterThan(10);
  });

  it('returns null for pixels without data', () => {
    const copy = { ...snapshot, metres: snapshot.metres.slice() };
    copy.metres[5 * W + 7] = DEPTH.farMeters;
    expect(unprojectDepthPixel(copy, geometry, 7, 5, new Vector3())).toBeNull();
  });

  it('reads the real depth at a floor point as its own depth', () => {
    const p = new Vector3();
    for (const [px, py] of [[20, 30], [80, 45], [140, 70]] as const) {
      unprojectDepthPixel(snapshot, geometry, px, py, p);
      const d = realDepthAt(snapshot, geometry, p)!;
      expect(d).not.toBeNull();
      expect(d.real).toBeCloseTo(d.own, 4);
    }
  });

  it('reads the floor behind a point above the floor and the wall in front of a point behind it', () => {
    const forward = new Vector3(0, 0, -1).applyQuaternion(view.quaternion).setY(0).normalize();
    const above = view.position.clone().addScaledVector(forward, 1.5).setY(0.4);
    const inFront = realDepthAt(snapshot, geometry, above)!;
    expect(inFront.real).toBeGreaterThan(inFront.own + 0.2);
    const behindWall = new Vector3(above.x, 0.3, -4);
    const hidden = realDepthAt(snapshot, geometry, behindWall)!;
    expect(hidden).not.toBeNull();
    expect(hidden.real).toBeLessThan(hidden.own - 0.5);
  });

  it('reports points behind the camera or beside the view as out of view', () => {
    const back = new Vector3(0, 0, 1).applyQuaternion(view.quaternion).add(view.position);
    expect(realDepthAt(snapshot, geometry, back)).toBeNull();
    const side = new Vector3(5, 0, 0).applyQuaternion(view.quaternion).add(view.position).addScaledVector(new Vector3(0, 0, -1).applyQuaternion(view.quaternion), 0.5);
    expect(realDepthAt(snapshot, geometry, side)).toBeNull();
  });
});

describe('projectToView', () => {
  it('gives NDC and planar depth', () => {
    const camera = new PerspectiveCamera(90, 1, 0.1, 100);
    camera.updateMatrixWorld();
    const p = projectToView(new Vector3(1, 0, -2), new Matrix4().copy(camera.matrixWorld).invert(), camera.projectionMatrix)!;
    expect(p.depth).toBeCloseTo(2);
    expect(p.ndcX).toBeCloseTo(0.5);
    expect(p.ndcY).toBeCloseTo(0);
  });
});

describe('depth points with a device-style rotated buffer', () => {
  // Portrait view on a landscape buffer, as the S10 reports: depth u = 1 - view y, depth v = view x (column-major).
  const rotations: [string, Matrix4][] = [
    ['quarter turn', new Matrix4().fromArray([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1])],
    ['opposite quarter turn', new Matrix4().fromArray([0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1])],
    ['rows flipped', new Matrix4().fromArray([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1])],
  ];
  const camera = new PerspectiveCamera(64, 9 / 19.5, 0.05, 60);
  camera.position.set(-0.4, 1.2, 0.7);
  camera.rotation.set(-0.5, 2.1, 0.15, 'YXZ');
  camera.updateMatrixWorld();

  it.each(rotations)('unprojects every pixel to a point that maps back to the same pixel (%s)', (_, uvFromView) => {
    // Unique depth per pixel: real depth read back at the unprojected point names the pixel it came from.
    const metres = Float32Array.from({ length: W * H }, (_, i) => 1 + i * 1e-4);
    const snapshot: DepthSnapshot = { valid: true, version: 1, width: W, height: H, metres, uvFromView, projection: camera.projectionMatrix.clone(), cameraWorld: camera.matrixWorld.clone() };
    const geometry = depthGeometry(snapshot);
    const p = new Vector3();
    let worst = 0;
    for (let py = 0; py < H; py++) {
      for (let px = 0; px < W; px++) {
        unprojectDepthPixel(snapshot, geometry, px, py, p);
        const d = realDepthAt(snapshot, geometry, p);
        if (!d) throw new Error(`pixel ${px},${py} unprojects out of view`);
        if (d.real !== metres[py * W + px]) throw new Error(`pixel ${px},${py} maps back to another pixel`);
        worst = Math.max(worst, Math.abs(d.own - d.real));
      }
    }
    expect(worst).toBeLessThan(1e-4);
  });

  it('puts data row 0 where the matrix maps depth v = 0', () => {
    const [, uvFromView] = rotations[0]!;
    const metres = new Float32Array(W * H).fill(2);
    const snapshot: DepthSnapshot = { valid: true, version: 1, width: W, height: H, metres, uvFromView, projection: camera.projectionMatrix.clone(), cameraWorld: camera.matrixWorld.clone() };
    const geometry = depthGeometry(snapshot);
    // Depth v = view x: row 0 is the left edge of the portrait view, so its points project to NDC x near -1.
    const p = unprojectDepthPixel(snapshot, geometry, W / 2, 0, new Vector3())!;
    const ndc = p.clone().project(camera);
    expect(ndc.x).toBeLessThan(-0.95);
    expect(Math.abs(ndc.y)).toBeLessThan(0.05);
  });
});
