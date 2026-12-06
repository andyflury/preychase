import { describe, expect, it } from 'vitest';
import { BEHAVIOUR, CATCH, ESCAPE, FLEE } from '../tuning.ts';
import { Behaviour, type Actor, type Gait, type Pose } from './behaviour.ts';

type Call = { t: number; what: string };

/** A fake actor on a fake clock: every path takes `walkSeconds` to follow; records what the behaviour asks for. */
class FakeActor implements Actor<string> {
  now = 0;
  calls: Call[] = [];
  moveUntil = -1;
  hideSpots = true;
  fleeSpots = true;
  isExposed = false;
  lastGait: Gait | null = null;
  lastScale = 1;
  constructor(readonly walkSeconds = 2) {}
  private log(what: string): void {
    this.calls.push({ t: this.now, what });
  }
  isMoving(): boolean {
    return this.now < this.moveUntil;
  }
  follow(path: string, gait: Gait, speedScale: number): void {
    this.lastGait = gait;
    this.lastScale = speedScale;
    this.moveUntil = this.now + this.walkSeconds;
    this.log(`follow ${path} ${gait} ${speedScale}`);
  }
  pose(pose: Pose, timeScale: number): void {
    this.moveUntil = -1;
    this.log(`pose ${pose} ${timeScale}`);
  }
  fadeOut(seconds: number): void {
    this.log(`fade ${seconds}`);
  }
  facePlayer(): void {
    this.log('face');
  }
  planWander(): string {
    return 'wander';
  }
  planHide(): string | null {
    return this.hideSpots ? 'hide' : null;
  }
  planEscape(): string {
    return 'escape';
  }
  planFlee(): string | null {
    return this.fleeSpots ? 'flee' : null;
  }
  exposed(): boolean {
    return this.isExposed;
  }
}

/** Runs the behaviour on the fake clock in steps of 0.1 s until `until` seconds. */
function run(behaviour: Behaviour<string>, actor: FakeActor, until: number): void {
  const dt = 0.1;
  while (actor.now < until - 1e-9) {
    actor.now = Math.round((actor.now + dt) * 1000) / 1000;
    behaviour.tick(dt);
  }
}

const half = () => 0.5;

describe('Behaviour', () => {
  it('wanders with walks and pauses, then hides and idles at the spot', () => {
    const actor = new FakeActor();
    const b = new Behaviour(actor, 100, false, half);
    expect(b.mode).toBe('wander');
    expect(actor.calls[0]!.what).toBe('follow wander walk 1');
    run(b, actor, 2.2);
    expect(actor.calls.at(-1)!.what).toMatch(/^pose (idle|idle2|sniff|eat) 1$/);
    run(b, actor, BEHAVIOUR.wanderSeconds[1] + 6);
    expect(b.mode).toBe('hide');
    expect(actor.calls.some((c) => c.what === 'follow hide walk 1')).toBe(true);
    expect(actor.calls.at(-1)!.what).toBe('pose idle 1');
  });

  it('moves to a new spot when exposed while hidden, and wanders again after the stay', () => {
    const actor = new FakeActor();
    const b = new Behaviour(actor, 1000, false, half);
    run(b, actor, BEHAVIOUR.wanderSeconds[1] + 6);
    expect(b.mode).toBe('hide');
    const hides = () => actor.calls.filter((c) => c.what === 'follow hide walk 1').length;
    const before = hides();
    actor.isExposed = true;
    run(b, actor, actor.now + BEHAVIOUR.hideCheckSeconds + 0.2);
    expect(hides()).toBe(before + 1);
    actor.isExposed = false;
    run(b, actor, actor.now + BEHAVIOUR.hideStaySeconds[1] + 3);
    expect(b.mode).toBe('wander');
  });

  it('keeps wandering when no hiding spot exists', () => {
    const actor = new FakeActor();
    actor.hideSpots = false;
    const b = new Behaviour(actor, 1000, false, half);
    run(b, actor, 60);
    expect(b.mode).toBe('wander');
    expect(actor.calls.filter((c) => c.what.startsWith('follow wander')).length).toBeGreaterThan(5);
  });

  it('turns restless at the restless share: faster walks, quick idle, hops and relocations', () => {
    const actor = new FakeActor();
    const escape = 60;
    const b = new Behaviour(actor, escape, false, half);
    const restlessAt = BEHAVIOUR.restlessShare * escape;
    run(b, actor, restlessAt - 0.2);
    expect(b.mode).not.toBe('restless');
    run(b, actor, restlessAt + 0.2);
    expect(b.mode).toBe('restless');
    expect(actor.calls.at(-1)!.what).toBe(`follow hide walk ${BEHAVIOUR.restlessSpeedScale}`);
    const start = actor.calls.length;
    run(b, actor, escape - 0.5);
    const restless = actor.calls.slice(start).map((c) => c.what);
    expect(restless).toContain(`pose idle ${BEHAVIOUR.restlessIdleTimeScale}`);
    expect(restless).toContain('pose hop 1');
    expect(restless.filter((w) => w.startsWith('follow hide')).length).toBeGreaterThanOrEqual(1);
  });

  it('escapes at the escape time: runs, fades out and is gone', () => {
    const actor = new FakeActor(1.5);
    const escape = 40;
    const b = new Behaviour(actor, escape, false, half);
    run(b, actor, escape + 0.05);
    expect(b.mode).toBe('escape');
    expect(actor.calls.at(-1)!.what).toBe('follow escape run 1');
    run(b, actor, escape + 1.5 + 0.2);
    expect(actor.calls.at(-1)!.what).toBe(`fade ${ESCAPE.fadeSeconds}`);
    run(b, actor, escape + 1.5 + ESCAPE.fadeSeconds + 0.4);
    expect(b.mode).toBe('gone');
    const after = actor.calls.length;
    run(b, actor, actor.now + 5);
    expect(actor.calls.length).toBe(after);
  });

  it('treats a teleport as arriving at the current goal', () => {
    const actor = new FakeActor(10);
    const b = new Behaviour(actor, 100, false, half);
    run(b, actor, 1);
    expect(actor.isMoving()).toBe(true);
    b.arrived();
    expect(actor.calls.at(-1)!.what).toMatch(/^pose /);
  });

  it('hides after a flee and stays calm for the cooldown', () => {
    const actor = new FakeActor(1.5);
    const b = new Behaviour(actor, 1000, true, half);
    run(b, actor, BEHAVIOUR.wanderSeconds[1] + 6);
    expect(b.mode).toBe('hide');
    expect(b.startle()).toBe(true);
    expect(b.mode).toBe('alert');
    expect(actor.calls.slice(-2).map((c) => c.what)).toEqual(['pose idle 1', 'face']);
    const alertAt = actor.now;
    run(b, actor, alertAt + FLEE.alertSeconds - 0.1);
    expect(b.mode).toBe('alert');
    run(b, actor, alertAt + FLEE.alertSeconds + 0.05);
    expect(b.mode).toBe('flee');
    expect(actor.calls.at(-1)!.what).toBe('follow flee run 1');
    expect(b.startle()).toBe(false);
    run(b, actor, actor.now + 1.5 + 0.1);
    expect(b.mode).toBe('hide');
    expect(actor.calls.at(-1)!.what).toBe('pose idle 1');
    const landedAt = actor.now;
    expect(b.startle()).toBe(false);
    run(b, actor, landedAt + FLEE.cooldownSeconds - 0.2);
    expect(b.startle()).toBe(false);
    run(b, actor, landedAt + FLEE.cooldownSeconds + 0.1);
    expect(b.mode).toBe('hide');
    expect(b.startle()).toBe(true);
  });

  it('startles only skittish animals, and only while wandering, hiding or restless', () => {
    const calm = new FakeActor();
    const c = new Behaviour(calm, 1000, false, half);
    expect(c.startle()).toBe(false);
    expect(c.mode).toBe('wander');

    const actor = new FakeActor();
    const b = new Behaviour(actor, 30, true, half);
    expect(b.startle()).toBe(true);
    expect(b.startle()).toBe(false);
    run(b, actor, 30.05);
    expect(b.mode).toBe('escape');
    expect(b.startle()).toBe(false);
  });

  it('stays put and calm when no flee path exists', () => {
    const actor = new FakeActor();
    actor.fleeSpots = false;
    const b = new Behaviour(actor, 1000, true, half);
    b.startle();
    run(b, actor, FLEE.alertSeconds + 0.1);
    expect(b.mode).toBe('hide');
    expect(actor.calls.some((c) => c.what.startsWith('follow flee'))).toBe(false);
    expect(b.startle()).toBe(false);
  });

  it('lands restless after a flee past the restless share', () => {
    const actor = new FakeActor(1);
    const escape = 40;
    const b = new Behaviour(actor, escape, true, half);
    run(b, actor, BEHAVIOUR.restlessShare * escape + 1);
    expect(b.mode).toBe('restless');
    run(b, actor, actor.now + 1.2);
    expect(b.startle()).toBe(true);
    run(b, actor, actor.now + FLEE.alertSeconds + 1.2);
    expect(b.mode).toBe('restless');
    expect(actor.calls.at(-1)!.what).toBe(`pose idle ${BEHAVIOUR.restlessIdleTimeScale}`);
  });

  it('escapes at the escape time even in the middle of a flee', () => {
    const actor = new FakeActor(5);
    const b = new Behaviour(actor, 20, true, half);
    run(b, actor, 18);
    b.startle();
    run(b, actor, 19);
    expect(b.mode).toBe('flee');
    run(b, actor, 20.05);
    expect(b.mode).toBe('escape');
  });

  it('caught: happy clip once facing the player, fades after the clip and is gone', () => {
    const actor = new FakeActor(3);
    const b = new Behaviour(actor, 100, true, half);
    run(b, actor, 1);
    expect(b.catchable).toBe(true);
    expect(b.catch()).toBe(true);
    expect(b.mode).toBe('caught');
    expect(b.catchable).toBe(false);
    expect(actor.calls.slice(-2).map((c) => c.what)).toEqual(['pose happy 1', 'face']);
    expect(b.startle()).toBe(false);
    expect(b.catch()).toBe(false);
    const caughtAt = actor.now;
    run(b, actor, caughtAt + CATCH.happySeconds - 0.05);
    expect(actor.calls.at(-1)!.what).toBe('face');
    run(b, actor, caughtAt + CATCH.happySeconds + 0.05);
    expect(actor.calls.at(-1)!.what).toBe(`fade ${CATCH.fadeSeconds}`);
    run(b, actor, caughtAt + CATCH.happySeconds + CATCH.fadeSeconds + 0.15);
    expect(b.mode).toBe('gone');
    expect(b.catch()).toBe(false);
  });

  it('can be caught while fleeing', () => {
    const actor = new FakeActor(3);
    const b = new Behaviour(actor, 100, true, half);
    b.startle();
    run(b, actor, FLEE.alertSeconds + 0.5);
    expect(b.mode).toBe('flee');
    expect(b.catch()).toBe(true);
    run(b, actor, actor.now + CATCH.happySeconds + CATCH.fadeSeconds + 0.2);
    expect(b.mode).toBe('gone');
  });
});
