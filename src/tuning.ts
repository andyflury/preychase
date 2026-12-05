/** Floor calibration. Distances metres, times seconds. */
export const FLOOR = {
  /** Seconds the hit must stay put before the floor height is taken. */
  stableSeconds: 1,
  /** Largest distance of a hit from the running mean that still counts as the same spot. */
  jitter: 0.04,
  /** Largest angle between the hit surface's normal and straight up, degrees. */
  maxTilt: 15,
  /** Smallest drop from the camera down to a hit that counts as floor. */
  minDropBelowCamera: 0.5,
};

/** Calibration reticle on the floor hit. */
export const RETICLE = {
  /** Outer radius, metres. */
  radius: 0.12,
  /** Ring width as a fraction of the radius. */
  ringWidth: 0.22,
  /** Peak opacity. */
  opacity: 0.9,
};

/** Where the first animal appears. */
export const PLACEMENT = {
  /** Distance in front of the player along the camera's horizontal forward, metres. */
  distance: 1.5,
};

/** Soft blob shadow under each animal. */
export const SHADOW = {
  /** Shadow size as a multiple of the animal's footprint. */
  footprintScale: 1.15,
  /** Opacity at the centre. */
  opacity: 0.7,
  /** Height above the floor, metres. */
  lift: 0.004,
  /** Fraction of the radius that keeps full darkness before the fade starts. */
  core: 0.25,
};

/** Light used when no estimate from the room exists. Intensities in three.js units. */
export const LIGHT = {
  skyColor: 0xffffff,
  groundColor: 0x8a7a66,
  hemisphereIntensity: 1.8,
  sunColor: 0xfff2dd,
  sunIntensity: 1.6,
  /** Direction towards the sun, not normalised. */
  sunDirection: [0.6, 1.5, 0.8] as const,
  /** Ask the AR session for a reflection cube map too. */
  environmentEstimation: true,
};

/** Renderer settings. */
export const RENDER = {
  /** Highest device pixel ratio the simulation renders at. */
  pixelRatioCap: 1.5,
  /** WebXR framebuffer scale factor for the AR session. */
  xrFramebufferScale: 1,
  /** Camera clip planes, metres. */
  near: 0.05,
  far: 60,
};

/** Desktop simulation. */
export const SIM = {
  /** Camera height above the floor, metres. */
  eyeHeight: 1.1,
  /** Walking speed, metres per second. */
  moveSpeed: 1.4,
  /** Look rotation per dragged pixel, radians. */
  lookPerPixel: 0.004,
  /** Look angle at the start, degrees; negative looks down. */
  startPitch: -30,
  /** Highest look angle up or down, degrees. */
  maxPitch: 80,
  /** Vertical field of view, degrees. */
  fov: 65,
};

/** Debug HUD behind ?debug. */
export const DEBUG = {
  /** Seconds between HUD refreshes. */
  refreshSeconds: 0.25,
};
