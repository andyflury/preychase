import { Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { DEBUG, DEPTH } from '../tuning.ts';
import type { DepthOcclusion } from '../world/world.ts';
import { DEPTH_UV_GLSL, occlusionUniforms } from './occlusionMaterial.ts';

/**
 * A full-view quad showing the depth map in false colour, mapped to the view like occluded materials map it:
 * red (DEBUG.depthOverlayNear and nearer) through yellow, green and cyan to blue (DEBUG.depthOverlayFar and farther);
 * no data magenta. Draws over everything; add it to the scene to show it.
 */
export function createDepthOverlay(occlusion: DepthOcclusion): Mesh {
  const material = new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: occlusionUniforms(occlusion),
    vertexShader: /* glsl */ `
      varying vec2 vNdc;
      void main() {
        vNdc = position.xy;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${DEPTH_UV_GLSL}
      varying vec2 vNdc;
      void main() {
        if (!occlusionValid) discard;
        float d = texture2D(occlusionDepth, occlusionDepthUv(vNdc)).r;
        if (d > ${DEPTH.maxMeters.toFixed(3)}) {
          gl_FragColor = vec4(1.0, 0.0, 1.0, ${DEBUG.depthOverlayOpacity.toFixed(3)});
          return;
        }
        float t = clamp(log(d / ${DEBUG.depthOverlayNear.toFixed(3)}) / ${Math.log(DEBUG.depthOverlayFar / DEBUG.depthOverlayNear).toFixed(5)}, 0.0, 1.0);
        vec3 rgb = clamp(abs(mod(t * 4.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
        gl_FragColor = vec4(rgb, ${DEBUG.depthOverlayOpacity.toFixed(3)});
      }`,
  });
  const overlay = new Mesh(new PlaneGeometry(2, 2), material);
  overlay.name = 'depth-overlay';
  overlay.frustumCulled = false;
  overlay.renderOrder = Number.MAX_SAFE_INTEGER;
  return overlay;
}
