import * as THREE from 'three';
import { clamp } from '../../sim/math';
import { hide, type Pose, RigBuilder, type V3 } from './rig';
import { crawl, type Act, type Species, wave } from './species';
import { face, grin } from './species2';

/** Лунатики девонского периода: звери настоящие, глаза и характер мультяшные */
const { sin, cos, PI, max, abs } = Math;
const sides = [-1, 1] as const;

/** Моргание и испуг для глаз из face() */
const blink = (p: Pose, eyes: number[], a: Act) => {
  const shut = max(0, sin(a.t * 0.9) - 0.96) * 25;
  eyes.forEach((e) => (p.sy[e] = clamp(1 - shut - a.fear * 0.35, 0.1, 1)));
};

/** Трилобит: щит-голова, рёбра-сегменты, хвостовой щиток и два десятка ножек */
function trilobite(): Species {
  const b = new RigBuilder();
  const shell = { color: hide(0xb8793a, 0x5a3416, { spots: 0x8a5222, scale: 3.4, low: 0.5 }), rough: 0.35, bump: 0.6 };
  const dark = { color: 0x3c2410, rough: 0.4, bump: 0.3 };
  const root = b.bone(-1, 0, 0, 0);
  const head = b.bone(root, 0.3, 0.42, 0);
  // Голова: полукруглый щит с длинными щёчными шипами
  b.ball(head, [0.42, 0.44, 0], [0.62, 0.36, 0.86], shell, (x, y) => (x < -0.1 ? 0.9 : 1) * (y < 0 ? 0.55 : 1), 26);
  b.ball(head, [0.46, 0.66, 0], [0.34, 0.24, 0.3], shell, undefined, 16);
  const eyes = face(b, head, 0.6, 0.86, 0.36, 0.23, 0x3a8a2a, 0x9a622a);
  grin(b, head, 1.0, 0.4, 0.26, 4);
  for (const s of sides) b.spike(head, [0.2, 0.32, s * 0.8], [-1.0, 0.3, s * 0.98], 0.1, shell, [0, 0, s * 0.12]);
  // Трезубец на носу: так выглядел валлизеропс из девона Марокко
  b.tube([head], [[0.98, 0.52, 0], [1.4, 0.72, 0]], [0.055, 0.045], dark, 7, 3);
  for (const k of [-1, 0, 1]) b.spike(head, [1.38, 0.72, k * 0.05], [1.95, 0.98 - abs(k) * 0.06, k * 0.36], 0.05, dark, [0, -0.04, k * 0.06]);
  // Туловище из сегментов: каждый на своей кости, поэтому трилобит изгибается
  const segs: number[] = [];
  let parent = root;
  for (let i = 0; i < 6; i++) {
    const x = -0.02 - i * 0.22;
    const w = 0.76 - i * 0.06;
    const s = b.bone(parent, x, 0.38, 0);
    b.ball(s, [x, 0.42, 0], [0.16, 0.26, w * 0.36], shell, undefined, 12);
    for (const k of sides) b.ball(s, [x - 0.04, 0.34, k * w * 0.62], [0.13, 0.15, w * 0.42], shell, undefined, 12);
    segs.push(s);
    parent = s;
  }
  const tail = b.bone(parent, -1.36, 0.36, 0);
  b.ball(tail, [-1.46, 0.36, 0], [0.32, 0.2, 0.42], shell, undefined, 16);
  const legs: number[][] = [];
  for (let i = 0; i < 5; i++)
    for (const s of sides) {
      const x = 0.3 - i * 0.3;
      const h = b.bone(root, x, 0.32, s * 0.45);
      const k = b.bone(h, x - 0.05, 0.34, s * 0.8);
      b.tube([h, k], [[x, 0.32, s * 0.4], [x - 0.05, 0.36, s * 0.82], [x - 0.12, 0, s * 1.02]], [0.06, 0.05, 0.02], dark, 6, 3);
      legs.push([h, k]);
    }
  const feelers = sides.map((s) => {
    const f = b.bone(head, 0.95, 0.4, s * 0.14);
    b.tube([f], [[0.95, 0.4, s * 0.14], [1.35, 0.62, s * 0.36], [1.75, 0.6, s * 0.62]], [0.035, 0.028, 0.014], dark, 6);
    return f;
  });
  return {
    title: 'Валлизеропс', kind: 'small', rig: b.build(), size: 1.12, height: 1.15, slime: 0xffb04a, voice: 1.45, pace: 2.4,
    animate(p, a) {
      crawl(p, legs, a, 0.55, 0.4);
      // Испугавшись, сворачивается, как настоящий трилобит
      const curl = a.panic * 0.32 + a.fear * 0.06;
      segs.forEach((s, i) => {
        p.rz[s] = curl + sin(a.stride * 1.2 - i * 0.7) * 0.05 * a.walk;
        p.ry[s] = sin(a.stride - i * 0.6) * 0.07 * a.walk;
      });
      p.rz[tail] = curl;
      p.rz[head] = sin(a.t * 2) * 0.04 + a.near * 0.15;
      feelers.forEach((f, i) => (p.ry[f] = sin(a.t * 5 + i * 2) * 0.3));
      blink(p, eyes, a);
    },
  };
}

/** Гониатит: родня аммонитов, спиральная раковина и пучок щупалец */
function goniatite(giant = false): Species {
  const b = new RigBuilder();
  const stripe = (x: number, y: number) => new THREE.Color(sin(Math.atan2(y - 1.05, x + 0.25) * 11 + Math.hypot(x + 0.25, y - 1.05) * 3) > 0.15 ? (giant ? 0xf0d8a0 : 0xe8e0c8) : giant ? 0x2a7a86 : 0xb0482a);
  const shell = { color: stripe, rough: 0.18, bump: 0.2 };
  const soft = { color: hide(giant ? 0xc86ab0 : 0xff9a7a, giant ? 0xf4c8e4 : 0xffd8c0, { low: 0.8 }), rough: 0.3, bump: 0.2 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, 0, 0.8, 0);
  // Спираль: чем дальше от центра, тем толще виток
  const pts: V3[] = [];
  const radii: number[] = [];
  for (let i = 0; i <= 30; i++) {
    const k = i / 30;
    const t = k * PI * 4.1 + 1.1;
    const r = 0.06 + k ** 1.35 * 0.62;
    pts.push([-0.25 + cos(t) * r, 1.05 + sin(t) * r, 0]);
    radii.push(0.05 + k ** 1.2 * 0.38);
  }
  b.tube([body], pts, radii, shell, 14, 2);
  const head = b.bone(body, 0.4, 0.75, 0);
  b.ball(head, [0.52, 0.72, 0], [0.4, 0.38, 0.4], soft);
  const eyes = face(b, head, 0.62, 0.98, 0.3, giant ? 0.2 : 0.24, 0xffc02a, giant ? 0xb05a9a : 0xf08a68);
  const arms: number[][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2 + 0.4;
    const [y, z] = [0.55 + sin(a) * 0.16, cos(a) * 0.24];
    const c0 = b.bone(head, 0.78, y, z);
    const c1 = b.bone(c0, 1.0, 0.3 + sin(a) * 0.1, z * 2.1);
    b.tube([c0, c1], [[0.7, y, z], [1.02, 0.34 + sin(a) * 0.1, z * 2], [1.24, 0.04, z * 3]], [0.085, 0.06, 0.025], soft, 7, 4);
    arms.push([c0, c1]);
  }
  return {
    title: giant ? 'Гониатит-великан' : 'Гониатит', kind: giant ? 'large' : 'small', rig: b.build(), size: giant ? 1.15 : 1.12, height: 2.1, slime: giant ? 0xff7ae0 : 0xff7a5a, voice: giant ? 0.5 : 1.7, pace: giant ? 0.9 : 1.5,
    animate(p, a) {
      const hop = abs(sin(a.stride));
      p.py[body] = hop * 0.14 * a.walk;
      p.rz[body] = sin(a.stride * 2) * 0.09 * a.walk - a.panic * 0.35;
      // Прячется в раковину
      p.scale(head, 1 - a.fear * (1 - a.panic) * 0.35);
      p.px[head] = -a.fear * (1 - a.panic) * 0.25;
      arms.forEach((c, i) => wave(p, c, a.t * (3 + a.panic * 12) + a.stride + i * 0.8, i % 2 ? 1 : -1, 0.16 + a.walk * 0.14));
      blink(p, eyes, a);
    },
  };
}

/** Панцирный паук тригонотарбид: один из первых жителей суши */
function trigonotarbid(): Species {
  const b = new RigBuilder();
  const plate = { color: hide(0x7a8a3a, 0x2e3a16, { spots: 0xa8b04a, scale: 3 }), rough: 0.4, bump: 0.7 };
  const dark = { color: 0x2a3214, rough: 0.45, bump: 0.4 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, 0, 0.62, 0);
  b.ball(body, [0.18, 0.66, 0], [0.46, 0.32, 0.42], plate);
  const back = b.bone(body, -0.2, 0.7, 0);
  // Брюшко в щитках, как черепица
  b.ball(back, [-0.72, 0.78, 0], [0.66, 0.46, 0.6], plate, (x, y) => 1 + sin(x * 13) * 0.05 * max(0, y), 26);
  for (let i = 0; i < 4; i++) for (const s of sides) b.bead(back, [-0.45 - i * 0.2, 1.17 - i * 0.05, s * 0.2], 0.05, 0xe8ff6a, 2);
  const eyes = face(b, body, 0.42, 0.94, 0.2, 0.2, 0xff5a2a, 0x66762e);
  for (const s of sides) b.bead(body, [0.3, 1.0, s * 0.42], 0.07, 0xffd23a, 2.2);
  const fangs = sides.map((s) => {
    const f = b.bone(body, 0.58, 0.55, s * 0.12);
    b.spike(f, [0.58, 0.58, s * 0.12], [0.72, 0.24, s * 0.06], 0.08, { color: 0xf0e8c0, rough: 0.2, bump: 0 });
    return f;
  });
  const legs: number[][] = [];
  for (let i = 0; i < 4; i++)
    for (const s of sides) {
      const x = 0.38 - i * 0.2;
      const f = (1.4 - i) * 0.5;
      const h = b.bone(body, x, 0.62, s * 0.34);
      const k = b.bone(h, x + f * 0.6, 1.12, s * 0.86);
      b.tube([h, k], [[x, 0.62, s * 0.3], [x + f * 0.6, 1.12, s * 0.86], [x + f * 1.2, 0, s * 1.34]], [0.085, 0.07, 0.022], dark, 7);
      legs.push([h, k]);
    }
  return {
    title: 'Панцирный паук', kind: 'small', rig: b.build(), size: 1.12, height: 1.5, slime: 0xd8ff4a, voice: 1.9, pace: 2.3,
    animate(p, a) {
      crawl(p, legs, a, 0.42, 0.45);
      p.py[body] = sin(a.stride * 2) * 0.04 * a.walk + a.near * sin(a.t * 9) * 0.05;
      p.rz[back] = sin(a.t * 2.2) * 0.06 - a.panic * 0.3;
      fangs.forEach((f, i) => (p.rz[f] = sin(a.t * 7 + i * PI) * 0.2 * (0.3 + a.near)));
      blink(p, eyes, a);
    },
  };
}

/** Тиктаалик: рыба с шеей и плавниками-лапами, первая вышла на берег */
function tiktaalik(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0x6a8a4a, 0xd8d0a0, { spots: 0x40602c, scale: 4, low: 0.8 }), rough: 0.4, bump: 0.9 };
  const fin = { color: hide(0x587a3e, 0xa8b070), rough: 0.45, bump: 0.6 };
  const root = b.bone(-1, 0, 0, 0);
  const trunk = b.bone(root, 0, 0.75, 0);
  b.ball(trunk, [-0.1, 0.78, 0], [0.95, 0.46, 0.6], skin, (x) => 1 - max(0, -x) * 0.16, 28);
  // Плоская крокодилья голова
  const head = b.bone(trunk, 0.7, 0.9, 0);
  b.ball(head, [1.2, 0.94, 0], [0.76, 0.24, 0.54], skin, (x, _y, z) => 1 - max(0, x) * 0.1 - abs(z) * 0.02, 26);
  const jaw = b.bone(head, 0.8, 0.78, 0);
  b.ball(jaw, [1.2, 0.74, 0], [0.7, 0.13, 0.46], { ...skin, color: 0xd8d0a0 }, undefined, 22);
  const eyes = face(b, head, 1.0, 1.24, 0.24, 0.25, 0xffb01e, 0x5a7a3c);
  for (let i = 0; i < 7; i++) for (const s of sides) b.spike(head, [1.0 + i * 0.13, 0.84, s * (0.46 - i * 0.045)], [1.02 + i * 0.13, 0.68, s * (0.47 - i * 0.045)], 0.035, { color: 0xfff8e0, rough: 0.2, bump: 0 });
  // Хвост с плавниковой каймой
  const chain: number[] = [];
  let parent = trunk;
  for (let i = 0; i < 3; i++) {
    const x = -0.85 - i * 0.5;
    parent = b.bone(parent, x, 0.75, 0);
    chain.push(parent);
  }
  b.tube(chain, [[-0.8, 0.78, 0], [-1.35, 0.74, 0], [-1.85, 0.72, 0], [-2.4, 0.76, 0]], [0.42, 0.28, 0.16, 0.04], skin, 12);
  b.ball(chain[1], [-1.65, 0.98, 0], [0.62, 0.32, 0.05], fin, undefined, 16);
  b.ball(chain[2], [-2.15, 0.78, 0], [0.42, 0.42, 0.05], fin, undefined, 16);
  // Четыре мясистых плавника с лучами
  const legs: number[][] = [];
  for (const [x, len] of [[0.45, 1], [-0.6, 0.85]] as const)
    for (const s of sides) {
      const h = b.bone(trunk, x, 0.7, s * 0.45);
      const k = b.bone(h, x + 0.12, 0.5, s * (0.45 + 0.45 * len));
      b.tube([h, k], [[x, 0.7, s * 0.42], [x + 0.12, 0.52, s * (0.45 + 0.45 * len)], [x + 0.2, 0.14, s * (0.6 + 0.5 * len)]], [0.2, 0.16, 0.12], skin, 9);
      for (let i = -2; i <= 2; i++) b.spike(k, [x + 0.2, 0.14, s * (0.6 + 0.5 * len)], [x + 0.32 + i * 0.16, 0.02, s * (0.92 + 0.5 * len - abs(i) * 0.05)], 0.055, fin);
      legs.push([h, k]);
    }
  return {
    title: 'Тиктаалик', kind: 'medium', rig: b.build(), size: 1.0, height: 1.7, slime: 0x9ae04a, voice: 0.8, pace: 1.4,
    animate(p, a) {
      crawl(p, legs, a, 0.6, 0.35);
      p.ry[trunk] = sin(a.stride) * 0.14 * a.walk;
      p.py[trunk] = abs(sin(a.stride)) * 0.05 * a.walk;
      p.ry[head] = -sin(a.stride) * 0.16 * a.walk + sin(a.t * 1.1) * 0.2 * (1 - a.fear);
      p.rz[head] = 0.06 + a.panic * 0.3;
      p.rz[jaw] = -(0.08 + max(0, sin(a.t * 5)) * 0.3 * a.near + a.fear * 0.35);
      chain.forEach((c, i) => (p.ry[c] = sin(a.stride - 0.8 - i * 0.7 + a.t * a.panic * 9) * (0.16 + a.walk * 0.14)));
      blink(p, eyes, a);
    },
  };
}

/** Ракоскорпион: клешни, вёсла и хвост-игла. giant - двух с половиной метровый Якелоптер */
function eurypterid(giant: boolean): Species {
  const b = new RigBuilder();
  const [top, low, spot] = giant ? [0x3a5a8a, 0x16263e, 0x5a86c0] : [0x9a5a6a, 0x4a1f2a, 0xc88a90];
  const shell = { color: hide(top, low, { spots: spot, scale: 2.6, low: 0.8 }), rough: 0.28, bump: 0.7 };
  const dark = { color: low, rough: 0.35, bump: 0.4 };
  const root = b.bone(-1, 0, 0, 0);
  const trunk = b.bone(root, 0.2, 0.7, 0);
  b.ball(trunk, [0.45, 0.72, 0], [0.62, 0.34, 0.68], shell, (x, _y, z) => 1 + (abs(z) > 0.6 && x > 0 ? 0.06 : 0), 26);
  const eyes = face(b, trunk, 0.72, 1.02, 0.34, 0.24, giant ? 0xffe04a : 0x4ae0ff, top);
  // Суставчатый хвост с шипом
  const chain: number[] = [];
  let parent = trunk;
  for (let i = 0; i < 7; i++) {
    const x = 0.0 - i * 0.27;
    parent = b.bone(parent, x, 0.7, 0);
    chain.push(parent);
    const w = 0.62 * (1 - i * 0.11);
    b.ball(parent, [x - 0.1, 0.7, 0], [0.2, 0.28 - i * 0.026, w], shell, undefined, 16);
    if (i > 1) for (const s of sides) b.spike(parent, [x - 0.1, 0.66, s * w * 0.9], [x - 0.34, 0.6, s * (w + 0.12)], 0.06, dark);
  }
  b.spike(parent, [-1.75, 0.7, 0], [-2.55, 0.92, 0], 0.13, dark, [0, -0.1, 0]);
  b.bead(parent, [-2.56, 0.93, 0], 0.07, giant ? 0x6adfff : 0xff6a9a, 4);
  // Клешни с зубцами
  const claws = sides.map((s) => {
    const u = b.bone(trunk, 0.85, 0.66, s * 0.3);
    const f = b.bone(u, 1.4, 0.86, s * 0.66);
    const t = b.bone(f, 1.72, 0.84, s * 0.56);
    b.tube([u, f], [[0.85, 0.66, s * 0.3], [1.4, 0.86, s * 0.66], [1.72, 0.84, s * 0.56]], [0.12, 0.11, 0.13], shell, 9);
    b.spike(f, [1.7, 0.9, s * 0.6], [2.5, 1.0, s * 0.5], 0.13, dark, [0, 0.14, s * 0.12]);
    b.spike(t, [1.7, 0.78, s * 0.56], [2.42, 0.72, s * 0.38], 0.11, dark, [0, -0.1, 0]);
    for (let i = 0; i < 3; i++) b.spike(t, [1.92 + i * 0.16, 0.76, s * 0.5], [1.94 + i * 0.16, 0.92, s * 0.48], 0.035, { color: 0xf4ecd0, rough: 0.2, bump: 0 });
    return [u, f, t];
  });
  const legs: number[][] = [];
  for (let i = 0; i < 4; i++)
    for (const s of sides) {
      const x = 0.7 - i * 0.26;
      const f = (1.2 - i) * 0.4;
      const h = b.bone(trunk, x, 0.6, s * 0.5);
      const k = b.bone(h, x + f * 0.6, 0.95, s * 1.02);
      b.tube([h, k], [[x, 0.6, s * 0.46], [x + f * 0.6, 0.95, s * 1.02], [x + f * 1.2, 0, s * 1.45]], [0.1, 0.08, 0.03], dark, 7);
      legs.push([h, k]);
    }
  // Плавательные вёсла
  const oars = sides.map((s) => {
    const o = b.bone(trunk, -0.1, 0.62, s * 0.55);
    b.tube([o], [[-0.1, 0.62, s * 0.5], [-0.45, 0.66, s * 1.0]], [0.1, 0.09], shell, 8, 3);
    b.ball(o, [-0.7, 0.64, s * 1.28], [0.38, 0.05, 0.22], shell, undefined, 14);
    return o;
  });
  return giant
    ? { title: 'Якелоптер', kind: 'large', rig: b.build(), size: 1.0, height: 1.9, slime: 0x4ab0ff, voice: 0.5, pace: 1.0, animate }
    : { title: 'Ракоскорпион', kind: 'medium', rig: b.build(), size: 0.98, height: 1.6, slime: 0xff6a9a, voice: 1.0, pace: 1.6, animate };
  function animate(p: Pose, a: Act): void {
    crawl(p, legs, a, 0.4, 0.36);
    p.py[trunk] = sin(a.stride * 2) * 0.04 * a.walk;
    // Хвост заносит над спиной, когда близко
    chain.forEach((c, i) => {
      p.rz[c] = -(0.05 + a.near * 0.26 + a.fear * 0.12) + sin(a.t * 1.8 - i * 0.5) * 0.03;
      p.ry[c] = sin(a.stride - i * 0.6) * 0.08 * a.walk + sin(a.t * 14 - i) * 0.1 * a.panic;
    });
    claws.forEach(([u, f, t], i) => {
      const s = i ? 1 : -1;
      const snap = max(0, sin(a.t * 6 + i * PI));
      p.ry[u] = -s * (sin(a.t * 1.5 + i) * 0.1 - a.near * 0.25);
      p.rz[u] = 0.1 + a.near * 0.25 + a.fear * 0.5;
      p.rz[f] = sin(a.t * 2 + i) * 0.06 + a.panic * sin(a.t * 15 + i) * 0.3;
      p.rz[t] = -(0.1 + snap * 0.45 * (0.25 + a.near));
    });
    oars.forEach((o, i) => (p.rx[o] = (i ? -1 : 1) * (0.12 + sin(a.t * 3 + i) * 0.16 + a.panic * sin(a.t * 20) * 0.5)));
    blink(p, eyes, a);
  }
}

/** Дунклеостей: панцирная рыбина с костяными ножницами вместо зубов. Ходит на плавниках */
function dunkleosteus(): Species {
  const b = new RigBuilder();
  const armor = { color: hide(0x5a6a7c, 0x9aa6b0, { spots: 0x3e4c5c, scale: 1.9, low: 1 }), rough: 0.38, bump: 1 };
  const skin = { color: hide(0x2e6a7a, 0xc8dcd0, { spots: 0x1e4c5a, scale: 2.4, low: 0.9 }), rough: 0.25, bump: 0.5 };
  const bone = { color: 0xf0e6cc, rough: 0.25, bump: 0.3 };
  const seam = { color: 0x202a34, rough: 0.6, bump: 0 };
  const root = b.bone(-1, 0, 0, 0);
  const trunk = b.bone(root, 0, 1.15, 0);
  b.ball(trunk, [-0.15, 1.2, 0], [0.95, 0.82, 0.72], armor, (x) => 1 + max(0, x) * 0.08, 30);
  const head = b.bone(trunk, 0.45, 1.35, 0);
  b.ball(head, [0.82, 1.42, 0], [0.72, 0.66, 0.68], armor, (x, y) => 1 + max(0, x) * max(0, y) * 0.12, 30);
  // Швы между костяными щитами
  for (const x of [0.32, 0.78]) b.add(new THREE.TorusGeometry(x > 0.5 ? 0.69 : 0.74, 0.03, 6, 40).rotateY(PI / 2).translate(x, 1.36, 0), x > 0.5 ? head : trunk, seam);
  for (let i = 0; i < 5; i++) b.ball(trunk, [0.2 - i * 0.24, 2.0 - i * i * 0.022, 0], [0.12, 0.09, 0.1], bone, undefined, 10);
  const eyes = face(b, head, 1.05, 1.72, 0.44, 0.27, 0xff6a1e, 0x4a5a6c);
  // Костяное кольцо вокруг глаза - настоящая примета дунклеостея
  for (const s of sides) b.add(new THREE.TorusGeometry(0.29, 0.05, 8, 26).rotateY(PI / 2 - s * 0.2).translate(1.1, 1.73, s * 0.46), head, bone);
  // Верхние клыки-пластины и нижняя челюсть с лезвиями
  for (const s of sides) b.spike(head, [1.36, 1.2, s * 0.2], [1.5, 0.72, s * 0.15], 0.16, bone, [0.05, 0, 0]);
  for (let i = 0; i < 3; i++) for (const s of sides) b.spike(head, [1.22 - i * 0.2, 1.1, s * (0.36 + i * 0.05)], [1.24 - i * 0.2, 0.9, s * (0.36 + i * 0.05)], 0.09, bone);
  const jaw = b.bone(head, 0.5, 0.98, 0);
  b.ball(jaw, [0.9, 0.78, 0], [0.62, 0.22, 0.5], armor, undefined, 22);
  for (const s of sides) b.spike(jaw, [1.4, 0.82, s * 0.13], [1.5, 1.22, s * 0.1], 0.14, bone, [0.06, 0, 0]);
  b.ball(jaw, [0.8, 0.94, 0], [0.5, 0.08, 0.36], { color: 0xd84a5a, rough: 0.2, bump: 0 }, undefined, 14);
  // Хвост: мягкий, с акульим плавником
  const chain: number[] = [];
  let parent = trunk;
  for (let i = 0; i < 3; i++) chain.push((parent = b.bone(parent, -0.9 - i * 0.55, 1.15, 0)));
  b.tube(chain, [[-0.75, 1.18, 0], [-1.4, 1.15, 0], [-1.95, 1.2, 0], [-2.5, 1.5, 0]], [0.62, 0.42, 0.24, 0.06], skin, 14);
  b.spike(chain[2], [-2.0, 1.22, 0], [-2.85, 2.15, 0], 0.26, skin, [0.1, -0.05, 0]);
  b.spike(chain[2], [-2.0, 1.12, 0], [-2.55, 0.66, 0], 0.17, skin);
  b.ball(chain[0], [-1.15, 1.72, 0], [0.42, 0.34, 0.06], skin, undefined, 16);
  // Четыре плавника-лапы
  const legs: number[][] = [];
  for (const [x, w] of [[0.3, 1], [-0.75, 0.82]] as const)
    for (const s of sides) {
      const h = b.bone(trunk, x, 0.8, s * 0.55);
      const k = b.bone(h, x + 0.08, 0.5, s * (0.9 * w));
      b.tube([h, k], [[x, 0.85, s * 0.5], [x + 0.08, 0.5, s * 0.9 * w], [x + 0.1, 0.14, s * 0.98 * w]], [0.27 * w, 0.22 * w, 0.2 * w], skin, 11);
      b.ball(k, [x + 0.26, 0.09, s * 1.06 * w], [0.42 * w, 0.09, 0.32 * w], skin, (_x, _y, z) => 1 + abs(z) * 0.1, 16);
      for (let i = -1; i <= 1; i++) b.spike(k, [x + 0.5, 0.09, s * 1.06 * w + i * 0.15], [x + 0.78, 0.04, s * 1.08 * w + i * 0.22], 0.06, bone);
      legs.push([h, k]);
    }
  return {
    title: 'Дунклеостей', kind: 'large', rig: b.build(), size: 0.98, height: 2.3, slime: 0x4affe0, voice: 0.4, pace: 0.9,
    animate(p, a) {
      legs.forEach(([h, k], i) => {
        const ph = a.stride + (i === 0 || i === 3 ? 0 : PI);
        const up = max(0, cos(ph)) * a.walk;
        p.rz[h] = sin(ph) * 0.42 * a.walk + up * 0.12;
        p.rz[k] = -up * 0.5;
      });
      p.py[trunk] = abs(sin(a.stride)) * 0.07 * a.walk;
      p.rx[trunk] = sin(a.stride) * 0.06 * a.walk;
      p.ry[head] = sin(a.t * 0.9) * 0.18 * (1 - a.fear);
      p.rz[head] = a.near * 0.12 + a.panic * 0.25;
      // Челюсти лязгают
      const bite = max(0, sin(a.t * 4.5));
      p.rz[jaw] = -(0.12 + bite * 0.42 * a.near + a.fear * 0.3 + max(0, sin(a.t * 1.3)) * 0.08);
      chain.forEach((c, i) => (p.ry[c] = sin(a.stride - i * 0.7 + a.t * (1 + a.panic * 9)) * (0.13 + a.walk * 0.1)));
      blink(p, eyes, a);
    },
  };
}

/** Многоножка девонобиус: сегменты бегут волной, на каждом пара ног */
function centipede(): Species {
  const b = new RigBuilder();
  const plate = { color: hide(0xc8502a, 0x6a2010, { spots: 0xf08a3a, scale: 4, low: 0.5 }), rough: 0.25, bump: 0.4 };
  const dark = { color: 0xe8a03a, rough: 0.35, bump: 0.2 };
  const root = b.bone(-1, 0, 0, 0);
  const head = b.bone(root, 0.85, 0.42, 0);
  b.ball(head, [1.05, 0.44, 0], [0.34, 0.2, 0.34], plate, undefined, 18);
  const eyes = face(b, head, 1.1, 0.68, 0.2, 0.2, 0x2ad8ff, 0xa83c1c);
  const jaws = sides.map((s) => {
    const j = b.bone(head, 1.2, 0.36, s * 0.2);
    b.spike(j, [1.18, 0.36, s * 0.24], [1.62, 0.3, s * 0.04], 0.075, { color: 0x3a1408, rough: 0.2, bump: 0 }, [0.05, 0, s * 0.16]);
    return j;
  });
  const feelers = sides.map((s) => {
    const f = b.bone(head, 1.25, 0.56, s * 0.1);
    b.tube([f], [[1.25, 0.56, s * 0.1], [1.65, 0.86, s * 0.4], [2.1, 0.8, s * 0.72]], [0.035, 0.03, 0.014], dark, 6);
    return f;
  });
  const segs: number[] = [];
  const legs: number[] = [];
  let parent = root;
  for (let i = 0; i < 12; i++) {
    const x = 0.72 - i * 0.25;
    // Щитки чередуются: длинный, короткий
    const long = i % 2 ? 0.12 : 0.17;
    const w = 0.34 * (i > 9 ? 0.8 : 1);
    const g = b.bone(parent, x, 0.36, 0);
    b.ball(g, [x, 0.38, 0], [long, 0.15, w], plate, undefined, 12);
    segs.push(g);
    parent = g;
    for (const s of sides) {
      const l = b.bone(g, x, 0.34, s * 0.28);
      const back = i === 11 ? -0.55 : -0.04 - i * 0.012;
      b.tube([l], [[x, 0.34, s * 0.26], [x + 0.03, 0.44, s * 0.56], [x + back, i === 11 ? 0.12 : 0, s * 0.86]], [0.05, 0.042, 0.014], dark, 6, 3);
      legs.push(l);
    }
  }
  return {
    title: 'Девонобиус', kind: 'small', rig: b.build(), size: 1.08, height: 1.05, slime: 0xff8a3a, voice: 2.1, pace: 2.2,
    animate(p, a) {
      segs.forEach((g, i) => (p.ry[g] = sin(a.stride * 0.9 - i * 0.75 + a.t * a.panic * 8) * (0.07 + a.walk * 0.07 + a.panic * 0.05)));
      legs.forEach((l, i) => {
        const s = i % 2 ? 1 : -1;
        const ph = a.stride * 1.6 - (i >> 1) * 0.85 + (i % 2 ? PI : 0);
        p.ry[l] = s * sin(ph) * 0.5 * a.walk;
        p.rx[l] = -s * max(0, cos(ph)) * 0.35 * a.walk;
      });
      p.rz[head] = a.near * 0.3 + sin(a.t * 3) * 0.05;
      jaws.forEach((j, i) => (p.ry[j] = (i ? -1 : 1) * (0.1 + max(0, sin(a.t * 9)) * 0.35 * (0.3 + a.near))));
      feelers.forEach((f, i) => (p.rx[f] = sin(a.t * 6 + i * 2) * 0.3));
      blink(p, eyes, a);
    },
  };
}

/** Цефаласпис: головной щит подковой, глаза на макушке, челюстей ещё нет */
function cephalaspis(): Species {
  const b = new RigBuilder();
  const shield = { color: hide(0x4a7ab0, 0xa8c8e0, { spots: 0x2e5486, scale: 4, low: 0.6 }), rough: 0.35, bump: 0.8 };
  const skin = { color: hide(0x3a6a9a, 0xc0d8e8, { spots: 0x28507c, scale: 5, low: 0.6 }), rough: 0.35, bump: 0.7 };
  const root = b.bone(-1, 0, 0, 0);
  const head = b.bone(root, 0.1, 0.45, 0);
  b.ball(head, [0.4, 0.46, 0], [0.7, 0.32, 0.82], shield, (x, y) => (y < 0 ? 0.6 : 1) * (x < -0.2 ? 0.82 : 1), 28);
  // Рога щита загнуты назад
  for (const s of sides) b.spike(head, [0.25, 0.36, s * 0.66], [-0.75, 0.34, s * 0.98], 0.17, shield, [0, 0, s * 0.18]);
  b.spike(head, [0.0, 0.7, 0], [-0.55, 0.95, 0], 0.12, shield, [0, 0.06, 0]);
  const eyes = face(b, head, 0.42, 0.88, 0.19, 0.22, 0xffd23a, 0x3a689c);
  // Круглый рот снизу-спереди: присоска вместо челюстей
  b.add(new THREE.TorusGeometry(0.13, 0.05, 8, 20).rotateY(PI / 2 - 0.0).rotateZ(-0.5).translate(1.04, 0.36, 0), head, { color: 0xf0a0a0, rough: 0.25, bump: 0 });
  // Чувствительные поля по краям щита
  for (const s of sides) for (let i = 0; i < 4; i++) b.bead(head, [0.72 - i * 0.24, 0.62 - i * 0.01, s * (0.5 + i * 0.05)], 0.045, 0x8affff, 2.4);
  const chain: number[] = [];
  let parent = root;
  for (let i = 0; i < 3; i++) chain.push((parent = b.bone(parent, -0.2 - i * 0.42, 0.46, 0)));
  b.tube(chain, [[-0.1, 0.48, 0], [-0.62, 0.46, 0], [-1.05, 0.48, 0], [-1.55, 0.72, 0]], [0.36, 0.25, 0.15, 0.04], skin, 10);
  b.ball(chain[2], [-1.38, 0.5, 0], [0.34, 0.24, 0.04], skin, undefined, 14);
  b.ball(chain[1], [-0.75, 0.78, 0], [0.22, 0.2, 0.04], skin, undefined, 12);
  const fins = sides.map((s) => {
    const f = b.bone(root, 0.0, 0.34, s * 0.55);
    b.ball(f, [-0.05, 0.2, s * 0.8], [0.3, 0.06, 0.26], skin, undefined, 14);
    return f;
  });
  return {
    title: 'Цефаласпис', kind: 'small', rig: b.build(), size: 1.1, height: 1.25, slime: 0x6ac8ff, voice: 1.2, pace: 1.8,
    animate(p, a) {
      chain.forEach((c, i) => (p.ry[c] = sin(a.stride * 1.3 - i * 0.8 + a.t * (2 + a.panic * 12)) * (0.2 + a.walk * 0.14)));
      p.py[root] = abs(sin(a.stride)) * 0.1 * a.walk;
      p.ry[head] = -sin(a.stride * 1.3) * 0.12 * a.walk;
      fins.forEach((f, i) => {
        const s = i ? 1 : -1;
        p.ry[f] = s * sin(a.stride + i * PI) * 0.7 * a.walk;
        p.rx[f] = s * (0.2 + max(0, cos(a.stride + i * PI)) * 0.5 * a.walk);
      });
      blink(p, eyes, a);
    },
  };
}

/** Ботриолепис: рыба в костяной коробке, ходит на суставчатых плавниках-костылях */
function bothriolepis(): Species {
  const b = new RigBuilder();
  // Красная спина и серебряное брюхо: такие пигменты нашли у панцирной рыбы из Антарктиды
  const box = { color: hide(0xb83a2a, 0xc8d0d8, { spots: 0x7a1e18, scale: 5, low: 0.75 }), rough: 0.3, metal: 0.15, bump: 1 };
  const skin = { color: hide(0x9a3226, 0xc0c8d0, { low: 0.7 }), rough: 0.35, bump: 0.6 };
  const seam = { color: 0x3a100c, rough: 0.6, bump: 0 };
  const root = b.bone(-1, 0, 0, 0);
  const trunk = b.bone(root, 0, 0.62, 0);
  const squareness = (x: number, y: number, z: number) => 1 / Math.max(abs(x) ** 4 + abs(y) ** 4 + abs(z) ** 4, 0.2) ** 0.16;
  b.ball(trunk, [-0.1, 0.68, 0], [0.62, 0.4, 0.46], box, squareness, 28);
  const head = b.bone(trunk, 0.42, 0.7, 0);
  b.ball(head, [0.62, 0.66, 0], [0.38, 0.32, 0.42], box, squareness, 22);
  b.add(new THREE.TorusGeometry(0.42, 0.025, 6, 30).rotateY(PI / 2).scale(1, 0.9, 1.05).translate(0.38, 0.68, 0), trunk, seam);
  const eyes = face(b, head, 0.72, 1.02, 0.17, 0.19, 0x4aff8a, 0x9a3024);
  grin(b, head, 0.98, 0.52, 0.2, 0);
  const chain: number[] = [];
  let parent = trunk;
  for (let i = 0; i < 2; i++) chain.push((parent = b.bone(parent, -0.65 - i * 0.5, 0.66, 0)));
  b.tube(chain, [[-0.6, 0.66, 0], [-1.15, 0.64, 0], [-1.75, 0.92, 0]], [0.3, 0.18, 0.04], skin, 10);
  b.ball(chain[0], [-0.95, 0.95, 0], [0.24, 0.2, 0.04], skin, undefined, 12);
  b.ball(chain[1], [-1.5, 0.66, 0], [0.26, 0.26, 0.04], skin, undefined, 12);
  // Плавники-костыли: сустав у основания и ещё один за серединой
  const legs = sides.map((s) => {
    const h = b.bone(trunk, 0.3, 0.55, s * 0.45);
    const k = b.bone(h, 0.05, 0.42, s * 0.92);
    b.tube([h, k], [[0.3, 0.55, s * 0.42], [0.05, 0.42, s * 0.92], [-0.4, 0.02, s * 1.12]], [0.14, 0.11, 0.03], box, 8);
    for (let i = 0; i < 4; i++) b.spike(k, [0.0 - i * 0.1, 0.36 - i * 0.09, s * (0.97 + i * 0.04)], [-0.02 - i * 0.1, 0.4 - i * 0.09, s * (1.1 + i * 0.04)], 0.03, seam);
    return [h, k];
  });
  return {
    title: 'Ботриолепис', kind: 'small', rig: b.build(), size: 1.12, height: 1.4, slime: 0xff5a4a, voice: 1.3, pace: 1.5,
    animate(p, a) {
      // Шагает, как на костылях: опирается и подтягивает тело
      const ph = sin(a.stride);
      p.py[trunk] = abs(ph) * 0.13 * a.walk;
      p.rx[trunk] = ph * 0.12 * a.walk;
      p.rz[trunk] = 0.05 + cos(a.stride * 2) * 0.05 * a.walk;
      legs.forEach(([h, k], i) => {
        const s = i ? 1 : -1;
        const q = a.stride + i * PI;
        p.ry[h] = s * sin(q) * 0.6 * a.walk;
        p.rx[h] = -s * max(0, cos(q)) * 0.4 * a.walk;
        p.rx[k] = s * max(0, cos(q)) * 0.3 * a.walk;
      });
      chain.forEach((c, i) => (p.ry[c] = sin(a.t * (3 + a.panic * 14) - i) * (0.18 + a.panic * 0.2)));
      blink(p, eyes, a);
    },
  };
}

/** Ихтиостега: одно из первых четвероногих. На задних лапах семь пальцев, на хвосте ещё рыбий плавник */
function ichthyostega(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0x5a7a3a, 0xe0c878, { spots: 0x2e4a22, scale: 3, low: 0.9 }), rough: 0.35, bump: 0.7 };
  const fin = { color: hide(0x486430, 0x8a9a4a), rough: 0.4, bump: 0.5 };
  const root = b.bone(-1, 0, 0, 0);
  const trunk = b.bone(root, 0, 0.85, 0);
  // Бочонок из широких рёбер
  b.ball(trunk, [-0.05, 0.92, 0], [0.92, 0.56, 0.66], skin, (x) => 1 + sin(x * 16) * 0.018 - max(0, -x) * 0.12, 30);
  const head = b.bone(trunk, 0.7, 1.05, 0);
  b.ball(head, [1.12, 1.12, 0], [0.62, 0.32, 0.56], skin, (x) => 1 - max(0, x) * 0.06, 26);
  const jaw = b.bone(head, 0.75, 0.94, 0);
  b.ball(jaw, [1.12, 0.88, 0], [0.56, 0.16, 0.48], { ...skin, color: 0xe0c878 }, undefined, 20);
  const eyes = face(b, head, 0.98, 1.46, 0.27, 0.27, 0xff7a2a, 0x4a6830);
  for (let i = 0; i < 6; i++) for (const s of sides) b.spike(head, [1.5 - i * 0.12, 0.98, s * (0.24 + i * 0.05)], [1.52 - i * 0.12, 0.82, s * (0.25 + i * 0.05)], 0.04, { color: 0xfff6d8, rough: 0.2, bump: 0 });
  const chain: number[] = [];
  let parent = trunk;
  for (let i = 0; i < 3; i++) chain.push((parent = b.bone(parent, -0.8 - i * 0.48, 0.85, 0)));
  b.tube(chain, [[-0.75, 0.9, 0], [-1.28, 0.78, 0], [-1.75, 0.7, 0], [-2.3, 0.68, 0]], [0.42, 0.26, 0.15, 0.04], skin, 11);
  b.ball(chain[1], [-1.55, 0.98, 0], [0.5, 0.2, 0.04], fin, undefined, 14);
  b.ball(chain[2], [-2.05, 0.86, 0], [0.4, 0.26, 0.04], fin, undefined, 14);
  const legs: number[][] = [];
  for (const [x, w, toes] of [[0.5, 1.1, 5], [-0.62, 0.85, 7]] as const)
    for (const s of sides) {
      const h = b.bone(trunk, x, 0.78, s * 0.5);
      const k = b.bone(h, x - 0.05, 0.6, s * 0.95);
      b.tube([h, k], [[x, 0.8, s * 0.46], [x - 0.05, 0.6, s * 0.95], [x + 0.08, 0.1, s * 1.02]], [0.21 * w, 0.18 * w, 0.15 * w], skin, 10);
      b.ball(k, [x + 0.18, 0.08, s * 1.06], [0.24, 0.07, 0.24], skin, undefined, 12);
      for (let i = 0; i < toes; i++) {
        const a = (i / (toes - 1) - 0.5) * (toes > 5 ? 2.5 : 1.9) + s * 0.25;
        const [cx, cz] = [x + 0.22, s * 1.06];
        b.tube([k], [[cx + cos(a) * 0.16, 0.07, cz + sin(a) * 0.16], [cx + cos(a) * 0.42, 0.045, cz + sin(a) * 0.42]], [0.05, 0.035], fin, 6, 2);
      }
      legs.push([h, k]);
    }
  return {
    title: 'Ихтиостега', kind: 'medium', rig: b.build(), size: 1.0, height: 1.85, slime: 0xd8e04a, voice: 0.75, pace: 1.3,
    animate(p, a) {
      crawl(p, legs, a, 0.55, 0.4);
      p.py[trunk] = abs(sin(a.stride)) * 0.06 * a.walk;
      p.ry[trunk] = sin(a.stride) * 0.1 * a.walk;
      p.ry[head] = sin(a.t * 0.9) * 0.25 * (1 - a.fear) - sin(a.stride) * 0.1 * a.walk;
      p.rz[head] = 0.05 + a.panic * 0.25;
      p.rz[jaw] = -(0.06 + max(0, sin(a.t * 4.6)) * 0.32 * a.near + a.fear * 0.35);
      chain.forEach((c, i) => (p.ry[c] = sin(a.stride - i * 0.7 + a.t * a.panic * 8) * (0.14 + a.walk * 0.12)));
      blink(p, eyes, a);
    },
  };
}

/** Стетакант: акула с «наковальней» на спине, усаженной зубчиками */
function stethacanthus(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0x5a6a9a, 0xe8ecf4, { spots: 0x40507c, scale: 2.6, low: 1 }), rough: 0.28, bump: 0.3 };
  const rough = { color: 0x8a7a6a, rough: 0.7, bump: 0.8 };
  const tooth = { color: 0xfff8e8, rough: 0.2, bump: 0 };
  const root = b.bone(-1, 0, 0, 0);
  const trunk = b.bone(root, 0, 1, 0);
  b.ball(trunk, [0, 1.02, 0], [1.05, 0.48, 0.46], skin, (x) => 1 - max(0, -x) * 0.22, 30);
  const head = b.bone(trunk, 0.6, 1.05, 0);
  b.ball(head, [0.98, 1.06, 0], [0.52, 0.42, 0.44], skin, (x, y) => 1 + max(0, x) * max(0, y) * 0.1, 24);
  const jaw = b.bone(head, 0.75, 0.84, 0);
  b.ball(jaw, [1.05, 0.8, 0], [0.38, 0.13, 0.32], { ...skin, color: 0xe8ecf4 }, undefined, 18);
  const eyes = face(b, head, 1.12, 1.3, 0.27, 0.23, 0x2affc8, 0x4c5c8c);
  for (let i = 0; i < 5; i++) for (const s of sides) b.spike(head, [1.4 - i * 0.1, 0.9, s * (0.07 + i * 0.06)], [1.41 - i * 0.1, 0.76, s * (0.07 + i * 0.06)], 0.04, tooth);
  for (let i = 0; i < 4; i++) for (const s of sides) b.spike(trunk, [0.52 - i * 0.1, 1.2, s * 0.44], [0.46 - i * 0.1, 0.92, s * 0.47], 0.025, { color: 0x2a3454, rough: 0.6, bump: 0 });
  // Наковальня: узкая ножка и широкая плоская щётка сверху
  b.tube([trunk], [[-0.1, 1.4, 0], [-0.18, 1.95, 0]], [0.2, 0.26], skin, 10, 4);
  b.ball(trunk, [-0.2, 2.06, 0], [0.62, 0.12, 0.3], rough, undefined, 20);
  for (let i = 0; i < 9; i++) for (const z of [-0.15, 0, 0.15]) b.spike(trunk, [0.28 - i * 0.12, 2.12, z], [0.22 - i * 0.12, 2.27, z], 0.035, tooth);
  for (let i = 0; i < 4; i++) for (const s of sides) b.spike(head, [1.0 - i * 0.12, 1.42, s * 0.1], [0.94 - i * 0.12, 1.54, s * 0.1], 0.03, tooth);
  const chain: number[] = [];
  let parent = trunk;
  for (let i = 0; i < 2; i++) chain.push((parent = b.bone(parent, -0.85 - i * 0.55, 1, 0)));
  b.tube(chain, [[-0.8, 1, 0], [-1.35, 1, 0], [-1.85, 1.1, 0]], [0.36, 0.2, 0.09], skin, 11);
  b.spike(chain[1], [-1.75, 1.08, 0], [-2.35, 1.95, 0], 0.18, skin, [0.05, 0, 0]);
  b.spike(chain[1], [-1.75, 1.02, 0], [-2.2, 0.42, 0], 0.15, skin);
  // Ходит на грудных и брюшных плавниках, от грудных тянутся длинные «плети»
  const legs: number[][] = [];
  for (const [x, w] of [[0.42, 1], [-0.6, 0.7]] as const)
    for (const s of sides) {
      const h = b.bone(trunk, x, 0.75, s * 0.34);
      const k = b.bone(h, x - 0.02, 0.42, s * 0.66 * w);
      b.tube([h, k], [[x, 0.78, s * 0.32], [x - 0.02, 0.42, s * 0.68 * w], [x + 0.02, 0.08, s * 0.8 * w]], [0.17 * w, 0.13 * w, 0.1 * w], skin, 9);
      b.ball(k, [x + 0.08, 0.06, s * 0.9 * w], [0.34 * w, 0.05, 0.28 * w], skin, undefined, 14);
      if (w === 1) b.tube([k], [[x - 0.15, 0.1, s * 0.95], [x - 0.75, 0.16, s * 1.15], [x - 1.3, 0.1, s * 1.05]], [0.05, 0.035, 0.012], skin, 6);
      legs.push([h, k]);
    }
  return {
    title: 'Стетакант', kind: 'medium', rig: b.build(), size: 0.98, height: 2.35, slime: 0x7a9aff, voice: 0.95, pace: 1.4,
    animate(p, a) {
      crawl(p, legs, a, 0.5, 0.4);
      p.py[trunk] = abs(sin(a.stride)) * 0.07 * a.walk;
      p.ry[head] = sin(a.stride) * 0.14 * a.walk + sin(a.t * 1.3) * 0.12 * (1 - a.fear);
      p.rz[jaw] = -(0.08 + max(0, sin(a.t * 6)) * 0.42 * a.near + a.fear * 0.3);
      chain.forEach((c, i) => (p.ry[c] = sin(a.stride - 0.6 - i * 0.8 + a.t * (1 + a.panic * 10)) * (0.18 + a.walk * 0.16)));
      blink(p, eyes, a);
    },
  };
}

export const createDevon = () => ({
  small: [trilobite(), goniatite(), trigonotarbid(), centipede(), cephalaspis(), bothriolepis()],
  medium: [tiktaalik(), eurypterid(false), ichthyostega(), stethacanthus()],
  large: [dunkleosteus(), eurypterid(true), goniatite(true)],
});
