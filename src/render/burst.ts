import * as THREE from 'three';
import { groundHeight } from './terrain';
import type { GroundLayer } from './groundLayer';

const SPRITES = 1100;
const BLOBS = 260;
const SPLATS = 110;

interface Sprite {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size: number; grow: number;
  age: number; life: number;
  r: number; g: number; b: number;
  alpha: number;
  /** 0 - облако пыли, 1 - светящаяся искра, 2 - вспышка, 3 - кольцо по земле */
  kind: number;
  gravity: number;
  drag: number;
}
interface Blob {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size: number; age: number; life: number;
  color: THREE.Color;
}
interface Splat {
  x: number; z: number; radius: number; seed: number; age: number; color: THREE.Color;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Слизь, пыль, искры и вспышки */
export class Effects {
  readonly group = new THREE.Group();
  /** Сила тряски камеры, сама затухает */
  shake = 0;
  /** Толпа на поле, 0..1: эффектов становится меньше, чтобы было видно, кто где */
  crowd = 0;
  /** Большие летящие куски слизи, задаются каждый кадр */
  readonly lumps: { x: number; y: number; z: number; size: number; color: THREE.Color }[] = [];
  private readonly sprites: Sprite[] = [];
  private readonly blobs: Blob[] = [];
  private readonly splats: Splat[] = [];
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly aPos = new THREE.InstancedBufferAttribute(new Float32Array(SPRITES * 4), 4);
  private readonly aCol = new THREE.InstancedBufferAttribute(new Float32Array(SPRITES * 4), 4);
  private readonly aKind = new THREE.InstancedBufferAttribute(new Float32Array(SPRITES * 2), 2);
  private readonly goo: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(private readonly layer: GroundLayer) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setIndex(quad.getIndex());
    for (const [n, a] of [['aPos', this.aPos], ['aCol', this.aCol], ['aKind', this.aKind]] as const) {
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, a);
    }
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aPos, aCol; attribute vec2 aKind;
        varying vec2 vP; varying vec4 vC; varying vec2 vK;
        void main() {
          vP = position.xy; vC = aCol; vK = aKind;
          vec4 mv;
          if (aKind.x > 2.5) mv = modelViewMatrix * vec4(aPos.xyz + vec3(position.x, 0.0, position.y) * aPos.w, 1.0);
          else { mv = modelViewMatrix * vec4(aPos.xyz, 1.0); mv.xy += position.xy * aPos.w; }
          gl_Position = projectionMatrix * mv;
          // Вспышки рисуются поверх всего: грунт не должен срезать их пополам
          if (aKind.x > 1.5 && aKind.x < 2.5) gl_Position.z = -0.98 * gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec4 vC; varying vec2 vK;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
        void main() {
          float d = length(vP);
          if (d > 1.0) discard;
          float a;
          if (vK.x < 0.5) { a = (1.0 - d) * (0.35 + n(vP * 2.2 + vK.y * 40.0) * 0.9); a *= smoothstep(1.0, 0.5, d); }
          else if (vK.x < 1.5) a = pow(1.0 - d, 2.2);
          else if (vK.x < 2.5) a = pow(1.0 - d, 3.0);
          else a = smoothstep(0.55, 0.88, d) * smoothstep(1.0, 0.9, d) * (0.5 + 0.7 * n(vP * 5.0 + vK.y * 9.0));
          // Пыль закрывает фон, искры и вспышки только добавляют свет
          gl_FragColor = vec4(vC.rgb * a * vC.a, (vK.x < 0.5 || vK.x > 2.5) ? a * vC.a : 0.0);
        }`,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;

    this.goo = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 2),
      new THREE.MeshStandardMaterial({ roughness: 0.08, metalness: 0 }),
      BLOBS + 60,
    );
    // Капли светятся своим цветом
    (this.goo.material as THREE.Material).onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * 1.5;',
      );
    };
    this.goo.setColorAt(0, new THREE.Color());
    this.goo.count = 0;
    this.goo.castShadow = true;
    this.goo.frustumCulled = false;
    this.group.add(mesh, this.goo);
  }

  clear(): void {
    this.sprites.length = this.blobs.length = this.splats.length = 0;
    this.shake = 0;
  }

  private sprite(s: Partial<Sprite> & Pick<Sprite, 'x' | 'y' | 'z' | 'size' | 'life'>): void {
    if (this.sprites.length >= SPRITES) this.sprites.shift();
    this.sprites.push({
      vx: 0, vy: 0, vz: 0, grow: 0, age: 0, r: 0.1, g: 0.1, b: 0.11, alpha: 0.5, kind: 0, gravity: 0, drag: 2, ...s,
    });
  }

  /** Пара глаз в темноте норы */
  eyes(x: number, z: number, bright: number, c: readonly number[]): void {
    for (const s of [-0.17, 0.17])
      this.sprite({ x: x + s, y: groundHeight(x, z) - 0.7, z, size: 0.13, life: 0.03, r: c[0] * 5 * bright, g: c[1] * 5 * bright, b: c[2] * 5 * bright, alpha: 1, kind: 1 });
  }

  /** Клуб лунной пыли; lit - попадает ли он в луч */
  dust(x: number, z: number, size: number, lit = false, vx = 0, vz = 0): void {
    const k = lit ? 1 : 0;
    this.sprite({
      x: x + rand(-0.15, 0.15), y: groundHeight(x, z) + size * 0.3, z: z + rand(-0.15, 0.15),
      vx: vx + rand(-0.4, 0.4), vy: rand(0.2, 0.7), vz: vz + rand(-0.4, 0.4),
      size: size * 0.5, grow: size * 1.1, life: rand(0.5, 0.95),
      r: 0.12 + k * 0.6, g: 0.125 + k * 0.45, b: 0.15 + k * 0.25, alpha: 0.32, gravity: 0.6,
    });
  }

  /** Монстр роет ход наружу */
  dig(x: number, z: number, radius: number): void {
    const a = Math.random() * Math.PI * 2;
    const r = radius * rand(0.5, 1.1);
    this.dust(x + Math.cos(a) * r, z + Math.sin(a) * r, radius * 0.7, false, Math.cos(a) * 1.2, Math.sin(a) * 1.2);
  }

  thud(x: number, z: number, radius: number): void {
    for (let i = 0; i < 7; i++) this.dust(x, z, radius * 0.7, false, rand(-1.5, 1.5), rand(-1.5, 1.5));
  }

  /** Монстр лопнул. nx, nz - направление на стену, power 0..1 - размер взрыва */
  pop(x: number, z: number, radius: number, slime: number, nx: number, nz: number, power: number): void {
    const c = new THREE.Color(slime);
    const calm = 1 - this.crowd * 0.65;
    const y = groundHeight(x, z) + radius;
    const hot = (k: number) => ({ r: c.r * k + k * 0.12, g: c.g * k + k * 0.12, b: c.b * k + k * 0.12 });
    this.sprite({ x, y, z, size: radius * 2, grow: radius * 9 * calm, life: 0.28, ...hot(5 * calm), alpha: 1, kind: 2 });
    this.sprite({ x, y, z, size: radius * 3, grow: radius * 3 * calm, life: 0.75, ...hot(0.9 * calm), alpha: 1, kind: 2 });
    this.sprite({ x, y: groundHeight(x, z) + 0.12, z, size: radius * 0.6, grow: radius * 7, life: 0.5, r: 0.3, g: 0.3, b: 0.34, alpha: 0.55, kind: 3 });

    const n = Math.round((14 + power * 46) * calm);
    for (let i = 0; i < n && this.blobs.length < BLOBS; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(1.5, 7) * Math.sqrt(radius);
      this.blobs.push({
        x: x + Math.cos(a) * radius * 0.4, y: y + rand(-0.3, 0.5) * radius, z: z + Math.sin(a) * radius * 0.4,
        vx: Math.cos(a) * s - nx * s * 0.8, vy: rand(1.5, 7.5) * Math.sqrt(radius), vz: Math.sin(a) * s - nz * s * 0.8,
        size: rand(0.05, 0.22) * radius ** 0.8, age: 0, life: rand(1.1, 2.2), color: c,
      });
    }
    for (let i = 0; i < (12 + power * 40) * calm; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(3, 13) * Math.sqrt(radius);
      this.sprite({
        x, y, z, vx: Math.cos(a) * s - nx * s * 0.5, vy: rand(0, 9), vz: Math.sin(a) * s - nz * s * 0.5,
        size: rand(0.05, 0.13), life: rand(0.3, 0.9), ...hot(4), alpha: 1, kind: 1, gravity: 7, drag: 1.5,
      });
    }
    for (let i = 0; i < (5 + power * 9) * calm; i++) this.dust(x, z, radius * rand(0.7, 1.4), false, rand(-3, 3), rand(-3, 3));

    this.splat(x - nx * radius * 0.6, z - nz * radius * 0.6, radius * rand(2, 2.5), c);
    this.shake = Math.min(1, this.shake + power * power * 0.9 * calm);
  }

  /** Вспышка фонаря: ослепительный шар света и пыльная волна во все стороны */
  flash(x = 0, z = 0): void {
    this.sprite({ x, y: 2, z, size: 6, grow: 90, life: 0.4, r: 4, g: 3.6, b: 2.8, alpha: 1, kind: 2 });
    this.sprite({ x, y: 2, z, size: 14, grow: 16, life: 0.9, r: 0.9, g: 0.7, b: 0.42, alpha: 1, kind: 2 });
    this.sprite({ x, y: 0.25, z, size: 1.5, grow: 34, life: 0.95, r: 0.85, g: 0.72, b: 0.5, alpha: 0.8, kind: 3 });
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      this.dust(x + Math.cos(a) * 1.4, z + Math.sin(a) * 1.4, 1.1, true, Math.cos(a) * rand(9, 17), Math.sin(a) * rand(9, 17));
    }
    this.shake = Math.min(1, this.shake + 0.35);
  }

  /** Метеорит летит: left - сколько секунд до удара, warn - сколько всего было */
  meteor(x: number, z: number, left: number, warn: number, radius: number, kind = 'meteor'): void {
    const k = left / warn;
    const pulse = 0.75 + 0.25 * Math.sin(left * 14);
    this.layer.warning(x, z, radius * 1.09, k, 1.3 * pulse, 0.32 * pulse, 0.08 * pulse);
    if (kind === 'lava') {
      if (Math.random() < 0.5) this.sprite({ x: x + rand(-1, 1), y: groundHeight(x, z), z: z + rand(-1, 1), vy: rand(1, 3), size: rand(0.1, 0.25), life: 0.6, r: 4, g: 1.1, b: 0.15, alpha: 1, kind: 1 });
      return;
    }
    const fly = 0.75; // столько секунд видно сам полёт
    if (left > fly) return;
    const t = left / fly;
    const px = x + 9 * t;
    const py = groundHeight(x, z) + 24 * t;
    const pz = z - 12 * t;
    this.sprite({ x: px, y: py, z: pz, size: 0.95, life: 0.05, r: 9, g: 5, b: 2, alpha: 1, kind: 1 });
    for (let i = 0; i < 3; i++)
      this.sprite({
        x: px + rand(-0.2, 0.2), y: py + rand(-0.2, 0.2), z: pz + rand(-0.2, 0.2),
        size: rand(0.3, 0.7), life: rand(0.25, 0.6), r: 3.2, g: 1.1, b: 0.25, alpha: 1, kind: 1,
      });
    this.sprite({ x: px, y: py, z: pz, size: 0.5, grow: 1.6, life: 0.8, r: 0.16, g: 0.13, b: 0.12, alpha: 0.4 });
  }

  /** Пыльный вихрь: столб крутящегося песка */
  twister(x: number, z: number, time: number, ice = false): void {
    const tint = ice ? { r: 0.55, g: 1.1, b: 1.7 } : { r: 0.95, g: 0.6, b: 0.4 };
    if (ice) this.sprite({ x: x + rand(-2, 2), y: rand(0.2, 4), z: z + rand(-2, 2), vy: 1, size: rand(0.05, 0.14), life: 0.5, r: 2, g: 4, b: 6, alpha: 1, kind: 1 });
    for (let i = 0; i < 7; i++) {
      const h = Math.random() ** 1.3 * 6;
      const a = time * 9 + rand(0, 6.28);
      const r = 0.4 + h * 0.36;
      this.sprite({ x: x + Math.cos(a) * r, y: h + 0.2, z: z + Math.sin(a) * r, vx: -Math.sin(a) * 7, vz: Math.cos(a) * 7, vy: 1.5, size: 0.5 + h * 0.12, grow: 0.8, life: 0.45, ...tint, alpha: 0.5 });
    }
    this.layer.shadow(x, z, 2.4, 0.5);
  }

  /** Бонус лежит и светится; hold - насколько собран */
  bonus(x: number, z: number, c: THREE.Color, hold: number, time: number): void {
    const p = 1 + 0.25 * Math.sin(time * 5);
    this.layer.warning(x, z, 1.1, 1 - hold, c.r * p, c.g * p, c.b * p);
    this.sprite({ x, y: 1.1, z, size: 1.1 + hold, life: 0.03, r: c.r, g: c.g, b: c.b, alpha: 0.8, kind: 1 });
  }

  meteorHit(x: number, z: number, kind = 'meteor'): void {
    const y = groundHeight(x, z);
    if (kind === 'lava')
      for (let i = 0; i < 70; i++)
        this.sprite({ x: x + rand(-0.7, 0.7), y, z: z + rand(-0.7, 0.7), vx: rand(-2, 2), vz: rand(-2, 2), vy: rand(6, 19), size: rand(0.2, 0.5), life: rand(0.6, 1.5), r: 5, g: 1.3, b: 0.15, alpha: 1, kind: 1, gravity: 16, drag: 0.5 });
    this.sprite({ x, y: y + 1, z, size: 4, grow: 26, life: 0.3, r: 8, g: 4.5, b: 2, alpha: 1, kind: 2 });
    this.sprite({ x, y: y + 1, z, size: 5, grow: 6, life: 0.9, r: 1.8, g: 0.7, b: 0.2, alpha: 1, kind: 2 });
    this.sprite({ x, y: y + 0.2, z, size: 1, grow: 17, life: 0.7, r: 0.6, g: 0.5, b: 0.45, alpha: 0.7, kind: 3 });
    for (let i = 0; i < 44; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(3, 15);
      this.sprite({
        x, y: y + 0.3, z, vx: Math.cos(a) * s, vy: rand(3, 14), vz: Math.sin(a) * s,
        size: rand(0.06, 0.18), life: rand(0.5, 1.3), r: 5, g: 2.2, b: 0.6, alpha: 1, kind: 1, gravity: 11, drag: 1,
      });
    }
    for (let i = 0; i < 22; i++) this.dust(x, z, rand(1.2, 2.6), false, rand(-6, 6), rand(-6, 6));
    this.splat(x, z, 2.1, new THREE.Color(1.0, 0.28, 0.04));
    this.shake = Math.min(1, this.shake + 0.85);
  }

  /** Струя огнемёта */
  flame(x: number, y: number, z: number, heading: number): void {
    for (let i = 0; i < 4; i++) {
      const a = heading + rand(-0.2, 0.2);
      const v = rand(9, 14);
      this.sprite({ x: x + Math.cos(heading) * 1.7, y: y + rand(-0.05, 0.05), z: z + Math.sin(heading) * 1.7, vx: Math.cos(a) * v, vy: rand(-1.6, 1), vz: Math.sin(a) * v, size: rand(0.2, 0.35), grow: 3.2, life: rand(0.3, 0.52), r: 4.4, g: rand(1, 2.2), b: 0.25, alpha: 0.9, kind: 1, drag: 0.8 });
    }
    if (Math.random() < 0.4) this.sprite({ x: x + Math.cos(heading) * 5, y: y + 0.6, z: z + Math.sin(heading) * 5, vy: 1.6, size: 0.5, grow: 1.4, life: 0.8, r: 0.1, g: 0.08, b: 0.08, alpha: 0.4 });
  }

  /** Облако чихательного газа */
  gas(x: number, z: number, radius: number, k: number): void {
    const a = rand(0, 6.28);
    const d = Math.sqrt(Math.random()) * radius;
    this.sprite({ x: x + Math.cos(a) * d, y: groundHeight(x, z) + rand(0.3, 1.8), z: z + Math.sin(a) * d, vx: rand(-0.5, 0.5), vy: rand(0, 0.5), vz: rand(-0.5, 0.5), size: 0.8, grow: 1.3, life: 1.1, r: 0.55, g: 1.0, b: 0.14, alpha: 0.42 * k });
    this.layer.warning(x, z, radius, 1, 0.35 * k, 0.8 * k, 0.1 * k);
  }

  /** Столб гейзера */
  geyser(x: number, z: number, c: THREE.Color): void {
    const y = groundHeight(x, z);
    for (let i = 0; i < 6; i++)
      this.sprite({ x: x + rand(-0.5, 0.5), y, z: z + rand(-0.5, 0.5), vx: rand(-1.3, 1.3), vy: rand(9, 17), vz: rand(-1.3, 1.3), size: rand(0.25, 0.5), grow: 1.6, life: rand(0.7, 1.2), r: c.r, g: c.g, b: c.b, alpha: 0.75, gravity: 6, drag: 0.4 });
    this.sprite({ x, y: y + rand(1, 7), z, size: 0.8, life: 0.12, r: c.r * 1.2, g: c.g * 1.2, b: c.b * 1.2, alpha: 0.7, kind: 1 });
  }

  /** Лава: лужа или кусок реки */
  lava(x: number, z: number, radius: number, k: number, c: readonly number[], seed: number): void {
    this.layer.slime(x, z, radius, seed, c[0] * 1.5 * k, c[1] * 1.5 * k, c[2] * 1.5 * k);
    if (Math.random() < 0.07 * k) this.sprite({ x: x + rand(-radius, radius) * 0.6, y: groundHeight(x, z) + 0.1, z: z + rand(-radius, radius) * 0.6, vy: rand(1.5, 5), vx: rand(-1, 1), vz: rand(-1, 1), size: rand(0.07, 0.2), life: rand(0.4, 1), r: c[0] * 4, g: c[1] * 4, b: c[2] * 4, alpha: 1, kind: 1, gravity: 7 });
  }

  /** Фонтан из жерла вулкана */
  fountain(x: number, y: number, z: number, c: readonly number[]): void {
    for (let i = 0; i < 5; i++)
      this.sprite({ x: x + rand(-0.4, 0.4), y, z: z + rand(-0.4, 0.4), vx: rand(-4.5, 4.5), vy: rand(8, 19), vz: rand(-4.5, 4.5), size: rand(0.2, 0.55), life: rand(1, 2.2), r: c[0] * 4.5, g: c[1] * 4.5, b: c[2] * 4.5, alpha: 1, kind: 1, gravity: 11, drag: 0.2 });
    if (Math.random() < 0.5) this.sprite({ x, y: y + 1, z, vx: rand(-1, 1), vy: 5, vz: rand(-1, 1), size: 1.4, grow: 2.6, life: 2.6, r: 0.16, g: 0.12, b: 0.12, alpha: 0.5 });
  }

  /** Огненный ком короля */
  ball(x: number, y: number, z: number, heat: number): void {
    const c = heat > 0 ? { r: 6, g: 6, b: 5 } : { r: 5, g: 1.2, b: 0.4 };
    this.sprite({ x, y, z, size: 0.75 + heat, life: 0.07, ...c, alpha: 1, kind: 1 });
    this.sprite({ x: x + rand(-0.2, 0.2), y: y + rand(-0.2, 0.2), z: z + rand(-0.2, 0.2), vy: 0.7, size: rand(0.2, 0.45), life: 0.5, r: 3, g: 0.9, b: 0.2, alpha: 0.9, kind: 1 });
  }

  /** Клуб дыма: чёрт исчез или появился */
  smoke(x: number, z: number, radius: number): void {
    for (let i = 0; i < 14; i++)
      this.sprite({ x: x + rand(-0.4, 0.4) * radius, y: groundHeight(x, z) + rand(0.2, 2) * radius, z: z + rand(-0.4, 0.4) * radius, vx: rand(-1.6, 1.6), vy: rand(0.4, 2), vz: rand(-1.6, 1.6), size: 0.6 * radius, grow: 1.6, life: rand(0.5, 1), r: 0.35, g: 0.08, b: 0.12, alpha: 0.6 });
    for (let i = 0; i < 12; i++) this.sprite({ x, y: groundHeight(x, z) + radius, z, vx: rand(-4, 4), vy: rand(1, 6), vz: rand(-4, 4), size: 0.09, life: 0.7, r: 6, g: 1.6, b: 0.3, alpha: 1, kind: 1, gravity: 6 });
  }

  /** Осколки льда */
  shards(x: number, z: number, radius: number): void {
    for (let i = 0; i < 26; i++) this.sprite({ x, y: groundHeight(x, z) + radius, z, vx: rand(-7, 7), vy: rand(1, 9), vz: rand(-7, 7), size: rand(0.08, 0.2), life: rand(0.5, 1.1), r: 1.6, g: 4, b: 6, alpha: 1, kind: 1, gravity: 10 });
  }

  /** Разноцветное конфетти */
  confetti(x: number, y: number, z: number, n: number, spread = 7): void {
    n *= 1 - this.crowd * 0.75;
    for (let i = 0; i < n; i++) {
      const c = new THREE.Color().setHSL(Math.random(), 1, 0.55);
      const a = rand(0, Math.PI * 2);
      const s = rand(0.3, 1) * spread;
      this.sprite({ x, y, z, vx: Math.cos(a) * s, vy: rand(4, 13), vz: Math.sin(a) * s, size: rand(0.08, 0.2), life: rand(0.9, 2.2), r: c.r * 3, g: c.g * 3, b: c.b * 3, alpha: 1, kind: 1, gravity: 9, drag: 1.2 });
    }
  }

  /** Взрыв бочки или бомбули */
  boom(x: number, z: number, radius: number): void {
    const y = groundHeight(x, z);
    this.sprite({ x, y: y + 1, z, size: radius * 0.8, grow: radius * 7, life: 0.32, r: 7, g: 3.4, b: 1, alpha: 1, kind: 2 });
    this.sprite({ x, y: y + 0.2, z, size: 0.8, grow: radius * 3.4, life: 0.6, r: 1.6, g: 0.8, b: 0.3, alpha: 0.9, kind: 3 });
    for (let i = 0; i < 46 * (1 - this.crowd * 0.5); i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(3, 13);
      this.sprite({ x, y: y + 0.6, z, vx: Math.cos(a) * s, vy: rand(1, 11), vz: Math.sin(a) * s, size: rand(0.1, 0.35), life: rand(0.35, 1), r: 6, g: rand(1.4, 3.6), b: 0.5, alpha: 1, kind: 1, gravity: 9, drag: 1.4 });
    }
    for (let i = 0; i < 16; i++) this.dust(x, z, rand(1, 2.2), true, rand(-5, 5), rand(-5, 5));
    this.shake = Math.min(1, this.shake + 0.6);
  }

  /** Шлейф: светящийся след за быстрым, летящим или схваченным */
  trail(x: number, y: number, z: number, size: number, c: THREE.Color): void {
    this.sprite({ x: x + rand(-0.1, 0.1), y: y + rand(-0.1, 0.1), z: z + rand(-0.1, 0.1), size, life: 0.4, r: c.r * 1.4, g: c.g * 1.4, b: c.b * 1.4, alpha: 0.5, kind: 1 });
  }

  /** Кольцо пыли от приземления */
  land(x: number, z: number, radius: number): void {
    this.sprite({ x, y: groundHeight(x, z) + 0.12, z, size: radius * 0.6, grow: radius * 5, life: 0.4, r: 0.5, g: 0.5, b: 0.6, alpha: 0.5, kind: 3 });
    for (let i = 0; i < 5; i++) this.dust(x, z, radius * 0.6, false, rand(-2, 2), rand(-2, 2));
    if (radius > 0.9) this.shake = Math.min(1, this.shake + 0.3);
  }

  /** Луч притяжения от перчатки к схваченному */
  tether(x: number, y: number, z: number, mx: number, mz: number): void {
    for (let i = 1; i < 14; i++) {
      const k = i / 14;
      this.sprite({ x: mx + (x - mx) * k + rand(-0.06, 0.06), y: 1.7 + (y - 1.7) * k + Math.sin(k * 3.14) * 0.5, z: mz + (z - mz) * k + rand(-0.06, 0.06), size: 0.16, life: 0.05, r: 0.5, g: 2.2, b: 3.2, alpha: 1, kind: 1 });
    }
  }

  /** Искорки за золотым лунатиком */
  glitter(x: number, z: number, radius: number): void {
    this.sprite({
      x: x + rand(-radius, radius), y: groundHeight(x, z) + rand(0.2, 1.8), z: z + rand(-radius, radius),
      vy: rand(0.4, 1.2), size: rand(0.05, 0.12), life: rand(0.4, 0.9), r: 5, g: 3.2, b: 0.8, alpha: 1, kind: 1,
    });
  }

  /** Кусок шлёпнулся */
  /** Ударная волна жабы: светящийся гребень поперёк движения */
  wave(x: number, z: number, vx: number, vz: number, heat: number): void {
    const d = Math.hypot(vx, vz) || 1;
    const [bx, bz] = [-vx / d, -vz / d];
    const [tx, tz] = [-bz, bx];
    for (let i = -7; i <= 7; i++) {
      const s = i * 0.2;
      const b = Math.abs(i) * 0.05;
      const px = x + tx * s + bx * b;
      const pz = z + tz * s + bz * b;
      const c = heat > 0 ? { r: 6, g: 6, b: 4 } : { r: 1.2, g: 5, b: 1 };
      this.sprite({ x: px, y: groundHeight(px, pz) + 0.45 + Math.cos(i * 0.22) * 0.5, z: pz, size: 0.42 + heat * 0.3, life: 0.08, ...c, alpha: 1, kind: 1 });
      if (Math.random() < 0.25) this.dust(px, pz, 0.7, true, bx * 1.5, bz * 1.5);
    }
  }

  /** Цепочка огоньков: показывает, куда король помчится */
  arrow(x: number, z: number, tx: number, tz: number, time: number, r: number, g: number, b: number): void {
    const d = Math.hypot(x - tx, z - tz) || 1;
    for (let s = d - 1.5; s > 0.8; s -= 0.8) {
      const k = 0.5 + 0.5 * Math.sin(s * 2 + time * 14);
      const [px, pz] = [tx + ((x - tx) / d) * s, tz + ((z - tz) / d) * s];
      this.sprite({ x: px, y: groundHeight(px, pz) + 0.25, z: pz, size: 0.26 + k * 0.26, life: 0.08, r: r * (0.4 + k), g: g * (0.4 + k), b: b * (0.4 + k), alpha: 1, kind: 1 });
    }
  }

  /** Большой кусок шлёпнулся: пятно и брызги */
  plop(x: number, z: number, size: number, slime: number): void {
    const c = new THREE.Color(slime);
    this.splat(x, z, size * 3, c);
    for (let i = 0; i < 9; i++) this.sprite({ x, y: groundHeight(x, z) + 0.3, z, vx: rand(-5, 5), vy: rand(2, 7), vz: rand(-5, 5), size: rand(0.08, 0.2), life: rand(0.3, 0.7), r: c.r * 3, g: c.g * 3, b: c.b * 3, alpha: 1, kind: 1, gravity: 12 });
    this.dust(x, z, size, false);
  }

  splash(x: number, z: number, size: number, slime: number): void {
    this.splat(x, z, size * 2.6, new THREE.Color(slime));
  }

  private splat(x: number, z: number, radius: number, color: THREE.Color): void {
    if (this.splats.length >= SPLATS) this.splats.shift();
    this.splats.push({ x, z, radius, seed: Math.random(), age: 0, color });
  }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 1.8 * (0.4 + this.shake));
    let n = 0;
    for (let i = this.sprites.length - 1; i >= 0; i--) {
      const s = this.sprites[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.sprites.splice(i, 1);
        continue;
      }
      const k = Math.exp(-s.drag * dt);
      s.vx *= k;
      s.vz *= k;
      s.vy = s.vy * (s.kind === 0 ? k : 1) - s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.size += s.grow * dt * (1 - s.age / s.life);
      const f = 1 - s.age / s.life;
      this.aPos.setXYZW(n, s.x, s.y, s.z, s.size);
      this.aCol.setXYZW(n, s.r, s.g, s.b, s.alpha * (s.kind === 0 ? f * Math.min(1, s.age * 12) : f * f));
      this.aKind.setXY(n, s.kind, (i * 0.137) % 1);
      n++;
    }
    this.geo.instanceCount = n;
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aKind.needsUpdate = true;

    for (let i = this.blobs.length - 1; i >= 0; i--) {
      const b = this.blobs[i];
      b.age += dt;
      b.vy -= 13 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      const floor = groundHeight(b.x, b.z) + b.size * 0.4;
      if (b.y < floor && b.vy < 0) {
        b.y = floor;
        // Крупные капли при первом шлепке оставляют пятно
        if (b.vy < -3 && b.size > 0.13) this.splat(b.x, b.z, b.size * 3, b.color);
        b.vy *= -0.3;
        b.vx *= 0.35;
        b.vz *= 0.35;
      }
      if (b.age > b.life) this.blobs.splice(i, 1);
    }
    this.goo.count = this.blobs.length;
    this.blobs.forEach((b, i) => {
      const k = b.size * (1 - (b.age / b.life) ** 4);
      const speed = Math.hypot(b.vx, b.vy, b.vz);
      const stretch = 1 + Math.min(1.2, speed * 0.09); // в полёте капля вытягивается
      this.v.set(b.vx, b.vy, b.vz).divideScalar(speed || 1);
      this.q.setFromUnitVectors(this.up, this.v);
      this.m.compose(new THREE.Vector3(b.x, b.y, b.z), this.q, new THREE.Vector3(k / Math.sqrt(stretch), k * stretch, k / Math.sqrt(stretch)));
      this.goo.setMatrixAt(i, this.m);
      this.goo.setColorAt(i, b.color);
    });
    this.lumps.slice(0, 60).forEach((l, i) => {
      const n = this.blobs.length + i;
      const w = 1 + 0.18 * Math.sin(l.x * 5 + l.z * 4); // кусок колышется в полёте
      this.q.identity();
      this.m.compose(new THREE.Vector3(l.x, l.y, l.z), this.q, new THREE.Vector3(l.size * w, l.size / w, l.size * w));
      this.goo.setMatrixAt(n, this.m);
      this.goo.setColorAt(n, l.color);
      this.goo.count = n + 1;
      if (dt > 0) this.sprite({ x: l.x, y: l.y, z: l.z, size: l.size * 0.6, life: 0.22, r: l.color.r * 1.5, g: l.color.g * 1.5, b: l.color.b * 1.5, alpha: 0.6, kind: 1 });
    });
    this.goo.instanceMatrix.needsUpdate = true;
    if (this.goo.instanceColor) this.goo.instanceColor.needsUpdate = true;

    for (let i = this.splats.length - 1; i >= 0; i--) {
      const s = this.splats[i];
      s.age += dt;
      const life = 38;
      if (s.age > life) {
        this.splats.splice(i, 1);
        continue;
      }
      const spread = 1 - Math.exp(-s.age * 14);
      const glow = (s.age < 0.5 ? 1.5 - s.age : 1) * Math.min(1, (life - s.age) / 8) * Math.max(0.5, 1.05 - s.age * 0.08);
      this.layer.slime(s.x, s.z, s.radius * spread, s.seed, s.color.r * glow, s.color.g * glow, s.color.b * glow);
    }
  }
}
