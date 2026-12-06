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

/** Where an animal appears when the floor map has no walkable cell. */
export const PLACEMENT = {
  /** Distance in front of the player along the camera's horizontal forward, metres. */
  distance: 1.5,
};

/** Floor map built from depth points. Distances metres, times seconds. */
export const FLOOR_MAP = {
  /** Edge length of a grid cell. */
  cellSize: 0.1,
  /** Radius of the map around the calibration point, indoors and in the garden. */
  radiusIndoor: 6,
  radiusGarden: 12,
  /** Game seconds between vote passes; a pass runs only on a depth map whose data changed. */
  voteInterval: 0.1,
  /** Every n-th depth pixel along x and along y votes in a pass; the start pixel cycles so every pixel takes its turn. */
  voteStride: [5, 4] as const,
  /** Passes vote only after the camera has turned slower than maxTurnRate (degrees per second) and moved slower than maxMoveSpeed (metres per second) for stillSeconds. */
  maxTurnRate: 25,
  maxMoveSpeed: 0.3,
  stillSeconds: 0.2,
  /** Points farther from the camera than this vote nothing, indoors and in the garden. */
  freeRangeIndoor: 3.5,
  freeRangeGarden: 6,
  /** Points farther from the camera than this never vote obstacle, indoors and in the garden. */
  obstacleRangeIndoor: 3.5,
  obstacleRangeGarden: 6,
  /** A point within floorTolerance + floorTolerancePerMetre × its distance from the camera of the floor height votes floor. */
  floorTolerance: 0.03,
  floorTolerancePerMetre: 0.015,
  /** A point between obstacleMinHeight and obstacleMaxHeight above the floor, and at least obstacleGap above the floor tolerance, votes obstacle. */
  obstacleMinHeight: 0.15,
  obstacleMaxHeight: 1.5,
  obstacleGap: 0.05,
  /** A pass's verdict for a cell is obstacle when at least this share of the cell's points voted obstacle, else floor. */
  obstaclePointShare: 0.25,
  /** Weight of a new verdict in a cell's running obstacle share; the first verdict sets it. */
  shareRate: 0.3,
  /** Passes a cell needs before it is more than unknown. */
  minPasses: 2,
  /** Obstacle share from which a cell is an obstacle, and from which it is contested (seen, but not walkable). */
  obstacleShare: 0.6,
  contestedShare: 0.25,
  /** Walkable cells keep at least half the animal's width plus this from every obstacle cell. */
  clearanceMargin: 0.08,
};

/** Floor scan after calibration: the player turns once while the floor map fills. */
export const SCAN = {
  /** Camera heading coverage that ends the scan, degrees. */
  coverageDegrees: 300,
  /** Heading bins of the coverage; a bin counts once the camera faced it. */
  bins: 36,
  /** Free floor that must be known to end the scan, square metres. */
  minFreeArea: 4,
  /** Game seconds after which play starts with whatever is known. */
  timeoutSeconds: 40,
};

/** Spawning on the floor map. Distances metres, times seconds. */
export const SPAWN = {
  /** Distance of a spawn cell from the player. */
  ringMin: 1.5,
  ringMax: 6,
  /** Walkable cells tried for an out-of-view spawn. */
  samples: 40,
  /** Pause after an escape before the next animal, game seconds. */
  respawnSeconds: [5, 10] as const,
};

/** Hiding-spot choice. Distances metres. */
export const HIDING = {
  /** Walkable cells sampled around the animal. */
  candidates: 20,
  ringMin: 1,
  ringMax: 3,
  /** Longest path to a hiding spot, and the shortest: a new spot is always somewhere else. */
  maxPath: 4.5,
  minPath: 0.5,
  /** Spots nearer the player than this are never chosen. */
  minPlayerDistance: 1.2,
  /** Heights tested at a spot: evenly from probeLow up to the animal's height. */
  probeLow: 0.15,
  probes: 3,
  /** Real depth must read this much nearer than a probe point for something real to hide it. */
  margin: 0.15,
  /** Scores per cover: hidden in view by real depth, out of the camera's view, floor-map line of sight blocked, visible. */
  scoreHidden: 3,
  scoreOutOfView: 2,
  scoreBlocked: 2,
  scoreVisible: 0,
  /** Added for the share of in-view probes that real depth hides, when not fully hidden. */
  scorePartial: 1.5,
  /** Added per metre between spot and player. */
  distanceBonus: 0.15,
  /** Subtracted per metre of path. */
  pathPenalty: 0.1,
  /** Spots that tested hidden are kept as extra candidates: how many, and for how many game seconds. */
  memorySize: 8,
  memorySeconds: 120,
};

/** Escape run. Distances metres. */
export const ESCAPE = {
  /** Longest path searched. */
  maxPath: 6,
  /** Reached cells scored for the escape target. */
  samples: 60,
  /** Added when the target is out of the camera's view; distance from the player adds one per metre. */
  outOfViewBonus: 5,
  /** Added per metre of path. */
  pathBonus: 0.3,
  /** Fade-out at the end of the run, game seconds. */
  fadeSeconds: 1,
};

/** Animal behaviour timing. Game seconds; [min, max] pairs are drawn uniformly. */
export const BEHAVIOUR = {
  /** Time in Wander before the animal hides. */
  wanderSeconds: [6, 12] as const,
  /** Length of one wander walk, metres. */
  wanderStep: [0.5, 2] as const,
  /** Pause between wander walks. */
  pauseSeconds: [1.5, 4] as const,
  /** Chance that a pause eats or sniffs instead of idling. */
  eatChance: 0.2,
  sniffChance: 0.3,
  /** Time spent at a hiding spot before wandering again. */
  hideStaySeconds: [15, 25] as const,
  /** Interval of the exposure check at a hiding spot. */
  hideCheckSeconds: 2,
  /** A hidden animal that is plainly visible moves on only when the player is farther than this, metres. */
  exposedPlayerDistance: 2.5,
  /** Share of escapeSeconds after which the animal turns restless. */
  restlessShare: 0.7,
  /** Restless: walking speed factor, idle clip speed, interval between relocations, interval between hops, length of one hop. */
  restlessSpeedScale: 1.5,
  restlessIdleTimeScale: 1.8,
  restlessRelocateSeconds: [6, 10] as const,
  hopSeconds: [2, 4] as const,
  hopDuration: 1.2,
};

/** Catching by tap. Distances metres, times game seconds. */
export const CATCH = {
  /** The tap hit volume is the animal's rest-pose box grown by this factor across, along and upward from the floor. */
  hitScale: 1.3,
  /** Largest horizontal distance from the player to the animal for a catch. */
  catchDistance: 2,
  /** A tap is blocked by something real when the real depth reads more than this nearer than the middle of the ray's stretch through the hit volume. */
  blockMargin: 0.15,
  /** Caught: the happy clip plays this long, then the animal fades out over fadeSeconds. */
  happySeconds: 0.7,
  fadeSeconds: 0.5,
};

/** Points for a catch. */
export const SCORE = {
  /** Time bonus as a share of the base points when caught at once; falls linearly to 0 at escapeSeconds. */
  bonusShare: 0.5,
  /** Points are rounded to multiples of this. */
  roundTo: 10,
};

/** Player speed from camera motion: displacement over a window, smoothed. Metres, seconds. */
export const PLAYER_SPEED = {
  /** Horizontal displacement is measured over this time span. */
  windowSeconds: 0.5,
  /** Time constant of the exponential smoothing of the windowed speed. */
  smoothSeconds: 0.3,
  /** A single frame step faster than this (metres per second) is a tracking jump: the window starts over. */
  jumpSpeed: 5,
};

/** Alert and flee of skittish animals. Distances metres, speeds metres per second, times game seconds. */
export const FLEE = {
  /** A player within this horizontal distance moving faster than rushSpeed startles a skittish animal. */
  alertDistance: 3,
  rushSpeed: 1.1,
  /** Alert: the animal stops and faces the player this long, then flees. */
  alertSeconds: 0.6,
  /** After a flee the animal ignores rushing and too-far taps this long. */
  cooldownSeconds: 8,
  /** Longest path searched for a flee spot, and reached cells sampled as candidates. */
  maxPath: 6,
  samples: 30,
  /** Flee spot score: hiding cover score plus distancePerMetre per metre from the player plus awayBonus × the cosine between the run and the direction away from the player, minus HIDING.pathPenalty per metre of path. */
  distancePerMetre: 1,
  awayBonus: 2,
};

/** Catch effects. Times seconds, sizes metres. */
export const CATCH_FX = {
  /** Star sprites in the burst, their size, outward speed range, the upward speed they drift to, and the burst length. */
  sparkles: 36,
  sparkleSize: 0.07,
  sparkleSpeed: [0.4, 1.1] as const,
  sparkleRise: 0.6,
  sparkleSeconds: 1.1,
  /** Height of the burst's centre as a share of the animal's height. */
  sparkleHeightShare: 0.6,
};

/** HUD cues. Times seconds (wall clock). */
export const HUD_FX = {
  /** The "come closer" cue at the animal: total time on screen. */
  tooFarSeconds: 1.2,
  /** "+N" pops at the animal, then flies to the star counter. */
  pointsPopSeconds: 0.6,
  pointsFlySeconds: 0.7,
};

/** Walking along a path. */
export const MOVE = {
  /** Fastest turn of the body, radians per second. */
  turnRate: 5,
  /** Ground speed falls to this share while the body faces more than 90° away from the path. */
  cornerSpeedShare: 0.2,
  /** Bounds of the walk and run clip speed relative to their natural speed. */
  clipRateMin: 0.5,
  clipRateMax: 2,
  /** While the animal is outside the camera's view its clips advance in steps of this many seconds. */
  offscreenAnimationStep: 0.1,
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
  /** WASD walking speed, below FLEE.rushSpeed, and Shift+WASD running speed, above it; metres per second. */
  walkSpeed: 0.7,
  runSpeed: 1.8,
  /** Look rotation per dragged pixel, radians. */
  lookPerPixel: 0.004,
  /** Look angle at the start, degrees; negative looks down. */
  startPitch: -30,
  /** Highest look angle up or down, degrees. */
  maxPitch: 80,
  /** Vertical field of view, degrees. */
  fov: 65,
  /** Colour behind the virtual room. */
  backgroundColor: 0xd9e0e4,
  /** Largest pointer travel in CSS pixels that still counts as a tap rather than a drag. */
  tapSlop: 6,
  /** Size of the synthetic depth map in pixels, landscape like the device's. */
  depthMapSize: [160, 90] as const,
  /** Turn rate of window.__sim.turn when no duration is given, degrees per second. */
  scriptTurnRate: 20,
};

/** Real-world depth map. Distances metres. */
export const DEPTH = {
  /** Readings beyond this distance count as no data. */
  maxMeters: 8,
  /** Depth stored where there is no data: far enough that nothing is hidden. Must stay below the half-float limit 65504. */
  farMeters: 1000,
  /** Seconds the last depth map stays in use while the session delivers none. */
  maxAgeSeconds: 0.25,
};

/** Hiding animals behind real objects. Distances metres. */
export const OCCLUSION = {
  /** How far behind the real surface a fragment starts to fade. */
  bias: 0.05,
  /** Distance behind the fade start over which a fragment goes from fully visible to hidden. */
  fadeBand: 0.12,
  /** Offset of the four depth samples around a fragment along each axis, in depth map texels; softens hidden edges on screen. */
  sampleSpread: 0.5,
};

/** Debug HUD behind ?debug. */
export const DEBUG = {
  /** Seconds between HUD refreshes. */
  refreshSeconds: 0.25,
  /** Opacity of the false-colour depth overlay. */
  depthOverlayOpacity: 0.55,
  /** Depth shown warmest and coolest by the overlay, metres. */
  depthOverlayNear: 0.5,
  depthOverlayFar: 5,
  /** Seconds between minimap redraws. */
  minimapRefreshSeconds: 0.5,
  /** Minimap edge in CSS pixels; the canvas has one pixel per CSS pixel. */
  minimapSize: 180,
  /** Size of a vote point drawn by the "Punkte" switch, pixels. */
  votePointSize: 5,
};
