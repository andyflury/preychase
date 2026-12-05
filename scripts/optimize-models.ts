import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Box3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder as ThreeMeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** Builds public/models/<id>.glb from the Ultimate Animated Animals pack in assets-src/. */

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const zip = join(root, 'assets-src', 'ultimate-animated-animals.zip');
const zipDir = 'Ultimate Animated Animals - July 2021/glTF';
const extractDir = join(root, 'assets-src', '.extract-animals');
const outDir = join(root, 'public', 'models');

/** Pack model name → game model id. */
const ANIMALS: Record<string, string> = {
  ShibaInu: 'shiba',
  Husky: 'husky',
  Fox: 'fox',
  Deer: 'deer',
  Stag: 'stag',
  Alpaca: 'alpaca',
  Donkey: 'donkey',
  Wolf: 'wolf',
  Horse: 'horse',
  Horse_White: 'horse_white',
};

/** Clips the game never plays; they are left out of the GLBs. */
const FORBIDDEN_CLIP = /attack|death/i;

/** Largest texture edge in pixels the game ships. */
const MAX_TEXTURE_SIZE = 1024;

function triangleCount(doc: Document): number {
  let triangles = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue;
      const indices = prim.getIndices();
      const count = indices ? indices.getCount() : (prim.getAttribute('POSITION')?.getCount() ?? 0);
      triangles += count / 3;
    }
  }
  return triangles;
}

function checkTextures(doc: Document, name: string): void {
  for (const texture of doc.getRoot().listTextures()) {
    const size = texture.getSize();
    if (size && Math.max(size[0], size[1]) > MAX_TEXTURE_SIZE) {
      throw new Error(`${name}: texture ${texture.getName() || texture.getURI()} is ${size[0]}×${size[1]}, above ${MAX_TEXTURE_SIZE} px`);
    }
  }
}

function dropForbiddenClips(doc: Document): void {
  for (const animation of doc.getRoot().listAnimations()) {
    if (FORBIDDEN_CLIP.test(animation.getName())) animation.dispose();
  }
}

/** Height of the skinned rest pose, as three.js sees it, in model units. */
async function restHeight(glb: Uint8Array): Promise<number> {
  const loader = new GLTFLoader().setMeshoptDecoder(ThreeMeshoptDecoder);
  const buffer = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer;
  const gltf = await loader.parseAsync(buffer, '');
  gltf.scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(gltf.scene);
  return box.max.y - box.min.y;
}

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

rmSync(extractDir, { recursive: true, force: true });
mkdirSync(extractDir, { recursive: true });
mkdirSync(outDir, { recursive: true });
execFileSync('unzip', ['-q', '-o', '-j', zip, ...Object.keys(ANIMALS).map((name) => `${zipDir}/${name}.gltf`), '-d', extractDir], {
  stdio: 'inherit',
});

const rows: string[][] = [];
try {
  for (const [name, id] of Object.entries(ANIMALS)) {
    const doc = await io.read(join(extractDir, `${name}.gltf`));
    checkTextures(doc, name);
    dropForbiddenClips(doc);
    await doc.transform(dedup(), prune(), resample(), weld(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
    const glb = await io.writeBinary(doc);
    writeFileSync(join(outDir, `${id}.glb`), glb);
    const clips = doc.getRoot().listAnimations().map((a) => a.getName());
    rows.push([id, String(triangleCount(doc)), (await restHeight(glb)).toFixed(3), `${Math.round(glb.byteLength / 1024)} KB`, clips.join(', ')]);
  }
} finally {
  rmSync(extractDir, { recursive: true, force: true });
}

const header = ['id', 'triangles', 'height (units)', 'size', 'clips'];
const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => (i < 4 ? r[i]!.length : 0))));
const fmt = (r: string[]) => r.map((c, i) => (i < 4 ? c.padEnd(widths[i]!) : c)).join('  ');
console.log(fmt(header));
for (const row of rows) console.log(fmt(row));
