import { createDepthOverlay } from '../render/depthOverlay.ts';
import { DEBUG, HUD_FX } from '../tuning.ts';
import type { World } from '../world/world.ts';
import { ICONS } from './icons.ts';

/** ?debug in the URL: debug panel with its switches. */
export const debugMode = new URLSearchParams(location.search).has('debug');

/** A full-screen icon prompt: point at the floor, turn around once; null hides it. */
export type Prompt = 'floor' | 'turn' | null;

export interface Hud {
  setPrompt(prompt: Prompt): void;
  setFloorY(floorY: number): void;
  /** Reports the game's own CPU time in one frame for `part`, milliseconds; 'game' is the total. Shown in debug mode as average and worst per part. */
  setGameCost(part: string, ms: number): void;
  /** Adds an element to the debug panel; does nothing outside debug mode. */
  addDebug(element: HTMLElement): void;
  /** Adds an on/off switch to the debug panel; does nothing outside debug mode. */
  addDebugSwitch(label: string, on: boolean, onChange: (on: boolean) => void): void;
  /** Adds a line to the debug status, read at each refresh; does nothing outside debug mode. */
  addDebugLine(line: () => string): void;
  /** Shows the star counter with `total`. */
  setScore(total: number): void;
  /** "+points ★" pops where NDC (x, y) appears and flies to the star counter, which then shows `total`. */
  flyPoints(points: number, ndcX: number, ndcY: number, total: number): void;
  /** The "come closer" cue (footsteps) just above where NDC (x, y) appears, for HUD_FX.tooFarSeconds. */
  cueTooFar(ndcX: number, ndcY: number): void;
}

const PROMPT_ICONS = { floor: ICONS.floor, turn: ICONS.turn } as const;

/** A HUD button whose taps never reach the AR session as select events. */
function hudButton(className: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = className;
  button.addEventListener('beforexrselect', (e) => e.preventDefault());
  button.addEventListener('click', onClick);
  return button;
}

/** Builds the in-world HUD into `root`: exit button, icon prompts, star counter, catch cues and, in debug mode, the debug panel. */
export function createHud(root: HTMLElement, world: World): Hud {
  root.replaceChildren();

  const exit = hudButton('hud-exit', () => world.end());
  exit.setAttribute('aria-label', 'Beenden');
  exit.innerHTML = ICONS.exit;

  const prompt = document.createElement('div');
  prompt.className = 'hud-prompt';
  prompt.hidden = true;

  const score = document.createElement('div');
  score.className = 'hud-score';
  score.hidden = true;
  score.innerHTML = ICONS.star;
  const scoreText = document.createElement('span');
  scoreText.textContent = '0';
  score.append(scoreText);

  root.append(exit, prompt, score);

  /** HUD pixel position of NDC (x, y), kept `margin` pixels inside the HUD. */
  const toHud = (ndcX: number, ndcY: number, margin: number) => {
    const w = root.clientWidth;
    const h = root.clientHeight;
    return {
      x: Math.min(w - margin, Math.max(margin, ((ndcX + 1) / 2) * w)),
      y: Math.min(h - margin, Math.max(margin, ((1 - ndcY) / 2) * h)),
    };
  };
  let tooFar: HTMLElement | null = null;
  const debugLines: (() => string)[] = [];

  let floorY: number | null = null;
  const costs = new Map<string, { sum: number; worst: number }>();
  let costFrames = 0;
  let panel: HTMLElement | null = null;
  let switches: HTMLElement | null = null;
  const addSwitch = (label: string, on: boolean, onChange: (on: boolean) => void) => {
    const button = hudButton('hud-debug-toggle', () => {
      on = !on;
      button.setAttribute('aria-pressed', String(on));
      onChange(on);
    });
    button.textContent = label;
    button.setAttribute('aria-pressed', String(on));
    switches?.append(button);
  };
  if (debugMode) {
    panel = document.createElement('div');
    panel.className = 'hud-debug';
    const text = document.createElement('pre');
    switches = document.createElement('div');
    switches.className = 'hud-debug-switches';
    panel.append(text, switches);
    root.append(panel);
    const overlay = createDepthOverlay(world.occlusion);
    addSwitch('Tiefe', false, (on) => (on ? world.scene.add(overlay) : world.scene.remove(overlay)));

    // fps and frame time from performance.now() between frames, independent of the session's frame clock.
    let previous = -1;
    let frames = 0;
    let elapsed = 0;
    let worst = 0;
    world.onFrame(() => {
      const now = performance.now();
      if (previous >= 0) {
        const interval = now - previous;
        frames++;
        elapsed += interval;
        worst = Math.max(worst, interval);
      }
      previous = now;
      if (elapsed < DEBUG.refreshSeconds * 1000) return;
      const d = world.depth;
      text.textContent = [
        `fps    ${((frames * 1000) / elapsed).toFixed(0)}  ${(elapsed / frames).toFixed(1)} ms  max ${worst.toFixed(0)} ms`,
        `depth  ${d.granted ? `${d.usage} ${d.format} ${d.width}×${d.height}${world.occlusion.valid.value ? '' : ' (none)'}` : 'no'}`,
        `light  ${world.light.granted ? (world.light.estimating ? 'estimated' : 'granted, waiting') : 'fixed'}`,
        `floorY ${floorY === null ? '–' : floorY.toFixed(3)}`,
        ...debugLines.map((line) => line()),
        ...[...costs].map(([part, c]) => `${part.padEnd(6)} ${costFrames ? (c.sum / costFrames).toFixed(3) : '–'} ms  max ${c.worst.toFixed(2)} ms`),
      ].join('\n');
      frames = 0;
      elapsed = 0;
      worst = 0;
      for (const c of costs.values()) {
        c.sum = 0;
        c.worst = 0;
      }
      costFrames = 0;
    });
  }

  return {
    setPrompt(next) {
      prompt.hidden = next === null;
      prompt.innerHTML = next === null ? '' : PROMPT_ICONS[next];
    },
    setFloorY(y) {
      floorY = y;
    },
    setGameCost(part, ms) {
      if (!debugMode) return;
      let c = costs.get(part);
      if (!c) costs.set(part, (c = { sum: 0, worst: 0 }));
      c.sum += ms;
      c.worst = Math.max(c.worst, ms);
      if (part === 'game') costFrames++;
    },
    addDebug(element) {
      panel?.append(element);
    },
    addDebugSwitch(label, on, onChange) {
      addSwitch(label, on, onChange);
    },
    addDebugLine(line) {
      if (debugMode) debugLines.push(line);
    },
    setScore(total) {
      score.hidden = false;
      scoreText.textContent = String(total);
    },
    flyPoints(points, ndcX, ndcY, total) {
      const el = document.createElement('div');
      el.className = 'hud-points';
      el.innerHTML = `<span>+${points}</span>${ICONS.star}`;
      const { x, y } = toHud(ndcX, ndcY, 80);
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      root.append(el);
      const target = score.getBoundingClientRect();
      const origin = root.getBoundingClientRect();
      const dx = target.left + target.width / 2 - origin.left - x;
      const dy = target.top + target.height / 2 - origin.top - y;
      const pop = HUD_FX.pointsPopSeconds;
      const seconds = pop + HUD_FX.pointsFlySeconds;
      const at = (s: number) => s / seconds;
      el.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.3)', opacity: 0, offset: 0 },
          { transform: 'translate(-50%, -50%) scale(1.25)', opacity: 1, offset: at(0.2 * pop) },
          { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: at(pop), easing: 'ease-in' },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.45)`, opacity: 0.7, offset: 1 },
        ],
        { duration: seconds * 1000, fill: 'forwards' },
      ).finished.then(() => {
        el.remove();
        scoreText.textContent = String(total);
        score.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 300 });
      }, () => el.remove());
    },
    cueTooFar(ndcX, ndcY) {
      tooFar?.remove();
      const el = (tooFar = document.createElement('div'));
      el.className = 'hud-too-far';
      el.innerHTML = ICONS.footsteps;
      const { x, y } = toHud(ndcX, ndcY, 60);
      el.style.left = `${x}px`;
      el.style.top = `${Math.max(110, y)}px`;
      root.append(el);
      el.animate(
        [
          { transform: 'translate(-50%, -100%) scale(0.5)', opacity: 0, offset: 0 },
          { transform: 'translate(-50%, -100%) scale(1.15)', opacity: 1, offset: 0.15 },
          { transform: 'translate(-50%, -100%) scale(1)', opacity: 1, offset: 0.3 },
          { transform: 'translate(-50%, -115%) scale(1)', opacity: 1, offset: 0.55 },
          { transform: 'translate(-50%, -100%) scale(1)', opacity: 1, offset: 0.75 },
          { transform: 'translate(-50%, -100%) scale(0.9)', opacity: 0, offset: 1 },
        ],
        { duration: HUD_FX.tooFarSeconds * 1000, fill: 'forwards' },
      ).finished.then(() => el.remove(), () => el.remove());
    },
  };
}
