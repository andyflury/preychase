import type { IUniform, Matrix4, PerspectiveCamera, Ray, Scene, Texture, Vector3, WebGLRenderer } from 'three';

/** Result of floor calibration. */
export interface FloorCalibration {
  /** Height of the floor in world space, metres. */
  floorY: number;
  /** The floor point the calibration settled on, in world space. */
  point: Vector3;
}

/** What the session knows about real-world depth. */
export type DepthStatus =
  | { granted: false }
  | {
      granted: true;
      /** 'simulated' when the desktop simulation renders the depth of its virtual room. */
      usage: XRDepthUsage | 'simulated' | 'unknown';
      format: XRDepthDataFormat | 'unknown';
      /** Size of the latest depth map in pixels, 0 until one arrived. */
      width: number;
      height: number;
    };

/**
 * Real-world depth as occluded materials consume it; every material shares these uniform objects.
 * Follows the WebXR depth-sensing conventions: normalized view coordinates have their origin at the top left of the view
 * with y growing downward, and depth is the planar distance from the camera plane, not the distance along the ray.
 */
export interface DepthOcclusion {
  /** Planar depth in metres in the red channel, linearly filtered; DEPTH.farMeters where there is no data. */
  readonly map: IUniform<Texture>;
  /** Normalized view coordinates (x, y, 0, 1) to texture coordinates of `map`. */
  readonly uvFromView: IUniform<Matrix4>;
  /** False while no current depth map exists; occluded materials are then fully opaque. */
  readonly valid: IUniform<boolean>;
}

/**
 * CPU copy of the latest depth map with the view it was captured from, for game logic.
 * Same conventions as DepthOcclusion; the arrays and matrices change in place with every new map.
 */
export interface DepthSnapshot {
  /** False while no current depth map exists; then nothing else here is meaningful. */
  readonly valid: boolean;
  /** Grows by one with every new map. */
  readonly version: number;
  /** Size of the map in pixels. */
  readonly width: number;
  readonly height: number;
  /** Smoothed planar depth in metres, row-major, row 0 first; DEPTH.farMeters where there is no data. */
  readonly metres: Float32Array;
  /** Normalized view coordinates (x, y, 0, 1) to normalized depth-buffer coordinates. */
  readonly uvFromView: Matrix4;
  /** Projection matrix of the view the map belongs to. */
  readonly projection: Matrix4;
  /** World matrix of that view's camera at capture time. */
  readonly cameraWorld: Matrix4;
}

/** What the session knows about the room's light. */
export interface LightStatus {
  /** The session provides light estimates. */
  granted: boolean;
  /** Estimates are arriving and light the scene. */
  estimating: boolean;
}

/** Called once per frame before rendering; dt in seconds. */
export type FrameCallback = (dt: number) => void;

/** Called for a tap on the view that no HUD button took; `ray` starts at the eye and points into the world. */
export type TapCallback = (ray: Ray) => void;

/**
 * The game's only way to reach the world. The WebXR AR session and the desktop simulation implement it;
 * game code never checks which one it runs in. World units are metres, +Y up.
 */
export interface World {
  readonly scene: Scene;
  /** The player's eye; its pose is current inside frame callbacks. */
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  onFrame(callback: FrameCallback): void;
  onTap(callback: TapCallback): void;
  /** Finds the floor; resolves once. */
  calibrateFloor(): Promise<FloorCalibration>;
  readonly depth: DepthStatus;
  readonly occlusion: DepthOcclusion;
  readonly depthMap: DepthSnapshot;
  readonly light: LightStatus;
  /** Ends the session and releases the renderer. */
  end(): void;
  /** Resolves when the session has ended, by end() or by the system. */
  readonly ended: Promise<void>;
}
