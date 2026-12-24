import * as THREE from 'three';
import { makeRandom } from '../sim/math';
import type { PlanetId } from './planets';

/** Направление лунного «солнца» по отношению к площадке */
export const SUN = new THREE.Vector3(-0.62, 0.62, -0.42).normalize();

function createStars(): THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> {
  const rnd = makeRandom(5);
  const n = 5200;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    pos.set([Math.cos(a) * s * 900, u * 900, Math.sin(a) * s * 900], i * 3);
    const b = 0.25 + rnd() ** 5 * 3;
    const t = rnd();
    col.set([b * (0.8 + t * 0.35), b * 0.95, b * (1.25 - t * 0.35)], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(
    geo,
    new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, depthWrite: false }),
  );
  p.frustumCulled = false;
  return p;
}

/** Земля: океаны, материки, облака и ореол атмосферы считаются прямо в шейдере */
function createEarth(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uTime;
        float h(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float fb(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * n3(p); p = p * 2.05 + 3.1; a *= 0.5; } return s; }
        void main() {
          float r = length(vP);
          vec3 sun = normalize(vec3(-0.75, 0.45, 0.55));
          if (r > 1.0) {
            float g = exp(-(r - 1.0) * 16.0) * smoothstep(1.3, 1.1, r);
            float side = smoothstep(-0.5, 0.8, dot(normalize(vP), sun.xy));
            gl_FragColor = vec4(vec3(0.25, 0.55, 1.2) * g * side, 0.0);
            return;
          }
          vec3 n = vec3(vP, sqrt(1.0 - r * r));
          float c = cos(0.45), s = sin(0.45);
          vec3 q = vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z);
          float a = uTime * 0.01 + 2.0;
          q = vec3(cos(a) * q.x + sin(a) * q.z, q.y, -sin(a) * q.x + cos(a) * q.z);
          float land = smoothstep(0.50, 0.535, fb(q * 1.9 + 4.0));
          float dry = smoothstep(0.4, 0.65, fb(q * 3.7 + 9.0));
          vec3 col = mix(vec3(0.012, 0.055, 0.17), mix(vec3(0.05, 0.13, 0.045), vec3(0.28, 0.2, 0.1), dry), land);
          col = mix(col, vec3(0.8), smoothstep(0.80, 0.92, abs(q.y)));
          float cl = smoothstep(0.47, 0.72, fb(q * vec3(2.6, 4.6, 2.6) + vec3(uTime * 0.006, 0.0, 1.0) + fb(q * 3.0) * 1.2));
          col = mix(col, vec3(0.9), cl * 0.9);
          float d = dot(n, sun);
          float day = smoothstep(-0.08, 0.5, d);
          vec3 lit = col * (0.012 + 2.1 * day);
          float f = pow(1.0 - n.z, 3.0);
          lit += vec3(0.18, 0.42, 1.0) * f * (0.06 + 1.5 * day);
          float edge = smoothstep(1.0, 0.985, r);
          gl_FragColor = vec4(lit * edge, edge);
        }`,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  );
  return m;
}

/** Маленькая сцена, которая отражается в стёклах, металле и мокрых шкурах */
export function createEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x070a12);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(60, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x1c1f27 }),
  );
  ground.position.y = -2;
  s.add(ground);
  const spot = (color: THREE.Color, dir: THREE.Vector3, size: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 20, 14), new THREE.MeshBasicMaterial({ color }));
    m.position.copy(dir).multiplyScalar(20);
    s.add(m);
  };
  spot(new THREE.Color(9, 11, 15), SUN, 2.6);
  spot(new THREE.Color(0.7, 1.3, 2.6), new THREE.Vector3(0.5, 0.35, -0.8).normalize(), 4);
  spot(new THREE.Color(1.6, 1.1, 0.5), new THREE.Vector3(0.6, 0.1, 0.75).normalize(), 3);
  const gen = new THREE.PMREMGenerator(renderer);
  const tex = gen.fromScene(s, 0.02).texture;
  gen.dispose();
  return tex;
}

const NOISE = /* glsl */ `
  float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n2(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float fb(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; } return s; }`;

function card(size: number, fragmentShader: string): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size * 2, size * 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vP; uniform float uTime; ${NOISE}\n${fragmentShader}`,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  );
  return m;
}

/** Сатурн: полосатый шар, кольца с щелью Кассини, тень шара на кольцах и колец на шаре */
function createSaturn() {
  return card(2.5, /* glsl */ `
    const float SB = 0.38, CB = 0.925; // наклон колец к наблюдателю
    float ring(float r) { // плотность колец по расстоянию
      float c = smoothstep(1.23, 1.28, r) * (1.0 - smoothstep(1.50, 1.54, r)) * 0.25;
      float b = smoothstep(1.52, 1.56, r) * (1.0 - smoothstep(1.93, 1.95, r)) * 0.95;
      float a = smoothstep(2.02, 2.035, r) * (1.0 - smoothstep(2.25, 2.27, r)) * 0.72;
      a *= 1.0 - 0.8 * smoothstep(0.012, 0.004, abs(r - 2.20));
      float fine = 0.72 + 0.28 * n2(vec2(r * 95.0, 3.0)) + 0.18 * (n2(vec2(r * 31.0, 9.0)) - 0.5);
      return clamp((a + b + c) * fine, 0.0, 1.0);
    }
    void main() {
      float cr = cos(-0.42), sr = sin(-0.42);
      vec2 q = vec2(cr * vP.x + sr * vP.y, -sr * vP.x + cr * vP.y);
      vec3 S = normalize(vec3(-0.72, 0.30, 0.62)); // к Солнцу, ось Y - полюс планеты
      vec4 col = vec4(0.0);
      vec2 rp = vec2(q.x, -q.y / SB);
      float rr = length(rp), dens = ring(rr);
      vec3 P = vec3(rp.x, 0.0, rp.y);
      float along = dot(P, S);
      float gap = length(P - S * along);
      float shade = along < 0.0 ? smoothstep(0.94, 1.03, gap) : 1.0;
      vec3 rc = mix(vec3(0.62, 0.52, 0.40), vec3(1.0, 0.88, 0.70), n2(vec2(rr * 18.0, 1.0))) * (0.03 + 1.05 * shade);
      vec4 ringC = vec4(rc * dens, dens);
      float r2 = q.x * q.x + (q.y / 0.93) * (q.y / 0.93);
      vec4 ball = vec4(0.0);
      if (r2 < 1.0) {
        float w = sqrt(1.0 - r2);
        vec3 N = vec3(q.x, 0.0, 0.0) + (q.y / 0.93) * vec3(0.0, CB, -SB) + w * vec3(0.0, SB, CB);
        float lat = N.y + 0.012 * (fb(vec2(atan(N.x, N.z) * 5.0 + uTime * 0.02, N.y * 9.0)) - 0.5);
        float band = 0.5 + 0.5 * sin(lat * 26.0 + 2.0 * n2(vec2(lat * 9.0, 2.0)));
        band = mix(band, n2(vec2(lat * 34.0, 7.0)), 0.5);
        vec3 c = mix(vec3(0.72, 0.52, 0.30), vec3(1.0, 0.86, 0.60), band);
        c = mix(c, vec3(0.62, 0.62, 0.52), smoothstep(0.72, 0.98, lat));
        float day = smoothstep(-0.06, 0.75, dot(N, S));
        float t = -N.y / S.y;
        if (t > 0.0) day *= 1.0 - 0.8 * ring(length((N + S * t).xz)); // тень колец
        float e = smoothstep(1.0, 0.97, r2);
        ball = vec4(c * (0.012 + 1.25 * day) * (0.55 + 0.45 * w) * e, e);
      }
      bool front = q.y < 0.0;
      if (front || ball.a < 0.5) col = ringC + ball * (1.0 - ringC.a); else col = ball + ringC * (1.0 - ball.a);
      gl_FragColor = col;
    }`);
}

/** Фобос: изрытая глыба неправильной формы */
function createPhobos() {
  return card(1.3, /* glsl */ `
    float hgt(vec2 p) {
      float h = fb(p * 1.6 + 4.0) * 0.5;
      for (int i = 0; i < 9; i++) {
        float f = float(i); vec2 c = vec2(h2(vec2(f, 1.0)), h2(vec2(f, 2.0))) * 1.7 - 0.85;
        float r = i == 0 ? 0.42 : 0.08 + 0.16 * h2(vec2(f, 3.0)); if (i == 0) c = vec2(-0.45, 0.12);
        float d = length(p - c) / r; h += (exp(-(d - 1.0) * (d - 1.0) * 25.0) * 0.12 - smoothstep(1.0, 0.0, d) * 0.4) * r * 1.6;
      }
      return h;
    }
    void main() {
      vec2 p = vP * vec2(0.92, 1.15); float a = atan(p.y, p.x);
      float R = 0.92 + 0.09 * sin(a * 2.0 + 1.0) + 0.06 * sin(a * 3.0) + 0.05 * (fb(vec2(cos(a), sin(a)) * 3.0) - 0.5);
      float r = length(p) / R; if (r > 1.0) discard;
      float z = sqrt(1.0 - r * r); vec2 e = vec2(0.02, 0.0);
      vec2 g = vec2(hgt(p + e.xy) - hgt(p - e.xy), hgt(p + e.yx) - hgt(p - e.yx)) / 0.04;
      vec3 N = normalize(vec3(p / R - g * 0.55, z + 0.15));
      float l = max(dot(N, normalize(vec3(0.75, 0.45, 0.5))), 0.0);
      float ed = smoothstep(1.0, 0.96, r);
      gl_FragColor = vec4((vec3(0.62, 0.46, 0.36) * l * 0.9 + vec3(0.09, 0.045, 0.03)) * ed, ed);
    }`);
}

/** Простой шарик с фазой: дальние спутники */
function createBall(r: number, g: number, b: number, fuzz = 0) {
  return card(1.4, /* glsl */ `
    void main() {
      float r = length(vP); vec3 c = vec3(${r.toFixed(2)}, ${g.toFixed(2)}, ${b.toFixed(2)});
      if (r > 1.0) { gl_FragColor = vec4(c * exp(-(r - 1.0) * 14.0) * ${fuzz.toFixed(2)} * smoothstep(1.4, 1.1, r), 0.0); return; }
      vec3 n = vec3(vP, sqrt(1.0 - r * r));
      float l = smoothstep(-0.05, 0.8, dot(n, normalize(vec3(-0.72, 0.4, 0.55))));
      float e = smoothstep(1.0, 0.93, r);
      gl_FragColor = vec4(c * (0.02 + l) * (0.8 + 0.4 * fb(vP * 3.0 + 7.0)) * e, e);
    }`);
}

/** Солнце сквозь пыль Марса: маленькое, с голубоватым ореолом */
function createMarsSun() {
  return card(5, /* glsl */ `
    void main() {
      float r = length(vP);
      vec3 c = vec3(6.0, 6.0, 6.2) * smoothstep(1.0, 0.8, r);
      c += vec3(0.42, 0.58, 0.78) * 0.75 * exp(-r * 0.95) * smoothstep(5.0, 2.5, r);
      gl_FragColor = vec4(c, 0.0);
    }`);
}

/** Юпитер: пояса, завихрения и Большое красное пятно */
function createJupiter() {
  return card(1.15, /* glsl */ `
    void main() {
      float r2 = dot(vP, vP); if (r2 > 1.0) { float g = exp(-(sqrt(r2) - 1.0) * 26.0); gl_FragColor = vec4(vec3(0.5, 0.35, 0.2) * g * 0.5, 0.0); return; }
      vec3 n = vec3(vP, sqrt(1.0 - r2)); float c = cos(0.12), s = sin(0.12); n.xy = mat2(c, s, -s, c) * n.xy;
      float lon = atan(n.x, n.z) + uTime * 0.02, lat = asin(n.y);
      float w = fb(vec2(lon * 3.0, lat * 11.0)) - 0.5;
      float b = sin(lat * 17.0 + w * 2.6) * 0.5 + 0.5; b = mix(b, n2(vec2(lat * 22.0, 4.0)), 0.4);
      vec3 col = mix(vec3(0.62, 0.33, 0.17), vec3(1.0, 0.88, 0.70), b);
      vec2 q = vec2((lon - uTime * 0.02 + 0.35) * 1.0, (lat + 0.36) * 1.9); float sp = length(q);
      col = mix(vec3(0.85, 0.25, 0.10), col, smoothstep(0.16, 0.27, sp + w * 0.06));
      float day = smoothstep(-0.05, 0.7, dot(n, normalize(vec3(-0.6, 0.35, 0.65))));
      float e = smoothstep(1.0, 0.97, r2);
      gl_FragColor = vec4(col * col * (0.012 + 0.85 * day) * e, e);
    }`);
}

/** Уран или Нептун: гладкий шар и тонкие кольца */
function createIceGiant(a: string, b: string, tilt: number, ring: number) {
  return card(2.1, /* glsl */ `
    void main() {
      float c = cos(${tilt.toFixed(2)}), s = sin(${tilt.toFixed(2)}); vec2 q = mat2(c, -s, s, c) * vP;
      float r2 = dot(q, q); vec4 ball = vec4(0.0);
      if (r2 < 1.0) {
        vec3 n = vec3(q, sqrt(1.0 - r2)); vec3 L = vec3(mat2(c, -s, s, c) * vec2(-0.6, 0.35), 0.65);
        float w = fb(vec2(atan(n.x, n.z) * 2.0 + uTime * 0.03, n.y * 7.0));
        vec3 col = mix(vec3(${a}), vec3(${b}), w * 0.7 + 0.25 * sin(n.y * 9.0));
        col += smoothstep(0.62, 0.8, fb(vec2(atan(n.x, n.z) * 3.0 + uTime * 0.05, n.y * 16.0))) * 0.35;
        float day = smoothstep(-0.05, 0.75, dot(n, normalize(L))); float e = smoothstep(1.0, 0.97, r2);
        ball = vec4((col * (0.02 + 1.2 * day) + vec3(${b}) * pow(1.0 - n.z, 3.0) * day * 0.6) * e, e);
      }
      float rr = length(vec2(q.x, q.y / 0.22));
      float d = (smoothstep(0.03, 0.0, abs(rr - 1.55)) + 0.6 * smoothstep(0.02, 0.0, abs(rr - 1.75)) + smoothstep(0.035, 0.0, abs(rr - 1.95))) * ${ring.toFixed(2)};
      vec4 R = vec4(vec3(0.7, 0.8, 0.9) * d, d);
      gl_FragColor = q.y < 0.0 ? R + ball * (1.0 - R.a) : ball + R * (1.0 - ball.a);
    }`);
}

/** Солнце: кипящий диск, корона и лучи */
function createSun(r: number, g: number, b: number) {
  return card(4, /* glsl */ `
    void main() {
      float r = length(vP), a = atan(vP.y, vP.x); vec3 c = vec3(${r.toFixed(2)}, ${g.toFixed(2)}, ${b.toFixed(2)});
      vec3 o = vec3(0.0);
      if (r < 1.0) { float w = fb(vP * 5.0 + uTime * 0.12) + fb(vP * 11.0 - uTime * 0.2); o = c * (2.2 + 2.6 * w) * (0.7 + 0.3 * sqrt(1.0 - r * r)); }
      float ray = 0.6 + 0.4 * n2(vec2(a * 7.0, uTime * 0.25)) + 0.25 * sin(a * 9.0 + uTime * 0.2);
      o += c * (0.9 * exp(-max(r - 1.0, 0.0) * 3.0) * ray + 0.22 * exp(-r * 0.7)) * smoothstep(4.0, 2.0, r) * smoothstep(0.9, 1.02, r);
      gl_FragColor = vec4(o, r < 1.0 ? 1.0 : 0.0);
    }`);
}

/** Чёрная дыра: тень, раскалённый диск и его отражение над и под ней */
function createHole() {
  return card(3.4, /* glsl */ `
    vec3 disk(float r, float a, float turn) {
      float w = fb(vec2(a * 2.0 - uTime * 0.7 / r, r * 5.0)); float k = smoothstep(1.35, 1.6, r) * smoothstep(3.3, 1.9, r);
      return mix(vec3(1.0, 0.28, 0.06), vec3(1.0, 0.85, 0.6), smoothstep(2.8, 1.5, r)) * k * (0.5 + 1.6 * w) * (1.0 + 0.75 * turn);
    }
    void main() {
      vec2 p = mat2(0.96, 0.26, -0.26, 0.96) * vP; float r = length(p); vec3 o = vec3(0.0); float al = 0.0;
      float halo = length(p * vec2(1.0, 1.0)); // задняя часть диска, загнутая тяготением вокруг тени
      o += disk(1.35 + (halo - 1.12) * 2.4, atan(p.y, p.x), -p.x / 3.0) * step(1.08, r) * 0.9;
      o += vec3(1.0, 0.8, 0.55) * 2.2 * smoothstep(0.05, 0.0, abs(r - 1.1));
      if (r < 1.08) { al = 1.0; o = vec3(0.0); }
      vec2 q = vec2(p.x, p.y / 0.16); float rr = length(q); if (p.y < 0.02 || rr > 1.6) { vec3 f = disk(rr, atan(q.y, q.x), -p.x / 3.0); o = o * (1.0 - min(1.0, f.r)) + f * 1.5; }
      gl_FragColor = vec4(o * smoothstep(3.4, 2.8, r), al);
    }`);
}

interface Body {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** Азимут в градусах, высота на экране (-1..1) и размер в половинах высоты кадра */
  az: number;
  y: number;
  size: number;
}

/** Небо планеты: фон, звёзды и то, что на нём висит */
export class Sky {
  readonly group = new THREE.Group();
  /** Молния на Венере: 0..1 */
  bolt = 0;
  onThunder: () => void = () => {};
  private readonly stars = createStars();
  private readonly dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly bodies: Record<PlanetId, Body[]>;
  private planet: PlanetId = 'moon';
  private nextBolt = 3;

  constructor() {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.dome = new THREE.Mesh(
      tri,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uTime: { value: 0 }, uKind: { value: 0 }, uAspect: { value: 16 / 9 }, uBolt: { value: new THREE.Vector3() }, uHorizon: { value: 0.5 }, uYaw: { value: 0 }, uTintA: { value: new THREE.Vector3() }, uTintB: { value: new THREE.Vector3() } },
        vertexShader: `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.99999, 1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform float uTime, uKind, uAspect, uHorizon, uYaw; uniform vec3 uTintA, uTintB; uniform vec3 uBolt; ${NOISE}
          void main() {
            vec2 p = vec2((vUv.x - 0.5) * uAspect + uYaw, vUv.y);
            float up = clamp((vUv.y - uHorizon) / (1.05 - uHorizon), 0.0, 1.0);
            vec3 c;
            if (uKind < 0.5) { // безвоздушное небо: чернота и полоса Млечного Пути
              float d = dot(p - vec2(0.2, 0.75), normalize(vec2(-0.45, 1.0)));
              float dust = fb(p * 5.0);
              float band = exp(-d * d * 26.0) * (0.35 + dust) * smoothstep(0.75, 0.35, fb(p * 7.0 + 5.0) * exp(-d * d * 160.0) * 1.4);
              c = vec3(0.030, 0.034, 0.052) * band + vec3(0.02, 0.014, 0.02) * band * dust;
              // Туманность своего цвета у каждой планеты
              float neb = fb(p * 2.2 + 11.0) * fb(p * 4.3 - uTime * 0.004);
              c = c * 1.4 + mix(uTintA, uTintB, fb(p * 1.7 + 3.0)) * smoothstep(0.16, 0.5, neb);
              float cur = fb(vec2(p.x * 2.0 + uTime * 0.03, uTime * 0.05));
              float aur = (vUv.y - 0.72 - cur * 0.2) * 9.0;
              c += uTintB * 0.9 * exp(-aur * aur) * n2(vec2(p.x * 26.0, uTime * 0.6)) * cur;
            } else if (uKind < 1.5) { // Венера: сплошные клубящиеся тучи
              vec2 q = p * vec2(1.6, 3.2) + vec2(uTime * 0.02, 0.0);
              float w = fb(q + 1.6 * fb(q * 0.9 + uTime * 0.012));
              float f = fb(q * 2.3 + w * 2.2 - uTime * 0.02);
              c = mix(vec3(0.16, 0.065, 0.018), vec3(0.85, 0.50, 0.15), smoothstep(0.25, 0.8, w * 0.65 + f * 0.45));
              c = mix(c, vec3(0.44, 0.22, 0.065), 0.55 * (1.0 - up)) * (0.55 + 0.5 * up);
              c += vec3(1.3, 0.8, 0.3) * exp(-length((p - uYaw * vec2(1.0, 0.0) - vec2(-0.55, 0.92)) * vec2(1.0, 1.4)) * 4.5) * (0.4 + w);
              float l = length(p - vec2(uYaw, 0.0) - uBolt.xy);
              c += vec3(1.5, 1.35, 1.1) * uBolt.z * exp(-l * 3.2) * (0.35 + 1.6 * f);
            } else { // Марс: пыльное небо цвета ириски
              float hz = fb(p * vec2(1.4, 5.0) + vec2(uTime * 0.008, 0.0));
              c = mix(vec3(0.40, 0.20, 0.115), vec3(0.13, 0.062, 0.05), smoothstep(0.0, 1.0, up));
              c += vec3(0.10, 0.075, 0.06) * smoothstep(0.52, 0.8, hz) * (0.3 + up);
            }
            gl_FragColor = vec4(c * (uKind > 0.5 ? 0.8 : 1.0), 1.0);
          }`,
      }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -30;
    this.stars.renderOrder = -29;
    this.stars.material.transparent = true;
    const at = (mesh: THREE.Mesh, az: number, y: number, size: number): Body => ({ mesh: mesh as Body['mesh'], az, y, size });
    const sun = (az: number, size: number, y = 0.74) => at(createSun(1, 0.86, 0.6), az, y, size);
    const ball = createBall;
    this.bodies = {
      moon: [at(createEarth(), -62, 0.6, 0.2), sun(-108, 0.07, 0.8), at(ball(0.9, 0.6, 0.45, 0.4), -20, 0.85, 0.012)],
      venus: [],
      mars: [
        at(createMarsSun(), -48, 0.7, 0.036),
        at(createPhobos(), -100, 0.66, 0.13),
        at(ball(0.8, 0.62, 0.5), 20, 0.8, 0.024),
        // Земля отсюда просто яркая голубая звезда
        at(ball(1.6, 2.4, 4.0, 0.9), -75, 0.88, 0.01),
      ],
      mercury: [sun(-70, 0.2, 0.62), at(ball(2.4, 2.0, 1.4, 0.8), 30, 0.8, 0.012), at(ball(1.2, 1.9, 3.4, 0.8), 40, 0.7, 0.01)],
      io: [at(createJupiter(), -62, 0.6, 0.42), sun(150, 0.035), at(ball(0.9, 0.95, 1.05), -20, 0.86, 0.03)],
      europa: [at(createJupiter(), -110, 0.62, 0.27), sun(-10, 0.035), at(ball(1.2, 1.0, 0.35), -60, 0.8, 0.036), at(ball(0.7, 0.65, 0.6), 80, 0.75, 0.04)],
      iapetus: [at(createSaturn(), -62, 0.58, 0.22), sun(-150, 0.024), at(ball(1.0, 0.62, 0.22, 0.6), -112, 0.72, 0.035), at(ball(0.85, 0.86, 0.9), -30, 0.9, 0.014)],
      miranda: [at(createIceGiant('0.42,0.78,0.80', '0.62,0.95,0.92', 1.35, 0.55), -64, 0.6, 0.3), sun(100, 0.018), at(ball(0.7, 0.72, 0.75), -115, 0.76, 0.03)],
      triton: [at(createIceGiant('0.10,0.20,0.72', '0.24,0.45,1.0', 0.4, 0.22), -64, 0.6, 0.27), sun(-140, 0.014), at(ball(0.6, 0.6, 0.62), 20, 0.8, 0.015)],
      pluto: [at(ball(0.62, 0.58, 0.56), -64, 0.62, 0.17), sun(-120, 0.011), at(ball(0.8, 0.8, 0.85), 10, 0.85, 0.012)],
      jungle: [at(createSun(1, 0.5, 0.3), -48, 0.66, 0.1), at(createSun(0.5, 0.75, 1), -82, 0.78, 0.045), at(createIceGiant('0.55,0.20,0.60', '0.95,0.45,0.75', 0.5, 0.8), 100, 0.62, 0.2)],
      abyss: [at(createHole(), -64, 0.58, 0.2), at(createSun(0.6, 0.75, 1), 90, 0.74, 0.03)],
    };
    this.group.add(this.dome, this.stars);
    for (const b of Object.values(this.bodies).flat()) {
      b.mesh.frustumCulled = false;
      b.mesh.renderOrder = -20;
      this.group.add(b.mesh);
    }
    this.set('moon');
  }

  set(planet: PlanetId): void {
    this.planet = planet;
    const u = this.dome.material.uniforms;
    const airy = planet === 'venus' || planet === 'mars';
    u.uKind.value = planet === 'venus' ? 1 : planet === 'mars' ? 2 : 0;
    const tint: Partial<Record<PlanetId, [number[], number[]]>> = {
      moon: [[0.02, 0.05, 0.16], [0.09, 0.04, 0.18]], mercury: [[0.14, 0.07, 0.02], [0.2, 0.1, 0.03]], io: [[0.12, 0.09, 0.02], [0.16, 0.05, 0.1]],
      europa: [[0.01, 0.1, 0.2], [0.03, 0.2, 0.24]], iapetus: [[0.09, 0.06, 0.14], [0.16, 0.1, 0.07]], miranda: [[0.01, 0.12, 0.13], [0.04, 0.2, 0.15]],
      triton: [[0.05, 0.05, 0.24], [0.2, 0.05, 0.2]], pluto: [[0.06, 0.05, 0.13], [0.14, 0.08, 0.1]], jungle: [[0.04, 0.26, 0.24], [0.34, 0.07, 0.4]], abyss: [[0.22, 0.05, 0.24], [0.3, 0.13, 0.04]],
    };
    u.uTintA.value.fromArray(tint[planet]?.[0] ?? [0, 0, 0]);
    u.uTintB.value.fromArray(tint[planet]?.[1] ?? [0, 0, 0]);
    // У каждой планеты свой наклон оси: созвездия на небе повёрнуты по-своему
    const k = Object.keys(this.bodies).indexOf(planet);
    this.stars.rotation.set(k * 1.3, k * 2.1, k * 0.7);
    this.stars.material.color.setScalar(planet === 'abyss' ? 1.6 : planet === 'jungle' ? 1.3 : 1);
    this.stars.visible = !airy;
    for (const [id, list] of Object.entries(this.bodies)) for (const b of list) b.mesh.visible = id === planet;
  }

  /** Тела закреплены по азимуту: камера поворачивается, и они проплывают мимо */
  update(cam: THREE.PerspectiveCamera, time: number, dt: number): void {
    const u = this.dome.material.uniforms;
    u.uTime.value = time;
    this.bolt = Math.max(0, this.bolt - dt * 3.2);
    if (this.planet === 'venus' && dt > 0 && (this.nextBolt -= dt) <= 0) {
      this.nextBolt = Math.random() < 0.35 ? 0.16 : 2.5 + Math.random() * 6;
      this.bolt = 1;
      u.uBolt.value.set((Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.4), 0.65 + Math.random() * 0.3, 1);
      if (this.nextBolt > 1) this.onThunder();
    }
    u.uBolt.value.z = this.bolt ** 2;
    const f = cam.getWorldDirection(new THREE.Vector3());
    const yaw = Math.atan2(f.z, f.x);
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    u.uYaw.value = yaw * 1.2;
    u.uHorizon.value = 0.4;
    const half = tan * 600;
    // Чем круче камера смотрит вниз, тем выше к краю кадра прижато небо
    const lift = Math.max(0, -f.y - 0.35) * 0.5;
    for (const b of this.bodies[this.planet]) {
      const a = Math.atan2(Math.sin((b.az * Math.PI) / 180 - yaw), Math.cos((b.az * Math.PI) / 180 - yaw));
      b.mesh.visible = Math.abs(a) < 1.35;
      if (!b.mesh.visible) continue;
      b.mesh.position.set(Math.tan(a) * 600, (b.y + lift) * half, -600).applyMatrix4(cam.matrixWorld);
      b.mesh.quaternion.copy(cam.quaternion);
      b.mesh.scale.setScalar(half * b.size);
      b.mesh.material.uniforms.uTime.value = time;
    }
  }
}
