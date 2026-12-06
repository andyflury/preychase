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
  /** Reports the game's own CPU time in one frame for `part`, milliseconds; 'game' is the total. Shown in debug mode as average and worst per part. */
  setGameCost(part: string, ms: number): void;
  /** Adds an element to the debug panel; does nothing outside debug mode. */
  addDebug(element: HTMLElement): void;
  /** Adds an on/off switch to the debug panel; does nothing outside debug mode. */
  addDebugSwitch(label: string, on: boolean, onChange: (on: boolean) => void): void;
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
  };
}
