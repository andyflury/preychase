import { Plane, Vector3 } from 'three';
import { animalById } from '../data/animals.ts';
import { Sparkles } from '../render/sparkles.ts';
import { VotePoints } from '../render/votePoints.ts';
import { CATCH_FX, FLOOR_MAP } from '../tuning.ts';
import { createHud, debugMode } from '../ui/hud.ts';
import { createMinimap } from '../ui/minimap.ts';
import { projectToView, type ViewPoint } from '../world/depthPoints.ts';
import { horizontalForward } from '../world/placement.ts';
import type { World } from '../world/world.ts';
import { Animal } from './animal.ts';
import { FloorMap } from './floorMap.ts';
import { FloorVoter, scanDone, YawCoverage } from './floorScan.ts';
import { SpeedEstimator } from './playerSpeed.ts';
import { cameraView, inCameraView, Prey, respawnDelay } from './prey.ts';
import { catchPoints } from './scoring.ts';

const TAP_LABELS = { miss: 'miss', blocked: 'blocked', tooFar: 'too far', caught: 'caught' } as const;

/**
 * Runs the game in `world`: calibrates the floor, scans the floor map while the player turns once, then lets the fox
 * wander, hide, turn restless, flee from a rushing player and escape; a tap within reach catches it for points.
 * After an escape or a catch the fox spawns again after a pause. The floor map keeps learning from depth all game.
 * A frame either votes or plans, never both. Assets load from `assetRoot`.
 * With ?debug and the "Versetzen" switch on, a tap puts the fox on the walkable cell nearest the tapped floor point instead.
 */
export async function startGame(world: World, hudRoot: HTMLElement, assetRoot: URL): Promise<void> {
  const hud = createHud(hudRoot, world);
  hud.setPrompt('floor');
  const [floor, fox] = await Promise.all([world.calibrateFloor(), Animal.load(animalById('fox'), assetRoot, world.occlusion)]);
  hud.setFloorY(floor.floorY);

  const map = new FloorMap(floor.point.x, floor.point.z, floor.floorY, FLOOR_MAP.radiusIndoor, FLOOR_MAP.freeRangeIndoor, FLOOR_MAP.obstacleRangeIndoor);
  const voter = new FloorVoter(map);
  const coverage = new YawCoverage();
  const forward = new Vector3();
  const eye = new Vector3();
  const view = cameraView(world.camera);
  let scanSeconds = 0;
  let prey: Prey | null = null;
  let respawnLeft = 0;
  let lastMode = '';
  const speed = new SpeedEstimator();
  const sparkles = new Sparkles();
  world.scene.add(sparkles.object);
  let score = 0;
  let lastTap = '–';
  let teleport = false;
  hud.setPrompt('turn');

  const motion = () => (voter.still ? 'still' : 'moving');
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
          if (!prey) return `scan ${coverage.degrees.toFixed(0)}°  free ${map.freeArea().toFixed(1)} m²  ${motion()}`;
          const b = prey.behaviour;
          if (prey.gone) return `gone, next in ${respawnLeft.toFixed(0)} s  ${motion()}`;
          const spot = b.mode === 'hide' || b.mode === 'restless' ? ` (${prey.chosen?.cover ?? '–'})` : '';
          return `${b.mode}${spot}  ${b.elapsed.toFixed(0)}/${b.escapeSeconds} s  ${motion()}`;
        },
      })
    : null;
  let showMap = true;
  const votePoints = debugMode ? new VotePoints() : null;
  let shownPass = -1;
  if (minimap && votePoints) {
    hud.addDebugSwitch('Punkte', false, (on) => {
      voter.keepPoints = on;
      if (on) world.scene.add(votePoints.object);
      else world.scene.remove(votePoints.object);
    });
    hud.addDebugSwitch('Karte', true, (on) => {
      showMap = on;
      minimap.element.hidden = !on;
    });
    hud.addDebugSwitch('Versetzen', false, (on) => (teleport = on));
    hud.addDebug(minimap.element);
  }
  hud.addDebugLine(() => `player ${speed.speed.toFixed(2)} m/s${prey && !prey.gone ? `  ${prey.playerDistance.toFixed(1)} m` : ''}`);
  hud.addDebugLine(() => `tap    ${lastTap}`);

  world.onFrame((dt) => {
    const start = performance.now();
    let planned = false;
    let anim = 0;
    world.camera.getWorldPosition(eye);
    speed.update(eye.x, eye.z, dt);
    if (!prey) {
      scanSeconds += dt;
      if (scanDone(coverage.degrees, map.freeArea(), scanSeconds)) {
        hud.setPrompt(null);
        hud.setScore(score);
        prey = new Prey(fox, map, world);
        world.scene.add(fox.root);
        planned = true;
        console.info(`[game] scan done after ${scanSeconds.toFixed(1)} s: ${coverage.degrees}°, ${map.freeArea().toFixed(1)} m² free`);
      }
    } else if (prey.gone) {
      respawnLeft -= dt;
      if (respawnLeft <= 0) {
        prey.spawn();
        planned = true;
        console.info('[game] spawn');
      }
    } else {
      prey.think(dt, speed.speed);
      planned = prey.takePlanned();
      const thought = performance.now();
      const p = fox.root.position;
      fox.update(dt, inCameraView(cameraView(world.camera, view), p.x, p.y + fox.def.heightM / 2, p.z));
      anim = performance.now() - thought;
      if (prey.gone) respawnLeft = respawnDelay(Math.random);
    }
    const sparkleStart = performance.now();
    sparkles.update(dt);
    anim += performance.now() - sparkleStart;
    if (prey && prey.behaviour.mode !== lastMode) {
      if (lastMode) console.info(`[game] ${lastMode} → ${prey.behaviour.mode} at ${prey.behaviour.elapsed.toFixed(1)} s`);
      lastMode = prey.behaviour.mode;
    }
    const walkInDecide = map.takeInflateMs();
    const voteStart = performance.now();
    const decide = voteStart - start - anim;
    const voted = voter.update(world.depthMap, world.camera, dt, !planned);
    if (voted && !prey) {
      horizontalForward(world.camera, forward);
      coverage.add(forward.x, forward.z);
    }
    if (votePoints && voter.keepPoints && voter.passes !== shownPass) {
      shownPass = voter.passes;
      votePoints.update(voter.points, voter.classes, voter.count);
    }
    const walkInVote = map.takeInflateMs();
    const drawStart = performance.now();
    if (showMap) minimap?.update();
    const end = performance.now();
    hud.setGameCost('vote', drawStart - voteStart - walkInVote);
    hud.setGameCost('decide', decide - walkInDecide);
    hud.setGameCost('walk', walkInDecide + walkInVote);
    hud.setGameCost('anim', anim);
    hud.setGameCost('map', end - drawStart);
    hud.setGameCost('game', end - start);
  });

  const floorPlane = new Plane(new Vector3(0, 1, 0), -floor.floorY);
  const hit = new Vector3();
  const middle = new Vector3();
  const tapView = cameraView(world.camera);
  const screen: ViewPoint = { ndcX: 0, ndcY: 0, depth: 0 };
  /** Sets `middle` to the point `heightShare` of the fox's height up its middle and returns where it appears on screen, NDC; the screen centre when out of view. */
  const foxOnScreen = (heightShare: number): ViewPoint => {
    const p = fox.root.position;
    middle.set(p.x, p.y + fox.def.heightM * heightShare, p.z);
    return projectToView(middle, cameraView(world.camera, tapView).viewFromWorld, tapView.projection, screen) ?? { ndcX: 0, ndcY: 0, depth: 0 };
  };
  world.onTap((ray) => {
    if (!prey || prey.gone) return;
    if (teleport) {
      if (ray.intersectPlane(floorPlane, hit)) prey.teleport(hit);
      lastTap = 'teleport';
      return;
    }
    const elapsed = prey.behaviour.elapsed;
    const { verdict, distance } = prey.tap(ray);
    lastTap = verdict === 'miss' ? 'miss' : `${TAP_LABELS[verdict]} ${distance.toFixed(2)} m`;
    console.info(`[game] tap: ${lastTap}`);
    if (verdict === 'caught') {
      const points = catchPoints(fox.def.points, elapsed, fox.def.behaviour.escapeSeconds);
      score += points;
      const at = foxOnScreen(CATCH_FX.sparkleHeightShare);
      sparkles.burst(middle);
      hud.flyPoints(points, at.ndcX, at.ndcY, score);
      console.info(`[game] caught for ${points} points, total ${score}`);
    } else if (verdict === 'tooFar') {
      const at = foxOnScreen(1);
      hud.cueTooFar(at.ndcX, at.ndcY);
    }
  });
}
