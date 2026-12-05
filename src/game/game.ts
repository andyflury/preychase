import { Plane, Vector3 } from 'three';
import { animalById } from '../data/animals.ts';
import { PLACEMENT } from '../tuning.ts';
import { createHud, debugMode } from '../ui/hud.ts';
import type { World } from '../world/world.ts';
import { Animal } from './animal.ts';
import { pointInFront } from '../world/placement.ts';

/**
 * Runs the game in `world`: calibrates the floor, then sets the fox on it in front of the player. Assets load from `assetRoot`.
 * With ?debug, a tap moves the fox to the tapped floor point, facing the player.
 */
export async function startGame(world: World, hudRoot: HTMLElement, assetRoot: URL): Promise<void> {
  const hud = createHud(hudRoot, world);
  hud.setPrompt('floor');
  const [floor, fox] = await Promise.all([world.calibrateFloor(), Animal.load(animalById('fox'), assetRoot, world.occlusion)]);
  hud.setPrompt(null);
  hud.setFloorY(floor.floorY);

  const eye = new Vector3();
  pointInFront(world.camera, floor.floorY, PLACEMENT.distance, fox.root.position);
  fox.faceTowards(world.camera.getWorldPosition(eye));
  fox.play('idle');
  world.scene.add(fox.root);
  world.onFrame((dt) => fox.update(dt));

  if (debugMode) {
    const floorPlane = new Plane(new Vector3(0, 1, 0), -floor.floorY);
    world.onTap((ray) => {
      if (!ray.intersectPlane(floorPlane, fox.root.position)) return;
      fox.faceTowards(world.camera.getWorldPosition(eye));
    });
  }
}
