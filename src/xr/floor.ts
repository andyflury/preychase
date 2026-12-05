import { Mesh, PlaneGeometry, Quaternion, ShaderMaterial, Vector3, type Camera, type Scene } from 'three';
import { FLOOR, RETICLE } from '../tuning.ts';
import type { FloorCalibration } from '../world/world.ts';
import { StabilityDetector, type Point3 } from './stability.ts';

/** Registers a callback for every XR frame; returns its removal. */
export type XrFrameHook = (callback: (frame: XRFrame, time: number) => void) => () => void;

function createReticle(): Mesh<PlaneGeometry, ShaderMaterial> {
  const size = RETICLE.radius * 2;
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { progress: { value: 0 }, opacity: { value: RETICLE.opacity }, ringWidth: { value: RETICLE.ringWidth } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float progress;
      uniform float opacity;
      uniform float ringWidth;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float edge = fwidth(d) * 1.5;
        float ring = smoothstep(1.0 - ringWidth - edge, 1.0 - ringWidth, d) * (1.0 - smoothstep(1.0 - edge, 1.0, d));
        float fill = (1.0 - smoothstep(progress * (1.0 - ringWidth) - edge, progress * (1.0 - ringWidth), d)) * 0.55;
        gl_FragColor = vec4(1.0, 1.0, 1.0, opacity * max(ring, fill));
      }`,
  });
  const reticle = new Mesh(new PlaneGeometry(size, size).rotateX(-Math.PI / 2), material);
  reticle.name = 'floor-reticle';
  reticle.visible = false;
  return reticle;
}

const _up = new Vector3();
const _rotation = new Quaternion();

/** The first hit on a level surface far enough below the camera to be floor, in `space`. */
function floorHit(results: readonly XRHitTestResult[], space: XRReferenceSpace, cameraY: number): Point3 | null {
  const minUp = Math.cos((FLOOR.maxTilt * Math.PI) / 180);
  for (const result of results) {
    const pose = result.getPose(space);
    if (!pose) continue;
    const { position: p, orientation: q } = pose.transform;
    _up.set(0, 1, 0).applyQuaternion(_rotation.set(q.x, q.y, q.z, q.w));
    if (_up.y < minUp || cameraY - p.y < FLOOR.minDropBelowCamera) continue;
    return { x: p.x, y: p.y, z: p.z };
  }
  return null;
}

/**
 * Finds the floor by viewer hit-test: shows a ring reticle on the floor hit and resolves once the hit has held still
 * within FLOOR.jitter for FLOOR.stableSeconds. The reticle fills as the hold progresses.
 */
export async function calibrateFloor(
  session: XRSession,
  space: XRReferenceSpace,
  scene: Scene,
  camera: Camera,
  onXrFrame: XrFrameHook,
): Promise<FloorCalibration> {
  const viewer = await session.requestReferenceSpace('viewer');
  const source = await session.requestHitTestSource?.({ space: viewer });
  if (!source) throw new Error('hit-test unavailable');

  const reticle = createReticle();
  scene.add(reticle);
  const detector = new StabilityDetector(FLOOR.jitter, FLOOR.stableSeconds);

  return new Promise((resolve) => {
    const stop = onXrFrame((frame, time) => {
      const hit = floorHit(frame.getHitTestResults(source), space, camera.position.y);
      if (!hit) {
        detector.reset();
        reticle.visible = false;
        return;
      }
      reticle.visible = true;
      reticle.position.set(hit.x, hit.y, hit.z);
      const { progress, stable } = detector.push(time / 1000, hit);
      reticle.material.uniforms.progress!.value = progress;
      if (!stable) return;

      stop();
      source.cancel();
      scene.remove(reticle);
      reticle.geometry.dispose();
      reticle.material.dispose();
      const m = detector.mean();
      resolve({ floorY: m.y, point: new Vector3(m.x, m.y, m.z) });
    });
  });
}
