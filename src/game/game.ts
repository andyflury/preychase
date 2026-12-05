import { Plane, Vector3 } from 'three';
import { animalById } from '../data/animals.ts';
import { FLOOR_MAP } from '../tuning.ts';
import { createHud, debugMode } from '../ui/hud.ts';
import { createMinimap } from '../ui/minimap.ts';
import { horizontalForward } from '../world/placement.ts';
import type { World } from '../world/world.ts';
import { Animal } from './animal.ts';
import { FloorMap } from './floorMap.ts';
import { FloorVoter, scanDone, YawCoverage } from './floorScan.ts';
import { Prey, respawnDelay } from './prey.ts';

/**
 * Runs the game in `world`: calibrates the floor, scans the floor map while the player turns once, then lets the fox
 * wander, hide, turn restless and escape, and spawns it again after a pause. The floor map keeps learning from depth all game.
 * Assets load from `assetRoot`. With ?debug, a tap puts the fox on the walkable cell nearest the tapped floor point.
 */
export async function startGame(world: World, hudRoot: HTMLElement, assetRoot: URL): Promise<void> {
  const hud = createHud(hudRoot, world);
  hud.setPrompt('floor');
  const [floor, fox] = await Promise.all([world.calibrateFloor(), Animal.load(animalById('fox'), assetRoot, world.occlusion)]);
  hud.setFloorY(floor.floorY);

  const map = new FloorMap(floor.point.x, floor.point.z, floor.floorY, FLOOR_MAP.radiusIndoor, FLOOR_MAP.maxRangeIndoor);
  const voter = new FloorVoter(map);
  const coverage = new YawCoverage();
  const forward = new Vector3();
  const eye = new Vector3();
  let scanSeconds = 0;
  let prey: Prey | null = null;
  let respawnLeft = 0;
  hud.setPrompt('turn');

  const minimap = debugMode
    ? createMinimap({
        map,
        player: () => {
          world.camera.getWorldPosition(eye);
          horizontalForward(world.camera, forward);
          return { x: eye.x, z: eye.z, heading: Math.atan2(forward.x, -forward.z) };
        },
        animal: () => (prey && !prey.gone ? { x: fox.root.position.x, z: fox.root.position.z } : null),
        path: () => fox.remainingPath(),
        candidates: () => prey?.candidates ?? [],
        status: () => {
          if (!prey) return `scan ${coverage.degrees.toFixed(0)}°  free ${map.freeArea().toFixed(1)} m²`;
          const b = prey.behaviour;
          if (prey.gone) return `gone, next in ${respawnLeft.toFixed(0)} s`;
          const spot = b.mode === 'hide' || b.mode === 'restless' ? ` (${prey.chosen?.cover ?? '–'})` : '';
          return `${b.mode}${spot}  ${b.elapsed.toFixed(0)}/${b.escapeSeconds} s`;
        },
      })
    : null;
  if (minimap) hud.addDebug(minimap.element);

  world.onFrame((dt) => {
    const start = performance.now();
    voter.update(world.depthMap, dt);
    if (!prey) {
      scanSeconds += dt;
      horizontalForward(world.camera, forward);
      coverage.add(forward.x, forward.z);
      if (scanDone(coverage.degrees, map.freeArea(), scanSeconds)) {
        hud.setPrompt(null);
        prey = new Prey(fox, map, world);
        world.scene.add(fox.root);
        console.info(`[game] scan done after ${scanSeconds.toFixed(1)} s: ${coverage.degrees}°, ${map.freeArea().toFixed(1)} m² free`);
      }
    } else if (prey.gone) {
      respawnLeft -= dt;
      if (respawnLeft <= 0) {
        prey.spawn();
        console.info('[game] spawn');
      }
    } else {
      const mode = prey.behaviour.mode;
      prey.update(dt);
      if (prey.behaviour.mode !== mode) console.info(`[game] ${mode} → ${prey.behaviour.mode} at ${prey.behaviour.elapsed.toFixed(1)} s`);
      if (prey.gone) respawnLeft = respawnDelay(Math.random);
    }
    minimap?.update();
    hud.setGameCost(performance.now() - start);
  });

  if (debugMode) {
    const floorPlane = new Plane(new Vector3(0, 1, 0), -floor.floorY);
    const hit = new Vector3();
    world.onTap((ray) => {
      if (prey && !prey.gone && ray.intersectPlane(floorPlane, hit)) prey.teleport(hit);
    });
  }
}
