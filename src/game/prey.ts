import { Box3, Matrix4, Vector3, type PerspectiveCamera, type Ray } from 'three';
import { BEHAVIOUR, DEPTH, ESCAPE, FLEE, FLOOR_MAP, HIDING, PLACEMENT, SPAWN } from '../tuning.ts';
import { depthGeometry, projectToView, realDepthAt, type DepthAtPoint, type DepthGeometry, type ViewPoint } from '../world/depthPoints.ts';
import { pointInFront } from '../world/placement.ts';
import type { World } from '../world/world.ts';
import type { Animal } from './animal.ts';
import { Behaviour, between, type Actor, type Gait, type Pose } from './behaviour.ts';
import { hitVolume, judgeTap, rayHitsVolume, type TapVerdict } from './catch.ts';
import type { FloorMap, FloorPoint, PathSearch } from './floorMap.ts';
import { chooseFleeSpot, chooseHidingSpot, coverAt, HidingMemory, probeHeights, type HidingCandidate, type HidingProbe, type ScoredSpot } from './hiding.ts';
import { rushing } from './playerSpeed.ts';

const _eye = new Vector3();
const _point = new Vector3();
const _view: ViewPoint = { ndcX: 0, ndcY: 0, depth: 0 };
const _depthAt: DepthAtPoint = { real: 0, own: 0 };
const _hit = new Vector3();

/** What a tap did to the animal: the verdict and the player's horizontal distance to the animal, metres. */
export interface TapResult {
  verdict: TapVerdict;
  distance: number;
}

/** The camera's current view for many inCameraView tests: its world-to-view matrix and projection. */
export interface CameraView {
  viewFromWorld: Matrix4;
  projection: Matrix4;
}

/** The camera's current view into `target`. */
export function cameraView(camera: PerspectiveCamera, target: CameraView = { viewFromWorld: new Matrix4(), projection: new Matrix4() }): CameraView {
  camera.updateMatrixWorld();
  target.viewFromWorld.copy(camera.matrixWorld).invert();
  target.projection.copy(camera.projectionMatrix);
  return target;
}

/** Whether a world point lies inside a camera view. */
export function inCameraView(view: CameraView, x: number, y: number, z: number): boolean {
  return projectToView(_point.set(x, y, z), view.viewFromWorld, view.projection, _view) !== null;
}

/**
 * Where a new animal appears: a walkable cell SPAWN.ringMin–ringMax from the player and out of the camera's view at every probe height;
 * else any walkable cell; else PLACEMENT.distance in front of the player.
 */
export function chooseSpawn(map: FloorMap, camera: PerspectiveCamera, clearance: number, heights: readonly number[], random: () => number): Vector3 {
  camera.getWorldPosition(_eye);
  const view = cameraView(camera);
  const y = map.floorY;
  const cells = map.sampleRing(_eye.x, _eye.z, SPAWN.ringMin, SPAWN.ringMax, SPAWN.samples, clearance, random);
  const outOfView = cells.find((c) => heights.every((h) => !inCameraView(view, map.centreX(c), y + h, map.centreZ(c))));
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
  /** Player's horizontal distance to the animal at the last think, metres. */
  playerDistance = Infinity;
  private readonly volume: Box3;
  private readonly memory = new HidingMemory();
  private geometry: DepthGeometry | undefined;
  private readonly view: CameraView = { viewFromWorld: new Matrix4(), projection: new Matrix4() };
  private time = 0;
  private planned = false;

  constructor(
    readonly animal: Animal,
    private readonly map: FloorMap,
    private readonly world: World,
    private readonly random: () => number = Math.random,
  ) {
    this.clearance = Math.round((animal.width / 2 + FLOOR_MAP.clearanceMargin) * 100) / 100;
    this.heights = probeHeights(animal.def.heightM);
    this.volume = hitVolume(animal.bounds);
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
    this.behaviour = new Behaviour<FloorPoint[]>(this, this.animal.def.behaviour.escapeSeconds, this.animal.def.behaviour.skittish, this.random);
  }

  /** Moves the animal to the walkable cell nearest `point` (or onto `point` itself when none is near), facing the player. */
  teleport(point: Vector3): void {
    const cell = this.map.nearestWalkable(point.x, point.z, this.clearance, 1);
    const at = cell < 0 ? point.clone().setY(this.map.floorY) : new Vector3(this.map.centreX(cell), this.map.floorY, this.map.centreZ(cell));
    this.animal.placeAt(at);
    this.animal.faceTowards(this.world.camera.getWorldPosition(_eye));
    this.behaviour.arrived();
  }

  /** Whether the behaviour planned (searched paths or judged cover) since the last call. */
  takePlanned(): boolean {
    const planned = this.planned;
    this.planned = false;
    return planned;
  }

  get gone(): boolean {
    return this.behaviour.mode === 'gone';
  }

  /** Advances the behaviour, which may plan; the body moves in animal.update. A player rushing the animal at `playerSpeed` startles it. */
  think(dt: number, playerSpeed: number): void {
    this.time += dt;
    this.world.camera.getWorldPosition(_eye);
    const p = this.animal.root.position;
    this.playerDistance = Math.hypot(p.x - _eye.x, p.z - _eye.z);
    if (rushing(this.playerDistance, playerSpeed)) this.behaviour.startle();
    this.behaviour.tick(dt);
  }

  /**
   * Judges a tap along `ray` against the animal's hit volume (rest-pose box grown by CATCH.hitScale, turned with the animal), the
   * real depth at the hit point and the player's distance: a catch starts the caught sequence, a too-far tap startles the animal.
   */
  tap(ray: Ray): TapResult {
    this.world.camera.getWorldPosition(_eye);
    const root = this.animal.root;
    const distance = Math.hypot(root.position.x - _eye.x, root.position.z - _eye.z);
    if (!this.behaviour.catchable) return { verdict: 'miss', distance };
    root.updateMatrixWorld();
    const hit = rayHitsVolume(ray, root.matrixWorld, this.volume, _hit);
    const depth = this.world.depthMap;
    const real = hit && depth.valid ? realDepthAt(depth, (this.geometry = depthGeometry(depth, this.geometry)), hit, _depthAt) : null;
    const verdict = judgeTap(hit !== null, distance, real);
    if (verdict === 'caught') this.behaviour.catch();
    else if (verdict === 'tooFar') this.behaviour.startle();
    return { verdict, distance };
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
    this.animal.play(pose, timeScale, pose === 'hop' || pose === 'happy');
  }

  facePlayer(): void {
    this.animal.turnTowards(this.world.camera.getWorldPosition(_eye));
  }

  fadeOut(seconds: number): void {
    this.animal.stop();
    this.animal.fadeOut(seconds);
  }

  planWander(): FloorPoint[] | null {
    this.planned = true;
    const p = this.animal.root.position;
    const [rMin, rMax] = BEHAVIOUR.wanderStep;
    const search = this.map.search(this.startCell(), this.clearance, rMax * 1.5);
    const cells = this.map.sampleRing(p.x, p.z, rMin, rMax, 8, this.clearance, this.random);
    const target = cells.find((c) => Number.isFinite(search.cost(c)));
    return target === undefined ? null : this.pathTo(search, target);
  }

  planHide(): FloorPoint[] | null {
    this.planned = true;
    const p = this.animal.root.position;
    const search = this.map.search(this.startCell(), this.clearance, HIDING.maxPath);
    const cells = new Set(this.map.sampleRing(p.x, p.z, HIDING.ringMin, HIDING.ringMax, HIDING.candidates, this.clearance, this.random));
    for (const c of this.memory.cells(this.time)) cells.add(c);
    const candidates: HidingCandidate[] = [];
    for (const cell of cells) {
      const cost = search.cost(cell);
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
    this.planned = true;
    const search = this.map.search(this.startCell(), this.clearance, ESCAPE.maxPath);
    if (search.settledCount <= 1) return null;
    const view = cameraView(this.world.camera, this.view);
    this.world.camera.getWorldPosition(_eye);
    const mid = this.map.floorY + this.animal.def.heightM / 2;
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < ESCAPE.samples; i++) {
      const cell = search.settled[1 + Math.floor(this.random() * (search.settledCount - 1))]!;
      const x = this.map.centreX(cell);
      const z = this.map.centreZ(cell);
      const out = !inCameraView(view, x, mid, z);
      const score = (out ? ESCAPE.outOfViewBonus : 0) + Math.hypot(x - _eye.x, z - _eye.z) + ESCAPE.pathBonus * search.cost(cell);
      if (score > bestScore) {
        bestScore = score;
        best = cell;
      }
    }
    return this.pathTo(search, best);
  }

  planFlee(): FloorPoint[] | null {
    this.planned = true;
    const search = this.map.search(this.startCell(), this.clearance, FLEE.maxPath);
    if (search.settledCount <= 1) return null;
    const cells = new Set<number>(this.memory.cells(this.time));
    for (let i = 0; i < FLEE.samples; i++) cells.add(search.settled[1 + Math.floor(this.random() * (search.settledCount - 1))]!);
    const candidates: HidingCandidate[] = [];
    for (const cell of cells) {
      const cost = search.cost(cell);
      if (cost >= HIDING.minPath && Number.isFinite(cost) && this.map.walkable(cell, this.clearance)) candidates.push({ cell, x: this.map.centreX(cell), z: this.map.centreZ(cell), pathLength: cost });
    }
    this.world.camera.getWorldPosition(_eye);
    const p = this.animal.root.position;
    const { best, scored } = chooseFleeSpot(candidates, this.probe(), { x: _eye.x, z: _eye.z }, { x: p.x, z: p.z }, this.map.floorY, this.heights, this.animal.def.behaviour.fleeDistance);
    for (const s of scored) {
      if (s.cover === 'hidden') this.memory.remember(s.cell, this.time);
      else this.memory.forget(s.cell);
    }
    this.candidates = scored;
    this.chosen = best;
    return best ? this.pathTo(search, best.cell) : null;
  }

  exposed(): boolean {
    this.planned = true;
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
    const view = geometry ? this.view : cameraView(camera, this.view);
    camera.getWorldPosition(_eye);
    const eyeX = _eye.x;
    const eyeZ = _eye.z;
    return {
      depthAt: (x, y, z) => {
        if (geometry) return realDepthAt(depth, geometry, _point.set(x, y, z), _depthAt);
        if (!inCameraView(view, x, y, z)) return null;
        _depthAt.real = DEPTH.farMeters;
        _depthAt.own = 0;
        return _depthAt;
      },
      lineBlocked: (x, z) => this.map.lineCrossesObstacle(eyeX, eyeZ, x, z),
    };
  }
}

/** Pause before the next spawn, game seconds. */
export function respawnDelay(random: () => number): number {
  return between(SPAWN.respawnSeconds, random);
}
