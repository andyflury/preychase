import { Matrix4, PerspectiveCamera, type Camera } from 'three';
import { describe, expect, it } from 'vitest';
import { FLOOR_MAP, SCAN } from '../tuning.ts';
import type { DepthSnapshot } from '../world/world.ts';
import { FloorMap, FREE } from './floorMap.ts';
import { FloorVoter, scanDone, YawCoverage } from './floorScan.ts';

/** A camera 1.1 m above the floor looking straight down. */
function downwardCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(60, 16 / 9, 0.05, 20);
  camera.position.set(0.2, 1.1, -0.3);
  camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
  camera.updateMatrixWorld();
  return camera;
}

/** The snapshot of the downward camera: every pixel reads planar depth 1.1. */
function downwardSnapshot(camera: Camera = downwardCamera()): DepthSnapshot & { version: number } {
  return {
    valid: true,
    version: 1,
    width: 160,
    height: 90,
    metres: new Float32Array(160 * 90).fill(1.1),
    uvFromView: new Matrix4().set(1, 0, 0, 0, 0, -1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1),
    projection: camera.projectionMatrix.clone(),
    cameraWorld: camera.matrixWorld.clone(),
  };
}

describe('FloorVoter', () => {
  const still = FLOOR_MAP.stillSeconds;

  it('votes on new maps that arrive after the camera has been still, one pass per interval', () => {
    const map = new FloorMap(0, 0, 0, 3, 4.5, 3.5);
    const voter = new FloorVoter(map);
    const camera = downwardCamera();
    const depth = downwardSnapshot(camera);
    expect(voter.update(depth, camera, 0)).toBe(false);
    expect(voter.update(depth, camera, still)).toBe(false);
    depth.version++;
    expect(voter.update(depth, camera, 0.01)).toBe(true);
    depth.version++;
    expect(voter.update(depth, camera, FLOOR_MAP.voteInterval / 2)).toBe(false);
    expect(voter.update(depth, camera, FLOOR_MAP.voteInterval / 2)).toBe(true);
    expect(voter.update(depth, camera, 0.2)).toBe(false);
    expect(map.state[map.cellAt(0.2, -0.3)]).toBe(FREE);
    expect(map.freeArea()).toBeGreaterThan(1);
  });

  it('does not vote while the camera turns, and keeps classifying when asked to', () => {
    const map = new FloorMap(0, 0, 0, 3, 4.5, 3.5);
    const voter = new FloorVoter(map);
    const camera = downwardCamera();
    const depth = downwardSnapshot(camera);
    const dt = 0.1;
    const rate = ((FLOOR_MAP.maxTurnRate * 1.5) * Math.PI) / 180;
    for (let i = 0; i < 20; i++) {
      camera.rotation.y += rate * dt;
      camera.updateMatrixWorld();
      depth.version++;
      expect(voter.update(depth, camera, dt)).toBe(false);
    }
    expect(map.freeArea()).toBe(0);
    voter.keepPoints = true;
    camera.rotation.y += rate * dt;
    depth.version++;
    voter.update(depth, camera, dt);
    expect(voter.lastVoted).toBe(false);
    expect(voter.count).toBeGreaterThan(100);
    expect(voter.classes[0]).toBe(FREE);
    expect(map.freeArea()).toBe(0);
  });

  it('skips invalid maps', () => {
    const map = new FloorMap(0, 0, 0, 3, 4.5, 3.5);
    const camera = downwardCamera();
    expect(new FloorVoter(map).update({ ...downwardSnapshot(camera), valid: false }, camera, 1)).toBe(false);
  });
});

describe('YawCoverage', () => {
  it('counts each heading bin once', () => {
    const c = new YawCoverage();
    c.add(0, -1);
    c.add(0.001, -1);
    expect(c.degrees).toBeCloseTo(360 / SCAN.bins);
    for (let a = 0; a < 360; a += 5) c.add(Math.sin((a * Math.PI) / 180), -Math.cos((a * Math.PI) / 180));
    expect(c.degrees).toBe(360);
  });
});

describe('scanDone', () => {
  it('needs the turn and the free area, or the timeout', () => {
    expect(scanDone(SCAN.coverageDegrees, SCAN.minFreeArea, 1)).toBe(true);
    expect(scanDone(SCAN.coverageDegrees - 10, SCAN.minFreeArea * 2, 1)).toBe(false);
    expect(scanDone(360, SCAN.minFreeArea / 2, 1)).toBe(false);
    expect(scanDone(0, 0, SCAN.timeoutSeconds)).toBe(true);
  });
});
