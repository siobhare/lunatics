import * as THREE from 'three';
import './shaderPatches';
import { DEG, makeRandom } from '../sim/math';

/** Высота фонаря над грунтом и вынос вперёд от центра человека */
export const LAMP_HEIGHT = 2.0;
export const LAMP_FORWARD = 1.0;

const TILT = 25 * DEG; // наклон оси прожектора вниз
const HALF_FOV = 50 * DEG; // половина вертикального угла
const EDGE = 1.7 * DEG; // ширина мягкой кромки луча
const REACH = 21;


/**
 * Фонарик: прожектор с маской. Обычный узкий прожектор, поднятый на высоту руки,
 * освещал бы грунт коротким пятном. Здесь конус по вертикали широкий, а маска
 * оставляет от него узкий сектор ровно с тем углом, по которому физика решает,
 * кто освещён. Поэтому видимая граница света совпадает с игровой.
 */
export class Beam {
  readonly light = new THREE.SpotLight(0xffd6a0, 10, 23, HALF_FOV, 0.25, 0);
  /** Объёмный свет в пыли: рисуется отдельным проходом поверх сцены */
  readonly volume = new THREE.Scene();
  readonly volumeMaterial: THREE.ShaderMaterial;
  readonly motes: THREE.Points;
  private readonly moteMaterial: THREE.ShaderMaterial;
  private readonly shape: THREE.Mesh;
  private readonly mask: THREE.DataTexture;
  private halfAngle = 0;
  /** Бонус «широкий луч»: во сколько раз шире обычного */
  widen = 1;
  /** 0 - ночь, 1 - день: на солнце луч ярче */
  day = 0;
  /** Цвет луча: меняется в гардеробе */
  readonly tint = new THREE.Color(1, 0.78, 0.5);
  /** laser: 0 - обычный фонарь, 1 - лазер; turbo - турболуч ярче и белее */
  paint(k: number, turbo: number): void {
    const { r, g, b } = this.tint;
    const w = turbo * 0.35;
    const mix = (c: number, l: number) => (c + (1 - c) * w) * (1 - k) + l * k;
    this.light.color.setRGB(mix(r, 0.15), mix(g * 0.86, 1), mix(b * 0.7, 1));
    this.light.intensity = 10 + 16 * k + 9 * turbo + 24 * this.day;
    const v = 1 + turbo * 1.1 + this.day * 1.7;
    (this.volumeMaterial.uniforms.uTint.value as THREE.Vector3).set(mix(r, 0.1) * v, mix(g, 2.4) * v, mix(b, 3.9) * v);
  }
  /** Общие для пыли и объёмного света параметры луча */
  private readonly shared = {
    uLamp: { value: new THREE.Vector3() },
    uDir: { value: new THREE.Vector2(1, 0) },
    uHalf: { value: 0.1 },
    uEdge: { value: EDGE },
    uTime: { value: 0 },
  };

  constructor(detail: THREE.Texture) {
    const l = this.light;
    l.castShadow = true;
    l.shadow.mapSize.set(512, 2048);
    l.shadow.camera.near = 0.6;
    l.shadow.camera.far = 40;
    l.shadow.bias = -0.00025;
    l.shadow.normalBias = 0.05;
    l.shadow.radius = 2.2;
    this.mask = new THREE.DataTexture(new Float32Array(192 * 384 * 4), 192, 384, THREE.RGBAFormat, THREE.FloatType);
    this.mask.minFilter = this.mask.magFilter = THREE.LinearFilter;
    l.map = this.mask;

    this.volumeMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      defines: { STEPS: 14 },
      uniforms: {
        ...this.shared,
        uTint: { value: new THREE.Vector3(1, 0.78, 0.5) },
        uDepth: { value: null },
        uShadow: { value: null },
        uShadowMatrix: { value: new THREE.Matrix4() },
        uInvViewProj: { value: new THREE.Matrix4() },
        uCam: { value: new THREE.Vector3() },
        uResolution: { value: new THREE.Vector2() },
        uNoise: { value: detail },
      },
      vertexShader: /* glsl */ `
        void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        precision highp sampler2DShadow;
        uniform sampler2D uDepth, uNoise;
        uniform sampler2DShadow uShadow;
        uniform mat4 uShadowMatrix, uInvViewProj;
        uniform vec3 uCam, uLamp, uTint;
        uniform vec2 uDir, uResolution;
        uniform float uHalf, uEdge, uTime;
        float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        // Сужает отрезок луча зрения полупространством dot(n, p - o) <= 0
        void clip(vec3 n, vec3 o, vec3 d, inout float a, inout float b) {
          float den = dot(n, d); float dist = dot(n, o - uCam);
          if (abs(den) < 1e-5) { if (dist < 0.0) b = -1.0; return; }
          float t = dist / den;
          if (den > 0.0) b = min(b, t); else a = max(a, t);
        }
        void main() {
          vec2 uv = gl_FragCoord.xy / uResolution;
          float depth = texture2D(uDepth, uv).r;
          vec4 wp = uInvViewProj * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
          vec3 ray = wp.xyz / wp.w - uCam;
          float len = length(ray); ray /= len;
          float t0 = 0.0, t1 = len;
          vec3 side = vec3(-uDir.y, 0.0, uDir.x), fwd = vec3(uDir.x, 0.0, uDir.y);
          float ha = uHalf + uEdge;
          clip(side * cos(ha) - fwd * sin(ha), uLamp, ray, t0, t1);
          clip(-side * cos(ha) - fwd * sin(ha), uLamp, ray, t0, t1);
          clip(vec3(0.0, 1.0, 0.0), vec3(0.0, uLamp.y + 1.1, 0.0), ray, t0, t1);
          clip(fwd, uLamp + fwd * ${REACH.toFixed(1)}, ray, t0, t1);
          if (t1 <= t0) discard;
          float stepLen = (t1 - t0) / float(STEPS);
          float t = t0 + stepLen * ign(gl_FragCoord.xy);
          float sum = 0.0;
          for (int i = 0; i < STEPS; i++) {
            vec3 p = uCam + ray * t; t += stepLen;
            vec3 q = p - uLamp;
            float d = max(dot(q, fwd), 0.02);
            float ang = abs(atan(dot(q, side), d));
            float edge = 1.0 - smoothstep(uHalf - uEdge * 1.3, uHalf + uEdge * 0.4, ang);
            float axis = -d * d * 0.0185 - 1.25 * smoothstep(0.0, 9.0, d); // ось луча стелется вдоль планеты
            float thick = 0.10 + d * 0.07;
            float v = (q.y - axis) / thick;
            float dens = edge * exp(-v * v) * (0.30 + 1.6 / (1.0 + d * 0.42));
            if (dens < 0.004) continue;
            dens *= smoothstep(21.0, 9.0, d);
            float n = texture2D(uNoise, p.xz * 0.045 + vec2(uTime * 0.006, p.y * 0.05)).b
                    + texture2D(uNoise, p.xz * 0.013 - vec2(uTime * 0.004, p.y * 0.03)).b;
            dens *= 0.25 + n * n * 0.75;
            vec4 sc = uShadowMatrix * vec4(p, 1.0); sc.xyz /= sc.w;
            dens *= texture(uShadow, vec3(sc.xy, sc.z - 0.0004));
            sum += dens;
          }
          gl_FragColor = vec4(uTint * min(sum * stepLen, 6.0) * 0.17, 1.0);
        }`,
    });
    this.shape = new THREE.Mesh(new THREE.BufferGeometry(), this.volumeMaterial);
    this.shape.frustumCulled = false;
    this.volume.add(this.shape);

    // Пылинки
    const rnd = makeRandom(31);
    const n = 1500;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd());
      pos.set([Math.cos(a) * d * 13, 0.1 + rnd() ** 1.4 * 2.6, Math.sin(a) * d * 13], i * 3);
      seed[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.moteMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...this.shared, uPixel: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform vec3 uLamp; uniform vec2 uDir; uniform float uHalf, uEdge, uTime, uPixel;
        varying float vB;
        void main() {
          vec3 p = position;
          float t = uTime * (0.15 + aSeed * 0.25) + aSeed * 40.0;
          p += vec3(sin(t), sin(t * 0.7 + 2.0) * 0.5, cos(t * 0.9)) * 0.45;
          p.y -= dot(p.xz, p.xz) * 0.0185;
          vec3 q = p - uLamp;
          float d = q.x * uDir.x + q.z * uDir.y;
          float s = q.z * uDir.x - q.x * uDir.y;
          float in1 = d > 0.0 ? 1.0 - smoothstep(uHalf - uEdge, uHalf + uEdge * 0.3, abs(atan(s, d))) : 0.0;
          float v = (q.y + d * d * 0.0185 + 1.0 * smoothstep(0.0, 9.0, d)) / (0.25 + d * 0.09);
          vB = in1 * exp(-v * v) * (0.35 + 1.4 / (1.0 + d * 0.25)) * (0.4 + 0.6 * sin(t * 3.0 + aSeed * 9.0));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = vB > 0.01 ? uPixel * (1.6 + aSeed * 2.2) : 0.0;
          if (vB <= 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vB;
        void main() {
          float a = 1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a * max(vB, 0.0) * 1.3, 1.0);
        }`,
    });
    this.motes = new THREE.Points(geo, this.moteMaterial);
    this.motes.frustumCulled = false;
    this.setHalfAngle(8 * DEG);
  }

  setPixelScale(px: number): void {
    this.moteMaterial.uniforms.uPixel.value = px;
  }

  setHalfAngle(half: number): void {
    if (half === this.halfAngle) return;
    this.halfAngle = half;
    this.drawMask();
    // Пирамида, внутри которой лежит весь объёмный луч: рисуем только эти пиксели
    // С запасом: вдоль экрана луч в 3D-мире шире, чем вглубь
    const w = Math.tan(half * 1.25 + EDGE * 1.5) * REACH;
    const near = 0.12;
    const v = [
      [-0.1, 1.1, -near], [-0.1, 1.1, near], [-0.1, -2.2, -near], [-0.1, -2.2, near],
      [REACH, 1.1, -w], [REACH, 1.1, w], [REACH, -11, -w], [REACH, -11, w],
    ];
    const f = [0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5, 0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6];
    const g = this.shape.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
    g.setIndex(f);
  }

  /** Система отсчёта астронавта: X - его «север», Y - вверх от планеты, начало у ног */
  readonly frame = new THREE.Matrix4();
  readonly unframe = new THREE.Matrix4();

  /** aim - угол от «севера» */
  update(frame: THREE.Matrix4, aim: number, time: number): void {
    this.frame.copy(frame);
    this.unframe.copy(frame).invert();
    const half = this.halfAngle * this.widen;
    const l = this.light;
    l.shadow.aspect = Math.tan(half) / Math.tan(this.halfAngle);
    const cx = Math.cos(aim);
    const cz = Math.sin(aim);
    const lamp = this.shared.uLamp.value.set(cx * LAMP_FORWARD, LAMP_HEIGHT, cz * LAMP_FORWARD);
    l.position.copy(lamp).applyMatrix4(frame);
    l.target.position.set(cx * (LAMP_FORWARD + 10), LAMP_HEIGHT - 10 * Math.tan(TILT), cz * (LAMP_FORWARD + 10)).applyMatrix4(frame);
    l.target.updateMatrixWorld();
    l.shadow.camera.up.setFromMatrixColumn(frame, 1);
    const u = this.shared;
    u.uHalf.value = half;
    u.uDir.value.set(cx, cz);
    u.uTime.value = time;
    this.shape.position.copy(lamp);
    this.shape.rotation.y = -aim;
    this.shape.scale.z = this.widen * 1.1;
    for (const o of [this.volume, this.motes] as THREE.Object3D[]) {
      o.matrixAutoUpdate = false;
      o.matrix.copy(frame);
      o.matrixWorldNeedsUpdate = true;
    }
  }

  private drawMask(): void {
    const { width: w, height: h, data } = this.mask.image as { width: number; height: number; data: Float32Array };
    const tan = Math.tan(HALF_FOV);
    const aspect = this.light.shadow.mapSize.width / this.light.shadow.mapSize.height;
    const half = this.halfAngle;
    for (let j = 0; j < h; j++) {
      const v = ((j + 0.5) / h) * 2 - 1;
      const forward = Math.cos(TILT) + v * tan * Math.sin(TILT);
      const up = -Math.sin(TILT) + v * tan * Math.cos(TILT);
      for (let i = 0; i < w; i++) {
        const u = ((i + 0.5) / w) * 2 - 1;
        const side = u * tan * aspect;
        const azimuth = Math.abs(Math.atan2(side, forward));
        const edge = 1 - THREE.MathUtils.smoothstep(azimuth, half - EDGE, half + EDGE * 0.4);
        // Яркая сердцевина и чуть более тёмные края, как у настоящего рефлектора
        const core = 0.8 + 0.35 * Math.exp(-((azimuth / (half * 0.45)) ** 2));
        const dist = up < -0.02 ? Math.min(18, (LAMP_HEIGHT * Math.hypot(forward, side)) / -up) : 18;
        const gain = edge * core * (1.1 - 0.3 * (dist / 18));
        const k = (j * w + i) * 4;
        data[k] = data[k + 1] = data[k + 2] = gain;
        data[k + 3] = 1;
      }
    }
    this.mask.needsUpdate = true;
  }
}
