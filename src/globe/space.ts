import * as THREE from 'three';
import { createHole, createStars, createSun, NOISE } from '../render/sky';
import type { PlanetId, PlanetInfo, RGB } from './planets';
import { R, START } from './moon';
import { add, anyTangent, mul, turn } from './vec';

/** Направление с высотой над горизонтом el и азимутом az (градусы), если стоять на старте */
function sky(el: number, az: number): THREE.Vector3 {
  const k = Math.PI / 180;
  const d = add(mul(START, Math.sin(el * k)), turn(START, anyTangent(START), az * k), Math.cos(el * k));
  return new THREE.Vector3(d.x, d.y, d.z);
}
/** Солнце на одной стороне неба, Земля на другой */
export const SUN = sky(36, 250);
const EARTH = sky(-26, 26);

const N3 = /* glsl */ `
  float h3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float f3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * n3(p); p = p * 2.05 + 3.1; a *= 0.5; } return s; }`;

/** Вид каждой планеты: по точке шара q возвращает цвет, высоту рельефа и блеск */
const FACES = {
  earth: /* glsl */ `
    float land(vec3 q) { return smoothstep(0.50, 0.53, f3(q * 1.9 + 4.0)); }
    float cloud(vec3 q) { return smoothstep(0.47, 0.70, f3(q * vec3(2.6, 4.4, 2.6) + vec3(uTime * 0.008, 0.0, 1.0) + f3(q * 3.0) * 1.2)); }
    float relief(vec3 q) { return land(q) * f3(q * 9.0) * 0.012 + cloud(q) * 0.030; }
    vec3 look(vec3 q, out float gloss) {
      float l = land(q), c = cloud(q), dry = smoothstep(0.40, 0.62, f3(q * 3.7 + 9.0)), deep = f3(q * 5.0);
      vec3 col = mix(mix(vec3(0.008, 0.05, 0.17), vec3(0.02, 0.15, 0.26), deep * deep * 1.4), mix(vec3(0.05, 0.15, 0.04), vec3(0.36, 0.25, 0.12), dry), l);
      col = mix(col, vec3(0.85), smoothstep(0.80, 0.90, abs(q.y) + (deep - 0.5) * 0.12));
      gloss = (1.0 - l) * (1.0 - c);
      return mix(col, vec3(0.95), c * 0.92);
    }
    vec3 night(vec3 q) { return vec3(1.0, 0.62, 0.25) * land(q) * (1.0 - cloud(q)) * smoothstep(0.60, 0.80, n3(q * 38.0)) * smoothstep(0.45, 0.6, f3(q * 6.0)) * 0.9; }`,
  mars: /* glsl */ `
    float relief(vec3 q) { return f3(q * 5.0) * 0.045 + abs(f3(q * 2.2 + 3.0) - 0.5) * 0.05; }
    vec3 look(vec3 q, out float gloss) {
      gloss = 0.0; vec3 c = mix(vec3(0.62, 0.24, 0.09), vec3(0.26, 0.09, 0.05), smoothstep(0.45, 0.62, f3(q * 2.4 + 5.0)));
      return mix(c * (0.75 + 0.5 * f3(q * 9.0)), vec3(0.9, 0.86, 0.82), smoothstep(0.90, 0.94, abs(q.y) + (f3(q * 6.0) - 0.5) * 0.08));
    }
    vec3 night(vec3 q) { return vec3(0.0); }`,
  jupiter: /* glsl */ `
    float relief(vec3 q) { return 0.0; }
    vec3 look(vec3 q, out float gloss) {
      gloss = 0.0; float w = f3(vec3(q.x * 3.0, q.y * 11.0, q.z * 3.0)) - 0.5;
      float b = mix(sin(q.y * 19.0 + w * 3.2) * 0.5 + 0.5, n3(vec3(3.0, q.y * 24.0, 7.0)), 0.4);
      vec3 c = mix(vec3(0.42, 0.19, 0.09), vec3(0.95, 0.80, 0.60), b);
      vec2 s = vec2(atan(q.x, q.z), (q.y + 0.34) * 1.9); return mix(vec3(0.68, 0.16, 0.06), c, smoothstep(0.17, 0.27, length(s) + w * 0.07));
    }
    vec3 night(vec3 q) { return vec3(0.0); }`,
  saturn: /* glsl */ `
    float relief(vec3 q) { return 0.0; }
    vec3 look(vec3 q, out float gloss) {
      gloss = 0.0; float b = mix(sin(q.y * 26.0 + 2.0 * n3(vec3(q.y * 9.0))) * 0.5 + 0.5, n3(vec3(q.y * 34.0, 2.0, 7.0)), 0.5);
      return mix(vec3(0.62, 0.42, 0.21), vec3(0.98, 0.82, 0.54), b);
    }
    vec3 night(vec3 q) { return vec3(0.0); }`,
  // Каменный или ледяной шар двух цветов в кратерах
  rock: /* glsl */ `
    float pits(vec3 q) { float s = 0.0; for (int i = 0; i < 3; i++) { float k = 4.0 * pow(2.1, float(i)); vec3 c = floor(q * k), f = fract(q * k) - 0.5; vec3 o = vec3(h3(c), h3(c + 7.0), h3(c + 13.0)) * 0.5 - 0.25; float d = length(f - o) / (0.16 + 0.2 * h3(c + 21.0)); s += (exp(-(d - 1.0) * (d - 1.0) * 18.0) * 0.4 - smoothstep(1.0, 0.0, d)) / k; } return s; }
    float relief(vec3 q) { return pits(q) * 0.16 + f3(q * 6.0) * 0.012; }
    vec3 look(vec3 q, out float gloss) { gloss = 0.0; return mix(uA, uB, smoothstep(0.42, 0.60, f3(q * 1.9 + 3.0))) * (0.8 + 0.4 * f3(q * 9.0)); }
    vec3 night(vec3 q) { return vec3(0.0); }`,
  // Гладкий газовый шар с полосами
  gas: /* glsl */ `
    float relief(vec3 q) { return 0.0; }
    vec3 look(vec3 q, out float gloss) { gloss = 0.0; float w = f3(vec3(q.x * 2.0, q.y * 8.0, q.z * 2.0)); return mix(uA, uB, clamp(w * 0.8 + 0.3 * sin(q.y * 9.0), 0.0, 1.0)) + vec3(0.3) * smoothstep(0.62, 0.75, f3(vec3(q.x * 2.5, q.y * 15.0, q.z * 2.5))); }
    vec3 night(vec3 q) { return vec3(0.0); }`,
  venus: /* glsl */ `
    float relief(vec3 q) { return 0.0; }
    vec3 look(vec3 q, out float gloss) { gloss = 0.0; float w = f3(q * vec3(1.6, 4.5, 1.6) + f3(q * 2.5) * 1.6); return mix(vec3(0.72, 0.42, 0.14), vec3(1.0, 0.88, 0.62), w); }
    vec3 night(vec3 q) { return vec3(0.0); }`,
};

const VERT = /* glsl */ `varying vec3 vQ, vN, vW;
  void main() { vQ = position; vN = normalize(mat3(modelMatrix) * position); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Прозрачность колец по расстоянию от центра Сатурна */
const RINGS = /* glsl */ `
  float ring(float r) {
    float c = smoothstep(1.23, 1.28, r) * (1.0 - smoothstep(1.50, 1.54, r)) * 0.25;
    float b = smoothstep(1.52, 1.56, r) * (1.0 - smoothstep(1.93, 1.95, r)) * 0.95;
    float a = smoothstep(2.02, 2.035, r) * (1.0 - smoothstep(2.25, 2.27, r)) * 0.72;
    return clamp((a + b + c) * (0.7 + 0.35 * n3(vec3(r * 60.0, 3.0, 1.0))), 0.0, 1.0);
  }`;

interface Planet {
  body: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  spin: number;
}

/** Небо вокруг Луны. Планеты - настоящие шары: у них есть день, ночь и свой поворот, а при ходьбе они смещаются */
export class Space {
  readonly group = new THREE.Group();
  /** Затмение, 0..1 */
  dark = 0;
  /** Где висит Земля */
  readonly earth = EARTH.clone().multiplyScalar(230);
  private readonly far = new THREE.Group();
  private planets: Planet[] = [];
  private bodies = new THREE.Group();
  private readonly stars = createStars();
  private readonly air = {
    uLow: { value: new THREE.Vector3() }, uHigh: { value: new THREE.Vector3() }, uSun: { value: SUN }, uEye: { value: new THREE.Vector3(0, 1, 0) },
    uNebA: { value: new THREE.Vector3() }, uNebB: { value: new THREE.Vector3() }, uCover: { value: 0 }, uClouds: { value: 0 }, uLimb: { value: 0 }, uTime: { value: 0 }, uDark: { value: 0 },
  };
  private info!: PlanetInfo;
  private hole: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private readonly ball: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Дымка вокруг планеты, если смотреть издали */
  private readonly shell: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly corona: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly clock = { value: 0 };

  constructor() {
    const dome = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1000, 4),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        transparent: true,
        uniforms: this.air,
        vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `varying vec3 vD; uniform vec3 uLow, uHigh, uSun, uNebA, uNebB, uEye; uniform float uCover, uClouds, uLimb, uTime, uDark; ${NOISE}
          float cloud(vec3 d, float k) { vec3 w = abs(d); w /= w.x + w.y + w.z; return fb(d.yz * k + 3.0) * w.x + fb(d.xz * k + 7.0) * w.y + fb(d.xy * k + 11.0) * w.z; }
          void main() {
            vec3 d = normalize(vD);
            float lat = dot(d, normalize(vec3(0.35, 0.55, 0.76)));
            float dust = cloud(d, 5.0);
            float band = exp(-lat * lat * 20.0) * (0.3 + dust) * mix(1.0, 0.25, smoothstep(0.25, 0.75, cloud(d, 8.0) * exp(-lat * lat * 110.0) * 1.4));
            vec3 c = vec3(0.020, 0.023, 0.038) * band + vec3(0.022, 0.013, 0.024) * band * dust;
            float neb = cloud(d + 2.0, 2.3) * cloud(d + 5.0, 4.4);
            c += mix(uNebA, uNebB, cloud(d, 1.7)) * smoothstep(0.17, 0.5, neb);
            if (uCover > 0.0) {
              // Воздух: у края планеты дымка, выше густой цвет; на ночной стороне сквозь него видны звёзды
              float up = acos(clamp(dot(d, -uEye), -1.0, 1.0)) - uLimb;
              float day = smoothstep(-0.35, 0.35, dot(uEye, uSun)) * (1.0 - uDark);
              vec3 a = mix(uLow, uHigh, smoothstep(-0.12, 0.42, up));
              float w = cloud(d + uTime * 0.0015, 3.4), w2 = cloud(d * 1.3 + uTime * 0.003, 7.5);
              a = mix(a, uLow * 1.35 + 0.12, smoothstep(0.52, 0.78, w * 0.7 + w2 * 0.42) * uClouds * 0.85);
              a += (1.0 - uDark) * vec3(1.0, 0.75, 0.45) * pow(max(dot(d, uSun), 0.0), 6.0) * 0.35;
              c = mix(c, a * (0.06 + 0.94 * day), uCover * (0.35 + 0.65 * day));
            }
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    dome.renderOrder = -30;
    this.stars.renderOrder = -29;
    this.stars.material.transparent = true;
    this.far.add(dome, this.stars);
    this.group.add(this.far);

    // Солнце: раскалённый шар и корона вокруг него
    const at = SUN.clone().multiplyScalar(620);
    const ball = (this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(27, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: { uTime: this.clock, uTint: { value: new THREE.Vector3(1, 1, 1) }, uDark: this.air.uDark },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `varying vec3 vQ, vN, vW; uniform float uTime, uDark; uniform vec3 uTint; ${N3}
          void main() {
            vec3 q = vN; float w = f3(q * 6.0 + uTime * 0.05) + f3(q * 14.0 - uTime * 0.09);
            float m = max(dot(vN, normalize(cameraPosition - vW)), 0.0);
            gl_FragColor = vec4(mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.88, 0.62), pow(m, 0.6)) * (4.0 + 7.0 * w) * (0.45 + 0.55 * m) * uTint * (1.0 - uDark * 0.998), 1.0);
          }`,
      }),
    ));
    ball.position.copy(at);
    this.corona = createSun(1, 0.82, 0.52);
    this.corona.position.copy(at);
    this.corona.scale.setScalar(27);
    this.corona.material.depthWrite = false;
    this.corona.renderOrder = -21;
    this.shell = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.28, 80, 50),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Vector3() }, uSun: { value: SUN }, uK: { value: 0 } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `varying vec3 vQ, vN, vW; uniform vec3 uColor, uSun; uniform float uK;
          void main() { vec3 e = normalize(vW - cameraPosition), p = cameraPosition - e * dot(cameraPosition, e); float d = length(p) / ${(R + 1.5).toFixed(1)};
            gl_FragColor = vec4(uColor * exp(-max(d - 1.0, 0.0) * 16.0) * smoothstep(1.24, 1.12, d) * smoothstep(-0.5, 0.6, dot(normalize(p), uSun)) * uK, 1.0); }`,
      }),
    );
    this.group.add(this.corona, ball, this.shell, this.bodies);
    this.group.traverse((o) => (o.frustumCulled = false));
  }

  /** Что видно на небе этой планеты */
  set(info: PlanetInfo): void {
    this.info = info;
    this.bodies.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
    this.bodies.clear();
    this.planets = [];
    this.hole = null;
    const blue = new THREE.Vector3(0.25, 0.55, 1.2);
    const none = new THREE.Vector3(0, 0, 0);
    const warm = new THREE.Vector3(0.5, 0.35, 0.2);
    /** Главное тело висит там же, где Земля над Луной: его видно сразу */
    const main = this.earth;
    const at = (el: number, az: number, d: number) => sky(el, az).multiplyScalar(d);
    const saturn = (p: THREE.Vector3, r: number) => this.planet('saturn', p, r, 0.47, 0.045, new THREE.Vector3(0.45, 0.36, 0.2), true);
    const jupiter = (p: THREE.Vector3, r: number) => this.planet('jupiter', p, r, 0.05, 0.05, warm);
    const rock = (p: THREE.Vector3, r: number, a: RGB, b: RGB) => this.planet('rock', p, r, 0.3, 0.015, none, false, a, b);
    const gas = (p: THREE.Vector3, r: number, tilt: number, a: RGB, b: RGB) => this.planet('gas', p, r, tilt, 0.04, new THREE.Vector3(...b), false, a, b);
    const mars = (p: THREE.Vector3, r: number) => this.planet('mars', p, r, 0.44, 0.03, new THREE.Vector3(0.5, 0.2, 0.08));
    const venus = (p: THREE.Vector3, r: number) => this.planet('venus', p, r, 0.05, 0.01, new THREE.Vector3(1, 0.75, 0.35));
    const far: Record<PlanetId, () => void> = {
      moon: () => { this.planet('earth', main, 25, 0.41, 0.022, blue); mars(at(-28, -46, 330), 11); jupiter(at(-20, 150, 520), 40); saturn(at(42, 75, 420), 21); venus(at(8, -60, 380), 7); },
      // В девоне Луна была ближе и выглядела крупнее
      earth: () => { rock(main, 19, [0.62, 0.62, 0.66], [0.3, 0.31, 0.36]); venus(at(20, 120, 420), 5); jupiter(at(-15, -140, 640), 9); },
      mars: () => { rock(main, 12, [0.42, 0.33, 0.28], [0.3, 0.22, 0.18]); rock(at(-24, -44, 300), 6, [0.5, 0.42, 0.36], [0.4, 0.3, 0.25]); this.planet('earth', at(10, 100, 520), 6, 0.41, 0.02, blue); },
      venus: () => {},
      mercury: () => { venus(main, 9); this.planet('earth', at(-26, -44, 420), 8, 0.41, 0.02, blue); },
      io: () => { jupiter(main, 46); rock(at(-28, -48, 320), 12, [0.75, 0.82, 0.9], [0.5, 0.4, 0.34]); rock(at(30, 120, 380), 14, [0.5, 0.46, 0.4], [0.3, 0.27, 0.24]); },
      europa: () => { jupiter(main, 38); rock(at(-28, -48, 320), 13, [0.85, 0.7, 0.2], [0.7, 0.3, 0.1]); rock(at(25, 130, 380), 14, [0.5, 0.46, 0.4], [0.3, 0.27, 0.24]); },
      iapetus: () => { saturn(main, 19); this.planet('gas', at(-28, -48, 340), 11, 0.2, 0.02, new THREE.Vector3(1, 0.6, 0.2), false, [0.9, 0.55, 0.2], [1, 0.72, 0.35]); },
      miranda: () => { gas(main, 34, 1.5, [0.36, 0.72, 0.76], [0.6, 0.92, 0.9]); rock(at(-28, -48, 320), 9, [0.6, 0.62, 0.66], [0.4, 0.4, 0.44]); },
      triton: () => { gas(main, 33, 0.5, [0.08, 0.18, 0.68], [0.2, 0.42, 1]); },
      pluto: () => { rock(main, 24, [0.5, 0.46, 0.44], [0.34, 0.26, 0.24]); },
      jungle: () => { gas(main, 30, 0.6, [0.5, 0.16, 0.56], [0.95, 0.45, 0.75]); rock(at(-28, -48, 320), 11, [0.3, 0.8, 0.7], [0.2, 0.4, 0.6]); },
      abyss: () => { gas(at(-28, -48, 360), 12, 0.3, [0.9, 0.4, 0.2], [0.5, 0.1, 0.4]); },
    };
    far[info.id]();
    if (info.id === 'abyss') {
      this.hole = createHole();
      this.hole.position.copy(main);
      this.hole.scale.setScalar(24);
      this.hole.renderOrder = -20;
      this.hole.material.depthWrite = false;
      this.bodies.add(this.hole);
    }
    this.bodies.traverse((o) => (o.frustumCulled = false));
    // Размер Солнца честный только отчасти: у дальних планет оно мельче, у Меркурия огромное
    const size = { mercury: 62, venus: 40, moon: 27, earth: 27, mars: 20, io: 12, europa: 12, iapetus: 9, miranda: 7, triton: 6, pluto: 5, jungle: 34, abyss: 16 }[info.id];
    this.ball.scale.setScalar(size / 27);
    this.corona.scale.setScalar(size);
    this.sunSize = size;
    const c = new THREE.Color(info.look.sun);
    this.ball.material.uniforms.uTint.value.set(c.r, c.g, c.b).lerp(new THREE.Vector3(1, 1, 1), 0.4);
    const tint: Partial<Record<PlanetId, [RGB, RGB]>> = {
      moon: [[0.02, 0.05, 0.16], [0.1, 0.04, 0.18]], mercury: [[0.14, 0.07, 0.02], [0.2, 0.1, 0.03]], io: [[0.12, 0.09, 0.02], [0.16, 0.05, 0.1]], europa: [[0.01, 0.1, 0.2], [0.03, 0.2, 0.24]],
      iapetus: [[0.09, 0.06, 0.14], [0.16, 0.1, 0.07]], miranda: [[0.01, 0.12, 0.13], [0.04, 0.2, 0.15]], triton: [[0.05, 0.05, 0.24], [0.2, 0.05, 0.2]], pluto: [[0.06, 0.05, 0.13], [0.14, 0.08, 0.1]],
      jungle: [[0.04, 0.26, 0.24], [0.34, 0.07, 0.4]], abyss: [[0.22, 0.05, 0.24], [0.3, 0.13, 0.04]],
    };
    this.air.uNebA.value.set(...(tint[info.id]?.[0] ?? [0.02, 0.05, 0.16]));
    this.air.uNebB.value.set(...(tint[info.id]?.[1] ?? [0.1, 0.04, 0.18]));
    const a = info.look.air;
    this.air.uLow.value.set(...(a?.low ?? [0, 0, 0]));
    this.air.uHigh.value.set(...(a?.high ?? [0, 0, 0]));
    this.air.uClouds.value = a?.clouds ?? 0;
    this.shell.visible = !!a;
    this.shell.material.uniforms.uColor.value.set(...(a?.low ?? [0, 0, 0])).multiplyScalar(1.1);
    this.stars.rotation.set(info.title.length * 1.3, info.id.length * 2.1, 0.7);
  }
  private sunSize = 27;

  private planet(kind: keyof typeof FACES, at: THREE.Vector3, radius: number, tilt: number, spin: number, air: THREE.Vector3, rings = false, a: RGB = [1, 1, 1], b: RGB = [1, 1, 1]): void {
    const uniforms = { uA: { value: new THREE.Vector3(...a) }, uB: { value: new THREE.Vector3(...b) }, uTime: this.clock, uSun: { value: SUN }, uAir: { value: air }, uAxis: { value: new THREE.Vector3(0, 1, 0) }, uAt: { value: at }, uR: { value: radius } };
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(1, 72, 48),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERT,
        fragmentShader: /* glsl */ `varying vec3 vQ, vN, vW; uniform float uTime, uR; uniform vec3 uSun, uAir, uAxis, uAt, uA, uB; ${N3} ${RINGS} ${FACES[kind]}
          void main() {
            vec3 q = normalize(vQ), n = normalize(vN), eye = normalize(cameraPosition - vW);
            // Горы и облака дают настоящую тень на склонах
            float h = relief(q); vec3 dx = dFdx(vW) / uR, dy = dFdy(vW) / uR;
            vec3 r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
            vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
            vec3 b = abs(det) > 1e-9 ? normalize(n - clamp(g / abs(det), -1.2, 1.2)) : n;
            float gloss; vec3 col = look(q, gloss);
            float d = dot(n, uSun), day = smoothstep(-0.10, 0.25, d) * max(dot(b, uSun) * 0.85 + 0.15, 0.0);
            ${rings ? 'vec3 s = (vW - uAt) / uR; float t = -dot(s, uAxis) / dot(uSun, uAxis); if (t > 0.0) day *= 1.0 - 0.75 * ring(length(s + uSun * t));' : ''}
            float rim = pow(1.0 - max(dot(n, eye), 0.0), 3.0);
            vec3 c = col * (0.045 + 1.5 * day);
            c += vec3(1.0, 0.85, 0.6) * gloss * pow(max(dot(reflect(-uSun, n), eye), 0.0), 40.0) * 1.3;
            c += night(q) * smoothstep(0.05, -0.15, d);
            c += uAir * rim * (0.03 + 1.1 * smoothstep(-0.25, 0.6, d));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    body.scale.setScalar(radius);
    const hold = new THREE.Group();
    hold.position.copy(at);
    hold.rotation.set(tilt, 0.6, tilt * 0.5);
    hold.add(body);
    // Свечение атмосферы за краем шара
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1, 64, 40),
      new THREE.ShaderMaterial({
        uniforms,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: VERT,
        fragmentShader: /* glsl */ `varying vec3 vQ, vN, vW; uniform vec3 uSun, uAir, uAt; uniform float uR;
          void main() {
            vec3 e = normalize(vW - cameraPosition), c = uAt - cameraPosition; vec3 p = e * dot(c, e) - c; float d = length(p) / uR;
            float a = exp(-max(d - 1.0, 0.0) * 22.0) * smoothstep(1.16, 1.06, d);
            gl_FragColor = vec4(uAir * a * smoothstep(-0.45, 0.7, dot(normalize(p), uSun)) * 0.8, 1.0);
          }`,
      }),
    );
    halo.scale.setScalar(radius * 1.17);
    hold.add(halo);
    this.bodies.add(hold);
    hold.updateMatrixWorld();
    uniforms.uAxis.value.set(0, 1, 0).transformDirection(hold.matrixWorld);
    if (rings) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.2, 2.3, 128, 1).rotateX(-Math.PI / 2),
        new THREE.ShaderMaterial({
          uniforms,
          side: THREE.DoubleSide,
          transparent: true,
          depthWrite: false,
          vertexShader: VERT,
          fragmentShader: /* glsl */ `varying vec3 vQ, vN, vW; uniform vec3 uSun; ${N3} ${RINGS} uniform vec3 uAt; uniform float uR;
            void main() {
              float r = length(vQ), a = ring(r); vec3 s = (vW - uAt) / uR; float al = dot(s, uSun);
              float shade = al < 0.0 ? smoothstep(0.94, 1.03, length(s - uSun * al)) : 1.0; // тень шара на кольцах
              gl_FragColor = vec4(mix(vec3(0.55, 0.42, 0.28), vec3(1.0, 0.86, 0.64), n3(vec3(r * 18.0))) * (0.03 + 0.95 * shade), a);
            }`,
        }),
      );
      ring.scale.setScalar(radius);
      hold.add(ring);
    }
    this.planets.push({ body, spin });
  }

  /** near - насколько камера у самой планеты: издали воздух виден только ободком */
  update(cam: THREE.PerspectiveCamera, time: number, near: number): void {
    this.clock.value = this.air.uTime.value = time;
    const c = cam.position.length();
    const cover = (this.info.look.air?.cover ?? 0) * near;
    this.air.uCover.value = cover;
    this.air.uEye.value.copy(cam.position).divideScalar(c);
    this.air.uLimb.value = Math.asin(Math.min(1, R / c));
    const day = THREE.MathUtils.smoothstep(this.air.uEye.value.dot(SUN), -0.35, 0.35);
    this.stars.material.opacity = 1 - cover * (0.35 + 0.65 * day * (1 - this.dark));
    this.air.uDark.value = this.dark;
    this.shell.material.uniforms.uK.value = 1 - near * 0.8;
    // Сквозь плотный воздух дальние тела видны бледно, а сквозь тучи не видны вовсе
    this.bodies.visible = this.info.id !== 'venus' || near < 0.5;
    if (this.hole) {
      this.hole.quaternion.copy(cam.quaternion);
      this.hole.material.uniforms.uTime.value = time;
    }
    this.far.position.copy(cam.position);
    for (const p of this.planets) p.body.rotation.y = time * p.spin;
    this.corona.quaternion.copy(cam.quaternion);
    this.corona.material.uniforms.uTime.value = time;
  }

  /** Слепит ли Солнце: место на экране (0..1) и сила. За краем Луны и за Землёй блик гаснет плавно */
  glare(cam: THREE.PerspectiveCamera): { x: number; y: number; k: number } {
    const at = SUN.clone().multiplyScalar(620);
    const d = at.clone().sub(cam.position).normalize();
    const hidden = (c: THREE.Vector3, r: number) => {
      const o = c.clone().sub(cam.position);
      const b = o.dot(d);
      if (b < 0) return 0;
      const miss = Math.sqrt(Math.max(0, o.lengthSq() - b * b)) - r;
      return 1 - THREE.MathUtils.smoothstep(miss / b, -0.03, 0.05);
    };
    const p = at.project(cam);
    if (p.z > 1) return { x: 0, y: 0, k: 0 };
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    const k = (1 - hidden(new THREE.Vector3(), R)) * (1 - hidden(this.earth, 25)) * Math.min(1.25, 0.45 + this.sunSize / 48) * (1 - THREE.MathUtils.smoothstep(edge, 0.95, 1.5));
    return { x: p.x / 2 + 0.5, y: p.y / 2 + 0.5, k };
  }
}
