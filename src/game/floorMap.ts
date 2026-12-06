import { FLOOR_MAP } from '../tuning.ts';

/** Cell states of the floor map. CONTESTED: seen as floor, but with too much obstacle evidence to walk on. */
export const UNKNOWN = 0;
export const FREE = 1;
export const OBSTACLE = 2;
export const CONTESTED = 3;
/** Class of a vote point that votes nothing; FREE and OBSTACLE are the others. */
export const IGNORED = 0;

/** Path cost units per cell edge and per cell diagonal; the diagonal rounds √2. */
const STRAIGHT = 10;
const DIAGONAL = 14;
/** Bucket ring of the path search: larger than the largest step. */
const BUCKETS = 16;

/** A position on the floor plane, metres. */
export interface FloorPoint {
  x: number;
  z: number;
}

/** Result of FloorMap.search; valid until the next search. */
export interface PathSearch {
  readonly from: number;
  /** Path length in metres from `from`; Infinity where not reached within the cost limit. */
  cost(cell: number): number;
  /** Reached cells in order of path length, `from` first; the first settledCount entries are valid. */
  readonly settled: Int32Array;
  readonly settledCount: number;
}

/** Obstacle cells within a clearance, counted per cell and kept up to date as cells change. */
interface WalkLayer {
  /** Cell index offsets of the clearance disc. */
  offsets: { dx: number; dz: number }[];
  /** Number of OBSTACLE cells within the clearance of each cell. */
  blocked: Uint16Array;
}

/**
 * Class of a world point `height` above the floor and `distance` from the eye: FREE within the distance-dependent floor tolerance
 * up to `freeRange`; OBSTACLE between FLOOR_MAP.obstacleMinHeight (and obstacleGap above the floor tolerance) and obstacleMaxHeight
 * up to `obstacleRange`; otherwise IGNORED.
 */
export function classifyPoint(height: number, distance: number, freeRange: number, obstacleRange: number): number {
  const F = FLOOR_MAP;
  if (distance > freeRange) return IGNORED;
  const tolerance = F.floorTolerance + F.floorTolerancePerMetre * distance;
  if (Math.abs(height) <= tolerance) return FREE;
  if (distance <= obstacleRange && height >= Math.max(F.obstacleMinHeight, tolerance + F.obstacleGap) && height <= F.obstacleMaxHeight) return OBSTACLE;
  return IGNORED;
}

/**
 * A square 2D grid on the floor plane, centred on a point, built from vote passes of world points.
 * Per pass, a cell's verdict is obstacle when at least FLOOR_MAP.obstaclePointShare of its points voted obstacle, else floor.
 * Each cell keeps the number of passes that saw it and a running obstacle share of the verdicts: seen in fewer than minPasses
 * passes it is UNKNOWN, else OBSTACLE, CONTESTED or FREE by its share. Walkable cells are FREE and keep a clearance from
 * OBSTACLE cells; UNKNOWN and CONTESTED cells are never walkable. Cell indices are row-major, x along a row, z across rows.
 */
export class FloorMap {
  readonly cellSize: number;
  /** Cells along each side. */
  readonly cols: number;
  /** World x and z of the grid's minimum corner. */
  readonly originX: number;
  readonly originZ: number;
  readonly floorY: number;
  /** Points farther from the eye than these don't vote free, or obstacle; metres. */
  readonly freeRange: number;
  readonly obstacleRange: number;
  /** State of every cell: UNKNOWN, FREE, OBSTACLE or CONTESTED. */
  readonly state: Uint8Array;
  /** Grows whenever a cell changes state. */
  version = 0;
  /** Number of FREE cells. */
  freeCells = 0;

  private readonly passes: Uint8Array;
  private readonly share: Float32Array;
  private readonly floorPoints: Uint16Array;
  private readonly obstaclePoints: Uint16Array;
  private readonly touched: Int32Array;
  private readonly layers = new Map<number, WalkLayer>();
  private inflateMs = 0;

  private generation = 0;
  private readonly reachedGen: Uint32Array;
  private readonly settledGen: Uint32Array;
  /** Path cost in integer units of STRAIGHT per cell edge. */
  private readonly cost: Int32Array;
  private readonly parent: Int32Array;
  private readonly settled: Int32Array;
  private readonly bucketHead = new Int32Array(BUCKETS);
  private entryCell: Int32Array;
  private entryNext: Int32Array;

  constructor(centreX: number, centreZ: number, floorY: number, radius: number, freeRange: number, obstacleRange: number, cellSize = FLOOR_MAP.cellSize) {
    this.cellSize = cellSize;
    this.cols = Math.ceil((2 * radius) / cellSize);
    this.originX = centreX - (this.cols * cellSize) / 2;
    this.originZ = centreZ - (this.cols * cellSize) / 2;
    this.floorY = floorY;
    this.freeRange = freeRange;
    this.obstacleRange = obstacleRange;
    const n = this.cols * this.cols;
    this.state = new Uint8Array(n);
    this.passes = new Uint8Array(n);
    this.share = new Float32Array(n);
    this.floorPoints = new Uint16Array(n);
    this.obstaclePoints = new Uint16Array(n);
    this.touched = new Int32Array(n);
    this.reachedGen = new Uint32Array(n);
    this.settledGen = new Uint32Array(n);
    this.cost = new Int32Array(n);
    this.parent = new Int32Array(n);
    this.settled = new Int32Array(n);
    this.entryCell = new Int32Array(4 * n);
    this.entryNext = new Int32Array(4 * n);
  }

  /** The cell containing (x, z), or -1 outside the map. */
  cellAt(x: number, z: number): number {
    const cx = Math.floor((x - this.originX) / this.cellSize);
    const cz = Math.floor((z - this.originZ) / this.cellSize);
    if (cx < 0 || cz < 0 || cx >= this.cols || cz >= this.cols) return -1;
    return cz * this.cols + cx;
  }

  /** World x of a cell's centre. */
  centreX(cell: number): number {
    return this.originX + ((cell % this.cols) + 0.5) * this.cellSize;
  }

  /** World z of a cell's centre. */
  centreZ(cell: number): number {
    return this.originZ + (Math.floor(cell / this.cols) + 0.5) * this.cellSize;
  }

  /** Known free floor in square metres. */
  freeArea(): number {
    return this.freeCells * this.cellSize * this.cellSize;
  }

  /** Milliseconds spent keeping walkability up to date since the last call. */
  takeInflateMs(): number {
    const ms = this.inflateMs;
    this.inflateMs = 0;
    return ms;
  }

  /**
   * Classifies `count` world points (x, y, z triples in `points`) seen from the eye at (eyeX, eyeY, eyeZ) into `classes` when given,
   * and with `vote` casts them as one vote pass.
   */
  castVotes(points: Float32Array, count: number, eyeX: number, eyeY: number, eyeZ: number, classes?: Uint8Array, vote = true): void {
    let touchedCount = 0;
    for (let i = 0; i < count; i++) {
      const x = points[3 * i]!;
      const y = points[3 * i + 1]!;
      const z = points[3 * i + 2]!;
      const dx = x - eyeX;
      const dy = y - eyeY;
      const dz = z - eyeZ;
      const cls = classifyPoint(y - this.floorY, Math.sqrt(dx * dx + dy * dy + dz * dz), this.freeRange, this.obstacleRange);
      if (classes) classes[i] = cls;
      if (!vote || cls === IGNORED) continue;
      const cell = this.cellAt(x, z);
      if (cell < 0) continue;
      if (this.floorPoints[cell] === 0 && this.obstaclePoints[cell] === 0) this.touched[touchedCount++] = cell;
      if (cls === FREE) this.floorPoints[cell]!++;
      else this.obstaclePoints[cell]!++;
    }
    const F = FLOOR_MAP;
    for (let i = 0; i < touchedCount; i++) {
      const cell = this.touched[i]!;
      const o = this.obstaclePoints[cell]!;
      const verdict = o > 0 && o >= F.obstaclePointShare * (o + this.floorPoints[cell]!) ? 1 : 0;
      this.floorPoints[cell] = 0;
      this.obstaclePoints[cell] = 0;
      const n = this.passes[cell]!;
      const share = n === 0 ? verdict : this.share[cell]! + F.shareRate * (verdict - this.share[cell]!);
      this.share[cell] = share;
      if (n < 255) this.passes[cell] = n + 1;
      const s = n + 1 < F.minPasses ? UNKNOWN : share >= F.obstacleShare ? OBSTACLE : share >= F.contestedShare ? CONTESTED : FREE;
      this.setState(cell, s);
    }
  }

  /** Sets a cell's state and keeps the free count and the walk layers current. */
  private setState(cell: number, s: number): void {
    const old = this.state[cell]!;
    if (old === s) return;
    this.state[cell] = s;
    this.version++;
    if (old === FREE) this.freeCells--;
    if (s === FREE) this.freeCells++;
    if ((old !== OBSTACLE && s !== OBSTACLE) || this.layers.size === 0) return;
    const start = performance.now();
    const delta = s === OBSTACLE ? 1 : -1;
    for (const layer of this.layers.values()) this.spread(layer, cell, delta);
    this.inflateMs += performance.now() - start;
  }

  private spread(layer: WalkLayer, cell: number, delta: number): void {
    const cols = this.cols;
    const cx = cell % cols;
    const cz = (cell - cx) / cols;
    const blocked = layer.blocked;
    for (const { dx, dz } of layer.offsets) {
      const x = cx + dx;
      const z = cz + dz;
      if (x >= 0 && z >= 0 && x < cols && z < cols) blocked[z * cols + x]! += delta;
    }
  }

  /** The walk layer for `clearance`, built on first use and updated with every change after that. */
  private layer(clearance: number): WalkLayer {
    let layer = this.layers.get(clearance);
    if (layer) return layer;
    const start = performance.now();
    const r = clearance / this.cellSize;
    const ri = Math.ceil(r);
    const offsets: { dx: number; dz: number }[] = [];
    for (let dz = -ri; dz <= ri; dz++) for (let dx = -ri; dx <= ri; dx++) if (dx * dx + dz * dz <= r * r) offsets.push({ dx, dz });
    layer = { offsets, blocked: new Uint16Array(this.state.length) };
    for (let i = 0; i < this.state.length; i++) if (this.state[i] === OBSTACLE) this.spread(layer, i, 1);
    this.layers.set(clearance, layer);
    this.inflateMs += performance.now() - start;
    return layer;
  }

  /** Whether an animal keeping `clearance` metres from obstacle cells may stand on `cell`. */
  walkable(cell: number, clearance: number): boolean {
    return cell >= 0 && this.state[cell] === FREE && this.layer(clearance).blocked[cell] === 0;
  }

  /** The walkable cell whose centre is nearest (x, z) within `maxDistance`, or -1. */
  nearestWalkable(x: number, z: number, clearance: number, maxDistance = Infinity): number {
    const blocked = this.layer(clearance).blocked;
    const state = this.state;
    const cols = this.cols;
    const gx = (x - this.originX) / this.cellSize - 0.5;
    const gz = (z - this.originZ) / this.cellSize - 0.5;
    const reach = Math.min(cols, Math.ceil(maxDistance / this.cellSize) + 1);
    const x0 = Math.max(0, Math.floor(gx) - reach);
    const x1 = Math.min(cols - 1, Math.ceil(gx) + reach);
    const z0 = Math.max(0, Math.floor(gz) - reach);
    const z1 = Math.min(cols - 1, Math.ceil(gz) + reach);
    let best = -1;
    let bestD = (maxDistance / this.cellSize) ** 2;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const cell = cz * cols + cx;
        if (state[cell] !== FREE || blocked[cell] !== 0) continue;
        const d = (cx - gx) ** 2 + (cz - gz) ** 2;
        if (d <= bestD) {
          bestD = d;
          best = cell;
        }
      }
    }
    return best;
  }

  /** Visits the cells a segment crosses, start cell first (-1 outside the map), until `visit` returns false; returns whether every visit returned true. */
  private traverse(ax: number, az: number, bx: number, bz: number, visit: (cell: number) => boolean): boolean {
    const s = this.cellSize;
    const gx0 = (ax - this.originX) / s;
    const gz0 = (az - this.originZ) / s;
    const gx1 = (bx - this.originX) / s;
    const gz1 = (bz - this.originZ) / s;
    let cx = Math.floor(gx0);
    let cz = Math.floor(gz0);
    const dx = gx1 - gx0;
    const dz = gz1 - gz0;
    const stepX = Math.sign(dx);
    const stepZ = Math.sign(dz);
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tMaxX = dx > 0 ? (cx + 1 - gx0) / dx : dx < 0 ? (gx0 - cx) / -dx : Infinity;
    let tMaxZ = dz > 0 ? (cz + 1 - gz0) / dz : dz < 0 ? (gz0 - cz) / -dz : Infinity;
    let steps = Math.abs(Math.floor(gx1) - cx) + Math.abs(Math.floor(gz1) - cz);
    const cols = this.cols;
    for (;;) {
      const inside = cx >= 0 && cz >= 0 && cx < cols && cz < cols;
      if (!visit(inside ? cz * cols + cx : -1)) return false;
      if (steps-- <= 0) return true;
      if (tMaxX < tMaxZ) {
        tMaxX += tDeltaX;
        cx += stepX;
      } else {
        tMaxZ += tDeltaZ;
        cz += stepZ;
      }
    }
  }

  /** Whether the segment from (ax, az) to (bx, bz) crosses an obstacle cell. */
  lineCrossesObstacle(ax: number, az: number, bx: number, bz: number): boolean {
    return !this.traverse(ax, az, bx, bz, (cell) => cell < 0 || this.state[cell] !== OBSTACLE);
  }

  /** Whether every cell the segment crosses is walkable. */
  segmentWalkable(ax: number, az: number, bx: number, bz: number, clearance: number): boolean {
    const blocked = this.layer(clearance).blocked;
    return this.traverse(ax, az, bx, bz, (cell) => cell >= 0 && this.state[cell] === FREE && blocked[cell] === 0);
  }

  /**
   * Cheapest 8-connected paths over walkable cells from `from` (which itself need not be walkable), without cutting corners:
   * a Dijkstra flood with a bucket queue over integer costs (diagonal 1.4 × edge) that settles cells up to `maxCost` metres.
   */
  search(from: number, clearance: number, maxCost = Infinity): PathSearch {
    const blocked = this.layer(clearance).blocked;
    const state = this.state;
    const cols = this.cols;
    const gen = ++this.generation;
    const { reachedGen, settledGen, cost, parent, settled, bucketHead } = this;
    // Integer costs: STRAIGHT per edge, DIAGONAL per diagonal; a bucket queue of BUCKETS rings settles them in order.
    const limit = Number.isFinite(maxCost) ? Math.floor((maxCost / this.cellSize) * STRAIGHT) : Infinity;
    bucketHead.fill(-1);
    let entries = 0;
    let pending = 0;
    let settledCount = 0;
    const push = (cell: number, c: number) => {
      if (entries === this.entryCell.length) this.growEntries();
      const b = c % BUCKETS;
      this.entryCell[entries] = cell;
      this.entryNext[entries] = bucketHead[b]!;
      bucketHead[b] = entries++;
      pending++;
    };
    const open = (c: number) => state[c] === FREE && blocked[c] === 0;
    if (from >= 0) {
      reachedGen[from] = gen;
      cost[from] = 0;
      parent[from] = -1;
      push(from, 0);
    }
    for (let current = 0; pending > 0 && current <= limit; current++) {
      const b = current % BUCKETS;
      let e = bucketHead[b]!;
      bucketHead[b] = -1;
      while (e >= 0) {
        const cell = this.entryCell[e]!;
        e = this.entryNext[e]!;
        pending--;
        if (cost[cell] !== current || settledGen[cell] === gen) continue;
        settledGen[cell] = gen;
        settled[settledCount++] = cell;
        const cx = cell % cols;
        const cz = (cell - cx) / cols;
        const west = cx > 0 && open(cell - 1);
        const east = cx < cols - 1 && open(cell + 1);
        const north = cz > 0 && open(cell - cols);
        const south = cz < cols - 1 && open(cell + cols);
        for (let k = 0; k < 8; k++) {
          let next: number;
          let step: number;
          switch (k) {
            case 0: if (!west) continue; next = cell - 1; step = STRAIGHT; break;
            case 1: if (!east) continue; next = cell + 1; step = STRAIGHT; break;
            case 2: if (!north) continue; next = cell - cols; step = STRAIGHT; break;
            case 3: if (!south) continue; next = cell + cols; step = STRAIGHT; break;
            case 4: if (!west || !north) continue; next = cell - cols - 1; step = DIAGONAL; break;
            case 5: if (!east || !north) continue; next = cell - cols + 1; step = DIAGONAL; break;
            case 6: if (!west || !south) continue; next = cell + cols - 1; step = DIAGONAL; break;
            default: if (!east || !south) continue; next = cell + cols + 1; step = DIAGONAL;
          }
          if ((k >= 4 && !open(next)) || settledGen[next] === gen) continue;
          const nc = current + step;
          if (reachedGen[next] === gen && cost[next]! <= nc) continue;
          reachedGen[next] = gen;
          cost[next] = nc;
          parent[next] = cell;
          push(next, nc);
        }
      }
    }
    const metresPerUnit = this.cellSize / STRAIGHT;
    return {
      from,
      settled,
      settledCount,
      cost: (cell) => (cell >= 0 && settledGen[cell] === gen ? cost[cell]! * metresPerUnit : Infinity),
    };
  }

  private growEntries(): void {
    const cells = new Int32Array(this.entryCell.length * 2);
    const next = new Int32Array(this.entryCell.length * 2);
    cells.set(this.entryCell);
    next.set(this.entryNext);
    this.entryCell = cells;
    this.entryNext = next;
  }

  /** The cells from the search's start to `to`, both included; null when the search did not reach it. */
  cellPath(search: PathSearch, to: number): number[] | null {
    if (!Number.isFinite(search.cost(to))) return null;
    const cells: number[] = [];
    for (let c = to; c >= 0; c = this.parent[c]!) cells.push(c);
    return cells.reverse();
  }

  /**
   * Shortens a cell path by string pulling: from each kept point, the farthest later cell centre reachable in a straight walkable line.
   * The first point is `start` when given, else the first cell's centre.
   */
  smoothPath(cells: readonly number[], clearance: number, start?: FloorPoint): FloorPoint[] {
    const points = cells.map((c) => ({ x: this.centreX(c), z: this.centreZ(c) }));
    if (start && points.length > 0) points[0] = { x: start.x, z: start.z };
    if (points.length <= 2) return points;
    const result = [points[0]!];
    let i = 0;
    while (i < points.length - 1) {
      let j = points.length - 1;
      const a = points[i]!;
      while (j > i + 1 && !this.segmentWalkable(a.x, a.z, points[j]!.x, points[j]!.z, clearance)) j--;
      result.push(points[j]!);
      i = j;
    }
    return result;
  }

  /** Up to `count` distinct walkable cells at random distances between `rMin` and `rMax` from (x, z), uniform over the ring's area. */
  sampleRing(x: number, z: number, rMin: number, rMax: number, count: number, clearance: number, random: () => number): number[] {
    const picked = new Set<number>();
    for (let tries = count * 20; tries > 0 && picked.size < count; tries--) {
      const angle = random() * 2 * Math.PI;
      const r = Math.sqrt(rMin * rMin + random() * (rMax * rMax - rMin * rMin));
      const cell = this.cellAt(x + r * Math.cos(angle), z + r * Math.sin(angle));
      if (this.walkable(cell, clearance)) picked.add(cell);
    }
    return [...picked];
  }
}
