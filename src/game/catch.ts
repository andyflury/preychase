import { Box3, Matrix4, Ray, Vector3 } from 'three';
import { CATCH } from '../tuning.ts';
import type { DepthAtPoint } from '../world/depthPoints.ts';

/** What a tap on the view did: missed the animal, hit it behind something real, hit it from too far, or caught it. */
export type TapVerdict = 'miss' | 'blocked' | 'tooFar' | 'caught';

/** The tap hit volume of an animal with rest-pose box `bounds` (root space): grown by `scale` across and along about its centre and upward from its base. */
export function hitVolume(bounds: Box3, scale = CATCH.hitScale, target = new Box3()): Box3 {
  const cx = (bounds.min.x + bounds.max.x) / 2;
  const cz = (bounds.min.z + bounds.max.z) / 2;
  const hx = ((bounds.max.x - bounds.min.x) * scale) / 2;
  const hz = ((bounds.max.z - bounds.min.z) * scale) / 2;
  target.min.set(cx - hx, bounds.min.y, cz - hz);
  target.max.set(cx + hx, bounds.min.y + (bounds.max.y - bounds.min.y) * scale, cz + hz);
  return target;
}

const _inverse = new Matrix4();
const _ray = new Ray();

/**
 * The middle of the stretch of `ray` (world) inside `volume` (in the space of `rootWorld`), in world space, counting only the part
 * ahead of the ray's origin; null when the ray misses. The middle stands for the body's depth along the ray.
 */
export function rayHitsVolume(ray: Ray, rootWorld: Matrix4, volume: Box3, target: Vector3): Vector3 | null {
  _ray.copy(ray).applyMatrix4(_inverse.copy(rootWorld).invert());
  let near = 0;
  let far = Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    const o = _ray.origin[axis];
    const d = _ray.direction[axis];
    const lo = volume.min[axis];
    const hi = volume.max[axis];
    if (Math.abs(d) < 1e-12) {
      if (o < lo || o > hi) return null;
      continue;
    }
    const t1 = (lo - o) / d;
    const t2 = (hi - o) / d;
    near = Math.max(near, Math.min(t1, t2));
    far = Math.min(far, Math.max(t1, t2));
  }
  if (near > far) return null;
  return _ray.at((near + far) / 2, target).applyMatrix4(rootWorld);
}

/**
 * The verdict on a tap: a miss without a hit; blocked when the real depth at the hit point reads more than CATCH.blockMargin
 * nearer than the point (`depth` null: no depth there, never blocked); too far beyond CATCH.catchDistance (horizontal, metres); else caught.
 */
export function judgeTap(hit: boolean, distance: number, depth: DepthAtPoint | null): TapVerdict {
  if (!hit) return 'miss';
  if (depth && depth.real < depth.own - CATCH.blockMargin) return 'blocked';
  return distance <= CATCH.catchDistance ? 'caught' : 'tooFar';
}
