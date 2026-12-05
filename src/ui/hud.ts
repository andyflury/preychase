import { createDepthOverlay } from '../render/depthOverlay.ts';
import { DEBUG } from '../tuning.ts';
import type { World } from '../world/world.ts';
import { ICONS } from './icons.ts';

/** ?debug in the URL: debug panel, depth overlay switch and tap-to-move. */
export const debugMode = new URLSearchParams(location.search).has('debug');

/** A full-screen icon prompt: point at the floor, turn around once; null hides it. */
export type Prompt = 'floor' | 'turn' | null;

export interface Hud {
  setPrompt(prompt: Prompt): void;
  setFloorY(floorY: number): void;
  /** Reports the game's own CPU time of one frame, milliseconds; shown in debug mode. */
  setGameCost(ms: number): void;
  /** Adds an element to the debug panel; does nothing outside debug mode. */
  addDebug(element: HTMLElement): void;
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

/** Builds the in-world HUD into `root`: exit button, icon prompts and, in debug mode, the debug panel. */
export function createHud(root: HTMLElement, world: World): Hud {
  root.replaceChildren();

  const exit = hudButton('hud-exit', () => world.end());
  exit.setAttribute('aria-label', 'Beenden');
  exit.innerHTML = ICONS.exit;

  const prompt = document.createElement('div');
  prompt.className = 'hud-prompt';
  prompt.hidden = true;

  root.append(exit, prompt);

  let floorY: number | null = null;
  let gameCostSum = 0;
  let gameCostWorst = 0;
  let gameCostFrames = 0;
  let panel: HTMLElement | null = null;
  if (debugMode) {
    panel = document.createElement('div');
    panel.className = 'hud-debug';
    const text = document.createElement('pre');
    const overlay = createDepthOverlay(world.occlusion);
    const depthToggle = hudButton('hud-debug-toggle', () => {
      const show = !overlay.parent;
      if (show) world.scene.add(overlay);
      else world.scene.remove(overlay);
      depthToggle.setAttribute('aria-pressed', String(show));
    });
    depthToggle.textContent = 'Tiefe';
    depthToggle.setAttribute('aria-pressed', 'false');
    panel.append(text, depthToggle);
    root.append(panel);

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
        `game   ${gameCostFrames ? (gameCostSum / gameCostFrames).toFixed(2) : '–'} ms  max ${gameCostWorst.toFixed(1)} ms`,
      ].join('\n');
      frames = 0;
      elapsed = 0;
      worst = 0;
      gameCostSum = 0;
      gameCostWorst = 0;
      gameCostFrames = 0;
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
    setGameCost(ms) {
      gameCostSum += ms;
      gameCostWorst = Math.max(gameCostWorst, ms);
      gameCostFrames++;
    },
    addDebug(element) {
      panel?.append(element);
    },
  };
}
