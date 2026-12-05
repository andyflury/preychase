import { Vector3 } from 'three';
import { FLOOR_MAP, SCAN } from '../tuning.ts';
import { depthGeometry, unprojectDepthPixel, type DepthGeometry } from '../world/depthPoints.ts';
import type { DepthSnapshot } from '../world/world.ts';
import type { FloorMap } from './floorMap.ts';

const _point = new Vector3();

/**
 * Feeds a floor map from depth snapshots: at most one vote pass per FLOOR_MAP.voteInterval game seconds and only on a map
 * it has not seen, with every FLOOR_MAP.voteStride-th pixel unprojected to the world. The start pixel cycles between passes.
 */
export class FloorVoter {
  private points = new Float32Array(0);
  private geometry: DepthGeometry | undefined;
  private lastVersion = -1;
  private sincePass = 0;
  private pass = 0;

  constructor(private readonly map: FloorMap) {}

  /** Returns whether a pass ran. */
  update(depth: DepthSnapshot, dt: number): boolean {
    this.sincePass += dt;
    if (!depth.valid || depth.version === this.lastVersion || this.sincePass < FLOOR_MAP.voteInterval) return false;
    const [sx, sy] = FLOOR_MAP.voteStride;
    const { width, height } = depth;
    const capacity = Math.ceil(width / sx) * Math.ceil(height / sy) * 3;
    if (this.points.length !== capacity) this.points = new Float32Array(capacity);
    const geometry = (this.geometry = depthGeometry(depth, this.geometry));
    const offset = this.pass % (sx * sy);
    let n = 0;
    for (let py = Math.floor(offset / sx); py < height; py += sy) {
      for (let px = offset % sx; px < width; px += sx) {
        if (!unprojectDepthPixel(depth, geometry, px, py, _point)) continue;
        this.points[3 * n] = _point.x;
        this.points[3 * n + 1] = _point.y;
        this.points[3 * n + 2] = _point.z;
        n++;
      }
    }
    const e = depth.cameraWorld.elements;
    this.map.castVotes(this.points, n, e[12]!, e[13]!, e[14]!, this.sincePass);
    this.sincePass = 0;
    this.lastVersion = depth.version;
    this.pass++;
    return true;
  }
}

/** Which compass headings the camera has faced, in SCAN.bins bins. */
export class YawCoverage {
  private readonly bins = new Uint8Array(SCAN.bins);
  private count = 0;

  /** Marks the heading of the horizontal direction (x, z). */
  add(x: number, z: number): void {
    const turn = (Math.atan2(x, -z) / (2 * Math.PI) + 1) % 1;
    const bin = Math.min(SCAN.bins - 1, Math.floor(turn * SCAN.bins));
    if (this.bins[bin]) return;
    this.bins[bin] = 1;
    this.count++;
  }

  get degrees(): number {
    return (this.count * 360) / SCAN.bins;
  }
}

/** Whether the floor scan is over: enough of a turn and enough free floor, or the time is up. */
export function scanDone(coverageDegrees: number, freeArea: number, seconds: number): boolean {
  return (coverageDegrees >= SCAN.coverageDegrees && freeArea >= SCAN.minFreeArea) || seconds >= SCAN.timeoutSeconds;
}
