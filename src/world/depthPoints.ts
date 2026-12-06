import { Matrix4, Vector2, Vector3, Vector4 } from 'three';
import { depthUvFromNdc } from '../render/occlusionMaterial.ts';
import { DEPTH } from '../tuning.ts';
import type { DepthSnapshot } from './world.ts';

/** Matrices derived once from a depth snapshot for many lookups; valid until the snapshot's next version. */
export interface DepthGeometry {
  /** World to the captured view's camera space. */
  readonly viewFromWorld: Matrix4;
  /** Clip space to the captured view's camera space. */
  readonly viewFromClip: Matrix4;
  /** Normalized view coordinates of normalized depth-buffer coordinates, affine: x = a u + c v + e, y = b u + d v + f as [a, b, c, d, e, f]. */
  readonly normViewFromUv: Float64Array;
  /** Per pixel, camera-space x and y of the point at planar depth 1 on its ray. */
  rays: Float32Array;
  /** Size, projection and uvFromView the rays were computed for. */
  readonly raysKey: Float64Array;
}

/** A world point as a view sees it: NDC (x right, y up) and planar depth in metres. */
export interface ViewPoint {
  ndcX: number;
  ndcY: number;
  depth: number;
}

/** The real depth at a world point and the point's own planar depth in the captured view, metres. */
export interface DepthAtPoint {
  real: number;
  own: number;
}

/** Derives the lookup matrices of `snapshot` into `target`; the per-pixel rays are recomputed only when size, projection or uvFromView changed. */
export function depthGeometry(snapshot: DepthSnapshot, target?: DepthGeometry): DepthGeometry {
  const g = target ?? { viewFromWorld: new Matrix4(), viewFromClip: new Matrix4(), normViewFromUv: new Float64Array(6), rays: new Float32Array(0), raysKey: new Float64Array(34).fill(Number.NaN) };
  g.viewFromWorld.copy(snapshot.cameraWorld).invert();
  const key = g.raysKey;
  let same = key[32] === snapshot.width && key[33] === snapshot.height;
  for (let i = 0; i < 16; i++) {
    if (key[i] !== snapshot.projection.elements[i] || key[16 + i] !== snapshot.uvFromView.elements[i]) same = false;
    key[i] = snapshot.projection.elements[i]!;
    key[16 + i] = snapshot.uvFromView.elements[i]!;
  }
  key[32] = snapshot.width;
  key[33] = snapshot.height;
  if (same) return g;
  g.viewFromClip.copy(snapshot.projection).invert();
  const e = snapshot.uvFromView.elements;
  const det = e[0]! * e[5]! - e[4]! * e[1]!;
  const a = e[5]! / det;
  const b = -e[1]! / det;
  const c = -e[4]! / det;
  const d = e[0]! / det;
  g.normViewFromUv.set([a, b, c, d, -(a * e[12]! + c * e[13]!), -(b * e[12]! + d * e[13]!)]);
  const { width, height } = snapshot;
  if (g.rays.length !== 2 * width * height) g.rays = new Float32Array(2 * width * height);
  const m = g.normViewFromUv;
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const u = (px + 0.5) / width;
      const v = (py + 0.5) / height;
      const x = m[0]! * u + m[2]! * v + m[4]!;
      const y = m[1]! * u + m[3]! * v + m[5]!;
      _q.set(2 * x - 1, 1 - 2 * y, 0, 1).applyMatrix4(g.viewFromClip);
      const i = 2 * (py * width + px);
      g.rays[i] = _q.x / -_q.z;
      g.rays[i + 1] = _q.y / -_q.z;
    }
  }
  return g;
}

const _q = new Vector4();

/** Projects a world point into a view; null when it lies behind the camera or outside the view. */
export function projectToView(point: Vector3, viewFromWorld: Matrix4, projection: Matrix4, target: ViewPoint = { ndcX: 0, ndcY: 0, depth: 0 }): ViewPoint | null {
  _q.set(point.x, point.y, point.z, 1).applyMatrix4(viewFromWorld);
  const depth = -_q.z;
  if (depth <= 0) return null;
  _q.applyMatrix4(projection);
  const x = _q.x / _q.w;
  const y = _q.y / _q.w;
  if (x < -1 || x > 1 || y < -1 || y > 1) return null;
  target.ndcX = x;
  target.ndcY = y;
  target.depth = depth;
  return target;
}

/**
 * World position of depth pixel (`px`, `py`), row 0 being the first row of the data; null where the map has no data.
 * Pixel centre → normalized view coordinates through the inverse of uvFromView → a ray of the captured view, scaled to the planar depth.
 */
export function unprojectDepthPixel(snapshot: DepthSnapshot, geometry: DepthGeometry, px: number, py: number, target: Vector3): Vector3 | null {
  const i = py * snapshot.width + px;
  const depth = snapshot.metres[i]!;
  if (depth >= DEPTH.maxMeters) return null;
  const x = geometry.rays[2 * i]! * depth;
  const y = geometry.rays[2 * i + 1]! * depth;
  const e = snapshot.cameraWorld.elements;
  return target.set(e[0]! * x + e[4]! * y - e[8]! * depth + e[12]!, e[1]! * x + e[5]! * y - e[9]! * depth + e[13]!, e[2]! * x + e[6]! * y - e[10]! * depth + e[14]!);
}

const _view: ViewPoint = { ndcX: 0, ndcY: 0, depth: 0 };
const _uv = new Vector2();

/**
 * The real depth the snapshot reads where a world point appears in the captured view (nearest pixel), with the point's own planar depth.
 * Null when the point lies outside that view. Real `< own` means something real stands in front of the point.
 */
export function realDepthAt(snapshot: DepthSnapshot, geometry: DepthGeometry, point: Vector3, target: DepthAtPoint = { real: 0, own: 0 }): DepthAtPoint | null {
  const p = projectToView(point, geometry.viewFromWorld, snapshot.projection, _view);
  if (!p) return null;
  const uv = depthUvFromNdc(p.ndcX, p.ndcY, snapshot.uvFromView, _uv);
  if (uv.x < 0 || uv.x >= 1 || uv.y < 0 || uv.y >= 1) return null;
  target.real = snapshot.metres[Math.floor(uv.y * snapshot.height) * snapshot.width + Math.floor(uv.x * snapshot.width)]!;
  target.own = p.depth;
  return target;
}
