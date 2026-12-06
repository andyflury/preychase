import { DEBUG } from '../tuning.ts';
import { CONTESTED, FREE, OBSTACLE, UNKNOWN, type FloorMap, type FloorPoint } from '../game/floorMap.ts';
import type { ScoredSpot } from '../game/hiding.ts';

/** What the minimap draws, read at each redraw. */
export interface MinimapSource {
  readonly map: FloorMap;
  /** Player position on the floor and heading (radians, 0 facing -z, growing clockwise seen from above). */
  player(): FloorPoint & { heading: number };
  animal(): FloorPoint | null;
  path(): readonly FloorPoint[] | null;
  candidates(): readonly ScoredSpot[];
  /** One status line, e.g. the behaviour state and escape timer. */
  status(): string;
}

/**
 * Debug top-down map of the floor map, -z up: free green, obstacle red, contested orange, unknown clear; the player with heading,
 * the animal, its path and the last hiding candidates coloured by score from blue (low) to yellow (high).
 * Redraws at most every DEBUG.minimapRefreshSeconds.
 */
export function createMinimap(source: MinimapSource): { element: HTMLElement; update(): void } {
  const map = source.map;
  const element = document.createElement('div');
  element.className = 'hud-minimap';
  const canvas = document.createElement('canvas');
  const size = DEBUG.minimapSize;
  canvas.width = canvas.height = size;
  canvas.style.width = canvas.style.height = `${size}px`;
  const status = document.createElement('div');
  element.append(canvas, status);
  const ctx = canvas.getContext('2d')!;

  const cells = document.createElement('canvas');
  cells.width = cells.height = map.cols;
  const cellCtx = cells.getContext('2d')!;
  const image = cellCtx.createImageData(map.cols, map.cols);
  let drawnVersion = -1;

  const extent = map.cols * map.cellSize;
  const px = (x: number) => ((x - map.originX) / extent) * canvas.width;
  const pz = (z: number) => ((z - map.originZ) / extent) * canvas.height;

  let last = -Infinity;
  function update(): void {
    const now = performance.now();
    if (now - last < DEBUG.minimapRefreshSeconds * 1000) return;
    last = now;

    if (map.version !== drawnVersion) {
      drawnVersion = map.version;
      const data = image.data;
      for (let i = 0; i < map.state.length; i++) {
        const s = map.state[i];
        const o = 4 * i;
        data[o] = s === OBSTACLE ? 230 : s === CONTESTED ? 240 : 40;
        data[o + 1] = s === FREE ? 200 : s === CONTESTED ? 150 : 50;
        data[o + 2] = s === CONTESTED ? 20 : 60;
        data[o + 3] = s === UNKNOWN ? 0 : 210;
      }
      cellCtx.putImageData(image, 0, 0);
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cells, 0, 0, canvas.width, canvas.height);

    const candidates = source.candidates();
    const scores = candidates.map((c) => c.score).filter(Number.isFinite);
    const lo = Math.min(...scores);
    const hi = Math.max(...scores);
    for (const c of candidates) {
      const t = Number.isFinite(c.score) ? (hi > lo ? (c.score - lo) / (hi - lo) : 1) : 0;
      ctx.fillStyle = `rgb(${Math.round(60 + 195 * t)}, ${Math.round(80 + 150 * t)}, ${Math.round(230 - 200 * t)})`;
      ctx.beginPath();
      ctx.arc(px(c.x), pz(c.z), 2.5, 0, 2 * Math.PI);
      ctx.fill();
    }

    const path = source.path();
    if (path && path.length > 1) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px(path[0]!.x), pz(path[0]!.z));
      for (const p of path.slice(1)) ctx.lineTo(px(p.x), pz(p.z));
      ctx.stroke();
    }

    const animal = source.animal();
    if (animal) {
      ctx.fillStyle = '#ff8a1f';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px(animal.x), pz(animal.z), 4, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }

    const player = source.player();
    const x = px(player.x);
    const z = pz(player.z);
    const r = 5;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(player.heading) * 2 * r, z - Math.cos(player.heading) * 2 * r);
    ctx.lineTo(x + Math.sin(player.heading + 2.4) * r, z - Math.cos(player.heading + 2.4) * r);
    ctx.lineTo(x + Math.sin(player.heading - 2.4) * r, z - Math.cos(player.heading - 2.4) * r);
    ctx.closePath();
    ctx.fill();

    status.textContent = source.status();
  }

  return { element, update };
}
