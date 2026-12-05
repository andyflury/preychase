import { Matrix4, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { SCAN } from '../tuning.ts';
import type { DepthSnapshot } from '../world/world.ts';
import { FloorMap, FREE } from './floorMap.ts';
import { FloorVoter, scanDone, YawCoverage } from './floorScan.ts';

/** A camera 1.1 m above the floor looking straight down: every pixel reads planar depth 1.1. */
function downwardSnapshot(): DepthSnapshot & { version: number } {
  const camera = new PerspectiveCamera(60, 16 / 9, 0.05, 20);
  camera.position.set(0.2, 1.1, -0.3);
  camera.rotation.set(-Math.PI / 2, 0, 0);
  camera.updateMatrixWorld();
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
  it('fills the floor under a downward camera, one pass per new map and interval', () => {
    const map = new FloorMap(0, 0, 0, 3, 4.5);
    const voter = new FloorVoter(map);
    const depth = downwardSnapshot();
    expect(voter.update(depth, 0.2)).toBe(true);
    depth.version++;
    expect(voter.update(depth, 0.01)).toBe(false);
    expect(voter.update(depth, 0.2)).toBe(true);
    expect(voter.update(depth, 0.2)).toBe(false);
    expect(map.state[map.cellAt(0.2, -0.3)]).toBe(FREE);
    expect(map.freeArea()).toBeGreaterThan(1);
  });

  it('skips invalid maps', () => {
    const map = new FloorMap(0, 0, 0, 3, 4.5);
    expect(new FloorVoter(map).update({ ...downwardSnapshot(), valid: false }, 1)).toBe(false);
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
