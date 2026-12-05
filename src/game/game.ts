import { animalById } from '../data/animals.ts';
import { PLACEMENT } from '../tuning.ts';
import { createHud } from '../ui/hud.ts';
import type { World } from '../world/world.ts';
import { Animal } from './animal.ts';
import { pointInFront } from '../world/placement.ts';

/** Runs the game in `world`: calibrates the floor, then sets the fox on it in front of the player. Assets load from `assetRoot`. */
export async function startGame(world: World, hudRoot: HTMLElement, assetRoot: URL): Promise<void> {
  const hud = createHud(hudRoot, world);
  hud.setPrompt('floor');
  const [floor, fox] = await Promise.all([world.calibrateFloor(), Animal.load(animalById('fox'), assetRoot)]);
  hud.setPrompt(null);
  hud.setFloorY(floor.floorY);

  pointInFront(world.camera, floor.floorY, PLACEMENT.distance, fox.root.position);
  fox.faceTowards(world.camera.getWorldPosition(fox.root.position.clone()));
  fox.play('idle');
  world.scene.add(fox.root);
  world.onFrame((dt) => fox.update(dt));
}
