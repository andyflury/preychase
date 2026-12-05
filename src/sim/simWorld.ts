import { PerspectiveCamera, Raycaster, Scene, Vector2, WebGLRenderer } from 'three';
import { createFallbackLights } from '../render/lights.ts';
import { PLACEMENT, RENDER, SIM } from '../tuning.ts';
import { pointInFront } from '../world/placement.ts';
import type { DepthStatus, FrameCallback, TapCallback, World } from '../world/world.ts';
import { DepthMap } from '../xr/depth.ts';
import { attachFreeCamera } from './controls.ts';
import { createRoom } from './room.ts';
import { SimDepthSensor } from './simDepth.ts';

/**
 * The desktop simulation as the game's World: a virtual room, a free camera at child eye height, fixed light, floor at y = 0.
 * The room stands in for the camera image: it is drawn first and its depth buffer cleared, so it hides animals only through
 * the depth map that SimDepthSensor renders from it, as real objects do in AR.
 */
export function createSimWorld(container: HTMLElement): World {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, RENDER.pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.autoClear = false;
  container.prepend(renderer.domElement);

  const room = new Scene();
  room.add(createRoom(), createFallbackLights());
  const scene = new Scene();
  scene.add(createFallbackLights());

  const camera = new PerspectiveCamera(SIM.fov, window.innerWidth / window.innerHeight, RENDER.near, RENDER.far);
  camera.position.set(0, SIM.eyeHeight, 0);
  const moveCamera = attachFreeCamera(camera, renderer.domElement);

  const depthMap = new DepthMap();
  const [depthWidth, depthHeight] = SIM.depthMapSize;
  const sensor = new SimDepthSensor(renderer, room, depthMap, depthWidth, depthHeight);
  const depth: DepthStatus = { granted: true, usage: 'simulated', format: 'float32', width: depthWidth, height: depthHeight };

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', onResize);

  const tapCallbacks: TapCallback[] = [];
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const down = new Vector2();
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => down.set(e.clientX, e.clientY));
  canvas.addEventListener('pointerup', (e) => {
    if (down.distanceTo(pointer.set(e.clientX, e.clientY)) > SIM.tapSlop) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    for (const callback of tapCallbacks) callback(raycaster.ray.clone());
  });

  const callbacks: FrameCallback[] = [];
  let last = -1;
  renderer.setAnimationLoop((time) => {
    const dt = last < 0 ? 0 : Math.min(0.1, (time - last) / 1000);
    last = time;
    moveCamera(dt);
    sensor.update(camera);
    for (const callback of callbacks) callback(dt);
    renderer.setClearColor(SIM.backgroundColor, 1);
    renderer.clear();
    renderer.render(room, camera);
    renderer.clearDepth();
    renderer.render(scene, camera);
  });

  let resolveEnded!: () => void;
  const ended = new Promise<void>((resolve) => (resolveEnded = resolve));

  return {
    scene,
    camera,
    renderer,
    depth,
    occlusion: depthMap.occlusion,
    light: { granted: false, estimating: false },
    ended,
    onFrame: (callback) => void callbacks.push(callback),
    onTap: (callback) => void tapCallbacks.push(callback),
    calibrateFloor: async () => ({ floorY: 0, point: pointInFront(camera, 0, PLACEMENT.distance) }),
    end: () => {
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', onResize);
      sensor.dispose();
      depthMap.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      resolveEnded();
    },
  };
}
