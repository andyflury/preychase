import { Vector2, type IUniform, type Material, type Matrix4 } from 'three';
import { OCCLUSION } from '../tuning.ts';
import type { DepthOcclusion } from '../world/world.ts';

/** Uniforms of DEPTH_UV_GLSL, sharing `occlusion`'s uniform objects. */
export function occlusionUniforms(occlusion: DepthOcclusion): Record<string, IUniform> {
  return { occlusionDepth: occlusion.map, occlusionUvFromView: occlusion.uvFromView, occlusionValid: occlusion.valid };
}

/** GLSL: the depth map's uniforms and the texture coordinate of an NDC position (x right, y up) through normalized view coordinates. */
export const DEPTH_UV_GLSL = /* glsl */ `
uniform sampler2D occlusionDepth;
uniform mat4 occlusionUvFromView;
uniform bool occlusionValid;
vec2 occlusionDepthUv(vec2 ndc) {
  vec2 view = vec2(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  return (occlusionUvFromView * vec4(view, 0.0, 1.0)).xy;
}
`;

const f = (n: number) => n.toFixed(5);

/**
 * GLSL: alpha of a fragment against the real depth, averaged over four samples OCCLUSION.sampleSpread texels around it.
 * vOcclusionClip is the interpolated clip-space position; its w is the fragment's planar view depth.
 */
const ALPHA_GLSL = /* glsl */ `
${DEPTH_UV_GLSL}
varying vec4 vOcclusionClip;
float occlusionTap(vec2 uv, float depth) {
  float start = texture2D(occlusionDepth, uv).r + ${f(OCCLUSION.bias)};
  return 1.0 - smoothstep(start, start + ${f(OCCLUSION.fadeBand)}, depth);
}
float occlusionAlpha() {
  if (!occlusionValid) return 1.0;
  vec2 uv = occlusionDepthUv(vOcclusionClip.xy / vOcclusionClip.w);
  vec2 o = ${f(OCCLUSION.sampleSpread)} / vec2(textureSize(occlusionDepth, 0));
  float depth = vOcclusionClip.w;
  return 0.25 * (occlusionTap(uv + vec2(-o.x, -o.y), depth) + occlusionTap(uv + vec2(o.x, -o.y), depth)
    + occlusionTap(uv + vec2(-o.x, o.y), depth) + occlusionTap(uv + vec2(o.x, o.y), depth));
}
`;

/** Normalized view coordinates (origin top left, y down) of an NDC position (x right, y up). The CPU twin of DEPTH_UV_GLSL's first step. */
export function normViewFromNdc(ndcX: number, ndcY: number, target = new Vector2()): Vector2 {
  return target.set(ndcX * 0.5 + 0.5, 0.5 - ndcY * 0.5);
}

/** Depth texture coordinate of an NDC position. The CPU twin of occlusionDepthUv. */
export function depthUvFromNdc(ndcX: number, ndcY: number, uvFromView: Matrix4, target = new Vector2()): Vector2 {
  const v = normViewFromNdc(ndcX, ndcY, target);
  const e = uvFromView.elements;
  return target.set(e[0]! * v.x + e[4]! * v.y + e[12]!, e[1]! * v.x + e[5]! * v.y + e[13]!);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Alpha of a fragment at planar depth `fragDepth` against one real depth sample. The CPU twin of occlusionTap. */
export function occlusionTap(fragDepth: number, realDepth: number): number {
  const start = realDepth + OCCLUSION.bias;
  return 1 - smoothstep(start, start + OCCLUSION.fadeBand, fragDepth);
}

/** Alpha of a fragment against its four real depth samples. The CPU twin of occlusionAlpha. */
export function occlusionAlpha(fragDepth: number, samples: readonly [number, number, number, number], valid = true): number {
  if (!valid) return 1;
  return 0.25 * samples.reduce((sum, real) => sum + occlusionTap(fragDepth, real), 0);
}

const patched = new WeakSet<Material>();

/**
 * Fades `material` where real depth from `occlusion` is nearer than the fragment. Works on built-in, skinned and shader materials
 * rendered by a perspective camera. Makes the material transparent; depthWrite stays as it is. Patching twice does nothing.
 */
export function applyOcclusion(material: Material, occlusion: DepthOcclusion): void {
  if (patched.has(material)) return;
  patched.add(material);
  material.transparent = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, occlusionUniforms(occlusion));
    const vs = shader.vertexShader;
    const vEnd = vs.lastIndexOf('}');
    shader.vertexShader = 'varying vec4 vOcclusionClip;\n' + vs.slice(0, vEnd) + '  vOcclusionClip = gl_Position;\n}' + vs.slice(vEnd + 1);
    const fs = shader.fragmentShader;
    const main = fs.indexOf('void main');
    const fEnd = fs.lastIndexOf('}');
    shader.fragmentShader =
      fs.slice(0, main) +
      ALPHA_GLSL +
      fs.slice(main, fEnd) +
      `  float occlusion = occlusionAlpha();
  gl_FragColor.a *= occlusion;
  #ifdef PREMULTIPLIED_ALPHA
    gl_FragColor.rgb *= occlusion;
  #endif
}` +
      fs.slice(fEnd + 1);
  };
  material.customProgramCacheKey = () => 'depth-occlusion';
  material.needsUpdate = true;
}
