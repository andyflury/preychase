import { describe, expect, it } from 'vitest';
import { FLOOR_MAP } from '../tuning.ts';
import { FloorMap, FREE, OBSTACLE, UNKNOWN } from './floorMap.ts';

const FLOOR = -1;

/** A 4 m map centred on the origin, votes accepted from any distance. */
function emptyMap(): FloorMap {
  return new FloorMap(0, 0, FLOOR, 2, 100);
}

/** Casts `passes` vote passes with one point per cell: obstacle where `blocked(x, z)`, floor elsewhere, nothing where `skip(x, z)`. */
function paint(map: FloorMap, blocked: (x: number, z: number) => boolean, skip: (x: number, z: number) => boolean = () => false, passes = 2): void {
  const points = new Float32Array(map.state.length * 3);
  let n = 0;
  for (let cell = 0; cell < map.state.length; cell++) {
    const x = map.centreX(cell);
    const z = map.centreZ(cell);
    if (skip(x, z)) continue;
    points.set([x, FLOOR + (blocked(x, z) ? 0.5 : 0), z], 3 * n++);
  }
  for (let i = 0; i < passes; i++) map.castVotes(points, n, 0, 0, 0, 0);
}

/** A wall along z = 0 from x = -2 to x = 0.5, leaving a gap at x > 0.5. */
const wall = (x: number, z: number) => Math.abs(z) < 0.1 && x < 0.5;

function vote(map: FloorMap, points: number[][], eye = [0, 0, 0], elapsed = 0): void {
  map.castVotes(Float32Array.from(points.flat()), points.length, eye[0]!, eye[1]!, eye[2]!, elapsed);
}

describe('FloorMap voting', () => {
  it('marks floor points free and points above the floor obstacle after enough passes', () => {
    const map = emptyMap();
    const points = [[0.05, FLOOR, 0.05], [0.55, FLOOR + 0.4, 0.05]];
    vote(map, points);
    expect(map.state[map.cellAt(0.05, 0.05)]).toBe(UNKNOWN);
    vote(map, points);
    expect(map.state[map.cellAt(0.05, 0.05)]).toBe(FREE);
    expect(map.state[map.cellAt(0.55, 0.05)]).toBe(OBSTACLE);
    expect(map.freeArea()).toBeCloseTo(0.01);
  });

  it('lets obstacle evidence win over floor evidence in the same cell', () => {
    const map = emptyMap();
    for (let i = 0; i < 4; i++) vote(map, [[0.05, FLOOR, 0.05], [0.06, FLOOR, 0.06], [0.07, FLOOR + 0.3, 0.07]]);
    expect(map.state[map.cellAt(0.05, 0.05)]).toBe(OBSTACLE);
  });

  it('ignores points too high, below the floor, beyond the range or outside the map', () => {
    const map = new FloorMap(0, 0, FLOOR, 2, 3);
    const points = [[0.05, FLOOR + 1.8, 0.05], [0.25, FLOOR - 0.3, 0.05], [0.05, FLOOR, 1.95], [5, FLOOR, 0]];
    for (let i = 0; i < 3; i++) vote(map, points, [0, FLOOR + 1.1, -1.5]);
    expect(map.state.every((s) => s === UNKNOWN)).toBe(true);
  });

  it('widens the floor tolerance with distance', () => {
    const map = emptyMap();
    const near = [0.05, FLOOR + 0.06, 0.05];
    const far = [0.05, FLOOR + 0.06, 1.85];
    const eye = [0.05, FLOOR + 0.5, -0.5];
    for (let i = 0; i < 3; i++) vote(map, [near, far], eye);
    expect(map.state[map.cellAt(near[0]!, near[2]!)]).toBe(UNKNOWN);
    expect(map.state[map.cellAt(far[0]!, far[2]!)]).toBe(FREE);
  });

  it('forgets evidence through decay and erodes an obstacle where only floor is seen', () => {
    const map = emptyMap();
    for (let i = 0; i < 3; i++) vote(map, [[0.05, FLOOR, 0.05], [0.55, FLOOR + 0.4, 0.05]]);
    vote(map, [], undefined, FLOOR_MAP.decaySeconds * 3);
    expect(map.state[map.cellAt(0.05, 0.05)]).toBe(UNKNOWN);

    const moved = emptyMap();
    for (let i = 0; i < 3; i++) vote(moved, [[0.55, FLOOR + 0.4, 0.05]]);
    expect(moved.state[moved.cellAt(0.55, 0.05)]).toBe(OBSTACLE);
    let passes = 0;
    while (moved.state[moved.cellAt(0.55, 0.05)] === OBSTACLE && passes < 100) {
      vote(moved, [[0.55, FLOOR, 0.05]], undefined, 0.1);
      passes++;
    }
    expect(moved.state[moved.cellAt(0.55, 0.05)]).toBe(FREE);
    expect(passes).toBeLessThan(20);
  });
});

describe('FloorMap walkability', () => {
  it('keeps the clearance from obstacle cells and never walks unknown cells', () => {
    const map = emptyMap();
    paint(map, wall, (x) => x < -1.5);
    expect(map.walkable(map.cellAt(1, 1), 0.2)).toBe(true);
    expect(map.walkable(map.cellAt(-0.5, 0.15), 0.2)).toBe(false);
    expect(map.walkable(map.cellAt(-0.5, 0.35), 0.2)).toBe(true);
    expect(map.walkable(map.cellAt(-1.8, 1), 0.2)).toBe(false);
  });

  it('finds the nearest walkable cell', () => {
    const map = emptyMap();
    paint(map, wall);
    const cell = map.nearestWalkable(-0.5, 0.02, 0.2);
    expect(map.centreX(cell)).toBeCloseTo(-0.45);
    expect(Math.abs(map.centreZ(cell))).toBeCloseTo(0.35);
    expect(map.nearestWalkable(-0.5, 0.02, 0.2, 0.1)).toBe(-1);
  });

  it('samples only walkable cells within the ring', () => {
    const map = emptyMap();
    paint(map, wall);
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cells = map.sampleRing(0, -1, 0.5, 1.5, 20, 0.2, random);
    expect(cells.length).toBe(20);
    for (const c of cells) {
      expect(map.walkable(c, 0.2)).toBe(true);
      const r = Math.hypot(map.centreX(c), map.centreZ(c) + 1);
      expect(r).toBeGreaterThan(0.5 - 0.08);
      expect(r).toBeLessThan(1.5 + 0.08);
    }
  });
});

describe('FloorMap paths', () => {
  const map = emptyMap();
  paint(map, wall);
  const from = map.cellAt(-1, -1);
  const to = map.cellAt(-1, 1);

  it('goes around the wall through the gap', () => {
    const search = map.search(from, 0.2);
    const cells = map.cellPath(search, to)!;
    expect(cells[0]).toBe(from);
    expect(cells.at(-1)).toBe(to);
    for (const c of cells) expect(map.walkable(c, 0.2) || c === from).toBe(true);
    expect(Math.max(...cells.map((c) => map.centreX(c)))).toBeGreaterThan(0.5);
    expect(search.cost[to]).toBeGreaterThan(4);
  });

  it('measures path length in metres', () => {
    const search = map.search(map.cellAt(-1.45, -1.45), 0.2);
    expect(search.cost[map.cellAt(-0.45, -1.45)]).toBeCloseTo(1, 5);
    expect(search.cost[map.cellAt(-0.45, -0.45)]).toBeCloseTo(Math.SQRT2, 5);
  });

  it('stops the flood beyond the cost limit and reports unreachable cells', () => {
    const search = map.search(from, 0.2, 1);
    expect(map.cellPath(search, map.cellAt(-1, -0.5))).not.toBeNull();
    expect(map.cellPath(search, to)).toBeNull();
    const closed = emptyMap();
    paint(closed, (_, z) => Math.abs(z) < 0.1);
    expect(closed.cellPath(closed.search(from, 0.2), to)).toBeNull();
  });

  it('smooths a path into straight walkable segments', () => {
    const cells = map.cellPath(map.search(from, 0.2), to)!;
    const points = map.smoothPath(cells, 0.2, { x: -1.02, z: -0.98 });
    expect(points.length).toBeGreaterThanOrEqual(3);
    expect(points.length).toBeLessThan(6);
    expect(points[0]).toEqual({ x: -1.02, z: -0.98 });
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      expect(map.segmentWalkable(a.x, a.z, b.x, b.z, 0.2) || i === 1).toBe(true);
    }
    const open = map.cellPath(map.search(map.cellAt(-1, -1), 0.2), map.cellAt(1, -1.5))!;
    expect(map.smoothPath(open, 0.2).length).toBe(2);
  });

  it('tells whether a line of sight crosses an obstacle cell', () => {
    expect(map.lineCrossesObstacle(-1, -1, -1, 1)).toBe(true);
    expect(map.lineCrossesObstacle(1, -1, 1, 1)).toBe(false);
    expect(map.lineCrossesObstacle(-1.5, -1, 1.2, 1.5)).toBe(true);
  });
});
