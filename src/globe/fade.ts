import type * as THREE from 'three';
import { Vector3 } from 'three';

/** Всё, что заслоняет астронавта от камеры, тает вокруг него */
export const fadeUniforms = { uHero: { value: new Vector3() }, uSee: { value: 0 } };
export function fading<T extends THREE.Material>(mat: T): T {
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    before.call(mat, s, r);
    Object.assign(s.uniforms, fadeUniforms);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHero; uniform float uSee;')
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `#include <clipping_planes_fragment>
        {
          // Луч зрения от камеры к астронавту: рядом с ним точки пропускаем через одну
          vec3 h = (viewMatrix * vec4(uHero, 1.0)).xyz, p = -vViewPosition; float along = dot(p, h) / dot(h, h);
          float near = length(p - h * along) / 2.3;
          vec2 c = mod(floor(gl_FragCoord.xy), 4.0);
          float order = fract((c.x * 5.0 + c.y * 7.0 + c.x * c.y * 3.0) / 16.0 + 0.03);
          if (along < 0.95 && order < uSee * 0.85 * (1.0 - smoothstep(0.55, 1.0, near))) discard;
        }`,
      );
  };
  return mat;
}

