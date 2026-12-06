import { MathUtils, PerspectiveCamera, Ray, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { createFallbackLights } from '../render/lights.ts';
import { PLACEMENT, RENDER, SIM } from '../tuning.ts';
import { pointInFront } from '../world/placement.ts';
import type { DepthStatus, FrameCallback, TapCallback, World } from '../world/world.ts';
import { DepthMap } from '../xr/depth.ts';
import { attachFreeCamera } from './controls.ts';
import { createRoom } from './room.ts';
import { SimDepthSensor } from './simDepth.ts';

/** Camera control for scripted checks (Playwright), installed as window.__sim. Angles in degrees; positive yaw turns left. */
export interface SimHook {
  /** Turns the view about the vertical axis by `degrees` over `seconds` (default at SIM.scriptTurnRate); resolves when done. */
  turn(degrees: number, seconds?: number): Promise<void>;
  /** Sets the view's yaw and pitch. */
  look(yaw: number, pitch: number): void;
  /** Puts the eye above floor point (x, z). */
  move(x: number, z: number): void;
  /** Walks the eye in a straight line to above floor point (x, z) at `speed` metres per second of wall-clock time; resolves on arrival. */
  walkTo(x: number, z: number, speed: number): Promise<void>;
  pose(): { x: number; z: number; yaw: number; pitch: number };
  /** Taps the view where world point (x, y, z) appears, as a click there would. */
  tap(x: number, y: number, z: number): void;
  /** Taps the view at CSS pixel (x, y) of the canvas, as a click there would. */
  tapScreen(x: number, y: number): void;
  /** World position of the named object in the game scene and whether it is visible; null when there is none. */
  object(name: string): { x: number; y: number; z: number; visible: boolean } | null;
}

/**
 * The desktop simulation as the game's World: a virtual flat, a free camera at child eye height, fixed light, floor at y = 0.
 * The room stands in for the camera image: it is drawn first and its depth buffer cleared, so it hides animals only through
 * the depth map that SimDepthSensor renders from it, as real objects do in AR. ?speed=n multiplies the dt that frame callbacks get;
 * ?depthLag=frames, ?depthNoise=share and ?depthBias=share add device-like faults to the depth.
 */
export function createSimWorld(container: HTMLElement): World {
  const params = new URLSearchParams(location.search);
  const speed = Number(params.get('speed')) || 1;
  const faults = { lagFrames: Number(params.get('depthLag')) || 0, noise: Number(params.get('depthNoise')) || 0, bias: Number(params.get('depthBias')) || 0 };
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
  const sensor = new SimDepthSensor(renderer, room, depthMap, depthWidth, depthHeight, faults);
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
  const tapAt = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    for (const callback of tapCallbacks) callback(raycaster.ray.clone());
  };
  canvas.addEventListener('pointerdown', (e) => down.set(e.clientX, e.clientY));
  canvas.addEventListener('pointerup', (e) => {
    if (down.distanceTo(pointer.set(e.clientX, e.clientY)) > SIM.tapSlop) return;
    tapAt(e.clientX, e.clientY);
  });

  let turnLeft = 0;
  let turnRate = 0;
  let turnDone: (() => void) | null = null;
  const walkTarget = new Vector3();
  let walkSpeed = 0;
  let walkDone: (() => void) | null = null;
  const hook: SimHook = {
    turn: (degrees, seconds = Math.abs(degrees) / SIM.scriptTurnRate) =>
      new Promise((resolve) => {
        turnDone?.();
        turnLeft = MathUtils.degToRad(degrees);
        turnRate = Math.abs(turnLeft) / Math.max(seconds, 1e-3);
        turnDone = resolve;
      }),
    look: (yaw, pitch) => {
      camera.rotation.y = MathUtils.degToRad(yaw);
      camera.rotation.x = MathUtils.degToRad(pitch);
    },
    move: (x, z) => camera.position.set(x, SIM.eyeHeight, z),
    walkTo: (x, z, speed) =>
      new Promise((resolve) => {
        walkDone?.();
        walkTarget.set(x, SIM.eyeHeight, z);
        walkSpeed = speed;
        walkDone = resolve;
      }),
    tap: (x, y, z) => {
      const ray = new Ray(camera.getWorldPosition(new Vector3()));
      ray.direction.set(x, y, z).sub(ray.origin).normalize();
      for (const callback of tapCallbacks) callback(ray.clone());
    },
    tapScreen: (x, y) => {
      const rect = canvas.getBoundingClientRect();
      tapAt(rect.left + x, rect.top + y);
    },
    object: (name) => {
      const object = scene.getObjectByName(name);
      if (!object) return null;
      const p = object.getWorldPosition(new Vector3());
      return { x: p.x, y: p.y, z: p.z, visible: object.visible };
    },
    pose: () => ({
      x: camera.position.x,
      z: camera.position.z,
      yaw: MathUtils.radToDeg(camera.rotation.y),
      pitch: MathUtils.radToDeg(camera.rotation.x),
    }),
  };
  (window as unknown as { __sim: SimHook }).__sim = hook;

  const callbacks: FrameCallback[] = [];
  let last = -1;
  renderer.setAnimationLoop((time) => {
    const dt = last < 0 ? 0 : Math.min(0.1, (time - last) / 1000);
    last = time;
    moveCamera(dt);
    if (turnDone) {
      const step = Math.min(Math.abs(turnLeft), turnRate * dt);
      camera.rotation.y += Math.sign(turnLeft) * step;
      turnLeft -= Math.sign(turnLeft) * step;
      if (Math.abs(turnLeft) < 1e-9) {
        turnDone();
        turnDone = null;
      }
    }
    if (walkDone) {
      const left = camera.position.distanceTo(walkTarget);
      const step = walkSpeed * dt;
      if (left <= step) {
        camera.position.copy(walkTarget);
        walkDone();
        walkDone = null;
      } else {
        camera.position.lerp(walkTarget, step / left);
      }
    }
    sensor.update(camera);
    for (const callback of callbacks) callback(dt * speed);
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
    depthMap,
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
