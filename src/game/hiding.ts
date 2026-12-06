import { FLEE, HIDING } from '../tuning.ts';
import type { DepthAtPoint } from '../world/depthPoints.ts';
import type { FloorPoint } from './floorMap.ts';

/** How well a spot hides an animal from the player: hidden in view by something real, out of the camera's view, behind obstacle cells, visible. */
export type Cover = 'hidden' | 'outOfView' | 'blocked' | 'visible';

/** The world as hiding sees it at the moment of a decision. */
export interface HidingProbe {
  /** Real and own planar depth of a world point in the latest depth view; null when the point lies outside that view. */
  depthAt(x: number, y: number, z: number): DepthAtPoint | null;
  /** Whether the floor-map line from the camera to (x, z) crosses an obstacle cell. */
  lineBlocked(x: number, z: number): boolean;
}

/** A reachable floor cell considered as a hiding spot. */
export interface HidingCandidate {
  cell: number;
  x: number;
  z: number;
  /** Path length from the animal, metres. */
  pathLength: number;
}

export interface ScoredSpot extends HidingCandidate {
  cover: Cover;
  score: number;
}

/** Heights above the floor tested for an animal `height` tall: HIDING.probes heights from HIDING.probeLow up to the full height. */
export function probeHeights(height: number): number[] {
  const low = Math.min(HIDING.probeLow, height);
  const n = HIDING.probes;
  return Array.from({ length: n }, (_, i) => (n === 1 ? height : low + ((height - low) * i) / (n - 1)));
}

/**
 * Cover of an animal standing at (x, z) on the floor at `floorY`, tested at `heights`:
 * 'hidden' when every probe inside the depth view reads real depth more than HIDING.margin nearer than itself,
 * 'outOfView' when no probe is inside it, else 'blocked' when the floor-map line of sight crosses an obstacle, else 'visible'.
 * `hiddenShare` is the share of in-view probes that are hidden.
 */
export function coverAt(probe: HidingProbe, x: number, z: number, floorY: number, heights: readonly number[]): { cover: Cover; hiddenShare: number } {
  let inView = 0;
  let hidden = 0;
  for (const h of heights) {
    const d = probe.depthAt(x, floorY + h, z);
    if (!d) continue;
    inView++;
    if (d.real < d.own - HIDING.margin) hidden++;
  }
  if (inView === 0) return { cover: 'outOfView', hiddenShare: 0 };
  const hiddenShare = hidden / inView;
  if (hidden === inView) return { cover: 'hidden', hiddenShare };
  return { cover: probe.lineBlocked(x, z) ? 'blocked' : 'visible', hiddenShare };
}

const COVER_SCORE: Record<Cover, number> = {
  hidden: HIDING.scoreHidden,
  outOfView: HIDING.scoreOutOfView,
  blocked: HIDING.scoreBlocked,
  visible: HIDING.scoreVisible,
};

/** The cover of a spot and its cover score: the score per cover, plus HIDING.scorePartial × the hidden share when not fully hidden. */
function coverScore(probe: HidingProbe, x: number, z: number, floorY: number, heights: readonly number[]): { cover: Cover; score: number } {
  const { cover, hiddenShare } = coverAt(probe, x, z, floorY, heights);
  return { cover, score: COVER_SCORE[cover] + (cover === 'hidden' ? 0 : HIDING.scorePartial * hiddenShare) };
}

/** Scores a candidate seen from the player at `player`; -Infinity nearer the player than HIDING.minPlayerDistance. */
export function scoreSpot(candidate: HidingCandidate, probe: HidingProbe, player: FloorPoint, floorY: number, heights: readonly number[]): ScoredSpot {
  const distance = Math.hypot(candidate.x - player.x, candidate.z - player.z);
  if (distance < HIDING.minPlayerDistance) return { ...candidate, cover: 'visible', score: -Infinity };
  const { cover, score } = coverScore(probe, candidate.x, candidate.z, floorY, heights);
  return { ...candidate, cover, score: score + HIDING.distanceBonus * distance - HIDING.pathPenalty * candidate.pathLength };
}

/**
 * Scores a flee candidate for an animal at `from` running from the player at `player`: the cover score, plus FLEE.distancePerMetre
 * per metre from the player, plus FLEE.awayBonus × the cosine between the run and the direction from the player to the animal,
 * minus HIDING.pathPenalty per metre of path.
 */
export function scoreFleeSpot(candidate: HidingCandidate, probe: HidingProbe, player: FloorPoint, from: FloorPoint, floorY: number, heights: readonly number[]): ScoredSpot {
  const distance = Math.hypot(candidate.x - player.x, candidate.z - player.z);
  const { cover, score } = coverScore(probe, candidate.x, candidate.z, floorY, heights);
  const rx = candidate.x - from.x;
  const rz = candidate.z - from.z;
  const ax = from.x - player.x;
  const az = from.z - player.z;
  const lengths = Math.hypot(rx, rz) * Math.hypot(ax, az);
  const away = lengths > 0 ? (rx * ax + rz * az) / lengths : 0;
  return { ...candidate, cover, score: score + FLEE.distancePerMetre * distance + FLEE.awayBonus * away - HIDING.pathPenalty * candidate.pathLength };
}

/** Scores every flee candidate and returns them with the best one at least `minDistance` from the player, else the best of all; null without candidates. */
export function chooseFleeSpot(
  candidates: readonly HidingCandidate[],
  probe: HidingProbe,
  player: FloorPoint,
  from: FloorPoint,
  floorY: number,
  heights: readonly number[],
  minDistance: number,
): { best: ScoredSpot | null; scored: ScoredSpot[] } {
  const scored = candidates.map((c) => scoreFleeSpot(c, probe, player, from, floorY, heights));
  let best: ScoredSpot | null = null;
  let bestFar: ScoredSpot | null = null;
  for (const s of scored) {
    if (!best || s.score > best.score) best = s;
    if (Math.hypot(s.x - player.x, s.z - player.z) >= minDistance && (!bestFar || s.score > bestFar.score)) bestFar = s;
  }
  return { best: bestFar ?? best, scored };
}

/** Scores every candidate and returns them with the best one; null when none can be chosen. */
export function chooseHidingSpot(
  candidates: readonly HidingCandidate[],
  probe: HidingProbe,
  player: FloorPoint,
  floorY: number,
  heights: readonly number[],
): { best: ScoredSpot | null; scored: ScoredSpot[] } {
  const scored = candidates.map((c) => scoreSpot(c, probe, player, floorY, heights));
  let best: ScoredSpot | null = null;
  for (const s of scored) if (s.score > -Infinity && (!best || s.score > best.score)) best = s;
  return { best, scored };
}

/** Cells that tested hidden recently, offered again as extra candidates; the oldest drop out first. Times in game seconds. */
export class HidingMemory {
  private readonly entries = new Map<number, number>();

  remember(cell: number, now: number): void {
    this.entries.delete(cell);
    this.entries.set(cell, now);
    while (this.entries.size > HIDING.memorySize) this.entries.delete(this.entries.keys().next().value!);
  }

  forget(cell: number): void {
    this.entries.delete(cell);
  }

  /** Remembered cells younger than HIDING.memorySeconds. */
  cells(now: number): number[] {
    for (const [cell, time] of this.entries) if (now - time > HIDING.memorySeconds) this.entries.delete(cell);
    return [...this.entries.keys()];
  }
}
