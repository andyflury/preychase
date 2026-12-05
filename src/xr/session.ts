import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { RENDER } from '../tuning.ts';
import type { DepthStatus, FrameCallback, World } from '../world/world.ts';
import { calibrateFloor, type XrFrameHook } from './floor.ts';
import { setupArLight } from './light.ts';
import { PERF_FLAGS } from './perfFlags.ts';

function sessionInit(overlay: HTMLElement): XRSessionInit {
  return {
    requiredFeatures: ['local', 'hit-test'],
    optionalFeatures: [
      ...(PERF_FLAGS.depth ? ['depth-sensing'] : []),
      'dom-overlay',
      ...(PERF_FLAGS.light ? ['light-estimation'] : []),
      'anchors',
    ],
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

  const renderer = new WebGLRenderer({ antialias: PERF_FLAGS.antialias, alpha: true });
  document.body.append(renderer.domElement);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.xr.setFramebufferScaleFactor(RENDER.xrFramebufferScale);
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, 1, RENDER.near, RENDER.far);
  const light = setupArLight(renderer, scene, features.includes('light-estimation'));

  // three's WebXRManager reads depth only for gpu-optimized sessions; cpu-optimized depth is read from the XRFrame here.
  const depth: DepthStatus = features.includes('depth-sensing')
    ? { granted: true, usage: session.depthUsage ?? 'unknown', format: session.depthDataFormat ?? 'unknown', width: 0, height: 0 }
    : { granted: false };
  if (depth.granted) console.info('[xr] depth:', depth.usage, depth.format);

  await renderer.xr.setSession(session);
  const space = renderer.xr.getReferenceSpace();
  if (!space) throw new Error('no reference space');

  const callbacks: FrameCallback[] = [];
  const xrCallbacks = new Set<(frame: XRFrame, time: number) => void>();
  const onXrFrame: XrFrameHook = (callback) => {
    xrCallbacks.add(callback);
    return () => xrCallbacks.delete(callback);
  };

  if (depth.granted && depth.usage === 'cpu-optimized') {
    const stop = onXrFrame((frame) => {
      const view = frame.getViewerPose(space)?.views[0];
      const info = view ? frame.getDepthInformation?.(view) : null;
      if (!info) return;
      depth.width = info.width;
      depth.height = info.height;
      console.info(`[xr] depth map ${info.width}×${info.height}, rawValueToMeters ${info.rawValueToMeters}`);
      stop();
    });
  }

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
    light,
    ended,
    onFrame: (callback) => void callbacks.push(callback),
    calibrateFloor: () => calibrateFloor(session, space, scene, camera, onXrFrame),
    end: () => void session.end().catch(() => {}),
  };
}
