import { Color, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { createFallbackLights } from '../render/lights.ts';
import { PLACEMENT, RENDER, SIM } from '../tuning.ts';
import { pointInFront } from '../world/placement.ts';
import type { FrameCallback, World } from '../world/world.ts';
import { attachFreeCamera } from './controls.ts';
import { createRoom } from './room.ts';

/** The desktop simulation as the game's World: a virtual room, a free camera at child eye height, fixed light, floor at y = 0. */
export function createSimWorld(container: HTMLElement): World {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, RENDER.pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight);
  container.prepend(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0xd9e0e4);
  scene.add(createRoom(), createFallbackLights());

  const camera = new PerspectiveCamera(SIM.fov, window.innerWidth / window.innerHeight, RENDER.near, RENDER.far);
  camera.position.set(0, SIM.eyeHeight, 0);
  const moveCamera = attachFreeCamera(camera, renderer.domElement);

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', onResize);

  const callbacks: FrameCallback[] = [];
  let last = -1;
  renderer.setAnimationLoop((time) => {
    const dt = last < 0 ? 0 : Math.min(0.1, (time - last) / 1000);
    last = time;
    moveCamera(dt);
    for (const callback of callbacks) callback(dt);
    renderer.render(scene, camera);
  });

  let resolveEnded!: () => void;
  const ended = new Promise<void>((resolve) => (resolveEnded = resolve));

  return {
    scene,
    camera,
    renderer,
    depth: { granted: false },
    light: { granted: false, estimating: false },
    ended,
    onFrame: (callback) => void callbacks.push(callback),
    calibrateFloor: async () => ({ floorY: 0, point: pointInFront(camera, 0, PLACEMENT.distance) }),
    end: () => {
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      renderer.domElement.remove();
      resolveEnded();
    },
  };
}
