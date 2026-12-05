import { DirectionalLight, Group, HemisphereLight } from 'three';
import { LIGHT } from '../tuning.ts';

/** Fixed sky/ground fill plus one sun; the light when no estimate from the room exists. */
export function createFallbackLights(): Group {
  const group = new Group();
  group.name = 'fallback-lights';
  group.add(new HemisphereLight(LIGHT.skyColor, LIGHT.groundColor, LIGHT.hemisphereIntensity));
  const sun = new DirectionalLight(LIGHT.sunColor, LIGHT.sunIntensity);
  sun.position.set(...LIGHT.sunDirection);
  group.add(sun);
  return group;
}
