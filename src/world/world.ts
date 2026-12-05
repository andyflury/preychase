import type { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';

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
      usage: XRDepthUsage | 'unknown';
      format: XRDepthDataFormat | 'unknown';
      /** Size of the latest depth map in pixels, 0 until one arrived. */
      width: number;
      height: number;
    };

/** What the session knows about the room's light. */
export interface LightStatus {
  /** The session provides light estimates. */
  granted: boolean;
  /** Estimates are arriving and light the scene. */
  estimating: boolean;
}

/** Called once per frame before rendering; dt in seconds. */
export type FrameCallback = (dt: number) => void;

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
  /** Finds the floor; resolves once. */
  calibrateFloor(): Promise<FloorCalibration>;
  readonly depth: DepthStatus;
  readonly light: LightStatus;
  /** Ends the session and releases the renderer. */
  end(): void;
  /** Resolves when the session has ended, by end() or by the system. */
  readonly ended: Promise<void>;
}
