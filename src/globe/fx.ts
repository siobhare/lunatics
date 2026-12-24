import * as THREE from 'three';
import { type Globe, R } from './moon';
import { add, anyTangent, cross, dot, len, mul, type V, unit, v3 } from './vec';

const SPRITES = 1200;
const BLOBS = 240;
const DECALS = 220;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const any = (s: number): V => v3(rand(-s, s), rand(-s, s), rand(-s, s));
type RGB = readonly [number, number, number];

interface Sprite {
  p: V; v: V; size: number; grow: number; age: number; life: number; c: RGB; alpha: number;
  /** 0 - пыль, 1 - искра, 2 - вспышка */
  kind: number; gravity: number; drag: number;
}

/** Искры, пыль и слизь вокруг шара: «вниз» - это всегда к центру планеты */
export class Fx {
  readonly group = new THREE.Group();
  shake = 0;
  globe!: Globe;
  /** Куски слизи, которые летят сейчас: задаются каждый кадр */
  lumps: { p: V; size: number; c: THREE.Color }[] = [];
  private sprites: Sprite[] = [];
  private blobs: { p: V; v: V; size: number; age: number; life: number; c: THREE.Color }[] = [];
  private splats: { n: V; up: V; r: number; seed: number; age: number; c: THREE.Color }[] = [];
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly goo: THREE.InstancedMesh;
  private readonly flat = new THREE.InstancedBufferGeometry();
  private readonly fa: THREE.InstancedBufferAttribute[];
  private marks = 0;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    const attr = (g: THREE.InstancedBufferGeometry, name: string, size: number, count: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setIndex(quad.getIndex());
    this.attrs = [attr(this.geo, 'aPos', 4, SPRITES), attr(this.geo, 'aCol', 4, SPRITES), attr(this.geo, 'aKind', 2, SPRITES)];
    const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const dots = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      ...blend,
      vertexShader: /* glsl */ `
        attribute vec4 aPos, aCol; attribute vec2 aKind; varying vec2 vP, vK; varying vec4 vC;
        void main() {
          vP = position.xy; vC = aCol; vK = aKind;
          vec4 mv = modelViewMatrix * vec4(aPos.xyz, 1.0); mv.xy += position.xy * aPos.w;
          // Частица у самых глаз не должна закрывать весь экран
          vC.a *= smoothstep(0.4, 2.2, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP, vK; varying vec4 vC;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
        void main() {
          float d = length(vP); if (d > 1.0) discard;
          float a = vK.x < 0.5 ? (1.0 - d) * (0.35 + n(vP * 2.2 + vK.y * 40.0) * 0.9) * smoothstep(1.0, 0.5, d) : pow(1.0 - d, vK.x < 1.5 ? 2.2 : 3.0);
          gl_FragColor = vec4(vC.rgb * a * vC.a, vK.x < 0.5 ? a * vC.a : 0.0);
        }`,
    }));
    dots.frustumCulled = false;
    dots.renderOrder = 6;

    // Пятна на грунте гнутся вместе с планетой
    const patch = new THREE.PlaneGeometry(2, 2, 10, 10);
    this.flat.setAttribute('position', patch.getAttribute('position'));
    this.flat.setIndex(patch.getIndex());
    this.fa = [attr(this.flat, 'aAt', 4, DECALS), attr(this.flat, 'aTint', 4, DECALS), attr(this.flat, 'aLook', 2, DECALS), attr(this.flat, 'aUp', 3, DECALS)];
    const decals = new THREE.Mesh(this.flat, new THREE.ShaderMaterial({
      ...blend,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aAt, aTint; attribute vec2 aLook; attribute vec3 aUp; varying vec2 vP, vK; varying vec4 vT;
        void main() {
          vP = position.xy * 1.2; vT = aTint; vK = aLook;
          vec3 n = aUp;
          vec3 e = normalize(abs(n.y) < 0.9 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0)));
          // Лежит по склону и гнётся вместе с шаром
          vec3 o = (e * position.x + cross(n, e) * position.y) * aAt.w * 1.2;
          vec3 p = aAt.xyz + o + n * (0.05 - dot(o, o) / 52.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * vec4(mv.xyz * max(0.6, 1.0 - 0.3 / length(mv.xyz)), 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP, vK; varying vec4 vT;
        float h(float n) { return fract(sin(n) * 43758.5453); }
        void main() {
          float d = length(vP), seed = vK.y;
          if (vK.x < 0.5) { float s = 1.0 - smoothstep(0.15, 1.0, d); gl_FragColor = vec4(0.0, 0.0, 0.0, s * s * vT.a); return; }
          if (vK.x < 1.5) {
            float ring = smoothstep(0.05, 0.0, abs(d - 0.92)) + smoothstep(0.08, 0.0, abs(d - 0.92 * seed));
            gl_FragColor = vec4(vT.rgb * (ring * step(0.35, fract(atan(vP.y, vP.x) * 1.9099 + seed * 2.0)) + (1.0 - smoothstep(0.8, 0.92, d)) * 0.1) * vT.a, 0.0); return;
          }
          if (vK.x < 2.5) { float w = smoothstep(0.55, 0.88, d) * smoothstep(1.0, 0.9, d); gl_FragColor = vec4(vT.rgb * w * vT.a, w * vT.a * 0.5); return; }
          float field = 0.20 / max(dot(vP, vP), 0.01);
          for (int i = 0; i < 11; i++) {
            float n = float(i) + seed * 91.0, ang = h(n) * 6.2832, r = 0.22 + h(n + 3.1) * 0.72, s = 0.07 + h(n + 7.7) * 0.15 * (1.15 - r);
            vec2 q = vP - vec2(cos(ang), sin(ang)) * r; field += s * s / max(dot(q, q), 0.0008);
          }
          float body = smoothstep(1.0, 1.35, field) * (1.0 - smoothstep(1.05, 1.2, d)) * vT.a;
          float lit = body * (0.6 + 0.4 * (1.0 - smoothstep(1.35, 3.2, field)));
          gl_FragColor = vec4(vT.rgb * lit * 0.62, body * 0.75);
        }`,
    }));
    decals.frustumCulled = false;
    decals.renderOrder = 2;

    this.goo = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ roughness: 0.08 }), BLOBS + 60);
    (this.goo.material as THREE.Material).onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * 1.5;');
    };
    this.goo.setColorAt(0, new THREE.Color());
    this.goo.count = 0;
    this.goo.frustumCulled = false;
    this.group.add(decals, dots, this.goo);
  }

  clear(): void {
    this.sprites = [];
    this.blobs = [];
    this.splats = [];
    this.shake = 0;
  }

  /** Точка на грунте на высоте h */
  at(n: V, h = 0): V {
    return mul(n, R + this.globe.stand(n) + h);
  }

  sprite(p: V, size: number, life: number, c: RGB, o: Partial<Sprite> = {}): void {
    if (this.sprites.length >= SPRITES) this.sprites.shift();
    this.sprites.push({ p: { ...p }, v: v3(), size, life, c, grow: 0, age: 0, alpha: 1, kind: 1, gravity: 0, drag: 1.5, ...o });
  }
  spark(p: V, v: V, size: number, life: number, c: RGB, gravity = 7): void {
    this.sprite(p, size, life, c, { v, gravity });
  }

  dust(n: V, size: number, lit = false, v: V = v3()): void {
    const k = lit ? 1 : 0;
    this.sprite(add(this.at(n, size * 0.3), any(0.15)), size * 0.5, rand(0.5, 0.95), [0.12 + k * 0.6, 0.125 + k * 0.45, 0.15 + k * 0.25], {
      v: add(add(v, any(0.4)), n, rand(0.2, 0.7)), grow: size * 1.1, alpha: 0.32, kind: 0, gravity: 0.6, drag: 2,
    });
  }
  /** Кольцо пыли по земле */
  puff(n: V, count: number, size: number, speed: number, lit = false): void {
    const e = anyTangent(n);
    const f = cross(e, n);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 6.283 + rand(0, 0.3);
      const d = add(mul(e, Math.cos(a)), f, Math.sin(a));
      this.dust(unit(add(n, d, (size * 0.6) / R)), size, lit, mul(d, speed * rand(0.6, 1.2)));
    }
  }
  flare(p: V, size: number, c: RGB, life = 0.3): void {
    this.sprite(p, size, life, [c[0] * 3, c[1] * 3, c[2] * 3], { kind: 2, grow: size * 3 });
    this.sprite(p, size * 1.3, life * 2.6, c, { kind: 2, grow: size });
  }

  private rings: { n: V; r: number; grow: number; age: number; life: number; c: RGB }[] = [];
  ring(n: V, r: number, grow: number, life: number, c: RGB): void {
    this.rings.push({ n, r, grow, age: 0, life, c });
  }

  /** Лунатик лопнул: в космосе брызги летят во все стороны, у земли - фонтаном */
  burst(at: V, radius: number, slime: number, space: boolean): void {
    const c = new THREE.Color(slime);
    const hot = (k: number): RGB => [c.r * k + k * 0.12, c.g * k + k * 0.12, c.b * k + k * 0.12];
    this.flare(at, radius * (space ? 3.4 : 2.2), hot(space ? 1.5 : 1.1), space ? 0.42 : 0.28);
    const up = unit(at);
    const s = Math.sqrt(radius);
    for (let i = 0; i < 16 + radius * 14 && this.blobs.length < BLOBS; i++)
      this.blobs.push({ p: add(at, any(radius * 0.4)), v: add(mul(any(1), 6 * s), up, space ? 0 : 4 * s), size: rand(0.05, 0.2) * radius ** 0.8, age: 0, life: rand(1.2, 2.6), c });
    for (let i = 0; i < 22 + radius * 18; i++) this.spark(at, add(mul(unit(any(1)), rand(3, 13) * s), up, space ? 0 : 3), rand(0.06, 0.15), rand(0.35, 1), hot(4), space ? 1 : 7);
    if (!space) {
      this.puff(up, 8, radius, 3);
      this.splat(up, radius * 2.2, slime);
      this.ring(up, radius * 0.6, radius * 7, 0.5, [0.3, 0.3, 0.34]);
    }
    this.shake = Math.min(1, this.shake + (space ? 0.12 : 0.22) * radius);
  }

  splat(n: V, r: number, slime: number): void {
    if (this.splats.length >= 90) this.splats.shift();
    this.splats.push({ n, up: this.up(n), r, seed: Math.random(), age: 0, c: new THREE.Color(slime) });
  }
  plop(n: V, size: number, slime: number): void {
    const c = new THREE.Color(slime);
    this.splat(n, size * 2.6, slime);
    for (let i = 0; i < 8; i++) this.spark(this.at(n, 0.2), add(any(4), n, rand(2, 6)), rand(0.07, 0.16), rand(0.3, 0.7), [c.r * 3, c.g * 3, c.b * 3], 12);
    this.dust(n, size);
  }
  boom(n: V, r: number): void {
    const p = this.at(n, 1);
    this.flare(p, r * 0.9, [2.6, 1.3, 0.4], 0.34);
    this.ring(n, 0.8, r * 3.2, 0.6, [1.6, 0.8, 0.3]);
    for (let i = 0; i < 50; i++) this.spark(p, add(any(10), n, rand(2, 9)), rand(0.1, 0.35), rand(0.35, 1), [6, rand(1.4, 3.6), 0.5], 9);
    this.puff(n, 16, 1.8, 6, true);
    this.shake = Math.min(1, this.shake + 0.6);
  }
  /** Осколки камня */
  chips(n: V, h: number, count: number): void {
    for (let i = 0; i < count; i++) this.spark(this.at(n, h + 0.4), add(any(6), n, rand(1, 6)), rand(0.06, 0.16), rand(0.4, 0.9), [0.9, 1.1, 1.4], 13);
    this.puff(n, Math.ceil(count / 4), 0.9, 2.5);
  }
  tether(a: V, b: V): void {
    const up = unit(a);
    for (let i = 1; i < 12; i++) {
      const k = i / 12;
      this.sprite(add(add(mul(a, 1 - k), b, k), up, Math.sin(k * 3.14) * 0.3), 0.13, 0.05, [0.5, 2.2, 3.2]);
    }
  }

  /** Брызги: по воде, лаве или слизи */
  splash(n: V, size: number, c: RGB): void {
    const p = this.at(n, 0.7);
    for (let i = 0; i < 6 + size * 8; i++) this.spark(p, add(any(2.4 * size), n, rand(2, 6) * size ** 0.5), rand(0.05, 0.13), rand(0.3, 0.7), c, 13);
  }
  /** Столб гейзера */
  jet(n: V, c: RGB): void {
    for (let i = 0; i < 5; i++) this.sprite(add(this.at(n), any(0.5)), rand(0.22, 0.45), rand(0.7, 1.2), c, { v: add(any(1.2), n, rand(9, 17)), grow: 1.5, gravity: 6, drag: 0.4, alpha: 0.7 });
  }
  /** Крутящийся столб вихря */
  whirl(n: V, time: number, c: RGB): void {
    const e = anyTangent(n);
    const f = cross(e, n);
    for (let i = 0; i < 7; i++) {
      const h = Math.random() ** 1.3 * 7;
      const a = time * 9 + rand(0, 6.28);
      const r = 0.4 + h * 0.36;
      const out = add(mul(e, Math.cos(a)), f, Math.sin(a));
      const side = add(mul(e, -Math.sin(a)), f, Math.cos(a));
      this.sprite(add(this.at(n, h + 0.2), out, r), 0.5 + h * 0.12, 0.45, c, { v: add(mul(side, 7), n, 1.5), grow: 0.8, alpha: 0.5 });
    }
  }
  /** Летит с неба: left - сколько секунд до удара */
  fall(n: V, left: number, kind: 'meteor' | 'bolt' | 'lava' | 'ice'): void {
    if (kind === 'bolt' || left > 0.8) return;
    const e = anyTangent(n);
    const p = add(this.at(n, 26 * left), e, 11 * left);
    const c: RGB = kind === 'ice' ? [1.4, 3, 4.5] : [6, 2.6, 0.6];
    this.sprite(p, 0.95, 0.06, [c[0] * 1.6, c[1] * 1.6, c[2] * 1.6]);
    for (let i = 0; i < 3; i++) this.sprite(add(p, any(0.25)), rand(0.3, 0.7), rand(0.25, 0.6), c);
  }
  /** Молния: ломаный столб света */
  bolt(n: V): void {
    let p = this.at(n);
    const up = unit(p);
    for (let i = 0; i < 46; i++) {
      p = add(add(p, up, 0.55), any(0.32));
      this.sprite(p, 0.55, 0.28, [4, 5, 8]);
      this.sprite(p, 0.16, 0.5, [10, 11, 14]);
    }
  }
  smoke(n: V, c: RGB): void {
    for (let i = 0; i < 16; i++) this.sprite(add(this.at(n, rand(0.2, 2)), any(0.5)), 0.6, rand(0.5, 1), c, { v: add(any(1.6), n, 1), grow: 1.6, alpha: 0.6, kind: 0 });
  }

  /** Метки на грунте, которые живут один кадр: 0 - тень, 1 - кольцо, 2 - волна, 3 - слизь */
  mark(kind: number, n: V, r: number, c: RGB, alpha: number, seed = 1, up = this.up(n)): void {
    if (this.marks >= DECALS) return;
    const p = this.at(n);
    const i = this.marks++;
    this.fa[0].setXYZW(i, p.x, p.y, p.z, r);
    this.fa[1].setXYZW(i, c[0], c[1], c[2], alpha);
    this.fa[2].setXY(i, kind, seed);
    this.fa[3].setXYZ(i, up.x, up.y, up.z);
  }

  /** Куда смотрит склон */
  up(n: V): V {
    return unit(add(n, this.globe.slope(n), -1));
  }

  begin(): void {
    this.marks = 0;
  }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 1.8 * (0.4 + this.shake));
    let n = 0;
    this.sprites = this.sprites.filter((s) => (s.age += dt) < s.life);
    for (const s of this.sprites) {
      s.v = mul(s.v, Math.exp(-s.drag * dt));
      if (s.gravity) s.v = add(s.v, unit(s.p), -s.gravity * dt);
      s.p = add(s.p, s.v, dt);
      const f = 1 - s.age / s.life;
      s.size += s.grow * dt * f;
      this.attrs[0].setXYZW(n, s.p.x, s.p.y, s.p.z, s.size);
      this.attrs[1].setXYZW(n, s.c[0], s.c[1], s.c[2], s.alpha * (s.kind === 0 ? f * Math.min(1, s.age * 12) : f * f));
      this.attrs[2].setXY(n, s.kind, (n * 0.137) % 1);
      n++;
    }
    this.geo.instanceCount = n;
    for (const a of this.attrs) a.needsUpdate = true;

    this.splats = this.splats.filter((s) => (s.age += dt) < 34);
    for (const s of this.splats) {
      const g = (s.age < 0.5 ? 1.5 - s.age : 1) * Math.max(0.5, 1.05 - s.age * 0.08);
      this.mark(3, s.n, s.r * (1 - Math.exp(-s.age * 14)), [s.c.r * g, s.c.g * g, s.c.b * g], Math.min(1, (34 - s.age) / 8), s.seed, s.up);
    }
    this.rings = this.rings.filter((r) => (r.age += dt) < r.life);
    for (const r of this.rings) this.mark(2, r.n, r.r + r.grow * r.age, r.c, (1 - r.age / r.life) ** 2);
    this.flat.instanceCount = this.marks;
    for (const a of this.fa) a.needsUpdate = true;

    this.blobs = this.blobs.filter((b) => (b.age += dt) < b.life);
    const up = new THREE.Vector3(0, 1, 0);
    const [m, q] = [new THREE.Matrix4(), new THREE.Quaternion()];
    const put = (i: number, p: V, d: V, k: number, stretch: number, c: THREE.Color) => {
      q.setFromUnitVectors(up, new THREE.Vector3(d.x, d.y, d.z));
      m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(k / Math.sqrt(stretch), k * stretch, k / Math.sqrt(stretch)));
      this.goo.setMatrixAt(i, m);
      this.goo.setColorAt(i, c);
    };
    this.blobs.forEach((b, i) => {
      const g = unit(b.p);
      b.v = add(b.v, g, -11 * dt);
      b.p = add(b.p, b.v, dt);
      const floor = R + this.globe.relief(g) + b.size * 0.4;
      if (len(b.p) < floor) {
        b.p = mul(g, floor);
        const down = dot(b.v, g);
        if (down < -3 && b.size > 0.12) this.splat(g, b.size * 3, b.c.getHex());
        b.v = add(mul(add(b.v, g, -down), 0.35), g, -down * 0.3);
      }
      const s = len(b.v);
      put(i, b.p, s > 0.01 ? mul(b.v, 1 / s) : g, b.size * (1 - (b.age / b.life) ** 4), 1 + Math.min(1.2, s * 0.09), b.c);
    });
    let k = this.blobs.length;
    for (const l of this.lumps.slice(0, 60)) {
      put(k++, l.p, unit(l.p), l.size, 1.15, l.c);
      if (dt > 0) this.sprite(l.p, l.size * 0.7, 0.25, [l.c.r * 1.5, l.c.g * 1.5, l.c.b * 1.5], { alpha: 0.6 });
    }
    this.goo.count = k;
    this.goo.instanceMatrix.needsUpdate = true;
    if (this.goo.instanceColor) this.goo.instanceColor.needsUpdate = true;
  }
}
