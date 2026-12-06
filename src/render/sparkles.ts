import { BufferAttribute, BufferGeometry, CanvasTexture, Points, PointsMaterial, type Vector3 } from 'three';
import { CATCH_FX } from '../tuning.ts';

/** Gold, white and pale pink. */
const COLOURS = [
  [1, 0.82, 0.2],
  [1, 1, 1],
  [1, 0.72, 0.85],
] as const;

/** A five-pointed white star on a transparent 64 × 64 canvas. */
function starTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(32, 32);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 30 : 12;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.fill();
  return new CanvasTexture(canvas);
}

/**
 * A burst of CATCH_FX.sparkles star sprites in one Points object: they fly out from a point, slow down, drift upward and fade
 * over CATCH_FX.sparkleSeconds. update() costs nothing while no burst runs.
 */
export class Sparkles {
  readonly object: Points;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly material: PointsMaterial;
  private left = 0;

  constructor() {
    const n = CATCH_FX.sparkles;
    this.positions = new Float32Array(3 * n);
    this.velocities = new Float32Array(3 * n);
    const colours = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) colours.set(COLOURS[i % COLOURS.length]!, 3 * i);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    this.material = new PointsMaterial({ size: CATCH_FX.sparkleSize, map: starTexture(), vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.05 });
    this.object = new Points(geometry, this.material);
    this.object.name = 'sparkles';
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
    this.object.visible = false;
  }

  /** Starts a burst at `at`. */
  burst(at: Vector3, random: () => number = Math.random): void {
    const [vMin, vMax] = CATCH_FX.sparkleSpeed;
    for (let i = 0; i < CATCH_FX.sparkles; i++) {
      const a = random() * 2 * Math.PI;
      const up = 0.2 + random() * 0.8;
      const across = Math.sqrt(1 - up * up);
      const v = vMin + random() * (vMax - vMin);
      this.positions.set([at.x, at.y, at.z], 3 * i);
      this.velocities.set([Math.cos(a) * across * v, up * v, Math.sin(a) * across * v], 3 * i);
    }
    this.left = CATCH_FX.sparkleSeconds;
    this.material.opacity = 1;
    this.object.visible = true;
    this.object.geometry.attributes.position!.needsUpdate = true;
  }

  update(dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    if (this.left <= 0) {
      this.object.visible = false;
      return;
    }
    const drag = Math.exp(-3 * dt);
    const p = this.positions;
    const v = this.velocities;
    for (let i = 0; i < p.length; i += 3) {
      v[i] = v[i]! * drag;
      v[i + 1] = v[i + 1]! * drag + CATCH_FX.sparkleRise * 3 * dt;
      v[i + 2] = v[i + 2]! * drag;
      p[i] = p[i]! + v[i]! * dt;
      p[i + 1] = p[i + 1]! + v[i + 1]! * dt;
      p[i + 2] = p[i + 2]! + v[i + 2]! * dt;
    }
    this.material.opacity = Math.min(1, this.left / (0.4 * CATCH_FX.sparkleSeconds));
    this.object.geometry.attributes.position!.needsUpdate = true;
  }
}
