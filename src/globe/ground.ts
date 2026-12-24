import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRandom } from '../sim/math';
import { noise3 } from '../render/noise';
import { createLander, createRover } from '../render/models';
import { BURROW_R, type Globe, LEVEL, R } from './moon';
import { placeAt, placeOn } from './place';
import { fading } from './fade';
import { buildFlora } from './flora';
import type { Shape } from './planets';
import { add, anyTangent, cross, mul, type V, unit, v3 } from './vec';

/** Клеток на сторону куба, из которого надувается шар */
const SIDE = 184;

/** Сетка планеты: шесть граней куба, натянутых на шар */
export function buildGlobe(globe: Globe): THREE.BufferGeometry {
  const w = SIDE + 1;
  const e = SIDE + 3; // по ряду за краем грани, чтобы нормали сошлись без шва
  const n = w * w * 6;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const glow = new Float32Array(n);
  const idx = new Uint32Array(SIDE * SIDE * 36);
  const P = new Float32Array(e * e * 3);
  let at = 0;
  let q = 0;
  for (let face = 0; face < 6; face++) {
    const s = face & 1 ? -1 : 1;
    const base = at / 3;
    const inner: { i: number; n: V; tone: number; glow: number }[] = [];
    for (let j = 0; j < e; j++)
      for (let i = 0; i < e; i++) {
        const a = Math.tan((((i - 1) / SIDE) * 2 - 1) * (Math.PI / 4));
        const b = Math.tan((((j - 1) / SIDE) * 2 - 1) * (Math.PI / 4));
        const d = unit(face < 2 ? v3(s, b, -a * s) : face < 4 ? v3(a, s, -b * s) : v3(a * s, b, s));
        const t = globe.surface(d);
        const r = R + t.h;
        P.set([d.x * r, d.y * r, d.z * r], (j * e + i) * 3);
        if (i > 0 && j > 0 && i < e - 1 && j < e - 1) inner.push({ i: j * e + i, n: d, tone: t.tone, glow: t.glow });
      }
    for (const c of inner) {
      const k = c.i * 3;
      const A = v3(P[k + 3] - P[k - 3], P[k + 4] - P[k - 2], P[k + 5] - P[k - 1]);
      const u = e * 3;
      const B = v3(P[k + u] - P[k - u], P[k + u + 1] - P[k - u + 1], P[k + u + 2] - P[k - u + 2]);
      const m = unit(cross(A, B));
      pos.set([P[k], P[k + 1], P[k + 2]], at);
      nor.set([m.x, m.y, m.z], at);
      col.set(globe.shade(c.n, c.tone), at);
      glow[at / 3] = c.glow;
      at += 3;
    }
    for (let j = 0; j < SIDE; j++)
      for (let i = 0; i < SIDE; i++) {
        const a = base + j * w + i;
        const [b, c, d] = [a + 1, a + w, a + w + 1];
        idx.set((i + j) & 1 ? [a, b, c, b, d, c] : [a, d, c, a, b, d], q);
        q += 6;
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
  g.setIndex(new THREE.BufferAttribute(idx.subarray(0, q), 1));
  return g;
}

/** Грунт: рельеф из текстуры ложится с трёх сторон, поэтому на шаре нет ни швов, ни полюсов */
/** Краски и свечение планеты: меняются при перелёте */
export const groundUniforms = {
  uClock: { value: 0 },
  uCrack: { value: new THREE.Vector3() },
  uBurrow: { value: new THREE.Vector3() },
  uRough: { value: 0.96 },
};

export function globeMaterial(detail: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  mat.defines = { ...mat.defines, BEAM_GROUND: '' };
  mat.onBeforeCompile = (s) => {
    s.uniforms.uDetail = { value: detail };
    Object.assign(s.uniforms, groundUniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP, vN0; attribute float aGlow; varying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN0 = normalize(position); vGlow = aGlow;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vP, vN0; varying float vGlow; uniform sampler2D uDetail; uniform float uClock, uRough; uniform vec3 uCrack, uBurrow;
        // Возвращает наклон (xyz) и яркость (w)
        vec4 rough(float k, vec3 w) {
          vec4 a = texture2D(uDetail, vP.zy * k), b = texture2D(uDetail, vP.xz * k + 0.31), c = texture2D(uDetail, vP.xy * k + 0.67);
          vec3 s = vec3(0.0, a.g - 0.5, a.r - 0.5) * w.x + vec3(b.r - 0.5, 0.0, b.g - 0.5) * w.y + vec3(c.r - 0.5, c.g - 0.5, 0.0) * w.z;
          return vec4(s, a.b * w.x + b.b * w.y + c.b * w.z);
        }
        vec4 gFine, gCoarse;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 tri = pow(abs(normalize(vN0)), vec3(5.0)); tri /= tri.x + tri.y + tri.z;
        gFine = rough(0.21, tri); gCoarse = rough(0.067, tri);
        diffuseColor.rgb *= 0.55 + 0.55 * gFine.w + 0.45 * gCoarse.w;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = uRough * (0.8 + 0.4 * gFine.w);')
      .replace(
        '#include <normal_fragment_maps>',
        'normal = normalize(normal + (viewMatrix * vec4(gFine.xyz * 1.5 + gCoarse.xyz * 1.1, 0.0)).xyz);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += uBurrow * max(-vGlow, 0.0) * (0.75 + 0.25 * sin(uClock * 2.0 + vP.x));
        totalEmissiveRadiance += uCrack * max(vGlow, 0.0) * (0.55 + 0.45 * sin(uClock * 1.1 + vP.x * 0.7 + vP.z * 0.9)) * (0.4 + gFine.w);`,
      );
  };
  return mat;
}

/** Валун. После лепки приводится к высоте 1 над грунтом и радиусу 1, чтобы размер задавался точно */
function boulder(seed: number, shape: Shape): THREE.BufferGeometry {
  const rnd = makeRandom(seed + shape.length * 7 + shape.charCodeAt(0));
  const ico = new THREE.IcosahedronGeometry(1, 9);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const g = mergeVertices(ico, 1e-4);
  const p = g.getAttribute('position');
  // Сколы: у окатанных их почти нет, у колотых много, но без острых вершин
  const cuts = Array.from({ length: { round: 2, flat: 7, block: 10, tall: 5 }[shape] }, () => {
    const t = rnd() * 6.28;
    const y = shape === 'flat' ? rnd() * 0.5 - 0.2 : rnd() * 1.3 - 0.3;
    const deep = { round: 0.9, flat: 0.76, block: 0.66, tall: 0.8 }[shape];
    return { n: new THREE.Vector3(Math.cos(t), y, Math.sin(t)).normalize(), d: deep + rnd() * 0.14 };
  });
  // Верх плоский у плит и слегка срезан у колотых
  if (shape === 'flat') cuts.push({ n: new THREE.Vector3(rnd() * 0.16 - 0.08, 1, rnd() * 0.16 - 0.08).normalize(), d: 0.5 });
  if (shape === 'block') cuts.push({ n: new THREE.Vector3(rnd() * 0.6 - 0.3, 1, rnd() * 0.6 - 0.3).normalize(), d: 0.7 });
  const lump = { round: 0.5, flat: 0.3, block: 0.22, tall: 0.42 }[shape];
  const v = new THREE.Vector3();
  const s = seed * 0.37;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Мягкий минимум: кромки сколов скруглены
    let sum = 1;
    for (const c of cuts) {
      const q = v.dot(c.n);
      if (q > 0.05) sum += (q / c.d) ** 18;
    }
    const k = sum ** (-1 / 18) * (1 + (noise3(v.x * 1.5 + s, v.y * 1.5 + 9, v.z * 1.5) - 0.5) * lump + (noise3(v.x * 6 + s, v.y * 6, v.z * 6) - 0.5) * 0.08 + (noise3(v.x * 15, v.y * 15 + s, v.z * 15) - 0.5) * 0.035);
    v.multiplyScalar(k);
    if (shape === 'tall') v.x += v.y * 0.12;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Почти половина камня уходит в грунт: из земли он выходит самой широкой частью
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const floor = box.min.y + (box.max.y - box.min.y) * { round: 0.42, flat: 0.5, block: 0.42, tall: 0.34 }[shape];
  const wide = (box.max.x - box.min.x + box.max.z - box.min.z) / 4;
  const [cx, cz] = [(box.max.x + box.min.x) / 2, (box.max.z + box.min.z) / 2];
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [(p.getX(i) - cx) / wide, (p.getY(i) - floor) / (box.max.y - floor), (p.getZ(i) - cz) / wide];
    p.setXYZ(i, x, y, z);
    const t = 0.23 + noise3(x * 2 + s, y * 3, z * 2) * 0.1 + noise3(x * 10, y * 10, z * 10 + s) * 0.06 + Math.max(0, y) * 0.06 - Math.max(0, 0.3 - y) * 0.16;
    col.set([t, t, t * 1.05], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export const lakeUniforms = { uClock: groundUniforms.uClock, uSun: { value: new THREE.Vector3() }, uSky: { value: new THREE.Vector3() }, uDay: { value: 1 } };

/** Озёра: вода с рябью и бликами, лава с тёмной коркой или светящееся болото */
function buildLakes(globe: Globe): THREE.Group {
  const g = new THREE.Group();
  const kind = globe.info.land.liquid!;
  const mat = new THREE.ShaderMaterial({
    transparent: kind !== 'lava',
    side: THREE.DoubleSide,
    uniforms: { ...lakeUniforms, uLakes: { value: globe.lakes.map((l) => new THREE.Vector3(l.n.x, l.n.y, l.n.z)) } },
    defines: { KIND: { water: 0, lava: 1, slime: 2 }[kind], LAKES: globe.lakes.length },
    vertexShader: /* glsl */ `attribute float aDeep, aOwn; varying float vDeep; varying vec3 vW, vN; flat varying int vOwn;
      void main() { vDeep = aDeep; vOwn = int(aOwn + 0.5); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(position); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `varying float vDeep; varying vec3 vW, vN; flat varying int vOwn; uniform float uClock, uDay; uniform vec3 uSun, uSky; uniform vec3 uLakes[LAKES];
      float h(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float wave(vec3 p) { return n(p * 1.6 + uClock * 0.5) * 0.6 + n(p * 3.7 - uClock * 0.8) * 0.3 + n(p * 8.0 + uClock * 1.3) * 0.13; }
      void main() {
        if (vDeep < 0.0) discard;
        // Где два озера сливаются, каждую точку рисует только ближнее
        float mine = dot(vN, uLakes[vOwn]);
        for (int i = 0; i < LAKES; i++) if (dot(vN, uLakes[i]) > mine + 1e-6) discard;
        vec3 up = normalize(vN), eye = normalize(cameraPosition - vW);
        #if KIND == 1
          float crust = n(vW * 0.7 + vec3(uClock * 0.05)) * 0.6 + n(vW * 1.9 - uClock * 0.07) * 0.4;
          float hot = pow(1.0 - abs(crust - 0.5) * 2.0, 5.0) + 0.25 * smoothstep(0.35, 0.0, vDeep);
          gl_FragColor = vec4(mix(vec3(0.10, 0.02, 0.01), vec3(1.9, 0.46, 0.05), clamp(hot * 0.95, 0.0, 1.0)) + vec3(0.16, 0.02, 0.0), 1.0);
        #else
          float e = 0.12, w0 = wave(vW); vec3 g = vec3(wave(vW + vec3(e, 0, 0)), wave(vW + vec3(0, e, 0)), wave(vW + vec3(0, 0, e))) - w0; g -= up * dot(g, up);
          vec3 nn = normalize(up - g * 1.1);
          float day = uDay * smoothstep(-0.12, 0.3, dot(up, uSun)), depth = smoothstep(0.0, 1.7, vDeep);
          #if KIND == 0
            vec3 body = mix(vec3(0.10, 0.62, 0.72), vec3(0.015, 0.20, 0.52), depth);
          #else
            vec3 body = mix(vec3(0.15, 0.95, 0.65), vec3(0.10, 0.25, 0.55), depth);
          #endif
          float f = 0.04 + 0.7 * pow(1.0 - max(dot(nn, eye), 0.0), 4.0);
          vec3 c = body * (0.16 + 0.95 * day) + uSky * f * (0.25 + 0.9 * day);
          float spark = pow(max(dot(reflect(-uSun, nn), eye), 0.0), 140.0);
          c += vec3(1.0, 0.92, 0.75) * spark * 3.5 * day;
          // Солнечная сетка на мелководье и пена у берега
          c += vec3(0.35, 0.55, 0.5) * pow(1.0 - abs(n(vW * 2.6 + uClock * 0.45) - 0.5) * 2.0, 9.0) * pow(1.0 - depth, 2.0) * (0.05 + 0.22 * day);
          float foam = smoothstep(0.16, 0.02, vDeep + sin(uClock * 1.4 + vW.x * 1.3 + vW.z) * 0.035) * (0.5 + 0.5 * n(vW * 6.0));
          c = mix(c, vec3(0.8, 0.92, 0.95) * (0.2 + 0.8 * day), foam * 0.75);
          #if KIND == 2
            c += vec3(0.1, 0.9, 0.5) * (0.18 + 0.35 * pow(n(vW * 1.3 - uClock * 0.2), 3.0));
          #endif
          gl_FragColor = vec4(c, mix(0.55, 0.93, depth) + foam * 0.3 + f * 0.3);
        #endif
      }`,
  });
  const reach = Math.max(...globe.lakes.map((l) => l.r)) * 1.6 + 2;
  for (const [own, l] of globe.lakes.entries()) {
    const e = anyTangent(l.n);
    const f = cross(e, l.n);
    const [rings, parts] = [34, 84];
    const pos: number[] = [];
    const deep: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= rings; i++)
      for (let j = 0; j <= parts; j++) {
        const a = (j / parts) * Math.PI * 2;
        const d = (reach * (i / rings)) / R;
        const n = unit(add(mul(l.n, Math.cos(d)), add(mul(e, Math.cos(a)), f, Math.sin(a)), Math.sin(d)));
        const r = R + LEVEL;
        pos.push(n.x * r, n.y * r, n.z * r);
        const pit = globe.burrows.some((o) => (o.n.x - n.x) ** 2 + (o.n.y - n.y) ** 2 + (o.n.z - n.z) ** 2 < 0.012);
        deep.push(LEVEL - (pit ? globe.relief(n) : globe.surface(n).h));
        if (i < rings && j < parts) {
          const q = i * (parts + 1) + j;
          idx.push(q, q + 1, q + parts + 1, q + 1, q + parts + 2, q + parts + 1);
        }
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aDeep', new THREE.Float32BufferAttribute(deep, 1));
    geo.setAttribute('aOwn', new THREE.Float32BufferAttribute(deep.map(() => own), 1));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 1;
    g.add(m);
  }
  return g;
}

/** Скала: несколько сколотых глыб, прижатых друг к другу. Радиус у земли около единицы */
function cliff(seed: number): THREE.BufferGeometry {
  const rnd = makeRandom(seed);
  const pos: number[] = [];
  const col: number[] = [];
  const blocks = 4 + Math.floor(rnd() * 2);
  for (let b = 0; b < blocks; b++) {
    const main = b === 0;
    const a = b * 2.2 + rnd();
    const off = main ? 0 : 0.45 + rnd() * 0.18;
    const wide = main ? 0.95 : 0.45 + rnd() * 0.22;
    const tall = main ? 1.45 + rnd() * 0.4 : 0.6 + rnd() * 0.6;
    const cuts = Array.from({ length: 11 }, () => {
      const t = rnd() * 6.28;
      const y = rnd() * 1.5 - 0.35;
      return { n: new THREE.Vector3(Math.cos(t), y, Math.sin(t)).normalize(), d: 0.6 + rnd() * 0.26 };
    });
    const g = new THREE.IcosahedronGeometry(1, 11);
    const p = g.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      let k = 1;
      for (const c of cuts) {
        const q = v.dot(c.n);
        if (q > 0) k = Math.min(k, c.d / q);
      }
      v.multiplyScalar(k * (0.95 + (noise3(v.x * 5 + b * 9, v.y * 5, v.z * 5 + seed) - 0.5) * 0.12));
      const y = v.y * tall + tall * 0.35;
      const lean = 0.04;
      const [x, z] = [v.x * wide + Math.cos(a) * off + y * lean, v.z * wide + Math.sin(a) * off];
      pos.push(x, y, z);
      const layer = noise3(x * 1.5, y * 6, z * 1.5) * 0.09;
      const s = 0.22 + layer + noise3(x * 9, y * 9, z * 9) * 0.05 + Math.max(0, v.y) * 0.07 - Math.max(0, 0.5 - y) * 0.1;
      col.push(s, s, s * 1.06);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Валуны, скалы, посадочный модуль и луноход */
export function buildScenery(globe: Globe): THREE.Group {
  const g = new THREE.Group();
  const rnd = makeRandom(globe.seed + 7);
  const stick = (o: THREE.Object3D, n: V, yaw: number, lift: number, size: number | THREE.Vector3) => {
    const e = anyTangent(n);
    const d = add(mul(e, Math.cos(yaw)), cross(e, n), Math.sin(yaw));
    const m = placeAt(n, d, R + globe.relief(n) + lift);
    if (typeof size === 'number') m.scale(new THREE.Vector3(size, size, size));
    else m.scale(size);
    m.decompose(o.position, o.quaternion, o.scale);
    g.add(o);
  };
  const { look, id } = globe.info;
  const icy = look.rough < 0.65;
  const stoneMat = fading(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: icy ? 0.28 : 0.95, color: new THREE.Color(...look.rock) }));
  // Крутые скалы
  globe.rocks.forEach((r, i) => {
    const m = new THREE.Mesh(cliff(globe.seed + i * 17), stoneMat);
    m.castShadow = m.receiveShadow = true;
    stick(m, r.n, rnd() * 6, -0.3, r.r);
  });
  // Валуны: форм дюжина, а размеры и пропорции у каждого свои
  const forms = Object.fromEntries((['round', 'flat', 'block', 'tall'] as const).map((k) => [k, [0, 1, 2].map((i) => boulder(globe.seed + 500 + i * 31, k))])) as Record<Shape, THREE.BufferGeometry[]>;
  globe.boulders.forEach((o, i) => {
    const m = new THREE.Mesh(forms[o.shape][i % 3], stoneMat);
    m.castShadow = m.receiveShadow = true;
    const long = 1 + (rnd() - 0.5) * 0.36;
    const e = anyTangent(o.n);
    const yaw = rnd() * 6;
    placeOn(globe, o.n, add(mul(e, Math.cos(yaw)), cross(e, o.n), Math.sin(yaw)), 0, 0.85).scale(new THREE.Vector3(o.r * long, o.h, o.r / long)).decompose(m.position, m.quaternion, m.scale);
    g.add(m);
  });
  // Мелкие камни россыпью
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 - 0.28 * Math.abs(Math.sin(x * 3.1 + 1) * Math.cos(y * 2.7) + Math.sin(z * 3.7) * 0.5);
    p.setXYZ(i, x * k, y * k * 0.8, z * k);
  }
  geo.computeVertexNormals();
  const count = id === 'earth' || id === 'jungle' ? 420 : id === 'mars' ? 2200 : 1500;
  const stones = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: new THREE.Color(...look.rock).multiplyScalar(0.27), roughness: icy ? 0.3 : 0.95 }), count);
  const [q, s] = [new THREE.Matrix4(), new THREE.Matrix4()];
  for (let i = 0; i < count; i++) {
    let n: V;
    if (i < globe.burrows.length * 9) {
      // Комья земли вокруг нор
      const b = globe.burrows[i % globe.burrows.length].n;
      const e = anyTangent(b);
      const a = rnd() * 6.28;
      const d = (BURROW_R * (1.2 + rnd() * 0.8)) / R;
      n = unit(add(b, add(mul(e, Math.cos(a)), cross(e, b), Math.sin(a)), d));
    } else {
      const y = rnd() * 2 - 1;
      const a = rnd() * 6.28;
      n = v3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
    }
    const size = 0.06 + rnd() ** 4 * 0.34;
    placeAt(n, anyTangent(n), R + globe.surface(n).h + size * 0.2, q);
    s.makeRotationFromEuler(new THREE.Euler(rnd(), rnd() * 6, rnd())).scale(new THREE.Vector3(size * (0.8 + rnd() * 0.5), size, size));
    stones.setMatrixAt(i, q.multiply(s));
  }
  stones.castShadow = stones.receiveShadow = true;
  stones.frustumCulled = false;
  g.add(stones);
  if (id === 'moon') {
    stick(createLander(), globe.wrecks[0].n, rnd() * 6, -0.1, 0.8);
    stick(createRover(), globe.wrecks[1].n, rnd() * 6, -0.05, 0.8);
  }
  if (globe.lakes.length) g.add(buildLakes(globe));
  g.add(buildFlora(globe));
  return g;
}
