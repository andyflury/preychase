import { describe, expect, it } from 'vitest';
import { FLOOR_MAP } from '../tuning.ts';
import { classifyPoint, CONTESTED, FloorMap, FREE, IGNORED, OBSTACLE, UNKNOWN } from './floorMap.ts';

const FLOOR = -1;

/** A 4 m map centred on the origin, votes accepted from any distance. */
function emptyMap(): FloorMap {
  return new FloorMap(0, 0, FLOOR, 2, 100, 100);
}

/** Casts `passes` vote passes with one point per cell: obstacle where `blocked(x, z)`, floor elsewhere, nothing where `skip(x, z)`. */
function paint(map: FloorMap, blocked: (x: number, z: number) => boolean, skip: (x: number, z: number) => boolean = () => false, passes = 3): void {
  const points = new Float32Array(map.state.length * 3);
  let n = 0;
  for (let cell = 0; cell < map.state.length; cell++) {
    const x = map.centreX(cell);
    const z = map.centreZ(cell);
    if (skip(x, z)) continue;
    points.set([x, FLOOR + (blocked(x, z) ? 0.5 : 0), z], 3 * n++);
  }
  for (let i = 0; i < passes; i++) map.castVotes(points, n, 0, 0, 0);
}

/** A wall along z = 0 from x = -2 to x = 0.5, leaving a gap at x > 0.5. */
const wall = (x: number, z: number) => Math.abs(z) < 0.1 && x < 0.5;

function vote(map: FloorMap, points: number[][], eye = [0, 0, 0]): void {
  map.castVotes(Float32Array.from(points.flat()), points.length, eye[0]!, eye[1]!, eye[2]!);
}

const at = (map: FloorMap, x: number, z: number) => map.state[map.cellAt(x, z)];

describe('classifyPoint', () => {
  it('votes floor within the distance-dependent tolerance and obstacle only clearly above it and within the obstacle range', () => {
    expect(classifyPoint(0.02, 1, 4.5, 3.5)).toBe(FREE);
    expect(classifyPoint(0.06, 1, 4.5, 3.5)).toBe(IGNORED);
    expect(classifyPoint(0.06, 3, 4.5, 3.5)).toBe(FREE);
    expect(classifyPoint(0.12, 1, 4.5, 3.5)).toBe(IGNORED);
    expect(classifyPoint(FLOOR_MAP.obstacleMinHeight, 1, 4.5, 3.5)).toBe(OBSTACLE);
    expect(classifyPoint(0.14, 3.4, 4.5, 3.5)).toBe(IGNORED);
    expect(classifyPoint(0.15, 3.4, 4.5, 3.5)).toBe(OBSTACLE);
    expect(classifyPoint(0.15, 3.6, 4.5, 3.5)).toBe(IGNORED);
    expect(classifyPoint(0.5, 3.4, 4.5, 3.5)).toBe(OBSTACLE);
    expect(classifyPoint(0.5, 4, 4.5, 3.5)).toBe(IGNORED);
    expect(classifyPoint(0, 5, 4.5, 3.5)).toBe(IGNORED);
    expect(classifyPoint(1.8, 1, 4.5, 3.5)).toBe(IGNORED);
    expect(classifyPoint(-0.3, 1, 4.5, 3.5)).toBe(IGNORED);
  });
});

describe('FloorMap voting', () => {
  it('needs minPasses passes before a cell is known', () => {
    const map = emptyMap();
    const points = [[0.05, FLOOR, 0.05], [0.55, FLOOR + 0.4, 0.05]];
    vote(map, points);
    expect(at(map, 0.05, 0.05)).toBe(UNKNOWN);
    vote(map, points);
    expect(at(map, 0.05, 0.05)).toBe(FREE);
    expect(at(map, 0.55, 0.05)).toBe(OBSTACLE);
    expect(map.freeArea()).toBeCloseTo(0.01);
  });

  it('lets a few obstacle points among many floor points in a cell count as floor', () => {
    const map = emptyMap();
    const floor = Array.from({ length: 8 }, (_, i) => [0.01 + i * 0.01, FLOOR, 0.05]);
    for (let i = 0; i < 4; i++) vote(map, [...floor, [0.05, FLOOR + 0.4, 0.05]]);
    expect(at(map, 0.05, 0.05)).toBe(FREE);
  });

  it('makes a cell an obstacle where obstacle points are a real share, as at the foot of a wall or furniture', () => {
    const map = emptyMap();
    for (let i = 0; i < 3; i++) vote(map, [[0.05, FLOOR, 0.05], [0.06, FLOOR, 0.06], [0.07, FLOOR + 0.3, 0.07]]);
    expect(at(map, 0.05, 0.05)).toBe(OBSTACLE);
  });

  it('outweighs an occasional noisy obstacle pass with repeated floor passes, through contested', () => {
    const map = emptyMap();
    const floor = [[0.05, FLOOR, 0.05]];
    const noise = [[0.05, FLOOR + 0.4, 0.05]];
    vote(map, floor);
    vote(map, floor);
    vote(map, noise);
    expect(at(map, 0.05, 0.05)).toBe(CONTESTED);
    expect(map.walkable(map.cellAt(0.05, 0.05), 0)).toBe(false);
    for (let i = 0; i < 3; i++) vote(map, floor);
    expect(at(map, 0.05, 0.05)).toBe(FREE);
  });

  it('keeps a consistently seen obstacle and corrects one that moved away', () => {
    const map = emptyMap();
    for (let i = 0; i < 6; i++) vote(map, [[0.55, FLOOR + 0.4, 0.05], [0.05, FLOOR, 0.05]]);
    vote(map, [[0.55, FLOOR, 0.05]]);
    expect(at(map, 0.55, 0.05)).toBe(OBSTACLE);
    let passes = 1;
    while (at(map, 0.55, 0.05) !== FREE && passes < 20) {
      vote(map, [[0.55, FLOOR, 0.05]]);
      passes++;
    }
    expect(at(map, 0.55, 0.05)).toBe(FREE);
    expect(passes).toBeLessThan(10);
  });

  it('keeps a table footprint off limits when passes from above see its top and passes from below see the floor under it', () => {
    const map = emptyMap();
    paint(map, () => false);
    const footprint: number[][] = [];
    for (let x = 0.05; x < 0.6; x += 0.1) for (let z = 0.05; z < 0.6; z += 0.1) footprint.push([x, z]);
    const top = footprint.map(([x, z]) => [x!, FLOOR + 0.75, z!]);
    const under = footprint.map(([x, z]) => [x!, FLOOR, z!]);
    for (let i = 0; i < 4; i++) {
      vote(map, under);
      vote(map, under);
      vote(map, top);
    }
    for (const [x, z] of footprint) expect(map.walkable(map.cellAt(x!, z!), 0)).toBe(false);
  });

  it('ignores points too high, below the floor, beyond the range or outside the map', () => {
    const map = new FloorMap(0, 0, FLOOR, 2, 3, 3);
    const points = [[0.05, FLOOR + 1.8, 0.05], [0.25, FLOOR - 0.3, 0.05], [0.05, FLOOR, 1.95], [5, FLOOR, 0]];
    for (let i = 0; i < 3; i++) vote(map, points, [0, FLOOR + 1.1, -1.5]);
    expect(map.state.every((s) => s === UNKNOWN)).toBe(true);
  });

  it('classifies without voting', () => {
    const map = emptyMap();
    const classes = new Uint8Array(2);
    map.castVotes(Float32Array.from([0.05, FLOOR, 0.05, 0.5, FLOOR + 0.5, 0.5]), 2, 0, 0, 0, classes, false);
    expect(Array.from(classes)).toEqual([FREE, OBSTACLE]);
    expect(map.state.every((s) => s === UNKNOWN)).toBe(true);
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

  it('updates the clearance as cells turn obstacle and back', () => {
    const map = emptyMap();
    paint(map, () => false);
    const near = map.cellAt(0.25, 0.05);
    expect(map.walkable(near, 0.2)).toBe(true);
    for (let i = 0; i < 3; i++) vote(map, [[0.05, FLOOR + 0.5, 0.05]]);
    expect(map.walkable(near, 0.2)).toBe(false);
    for (let i = 0; i < 6; i++) vote(map, [[0.05, FLOOR, 0.05]]);
    expect(map.walkable(near, 0.2)).toBe(true);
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
    expect(search.cost(to)).toBeGreaterThan(4);
  });

  it('measures path length in metres and lists reached cells by distance', () => {
    const search = map.search(map.cellAt(-1.45, -1.45), 0.2);
    expect(search.cost(map.cellAt(-0.45, -1.45))).toBeCloseTo(1, 5);
    expect(search.cost(map.cellAt(-0.45, -0.45))).toBeCloseTo(1.4, 5);
    expect(search.settled[0]).toBe(search.from);
    for (let i = 1; i < search.settledCount; i++) expect(search.cost(search.settled[i]!)).toBeGreaterThanOrEqual(search.cost(search.settled[i - 1]!));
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
