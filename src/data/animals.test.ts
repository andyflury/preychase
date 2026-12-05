import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { ANIMALS } from './animals.ts';

const publicDir = fileURLToPath(new URL('../../public/', import.meta.url));

async function clipNames(path: string): Promise<string[]> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(path);
  return doc.getRoot().listAnimations().map((a) => a.getName());
}

describe('animal manifest', () => {
  it('has unique ids', () => {
    expect(new Set(ANIMALS.map((a) => a.id)).size).toBe(ANIMALS.length);
  });

  for (const animal of ANIMALS) {
    describe(animal.id, () => {
      const model = publicDir + animal.model;

      it('has its model file', () => {
        expect(existsSync(model), animal.model).toBe(true);
      });

      it('has a positive height and clip speeds', () => {
        expect(animal.heightM).toBeGreaterThan(0);
        expect(animal.clipSpeeds.walk).toBeGreaterThan(0);
        expect(animal.clipSpeeds.run).toBeGreaterThan(animal.clipSpeeds.walk);
      });

      it('maps only clips the model has, never attack or death', async () => {
        const clips = await clipNames(model);
        for (const [role, clip] of Object.entries(animal.animations)) {
          expect(clips, `${role} → ${clip}`).toContain(clip);
          expect(clip, role).not.toMatch(/attack|death/i);
        }
      });
    });
  }
});
