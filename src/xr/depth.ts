import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, Matrix4, RedFormat } from 'three';
import { DEPTH } from '../tuning.ts';
import type { DepthOcclusion, DepthSnapshot, DepthStatus } from '../world/world.ts';
import type { XrFrameHook } from './floor.ts';

/** Raw depth samples as the session delivers them: 16-bit for 'luminance-alpha' and 'unsigned-short', 32-bit for 'float32'. */
export type RawDepth = Uint16Array | Float32Array;

/** Writes metres into `out`; raw 0 (no data) and readings beyond DEPTH.maxMeters become DEPTH.farMeters. */
export function metresFromRaw(raw: RawDepth, rawValueToMeters: number, out: Float32Array): Float32Array {
  for (let i = 0; i < out.length; i++) {
    const m = raw[i]! * rawValueToMeters;
    out[i] = m > 0 && m <= DEPTH.maxMeters ? m : DEPTH.farMeters;
  }
  return out;
}

/** Compare-exchange pairs of a 9-input median network; after them, element 4 holds the median. */
const MEDIAN9 = [1, 2, 4, 5, 7, 8, 0, 1, 3, 4, 6, 7, 1, 2, 4, 5, 7, 8, 0, 3, 5, 8, 4, 7, 3, 6, 1, 4, 2, 5, 4, 7, 4, 2, 6, 4, 4, 2];
const _window = new Float32Array(9);

/** 3×3 median of a row-major `width`×`height` image into `out`; the border repeats the edge pixels. */
export function median3x3(src: Float32Array, width: number, height: number, out: Float32Array): Float32Array {
  const w = _window;
  for (let y = 0; y < height; y++) {
    const up = (y > 0 ? y - 1 : 0) * width;
    const mid = y * width;
    const down = (y < height - 1 ? y + 1 : y) * width;
    for (let x = 0; x < width; x++) {
      const l = x > 0 ? x - 1 : 0;
      const r = x < width - 1 ? x + 1 : x;
      w[0] = src[up + l]!; w[1] = src[up + x]!; w[2] = src[up + r]!;
      w[3] = src[mid + l]!; w[4] = src[mid + x]!; w[5] = src[mid + r]!;
      w[6] = src[down + l]!; w[7] = src[down + x]!; w[8] = src[down + r]!;
      for (let k = 0; k < MEDIAN9.length; k += 2) {
        const a = MEDIAN9[k]!;
        const b = MEDIAN9[k + 1]!;
        if (w[a]! > w[b]!) {
          const t = w[a]!;
          w[a] = w[b]!;
          w[b] = t;
        }
      }
      out[mid + x] = w[4]!;
    }
  }
  return out;
}

function createTexture(width: number, height: number): DataTexture {
  const texture = new DataTexture(new Uint16Array(width * height).fill(DataUtils.toHalfFloat(DEPTH.farMeters)), width, height, RedFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** Raw samples compared to tell a new depth map from the same one handed out again. */
const DEPTH_FINGERPRINT_SAMPLES = 16;

/**
 * The depth map behind DepthOcclusion and DepthSnapshot: converts raw depth to metres, smooths it with a 3×3 median on the CPU
 * and uploads it as a half-float single-channel texture. Row 0 of the raw data is texture coordinate v = 0.
 */
export class DepthMap implements DepthSnapshot {
  readonly occlusion: DepthOcclusion = { map: { value: createTexture(1, 1) }, uvFromView: { value: new Matrix4() }, valid: { value: false } };
  readonly projection = new Matrix4();
  readonly cameraWorld = new Matrix4();
  width = 0;
  height = 0;
  version = 0;
  /** Smoothed metres. */
  metres = new Float32Array(0);
  private unsmoothed = new Float32Array(0);
  private readonly fingerprint = new Float64Array(DEPTH_FINGERPRINT_SAMPLES);

  get valid(): boolean {
    return this.occlusion.valid.value;
  }

  get uvFromView(): Matrix4 {
    return this.occlusion.uvFromView.value;
  }

  /**
   * Takes one depth map with the view it was captured from. Matrices are column-major 4×4: `normDepthBufferFromNormView`,
   * the view's `projection` and its camera's world matrix `cameraWorld`. Data identical to the current map at
   * DEPTH_FINGERPRINT_SAMPLES spread samples counts as the same map and changes nothing, matrices included.
   */
  update(
    raw: RawDepth,
    rawValueToMeters: number,
    width: number,
    height: number,
    normDepthBufferFromNormView: ArrayLike<number>,
    projection: ArrayLike<number>,
    cameraWorld: ArrayLike<number>,
  ): void {
    let texture = this.occlusion.map.value as DataTexture;
    const sameSize = width === this.width && height === this.height;
    let same = sameSize && this.occlusion.valid.value;
    for (let k = 0; k < DEPTH_FINGERPRINT_SAMPLES; k++) {
      const v = raw[Math.floor(((k + 0.5) * raw.length) / DEPTH_FINGERPRINT_SAMPLES)]!;
      if (this.fingerprint[k] !== v) same = false;
      this.fingerprint[k] = v;
    }
    if (same) return;
    if (!sameSize) {
      texture.dispose();
      texture = createTexture(width, height);
      this.occlusion.map.value = texture;
      this.width = width;
      this.height = height;
      this.unsmoothed = new Float32Array(width * height);
      this.metres = new Float32Array(width * height);
    }
    metresFromRaw(raw, rawValueToMeters, this.unsmoothed);
    median3x3(this.unsmoothed, width, height, this.metres);
    const half = texture.image.data as Uint16Array;
    for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat(this.metres[i]!);
    texture.needsUpdate = true;
    this.occlusion.uvFromView.value.fromArray(normDepthBufferFromNormView);
    this.projection.fromArray(projection);
    this.cameraWorld.fromArray(cameraWorld);
    this.version++;
    this.occlusion.valid.value = true;
  }

  /** Turns occlusion off until the next update. */
  invalidate(): void {
    this.occlusion.valid.value = false;
  }

  dispose(): void {
    this.occlusion.map.value.dispose();
  }
}

/**
 * Feeds `map` from the session's CPU depth for the first view every XR frame and keeps `status` current.
 * three's WebXRManager reads depth only for gpu-optimized sessions, so cpu-optimized depth is read from the XRFrame here.
 */
export function trackXrDepth(space: XRReferenceSpace, onXrFrame: XrFrameHook, map: DepthMap, status: Extract<DepthStatus, { granted: true }>): void {
  const float = status.format === 'float32';
  let lastUpdate = -Infinity;
  onXrFrame((frame) => {
    const view = frame.getViewerPose(space)?.views[0];
    const info = view ? frame.getDepthInformation?.(view) : null;
    const now = performance.now();
    if (!view || !info) {
      if (now - lastUpdate > DEPTH.maxAgeSeconds * 1000) map.invalidate();
      return;
    }
    lastUpdate = now;
    const raw = float ? new Float32Array(info.data) : new Uint16Array(info.data);
    map.update(raw, info.rawValueToMeters, info.width, info.height, info.normDepthBufferFromNormView.matrix, view.projectionMatrix, view.transform.matrix);
    status.width = info.width;
    status.height = info.height;
  });
}
