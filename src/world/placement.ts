import { Quaternion, Vector3, type Camera } from 'three';

const _rotation = new Quaternion();
const _eye = new Vector3();

/** The camera's view direction flattened onto the floor plane, unit length. Looking straight down uses the camera's up instead. */
export function horizontalForward(camera: Camera, target = new Vector3()): Vector3 {
  camera.getWorldQuaternion(_rotation);
  target.set(0, 0, -1).applyQuaternion(_rotation).setY(0);
  if (target.lengthSq() < 0.01) target.set(0, 1, 0).applyQuaternion(_rotation).setY(0);
  if (target.lengthSq() === 0) target.set(0, 0, -1);
  return target.normalize();
}

/** The floor point `distance` metres in front of the camera along its horizontal forward. */
export function pointInFront(camera: Camera, floorY: number, distance: number, target = new Vector3()): Vector3 {
  camera.getWorldPosition(_eye);
  horizontalForward(camera, target).multiplyScalar(distance).add(_eye);
  target.y = floorY;
  return target;
}
