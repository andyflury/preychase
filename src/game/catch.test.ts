import { Box3, Matrix4, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CATCH } from '../tuning.ts';
import { hitVolume, judgeTap, rayHitsVolume } from './catch.ts';

/** A fox-sized rest box: 0.3 m wide, 0.5 m tall, 0.8 m long along +z, standing on the floor. */
const bounds = new Box3(new Vector3(-0.15, 0, -0.4), new Vector3(0.15, 0.5, 0.4));

/** The world matrix of an animal root at (x, 0, z) facing `heading` about +y. */
function root(x: number, z: number, heading: number): Matrix4 {
  return new Matrix4().makeRotationY(heading).setPosition(x, 0, z);
}

describe('hitVolume', () => {
  it('grows across, along and upward but keeps the base on the floor', () => {
    const v = hitVolume(bounds, 1.3);
    expect(v.min.x).toBeCloseTo(-0.195);
    expect(v.max.x).toBeCloseTo(0.195);
    expect(v.min.z).toBeCloseTo(-0.52);
    expect(v.max.z).toBeCloseTo(0.52);
    expect(v.min.y).toBe(0);
    expect(v.max.y).toBeCloseTo(0.65);
  });
});

describe('rayHitsVolume', () => {
  const volume = hitVolume(bounds, CATCH.hitScale);
  const eye = new Vector3(0, 1.1, 0);
  const rayTo = (x: number, y: number, z: number) => new Ray(eye.clone(), new Vector3(x, y, z).sub(eye).normalize());

  it('hits the animal and returns the middle of the ray inside the volume in world space', () => {
    const hit = rayHitsVolume(rayTo(0, 0.25, -2), root(0, -2, Math.PI / 2), volume, new Vector3());
    expect(hit).not.toBeNull();
    expect(hit!.x).toBeCloseTo(0);
    expect(hit!.z).toBeCloseTo(-2, 1);
    expect(hit!.y).toBeGreaterThan(0.2);
    expect(hit!.y).toBeLessThan(0.35);
  });

  it('counts only the part of the volume ahead of a ray that starts inside it', () => {
    const inside = new Ray(new Vector3(0, 0.3, -2), new Vector3(0, 0, -1));
    const hit = rayHitsVolume(inside, root(0, -2, 0), volume, new Vector3());
    expect(hit!.z).toBeCloseTo(-2.26);
    const behind = new Ray(new Vector3(0, 0.3, -3), new Vector3(0, 0, -1));
    expect(rayHitsVolume(behind, root(0, -2, 0), volume, new Vector3())).toBeNull();
  });

  it('follows the heading: a body turned along the view is narrow across it', () => {
    // Facing the player (along z) the box is 0.39 m across; turned sideways (along x) it is 1.04 m across.
    const side = rayTo(0.4, 0.25, -2);
    expect(rayHitsVolume(side, root(0, -2, 0), volume, new Vector3())).toBeNull();
    expect(rayHitsVolume(side, root(0, -2, Math.PI / 2), volume, new Vector3())).not.toBeNull();
  });

  it('counts the grown margin but nothing beyond it', () => {
    const r = root(0, -2, 0);
    const level = (x: number, y: number) => new Ray(new Vector3(x, y, 0), new Vector3(0, 0, -1));
    // The rest box is 0.15 m to the side and 0.5 m high; the grown volume 0.195 m and 0.65 m.
    expect(rayHitsVolume(level(0.18, 0.25), r, volume, new Vector3())).not.toBeNull();
    expect(rayHitsVolume(level(0.21, 0.25), r, volume, new Vector3())).toBeNull();
    expect(rayHitsVolume(level(0, 0.6), r, volume, new Vector3())).not.toBeNull();
    expect(rayHitsVolume(level(0, 0.7), r, volume, new Vector3())).toBeNull();
  });
});

describe('judgeTap', () => {
  it('misses without a hit, whatever else', () => {
    expect(judgeTap(false, 1, null)).toBe('miss');
  });

  it('catches within the catch distance and is too far beyond it', () => {
    expect(judgeTap(true, CATCH.catchDistance, null)).toBe('caught');
    expect(judgeTap(true, CATCH.catchDistance + 0.01, null)).toBe('tooFar');
  });

  it('is blocked when real depth stands clearly in front of the hit point, near or far', () => {
    expect(judgeTap(true, 1.5, { real: 1.0, own: 1.6 })).toBe('blocked');
    expect(judgeTap(true, 4, { real: 2.0, own: 4.1 })).toBe('blocked');
    expect(judgeTap(true, 1.5, { real: 1.6 - CATCH.blockMargin + 0.05, own: 1.6 })).toBe('caught');
    expect(judgeTap(true, 1.5, { real: 3.0, own: 1.6 })).toBe('caught');
  });
});
