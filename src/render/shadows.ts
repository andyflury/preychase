import { Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { SHADOW } from '../tuning.ts';
import type { DepthOcclusion } from '../world/world.ts';
import { applyOcclusion } from './occlusionMaterial.ts';

const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

function createMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { opacity: { value: SHADOW.opacity }, core: { value: SHADOW.core } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float opacity;
      uniform float core;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float a = 1.0 - smoothstep(core, 1.0, d);
        gl_FragColor = vec4(0.0, 0.0, 0.0, opacity * a * a);
      }`,
  });
}

/** Soft elliptical blob shadow lying on the floor (local y = SHADOW.lift), sized to a footprint in metres and hidden by real depth. */
export function createContactShadow(width: number, length: number, occlusion: DepthOcclusion): Mesh {
  const material = createMaterial();
  applyOcclusion(material, occlusion);
  const shadow = new Mesh(geometry, material);
  shadow.name = 'contact-shadow';
  shadow.scale.set(width * SHADOW.footprintScale, 1, length * SHADOW.footprintScale);
  shadow.position.y = SHADOW.lift;
  shadow.renderOrder = -1;
  return shadow;
}
