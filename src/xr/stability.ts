/** A position in metres. */
export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Progress of a stability check. */
export interface Stability {
  /** 0 at a fresh spot, 1 once the spot has held for the full time. */
  progress: number;
  stable: boolean;
}

/**
 * Detects a position held still: samples within `jitter` of their running mean for `seconds`.
 * A sample farther away, or a gap, restarts the hold from that sample.
 */
export class StabilityDetector {
  private readonly jitter: number;
  private readonly seconds: number;
  private start = 0;
  private count = 0;
  private sum: Point3 = { x: 0, y: 0, z: 0 };

  constructor(jitter: number, seconds: number) {
    this.jitter = jitter;
    this.seconds = seconds;
  }

  /** Adds a sample taken at `time` seconds. */
  push(time: number, p: Point3): Stability {
    if (this.count > 0) {
      const m = this.mean();
      if (Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) > this.jitter) this.count = 0;
    }
    if (this.count === 0) {
      this.start = time;
      this.sum = { x: 0, y: 0, z: 0 };
    }
    this.count++;
    this.sum.x += p.x;
    this.sum.y += p.y;
    this.sum.z += p.z;
    const progress = Math.min(1, (time - this.start) / this.seconds);
    return { progress, stable: progress >= 1 };
  }

  /** Forgets the current hold, for frames without a sample. */
  reset(): void {
    this.count = 0;
  }

  /** Mean of the samples of the current hold. */
  mean(): Point3 {
    const n = Math.max(1, this.count);
    return { x: this.sum.x / n, y: this.sum.y / n, z: this.sum.z / n };
  }
}
