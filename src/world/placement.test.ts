import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { horizontalForward, pointInFront } from './placement.ts';

function cameraAt(x: number, y: number, z: number, pitch: number, yaw: number): PerspectiveCamera {
  const camera = new PerspectiveCamera();
  camera.position.set(x, y, z);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  return camera;
}

describe('placement', () => {
  it('places the point on the floor in front of a level camera', () => {
    const p = pointInFront(cameraAt(1, 1.1, 2, 0, 0), -0.2, 1.5);
    expect(p.x).toBeCloseTo(1);
    expect(p.y).toBeCloseTo(-0.2);
    expect(p.z).toBeCloseTo(0.5);
  });

  it('ignores the pitch of a camera looking down at the floor', () => {
    const p = pointInFront(cameraAt(0, 1.1, 0, -1.2, Math.PI / 2), 0, 1.5);
    expect(p.x).toBeCloseTo(-1.5);
    expect(p.z).toBeCloseTo(0);
  });

  it('uses the camera up when looking straight down', () => {
    const f = horizontalForward(cameraAt(0, 1.1, 0, -Math.PI / 2, 0));
    expect(f.length()).toBeCloseTo(1);
    expect(f.y).toBe(0);
    expect(f.z).toBeCloseTo(-1);
  });
});
