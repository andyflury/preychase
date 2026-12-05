import data from './animals.json';

export type AnimationRole = 'idle' | 'idle2' | 'sniff' | 'eat' | 'walk' | 'run' | 'hop' | 'happy';
export type Habitat = 'indoor' | 'garden';

/** One animal of `animals.json`. Paths are relative to the site root. */
export interface AnimalDef {
  id: string;
  nameDe: string;
  habitat: Habitat[];
  model: string;
  /** Height of the animal's bounding box in the rest pose, metres; the model is scaled to it. */
  heightM: number;
  /** Clip name in the model for each role. */
  animations: Record<AnimationRole, string>;
  /** Ground speed in metres per second that the walk and run clips show at playback rate 1, at heightM. */
  clipSpeeds: { walk: number; run: number };
  sounds: string[];
  behaviour: {
    skittish: boolean;
    /** Metres per second. */
    walkSpeed: number;
    runSpeed: number;
    /** Metres. */
    fleeDistance: number;
    escapeSeconds: number;
  };
  points: number;
  /** Voice line ids. */
  voice: { caught: string; escaped: string; facts: string[] };
  credits: string;
  rarity: 'common' | 'rare';
  movement: 'ground';
}

export const ANIMALS: readonly AnimalDef[] = data as AnimalDef[];

export function animalById(id: string): AnimalDef {
  const animal = ANIMALS.find((a) => a.id === id);
  if (!animal) throw new Error(`Unknown animal: ${id}`);
  return animal;
}
