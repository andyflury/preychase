import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** Loads a meshopt-compressed GLB. */
export function loadModel(url: string | URL): Promise<GLTF> {
  return loader.loadAsync(String(url));
}
