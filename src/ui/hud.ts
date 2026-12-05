import { DEBUG } from '../tuning.ts';
import type { World } from '../world/world.ts';
import { ICONS } from './icons.ts';

/** A full-screen icon prompt; null hides it. */
export type Prompt = 'floor' | null;

export interface Hud {
  setPrompt(prompt: Prompt): void;
  setFloorY(floorY: number): void;
}

const PROMPT_ICONS = { floor: ICONS.floor } as const;

/** Builds the in-world HUD into `root`: exit button, icon prompts and, with ?debug in the URL, a debug panel. */
export function createHud(root: HTMLElement, world: World): Hud {
  root.replaceChildren();

  const exit = document.createElement('button');
  exit.className = 'hud-exit';
  exit.setAttribute('aria-label', 'Beenden');
  exit.innerHTML = ICONS.exit;
  exit.addEventListener('beforexrselect', (e) => e.preventDefault());
  exit.addEventListener('click', () => world.end());

  const prompt = document.createElement('div');
  prompt.className = 'hud-prompt';
  prompt.hidden = true;

  root.append(exit, prompt);

  let floorY: number | null = null;
  if (new URLSearchParams(location.search).has('debug')) {
    const panel = document.createElement('pre');
    panel.className = 'hud-debug';
    root.append(panel);
    let frames = 0;
    let elapsed = 0;
    world.onFrame((dt) => {
      frames++;
      elapsed += dt;
      if (elapsed < DEBUG.refreshSeconds) return;
      const d = world.depth;
      panel.textContent = [
        `fps    ${(frames / elapsed).toFixed(0)}`,
        `depth  ${d.granted ? `${d.usage} ${d.format} ${d.width}×${d.height}` : 'no'}`,
        `light  ${world.light.granted ? (world.light.estimating ? 'estimated' : 'granted, waiting') : 'fixed'}`,
        `floorY ${floorY === null ? '–' : floorY.toFixed(3)}`,
      ].join('\n');
      frames = 0;
      elapsed = 0;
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
  };
}
