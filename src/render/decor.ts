import { noise3 } from './noise';
import * as THREE from 'three';
import { CONFIG } from '../config';
import { makeRandom } from '../sim/math';
import { PLANETS } from '../levels';
import { LOOKS, type PlanetId } from './planets';
import { groundHeight, placeOnGround, planetUniforms } from './terrain';

type Part = [THREE.BufferGeometry, number, number];

/** Собирает раскрашенные части в одну сетку; третье число - свечение */
function build(parts: Part[], rough = 0.5): THREE.Mesh {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const glow: number[] = [];
  for (const [raw, color, g] of parts) {
    const q = raw.index ? raw.toNonIndexed() : raw;
    q.computeVertexNormals();
    pos.push(...q.getAttribute('position').array);
    nor.push(...q.getAttribute('normal').array);
    const c = new THREE.Color(color);
    for (let i = 0; i < q.getAttribute('position').count; i++) {
      col.push(c.r, c.g, c.b);
      glow.push(g);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

const mushroom = (cap: number, h: number): Part[] => {
  const p: Part[] = [
    [new THREE.CylinderGeometry(h * 0.07, h * 0.12, h, 10).translate(0, h / 2, 0), 0xe8dcff, 0.12],
    [new THREE.SphereGeometry(h * 0.42, 22, 10, 0, 6.29, 0, 1.6).scale(1, 0.72, 1).translate(0, h * 0.9, 0), cap, 0.3],
    [new THREE.CircleGeometry(h * 0.42, 22).rotateX(Math.PI / 2).translate(0, h * 0.9, 0), 0x7affd8, 0.9],
  ];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const t = 0.35 + (i % 3) * 0.36;
    p.push([new THREE.SphereGeometry(h * 0.05, 8, 6).translate(Math.cos(a) * Math.sin(t) * h * 0.42, h * 0.9 + Math.cos(t) * h * 0.302, Math.sin(a) * Math.sin(t) * h * 0.42), 0xfff6a0, 1.6]);
  }
  return p;
};

const spires = (body: number, tip: number, sharp: number, seed: number): Part[] => {
  const r = makeRandom(seed);
  const p: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const h = 1.3 + r() * 3;
    const a = i * 2.1;
    const d = i ? 0.6 + r() * 0.6 : 0;
    const g = new THREE.ConeGeometry(0.28 + r() * 0.25, h, sharp).translate(0, h / 2 - 0.2, 0).rotateZ((r() - 0.5) * 0.6).rotateY(a).translate(Math.cos(a) * d, 0, Math.sin(a) * d);
    p.push([g, i % 2 ? body : tip, i % 2 ? 0.05 : 0.7]);
  }
  return p;
};

const volcano = (): Part[] => [
  [new THREE.LatheGeometry([[2.6, -0.4], [1.5, 0.7], [0.9, 1.9], [0.62, 2.5], [0.4, 2.2]].map(([x, y]) => new THREE.Vector2(x, y)), 18), 0x8a5a24, 0],
  [new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2).translate(0, 2.3, 0), 0xff7a1a, 3],
  [new THREE.TorusGeometry(0.6, 0.1, 6, 18).rotateX(Math.PI / 2).translate(0, 2.48, 0), 0xffb02a, 1.6],
];

const rocket = (): Part[] => [
  [new THREE.LatheGeometry([[0.01, 5], [0.5, 4.1], [0.78, 2.9], [0.72, 1.4], [0.45, 0.7], [0.01, 0.7]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 24), 0xf2f4ff, 0.05],
  [new THREE.ConeGeometry(0.52, 1.0, 24).translate(0, 4.58, 0), 0xff3a3a, 0.15],
  [new THREE.TorusGeometry(0.3, 0.07, 8, 20).rotateY(Math.PI / 2).translate(0.74, 3.2, 0), 0xffb02a, 0.3],
  [new THREE.SphereGeometry(0.28, 14, 10).scale(0.4, 1, 1).translate(0.7, 3.2, 0), 0x6affff, 1.4],
  ...[0, 1, 2].map((i): Part => [new THREE.BoxGeometry(0.9, 1.5, 0.1).translate(0.8, 0.75, 0).rotateY(i * 2.094 + 0.5), 0xff3a3a, 0.15]),
];

/** Украшения вокруг площадки: у каждой планеты свои */
export function createDecor(id: PlanetId): THREE.Group {
  const g = new THREE.Group();
  const rnd = makeRandom(id.charCodeAt(0) * 91 + id.length * 7);
  const kinds: Partial<Record<PlanetId, () => THREE.Mesh[]>> = {
    jungle: () => [build(mushroom(0xff4a9a, 4.4)), build(mushroom(0x7a4aff, 3)), build(mushroom(0xffa02a, 1.8))],
    abyss: () => [build(spires(0x3a2050, 0xff6ae0, 5, 3), 0.2), build(spires(0x2c1a48, 0xffa04a, 4, 8), 0.2)],
    mercury: () => [build(spires(0x8a7458, 0xc8a878, 6, 5), 0.9)],
    io: () => [build(volcano()), build(spires(0xc8a030, 0xffe04a, 6, 12), 0.8)],
    europa: () => [build(spires(0xa8dcff, 0x6ac8ff, 6, 21), 0.08), build(spires(0xe0f4ff, 0x9ae8ff, 5, 4), 0.08)],
    miranda: () => [build(spires(0x8adcd8, 0x4affe0, 5, 31), 0.1)],
    triton: () => [build(spires(0xffc8e8, 0x8a9cff, 6, 41), 0.1), build(volcano().map(([a, c, e]): Part => [a, c === 0x8a5a24 ? 0xd8b8e8 : 0x9ad8ff, e]))],
    pluto: () => [build(spires(0xe8c8a8, 0xffe8d0, 5, 51), 0.5)],
    moon: () => [build(rocket(), 0.3)],
  };
  const models = kinds[id]?.() ?? [];
  const n = id === 'moon' ? 1 : id === 'jungle' ? 30 : 15;
  if (models.length)
    for (let i = 0; i < n; i++) {
      const m = models[i % models.length];
      const o = new THREE.Mesh(m.geometry, m.material);
      o.castShadow = o.receiveShadow = true;
      const a = id === 'moon' ? -1.1 : ((i + rnd() * 0.7) / n) * Math.PI * 2;
      placeOnGround(o, Math.cos(a) * (18 + rnd() * 5), Math.sin(a) * (18 + rnd() * 5), rnd() * 6.28, id === 'moon' ? 1 : 0.55 + rnd() * 0.7);
      g.add(o);
    }
  if (PLANETS.find((p) => p.id === id)!.hazards.includes('volcano')) {
    const m = createMountain(LOOKS[id].rock);
    const [x, z] = [Math.cos(VOLCANO.angle) * VOLCANO.distance, Math.sin(VOLCANO.angle) * VOLCANO.distance];
    m.position.set(x, groundHeight(x, z) - 1.6, z);
    g.add(m);
  }
  // Две горы на горизонте: у каждой планеты своя пара, своего цвета и своей формы
  const seed = Object.keys(LOOKS).indexOf(id);
  const volcanic = PLANETS.find((p) => p.id === id)!.hazards.includes('volcano');
  const twist = Math.sin(seed * 2.3) * 5;
  peak((volcanic ? -124 : -113) + twist, 26.5, 5.4 + (seed % 3) * 0.6, 13, seed * 3 + 1);
  peak(volcanic ? -101 + twist * 0.4 : -84 + twist, 28.5, 4.4 + (seed % 2) * 0.8, 13, seed * 3 + 2);
  function peak(degrees: number, distance: number, top: number, width: number, shape: number): void {
    const a = (degrees * Math.PI) / 180;
    const [x, z] = [Math.cos(a) * distance, Math.sin(a) * distance];
    // Планетка маленькая и круто закругляется: высоту считаем от поля, а не от подножия
    const base = groundHeight(x, z) - 1.4;
    const m = createPeak(LOOKS[id].rock, CAPS[id], (top - base) * 1.25, width, shape);
    m.position.set(x, base, z);
    g.add(m);
  }
  return g;
}

/** Чем покрыты вершины: снег, иней, сера, мох. null - голая скала */
export const CAPS: Record<PlanetId, number | null> = {
  moon: 0xf2f6ff, venus: 0xffd890, mars: 0xfff0e8, mercury: null, io: 0xfff27a, europa: 0xffffff,
  iapetus: 0xf6faff, miranda: 0xd8fff8, triton: 0xffe0f0, pluto: 0xfff4e4, jungle: 0x4affb0, abyss: 0xff8ad8,
};

/** Скалистая гора: гребни расходятся от вершины, на пологих местах наверху лежит снег */
export function createPeak(rock: readonly number[], cap: number | null, height: number, width: number, seed: number): THREE.Mesh {
  const R = 44;
  const A = 110;
  const pos: number[] = [];
  const idx: number[] = [];
  const ridge = (x: number, z: number, f: number) => 1 - Math.abs(noise3(x * f + seed * 5.1, seed * 1.7, z * f) * 2 - 1);
  const lift = (x: number, z: number) => {
    const r = Math.hypot(x, z) / width;
    const body = Math.max(0, 1 - r);
    // Боковая вершина делает силуэт несимметричным
    const side = Math.max(0, 1 - Math.hypot(x - width * 0.38 * Math.cos(seed), z - width * 0.38 * Math.sin(seed)) / (width * 0.6));
    const crag = ridge(x, z, 0.28) ** 2 * 0.55 + ridge(x, z, 0.75) * 0.25 + ridge(x, z, 1.9) * 0.1;
    return height * Math.min(1.05, (body ** 1.02 * 0.72 + side ** 1.3 * 0.26) * (0.62 + crag * 0.75)) * Math.min(1, body * 6);
  };
  for (let i = 0; i <= R; i++)
    for (let j = 0; j <= A; j++) {
      const r = (i / R) ** 1.25 * width;
      const a = (j / A) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      pos.push(x, lift(x, z), z);
      if (i < R && j < A) {
        const k = i * (A + 1) + j;
        idx.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.getAttribute('normal');
  const stone = new THREE.Color(rock[0] * 0.44, rock[1] * 0.42, rock[2] * 0.45);
  const snow = cap === null ? stone.clone().multiplyScalar(1.5) : new THREE.Color(cap).multiplyScalar(0.85);
  const c = new THREE.Color();
  const col: number[] = [];
  for (let i = 0; i < n.count; i++) {
    const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const rough = noise3(x * 1.3, y * 1.3 + seed, z * 1.3);
    // Слои породы идут горизонтальными полосами
    c.copy(stone).multiplyScalar(0.7 + rough * 0.55 + 0.14 * Math.sin(y * 3.4 + rough * 4));
    const white = THREE.MathUtils.smoothstep(y / height + (rough - 0.5) * 0.35, 0.5, 0.62) * THREE.MathUtils.smoothstep(n.getY(i), 0.28, 0.5);
    c.lerp(snow, white);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Солнце светит из-за гор, поэтому склонам добавлен слабый собственный отсвет их цвета
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0.16 });
  mat.onBeforeCompile = (q) => {
    q.fragmentShader = q.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;');
  };
  const o = new THREE.Mesh(g, mat);
  o.castShadow = o.receiveShadow = true;
  return o;
}

export const VOLCANO = { angle: (CONFIG.hazards.volcano.angle * Math.PI) / 180, distance: 26, height: 12.5 };
/** Насколько сильно идёт извержение, 0..1 */
export const eruption = { uErupt: { value: 0 }, uLavaColor: { value: new THREE.Vector3(2.6, 0.62, 0.06) } };

/** Гора-вулкан за стеной: по склонам всё время стекает лава, при извержении её становится много */
export function createMountain(rockColor: readonly number[]): THREE.Mesh {
  const H = VOLCANO.height;
  const g = new THREE.CylinderGeometry(1.5, 9.5, H, 72, 40, true).translate(0, H / 2, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = p.getY(i) / H;
    const r = 1.5 + 8 * (1 - k) ** 1.9 + (1 - k) * 0.8 * Math.sin(a * 5 + k * 3) + 0.35 * Math.sin(a * 13 + k * 9) * (1 - k * 0.6) + 0.18 * Math.sin(a * 29 - k * 21);
    p.setXYZ(i, Math.cos(a) * r, k * H + 0.3 * Math.sin(a * 7) * k, Math.sin(a) * r);
  }
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(rockColor[0] * 0.2, rockColor[1] * 0.17, rockColor[2] * 0.16), roughness: 0.95 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, eruption, { uClock: planetUniforms.uClock });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vL; uniform float uErupt, uClock; uniform vec3 uLavaColor;
        float lh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float ln(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(lh(i), lh(i + vec2(1,0)), f.x), mix(lh(i + vec2(0,1)), lh(i + vec2(1,1)), f.x), f.y); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float ang = atan(vL.z, vL.x), k = vL.y / ${H.toFixed(1)};
        // Потоки извиваются и книзу расходятся
        float w = ang * 3.5 + (ln(vec2(ang * 3.0, k * 5.0)) - 0.5) * 1.9;
        float stream = abs(fract(w) - 0.5) * 2.0;
        float wide = 0.17 + uErupt * 0.34 + 0.1 * k;
        float mask = smoothstep(wide, wide * 0.35, stream) * step(0.35 - uErupt * 0.3, lh(vec2(floor(w), 3.0)) + k * 0.4);
        mask = max(mask, smoothstep(0.9, 1.0, k));
        float flow = ln(vec2(w * 9.0, k * 16.0 + uClock * (0.7 + uErupt * 1.6))) * 0.65 + ln(vec2(w * 21.0, k * 38.0 + uClock * 1.6)) * 0.35;
        totalEmissiveRadiance += uLavaColor * mask * (0.3 + 1.5 * flow * flow) * (0.8 + uErupt * 0.9);
        totalEmissiveRadiance += uLavaColor * 0.05 * smoothstep(wide + 0.45, wide, stream) * (0.5 + uErupt);`);
  };
  const o = new THREE.Mesh(g, m);
  o.castShadow = o.receiveShadow = true;
  return o;
}

const MOTES = 260;

/** То, что летает в воздухе: искры, снег, светлячки, пепел */
export class Air {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: MOTES * 3 }, () => Math.random()), 3));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Vector3() }, uRise: { value: 0 }, uSize: { value: 0.05 }, uPx: { value: 1000 } },
        vertexShader: `uniform float uTime, uRise, uSize, uPx; varying float vA;
          void main() {
            vec3 p = position; float h = fract(p.y + uTime * uRise * 0.09 * (0.5 + p.x));
            vec3 w = vec3((p.x - 0.5) * 46.0 + sin(uTime * 0.5 + p.y * 30.0) * 1.3, h * 9.0, (p.z - 0.5) * 46.0 + cos(uTime * 0.4 + p.x * 30.0) * 1.3);
            vA = sin(h * 3.14159) * (0.55 + 0.45 * sin(uTime * 3.0 * (0.4 + p.z) + p.x * 50.0));
            vec4 mv = modelViewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(uSize * (0.6 + p.z) * uPx * 2.4 / -mv.z, 1.5, 26.0);
          }`,
        fragmentShader: `uniform vec3 uColor; varying float vA;
          void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uColor * pow(max(0.0, 1.0 - d), 1.8) * vA * 1.3, 1.0); }`,
      }),
    );
    this.points.frustumCulled = false;
  }

  set(id: PlanetId): void {
    const { color, rise, size } = LOOKS[id].air;
    const u = this.points.material.uniforms;
    u.uColor.value.set(...color);
    u.uRise.value = rise;
    u.uSize.value = size;
  }
}

const HITS = 8;

/** Силовое поле над стеной: летающие и прыгающие лопаются о него. От удара по нему бежит рябь */
export class Barrier {
  readonly mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private next = 0;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(CONFIG.arena.radius + 0.35, CONFIG.arena.radius + 0.35, 4.6, 120, 1, true).translate(0, 3.7, 0),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(0.2, 0.7, 1) },
          uHits: { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, -9, 0)) },
        },
        vertexShader: 'varying vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          uniform float uTime; uniform vec3 uColor; uniform vec4 uHits[${HITS}]; varying vec3 vW;
          float hex(vec2 p) {
            p = abs(p); float d = max(dot(p, vec2(0.5, 0.866)), p.x); return d;
          }
          void main() {
            float a = atan(vW.z, vW.x);
            vec2 p = vec2(a * 15.35, vW.y) * 1.35;
            vec2 r = vec2(1.0, 1.732), h = r * 0.5;
            vec2 q1 = mod(p, r) - h, q2 = mod(p - h, r) - h;
            vec2 q = dot(q1, q1) < dot(q2, q2) ? q1 : q2;
            float line = smoothstep(0.40, 0.49, hex(q));
            float up = clamp((vW.y - 1.4) / 4.6, 0.0, 1.0);
            float rim = (1.0 - up) * (1.0 - up);
            float k = 0.018 + line * (0.035 + 0.03 * sin(uTime * 1.3 + a * 3.0 + vW.y));
            for (int i = 0; i < ${HITS}; i++) {
              float t = uTime - uHits[i].z; if (t > 1.2 || t < 0.0) continue;
              float d = length(vec2(mod(a - uHits[i].x + 3.14159, 6.28318) - 3.14159, 0.0) * 15.35 + vec2(0.0, vW.y - uHits[i].y));
              float w9 = (d - t * 9.0) * 0.9; float wave = exp(-w9 * w9) * (1.0 - t / 1.2);
              k += (wave * (0.25 + line * 1.4) + exp(-d * 1.1) * exp(-t * 5.0) * 1.2) * uHits[i].w;
            }
            gl_FragColor = vec4(uColor * k * (0.35 + rim) * smoothstep(1.0, 0.75, up), 1.0);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  hit(x: number, z: number, y: number, power: number): void {
    const u = this.mesh.material.uniforms;
    (u.uHits.value as THREE.Vector4[])[this.next++ % HITS].set(Math.atan2(z, x), Math.max(1.5, y), u.uTime.value, power);
  }
}
