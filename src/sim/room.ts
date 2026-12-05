import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';

/** Size and position of a box in metres: [width, height, depth], [x, y of its base, z]. */
type Box = readonly [size: readonly [number, number, number], at: readonly [number, number, number], color: number];

const FLOOR_SIZE = 7;
const WALL_HEIGHT = 2.5;

/** Floor centred on the origin, a back wall at z = -4, a left wall at x = -2.5, a sofa with free floor behind it and a table. */
const BOXES: readonly Box[] = [
  [[FLOOR_SIZE, WALL_HEIGHT, 0.1], [0, 0, -4.05], 0xefe8dc],
  [[0.1, WALL_HEIGHT, FLOOR_SIZE], [-2.55, 0, -0.5], 0xe9e1d3],
  [[2.0, 0.45, 0.9], [-1.0, 0, -2.6], 0x5d6f8a],
  [[2.0, 0.45, 0.2], [-1.0, 0.45, -2.95], 0x566883],
  [[0.2, 0.25, 0.9], [-1.9, 0.45, -2.6], 0x566883],
  [[0.2, 0.25, 0.9], [-0.1, 0.45, -2.6], 0x566883],
  [[1.2, 0.04, 0.8], [1.3, 0.71, -2.4], 0x8b5e3c],
  [[0.05, 0.71, 0.05], [0.75, 0, -2.05], 0x6e4a2f],
  [[0.05, 0.71, 0.05], [1.85, 0, -2.05], 0x6e4a2f],
  [[0.05, 0.71, 0.05], [0.75, 0, -2.75], 0x6e4a2f],
  [[0.05, 0.71, 0.05], [1.85, 0, -2.75], 0x6e4a2f],
];

/** The virtual room of the desktop simulation; the floor is y = 0. */
export function createRoom(): Group {
  const room = new Group();
  room.name = 'sim-room';
  const floor = new Mesh(new PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0xc8a57c, roughness: 0.8 }));
  floor.position.z = -0.5;
  room.add(floor);
  for (const [[w, h, d], [x, y, z], color] of BOXES) {
    const box = new Mesh(new BoxGeometry(w, h, d), new MeshStandardMaterial({ color, roughness: 0.85 }));
    box.position.set(x, y + h / 2, z);
    room.add(box);
  }
  return room;
}
