import { Quaternion, Vector3, type Camera } from 'three';
import { FLOOR_MAP, SCAN } from '../tuning.ts';
import { depthGeometry, unprojectDepthPixel, type DepthGeometry } from '../world/depthPoints.ts';
import type { DepthSnapshot } from '../world/world.ts';
import type { FloorMap } from './floorMap.ts';

const _point = new Vector3();
const DEG = Math.PI / 180;

/**
 * Feeds a floor map from depth snapshots: at most one pass per FLOOR_MAP.voteInterval game seconds, only on a depth map it has
 * not seen, with every FLOOR_MAP.voteStride-th pixel unprojected to the world (the start pixel cycles between passes).
 * A pass votes only on a map that arrived after the camera had been still for FLOOR_MAP.stillSeconds; with `keepPoints` it also runs
 * on other maps, classifying without voting, so the last pass's points can be shown.
 */
export class FloorVoter {
  /** World points of the last pass as x, y, z triples, and their classes (IGNORED, FREE, OBSTACLE). */
  points = new Float32Array(0);
  classes = new Uint8Array(0);
  count = 0;
  /** Grows with every pass; whether the last pass voted. */
  passes = 0;
  lastVoted = false;
  /** Runs passes while the camera moves too. */
  keepPoints = false;
  /** Seconds the camera has been still. */
  stillFor = 0;
  private geometry: DepthGeometry | undefined;
  private lastVersion = -1;
  /** Version of the last depth map that arrived before the camera counted as still; only later maps vote. */
  private unsettledVersion = -1;
  private sincePass = 0;
  private hasPose = false;
  private readonly lastPosition = new Vector3();
  private readonly lastRotation = new Quaternion();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();

  constructor(private readonly map: FloorMap) {}

  get still(): boolean {
    return this.stillFor >= FLOOR_MAP.stillSeconds;
  }

  /** Tracks the camera's motion and runs a pass when one is due and `allowPass`; returns whether a pass voted. */
  update(depth: DepthSnapshot, camera: Camera, dt: number, allowPass = true): boolean {
    this.trackMotion(camera, dt);
    if (!this.still) this.unsettledVersion = depth.version;
    this.sincePass += dt;
    if (!allowPass || !depth.valid || depth.version === this.lastVersion || this.sincePass < FLOOR_MAP.voteInterval) return false;
    const vote = depth.version > this.unsettledVersion;
    if (!vote && !this.keepPoints) return false;
    const [sx, sy] = FLOOR_MAP.voteStride;
    const { width, height } = depth;
    const capacity = Math.ceil(width / sx) * Math.ceil(height / sy);
    if (this.classes.length !== capacity) {
      this.points = new Float32Array(capacity * 3);
      this.classes = new Uint8Array(capacity);
    }
    const geometry = (this.geometry = depthGeometry(depth, this.geometry));
    const offset = this.passes % (sx * sy);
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
    this.map.castVotes(this.points, n, e[12]!, e[13]!, e[14]!, this.keepPoints ? this.classes : undefined, vote);
    this.count = n;
    this.sincePass = 0;
    this.lastVersion = depth.version;
    this.passes++;
    this.lastVoted = vote;
    return vote;
  }

  private trackMotion(camera: Camera, dt: number): void {
    camera.updateMatrixWorld();
    camera.matrixWorld.decompose(this.position, this.rotation, this.scale);
    if (this.hasPose && dt > 0) {
      const turn = (2 * Math.acos(Math.min(1, Math.abs(this.rotation.dot(this.lastRotation))))) / dt;
      const move = this.position.distanceTo(this.lastPosition) / dt;
      this.stillFor = turn < FLOOR_MAP.maxTurnRate * DEG && move < FLOOR_MAP.maxMoveSpeed ? this.stillFor + dt : 0;
    }
    if (dt > 0 || !this.hasPose) {
      this.lastPosition.copy(this.position);
      this.lastRotation.copy(this.rotation);
      this.hasPose = true;
    }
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
