import type { Scene, WebGLRenderer } from 'three';
import { XREstimatedLight } from 'three/addons/webxr/XREstimatedLight.js';
import { createFallbackLights } from '../render/lights.ts';
import type { LightStatus } from '../world/world.ts';

/**
 * Lights `scene` for the AR session: the fallback lights until estimates from the room arrive, then the estimated light.
 * Must run before the session is handed to the renderer.
 */
export function setupArLight(renderer: WebGLRenderer, scene: Scene, granted: boolean): LightStatus {
  const status: LightStatus = { granted, estimating: false };
  const fallback = createFallbackLights();
  scene.add(fallback);
  if (!granted) return status;

  // Light probe only, no reflection cube map: the cube map does not fit the S10's frame budget.
  const estimated = new XREstimatedLight(renderer, false);
  estimated.addEventListener('estimationstart', () => {
    status.estimating = true;
    scene.remove(fallback);
    scene.add(estimated);
  });
  estimated.addEventListener('estimationend', () => {
    status.estimating = false;
    scene.remove(estimated);
    scene.add(fallback);
  });
  return status;
}
