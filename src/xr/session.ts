import { PerspectiveCamera, Quaternion, Ray, Scene, WebGLRenderer } from 'three';
import { RENDER } from '../tuning.ts';
import type { DepthStatus, FrameCallback, TapCallback, World } from '../world/world.ts';
import { DepthMap, trackXrDepth } from './depth.ts';
import { calibrateFloor, type XrFrameHook } from './floor.ts';
import { setupArLight } from './light.ts';

function sessionInit(overlay: HTMLElement): XRSessionInit {
  return {
    requiredFeatures: ['local', 'hit-test'],
    optionalFeatures: ['depth-sensing', 'dom-overlay', 'light-estimation', 'anchors'],
    depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
    domOverlay: { root: overlay },
  };
}

/** Whether this browser can run an immersive-ar session. */
export async function isArSupported(): Promise<boolean> {
  if (!navigator.xr) return false;
  return navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
}

/**
 * Starts the WebXR AR session with `overlay` as its DOM overlay and returns it as the game's World.
 * Must be called from a user gesture: the session is requested before the first await.
 */
export async function startArWorld(overlay: HTMLElement): Promise<World> {
  if (!navigator.xr) throw new Error('WebXR unavailable');
  const session = await navigator.xr.requestSession('immersive-ar', sessionInit(overlay));
  try {
    return await createArWorld(session);
  } catch (error) {
    await session.end().catch(() => {});
    throw error;
  }
}

async function createArWorld(session: XRSession): Promise<World> {
  const features = session.enabledFeatures ?? [];
  console.info('[xr] enabled features:', features.join(', '));

  // No MSAA: it does not fit the S10's frame budget in AR.
  const renderer = new WebGLRenderer({ antialias: false, alpha: true });
  document.body.append(renderer.domElement);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.xr.setFramebufferScaleFactor(RENDER.xrFramebufferScale);
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, 1, RENDER.near, RENDER.far);
  const light = setupArLight(renderer, scene, features.includes('light-estimation'));

  const depth: DepthStatus = features.includes('depth-sensing')
    ? { granted: true, usage: session.depthUsage ?? 'unknown', format: session.depthDataFormat ?? 'unknown', width: 0, height: 0 }
    : { granted: false };
  if (depth.granted) console.info('[xr] depth:', depth.usage, depth.format);
  const depthMap = new DepthMap();

  await renderer.xr.setSession(session);
  const space = renderer.xr.getReferenceSpace();
  if (!space) throw new Error('no reference space');

  const callbacks: FrameCallback[] = [];
  const xrCallbacks = new Set<(frame: XRFrame, time: number) => void>();
  const onXrFrame: XrFrameHook = (callback) => {
    xrCallbacks.add(callback);
    return () => xrCallbacks.delete(callback);
  };
  if (depth.granted && depth.usage === 'cpu-optimized') trackXrDepth(space, onXrFrame, depthMap, depth);

  const tapCallbacks: TapCallback[] = [];
  const _orientation = new Quaternion();
  session.addEventListener('select', (event) => {
    const pose = event.frame.getPose(event.inputSource.targetRaySpace, space);
    if (!pose) return;
    const { position: p, orientation: q } = pose.transform;
    const ray = new Ray();
    ray.origin.set(p.x, p.y, p.z);
    ray.direction.set(0, 0, -1).applyQuaternion(_orientation.set(q.x, q.y, q.z, q.w));
    for (const callback of tapCallbacks) callback(ray);
  });

  let last = -1;
  renderer.setAnimationLoop((time, frame) => {
    const dt = last < 0 ? 0 : Math.min(0.1, (time - last) / 1000);
    last = time;
    renderer.xr.updateCamera(camera);
    if (frame) for (const callback of xrCallbacks) callback(frame, time);
    for (const callback of callbacks) callback(dt);
    renderer.render(scene, camera);
  });

  const ended = new Promise<void>((resolve) => {
    session.addEventListener('end', () => {
      renderer.setAnimationLoop(null);
      depthMap.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      resolve();
    });
  });

  return {
    scene,
    camera,
    renderer,
    depth,
    occlusion: depthMap.occlusion,
    depthMap,
    light,
    ended,
    onFrame: (callback) => void callbacks.push(callback),
    onTap: (callback) => void tapCallbacks.push(callback),
    calibrateFloor: () => calibrateFloor(session, space, scene, camera, onXrFrame),
    end: () => void session.end().catch(() => {}),
  };
}
