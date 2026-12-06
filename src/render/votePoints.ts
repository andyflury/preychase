import { BufferAttribute, BufferGeometry, Points, PointsMaterial } from 'three';
import { DEBUG } from '../tuning.ts';

/** Colours by vote class: ignored grey, floor green, obstacle red. */
const CLASS_COLOURS = [
  [0.6, 0.6, 0.6],
  [0.1, 0.9, 0.2],
  [1.0, 0.15, 0.1],
] as const;

/** Debug dots for the points of a floor-map vote pass, coloured by class; drawn over everything. */
export class VotePoints {
  readonly object: Points<BufferGeometry, PointsMaterial>;

  constructor() {
    const material = new PointsMaterial({ size: DEBUG.votePointSize, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true });
    this.object = new Points(new BufferGeometry(), material);
    this.object.name = 'vote-points';
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
  }

  /** Shows `count` points (x, y, z triples) with their classes (0 ignored, 1 floor, 2 obstacle). */
  update(points: Float32Array, classes: Uint8Array, count: number): void {
    let geometry = this.object.geometry;
    const position = geometry.getAttribute('position') as BufferAttribute | undefined;
    if (!position || position.count < count) {
      geometry.dispose();
      geometry = new BufferGeometry();
      const capacity = Math.max(count, classes.length);
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(capacity * 3), 3));
      geometry.setAttribute('color', new BufferAttribute(new Float32Array(capacity * 3), 3));
      this.object.geometry = geometry;
    }
    const p = geometry.getAttribute('position') as BufferAttribute;
    const c = geometry.getAttribute('color') as BufferAttribute;
    (p.array as Float32Array).set(points.subarray(0, count * 3));
    const colours = c.array as Float32Array;
    for (let i = 0; i < count; i++) colours.set(CLASS_COLOURS[classes[i]!] ?? CLASS_COLOURS[0], 3 * i);
    p.needsUpdate = true;
    c.needsUpdate = true;
    geometry.setDrawRange(0, count);
  }
}
