import type { Scene, WebGLRenderer } from 'three';
import { XREstimatedLight } from 'three/addons/webxr/XREstimatedLight.js';
import { createFallbackLights } from '../render/lights.ts';
import { LIGHT } from '../tuning.ts';
import { PERF_FLAGS } from './perfFlags.ts';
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

  const estimated = new XREstimatedLight(renderer, LIGHT.environmentEstimation && PERF_FLAGS.environment);
  estimated.addEventListener('estimationstart', () => {
    status.estimating = true;
    scene.remove(fallback);
    scene.add(estimated);
    if (estimated.environment) scene.environment = estimated.environment;
  });
  estimated.addEventListener('estimationend', () => {
    status.estimating = false;
    scene.remove(estimated);
    scene.add(fallback);
    scene.environment = null;
  });
  return status;
}
