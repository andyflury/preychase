import {
  Color,
  FloatType,
  Matrix4,
  NearestFilter,
  PerspectiveCamera,
  Quaternion,
  RGBAFormat,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { DepthMap } from '../xr/depth.ts';

/** How the simulated depth sensor sits relative to the view. */
export interface SimDepthLayout {
  /** Rotation of the depth camera about the view axis, radians: 0 for a landscape view, π/2 for a portrait one. */
  roll: number;
  /** Tangents of the depth camera's half field of view, horizontal and vertical. */
  tanX: number;
  tanY: number;
  /** Normalized view coordinates to normalized depth buffer coordinates, with depth buffer row 0 at the bottom of the depth image. */
  uvFromView: Matrix4;
}

/**
 * The depth camera of a view with aspect `viewAspect` and vertical half-angle tangent `viewTanY`: a landscape `depthAspect` image
 * covering the whole view, turned a quarter about the view axis when the view is portrait.
 */
export function simDepthLayout(viewAspect: number, viewTanY: number, depthAspect: number): SimDepthLayout {
  const tx = viewTanY * viewAspect;
  const ty = viewTanY;
  const portrait = viewAspect < 1;
  const roll = portrait ? Math.PI / 2 : 0;
  // Extents of the view along the depth camera's x and y axes.
  const [spanX, spanY] = portrait ? [ty, tx] : [tx, ty];
  const tanY = Math.max(spanY, spanX / depthAspect);
  const tanX = tanY * depthAspect;
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  // View plane point (X, Y) = ((2u - 1) tx, (1 - 2v) ty); depth camera coordinates (cX + sY, -sX + cY); depth uv = 0.5 + coords / (2 tan).
  const uvFromView = new Matrix4().set(
    (c * tx) / tanX, (-s * ty) / tanX, 0, 0.5 + (-c * tx + s * ty) / (2 * tanX),
    (-s * tx) / tanY, (-c * ty) / tanY, 0, 0.5 + (s * tx + c * ty) / (2 * tanY),
    0, 0, 1, 0,
    0, 0, 0, 1,
  );
  return { roll, tanX, tanY, uvFromView };
}

/** Writes each fragment's planar view depth in metres to red; 0 where nothing is drawn. */
const depthMaterial = new ShaderMaterial({
  vertexShader: /* glsl */ `
    varying float vDepth;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    varying float vDepth;
    void main() {
      gl_FragColor = vec4(vDepth, 0.0, 0.0, 1.0);
    }`,
});

const _roll = new Quaternion();
const _clearColor = new Color();
const _z = new Vector3(0, 0, 1);

/**
 * The simulation's depth sensor: renders the planar depth of `room` as seen from the view camera into a small float target,
 * reads it back asynchronously and feeds it to `map` as 'float32' raw depth with the view camera's matrices at render time,
 * the same path as device depth. `faults` can add a pose lag, noise and a bias like a phone's depth.
 * Renders again only when the view has moved and no readback is pending.
 */
/** Depth faults the simulation can add to study device behaviour: a pose lag in frames, blockwise noise and a bias, both as shares of the depth. */
export interface SimDepthFaults {
  lagFrames: number;
  noise: number;
  bias: number;
}

/** Edge of the square pixel blocks that share one noise value. */
const NOISE_BLOCK = 4;

export class SimDepthSensor {
  private readonly target: WebGLRenderTarget;
  /** Camera world matrices of the last lagFrames + 1 frames, newest last. */
  private readonly history: Matrix4[] = [];
  private readonly currentView = new Matrix4();
  private readonly pixels: Float32Array;
  private readonly raw: Float32Array;
  private readonly depthCamera = new PerspectiveCamera();
  private readonly lastView = new Matrix4();
  private readonly lastProjection = new Matrix4();
  private pending = false;
  private disposed = false;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly room: Scene,
    private readonly map: DepthMap,
    readonly width: number,
    readonly height: number,
    private readonly faults: SimDepthFaults = { lagFrames: 0, noise: 0, bias: 0 },
  ) {
    this.target = new WebGLRenderTarget(width, height, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
    this.pixels = new Float32Array(width * height * 4);
    this.raw = new Float32Array(width * height);
    this.lastView.elements.fill(Number.NaN);
  }

  /** Call every frame. With a lag fault, renders from the pose lagFrames frames ago and reports the pose current when the map arrives. */
  update(camera: PerspectiveCamera): void {
    camera.updateMatrixWorld();
    this.currentView.copy(camera.matrixWorld);
    const oldest = this.history.length > this.faults.lagFrames ? this.history.shift()! : new Matrix4();
    this.history.push(oldest.copy(camera.matrixWorld));
    if (this.pending) return;
    const renderView = this.history[0]!;
    if (renderView.equals(this.lastView) && camera.projectionMatrix.equals(this.lastProjection)) return;
    this.lastView.copy(renderView);
    this.lastProjection.copy(camera.projectionMatrix);

    const layout = simDepthLayout(camera.aspect, Math.tan((camera.fov * Math.PI) / 360), this.width / this.height);
    const depthCamera = this.depthCamera;
    depthCamera.fov = (Math.atan(layout.tanY) * 360) / Math.PI;
    depthCamera.aspect = layout.tanX / layout.tanY;
    depthCamera.near = camera.near;
    depthCamera.far = camera.far;
    depthCamera.updateProjectionMatrix();
    renderView.decompose(depthCamera.position, depthCamera.quaternion, depthCamera.scale);
    depthCamera.quaternion.multiply(_roll.setFromAxisAngle(_z, layout.roll));
    depthCamera.updateMatrixWorld();

    const renderer = this.renderer;
    const previousTarget = renderer.getRenderTarget();
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(_clearColor);
    this.room.overrideMaterial = depthMaterial;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.room, depthCamera);
    const readback = renderer.readRenderTargetPixelsAsync(this.target, 0, 0, this.width, this.height, this.pixels);
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(_clearColor, clearAlpha);
    this.room.overrideMaterial = null;

    this.pending = true;
    void readback
      .then(() => {
        if (this.disposed) return;
        for (let i = 0; i < this.raw.length; i++) this.raw[i] = this.pixels[i * 4]!;
        this.addNoise();
        const reported = this.faults.lagFrames > 0 ? this.currentView : this.lastView;
        this.map.update(this.raw, 1, this.width, this.height, layout.uvFromView.elements, this.lastProjection.elements, reported.elements);
      })
      .finally(() => (this.pending = false));
  }

  private addNoise(): void {
    const { noise, bias } = this.faults;
    if (noise === 0 && bias === 0) return;
    for (let by = 0; by < this.height; by += NOISE_BLOCK) {
      for (let bx = 0; bx < this.width; bx += NOISE_BLOCK) {
        const scale = 1 + bias + noise * (2 * Math.random() - 1);
        for (let y = by; y < Math.min(by + NOISE_BLOCK, this.height); y++) {
          for (let x = bx; x < Math.min(bx + NOISE_BLOCK, this.width); x++) this.raw[y * this.width + x]! *= scale;
        }
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.target.dispose();
  }
}
