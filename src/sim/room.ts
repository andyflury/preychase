import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';

/** Size and position of a box in metres: [width, height, depth], [x, y of its base, z]. */
type Box = readonly [size: readonly [number, number, number], at: readonly [number, number, number], color: number];

const WALL = 2.5;
const T = 0.1;
const WALL_COLOR = 0xefe8dc;
const SIDE_COLOR = 0xe9e1d3;
const SOFA = 0x5d6f8a;
const SOFA_DARK = 0x566883;
const WOOD = 0x8b5e3c;
const WOOD_DARK = 0x6e4a2f;

/** Floor area: x from -2.5 to 4.6, z from -4 to 1.6. */
const FLOOR = { x0: -2.5, x1: 4.6, z0: -4, z1: 1.6 } as const;

/**
 * A living room (x -2.5…2.5) and a side room (x 2.5…4.6) joined by a doorway at z -1.2…-0.3 in the wall between them.
 * Living room: a sofa with free floor behind it, a table, a tall shelf against the left wall, a sideboard and an armchair.
 * Side room: a wardrobe and a chest.
 */
const BOXES: readonly Box[] = [
  // Outer walls.
  [[FLOOR.x1 - FLOOR.x0 + 2 * T, WALL, T], [(FLOOR.x0 + FLOOR.x1) / 2, 0, FLOOR.z0 - T / 2], WALL_COLOR],
  [[FLOOR.x1 - FLOOR.x0 + 2 * T, WALL, T], [(FLOOR.x0 + FLOOR.x1) / 2, 0, FLOOR.z1 + T / 2], WALL_COLOR],
  [[T, WALL, FLOOR.z1 - FLOOR.z0], [FLOOR.x0 - T / 2, 0, (FLOOR.z0 + FLOOR.z1) / 2], SIDE_COLOR],
  [[T, WALL, FLOOR.z1 - FLOOR.z0], [FLOOR.x1 + T / 2, 0, (FLOOR.z0 + FLOOR.z1) / 2], SIDE_COLOR],
  // Wall between the rooms with the doorway and its lintel.
  [[T, WALL, 2.8], [2.55, 0, -2.6], SIDE_COLOR],
  [[T, WALL, 1.9], [2.55, 0, 0.65], SIDE_COLOR],
  [[T, 0.5, 0.9], [2.55, 2.0, -0.75], SIDE_COLOR],
  // Sofa: seat, back, arms.
  [[2.0, 0.45, 0.9], [-1.0, 0, -2.6], SOFA],
  [[2.0, 0.45, 0.2], [-1.0, 0.45, -2.95], SOFA_DARK],
  [[0.2, 0.25, 0.9], [-1.9, 0.45, -2.6], SOFA_DARK],
  [[0.2, 0.25, 0.9], [-0.1, 0.45, -2.6], SOFA_DARK],
  // Table: top and legs.
  [[1.2, 0.04, 0.8], [1.3, 0.71, -2.4], WOOD],
  [[0.05, 0.71, 0.05], [0.75, 0, -2.05], WOOD_DARK],
  [[0.05, 0.71, 0.05], [1.85, 0, -2.05], WOOD_DARK],
  [[0.05, 0.71, 0.05], [0.75, 0, -2.75], WOOD_DARK],
  [[0.05, 0.71, 0.05], [1.85, 0, -2.75], WOOD_DARK],
  // Tall shelf against the left wall.
  [[0.4, 1.8, 1.2], [-2.3, 0, -0.6], WOOD],
  // Sideboard standing free with floor behind it.
  [[1.4, 0.8, 0.45], [-1.3, 0, 0.6], WOOD_DARK],
  // Armchair: seat and back.
  [[0.8, 0.45, 0.8], [1.5, 0, 0.5], SOFA],
  [[0.8, 0.4, 0.15], [1.5, 0.45, 0.85], SOFA_DARK],
  // Side room: wardrobe and chest.
  [[0.6, 2.0, 1.2], [4.25, 0, -3.3], WOOD],
  [[0.6, 0.5, 0.4], [3.4, 0, 1.3], WOOD_DARK],
];

/** The virtual flat of the desktop simulation; the floor is y = 0. */
export function createRoom(): Group {
  const room = new Group();
  room.name = 'sim-room';
  const floor = new Mesh(new PlaneGeometry(FLOOR.x1 - FLOOR.x0, FLOOR.z1 - FLOOR.z0).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0xc8a57c, roughness: 0.8 }));
  floor.position.set((FLOOR.x0 + FLOOR.x1) / 2, 0, (FLOOR.z0 + FLOOR.z1) / 2);
  room.add(floor);
  for (const [[w, h, d], [x, y, z], color] of BOXES) {
    const box = new Mesh(new BoxGeometry(w, h, d), new MeshStandardMaterial({ color, roughness: 0.85 }));
    box.position.set(x, y + h / 2, z);
    room.add(box);
  }
  return room;
}
