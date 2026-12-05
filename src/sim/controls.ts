import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { SIM } from '../tuning.ts';
import { horizontalForward } from '../world/placement.ts';

const _forward = new Vector3();
const _right = new Vector3();

/** Free camera at fixed eye height: drag to look, WASD or arrow keys to walk. Returns the per-frame update. */
export function attachFreeCamera(camera: PerspectiveCamera, element: HTMLElement): (dt: number) => void {
  camera.rotation.order = 'YXZ';
  camera.rotation.x = MathUtils.degToRad(SIM.startPitch);
  const keys = new Set<string>();
  const maxPitch = MathUtils.degToRad(SIM.maxPitch);
  let dragging = false;

  element.addEventListener('pointerdown', (e) => {
    dragging = true;
    element.setPointerCapture(e.pointerId);
  });
  element.addEventListener('pointerup', () => (dragging = false));
  element.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    camera.rotation.y -= e.movementX * SIM.lookPerPixel;
    camera.rotation.x = MathUtils.clamp(camera.rotation.x - e.movementY * SIM.lookPerPixel, -maxPitch, maxPitch);
  });
  window.addEventListener('keydown', (e) => keys.add(e.code));
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  return (dt) => {
    const ahead = +(keys.has('KeyW') || keys.has('ArrowUp')) - +(keys.has('KeyS') || keys.has('ArrowDown'));
    const side = +(keys.has('KeyD') || keys.has('ArrowRight')) - +(keys.has('KeyA') || keys.has('ArrowLeft'));
    if (!ahead && !side) return;
    horizontalForward(camera, _forward);
    _right.set(-_forward.z, 0, _forward.x);
    camera.position.addScaledVector(_forward, ahead * SIM.moveSpeed * dt).addScaledVector(_right, side * SIM.moveSpeed * dt);
  };
}
