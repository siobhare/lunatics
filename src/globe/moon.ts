import { makeRandom } from '../sim/math';
import { noise3 } from '../render/noise';
import { MOON, type PlanetInfo, type RGB, type Shape } from './planets';
import { add, angle, anyTangent, cross, dot, flat, mul, type V, unit, v3 } from './vec';

/** Место, откуда начинается игра */
export const START: V = unit(v3(0.25, 0.9, 0.35));
/** Радиус планеты: обойти её кругом можно за полминуты */
export const R = 26;
export const BURROW_R = 1.25;
export const BURROW_DEEP = 3.4;

export interface Spot {
  n: V;
  r: number;
}

/** Рост астронавта */
export const TALL = 2.1;
export interface Boulder extends Spot {
  /** Высота над грунтом */
  h: number;
  shape: Shape;
}

function fbm3(x: number, y: number, z: number, octaves: number): number {
  let s = 0;
  let a = 0.5;
  let w = 0;
  for (let i = 0; i < octaves; i++) {
    s += (noise3(x, y, z) * 2 - 1) * a;
    w += a;
    a *= 0.5;
    [x, y, z] = [x * 2.03 + 11.7, y * 2.03 + 5.1, z * 2.03 + 3.3];
  }
  return s / w;
}
const smooth = (v: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Высота поверхности воды, лавы или болота во впадинах */
export const LEVEL = -1.5;

/** Рельеф одной планеты. Каждая игра начинается на новом: seed решает, где холмы, норы и скалы */
export class Globe {
  readonly burrows: Spot[] = [];
  /** Крутые скалы: за ними можно спрятаться, и луч они не пропускают */
  readonly rocks: Spot[] = [];
  /** Валуны от половины до двух ростов астронавта: за ними прячется тот, кто ниже */
  readonly boulders: Boulder[] = [];
  readonly craters: Spot[] = [];
  /** Холмы (высота больше нуля) и впадины (меньше нуля) */
  readonly swells: (Spot & { h: number; along: V; long: number })[] = [];
  /** Посадочный модуль и луноход: сквозь них не пройти */
  readonly wrecks: Spot[] = [];
  /** Здесь стоит астронавт в начале */
  readonly start: V = START;
  private readonly shift: V;

  /** Озёра: воды, лавы или светящейся слизи */
  readonly lakes: Spot[] = [];
  /** Стволы: сквозь них не пройти, но свету они не помеха */
  readonly trees: (Spot & { size: number })[] = [];
  /** Заросли: лунатики вязнут в них */
  readonly thickets: Spot[] = [];

  constructor(readonly seed: number, readonly info: PlanetInfo = MOON) {
    const land = info.land;
    const rnd = makeRandom(seed);
    this.shift = v3(rnd() * 60, rnd() * 60, rnd() * 60);
    const any = (): V => {
      const y = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const q = Math.sqrt(1 - y * y);
      return v3(Math.cos(a) * q, y, Math.sin(a) * q);
    };
    const far = (n: V, list: Spot[], gap: number) => list.every((s) => angle(s.n, n) * R > gap + s.r);
    const fill = (list: Spot[], count: number, gap: number, r: () => number, ok: (n: V, r: number) => boolean) => {
      for (let i = 0; i < 4000 && list.length < count; i++) {
        const s = { n: any(), r: r() };
        if (far(s.n, list, gap + s.r) && ok(s.n, s.r)) list.push(s);
      }
    };
    const home = (n: V) => angle(n, this.start) * R;
    // Холмы и впадины вперемежку по всему шару. Один холм и одна впадина всегда видны со старта
    const north = anyTangent(this.start);
    const put = (d: number, a: number, r: number, h: number) => {
      const dir = add(mul(north, Math.cos(a)), cross(north, this.start), Math.sin(a));
      this.swells.push({ n: unit(add(mul(this.start, Math.cos(d / R)), dir, Math.sin(d / R))), r, h, along: north, long: 1 });
    };
    put(14, -0.6 + rnd() * 0.3, 14.8, land.height * 1.08);
    put(13, 1.75 + rnd() * 0.35, 12.8, -land.height * 1.08);
    // Широкие холмы и широкие впадины по очереди, чтобы и тех и других было поровну
    for (let i = 0; i < 9000 && this.swells.length < land.swells; i++) {
      const up = this.swells.length % 2 === 0;
      const r = up ? 12.8 + rnd() * 3.6 : 10.8 + rnd() * 3.2;
      const n = any();
      if (home(n) > r - 1 && this.swells.every((s) => angle(s.n, n) * R > (s.r + r) * (s.h > 0 === up ? 0.74 : 0.6))) this.swells.push({ n, r, along: unit(cross(n, any())), long: land.liquid && !up ? 1 + rnd() * 0.75 : 1, h: (up ? 1 : -1) * land.height * (0.88 + rnd() * 0.25) });
    }
    if (land.liquid)
      for (const w of this.swells) if (w.h < LEVEL * 1.25) this.lakes.push({ n: w.n, r: w.r * w.long * Math.sqrt(1 - Math.sqrt(LEVEL / w.h)) });
    /** Высоко ли место над водой */
    const dry = (n: V, over: number) => !land.liquid || this.relief(n) > LEVEL + over;
    // Норы раскиданы по всему шару, но не под ногами у астронавта
    fill(this.burrows, 28, 3.6, () => BURROW_R, (n) => home(n) > 6.5 && dry(n, 0.8));
    fill(this.rocks, land.cliffs, 9, () => 1.5 + rnd() * 0.5, (n, r) => home(n) > 6 && far(n, this.burrows, 2.2 + r) && dry(n, 0.9));
    // На Луне стоят настоящие аппараты
    if (info.id === 'moon') {
      this.wrecks.push({ n: this.near(this.start, 9, 12, rnd), r: 1.9 });
      this.wrecks.push({ n: this.near(mul(this.start, -1), 2, 14, rnd), r: 1.7 });
    }
    // Четыре роста: половина астронавта, один, полтора и два. Ширина у каждого своя
    for (let i = 0; i < 6000 && this.boulders.length < land.boulders; i++) {
      const k = this.boulders.length % 10;
      const size = [0.5, 1, 1.5, 0.5, 2, 1, 0.5, 1.5, 1, 2][k];
      let shape = land.shapes[Math.floor(rnd() * land.shapes.length)];
      if (shape === 'tall' && size < 1) shape = 'block';
      if (shape === 'flat' && size > 1.5) shape = 'round';
      const h = size * TALL * (0.94 + rnd() * 0.12);
      // Во сколько раз ширина больше высоты
      const wide = { flat: 1.7 + rnd() * 0.7, round: 0.95 + rnd() * 0.45, block: 0.8 + rnd() * 0.6, tall: 0.55 + rnd() * 0.2 }[shape];
      const r = Math.min(3, (h * wide) / 2);
      const n = any();
      if (home(n) > 3.4 + r && far(n, this.boulders, 1.2 + r) && far(n, this.burrows, 1.8 + r) && far(n, this.rocks, 1.6 + r) && far(n, this.wrecks, 1.4 + r) && dry(n, -0.3)) this.boulders.push({ n, r, h, shape });
    }
    fill(this.craters, land.craters, -0.4, () => 0.3 + rnd() ** 3 * 2, (n, r) => home(n) > 2.4 + r && far(n, this.burrows, r + 0.7) && far(n, this.rocks, r + 0.4) && far(n, this.boulders, r + 0.2) && dry(n, 0.5));
    // Лес и подлесок
    const clear = (n: V, r: number) => far(n, this.burrows, 1.4 + r) && far(n, this.rocks, 0.8 + r) && far(n, this.boulders, 0.6 + r) && far(n, this.wrecks, 1 + r) && dry(n, 0.35);
    const spots: Spot[] = [];
    fill(spots, land.trees ?? 0, 1.7, () => 0.42, (n, r) => home(n) > 4.2 && clear(n, r));
    for (const t of spots) this.trees.push({ ...t, size: 0.75 + rnd() * 0.5 });
    fill(this.thickets, land.thickets ?? 0, 0.2, () => 1.4 + rnd() * 1.5, (n, r) => home(n) > 3 + r && clear(n, r * 0.6) && far(n, this.trees, r * 0.5));
  }

  /** Высота местности: холмы и впадины до четырёх единиц */
  relief(n: V): number {
    const s = this.shift;
    const h = fbm3(n.x * 2.1 + s.x, n.y * 2.1 + s.y, n.z * 2.1 + s.z, 2) * 0.6;
    let sum = h;
    const wild = this.info.land.liquid !== undefined;
    for (const w of this.swells) {
      const c = dot(w.n, n);
      const reach = w.h < 0 && wild ? 1.7 * w.long : 1;
      if (c < 1 - ((w.r * reach) / R) ** 2 / 2) continue;
      let d = (Math.sqrt(Math.max(0, 2 - 2 * c)) * R) / w.r;
      if (w.h < 0 && wild) {
        // Озёрная котловина вытянута, а берег изрезан заливами и мысами
        const k = (dot(n, w.along) * R) / w.r;
        d = Math.sqrt(Math.max(0, d * d - k * k * (1 - 1 / w.long ** 2)));
        const [x, y, z] = [n.x * R + s.x, n.y * R + s.y, n.z * R + s.z];
        d *= 1 + fbm3(x * 0.2, y * 0.2, z * 0.2, 3) * 0.95 * smooth(d, 0.05, 0.4);
      }
      if (d < 1) sum += w.h * (1 - d * d) ** 2;
    }
    return sum;
  }

  /** Насколько глубоко в озере: 0 - суша */
  wet(n: V): number {
    return this.lakes.length ? Math.max(0, LEVEL - this.relief(n)) * (this.lakes.some((l) => angle(l.n, n) * R < l.r * 1.7 + 2) ? 1 : 0) : 0;
  }

  /** Где стоят ноги: на глубине астронавт и лунатики плывут */
  stand(n: V): number {
    const h = this.relief(n);
    return h < LEVEL - 0.75 && this.wet(n) > 0 ? LEVEL - 0.75 : h;
  }

  /** Куда и как круто поднимается склон: касательный вектор */
  slope(n: V): V {
    const e = anyTangent(n);
    const f = cross(e, n);
    const d = 0.03;
    const g = (t: V) => (this.relief(unit(add(n, t, d))) - this.relief(unit(add(n, t, -d)))) / (2 * d * R);
    return add(mul(e, g(e)), f, g(f));
  }

  /** Точная поверхность для рисования: с кратерами и ямами нор. tone: светлее или темнее обычного */
  surface(n: V): { h: number; tone: number; glow: number } {
    const [x, y, z] = [n.x * R, n.y * R, n.z * R];
    const own = this.feature(n, x, y, z);
    let h = this.relief(n) + fbm3(x * 0.8 + 40, y * 0.8, z * 0.8, 2) * 0.05 + own.h;
    let tone = this.relief(n) * 0.42 * (3.5 / this.info.land.height) + own.tone;
    let glow = own.glow;
    for (const c of this.craters) {
      const cos = dot(c.n, n);
      if (cos < 0.96) continue;
      const wob = 1 + (noise3(x * 1.4 + c.r * 9, y * 1.4, z * 1.4) - 0.5) * 0.18;
      const d = (Math.sqrt(Math.max(0, 2 - 2 * cos)) * R) / (c.r * wob);
      if (d > 2.2) continue;
      if (d < 1) {
        const bowl = (1 - d * d) ** 1.25;
        h -= bowl * c.r * 0.24;
        tone -= bowl * 0.75;
      }
      const rim = Math.exp(-(((d - 1.02) / (d < 1 ? 0.14 : 0.32)) ** 2));
      h += rim * c.r * 0.08;
      tone += rim * 0.5;
    }
    for (const b of this.burrows) {
      const cos = dot(b.n, n);
      if (cos < 0.99) continue;
      const d = (Math.sqrt(Math.max(0, 2 - 2 * cos)) * R) / (BURROW_R * (1 + (noise3(x * 1.3, y * 1.3, z * 1.3) - 0.5) * 0.16));
      const heap = Math.exp(-(((d - 1.22) / 0.34) ** 2)) * (d > 1 ? 1 : 0.4);
      h += heap * (0.16 + noise3(x * 3.7, y * 3.7, z * 3.7) * 0.34);
      tone += heap * (noise3(x * 5, y * 5, z * 5) - 0.75) * 0.9;
      if (d < 1) {
        const shaft = smooth(1 - d, 0, 0.3);
        h -= shaft * BURROW_DEEP;
        tone -= shaft * 6;
        glow = -shaft * smooth(d, 0.75, 0.15); // меньше нуля - свет норы, больше - трещины
      }
    }
    return { h, tone, glow };
  }

  /** Чем поверхность этой планеты отличается от прочих */
  private feature(n: V, x: number, y: number, z: number): { h: number; tone: number; glow: number } {
    const id = this.info.id;
    const f = (k: number, s: number, o: number) => fbm3(x * k + s, y * k + s * 0.7, z * k + s * 1.3, o);
    let [h, tone, glow] = [0, 0, 0];
    if (id === 'mars') {
      // Песчаная рябь и дюны
      const sand = smooth(f(0.1, 60, 3), -0.25, 0.25);
      const ripple = Math.sin((x * 0.5 + y * 0.4 + z * 0.77) * 4.6 + f(0.12, 30, 2) * 9);
      h = ripple * 0.045 * sand;
      tone = ripple * 0.14 * sand + (sand - 0.5) * 0.5;
    } else if (id === 'europa' || id === 'triton' || id === 'miranda') {
      // Лёд: длинные трещины и гряды
      for (let i = 0; i < 4; i++) {
        const a = i * 0.83 + 0.2;
        const v = x * Math.cos(a) + z * Math.sin(a) + y * Math.sin(a * 2.3) + f(0.12, i * 9 + 4, 3) * 3.4;
        const e = Math.abs(((((v / 6) % 1) + 1) % 1) - 0.5) * 6;
        const crack = Math.exp(-((e / 0.2) ** 2));
        h += Math.exp(-((e / 0.5) ** 2)) * 0.14 - crack * 0.22;
        tone -= crack * (id === 'europa' ? 2.6 : 1);
      }
      if (id === 'triton') tone += (noise3(x * 1.6, y * 1.6, z * 1.6) - 0.5) * 1.3;
    } else if (id === 'io') {
      const v = f(0.2, 3, 4);
      h = v * 0.2;
      tone = v * 1.6;
    } else if (id === 'jungle' || id === 'abyss') {
      const v = Math.abs(f(0.24, 7, 3));
      h = v * 0.26;
      tone = v * 1.4 - 0.4;
      glow = 1 - smooth(v, 0, 0.05);
    } else if (id === 'venus') {
      // Потрескавшиеся базальтовые плиты, в трещинах местами лава
      const [u, v, w] = [x * 0.42 + f(0.5, 1, 2) * 0.35, y * 0.42 + f(0.5, 9, 2) * 0.35, z * 0.42];
      let [d1, d2, own] = [9, 9, 0];
      const hash = (a: number, b: number, c: number, k: number) => {
        const q = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + k * 51.3) * 43758.5453;
        return q - Math.floor(q);
      };
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -1; k <= 1; k++) {
            const [a, b, c] = [Math.floor(u) + i, Math.floor(v) + j, Math.floor(w) + k];
            const id0 = hash(a, b, c, 0);
            const d = Math.hypot(a + id0 - u, b + hash(a, b, c, 1) - v, c + hash(a, b, c, 2) - w);
            if (d < d1) [d2, d1, own] = [d1, d, id0];
            else if (d < d2) d2 = d;
          }
      const edge = d2 - d1;
      h = (own - 0.5) * 0.14 - (1 - smooth(edge, 0.02, 0.13)) * 0.17;
      tone = (own - 0.5) * 0.7 - (1 - smooth(edge, 0, 0.1)) * 0.8;
      glow = (1 - smooth(edge, 0.01, 0.075)) * smooth(f(0.13, 3, 3), 0.0, 0.3);
    } else if (id === 'earth') {
      // Мшистые кочки, а у воды - ил и рябь
      const v = f(0.7, 11, 3);
      h = v * 0.1;
      tone = v * 0.5;
      const shore = this.relief(n) - LEVEL;
      if (shore < 0.7) tone -= (0.7 - shore) * 0.25;
    }
    return { h, tone, glow };
  }

  /** Оттенок грунта в точке */
  shade(n: V, tone: number): RGB {
    const id = this.info.id;
    const s = this.shift;
    const m = fbm3(n.x * 2.9 + s.y, n.y * 2.9 + s.z, n.z * 2.9 + s.x, 4);
    const fine = fbm3(n.x * 11, n.y * 11, n.z * 11, 2) * 0.05;
    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    if (id === 'moon') {
      const sea = smooth(fbm3(n.x * 1.6 + s.y, n.y * 1.6 + s.z, n.z * 1.6 + s.x, 3), 0.02, 0.3); // тёмные «моря»
      const v = clamp(0.36 - sea * 0.13 + tone * 0.13 + fine, 0.004, 0.7);
      return [v * (1 - sea * 0.03), v, v * (1.04 + sea * 0.12)];
    }
    const v = clamp(0.36 + tone * 0.11 + fine, 0.004, 0.72) * 2.1;
    const two = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map((i) => (a[i] + (b[i] - a[i]) * k) * v) as RGB;
    switch (id) {
      case 'earth': {
        // Суша в девоне: мох и печёночники, красный песчаник, у воды тёмный ил
        const shore = this.relief(n) - LEVEL;
        const moss = two([0.13, 0.24, 0.05], [0.24, 0.33, 0.08], smooth(m, -0.2, 0.25));
        const red = two([0.42, 0.2, 0.1], [0.5, 0.29, 0.15], smooth(m, -0.1, 0.3));
        const bare = clamp(smooth(m, 0.08, 0.26) + smooth(this.relief(n), 2, 3.6) * 0.6, 0, 1);
        const mud = two([0.3, 0.23, 0.13], [0.36, 0.29, 0.17], 0.5);
        const wet = this.lakes.length ? smooth(shore, 0.75, 0.1) : 0;
        return [0, 1, 2].map((i) => { const g = moss[i] + (red[i] - moss[i]) * bare; return g + (mud[i] - g) * wet; }) as RGB;
      }
      case 'mars': return two([0.47, 0.2, 0.1], [0.27, 0.16, 0.12], smooth(m, 0.12, 0.4));
      case 'venus': return two([0.36, 0.2, 0.12], [0.44, 0.27, 0.15], smooth(m, -0.2, 0.3));
      case 'mercury': return two([0.42, 0.37, 0.31], [0.56, 0.46, 0.33], smooth(m, -0.2, 0.3));
      case 'io': return two([0.78, 0.64, 0.17], [0.7, 0.25, 0.06], smooth(m, 0, 0.3));
      case 'europa': return two([0.62, 0.76, 0.88], [0.42, 0.2, 0.12], clamp(-tone * 0.5, 0, 1));
      case 'miranda': return two([0.34, 0.47, 0.5], [0.52, 0.62, 0.6], smooth(m, -0.1, 0.1));
      case 'triton': return two([0.72, 0.48, 0.56], [0.36, 0.44, 0.62], smooth(m, -0.12, 0.2));
      case 'pluto': {
        // Светлое сердце на рыжей равнине, рядом со стартом
        const e = anyTangent(this.start);
        const hx = (dot(n, cross(e, this.start)) * R) / 9;
        const hz = (dot(n, e) * R - 1) / 9;
        const q = (hx * hx + hz * hz - 0.75) ** 3 - hx * hx * hz ** 3 * 1.3;
        return two([0.46, 0.27, 0.16], [0.8, 0.72, 0.64], dot(n, this.start) > 0 ? 1 - smooth(q + m * 0.12, -0.06, 0.06) : 0);
      }
      case 'jungle': return two([0.1, 0.34, 0.3], [0.36, 0.16, 0.5], smooth(m, -0.15, 0.2));
      case 'abyss': return two([0.16, 0.1, 0.24], [0.34, 0.2, 0.36], smooth(m, -0.2, 0.3));
      default: {
        // Япет: одна половина из светлого льда, другая тёмная, как сажа
        const dark = smooth(n.x * 0.8 + n.z * 0.6 + m * 0.35 + tone * 0.05, -0.05, 0.05);
        return two([0.66, 0.69, 0.76], [0.1, 0.075, 0.06], dark);
      }
    }
  }

  /** Случайное место на расстоянии от from до to единиц от точки n */
  near(n: V, from: number, to: number, rnd = Math.random): V {
    for (let i = 0; i < 60; i++) {
      const a = (from + rnd() * (to - from)) / R;
      const e = anyTangent(n);
      const t = rnd() * Math.PI * 2;
      const d = add(mul(e, Math.cos(t)), cross(e, n), Math.sin(t));
      const p = unit(add(mul(n, Math.cos(a)), d, Math.sin(a)));
      if ([...this.rocks, ...this.boulders, ...this.burrows, ...this.trees].every((s) => angle(s.n, p) * R > s.r + 2.6) && this.wet(p) === 0) return p;
    }
    return unit(flat(n, anyTangent(n)));
  }
}
