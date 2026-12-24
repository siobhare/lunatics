import * as THREE from 'three';
import { makeRandom } from '../sim/math';
import { BURROW_R, type Globe, LEVEL, R } from './moon';
import { fading } from './fade';
import { placeOn } from './place';
import { add, angle, anyTangent, cross, mul, type V, unit, v3 } from './vec';

/** Кого трава обходит: место в мире и радиус. Первый - астронавт */
export const PUSH = 8;
export const floraUniforms = {
  uClock: { value: 0 },
  uPush: { value: Array.from({ length: PUSH }, () => new THREE.Vector4(0, 0, 0, 0)) },
};

/** Собирает раскрашенную сетку: у каждой вершины цвет, свечение и гибкость (0 у корня) */
class Shape {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly extra: number[] = [];
  private readonly c = new THREE.Color();

  add(geo: THREE.BufferGeometry, color: number, glow = 0, sway = 0): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    this.c.set(color);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const v = 0.82 + 0.3 * Math.abs(Math.sin(p.getX(i) * 9 + p.getY(i) * 5));
      this.col.push(this.c.r * v, this.c.g * v, this.c.b * v);
      this.extra.push(glow, Math.max(0, p.getY(i)) ** 1.4 * sway);
    }
    return this;
  }
  /** Листок, шип или чешуйка: один треугольник */
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: number, sway: number, glow = 0): this {
    this.c.set(color);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    if (n.y < 0) n.negate();
    n.multiplyScalar(0.5).add(P(0, 0.75, 0)).normalize();
    for (const v of [a, b, c]) {
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.extra.push(glow, Math.max(0, v.y) ** 1.4 * sway);
    }
    return this;
  }
  /** Шип или лист у точки p, растёт вдоль d */
  leaf(p: THREE.Vector3, d: THREE.Vector3, long: number, wide: number, color: number, sway: number): this {
    const side = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? P(1, 0, 0) : P(0, 1, 0)).normalize().multiplyScalar(wide / 2);
    return this.tri(p.clone().add(side), p.clone().sub(side), p.clone().addScaledVector(d, long), color, sway);
  }
  /** Лента-стебель из трёх плоскостей: дёшево и видно с любой стороны */
  stem(pts: THREE.Vector3[], r0: number, r1: number, low: number, high: number, sway: number, sides = 3): this {
    const a = new THREE.Color(low);
    const b = new THREE.Color(high);
    const n = pts.length - 1;
    const ring = (i: number, j: number) => {
      const r = r0 + (r1 - r0) * (i / n);
      const t = (j / sides) * Math.PI * 2;
      return new THREE.Vector3(pts[i].x + Math.cos(t) * r, pts[i].y, pts[i].z + Math.sin(t) * r);
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < sides; j++) {
        const q = [ring(i, j), ring(i + 1, j), ring(i, j + 1), ring(i, j + 1), ring(i + 1, j), ring(i + 1, j + 1)];
        const t = ((j + 0.5) / sides) * Math.PI * 2;
        q.forEach((v, k) => {
          const at = [i, i + 1, i, i, i + 1, i + 1][k] / n;
          this.pos.push(v.x, v.y, v.z);
          // Нормаль смотрит больше вверх: заросли освещены ровно, как трава
          this.nor.push(Math.cos(t) * 0.5, 0.85, Math.sin(t) * 0.5);
          this.c.copy(a).lerp(b, at);
          this.col.push(this.c.r, this.c.g, this.c.b);
          this.extra.push(0, Math.max(0, v.y) ** 1.4 * sway);
        });
      }
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aExtra', new THREE.Float32BufferAttribute(this.extra, 2));
    return g;
  }
}

const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Риниофит: пучок безлистных стеблей, каждый ветвится вилочкой, на концах спорангии */
function rhynia(seed: number, tall: number, colors: [number, number, number]): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + r();
    const d = Math.sqrt(i / 7) * 0.34;
    const h = tall * (0.65 + r() * 0.5);
    const lean = 0.12 + r() * 0.22;
    const at = (k: number, off = 0, up = 0) => P(Math.cos(a) * (d + lean * k * k * h) - Math.sin(a) * off, h * k + up, Math.sin(a) * (d + lean * k * k * h) + Math.cos(a) * off);
    s.stem([at(0), at(0.32), at(0.62)], 0.036, 0.024, colors[0], colors[1], 0.11);
    for (const f of [-1, 1]) {
      const w = (0.07 + r() * 0.07) * f * tall;
      const tip = at(1, w, (r() - 0.5) * 0.14);
      s.stem([at(0.62), tip], 0.024, 0.014, colors[1], colors[1], 0.11);
      if (r() < 0.75) s.add(new THREE.OctahedronGeometry(0.045, 0).scale(1, 1.9, 1).translate(tip.x, tip.y + 0.04, tip.z), colors[2], 0.12, 0.11);
    }
  }
  return s.build();
}

/** Астероксилон: стебель в мелких чешуйках, как ёршик */
function asteroxylon(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + r();
    const h = 0.75 + r() * 0.6;
    const d = i ? 0.16 : 0;
    const lean = 0.25;
    const at = (k: number) => P(Math.cos(a) * (d + lean * k * k), h * k, Math.sin(a) * (d + lean * k * k));
    s.stem([at(0), at(0.5), at(1)], 0.04, 0.025, 0x3a5a1c, 0x5a8a2a, 0.12, 4);
    for (let j = 0; j < 15; j++) {
      const k = 0.08 + (j / 15) * 0.92;
      const t = j * 2.4;
      const c = at(k);
      const l = 0.13 * (1.1 - k * 0.5);
      s.add(new THREE.ConeGeometry(0.018, l, 3).translate(0, l / 2, 0).rotateZ(-0.95).rotateY(-t).translate(c.x, c.y, c.z), j % 3 ? 0x5c8c2c : 0x86b83c, 0, 0.12);
    }
  }
  return s.build();
}

/** Савдония: стебли сплошь в шипиках, а верхушки закручены улиткой */
function sawdonia(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + r() * 0.5;
    const h = 0.9 + r() * 0.45;
    const out = P(Math.cos(a), 0, Math.sin(a));
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 9; j++) {
      const k = j / 9;
      if (k < 0.7) pts.push(out.clone().multiplyScalar(0.05 + (k / 0.7) ** 2 * 0.34).setY((k / 0.7) * h));
      else {
        const t = ((k - 0.7) / 0.3) * 4.6;
        const q = 0.13 * (1 - (k - 0.7) * 2.2);
        pts.push(out.clone().multiplyScalar(0.39 + 0.13 - Math.cos(t) * q).setY(h + Math.sin(t) * q));
      }
    }
    s.stem(pts, 0.036, 0.02, 0x4c5a22, 0x9ab84a, 0.1);
    for (let j = 0; j < 22; j++) {
      const k = (j / 22) * 6.2;
      const c = pts[Math.floor(k)].clone().lerp(pts[Math.floor(k) + 1], k % 1);
      s.leaf(c, P(Math.cos(j * 2.4), 0.35, Math.sin(j * 2.4)).normalize(), 0.1, 0.03, j % 2 ? 0xc8c86a : 0x7a8a34, 0.1);
    }
  }
  return s.build();
}

/** Зостерофиллум: как камыш у воды, голые стебли с колосками спорангиев */
function zosterophyllum(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const d = Math.sqrt(i / 9) * 0.3;
    const h = 1 + r() * 0.8;
    const lean = 0.08 + r() * 0.12;
    const at = (k: number) => P(Math.cos(a) * (d + lean * k * k * h), h * k, Math.sin(a) * (d + lean * k * k * h));
    s.stem([at(0), at(0.5), at(1)], 0.024, 0.015, 0x2f6a4a, 0x5aa87a, 0.12);
    for (let j = 0; j < 9; j++) {
      const c = at(0.72 + j * 0.034);
      s.add(new THREE.TetrahedronGeometry(0.045).translate(c.x + Math.cos(j * 2.6) * 0.035, c.y, c.z + Math.sin(j * 2.6) * 0.035), j % 3 ? 0xd8a848 : 0xb87a2a, 0.05, 0.12);
    }
  }
  return s.build();
}

/** Дрепанофикус: толстые стебли с крепкими загнутыми шипами-листьями, стелется и поднимается */
function drepanophycus(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + r();
    const h = 0.55 + r() * 0.35;
    const at = (k: number) => P(Math.cos(a) * (0.1 + 0.55 * k), 0.04 + h * k ** 2.2, Math.sin(a) * (0.1 + 0.55 * k));
    s.stem([at(0), at(0.35), at(0.7), at(1)], 0.06, 0.034, 0x2c5a3c, 0x4a8a5a, 0.09, 4);
    for (let j = 0; j < 26; j++) {
      const c = at(0.05 + (j / 26) * 0.95);
      const t = j * 2.4;
      s.leaf(c, P(Math.cos(t) * 0.8, 0.55, Math.sin(t) * 0.8).normalize(), 0.17, 0.06, j % 2 ? 0x6aae74 : 0x3f7f55, 0.09);
    }
  }
  return s.build();
}

/** Псилофитон: ветвистый куст, на поникших концах гроздья спорангиев */
function psilophyton(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + r() * 0.6;
    const h = 1.05 + r() * 0.4;
    const at = (k: number) => P(Math.cos(a) * (0.05 + 0.22 * k * k), h * k, Math.sin(a) * (0.05 + 0.22 * k * k));
    s.stem([at(0), at(0.5), at(1)], 0.036, 0.018, 0x5a4a2a, 0x7a9a3a, 0.1);
    for (let j = 0; j < 6; j++) {
      const c = at(0.35 + j * 0.13);
      const t = j * 2.4 + i;
      const l = 0.36 * (1.15 - j * 0.12);
      const m = P(c.x + Math.cos(t) * l * 0.7, c.y + l * 0.45, c.z + Math.sin(t) * l * 0.7);
      const e = P(c.x + Math.cos(t) * l, c.y + l * 0.2, c.z + Math.sin(t) * l);
      s.stem([c, m, e], 0.016, 0.009, 0x7a9a3a, 0x9ab84a, 0.1);
      for (let q = 0; q < 3; q++) s.add(new THREE.OctahedronGeometry(0.03, 0).scale(0.8, 1.7, 0.8).translate(e.x + (q - 1) * 0.04, e.y - 0.05, e.z + (r() - 0.5) * 0.06), 0xc84a6a, 0.08, 0.1);
    }
  }
  return s.build();
}

/** Перистая ветвь: ось и листочки по бокам. Возвращает конец */
function frond(s: Shape, from: THREE.Vector3, dir: THREE.Vector3, long: number, droop: number, leaves: number, wide: number, low: number, high: number, sway: number): void {
  const side = new THREE.Vector3().crossVectors(dir, P(0, 1, 0)).normalize();
  const at = (k: number) => from.clone().addScaledVector(dir, long * k).add(P(0, -droop * k * k, 0));
  s.stem([at(0), at(0.5), at(1)], 0.022, 0.008, low, high, sway);
  for (let i = 0; i < leaves; i++) {
    const k = 0.14 + (i / leaves) * 0.84;
    const w = wide * Math.sin(Math.min(1, k * 1.5 + 0.18) * 1.57) * (1.12 - k * 0.8);
    for (const f of [-1, 1]) s.leaf(at(k), side.clone().multiplyScalar(f).addScaledVector(dir, 0.45).add(P(0, -0.12, 0)).normalize(), w, w * 0.42, i % 2 ? low : high, sway);
  }
}

/** Ракофитон: раскидистый кустарник с перистыми ветвями, рос на топких местах */
function rhacophyton(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + r() * 0.3;
    frond(s, P(0, 0.08, 0), P(Math.cos(a), 0.85 + r() * 0.5, Math.sin(a)).normalize(), 1.05 + r() * 0.35, 0.5 + r() * 0.25, 10, 0.26, 0x3a7a34, 0x7ab84a, 0.09);
  }
  return s.build();
}

/** Куксония: крошечные вилочки с раструбами на концах, одно из древнейших наземных растений */
function cooksonia(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const d = Math.sqrt(i / 9) * 0.3;
    const h = 0.26 + r() * 0.14;
    const b = P(Math.cos(a) * d, 0, Math.sin(a) * d);
    const m = b.clone().add(P(0, h * 0.55, 0));
    s.stem([b, m], 0.012, 0.01, 0x4a8a3a, 0x7ac85a, 0.12);
    for (const f of [-1, 1]) {
      const t = m.clone().add(P(Math.cos(a + 1) * 0.06 * f, h * 0.45, Math.sin(a + 1) * 0.06 * f));
      s.stem([m, t], 0.009, 0.007, 0x7ac85a, 0x8ad86a, 0.12);
      s.add(new THREE.ConeGeometry(0.03, 0.035, 5).rotateX(Math.PI).translate(t.x, t.y, t.z), 0xe8b84a, 0.1, 0.12);
    }
  }
  return s.build();
}

/** Печёночники: плоские лопастные розетки, прижатые к земле */
function liverwort(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + r() * 0.3;
    const l = 0.32 + r() * 0.24;
    const at = (k: number, w: number, y: number) => P(Math.cos(a) * l * k - Math.sin(a) * w, y, Math.sin(a) * l * k + Math.cos(a) * w);
    const c = [0x3f7a34, 0x346a30, 0x4f8a3c][i % 3];
    const [o, p1, p2, q1, q2] = [at(0, 0, 0.03), at(0.55, 0.09, 0.06), at(0.55, -0.09, 0.06), at(1, 0.12, 0.035), at(1, -0.12, 0.035)];
    s.tri(o, p1, p2, c, 0).tri(p1, q1, p2, c, 0).tri(q1, q2, p2, c, 0);
  }
  return s.build();
}

/** Каламофитон и ваттиеза: ствол и крона из пальчатых ветвей, листьев у них не было */
function cladoxylon(seed: number, h: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  const bend = (y: number) => Math.sin(y * 0.35 + seed) * 0.12 * h * 0.2;
  const g = new THREE.LatheGeometry(Array.from({ length: 11 }, (_, i) => new THREE.Vector2(h * (0.026 + 0.05 * Math.exp(-i * 1.1)) + 0.03, (i / 10) * h - 0.15)), 12);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // Продольные рёбра на коре
    const k = 1 + Math.sin(Math.atan2(z, x) * 6) * 0.09;
    p.setXYZ(i, x * k + bend(y), y, z * k);
  }
  s.add(g, 0x8a6c4a);
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4;
    const up = i / 13;
    const y = h * (0.86 + up * 0.13);
    const from = P(bend(y), y - 0.15, 0);
    const l = h * (0.3 + r() * 0.08) * (1.15 - up * 0.4);
    const dir = P(Math.cos(a), 0.35 + up * 1.4, Math.sin(a)).normalize();
    const mid = from.clone().addScaledVector(dir, l * 0.5);
    s.stem([from, mid], 0.035, 0.024, 0x5c6a2a, 0x7a9a3a, 0.012);
    // Ветвь расходится пальцами, на пальцах кисточки
    for (let q = -2; q <= 2; q++) {
      const t = a + q * 0.34;
      const d2 = P(Math.cos(t), dir.y * 0.75 - Math.abs(q) * 0.1, Math.sin(t)).normalize();
      const e = mid.clone().addScaledVector(d2, l * 0.62).add(P(0, -l * 0.16, 0));
      s.stem([mid, e], 0.018, 0.009, 0x7a9a3a, 0x9aba4a, 0.012);
      for (let j = 0; j < 7; j++) s.leaf(mid.clone().lerp(e, 0.3 + j * 0.115), P(Math.cos(t + j * 2.4), 0.3, Math.sin(t + j * 2.4)).normalize(), l * 0.15, 0.045, j % 2 ? 0x8ab04a : 0x5c8a34, 0.012);
    }
  }
  return s.build();
}

/** Археоптерис: ствол как у хвойного, а ветви как у папоротника */
function archaeopteris(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  const h = 6.4;
  s.add(new THREE.CylinderGeometry(0.05, 0.3, h, 11, 5).translate(0, h / 2 - 0.2, 0), 0x7a5c40);
  for (let i = 0; i < 26; i++) {
    const k = i / 26;
    const a = i * 2.4 + r() * 0.3;
    frond(s, P(0, h * (0.36 + k * 0.6), 0), P(Math.cos(a), 0.12 + k * 0.7, Math.sin(a)).normalize(), 1.9 * (1.05 - k * 0.75), 0.42 * (1 - k * 0.6), 9, 0.42 * (1.1 - k * 0.6), 0x2f6a30, 0x5f9a3c, 0.008);
  }
  return s.build();
}

/** Прототаксит: гриб-великан высотой с дом, самое высокое, что росло на суше до деревьев */
function prototaxites(seed: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  const pts = Array.from({ length: 12 }, (_, i) => {
    const k = i / 11;
    return new THREE.Vector2((0.42 - k * 0.2 + Math.sin(k * 14) * 0.015) * (k > 0.93 ? Math.sqrt(Math.max(0, 1 - ((k - 0.93) / 0.07) ** 2)) + 0.02 : 1), k * 6.2 - 0.2);
  });
  const g = new THREE.LatheGeometry(pts, 14);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) + Math.sin(y * 0.5 + seed) * 0.12);
  }
  s.add(g, 0xb8a184);
  for (let i = 0; i < 7; i++) {
    const y = 0.7 + i * 0.75;
    s.add(new THREE.TorusGeometry(0.41 - (y / 6.2) * 0.19, 0.03, 5, 14).rotateX(Math.PI / 2 + (r() - 0.5) * 0.2).translate(Math.sin(y * 0.5 + seed) * 0.12, y, 0), 0x8f7a60);
  }
  return s.build();
}

/** Гриб с Грибной планеты: шляпка, светящийся испод и крапинки */
function mushroom(cap: number, h: number, seed: number): THREE.BufferGeometry {
  const s = new Shape();
  s.add(new THREE.CylinderGeometry(h * 0.06, h * 0.11, h, 12, 4).translate(0, h / 2 - 0.1, 0), 0xd8c8f4, 0.12);
  s.add(new THREE.SphereGeometry(h * 0.42, 26, 12, 0, Math.PI * 2, 0, 1.6).scale(1, 0.72, 1).translate(0, h * 0.88, 0), cap, 0.18);
  s.add(new THREE.CircleGeometry(h * 0.42, 26).rotateX(Math.PI / 2).translate(0, h * 0.87, 0), 0x7affd8, 0.9);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + seed;
    const t = 0.25 + (i % 4) * 0.3;
    s.add(new THREE.SphereGeometry(h * 0.045, 8, 6).translate(Math.cos(a) * Math.sin(t) * h * 0.42, h * 0.88 + Math.cos(t) * h * 0.302, Math.sin(a) * Math.sin(t) * h * 0.42), 0xfff6a0, 1.2);
  }
  return s.build();
}

/** Кристаллы и ледяные иглы */
function spires(body: number, tip: number, sharp: number, seed: number, glow: number): THREE.BufferGeometry {
  const r = makeRandom(seed);
  const s = new Shape();
  for (let i = 0; i < 6; i++) {
    const h = (i ? 0.5 : 1.1) + r() * 0.7;
    const a = i * 2.1;
    const d = i ? 0.24 + r() * 0.24 : 0;
    s.add(new THREE.ConeGeometry(0.13 + r() * 0.1, h, sharp).translate(0, h / 2 - 0.08, 0).rotateZ((r() - 0.5) * 0.7).rotateY(a).translate(Math.cos(a) * d, 0, Math.sin(a) * d), i % 2 ? body : tip, i % 2 ? 0.02 : glow);
  }
  return s.build();
}

/** Жерло маленького вулкана */
function vent(rock: number, hot: number): THREE.BufferGeometry {
  return new Shape()
    .add(new THREE.LatheGeometry([[1.5, -0.3], [0.95, 0.35], [0.6, 0.95], [0.42, 1.3], [0.28, 1.1]].map(([x, y]) => new THREE.Vector2(x, y)), 20), rock)
    .add(new THREE.CircleGeometry(0.34, 16).rotateX(-Math.PI / 2).translate(0, 1.16, 0), hot, 2.4)
    .build();
}

export function floraMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, floraUniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aExtra; varying float vGlow; uniform float uClock; uniform vec4 uPush[${PUSH}];`)
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        vGlow = aExtra.x;
        #ifdef USE_INSTANCING
          vec4 wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 up = normalize(root); float bendy = aExtra.y;
          // Ветер волнами и след от тех, кто идёт сквозь заросли
          wp.xyz += normalize(cross(up, vec3(0.3, 0.8, 0.5))) * bendy * (sin(uClock * 1.6 + dot(root, vec3(0.5, 0.35, 0.6))) + 0.45 * sin(uClock * 3.7 + dot(root, vec3(1.7, -1.2, 0.9))));
          if (bendy > 0.0) for (int i = 0; i < ${PUSH}; i++) {
            vec3 d = root - uPush[i].xyz; d -= up * dot(d, up); float l = length(d);
            float k = (1.0 - smoothstep(uPush[i].w * 0.4, uPush[i].w * 1.25, l)) * step(0.01, uPush[i].w);
            wp.xyz += (d / max(l, 0.05) * 6.0 - up * 3.6) * k * bendy;
          }
          vec4 mvPosition = viewMatrix * wp;
        #else
          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  return mat;
}

/** Двадцать направлений, на которые поделена планета */
const SECTORS = (() => {
  const p = new THREE.DodecahedronGeometry(1).getAttribute('position');
  const list: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i).normalize();
    if (list.every((q) => q.distanceTo(v) > 0.1)) list.push(v);
  }
  return list;
})();

/** Рисует только ближнее полушарие; share - какую долю травы показывать на слабой графике */
export function trimFlora(g: THREE.Object3D, near: THREE.Vector3 | null, share: number): void {
  g.traverse((o) => {
    const dir = o.userData.dir as THREE.Vector3 | undefined;
    if (!dir) return;
    o.visible = !near || dir.dot(near) > -0.02;
    o.castShadow = o.userData.shadow && share === 1 && !!near && dir.dot(near) > 0.76;
    (o as THREE.InstancedMesh).count = Math.ceil((o.userData.all as number) * ((o.userData.all as number) > 12 ? share : 1));
  });
}

/** Всё, что растёт и торчит из грунта: заросли, грибы, кристаллы */
export function buildFlora(globe: Globe): THREE.Group {
  const g = new THREE.Group();
  const id = globe.info.id;
  const rnd = makeRandom(globe.seed + 99);
  const mat = fading(floraMaterial());
  const plant = (shapes: THREE.BufferGeometry[], places: { n: V; size: number }[], lean = 0.9, shadow = true) => {
    const lists: THREE.Matrix4[][] = shapes.map(() => []);
    for (const p of places) {
      const e = anyTangent(p.n);
      const a = rnd() * 6.28;
      const m = placeOn(globe, p.n, add(mul(e, Math.cos(a)), cross(e, p.n), Math.sin(a)), 0, lean);
      m.scale(new THREE.Vector3(p.size, p.size * (0.85 + rnd() * 0.3), p.size));
      lists[Math.floor(rnd() * shapes.length)].push(m);
    }
    // По секторам: то, что за горизонтом, не рисуется вовсе
    const parts = lists.flatMap((list, i) => SECTORS.map((dir) => ({ i, dir, list: [] as THREE.Matrix4[] })).map((q, k, all) => {
      if (k === 0) for (const m of list) {
        const at = new THREE.Vector3().setFromMatrixPosition(m).normalize();
        let best = 0;
        SECTORS.forEach((d, j) => d.dot(at) > SECTORS[best].dot(at) && (best = j));
        all[best].list.push(m);
      }
      return q;
    }));
    parts.forEach(({ i, dir, list }) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(shapes[i], mat, list.length);
      m.userData = { dir, all: list.length, shadow };
      list.forEach((q, j) => m.setMatrixAt(j, q));
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.frustumCulled = false;
      g.add(m);
    });
  };
  const any = (): V => {
    const y = rnd() * 2 - 1;
    const a = rnd() * 6.28;
    const q = Math.sqrt(1 - y * y);
    return v3(Math.cos(a) * q, y, Math.sin(a) * q);
  };
  /** Свободное сухое место */
  const dry = (n: V, gap = 0.3) => globe.wet(n) === 0 && globe.burrows.every((b) => angle(b.n, n) * R > BURROW_R + gap + 0.35) && [...globe.boulders, ...globe.rocks, ...globe.trees].every((b) => angle(b.n, n) * R > b.r + gap * 0.5);
  const around = (n: V, r: number): V => {
    const e = anyTangent(n);
    const a = rnd() * 6.28;
    const d = (Math.sqrt(rnd()) * r) / R;
    return unit(add(n, add(mul(e, Math.cos(a)), cross(e, n), Math.sin(a)), d));
  };
  const scatter = (count: number, size: () => number, gap = 0.3) => {
    const list: { n: V; size: number }[] = [];
    for (let i = 0; i < count * 6 && list.length < count; i++) {
      const n = any();
      if (dry(n, gap)) list.push({ n, size: size() });
    }
    return list;
  };
  /** Заросли гуще и выше к середине */
  const thickets = (per: number, size: () => number) =>
    globe.thickets.flatMap((t) =>
      Array.from({ length: Math.round(per * t.r * t.r) }, () => around(t.n, t.r)).filter((n) => dry(n, 0)).map((n) => ({ n, size: size() * (1.2 - (0.55 * angle(n, t.n) * R) / t.r) })),
    );

  if (id === 'earth') {
    const green: [number, number, number] = [0x3e5a18, 0x86ae36, 0xc8622a];
    const olive: [number, number, number] = [0x4a5218, 0xa8a83c, 0xe0a83a];
    const reeds = [zosterophyllum(1), zosterophyllum(2)];
    // Каждая заросль - пятно одного вида, как росло и на самом деле
    const kinds: { shapes: THREE.BufferGeometry[]; per: number; size: number }[] = [
      { shapes: [rhynia(1, 1.6, green), rhynia(2, 1.85, olive)], per: 8.5, size: 0.95 },
      { shapes: [sawdonia(3), sawdonia(4)], per: 5.5, size: 1.05 },
      { shapes: [psilophyton(5), psilophyton(6)], per: 6, size: 1.1 },
      { shapes: [rhacophyton(7), rhacophyton(8)], per: 3.2, size: 1.15 },
      { shapes: [asteroxylon(11), asteroxylon(12)], per: 6, size: 1.05 },
      { shapes: [drepanophycus(13), drepanophycus(14)], per: 5, size: 1.15 },
      { shapes: reeds, per: 8, size: 0.95 },
    ];
    kinds.forEach((k, i) => {
      const mine = globe.thickets.filter((_, j) => j % kinds.length === i);
      const list = mine.flatMap((t) =>
        Array.from({ length: Math.round(k.per * t.r * t.r) }, () => around(t.n, t.r)).filter((n) => dry(n, 0)).map((n) => ({ n, size: k.size * (0.85 + rnd() * 0.4) * (1.18 - (0.5 * angle(n, t.n) * R) / t.r) })),
      );
      // Немного того же растёт и поодиночке
      plant(k.shapes, [...list, ...scatter(i === 0 ? 420 : 90, () => k.size * (0.35 + rnd() * 0.4), 0.1)]);
    });
    // У самой воды камыш из зостерофиллума и кусты ракофитона
    const shore: V[] = [];
    for (let i = 0; i < 26000 && shore.length < 620; i++) {
      const l = globe.lakes[i % globe.lakes.length];
      const n = around(l.n, l.r * 1.8 + 2);
      const h = globe.relief(n) - LEVEL;
      if (h > -0.12 && h < 0.5 && globe.burrows.every((b) => angle(b.n, n) * R > BURROW_R + 0.8)) shore.push(n);
    }
    plant(reeds, shore.slice(0, 520).map((n) => ({ n, size: 0.55 + rnd() * 0.55 })));
    plant(kinds[3].shapes, shore.slice(520).map((n) => ({ n, size: 0.7 + rnd() * 0.5 })));
    // Мелочь под ногами
    plant([cooksonia(1), cooksonia(2)], scatter(700, () => 0.9 + rnd() * 0.8, 0.1), 0.95, false);
    plant([liverwort(1), liverwort(2)], scatter(520, () => 0.45 + rnd() * 0.55, 0.1), 1, false);
    // Великаны стоят поодиночке: это не лес
    const tall = (from: number, to: number) => globe.trees.slice(from, to).map((t) => ({ n: t.n, size: t.size }));
    plant([prototaxites(1), prototaxites(2)], tall(0, 6), 0.3);
    plant([cladoxylon(3, 7)], tall(6, 11), 0.3);
    plant([cladoxylon(5, 3.1), cladoxylon(6, 2.7)], tall(11, 18), 0.4);
    plant([archaeopteris(4)], tall(18, 23), 0.3);
  } else if (id === 'jungle') {
    plant([mushroom(0xff4a9a, 4.4, 1), mushroom(0x7a4aff, 3.6, 2), mushroom(0xffa02a, 3, 3)], globe.trees.map((t) => ({ n: t.n, size: t.size })), 0.5);
    const glow: [number, number, number][] = [[0x1a5a4a, 0x2ad8a8, 0x9affe8], [0x3a1a6a, 0x9a5aff, 0xff9af0], [0x1a4a6a, 0x3ab8ff, 0xaaf4ff]];
    const tufts = glow.map((c, i) => rhynia(20 + i, 1.2, c));
    plant(tufts, thickets(5, () => 0.7 + rnd() * 0.5));
    plant(tufts, scatter(500, () => 0.25 + rnd() * 0.4), 0.9, false);
    plant([mushroom(0xff7ac8, 0.7, 5), mushroom(0x5affc8, 0.55, 6)], scatter(260, () => 0.5 + rnd() * 0.8));
  } else {
    const ice = (a: number, b: number, sharp: number, glow: number, n: number, size = 0.9) => plant([spires(a, b, sharp, 1, glow), spires(a, b, sharp, 2, glow), spires(a, b, sharp, 3, glow)], scatter(n, () => size * (0.5 + rnd() * 0.7)));
    if (id === 'europa') ice(0xa8dcff, 0x9ae8ff, 6, 0.25, 120);
    if (id === 'miranda') ice(0x8adcd8, 0x4affe0, 5, 0.45, 70);
    if (id === 'triton') {
      ice(0xffc8e8, 0x8a9cff, 6, 0.4, 70);
      plant([vent(0xb098c8, 0x9ad8ff)], scatter(9, () => 0.8 + rnd() * 0.4, 1.4));
    }
    if (id === 'pluto') ice(0xe8c8a8, 0xffe8d0, 4, 0.06, 150, 1.05);
    if (id === 'iapetus') ice(0xd8e4f4, 0xb8dcff, 6, 0.15, 50, 0.7);
    if (id === 'abyss') ice(0x3a2050, 0xff6ae0, 5, 0.9, 110);
    if (id === 'io') {
      plant([vent(0xa87a28, 0xff7a1a)], scatter(12, () => 0.8 + rnd() * 0.5, 1.4));
      ice(0xc8a030, 0xffe04a, 5, 0.12, 60, 0.6);
    }
    if (id === 'venus') plant([vent(0x4a2a1a, 0xff5a12)], scatter(9, () => 0.7 + rnd() * 0.4, 1.4));
  }
  return g;
}
