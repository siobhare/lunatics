import * as THREE from 'three';
import { noise3 } from '../noise';

export type V3 = [number, number, number];
type Color = number | ((x: number, y: number, z: number) => THREE.Color);

export interface Skin {
  color: Color;
  rough?: number;
  metal?: number;
  /** Собственное свечение: доля цвета, которая светится сама */
  glow?: number;
  /** Сила мелкого рельефа кожи */
  bump?: number;
}

export interface Bone {
  parent: number;
  x: number;
  y: number;
  z: number;
}

/** Готовое существо: одна сетка плюс скелет */
export interface Rig {
  geometry: THREE.BufferGeometry;
  bones: Bone[];
}

const tmp = new THREE.Color();

/**
 * Конструктор существ. Все части лепятся кодом и склеиваются в одну сетку,
 * каждая вершина помнит одну или две кости. В исходной позе кости не повёрнуты:
 * X - вперёд, Y - вверх, Z - вправо.
 */
export class RigBuilder {
  readonly bones: Bone[] = [];
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly mat: number[] = [];
  private readonly skin: number[] = [];
  private readonly idx: number[] = [];

  bone(parent: number, x: number, y: number, z: number): number {
    this.bones.push({ parent, x, y, z });
    return this.bones.length - 1;
  }

  /** Добавляет любую геометрию к кости; weight смешивает её со второй костью */
  add(
    geo: THREE.BufferGeometry,
    bone: number,
    skin: Skin,
    bone2 = bone,
    weight: (x: number, y: number, z: number) => number = () => 0,
  ): void {
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      this.vertex(x, y, z, n.getX(i), n.getY(i), n.getZ(i), skin, bone, bone2, weight(x, y, z));
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }

  private vertex(
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    s: Skin, b0: number, b1: number, w: number,
  ): void {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    const c = typeof s.color === 'number' ? tmp.set(s.color) : s.color(x, y, z);
    this.col.push(c.r, c.g, c.b);
    this.mat.push(s.rough ?? 0.55, s.metal ?? 0, s.glow ?? 0, s.bump ?? 0.5);
    this.skin.push(b0, b1, w);
  }

  /** Эллипсоид; deform возвращает множитель радиуса для направления (x, y, z) */
  ball(
    bone: number, c: V3, r: V3, skin: Skin,
    deform?: (x: number, y: number, z: number) => number,
    seg = 22,
  ): void {
    const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const k = deform ? deform(x, y, z) : 1;
      p.setXYZ(i, c[0] + x * r[0] * k, c[1] + y * r[1] * k, c[2] + z * r[2] * k);
    }
    g.computeVertexNormals();
    weldSeam(g, seg);
    this.add(g, bone, skin);
  }

  /** Труба по точкам. chain[i] ведёт участок от points[i] до points[i+1], суставы гнутся плавно */
  tube(chain: number[], points: V3[], radii: number[], skin: Skin, radial = 9, perSegment = 5): void {
    // Если костей меньше, чем участков, остаток ведёт последняя
    const bones = points.slice(1).map((_, i) => chain[Math.min(i, chain.length - 1)]);
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
    const n = points.length - 1;
    const rings = n * perSegment;
    const base = this.pos.length / 3;
    const up = new THREE.Vector3();
    const side = new THREE.Vector3();
    const tan = new THREE.Vector3();
    const v = new THREE.Vector3();
    const ref = new THREE.Vector3(0.31, 0.2, 0.93).normalize();
    for (let i = 0; i <= rings; i++) {
      const s = i / perSegment;
      curve.getPoint(i / rings, v);
      curve.getTangent(i / rings, tan);
      side.crossVectors(tan, ref).normalize();
      up.crossVectors(side, tan).normalize();
      const k = Math.min(n - 1, Math.floor(s));
      const r = THREE.MathUtils.lerp(radii[k], radii[k + 1], s - k);
      const slope = (radii[k + 1] - radii[k]) / Math.max(0.01, curve.getLength() / n);
      // Возле сустава вершина делится между соседними костями
      let b0 = bones[k];
      let b1 = b0;
      let w = 0;
      const f = s - k;
      if (f < 0.4 && k > 0) {
        b1 = bones[k - 1];
        w = 0.5 * (1 - f / 0.4);
      } else if (f > 0.6 && k < n - 1) {
        b1 = bones[k + 1];
        w = 0.5 * ((f - 0.6) / 0.4);
      }
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const cx = Math.cos(a);
        const cy = Math.sin(a);
        const nx = side.x * cx + up.x * cy;
        const ny = side.y * cx + up.y * cy;
        const nz = side.z * cx + up.z * cy;
        this.vertex(
          v.x + nx * r, v.y + ny * r, v.z + nz * r,
          nx - tan.x * slope, ny - tan.y * slope, nz - tan.z * slope,
          skin, b0, b1, w,
        );
      }
    }
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < radial; j++) {
        const a = base + i * radial + j;
        const b = base + i * radial + ((j + 1) % radial);
        this.idx.push(a, a + radial, b, b, a + radial, b + radial);
      }
    // Закруглённые концы
    this.ball(bones[0], points[0], [radii[0], radii[0], radii[0]], skin, undefined, 10);
    const e = radii[n];
    if (e > 0.02) this.ball(bones[bones.length - 1], points[n], [e, e, e], skin, undefined, 10);
  }

  /** Шип или коготь: конус от основания к острию, со слабым изгибом */
  spike(bone: number, from: V3, to: V3, r: number, skin: Skin, bend: V3 = [0, 0, 0]): void {
    const mid: V3 = [0, 1, 2].map((i) => (from[i] + to[i]) / 2 + bend[i]) as V3;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(...from), new THREE.Vector3(...mid), new THREE.Vector3(...to),
    );
    const g = new THREE.TubeGeometry(curve, 6, r, 7, false);
    const p = g.getAttribute('position');
    const q = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const ring = Math.floor(i / 8);
      curve.getPoint(ring / 6, q);
      const k = 1 - (ring / 6) ** 1.3 * 0.97;
      p.setXYZ(i, q.x + (p.getX(i) - q.x) * k, q.y + (p.getY(i) - q.y) * k, q.z + (p.getZ(i) - q.z) * k);
    }
    g.computeVertexNormals();
    this.add(g, bone, skin);
  }

  /**
   * Глаз, который смотрит вдоль look: белок, радужка и зрачок с чёткими границами.
   * slit вытягивает зрачок в щель.
   */
  eye(bone: number, c: V3, r: number, look: V3, white: number, iris: number, glow = 1.2, pupil = 0.24): void {
    const dir = new THREE.Vector3(...look).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const band = (a: number, b: number, rings: number, skin: Skin, lift = 1) => {
      const g = new THREE.SphereGeometry(r * lift, 20, rings, 0, Math.PI * 2, a, b - a);
      g.applyQuaternion(q);
      g.translate(...c);
      this.add(g, bone, { rough: 0.12, bump: 0, ...skin });
    };
    band(0, pupil, 2, { color: 0x020203 }, 1.012);
    band(pupil, 0.62, 3, { color: iris, glow }, 1.008);
    band(0.62, 0.68, 1, { color: 0x140a08 }, 1.006);
    band(0.66, Math.PI, 10, { color: white, glow: 0.12 });
  }

  /**
   * Шерсть: n косматых прядей на эллипсоиде. Каждая лежит вдоль кожи, свисает вниз
   * и чуть изогнута. keep решает, где шерсть растёт (направление от центра).
   */
  fur(
    bone: number, c: V3, r: V3, n: number, len: number, root: number, tip: number,
    keep: (x: number, y: number, z: number) => boolean = () => true, bone2 = bone, weight: (x: number, y: number, z: number) => number = () => 0,
  ): void {
    const N = new THREE.Vector3();
    const D = new THREE.Vector3();
    const S = new THREE.Vector3();
    const P = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const y = 1 - ((i + 0.5) / n) * 2;
      const a = i * 2.39996;
      const q = Math.sqrt(1 - y * y);
      const [x, z] = [Math.cos(a) * q, Math.sin(a) * q];
      if (!keep(x, y, z)) continue;
      const wild = noise3(i * 1.7, y * 9, a) - 0.5;
      N.set(x / r[0], y / r[1], z / r[2]).normalize();
      // Прядь стелется вниз и назад, а не торчит иглой
      D.set(-0.25 + wild * 0.5, -0.95, Math.sin(i * 7.3) * 0.35).addScaledVector(N, 0.75);
      D.addScaledVector(N, Math.max(0, 0.42 - D.dot(N))).normalize();
      S.crossVectors(D, N).normalize();
      const l = len * (1.05 + Math.abs(wild) * 1.5);
      const w = len * 0.15;
      const [px, py, pz] = [c[0] + x * r[0] * 0.97, c[1] + y * r[1] * 0.97, c[2] + z * r[2] * 0.97];
      const base = this.pos.length / 3;
      const k = weight(px, py, pz);
      const put = (along: number, side: number, lift: number, color: number) => {
        P.set(px, py, pz).addScaledVector(D, along * l).addScaledVector(S, side * w).addScaledVector(N, lift * w);
        const nx = N.x + S.x * side * 0.6, ny = N.y + S.y * side * 0.6, nz = N.z + S.z * side * 0.6;
        const m = Math.hypot(nx, ny, nz);
        this.vertex(P.x, P.y, P.z, nx / m, ny / m, nz / m, { color, rough: 0.95, bump: 0.35 }, bone, bone2, k);
      };
      put(0, -1, 0, root); put(0, 0, 0.55, root); put(0, 1, 0, root);
      put(0.5, -0.8, 0, tip); put(0.5, 0, 0.75, tip); put(0.5, 0.8, 0, tip);
      put(1, 0, -0.1, tip);
      const t = [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5, 3, 6, 4, 4, 6, 5, 0, 2, 3, 2, 5, 3, 3, 5, 6];
      // Обход вершин зависит от знака тройки векторов: наружу смотрит сторона с нормалью N
      const flip = P.crossVectors(S, D).dot(N) < 0;
      for (let j = 0; j < t.length; j += 3) this.idx.push(base + t[j], base + t[j + (flip ? 1 : 2)], base + t[j + (flip ? 2 : 1)]);
    }
  }

  /** Простой светящийся глаз-бусина */
  bead(bone: number, c: V3, r: number, color: number, glow = 2): void {
    this.ball(bone, c, [r, r, r], { color, glow, rough: 0.15, bump: 0 }, undefined, 12);
  }

  build(): Rig {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 4));
    g.setAttribute('aSkin', new THREE.Float32BufferAttribute(this.skin, 3));
    g.setIndex(this.idx);
    return { geometry: g, bones: this.bones };
  }
}

/** После deform шов сферы получает разные нормали с двух сторон: выравниваем */
function weldSeam(g: THREE.BufferGeometry, seg: number): void {
  const n = g.getAttribute('normal');
  const row = seg + 1;
  for (let i = 0; i + seg < n.count; i += row) {
    const a = new THREE.Vector3().fromBufferAttribute(n, i);
    a.add(new THREE.Vector3().fromBufferAttribute(n, i + seg)).normalize();
    n.setXYZ(i, a.x, a.y, a.z);
    n.setXYZ(i + seg, a.x, a.y, a.z);
  }
}

/** Окраска: сверху основной цвет, снизу брюшко, плюс пятна и затемнение у земли */
export function hide(top: number, belly: number, opts: { spots?: number; scale?: number; low?: number } = {}) {
  const a = new THREE.Color(top);
  const b = new THREE.Color(belly);
  const s = new THREE.Color(opts.spots ?? top);
  const out = new THREE.Color();
  const scale = opts.scale ?? 3.2;
  const low = opts.low ?? 0.9;
  return (x: number, y: number, z: number) => {
    const n = noise3(x * scale + 5, y * scale, z * scale);
    out.copy(b).lerp(a, THREE.MathUtils.smoothstep(y + (n - 0.5) * 0.5, low * 0.35, low));
    if (opts.spots !== undefined) out.lerp(s, THREE.MathUtils.smoothstep(n, 0.6, 0.72));
    // Снизу темнее: туда почти не попадает свет неба
    return out.multiplyScalar(0.5 + 0.5 * THREE.MathUtils.smoothstep(y, -0.1, low));
  };
}

/** Поза: повороты, сдвиги и масштаб каждой кости относительно исходного положения */
export class Pose {
  static readonly MAX = 48;
  readonly rx = new Float32Array(Pose.MAX);
  readonly ry = new Float32Array(Pose.MAX);
  readonly rz = new Float32Array(Pose.MAX);
  readonly px = new Float32Array(Pose.MAX);
  readonly py = new Float32Array(Pose.MAX);
  readonly pz = new Float32Array(Pose.MAX);
  readonly sx = new Float32Array(Pose.MAX);
  readonly sy = new Float32Array(Pose.MAX);
  readonly sz = new Float32Array(Pose.MAX);
  private readonly world = new Float32Array(Pose.MAX * 12);

  reset(): void {
    for (const a of [this.rx, this.ry, this.rz, this.px, this.py, this.pz]) a.fill(0);
    for (const a of [this.sx, this.sy, this.sz]) a.fill(1);
  }

  scale(bone: number, k: number): void {
    this.sx[bone] = this.sy[bone] = this.sz[bone] = k;
  }

  /**
   * Считает матрицы костей и пишет их в out (по 12 чисел: три строки 3x4).
   * Нулевая кость ставит существо в мир: точка (x, y, z), поворот yaw, размер size.
   */
  solve(bones: Bone[], x: number, y: number, z: number, yaw: number, size: number, out: Float32Array, at: number): void {
    const w = this.world;
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i];
      const cx = Math.cos(this.rx[i]), sx = Math.sin(this.rx[i]);
      const ay = i === 0 ? this.ry[i] - yaw : this.ry[i];
      const cy = Math.cos(ay), sy = Math.sin(ay);
      const cz = Math.cos(this.rz[i]), sz = Math.sin(this.rz[i]);
      const k = i === 0 ? size : 1;
      const kx = this.sx[i] * k, ky = this.sy[i] * k, kz = this.sz[i] * k;
      // R = Ry * Rz * Rx, затем масштаб по столбцам
      const m00 = cy * cz * kx, m01 = (-cy * sz * cx + sy * sx) * ky, m02 = (cy * sz * sx + sy * cx) * kz;
      const m10 = sz * kx, m11 = cz * cx * ky, m12 = -cz * sx * kz;
      const m20 = -sy * cz * kx, m21 = (sy * sz * cx + cy * sx) * ky, m22 = (-sy * sz * sx + cy * cx) * kz;
      const o = i * 12;
      if (b.parent < 0) {
        const tx = x + this.px[i] * size, ty = y + this.py[i] * size, tz = z + this.pz[i] * size;
        w[o] = m00; w[o + 1] = m01; w[o + 2] = m02; w[o + 3] = tx;
        w[o + 4] = m10; w[o + 5] = m11; w[o + 6] = m12; w[o + 7] = ty;
        w[o + 8] = m20; w[o + 9] = m21; w[o + 10] = m22; w[o + 11] = tz;
      } else {
        const p = b.parent * 12;
        const q = bones[b.parent];
        const lx = b.x - q.x + this.px[i], ly = b.y - q.y + this.py[i], lz = b.z - q.z + this.pz[i];
        for (let r = 0; r < 12; r += 4) {
          const a = w[p + r], c = w[p + r + 1], d = w[p + r + 2];
          w[o + r] = a * m00 + c * m10 + d * m20;
          w[o + r + 1] = a * m01 + c * m11 + d * m21;
          w[o + r + 2] = a * m02 + c * m12 + d * m22;
          w[o + r + 3] = a * lx + c * ly + d * lz + w[p + r + 3];
        }
      }
      const e = at + o;
      for (let r = 0; r < 12; r += 4) {
        const a = w[o + r], c = w[o + r + 1], d = w[o + r + 2];
        out[e + r] = a;
        out[e + r + 1] = c;
        out[e + r + 2] = d;
        out[e + r + 3] = w[o + r + 3] - a * b.x - c * b.y - d * b.z;
      }
    }
  }
}
