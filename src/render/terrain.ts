import * as THREE from 'three';
import { CONFIG } from '../config';
import { MIRROR_SPREAD, MIRROR_WIDTH } from '../sim/world';
import { clamp, lerp, makeRandom } from '../sim/math';
import { createCraters } from '../sim/spawner';
import { fbm, noise2, noise3 } from './noise';
import { LOOKS, type PlanetId } from './planets';
import { outside, RX, RZ, STRETCH } from './space';

interface Pit {
  x: number;
  z: number;
  r: number;
  depth: number;
  rim: number;
}

/** Норы под стеной, из которых вылезают монстры */
export const BURROW_RADIUS = 1.2;
export const BURROW_DEPTH = 3.4;
export const BURROWS = createCraters().map((c) => {
  const d = CONFIG.arena.radius - 1.25;
  return { x: c.nx * d, z: c.nz * d * STRETCH };
});

/** Ближайшая нора к точке */
export function nearestBurrow(x: number, z: number): { x: number; z: number } {
  return BURROWS.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b));
}

const CELL = 6;
const key = (i: number, j: number) => (i + 500) * 1000 + (j + 500);
const smooth = THREE.MathUtils.smoothstep;

/**
 * За стеной земля загибается вниз, как у маленькой планеты: сильнее всего вдали,
 * поэтому в верхних углах кадра видно небо даже с игровой камеры.
 */
function bend(x: number, z: number): { drop: number; k: number } {
  const s = outside(x, z) - 1.4;
  if (s <= 0) return { drop: 0, k: 0 };
  const r = 11; // со всех сторон одинаково: камера ходит вокруг
  const e = Math.min(s, r * 0.985);
  return { drop: r - Math.sqrt(r * r - e * e) + (s - e) * 6, k: s / r };
}

interface Spot {
  h: number;
  /** 1 - свежий светлый вал, -1 - тёмное дно */
  tone: number;
  glow: number;
}

/** Рельеф одной планеты */
export class Ground {
  private readonly grid = new Map<number, Pit[]>();
  private geometry: THREE.BufferGeometry | null = null;

  constructor(readonly id: PlanetId) {
    const r = makeRandom(4242 + id.length * 97 + id.charCodeAt(1) * 31);
    const many = { moon: 1, venus: 0.05, mars: 0.28, iapetus: 1.15, mercury: 1.5, io: 0.22, europa: 0.06, miranda: 0.5, triton: 0.2, pluto: 0.45, jungle: 0.08, abyss: 0.3 }[id];
    const pits: Pit[] = [];
    const near = (p: { x: number; z: number; r: number }) =>
      BURROWS.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < BURROW_RADIUS * 1.7 + p.r) ||
      pits.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < (q.r + p.r) * (p.r > 0.7 ? 1.1 : 0.8));
    for (let i = 0; i < 260 * many; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * (RX - 1);
      const p = { x: Math.cos(a) * d, z: Math.sin(a) * d * STRETCH, r: 0.25 + r() ** 3 * 1.7 };
      if (Math.hypot(p.x, p.z) < 2.6 + p.r || near(p)) continue;
      pits.push({ ...p, depth: p.r * 0.3, rim: p.r * 0.09 });
    }
    for (let i = 0; i < 230 * many; i++) {
      const a = r() * Math.PI * 2;
      const d = 1.5 + r() ** 1.4 * 18;
      const p = { x: Math.cos(a) * (RX + d), z: Math.sin(a) * (RZ + d), r: 0.4 + r() ** 3 * 3.6 };
      if (outside(p.x, p.z) < p.r * 1.2 + 1.5 || near(p)) continue;
      pits.push({ ...p, depth: p.r * 0.34, rim: p.r * 0.14 });
    }
    for (const p of pits) {
      const e = p.r * 2.2;
      for (let i = Math.floor((p.x - e) / CELL); i <= Math.floor((p.x + e) / CELL); i++)
        for (let j = Math.floor((p.z - e) / CELL); j <= Math.floor((p.z + e) / CELL); j++) {
          const k = key(i, j);
          (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(p);
        }
    }
  }

  /** Высота, по которой ходят: над норами считается, что монстр перешагивает яму */
  height(x: number, z: number): number {
    return this.sample(x, z, false).h;
  }

  private sample(x: number, z: number, holes: boolean): Spot {
    const out = Math.max(outside(x, z), 0);
    let h = fbm(x * 0.16, z * 0.16, 4) * 0.14 + fbm(x * 0.9 + 40, z * 0.9, 2) * 0.025;
    let tone = 0;
    let glow = 0;
    // За стеной холмы и скалы: на краю планеты они видны силуэтом
    const wild = clamp((out - 1.6) / 4, 0, 1);
    if (wild > 0) {
      const ridge = 1 - Math.abs(fbm(x * 0.13 + 9, z * 0.13 + 3, 4)) * 2.2;
      const tall = { moon: 1.9, venus: 1.5, mars: 2.5, iapetus: 2.6, mercury: 2, io: 2.2, europa: 1.2, miranda: 4.2, triton: 1.4, pluto: 3, jungle: 1.6, abyss: 4 }[this.id];
      h += wild * (fbm(x * 0.2 + 5, z * 0.2, 3) * 0.7 + Math.max(0, ridge - 0.25) * tall);
    }
    if (this.id === 'mars') {
      // Песчаная рябь и дюны
      const w = fbm(x * 0.12 + 30, z * 0.12, 2);
      const sand = smooth(fbm(x * 0.1 + 60, z * 0.1 + 8, 3), -0.25, 0.25);
      const ripple = Math.sin((x * 0.5 + z * 0.86) * 5.2 + w * 9);
      h += ripple * 0.035 * sand;
      tone += ripple * 0.1 * sand + (sand - 0.5) * 0.5;
    } else if (this.id === 'europa' || this.id === 'triton' || this.id === 'miranda') {
      // Лёд: длинные трещины и гряды
      for (let i = 0; i < 4; i++) {
        const a = i * 0.83 + (this.id === 'miranda' ? 0.2 : 0);
        const v = x * Math.cos(a) + z * Math.sin(a) + fbm(x * 0.12 + i * 9, z * 0.12, 3) * 3.4;
        const e = Math.abs(((v / 5.2) % 1 + 1) % 1 - 0.5) * 5.2;
        const crack = Math.exp(-((e / 0.16) ** 2));
        h += Math.exp(-((e / 0.42) ** 2)) * 0.12 - crack * 0.2;
        tone -= crack * (this.id === 'europa' ? 2.4 : 1);
      }
      if (this.id === 'triton') tone += (noise2(x * 1.6, z * 1.6) - 0.5) * 1.2;
    } else if (this.id === 'io') {
      const v = fbm(x * 0.2 + 3, z * 0.2 + 8, 4);
      h += v * 0.18;
      tone += v * 1.6;
      glow = smooth(v, 0.34, 0.5) * 0.8;
    } else if (this.id === 'jungle' || this.id === 'abyss') {
      const v = Math.abs(fbm(x * 0.24 + 7, z * 0.24 + 2, 3));
      h += v * 0.24;
      tone += v * 1.4 - 0.4;
      glow = (1 - smooth(v, 0.0, 0.05)) * (this.id === 'abyss' ? 1 : 0.8);
    } else if (this.id === 'venus') {
      // Потрескавшиеся базальтовые плиты, в трещинах местами лава
      const u = x * 0.42 + fbm(x * 0.5, z * 0.5, 2) * 0.35;
      const v = z * 0.42 + fbm(x * 0.5 + 9, z * 0.5, 2) * 0.35;
      let d1 = 9, d2 = 9, id = 0;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const cx = Math.floor(u) + i, cy = Math.floor(v) + j;
          const a = noise2(cx * 7.31 + 0.5, cy * 3.77 + 0.5);
          const b = noise2(cx * 2.17 + 50.5, cy * 9.13 + 0.5);
          const d = Math.hypot(cx + a - u, cy + b - v);
          if (d < d1) { d2 = d1; d1 = d; id = a; } else if (d < d2) d2 = d;
        }
      const edge = d2 - d1;
      h += (id - 0.5) * 0.12 - (1 - smooth(edge, 0.02, 0.13)) * 0.17;
      tone += (id - 0.5) * 0.7 - (1 - smooth(edge, 0, 0.1)) * 0.8;
      glow = (1 - smooth(edge, 0.01, 0.075)) * smooth(fbm(x * 0.13 + 3, z * 0.13 + 70, 3), 0.02, 0.3);
    }
    for (const p of this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const q = 1.7 / Math.sqrt(p.r);
      const wob = 1 + (noise2(x * q + p.x, z * q + p.z) - 0.5) * 0.16;
      const d = Math.hypot(x - p.x, z - p.z) / (p.r * wob);
      if (d > 2.2) continue;
      if (d < 1) {
        const bowl = (1 - d * d) ** 1.25;
        h -= bowl * p.depth;
        tone -= bowl * 0.75;
      }
      const rim = Math.exp(-(((d - 1.02) / (d < 1 ? 0.14 : 0.32)) ** 2));
      h += rim * p.rim;
      tone += rim * 0.45 + (d > 1 ? (2.2 - d) * 0.09 * noise2(Math.atan2(z - p.z, x - p.x) * 5 + p.x, p.z) : 0);
    }
    if (out < 2 && Math.hypot(x, z / STRETCH) > RX - 5)
      for (const b of BURROWS) {
        const dist = Math.hypot(x - b.x, z - b.z);
        if (dist > BURROW_RADIUS * 2.6) continue;
        const d = dist / (BURROW_RADIUS * (1 + (noise2(x * 2.1 + b.x, z * 2.1 + b.z) - 0.5) * 0.26));
        // Свежая выброшенная земля комьями вокруг ямы
        const heap = Math.exp(-(((d - 1.22) / 0.34) ** 2)) * (d > 1 ? 1 : 0.4);
        h += heap * (0.2 + noise2(x * 3.7, z * 3.7) * 0.36);
        tone += heap * (noise2(x * 5, z * 5 + 4) - 0.75) * 0.9;
        if (d < 1) {
          const shaft = smooth(1 - d, 0, 0.2);
          if (holes) h -= shaft * BURROW_DEPTH;
          tone -= shaft * 6;
          glow = 0;
        }
      }
    return { h: h - bend(x, z).drop, tone, glow };
  }

  /** Цвет грунта в точке */
  private paint(x: number, z: number, tone: number): [number, number, number] {
    const fine = fbm(x * 0.5, z * 0.5 + 60, 2) * 0.04;
    const big = fbm(x * 0.05 + 70, z * 0.05 + 20, 3);
    if (this.id === 'moon') {
      const v = clamp(0.33 + big * 0.06 + tone * 0.13 + fine, 0.004, 0.7);
      const warm = fbm(x * 0.08 + 200, z * 0.08, 2) * 0.05;
      return [v * (1 + warm), v, v * (1.03 - warm)];
    }
    if (this.id === 'venus') {
      const v = clamp(0.3 + big * 0.1 + tone * 0.1 + fine, 0.004, 0.6);
      return [v * 1.15, v * 0.66, v * 0.4];
    }
    if (this.id === 'mars') {
      const basalt = smooth(fbm(x * 0.09 + 11, z * 0.09 + 90, 3), 0.12, 0.45);
      const v = clamp(0.4 + big * 0.1 + tone * 0.1 + fine, 0.004, 0.7) * (1 - basalt * 0.5);
      return [v * 1.18, v * lerp(0.5, 0.62, basalt), v * lerp(0.27, 0.48, basalt)];
    }
    const v = clamp(0.36 + big * 0.1 + tone * 0.1 + fine, 0.004, 0.75);
    const m = fbm(x * 0.11 + 31, z * 0.11 + 5, 4);
    const two = (a: number[], b: number[], k: number): [number, number, number] => {
      const q = v * 2.1;
      return [lerp(a[0], b[0], k) * q, lerp(a[1], b[1], k) * q, lerp(a[2], b[2], k) * q];
    };
    if (this.id === 'mercury') return two([0.42, 0.37, 0.31], [0.56, 0.46, 0.33], smooth(m, -0.2, 0.3));
    if (this.id === 'io') return two([0.75, 0.62, 0.16], [0.72, 0.26, 0.06], smooth(m, 0, 0.3));
    if (this.id === 'europa') {
      const k = clamp(-tone * 0.5, 0, 1);
      return [lerp(0.62, 0.42, k) * v * 2.3, lerp(0.76, 0.2, k) * v * 2.3, lerp(0.88, 0.12, k) * v * 2.3];
    }
    if (this.id === 'miranda') return two([0.34, 0.47, 0.5], [0.52, 0.62, 0.6], smooth(m, -0.1, 0.1));
    if (this.id === 'triton') return two([0.72, 0.48, 0.56], [0.36, 0.44, 0.62], smooth(m, -0.12, 0.2));
    if (this.id === 'pluto') {
      // Светлое сердце на рыжей равнине
      const hx = x / 8.5, hz = -(z + 1) / 8.5;
      const f = (hx * hx + hz * hz - 0.75) ** 3 - hx * hx * hz ** 3 * 1.3;
      return two([0.46, 0.27, 0.16], [0.78, 0.7, 0.62], 1 - smooth(f + m * 0.12, -0.06, 0.06));
    }
    if (this.id === 'jungle') return two([0.1, 0.34, 0.3], [0.36, 0.16, 0.5], smooth(m, -0.15, 0.2));
    if (this.id === 'abyss') return two([0.16, 0.1, 0.24], [0.34, 0.2, 0.36], smooth(m, -0.2, 0.3));
    // Япет: одна половина из светлого льда, другая тёмная, как сажа
    const edge = x * 0.5 + z * 0.62 + fbm(x * 0.17 + 4, z * 0.17, 5) * 9;
    const dark = smooth(edge + tone * 1.2, -0.7, 0.7);
    const ice = clamp(0.5 + tone * 0.13 + fine, 0.004, 0.72);
    const soot = clamp(0.1 + tone * 0.05 + fine * 0.6, 0.004, 0.3);
    return [lerp(ice * 0.95, soot * 1.2, dark), lerp(ice, soot * 0.92, dark), lerp(ice * 1.1, soot * 0.75, dark)];
  }

  /** Считает сетку частями, чтобы можно было готовить планету в фоне, не роняя кадры */
  *build(): Generator<void, void> {
    if (this.geometry) return;
    const xs = gridLines(RX + 2, 0.15, 58);
    const zs = gridLines(RZ + 2, 0.15, 62);
    const w = xs.length;
    const n = w * zs.length;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const glow = new Float32Array(n);
    let k = 0;
    for (const z of zs) {
      for (const x of xs) {
        const s = this.sample(x, z, true);
        pos[k] = x;
        pos[k + 1] = s.h;
        pos[k + 2] = z;
        col.set(this.paint(x, z, s.tone), k);
        glow[k / 3] = s.glow;
        k += 3;
      }
      yield;
    }
    for (let j = 0; j < zs.length; j++) {
      for (let i = 0; i < w; i++) {
        const l = Math.max(0, i - 1), r = Math.min(w - 1, i + 1);
        const u = Math.max(0, j - 1), d = Math.min(zs.length - 1, j + 1);
        const hx = (pos[(j * w + r) * 3 + 1] - pos[(j * w + l) * 3 + 1]) / (xs[r] - xs[l]);
        const hz = (pos[(d * w + i) * 3 + 1] - pos[(u * w + i) * 3 + 1]) / (zs[d] - zs[u]);
        const len = Math.hypot(hx, 1, hz);
        const q = (j * w + i) * 3;
        nor[q] = -hx / len;
        nor[q + 1] = 1 / len;
        nor[q + 2] = -hz / len;
      }
      if (j % 8 === 0) yield;
    }
    const idx = new Uint32Array((w - 1) * (zs.length - 1) * 6);
    let q = 0;
    for (let j = 0; j < zs.length - 1; j++)
      for (let i = 0; i < w - 1; i++) {
        const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
        // Диагональ чередуем, чтобы на склонах не было видно «гребёнки»
        if ((i + j) & 1) idx.set([a, c, b, b, c, d], q);
        else idx.set([a, c, d, a, d, b], q);
        q += 6;
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geometry = geo;
  }

  get ready(): boolean {
    return this.geometry !== null;
  }

  /** Готовая сетка; если фон не успел, досчитывает сразу */
  mesh(): THREE.BufferGeometry {
    for (const _ of this.build());
    return this.geometry!;
  }
}

const grounds = new Map<PlanetId, Ground>();
export function groundOf(id: PlanetId): Ground {
  return grounds.get(id) ?? grounds.set(id, new Ground(id)).get(id)!;
}
let current = groundOf('moon');
export function useGround(id: PlanetId): Ground {
  return (current = groundOf(id));
}

/** Высота грунта на текущей планете */
export function groundHeight(x: number, z: number): number {
  return current.height(x, z);
}

/** Линии сетки: частые на площадке, к горизонту всё реже */
function gridLines(half: number, step: number, far: number): number[] {
  const n = Math.ceil(half / step);
  const side: number[] = [];
  for (let i = 0; i <= n; i++) side.push(i * step);
  let s = step;
  let p = n * step;
  while (p < far) {
    s *= 1.055;
    p += s;
    side.push(p);
  }
  return [...side.slice(1).reverse().map((v) => -v), ...side];
}

/** Общие для грунта, камней и существ параметры планеты */
export const planetUniforms = {
  uHaze: { value: new THREE.Vector4() },
  uClock: { value: 0 },
  /** Цвет свечения трещин и насколько блестит грунт */
  uLava: { value: new THREE.Vector4(1.5, 0.34, 0.04, 0.96) },
  /** Второй луч за спиной: направление, половина угла, сила */
  /** Где стоит человек с фонарём */
  uMe: { value: new THREE.Vector2() },
  uBack: { value: new THREE.Vector4(1, 0, 0.15, 0) },
  /** Карточка «Зеркало»: точка на стене и два направления, w у второго - сила */
  uMirA: { value: new THREE.Vector4(0, 0, 1, 0) },
  uMirB: { value: new THREE.Vector4(1, 0, 0, 0) },
};

/** Свет заднего луча на поверхности в точке p */
export const BACK_BEAM = /* glsl */ `
  uniform vec4 uBack, uMirA, uMirB;
  uniform vec2 uMe;
  float mirBeam(vec2 q, vec2 dir) {
    float along = dot(q, dir);
    float w = ${MIRROR_WIDTH.toFixed(2)} + along * ${MIRROR_SPREAD.toFixed(3)};
    return step(0.0, along) * (1.0 - smoothstep(${(CONFIG.tricks.mirrorReach * 0.6).toFixed(1)}, ${CONFIG.tricks.mirrorReach.toFixed(1)}, along)) * (1.0 - smoothstep(w * 0.8, w, abs(q.x * dir.y - q.y * dir.x)));
  }
  float mirrored(vec3 p) {
    if (uMirB.w <= 0.0 || length(p.xz) > ${CONFIG.arena.radius.toFixed(1)}) return 0.0;
    vec2 q = p.xz - uMirA.xy;
    return uMirB.w * (mirBeam(q, uMirA.zw) + mirBeam(q, uMirB.xy));
  }
  float backBeam(vec3 p) {
    float extra = mirrored(p);
    if (uBack.w <= 0.0) return extra;
    vec2 q = p.xz - uMe;
    float d = max(dot(q, uBack.xy), 0.001);
    float a = atan(abs(q.y * uBack.x - q.x * uBack.y), d);
    return extra + uBack.w * step(0.6, d) * step(length(vec2(p.x, p.z / ${STRETCH.toFixed(4)})), ${CONFIG.arena.radius.toFixed(1)}) * (1.0 - smoothstep(uBack.z - 0.03, uBack.z + 0.01, a));
  }`;

export function createTerrain(detail: THREE.Texture, layer: THREE.Texture, layerSize: THREE.Vector2): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  mat.defines = { ...mat.defines, BEAM_GROUND: '' };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, planetUniforms);
    s.uniforms.uDetail = { value: detail };
    s.uniforms.uLayer = { value: layer };
    s.uniforms.uLayerSize = { value: layerSize };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround; attribute float aGlow; varying float vLava;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position; vLava = aGlow;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vGround; varying float vLava;
        uniform vec4 uHaze, uLava; uniform float uClock;
        ${BACK_BEAM}
        uniform sampler2D uDetail, uLayer;
        uniform vec2 uLayerSize;
        vec4 gFine, gCoarse, gLayer;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // Два масштаба под разными углами: повторов текстуры не видно
        gFine = texture2D(uDetail, vGround.xz * 0.21);
        gCoarse = texture2D(uDetail, mat2(0.80, 0.60, -0.60, 0.80) * vGround.xz * 0.067 + 0.37);
        diffuseColor.rgb *= 0.55 + 0.55 * gFine.b + 0.45 * gCoarse.b;
        // Слой поверх грунта: слизь (rgb) и тени под ногами (a)
        vec2 luv = vGround.xz / uLayerSize + 0.5;
        gLayer = all(lessThan(abs(luv - 0.5), vec2(0.5))) ? texture2D(uLayer, luv) : vec4(0.0);
        float slime = clamp(max(gLayer.r, max(gLayer.g, gLayer.b)) * 1.6, 0.0, 1.0);
        diffuseColor.rgb *= 1.0 - 0.72 * clamp(gLayer.a, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, gLayer.rgb * 0.5, slime * 0.8);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(uLava.w, 0.28, slime);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        vec2 slope = (gFine.rg - 0.5) * 1.5 + (gCoarse.rg - 0.5) * 1.1;
        slope *= 1.0 - 0.6 * slime;
        normal = normalize(normal + (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += gLayer.rgb * 0.62;
        // Лава в трещинах медленно «дышит»
        float heat = vLava * (0.55 + 0.45 * sin(uClock * 1.1 + vGround.x * 0.7 + vGround.z * 0.9)) * (0.4 + gFine.b);
        totalEmissiveRadiance += uLava.rgb * heat;
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * backBeam(vGround) * (0.5 + gFine.b);`,
      )
      .replace(
        '#include <opaque_fragment>',
        '#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze.rgb, uHaze.a * smoothstep(-0.2, -5.0, vGround.y) * step(15.2, length(vGround.xz)));',
      );
  };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Ставит предмет на склон за стеной: основанием к грунту */
export function placeOnGround(o: THREE.Object3D, x: number, z: number, yaw: number, scale: number): void {
  const e = 0.8;
  const up = new THREE.Vector3(
    groundHeight(x - e, z) - groundHeight(x + e, z), 2 * e, groundHeight(x, z - e) - groundHeight(x, z + e),
  ).normalize();
  o.position.set(x, groundHeight(x, z) - 0.12, z);
  o.quaternion
    .setFromUnitVectors(new THREE.Vector3(0, 1, 0), up)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  o.scale.setScalar(scale);
}

/** Камни: неправильные глыбы, внутри площадки мелкие, снаружи любые */
let rockShapes: THREE.BufferGeometry[] | null = null;
function shapesOfRocks(): THREE.BufferGeometry[] {
  return (rockShapes ??= [0, 1, 2, 3].map((n) => {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const p = geo.getAttribute('position');
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      // Сколы: срезаем шар несколькими плоскостями
      let s = 1;
      for (let f = 0; f < 9; f++) {
        const a = f * 2.4 + n * 1.3;
        const ny = Math.sin(f * 1.7 + n);
        const nr = Math.sqrt(1 - ny * ny);
        const dot = x * Math.cos(a) * nr + y * ny + z * Math.sin(a) * nr;
        if (dot > 0) s = Math.min(s, (0.68 + ((f * 0.37 + n * 0.21) % 0.25)) / dot);
      }
      s *= 0.94 + noise3(x * 3 + n * 9, y * 3, z * 3) * 0.16;
      p.setXYZ(i, x * s, y * s * 0.8, z * s);
      const v = 0.22 + noise3(x * 5, y * 5 + n, z * 5) * 0.16 + Math.max(0, y) * 0.07;
      col.set([v * 1.02, v, v * 0.99], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return geo;
  }));
}

export function createRocks(id: PlanetId): THREE.Group {
  const g = new THREE.Group();
  const rnd = makeRandom(77);
  const shapes = shapesOfRocks();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: ['iapetus', 'europa', 'triton'].includes(id) ? 0.3 : 0.92,
    color: new THREE.Color(...LOOKS[id].rock),
  });
  const places: THREE.Matrix4[][] = shapes.map(() => []);
  const put = (x: number, z: number, size: number) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, groundHeight(x, z) + size * 0.18, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 0.7, rnd() * 6.3, rnd() * 0.7)),
      new THREE.Vector3(size * (0.8 + rnd() * 0.5), size * (0.7 + rnd() * 0.5), size * (0.8 + rnd() * 0.5)),
    );
    places[Math.floor(rnd() * shapes.length)].push(m);
  };
  const many = id === 'mars' ? 1.7 : id === 'europa' || id === 'jungle' ? 0.4 : 0.85;
  for (let i = 0; i < 90 * many; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 2 + Math.sqrt(rnd()) * (RX - 5);
    put(Math.cos(a) * d, Math.sin(a) * d * STRETCH, 0.05 + rnd() ** 3 * 0.2);
  }
  // Комья земли вокруг нор
  for (const b of BURROWS)
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2;
      const d = BURROW_RADIUS * (1.2 + rnd() * 0.8);
      const x = b.x + Math.cos(a) * d;
      const z = b.z + Math.sin(a) * d;
      if (outside(x, z) < -0.2) put(x, z, 0.08 + rnd() ** 2 * 0.2);
    }
  for (let i = 0; i < 330 * many; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 1.9 + rnd() ** 1.6 * 13;
    const x = Math.cos(a) * (RX + d);
    const z = Math.sin(a) * (RZ + d);
    if (bend(x, z).k < 0.9) put(x, z, Math.min(d * 0.3, 0.12 + rnd() ** 3 * 1.3));
  }
  places.forEach((list, i) => {
    const mesh = new THREE.InstancedMesh(shapes[i], mat, list.length);
    list.forEach((m, j) => mesh.setMatrixAt(j, m));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    g.add(mesh);
  });
  return g;
}
