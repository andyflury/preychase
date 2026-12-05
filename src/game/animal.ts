import { AnimationMixer, Box3, Group, Mesh, Vector3, type AnimationAction } from 'three';
import type { AnimalDef, AnimationRole } from '../data/animals.ts';
import { loadModel } from '../render/models.ts';
import { applyOcclusion } from '../render/occlusionMaterial.ts';
import { createContactShadow } from '../render/shadows.ts';
import type { DepthOcclusion } from '../world/world.ts';

/** One animal in the world: its model scaled to real size, its animation and its contact shadow, both hidden by real depth. root sits on the floor. */
export class Animal {
  readonly def: AnimalDef;
  readonly root = new Group();
  private readonly mixer: AnimationMixer;
  private readonly actions: Map<AnimationRole, AnimationAction>;
  private current: AnimationAction | null = null;

  private constructor(def: AnimalDef, mixer: AnimationMixer, actions: Map<AnimationRole, AnimationAction>) {
    this.def = def;
    this.mixer = mixer;
    this.actions = actions;
  }

  /** Loads the animal's model from `assetRoot`, sizes it to the manifest height and lets `occlusion` hide it. */
  static async load(def: AnimalDef, assetRoot: URL, occlusion: DepthOcclusion): Promise<Animal> {
    const gltf = await loadModel(new URL(def.model, assetRoot));
    const model = gltf.scene;
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      for (const material of [object.material].flat()) applyOcclusion(material, occlusion);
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

    const animal = new Animal(def, mixer, actions);
    animal.root.name = def.id;
    animal.root.add(model);
    const centre = box.getCenter(new Vector3()).multiplyScalar(scale);
    const shadow = createContactShadow(size.x * scale, size.z * scale, occlusion);
    shadow.position.x = centre.x;
    shadow.position.z = centre.z;
    animal.root.add(shadow);
    return animal;
  }

  /** Plays a role's clip in a loop, cross-fading from the current one. */
  play(role: AnimationRole, fadeSeconds = 0.3): void {
    const next = this.actions.get(role);
    if (!next || next === this.current) return;
    next.reset().play();
    if (this.current) next.crossFadeFrom(this.current, fadeSeconds, false);
    this.current = next;
  }

  /** Turns the animal about the vertical axis so its front faces `target`. */
  faceTowards(target: Vector3): void {
    const p = this.root.position;
    this.root.rotation.set(0, Math.atan2(target.x - p.x, target.z - p.z), 0);
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }
}
