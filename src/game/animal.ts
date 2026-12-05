import { AnimationMixer, Box3, Group, LoopOnce, LoopRepeat, Mesh, Vector3, type AnimationAction, type Material, type ShaderMaterial } from 'three';
import type { AnimalDef, AnimationRole } from '../data/animals.ts';
import { loadModel } from '../render/models.ts';
import { applyOcclusion } from '../render/occlusionMaterial.ts';
import { createContactShadow } from '../render/shadows.ts';
import { MOVE, SHADOW } from '../tuning.ts';
import type { DepthOcclusion } from '../world/world.ts';
import type { FloorPoint } from './floorMap.ts';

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

  private constructor(def: AnimalDef, mixer: AnimationMixer, actions: Map<AnimationRole, AnimationAction>, materials: Material[], shadow: ShaderMaterial, width: number, length: number) {
    this.def = def;
    this.mixer = mixer;
    this.actions = actions;
    this.materials = materials;
    this.shadow = shadow;
    this.width = width;
    this.length = length;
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
      actions.set(role, mixer.clipAction(clip));
    }

    const centre = box.getCenter(new Vector3()).multiplyScalar(scale);
    const shadow = createContactShadow(size.x * scale, size.z * scale, occlusion);
    shadow.position.x = centre.x;
    shadow.position.z = centre.z;
    const animal = new Animal(def, mixer, actions, materials, shadow.material as ShaderMaterial, size.x * scale, size.z * scale);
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
    this.setHeading(Math.atan2(target.x - p.x, target.z - p.z));
  }

  setHeading(heading: number): void {
    this.heading = heading;
    this.root.rotation.set(0, heading, 0);
  }

  /** Stands at `position` without a path. */
  placeAt(position: Vector3): void {
    this.root.position.copy(position);
    this.path = null;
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

  update(dt: number): void {
    if (this.path) this.walk(dt);
    if (this.fadeLeft > 0) {
      this.fadeLeft = Math.max(0, this.fadeLeft - dt);
      this.setOpacity((this.fadeFrom * this.fadeLeft) / this.fadeSeconds);
    }
    this.mixer.update(dt);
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
