import { FLOOR_MAP } from '../tuning.ts';

/** Cell states of the floor map. */
export const UNKNOWN = 0;
export const FREE = 1;
export const OBSTACLE = 2;

/** A position on the floor plane, metres. */
export interface FloorPoint {
  x: number;
  z: number;
}

/** Result of FloorMap.search; its arrays are reused and stay valid until the next search. */
export interface PathSearch {
  readonly from: number;
  /** Path length in metres from `from` to each cell; Infinity where not reached. */
  readonly cost: Float32Array;
  /** Previous cell on the cheapest path; -1 at `from` and where not reached. */
  readonly parent: Int32Array;
}

const NEIGHBOURS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

/**
 * A square 2D grid on the floor plane, centred on a point, built from votes of world points:
 * a point near the floor height votes its cell free, a point above it votes obstacle. Obstacle wins within a vote pass,
 * floor seen where an obstacle was erodes the obstacle evidence, and all evidence decays slowly. Walkable cells are free and keep a clearance from obstacles;
 * unknown cells are never walkable. Cell indices are row-major, x along a row, z across rows.
 */
export class FloorMap {
  readonly cellSize: number;
  /** Cells along each side. */
  readonly cols: number;
  /** World x and z of the grid's minimum corner. */
  readonly originX: number;
  readonly originZ: number;
  readonly floorY: number;
  /** Points farther than this from the eye don't vote, metres. */
  readonly maxRange: number;
  /** State of every cell: UNKNOWN, FREE or OBSTACLE. */
  readonly state: Uint8Array;
  /** Grows whenever a cell changes state. */
  version = 0;
  /** Number of FREE cells. */
  freeCells = 0;

  private readonly free: Float32Array;
  private readonly obstacle: Float32Array;
  private readonly seen: Uint8Array;
  private readonly touched: Int32Array;
  private readonly walkCache = new Map<number, { version: number; mask: Uint8Array }>();
  private readonly cost: Float32Array;
  private readonly parent: Int32Array;
  private readonly closed: Uint8Array;

  constructor(centreX: number, centreZ: number, floorY: number, radius: number, maxRange: number, cellSize = FLOOR_MAP.cellSize) {
    this.cellSize = cellSize;
    this.cols = Math.ceil((2 * radius) / cellSize);
    this.originX = centreX - (this.cols * cellSize) / 2;
    this.originZ = centreZ - (this.cols * cellSize) / 2;
    this.floorY = floorY;
    this.maxRange = maxRange;
    const n = this.cols * this.cols;
    this.state = new Uint8Array(n);
    this.free = new Float32Array(n);
    this.obstacle = new Float32Array(n);
    this.seen = new Uint8Array(n);
    this.touched = new Int32Array(n);
    this.cost = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.closed = new Uint8Array(n);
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

  /**
   * One vote pass: `count` world points as x, y, z triples in `points`, seen from the eye at (eyeX, eyeY, eyeZ),
   * `elapsed` seconds after the previous pass. Decays all evidence, then adds one free or obstacle vote per cell the pass saw.
   */
  castVotes(points: Float32Array, count: number, eyeX: number, eyeY: number, eyeZ: number, elapsed: number): void {
    const F = FLOOR_MAP;
    if (elapsed > 0) {
      const k = Math.exp(-elapsed / F.decaySeconds);
      for (let i = 0; i < this.free.length; i++) {
        this.free[i]! *= k;
        this.obstacle[i]! *= k;
      }
    }
    let touchedCount = 0;
    for (let i = 0; i < count; i++) {
      const x = points[3 * i]!;
      const y = points[3 * i + 1]!;
      const z = points[3 * i + 2]!;
      const distance = Math.hypot(x - eyeX, y - eyeY, z - eyeZ);
      if (distance > this.maxRange) continue;
      const cell = this.cellAt(x, z);
      if (cell < 0) continue;
      const h = y - this.floorY;
      const tolerance = F.floorTolerance + F.floorTolerancePerMetre * distance;
      let flag: number;
      if (Math.abs(h) <= tolerance) flag = FREE;
      else if (h >= Math.max(F.obstacleMinHeight, tolerance + F.obstacleGap) && h <= F.obstacleMaxHeight) flag = OBSTACLE;
      else continue;
      if (this.seen[cell] === 0) this.touched[touchedCount++] = cell;
      this.seen[cell]! |= flag;
    }
    for (let i = 0; i < touchedCount; i++) {
      const cell = this.touched[i]!;
      if (this.seen[cell]! & OBSTACLE) {
        this.obstacle[cell] = Math.min(F.maxEvidence, this.obstacle[cell]! + 1);
      } else {
        this.free[cell] = Math.min(F.maxEvidence, this.free[cell]! + 1);
        this.obstacle[cell] = Math.max(0, this.obstacle[cell]! - F.freeErodesObstacle);
      }
      this.seen[cell] = 0;
    }
    let changed = false;
    let freeCells = 0;
    for (let i = 0; i < this.state.length; i++) {
      const s = this.obstacle[i]! >= F.obstacleVotes ? OBSTACLE : this.free[i]! >= F.freeVotes ? FREE : UNKNOWN;
      if (s === FREE) freeCells++;
      if (s !== this.state[i]) {
        this.state[i] = s;
        changed = true;
      }
    }
    this.freeCells = freeCells;
    if (changed) this.version++;
  }

  /** Walkable cells for an animal that keeps `clearance` metres from obstacle cells: 1 walkable, 0 not. Cached per clearance until the map changes. */
  walkableMask(clearance: number): Uint8Array {
    const cached = this.walkCache.get(clearance);
    if (cached && cached.version === this.version) return cached.mask;
    const cols = this.cols;
    const mask = cached?.mask ?? new Uint8Array(this.state.length);
    for (let i = 0; i < mask.length; i++) mask[i] = this.state[i] === FREE ? 1 : 0;
    const r = clearance / this.cellSize;
    const ri = Math.ceil(r);
    const offsets: [number, number][] = [];
    for (let dz = -ri; dz <= ri; dz++) for (let dx = -ri; dx <= ri; dx++) if (dx * dx + dz * dz <= r * r) offsets.push([dx, dz]);
    for (let i = 0; i < this.state.length; i++) {
      if (this.state[i] !== OBSTACLE) continue;
      const cx = i % cols;
      const cz = (i - cx) / cols;
      for (const [dx, dz] of offsets) {
        const x = cx + dx;
        const z = cz + dz;
        if (x >= 0 && z >= 0 && x < cols && z < cols) mask[z * cols + x] = 0;
      }
    }
    this.walkCache.set(clearance, { version: this.version, mask });
    return mask;
  }

  walkable(cell: number, clearance: number): boolean {
    return cell >= 0 && this.walkableMask(clearance)[cell] === 1;
  }

  /** The walkable cell whose centre is nearest (x, z) within `maxDistance`, or -1. */
  nearestWalkable(x: number, z: number, clearance: number, maxDistance = Infinity): number {
    const mask = this.walkableMask(clearance);
    const cols = this.cols;
    const gx = (x - this.originX) / this.cellSize - 0.5;
    const gz = (z - this.originZ) / this.cellSize - 0.5;
    const reach = Math.min(cols, Math.ceil(maxDistance / this.cellSize) + 1);
    const x0 = Math.max(0, Math.floor(gx) - reach);
    const x1 = Math.min(cols - 1, Math.ceil(gx) + reach);
    const z0 = Math.max(0, Math.floor(gz) - reach);
    const z1 = Math.min(cols - 1, Math.ceil(gz) + reach);
    const limit = (maxDistance / this.cellSize) ** 2;
    let best = -1;
    let bestD = limit;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const cell = cz * cols + cx;
        if (!mask[cell]) continue;
        const d = (cx - gx) ** 2 + (cz - gz) ** 2;
        if (d <= bestD) {
          bestD = d;
          best = cell;
        }
      }
    }
    return best;
  }

  /** Visits the cells a segment crosses, start cell first, until `visit` returns false; returns whether every visit returned true. */
  private traverse(ax: number, az: number, bx: number, bz: number, visit: (cell: number) => boolean): boolean {
    const s = this.cellSize;
    const gx0 = (ax - this.originX) / s;
    const gz0 = (az - this.originZ) / s;
    const gx1 = (bx - this.originX) / s;
    const gz1 = (bz - this.originZ) / s;
    let cx = Math.floor(gx0);
    let cz = Math.floor(gz0);
    const ex = Math.floor(gx1);
    const ez = Math.floor(gz1);
    const dx = gx1 - gx0;
    const dz = gz1 - gz0;
    const stepX = Math.sign(dx);
    const stepZ = Math.sign(dz);
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tMaxX = dx > 0 ? (cx + 1 - gx0) / dx : dx < 0 ? (gx0 - cx) / -dx : Infinity;
    let tMaxZ = dz > 0 ? (cz + 1 - gz0) / dz : dz < 0 ? (gz0 - cz) / -dz : Infinity;
    let steps = Math.abs(ex - cx) + Math.abs(ez - cz);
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
    const mask = this.walkableMask(clearance);
    return this.traverse(ax, az, bx, bz, (cell) => cell >= 0 && mask[cell] === 1);
  }

  /**
   * Cheapest 8-connected paths over walkable cells from `from` (which itself need not be walkable), without cutting corners:
   * a Dijkstra flood that stops beyond `maxCost` metres.
   */
  search(from: number, clearance: number, maxCost = Infinity): PathSearch {
    const mask = this.walkableMask(clearance);
    const cols = this.cols;
    const s = this.cellSize;
    const cost = this.cost.fill(Infinity);
    const parent = this.parent.fill(-1);
    const closed = this.closed.fill(0);
    const result = { from, cost, parent };
    if (from < 0) return result;
    const heap = new MinHeap();
    cost[from] = 0;
    heap.push(from, 0);
    while (heap.size > 0) {
      const cell = heap.pop();
      if (closed[cell]) continue;
      closed[cell] = 1;
      const g = cost[cell]!;
      if (g > maxCost) break;
      const cx = cell % cols;
      const cz = (cell - cx) / cols;
      for (const [dx, dz] of NEIGHBOURS) {
        const x = cx + dx;
        const z = cz + dz;
        if (x < 0 || z < 0 || x >= cols || z >= cols) continue;
        const next = z * cols + x;
        if (!mask[next] || closed[next]) continue;
        if (dx !== 0 && dz !== 0 && (!mask[cz * cols + x] || !mask[z * cols + cx])) continue;
        const ng = g + (dx !== 0 && dz !== 0 ? s * Math.SQRT2 : s);
        if (ng >= cost[next]!) continue;
        cost[next] = ng;
        parent[next] = cell;
        heap.push(next, ng);
      }
    }
    return result;
  }

  /** The cells from the search's start to `to`, both included; null when the search did not reach it. */
  cellPath(search: PathSearch, to: number): number[] | null {
    if (to < 0 || !Number.isFinite(search.cost[to]!)) return null;
    const cells: number[] = [];
    for (let c = to; c >= 0; c = search.parent[c]!) cells.push(c);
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
    const mask = this.walkableMask(clearance);
    const picked = new Set<number>();
    for (let tries = count * 20; tries > 0 && picked.size < count; tries--) {
      const angle = random() * 2 * Math.PI;
      const r = Math.sqrt(rMin * rMin + random() * (rMax * rMax - rMin * rMin));
      const cell = this.cellAt(x + r * Math.cos(angle), z + r * Math.sin(angle));
      if (cell >= 0 && mask[cell]) picked.add(cell);
    }
    return [...picked];
  }
}

/** Binary min-heap of cells by key; a cell may appear more than once. */
class MinHeap {
  private cells: number[] = [];
  private keys: number[] = [];

  get size(): number {
    return this.cells.length;
  }

  push(cell: number, key: number): void {
    const cells = this.cells;
    const keys = this.keys;
    let i = cells.length;
    cells.push(cell);
    keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p]! <= key) break;
      cells[i] = cells[p]!;
      keys[i] = keys[p]!;
      i = p;
    }
    cells[i] = cell;
    keys[i] = key;
  }

  pop(): number {
    const cells = this.cells;
    const keys = this.keys;
    const top = cells[0]!;
    const lastCell = cells.pop()!;
    const lastKey = keys.pop()!;
    const n = cells.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        const c = r < n && keys[r]! < keys[l]! ? r : l;
        if (keys[c]! >= lastKey) break;
        cells[i] = cells[c]!;
        keys[i] = keys[c]!;
        i = c;
      }
      cells[i] = lastCell;
      keys[i] = lastKey;
    }
    return top;
  }
}
