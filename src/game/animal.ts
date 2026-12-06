import { AnimationMixer, Box3, Group, LoopOnce, LoopRepeat, Mesh, Vector3, type AnimationAction, type AnimationClip, type Material, type Object3D, type ShaderMaterial } from 'three';
import type { AnimalDef, AnimationRole } from '../data/animals.ts';
import { loadModel } from '../render/models.ts';
import { applyOcclusion } from '../render/occlusionMaterial.ts';
import { createContactShadow } from '../render/shadows.ts';
import { MOVE, SHADOW } from '../tuning.ts';
import type { DepthOcclusion } from '../world/world.ts';
import type { FloorPoint } from './floorMap.ts';

/** Largest difference from the rest value, in model units or quaternion components, of a track that is dropped. */
const REST_EPSILON = 1e-3;

/**
 * `clip` without the tracks that hold their node at its rest value the whole time. The mixer blends missing tracks
 * with the rest value, so the clip looks the same alone and in cross-fades. Changes the clip in place.
 */
function withoutRestTracks(clip: AnimationClip, root: Object3D): AnimationClip {
  clip.tracks = clip.tracks.filter((track) => {
    const dot = track.name.lastIndexOf('.');
    const node = root.getObjectByName(track.name.slice(0, dot));
    const property = track.name.slice(dot + 1);
    const rest = property === 'position' ? node?.position : property === 'quaternion' ? node?.quaternion : property === 'scale' ? node?.scale : undefined;
    if (!rest) return true;
    const restValues = rest.toArray() as number[];
    const values = track.values;
    const size = restValues.length;
    for (let i = 0; i < values.length; i++) if (Math.abs(values[i]! - restValues[i % size]!) > REST_EPSILON) return true;
    return false;
  });
  return clip;
}

function wrapAngle(a: number): number {
  return a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
}

/**
 * One animal's body in the world: its model scaled to real size, its clips and its contact shadow, both hidden by real depth.
 * root sits on the floor; the body faces +z of root. Follows floor paths with smooth turning, the clip rate following ground speed.
 */
export class Animal {
  readonly def: AnimalDef;
  readonly root = new Group();
  /** Footprint in metres: width across the body, length along it. */
  readonly width: number;
  readonly length: number;
  /** Rest-pose bounding box in root space, metres. */
  readonly bounds: Box3;
  private readonly mixer: AnimationMixer;
  private readonly actions: Map<AnimationRole, AnimationAction>;
  private readonly materials: Material[];
  private readonly shadow: ShaderMaterial;
  private current: AnimationAction | null = null;
  private heading = 0;
  private path: FloorPoint[] | null = null;
  private next = 0;
  private speed = 0;
  private clipRate = 1;
  private fadeFrom = 1;
  private fadeLeft = 0;
  private fadeSeconds = 0;
  private pendingAnimation = 0;
  private turnGoal: number | null = null;

  private constructor(def: AnimalDef, mixer: AnimationMixer, actions: Map<AnimationRole, AnimationAction>, materials: Material[], shadow: ShaderMaterial, bounds: Box3) {
    this.def = def;
    this.mixer = mixer;
    this.actions = actions;
    this.materials = materials;
    this.shadow = shadow;
    this.bounds = bounds;
    this.width = bounds.max.x - bounds.min.x;
    this.length = bounds.max.z - bounds.min.z;
  }

  /** Loads the animal's model from `assetRoot`, sizes it to the manifest height and lets `occlusion` hide it. */
  static async load(def: AnimalDef, assetRoot: URL, occlusion: DepthOcclusion): Promise<Animal> {
    const gltf = await loadModel(new URL(def.model, assetRoot));
    const model = gltf.scene;
    const materials: Material[] = [];
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      for (const material of [object.material].flat() as Material[]) {
        applyOcclusion(material, occlusion);
        materials.push(material);
      }
    });
    model.updateMatrixWorld(true);
    const box = new Box3().setFromObject(model);
    const size = box.getSize(new Vector3());
    const scale = def.heightM / size.y;
    model.scale.setScalar(scale);

    const mixer = new AnimationMixer(model);
    const actions = new Map<AnimationRole, AnimationAction>();
    for (const [role, name] of Object.entries(def.animations) as [AnimationRole, string][]) {
      const clip = gltf.animations.find((c) => c.name === name);
      if (!clip) throw new Error(`${def.id}: no clip ${name}`);
      actions.set(role, mixer.clipAction(withoutRestTracks(clip, model)));
    }

    const centre = box.getCenter(new Vector3()).multiplyScalar(scale);
    const shadow = createContactShadow(size.x * scale, size.z * scale, occlusion);
    shadow.position.x = centre.x;
    shadow.position.z = centre.z;
    const bounds = new Box3(box.min.clone().multiplyScalar(scale), box.max.clone().multiplyScalar(scale));
    const animal = new Animal(def, mixer, actions, materials, shadow.material as ShaderMaterial, bounds);
    animal.root.name = def.id;
    animal.root.add(model, shadow);
    return animal;
  }

  /** Plays a role's clip at `timeScale`, cross-fading from the current one; `once` stops on its last frame instead of looping. */
  play(role: AnimationRole, timeScale = 1, once = false, fadeSeconds = 0.3): void {
    const next = this.actions.get(role);
    if (!next) return;
    next.timeScale = timeScale;
    if (next === this.current && !once) return;
    next.setLoop(once ? LoopOnce : LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.reset().play();
    if (this.current && this.current !== next) next.crossFadeFrom(this.current, fadeSeconds, false);
    this.current = next;
  }

  /** Turns the animal about the vertical axis so its front faces `target`. */
  faceTowards(target: Vector3): void {
    const p = this.root.position;
    this.turnGoal = null;
    this.setHeading(Math.atan2(target.x - p.x, target.z - p.z));
  }

  /** Turns on the spot towards `target` at MOVE.turnRate while standing; a new path cancels the turn. */
  turnTowards(target: Vector3): void {
    const p = this.root.position;
    this.turnGoal = Math.atan2(target.x - p.x, target.z - p.z);
  }

  setHeading(heading: number): void {
    this.heading = heading;
    this.root.rotation.set(0, heading, 0);
  }

  /** Stands at `position` without a path. */
  placeAt(position: Vector3): void {
    this.root.position.copy(position);
    this.path = null;
    this.turnGoal = null;
  }

  /** Back to full opacity, any fade cancelled. */
  show(): void {
    this.fadeLeft = 0;
    this.setOpacity(1);
  }

  /**
   * Walks along `path` (its first point is where the walk starts) at `speed` m/s with `role`'s clip,
   * the clip rate scaled to ground speed against `clipSpeed`, the speed the clip shows at rate 1.
   */
  follow(path: readonly FloorPoint[], speed: number, role: AnimationRole, clipSpeed: number): void {
    this.path = path.map((p) => ({ x: p.x, z: p.z }));
    this.turnGoal = null;
    this.next = 1;
    this.speed = speed;
    this.clipRate = Math.min(MOVE.clipRateMax, Math.max(MOVE.clipRateMin, speed / clipSpeed));
    this.play(role, this.clipRate);
    if (this.next >= this.path.length) this.path = null;
  }

  /** The remaining path from the current position, or null when standing. */
  remainingPath(): FloorPoint[] | null {
    if (!this.path) return null;
    const p = this.root.position;
    return [{ x: p.x, z: p.z }, ...this.path.slice(this.next)];
  }

  isMoving(): boolean {
    return this.path !== null;
  }

  /** Stops walking where it stands. */
  stop(): void {
    this.path = null;
  }

  setOpacity(opacity: number): void {
    for (const m of this.materials) m.opacity = opacity;
    this.shadow.uniforms.opacity!.value = SHADOW.opacity * opacity;
    this.root.visible = opacity > 0;
  }

  /** Fades to invisible over `seconds`. */
  fadeOut(seconds: number): void {
    this.fadeFrom = this.materials[0]?.opacity ?? 1;
    this.fadeSeconds = seconds;
    this.fadeLeft = seconds;
  }

  /** Moves, fades and animates; outside the camera's view (`onScreen` false) the clips advance in steps of MOVE.offscreenAnimationStep. */
  update(dt: number, onScreen = true): void {
    if (this.path) this.walk(dt);
    else if (this.turnGoal !== null) this.turn(dt);
    if (this.fadeLeft > 0) {
      this.fadeLeft = Math.max(0, this.fadeLeft - dt);
      this.setOpacity((this.fadeFrom * this.fadeLeft) / this.fadeSeconds);
    }
    this.pendingAnimation += dt;
    if (!onScreen && this.pendingAnimation < MOVE.offscreenAnimationStep) return;
    this.mixer.update(this.pendingAnimation);
    this.pendingAnimation = 0;
  }

  private turn(dt: number): void {
    const error = wrapAngle(this.turnGoal! - this.heading);
    const step = MOVE.turnRate * dt;
    if (Math.abs(error) <= step) {
      this.setHeading(this.turnGoal!);
      this.turnGoal = null;
    } else {
      this.setHeading(wrapAngle(this.heading + Math.sign(error) * step));
    }
  }

  private walk(dt: number): void {
    const path = this.path!;
    const p = this.root.position;
    let target = path[this.next]!;
    const wanted = Math.atan2(target.x - p.x, target.z - p.z);
    const error = wrapAngle(wanted - this.heading);
    const turn = MOVE.turnRate * dt;
    this.setHeading(wrapAngle(this.heading + Math.max(-turn, Math.min(turn, error))));
    const share = Math.max(MOVE.cornerSpeedShare, 1 - ((1 - MOVE.cornerSpeedShare) * Math.abs(error)) / (Math.PI / 2));
    if (this.current) this.current.timeScale = this.clipRate * share;
    let step = this.speed * share * dt;
    while (step > 0) {
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > step) {
        p.x += (dx / d) * step;
        p.z += (dz / d) * step;
        return;
      }
      p.x = target.x;
      p.z = target.z;
      step -= d;
      if (++this.next >= path.length) {
        this.path = null;
        return;
      }
      target = path[this.next]!;
    }
  }
}
