import { BEHAVIOUR, ESCAPE } from '../tuning.ts';

/** A uniform draw from [min, max]. */
export function between(range: readonly [number, number], random: () => number): number {
  return range[0] + random() * (range[1] - range[0]);
}

/** Behaviour states: Wander, Hide, Restless (from BEHAVIOUR.restlessShare of the escape time), Escape (at the escape time), gone after the fade. */
export type Mode = 'wander' | 'hide' | 'restless' | 'escape' | 'gone';
/** Standing clips. 'hop' plays once. */
export type Pose = 'idle' | 'idle2' | 'sniff' | 'eat' | 'hop';
export type Gait = 'walk' | 'run';

/** What the behaviour drives: the animal's body and the planners that choose where it goes. Paths are opaque here. */
export interface Actor<P> {
  /** Whether the body still follows the last path. */
  isMoving(): boolean;
  /** Follows `path` with `gait` at the gait's speed times `speedScale`. */
  follow(path: P, gait: Gait, speedScale: number): void;
  /** Stands and plays a pose at `timeScale`. */
  pose(pose: Pose, timeScale: number): void;
  fadeOut(seconds: number): void;
  /** A short walk to a nearby walkable spot. */
  planWander(): P | null;
  /** A path to a hiding spot. */
  planHide(): P | null;
  /** A run to a spot out of the player's view, as far as practical. */
  planEscape(): P | null;
  /** Whether the animal stands plainly visible while the player is far away. */
  exposed(): boolean;
}

/**
 * The animal state machine. Decides when to walk, rest, hide, relocate and escape; the actor decides where.
 * Driven by tick(dt) in game seconds; the escape timer starts at construction.
 */
export class Behaviour<P> {
  mode: Mode = 'wander';
  /** Game seconds since the animal appeared. */
  elapsed = 0;
  private moving = false;
  /** Wander: time left before hiding. Hide: stay left at the spot. Restless: time to the next relocation. */
  private modeLeft = 0;
  private restLeft = 0;
  private checkLeft = 0;
  private hopLeft = 0;
  private hopping = 0;
  private fadeLeft = -1;

  constructor(
    private readonly actor: Actor<P>,
    readonly escapeSeconds: number,
    private readonly random: () => number = Math.random,
  ) {
    this.enterWander();
  }

  private between(range: readonly [number, number]): number {
    return between(range, this.random);
  }

  tick(dt: number): void {
    if (this.mode === 'gone') return;
    this.elapsed += dt;
    if (this.mode === 'escape') return this.tickEscape(dt);
    if (this.elapsed >= this.escapeSeconds) return this.enterEscape();
    if (this.mode !== 'restless' && this.elapsed >= BEHAVIOUR.restlessShare * this.escapeSeconds) return this.enterRestless();
    if (this.mode === 'wander') this.modeLeft -= dt;
    if (this.moving) {
      if (this.actor.isMoving()) return;
      this.moving = false;
      this.arrive();
    }
    if (this.mode === 'wander') this.tickWander(dt);
    else if (this.mode === 'hide') this.tickHide(dt);
    else this.tickRestless(dt);
  }

  /** The body was put down where it stands (debug teleport): treated as arriving at the current goal. */
  arrived(): void {
    if (this.mode === 'gone') return;
    this.moving = false;
    if (this.mode !== 'escape') this.arrive();
  }

  private arrive(): void {
    if (this.mode === 'wander') {
      this.rest();
    } else if (this.mode === 'hide') {
      this.actor.pose('idle', 1);
      this.modeLeft = this.between(BEHAVIOUR.hideStaySeconds);
      this.checkLeft = BEHAVIOUR.hideCheckSeconds;
    } else if (this.mode === 'restless') {
      this.actor.pose('idle', BEHAVIOUR.restlessIdleTimeScale);
      this.hopping = 0;
      this.hopLeft = this.between(BEHAVIOUR.hopSeconds);
    }
  }

  private go(path: P | null, gait: Gait, speedScale: number): boolean {
    if (path === null) return false;
    this.actor.follow(path, gait, speedScale);
    this.moving = true;
    return true;
  }

  private rest(): void {
    const r = this.random();
    const pose: Pose = r < BEHAVIOUR.eatChance ? 'eat' : r < BEHAVIOUR.eatChance + BEHAVIOUR.sniffChance ? 'sniff' : this.random() < 0.5 ? 'idle' : 'idle2';
    this.actor.pose(pose, 1);
    this.restLeft = this.between(BEHAVIOUR.pauseSeconds);
  }

  private enterWander(): void {
    this.mode = 'wander';
    this.modeLeft = this.between(BEHAVIOUR.wanderSeconds);
    if (!this.go(this.actor.planWander(), 'walk', 1)) this.rest();
  }

  private tickWander(dt: number): void {
    this.restLeft -= dt;
    if (this.restLeft > 0) return;
    if (this.modeLeft <= 0) return this.enterHide();
    if (!this.go(this.actor.planWander(), 'walk', 1)) this.rest();
  }

  private enterHide(): void {
    const path = this.actor.planHide();
    if (path === null) return this.enterWander();
    this.mode = 'hide';
    this.go(path, 'walk', 1);
  }

  private tickHide(dt: number): void {
    this.modeLeft -= dt;
    if (this.modeLeft <= 0) return this.enterWander();
    this.checkLeft -= dt;
    if (this.checkLeft > 0) return;
    this.checkLeft = BEHAVIOUR.hideCheckSeconds;
    if (this.actor.exposed()) this.go(this.actor.planHide(), 'walk', 1);
  }

  private enterRestless(): void {
    this.mode = 'restless';
    this.modeLeft = this.between(BEHAVIOUR.restlessRelocateSeconds);
    if (!this.go(this.actor.planHide(), 'walk', BEHAVIOUR.restlessSpeedScale)) this.arrive();
  }

  private tickRestless(dt: number): void {
    this.modeLeft -= dt;
    if (this.modeLeft <= 0) {
      this.modeLeft = this.between(BEHAVIOUR.restlessRelocateSeconds);
      if (this.go(this.actor.planHide(), 'walk', BEHAVIOUR.restlessSpeedScale)) return;
    }
    if (this.hopping > 0) {
      this.hopping -= dt;
      if (this.hopping <= 0) this.actor.pose('idle', BEHAVIOUR.restlessIdleTimeScale);
      return;
    }
    this.hopLeft -= dt;
    if (this.hopLeft > 0) return;
    this.actor.pose('hop', 1);
    this.hopping = BEHAVIOUR.hopDuration;
    this.hopLeft = this.between(BEHAVIOUR.hopSeconds);
  }

  private enterEscape(): void {
    this.mode = 'escape';
    this.moving = false;
    this.fadeLeft = -1;
    this.go(this.actor.planEscape(), 'run', 1);
  }

  private tickEscape(dt: number): void {
    if (this.moving && this.actor.isMoving()) return;
    this.moving = false;
    if (this.fadeLeft < 0) {
      this.actor.fadeOut(ESCAPE.fadeSeconds);
      this.fadeLeft = ESCAPE.fadeSeconds;
      return;
    }
    this.fadeLeft -= dt;
    if (this.fadeLeft <= 0) this.mode = 'gone';
  }
}
