import { FLEE, PLAYER_SPEED } from '../tuning.ts';

/**
 * The player's speed over the floor from the camera's horizontal positions: the displacement across the last
 * PLAYER_SPEED.windowSeconds divided by the time it spans, smoothed with time constant PLAYER_SPEED.smoothSeconds.
 * Displacement over a window cancels tracking jitter; a single step faster than PLAYER_SPEED.jumpSpeed is a tracking jump
 * and starts the window over. Reads 0 until the window spans half its length. Times in game seconds.
 */
export class SpeedEstimator {
  /** Smoothed speed, metres per second. */
  speed = 0;
  private readonly xs: Float64Array;
  private readonly zs: Float64Array;
  private readonly ts: Float64Array;
  private head = 0;
  private count = 0;
  private time = 0;

  constructor(private readonly capacity = 256) {
    this.xs = new Float64Array(capacity);
    this.zs = new Float64Array(capacity);
    this.ts = new Float64Array(capacity);
  }

  /** Adds the position (x, z) after `dt` and returns the smoothed speed. */
  update(x: number, z: number, dt: number): number {
    if (dt <= 0 && this.count > 0) return this.speed;
    this.time += dt;
    if (this.count > 0) {
      const last = (this.head - 1 + this.capacity) % this.capacity;
      if (Math.hypot(x - this.xs[last]!, z - this.zs[last]!) > PLAYER_SPEED.jumpSpeed * dt) this.count = 0;
    }
    this.xs[this.head] = x;
    this.zs[this.head] = z;
    this.ts[this.head] = this.time;
    this.head = (this.head + 1) % this.capacity;
    this.count = Math.min(this.count + 1, this.capacity);
    // Drop samples older than the window, keeping the newest one at or before its start.
    while (this.count > 2) {
      const second = (this.head - this.count + 1 + this.capacity) % this.capacity;
      if (this.ts[second]! > this.time - PLAYER_SPEED.windowSeconds) break;
      this.count--;
    }
    const oldest = (this.head - this.count + this.capacity) % this.capacity;
    const span = this.time - this.ts[oldest]!;
    const raw = span >= PLAYER_SPEED.windowSeconds / 2 ? Math.hypot(x - this.xs[oldest]!, z - this.zs[oldest]!) / span : 0;
    this.speed += (raw - this.speed) * (1 - Math.exp(-dt / PLAYER_SPEED.smoothSeconds));
    return this.speed;
  }
}

/** Whether a player `distance` metres away (horizontally) moving at `speed` rushes an animal: within FLEE.alertDistance and faster than FLEE.rushSpeed. */
export function rushing(distance: number, speed: number): boolean {
  return distance <= FLEE.alertDistance && speed > FLEE.rushSpeed;
}
