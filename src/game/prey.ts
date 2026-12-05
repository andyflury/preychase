import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import { BEHAVIOUR, DEPTH, ESCAPE, FLOOR_MAP, HIDING, PLACEMENT, SPAWN } from '../tuning.ts';
import { depthGeometry, projectToView, realDepthAt, type DepthGeometry } from '../world/depthPoints.ts';
import { pointInFront } from '../world/placement.ts';
import type { World } from '../world/world.ts';
import type { Animal } from './animal.ts';
import { Behaviour, between, type Actor, type Gait, type Pose } from './behaviour.ts';
import type { FloorMap, FloorPoint, PathSearch } from './floorMap.ts';
import { chooseHidingSpot, coverAt, HidingMemory, probeHeights, type HidingCandidate, type HidingProbe, type ScoredSpot } from './hiding.ts';

const _eye = new Vector3();
const _point = new Vector3();
const _viewFromWorld = new Matrix4();

/** Whether a world point lies inside the camera's current view. */
export function inCameraView(camera: PerspectiveCamera, x: number, y: number, z: number): boolean {
  camera.updateMatrixWorld();
  _viewFromWorld.copy(camera.matrixWorld).invert();
  return projectToView(_point.set(x, y, z), _viewFromWorld, camera.projectionMatrix) !== null;
}

/**
 * Where a new animal appears: a walkable cell SPAWN.ringMin–ringMax from the player and out of the camera's view at every probe height;
 * else any walkable cell; else PLACEMENT.distance in front of the player.
 */
export function chooseSpawn(map: FloorMap, camera: PerspectiveCamera, clearance: number, heights: readonly number[], random: () => number): Vector3 {
  camera.getWorldPosition(_eye);
  const y = map.floorY;
  const cells = map.sampleRing(_eye.x, _eye.z, SPAWN.ringMin, SPAWN.ringMax, SPAWN.samples, clearance, random);
  const outOfView = cells.find((c) => heights.every((h) => !inCameraView(camera, map.centreX(c), y + h, map.centreZ(c))));
  const anyCell = outOfView ?? cells[0] ?? map.sampleRing(_eye.x, _eye.z, 0, map.cols * map.cellSize, 1, clearance, random)[0];
  if (anyCell !== undefined) return new Vector3(map.centreX(anyCell), y, map.centreZ(anyCell));
  return pointInFront(camera, y, PLACEMENT.distance);
}

/**
 * An animal in play: its body, its behaviour and the planners that choose where it walks, hides and escapes
 * on the floor map, judged from the player's camera and the latest depth map. Spawns on construction.
 */
export class Prey implements Actor<FloorPoint[]> {
  behaviour!: Behaviour<FloorPoint[]>;
  /** Scored hiding candidates of the last hiding decision and the spot it chose. */
  candidates: ScoredSpot[] = [];
  chosen: ScoredSpot | null = null;
  readonly clearance: number;
  readonly heights: number[];
  private readonly memory = new HidingMemory();
  private geometry: DepthGeometry | undefined;
  private time = 0;

  constructor(
    readonly animal: Animal,
    private readonly map: FloorMap,
    private readonly world: World,
    private readonly random: () => number = Math.random,
  ) {
    this.clearance = Math.round((animal.width / 2 + FLOOR_MAP.clearanceMargin) * 100) / 100;
    this.heights = probeHeights(animal.def.heightM);
    this.spawn();
  }

  /** Puts the animal at a fresh spawn point with a new escape timer. */
  spawn(): void {
    const at = chooseSpawn(this.map, this.world.camera, this.clearance, this.heights, this.random);
    this.animal.placeAt(at);
    this.animal.setHeading(this.random() * 2 * Math.PI);
    this.animal.show();
    this.candidates = [];
    this.chosen = null;
    this.behaviour = new Behaviour<FloorPoint[]>(this, this.animal.def.behaviour.escapeSeconds, this.random);
  }

  /** Moves the animal to the walkable cell nearest `point` (or onto `point` itself when none is near), facing the player. */
  teleport(point: Vector3): void {
    const cell = this.map.nearestWalkable(point.x, point.z, this.clearance, 1);
    const at = cell < 0 ? point.clone().setY(this.map.floorY) : new Vector3(this.map.centreX(cell), this.map.floorY, this.map.centreZ(cell));
    this.animal.placeAt(at);
    this.animal.faceTowards(this.world.camera.getWorldPosition(_eye));
    this.behaviour.arrived();
  }

  get gone(): boolean {
    return this.behaviour.mode === 'gone';
  }

  update(dt: number): void {
    this.time += dt;
    this.behaviour.tick(dt);
    this.animal.update(dt);
  }

  // Actor

  isMoving(): boolean {
    return this.animal.isMoving();
  }

  follow(path: FloorPoint[], gait: Gait, speedScale: number): void {
    const b = this.animal.def.behaviour;
    const speed = (gait === 'run' ? b.runSpeed : b.walkSpeed) * speedScale;
    this.animal.follow(path, speed, gait, this.animal.def.clipSpeeds[gait]);
  }

  pose(pose: Pose, timeScale: number): void {
    this.animal.stop();
    this.animal.play(pose, timeScale, pose === 'hop');
  }

  fadeOut(seconds: number): void {
    this.animal.stop();
    this.animal.fadeOut(seconds);
  }

  planWander(): FloorPoint[] | null {
    const p = this.animal.root.position;
    const [rMin, rMax] = BEHAVIOUR.wanderStep;
    const search = this.map.search(this.startCell(), this.clearance, rMax * 1.5);
    const cells = this.map.sampleRing(p.x, p.z, rMin, rMax, 8, this.clearance, this.random);
    const target = cells.find((c) => Number.isFinite(search.cost[c]!));
    return target === undefined ? null : this.pathTo(search, target);
  }

  planHide(): FloorPoint[] | null {
    const p = this.animal.root.position;
    const search = this.map.search(this.startCell(), this.clearance, HIDING.maxPath);
    const cells = new Set(this.map.sampleRing(p.x, p.z, HIDING.ringMin, HIDING.ringMax, HIDING.candidates, this.clearance, this.random));
    for (const c of this.memory.cells(this.time)) cells.add(c);
    const candidates: HidingCandidate[] = [];
    for (const cell of cells) {
      const cost = search.cost[cell]!;
      if (cost >= HIDING.minPath && cost <= HIDING.maxPath && this.map.walkable(cell, this.clearance)) candidates.push({ cell, x: this.map.centreX(cell), z: this.map.centreZ(cell), pathLength: cost });
    }
    this.world.camera.getWorldPosition(_eye);
    const { best, scored } = chooseHidingSpot(candidates, this.probe(), { x: _eye.x, z: _eye.z }, this.map.floorY, this.heights);
    for (const s of scored) {
      if (s.cover === 'hidden') this.memory.remember(s.cell, this.time);
      else this.memory.forget(s.cell);
    }
    this.candidates = scored;
    this.chosen = best;
    return best ? this.pathTo(search, best.cell) : null;
  }

  planEscape(): FloorPoint[] | null {
    const search = this.map.search(this.startCell(), this.clearance, ESCAPE.maxPath);
    const reached: number[] = [];
    for (let c = 0; c < search.cost.length; c++) if (Number.isFinite(search.cost[c]!) && c !== search.from) reached.push(c);
    if (reached.length === 0) return null;
    const camera = this.world.camera;
    camera.getWorldPosition(_eye);
    const mid = this.map.floorY + this.animal.def.heightM / 2;
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < ESCAPE.samples; i++) {
      const cell = reached[Math.floor(this.random() * reached.length)]!;
      const x = this.map.centreX(cell);
      const z = this.map.centreZ(cell);
      const out = !inCameraView(camera, x, mid, z);
      const score = (out ? ESCAPE.outOfViewBonus : 0) + Math.hypot(x - _eye.x, z - _eye.z) + ESCAPE.pathBonus * search.cost[cell]!;
      if (score > bestScore) {
        bestScore = score;
        best = cell;
      }
    }
    return this.pathTo(search, best);
  }

  exposed(): boolean {
    const p = this.animal.root.position;
    this.world.camera.getWorldPosition(_eye);
    if (Math.hypot(p.x - _eye.x, p.z - _eye.z) <= BEHAVIOUR.exposedPlayerDistance) return false;
    const { cover, hiddenShare } = coverAt(this.probe(), p.x, p.z, this.map.floorY, this.heights);
    return cover === 'visible' && hiddenShare === 0;
  }

  /** The animal's cell, or the nearest walkable cell when it stands on one that is not walkable (any more). */
  private startCell(): number {
    const p = this.animal.root.position;
    const cell = this.map.cellAt(p.x, p.z);
    if (this.map.walkable(cell, this.clearance)) return cell;
    const near = this.map.nearestWalkable(p.x, p.z, this.clearance, 1);
    return near < 0 ? cell : near;
  }

  private pathTo(search: PathSearch, cell: number): FloorPoint[] | null {
    const cells = this.map.cellPath(search, cell);
    if (!cells) return null;
    const p = this.animal.root.position;
    return this.map.smoothPath(cells, this.clearance, { x: p.x, z: p.z });
  }

  /** The hiding probe for this moment: the latest depth map, or the camera's view alone while there is none. */
  private probe(): HidingProbe {
    const depth = this.world.depthMap;
    const camera = this.world.camera;
    const geometry = depth.valid ? (this.geometry = depthGeometry(depth, this.geometry)) : null;
    camera.getWorldPosition(_eye);
    const eyeX = _eye.x;
    const eyeZ = _eye.z;
    return {
      depthAt: (x, y, z) => {
        if (geometry) return realDepthAt(depth, geometry, _point.set(x, y, z));
        return inCameraView(camera, x, y, z) ? { real: DEPTH.farMeters, own: 0 } : null;
      },
      lineBlocked: (x, z) => this.map.lineCrossesObstacle(eyeX, eyeZ, x, z),
    };
  }
}

/** Pause before the next spawn, game seconds. */
export function respawnDelay(random: () => number): number {
  return between(SPAWN.respawnSeconds, random);
}
