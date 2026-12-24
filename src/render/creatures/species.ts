import * as THREE from 'three';
import type { MonsterKind } from '../../config';
import { clamp, lerp } from '../../sim/math';
import { noise3 } from '../noise';
import { createDevon } from './devon';
import { createMore } from './species2';
import { hide, Pose, RigBuilder, type Rig, type V3 } from './rig';

/** Что существо сейчас делает: из этого складывается поза */
export interface Act {
  /** Время с личным сдвигом, чтобы одинаковые монстры двигались вразнобой */
  t: number;
  /** Фаза шага, растёт вместе с пройденным путём */
  stride: number;
  /** 0 - стоит, 1 - идёт в полную силу */
  walk: number;
  /** 0 - спокоен, 1 - ослеплён */
  fear: number;
  /** 0..1 - бежит в панике */
  panic: number;
  /** 0..1 - насколько близко к человеку: тянет лапы, раскрывает пасть */
  near: number;
  /** 1 - ещё лезет из кратера, 0 - вылез */
  climb: number;
  /** Высота над грунтом */
  air?: number;
  /** 1 - катится клубком */
  roll?: number;
  /** 0..1 - бомбуля вот-вот взорвётся */
  fuse?: number;
}

export interface Species {
  title: string;
  kind: MonsterKind;
  rig: Rig;
  /** Во сколько раз модель крупнее физического радиуса */
  size: number;
  height: number;
  /** Цвет слизи */
  slime: number;
  /** Высота голоса: 1 - обычная */
  voice: number;
  /** Сколько шагов на единицу пути */
  pace: number;
  animate(p: Pose, a: Act): void;
}

const { sin, cos, PI, max } = Math;
const TAU = PI * 2;
const sides = [-1, 1] as const;

/** Многоногая походка: ноги i и i+1 в противофазе */
export function crawl(p: Pose, legs: number[][], a: Act, reach: number, lift: number): void {
  legs.forEach(([hip, knee], i) => {
    const s = i % 2 ? 1 : -1;
    const ph = a.stride + ((i >> 1) % 2 ? 0 : PI) + (i % 2 ? PI : 0);
    const up = max(0, cos(ph));
    p.ry[hip] += s * sin(ph) * reach * a.walk;
    p.rx[hip] -= s * (up * lift * a.walk + a.fear * 0.18);
    p.rx[knee] += s * (up * lift * 0.8 * a.walk - a.fear * 0.25);
    // При испуге лапки дрожат
    p.ry[hip] += sin(a.t * 38 + i) * 0.06 * a.fear;
  });
}

/** Изгиб цепочки костей волной: щупальца, усы, хвосты */
export function wave(p: Pose, chain: number[], t: number, side: number, amp: number, lag = 0.8): void {
  chain.forEach((b, i) => {
    p.rx[b] += sin(t - i * lag) * amp * (0.6 + i * 0.35) * side;
    p.rz[b] += cos(t * 0.8 - i * lag) * amp * (0.5 + i * 0.3);
  });
}

// ───────────────────────────── МАЛЕНЬКИЕ ─────────────────────────────

/** Селенит: шестиногий муравей с жвалами и длинными усами */
function selenite(): Species {
  const b = new RigBuilder();
  const chitin = { color: hide(0x2fc4ae, 0x0e4a52, { spots: 0x125c66 }), rough: 0.25, bump: 0.5 };
  const dark = { color: 0x123c44, rough: 0.35, bump: 0.3 };
  const body = b.bone(-1, 0, 0, 0);
  const thorax = b.bone(body, 0, 0.62, 0);
  const tail = b.bone(thorax, -0.35, 0.66, 0);
  const head = b.bone(thorax, 0.42, 0.74, 0);
  b.ball(thorax, [0, 0.62, 0], [0.42, 0.32, 0.34], chitin);
  // Брюшко с кольцами
  b.ball(tail, [-0.92, 0.78, 0], [0.66, 0.5, 0.52], chitin, (x) => 1 + sin(x * 14) * 0.035 - max(0, -x - 0.6) * 0.3, 26);
  b.spike(tail, [-1.45, 0.78, 0], [-1.85, 1.0, 0], 0.1, dark, [0, -0.08, 0]);
  for (let i = 0; i < 4; i++) b.bead(tail, [-0.62 - i * 0.24, 1.27 - (i > 2 ? 0.14 : i * 0.02), 0], 0.075, 0x9dffdf, 2.2);
  b.ball(head, [0.72, 0.8, 0], [0.38, 0.32, 0.4], chitin, (x, y) => 1 + max(0, y) * 0.1 - max(0, x) * 0.08);
  const eyes: number[] = [];
  const jaws: number[] = [];
  const feelers: number[][] = [];
  for (const s of sides) {
    const e = b.bone(head, 0.86, 0.94, s * 0.27);
    b.ball(e, [0.86, 0.94, s * 0.27], [0.18, 0.2, 0.16], { color: 0xffc23d, glow: 1.5, rough: 0.1, bump: 0 }, undefined, 14);
    eyes.push(e);
    const j = b.bone(head, 1.0, 0.64, s * 0.16);
    b.spike(j, [0.98, 0.64, s * 0.2], [1.42, 0.56, s * 0.03], 0.09, dark, [0.02, 0, s * 0.2]);
    jaws.push(j);
    const f0 = b.bone(head, 0.86, 1.08, s * 0.12);
    const f1 = b.bone(f0, 1.1, 1.5, s * 0.36);
    b.tube([f0, f1], [[0.86, 1.06, s * 0.12], [1.05, 1.5, s * 0.36], [1.62, 1.62, s * 0.62]], [0.045, 0.035, 0.02], dark, 6);
    b.bead(f1, [1.64, 1.62, s * 0.63], 0.07, 0x9dffdf, 2.5);
    feelers.push([f0, f1]);
  }
  const legs: number[][] = [];
  for (let i = 0; i < 3; i++)
    for (const s of sides) {
      const x = 0.28 - i * 0.3;
      const spread = (1 - i) * 0.55;
      const hip = b.bone(thorax, x, 0.55, s * 0.28);
      const knee = b.bone(hip, x + spread * 0.6, 1.0, s * 0.85);
      b.tube([hip, knee], [[x, 0.55, s * 0.26], [x + spread * 0.6, 1.0, s * 0.85], [x + spread * 1.25, 0, s * 1.25]], [0.085, 0.08, 0.025], dark, 7);
      legs.push([hip, knee]);
    }
  return {
    title: 'Селенит', kind: 'small', rig: b.build(), size: 1.16, height: 1.6, slime: 0x3dffd0, voice: 1.5, pace: 2.6,
    animate(p, a) {
      crawl(p, legs, a, 0.42, 0.42);
      p.py[thorax] = sin(a.stride * 2) * 0.03 * a.walk - a.fear * 0.16 + a.panic * 0.1;
      p.rz[tail] = 0.12 + sin(a.t * 2.4) * 0.07 - a.fear * 0.45;
      p.rz[head] = sin(a.t * 1.7) * 0.08 - a.fear * 0.5 + a.panic * 0.7;
      p.ry[head] = sin(a.t * 1.1) * 0.2 * (1 - a.fear);
      const bite = 0.18 + sin(a.t * (4 + a.near * 14)) * (0.15 + a.near * 0.25);
      jaws.forEach((j, i) => (p.ry[j] = (i ? 1 : -1) * -bite));
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.75));
      feelers.forEach(([f0, f1], i) => {
        p.rz[f0] = sin(a.t * 3 + i * 2) * 0.18 + a.fear * 0.9;
        p.rz[f1] = sin(a.t * 5 + i * 2) * 0.3 + a.fear * 0.5;
      });
    },
  };
}

/** Глазун: огромный глаз на шести щупальцах */
function eyeling(): Species {
  const b = new RigBuilder();
  const flesh = { color: hide(0xd8509a, 0x6a1c5e, { spots: 0xff8fbf, scale: 4 }), rough: 0.32, bump: 0.6 };
  const body = b.bone(-1, 0, 0, 0);
  const ball = b.bone(body, 0, 1.12, 0);
  const lidTop = b.bone(ball, 0, 1.12, 0);
  const lidLow = b.bone(ball, 0, 1.12, 0);
  b.eye(ball, [0, 1.12, 0], 0.74, [1, 0.12, 0], 0xf3e6df, 0x59e0ff, 0.9, 0.27);
  // Веки: два полушария, которые смыкаются спереди
  const lid = (bone: number, up: number) => {
    const g = new THREE.SphereGeometry(0.8, 26, 12, 0, TAU, 0, PI * 0.5);
    g.rotateZ(up > 0 ? 0.75 : PI - 0.62);
    g.translate(0, 1.12, 0);
    b.add(g, bone, flesh);
  };
  lid(lidTop, 1);
  lid(lidLow, -1);
  b.ball(ball, [-0.2, 1.1, 0], [0.7, 0.8, 0.78], flesh, (x) => 1 + max(0, -x) * 0.12);
  const tent: number[][] = [];
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU;
    const c = cos(a);
    const s = sin(a);
    const pt = (r: number, y: number): V3 => [c * r, y, s * r];
    const t0 = b.bone(body, ...pt(0.32, 0.62));
    const t1 = b.bone(t0, ...pt(0.78, 0.42));
    const t2 = b.bone(t1, ...pt(1.1, 0.08));
    b.tube([t0, t1, t2], [pt(0.3, 0.68), pt(0.78, 0.44), pt(1.08, 0.09), pt(1.42, 0.2)], [0.2, 0.15, 0.1, 0.03], flesh, 8);
    tent.push([t0, t1, t2]);
  }
  const lashes: number[][] = [];
  for (let i = -1; i <= 1; i++) {
    const l0 = b.bone(ball, -0.15, 1.82, i * 0.3);
    const l1 = b.bone(l0, -0.35, 2.15, i * 0.48);
    b.tube([l0, l1], [[-0.12, 1.78, i * 0.28], [-0.35, 2.15, i * 0.48], [-0.2, 2.5, i * 0.66]], [0.08, 0.06, 0.03], flesh, 7);
    b.bead(l1, [-0.2, 2.52, i * 0.66], 0.1, 0xffd0f0, 2);
    lashes.push([l0, l1]);
  }
  return {
    title: 'Глазун', kind: 'small', rig: b.build(), size: 1.12, height: 2.4, slime: 0xff4fc3, voice: 1.9, pace: 2,
    animate(p, a) {
      const hop = Math.abs(sin(a.stride));
      p.py[ball] = hop * 0.22 * a.walk - a.fear * 0.2 * (1 - a.panic);
      p.rz[ball] = -0.1 * a.walk + a.fear * 0.35 * (1 - a.panic) + sin(a.t * 40) * 0.03 * a.fear;
      p.ry[ball] = sin(a.t * 0.9) * 0.22 * (1 - a.fear) + sin(a.t * 9) * 0.3 * a.panic;
      const blink = max(0, sin(a.t * 0.9 + 1) - 0.97) * 33;
      const shut = clamp(max(a.fear * (1 - a.panic * 0.45), blink), 0, 1);
      p.rz[lidTop] = -shut * 0.72 - 0.05;
      p.rz[lidLow] = shut * 0.6;
      tent.forEach((c, i) => {
        const ang = ((i + 0.5) / 6) * TAU;
        const ph = a.stride + i * 2.1;
        // Щупальца подгребают под себя вдоль хода
        p.ry[c[0]] = sin(ph) * 0.35 * a.walk * Math.sign(sin(ang) || 1);
        const lift = max(0, cos(ph)) * 0.5 * a.walk + a.fear * 0.25;
        p.rx[c[0]] = -sin(ang) * lift;
        p.rz[c[0]] = cos(ang) * lift;
        wave(p, c.slice(1), a.t * 3 + i, 1, 0.12 + a.panic * 0.2);
      });
      lashes.forEach((c, i) => wave(p, c, a.t * 2.5 + i, 1, 0.14 + a.fear * 0.2));
    },
  };
}

/** Споровик: гриб на коротких ножках с цепкими ручками и светящейся шляпкой */
function sporeling(): Species {
  const b = new RigBuilder();
  const stem = { color: hide(0xe8dcb8, 0x9a8a63, { spots: 0xcbb98a, scale: 5 }), rough: 0.7, bump: 0.8 };
  const cap = {
    color: (x: number, y: number, z: number) =>
      new THREE.Color(0xe0522a).lerp(new THREE.Color(0x6e1a16), clamp(1.75 - y + noise3(x * 4, y * 4, z * 4) * 0.4, 0, 1)),
    rough: 0.3, bump: 0.5,
  };
  const body = b.bone(-1, 0, 0, 0);
  const trunk = b.bone(body, 0, 0.35, 0);
  const hat = b.bone(trunk, 0, 1.25, 0);
  b.ball(trunk, [0, 0.78, 0], [0.52, 0.62, 0.52], stem, (_, y) => 1 + max(0, -y) * 0.22);
  const prof = [[0.02, 1.98], [0.42, 1.9], [0.8, 1.66], [1.08, 1.34], [1.12, 1.18], [0.98, 1.12], [0.5, 1.26], [0.02, 1.3]];
  const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 30);
  b.add(g, hat, cap);
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4;
    const k = Math.sqrt((i + 0.6) / 17);
    const r = k * 0.98;
    const y = 1.96 - k * k * 0.62;
    const q = 0.06 + ((i * 0.37) % 1) * 0.1;
    b.ball(hat, [cos(a) * r, y, sin(a) * r], [q, q * 0.6, q], { color: 0xffe27a, glow: 1.6, rough: 0.3, bump: 0 }, undefined, 10);
  }
  const eyes: number[] = [];
  const arms: number[][] = [];
  const legs: number[][] = [];
  for (const s of sides) {
    const e = b.bone(trunk, 0.44, 0.98, s * 0.2);
    b.eye(e, [0.42, 0.98, s * 0.2], 0.15, [1, 0.1, s * 0.2], 0xfff6dc, 0xff7a1f, 1.3, 0.3);
    eyes.push(e);
    const a0 = b.bone(trunk, 0.1, 0.85, s * 0.48);
    const a1 = b.bone(a0, 0.4, 0.62, s * 0.86);
    b.tube([a0, a1], [[0.05, 0.86, s * 0.42], [0.4, 0.62, s * 0.86], [0.92, 0.72, s * 0.8]], [0.13, 0.1, 0.09], stem, 8);
    for (let k = -1; k <= 1; k++) b.spike(a1, [0.92, 0.72, s * 0.8], [1.25, 0.72 + k * 0.17, s * (0.78 - Math.abs(k) * 0.05)], 0.06, stem);
    arms.push([a0, a1]);
    const l0 = b.bone(body, 0, 0.42, s * 0.28);
    b.tube([l0], [[0, 0.45, s * 0.26], [0.06, 0.08, s * 0.34]], [0.19, 0.17], stem, 9);
    b.ball(l0, [0.14, 0.08, s * 0.35], [0.28, 0.12, 0.19], stem);
    legs.push([l0]);
  }
  // Рот
  b.ball(trunk, [0.5, 0.68, 0], [0.09, 0.07, 0.2], { color: 0x2a0a08, rough: 0.4 }, undefined, 12);
  return {
    title: 'Споровик', kind: 'small', rig: b.build(), size: 1.16, height: 2, slime: 0xffb52e, voice: 1.3, pace: 2.2,
    animate(p, a) {
      legs.forEach(([l], i) => {
        const ph = a.stride + i * PI;
        p.rz[l] = sin(ph) * 0.75 * a.walk;
        p.py[l] = max(0, cos(ph)) * 0.16 * a.walk;
      });
      p.rx[trunk] = sin(a.stride) * 0.16 * a.walk;
      p.py[trunk] = Math.abs(sin(a.stride)) * 0.08 * a.walk - a.fear * 0.1;
      p.rz[trunk] = -0.12 * a.walk + a.fear * 0.2 * (1 - a.panic);
      // Под лучом натягивает шляпку на глаза
      p.rz[hat] = -a.fear * 0.42 * (1 - a.panic) + sin(a.t * 2) * 0.05;
      p.py[hat] = -a.fear * 0.26 * (1 - a.panic * 0.7) + Math.abs(sin(a.stride)) * 0.12 * a.panic;
      p.px[hat] = a.fear * 0.12 * (1 - a.panic);
      arms.forEach(([u, f], i) => {
        const s = i ? 1 : -1;
        const sway = sin(a.stride + i * PI) * 0.4 * a.walk;
        p.rz[u] = lerp(sway + 0.35 * a.near, 0.95, a.fear * (1 - a.panic)) + a.panic * (1.6 + sin(a.t * 22 + i) * 0.5);
        p.ry[u] = -s * (0.25 * a.near + a.fear * 0.55 * (1 - a.panic));
        p.rz[f] = a.fear * 0.7 + sin(a.t * 6 + i) * 0.12;
      });
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.8 * (1 - a.panic * 0.6)));
    },
  };
}

// ───────────────────────────── СРЕДНИЕ ─────────────────────────────

/** Мозговик: раздутая голова с тремя глазами на тонких ногах, руки до земли */
function brainer(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0xa9b4ff, 0x4d4c9c, { spots: 0x7f86e0, low: 1.6 }), rough: 0.38, bump: 0.45 };
  const body = b.bone(-1, 0, 0, 0);
  const hips = b.bone(body, 0, 1.15, 0);
  const chest = b.bone(hips, 0, 1.3, 0);
  const head = b.bone(chest, 0.05, 1.95, 0);
  b.ball(hips, [0, 1.18, 0], [0.22, 0.2, 0.28], skin);
  b.ball(chest, [0.02, 1.58, 0], [0.26, 0.42, 0.34], skin);
  b.tube([chest], [[0.02, 1.85, 0], [0.1, 2.15, 0]], [0.12, 0.13], skin);
  // Череп: сверху видны складки мозга, они слабо светятся
  b.ball(head, [0.02, 2.62, 0], [0.78, 0.66, 0.74], {
    color: (x, y, z) => {
      const fold = Math.abs(noise3(x * 5, y * 5, z * 5) - 0.5) * 2;
      return new THREE.Color(0xff9fd0).multiplyScalar(0.25 + fold * 0.9).lerp(new THREE.Color(0xa9b4ff), 1 - THREE.MathUtils.smoothstep(y, 2.6, 2.85));
    },
    rough: 0.22, glow: 0.22, bump: 0.3,
  }, (x, y, z) => 1 + max(0, y) * 0.16 + (y > 0.15 ? (Math.abs(noise3(x * 4, y * 4, z * 4) - 0.5) - 0.2) * 0.22 : 0), 40);
  b.ball(head, [0.42, 2.26, 0], [0.4, 0.34, 0.36], skin, (x) => 1 - max(0, x) * 0.12);
  const eyes: number[] = [];
  for (const [y, z, r] of [[2.4, -0.27, 0.17], [2.4, 0.27, 0.17], [2.68, 0, 0.2]]) {
    const x = z === 0 ? 0.76 : 0.66;
    const e = b.bone(head, x, y, z);
    b.eye(e, [x, y, z], r, [1, 0.05, z * 0.8], 0x1a1c40, 0xb4ff5a, 1.8, 0.2);
    eyes.push(e);
  }
  b.ball(head, [0.76, 2.1, 0], [0.07, 0.05, 0.15], { color: 0x150a22 }, undefined, 10);
  const legs: number[][] = [];
  const arms: number[][] = [];
  for (const s of sides) {
    const l0 = b.bone(hips, 0, 1.12, s * 0.2);
    const l1 = b.bone(l0, 0.12, 0.6, s * 0.32);
    b.tube([l0, l1], [[0, 1.14, s * 0.2], [0.14, 0.6, s * 0.33], [-0.02, 0.08, s * 0.34]], [0.13, 0.09, 0.07], skin, 8);
    b.ball(l1, [0.12, 0.06, s * 0.35], [0.28, 0.08, 0.14], skin);
    legs.push([l0, l1]);
    const a0 = b.bone(chest, 0.02, 1.82, s * 0.32);
    const a1 = b.bone(a0, 0.1, 1.28, s * 0.68);
    const a2 = b.bone(a1, 0.5, 0.72, s * 0.7);
    b.tube([a0, a1], [[0.02, 1.82, s * 0.28], [0.1, 1.28, s * 0.68], [0.5, 0.74, s * 0.7]], [0.1, 0.08, 0.07], skin, 8);
    b.ball(a2, [0.54, 0.68, s * 0.7], [0.12, 0.12, 0.13], skin, undefined, 12);
    for (let k = -1; k <= 1; k++)
      b.tube([a2], [[0.56, 0.66, s * (0.7 + k * 0.07)], [0.76, 0.52, s * (0.7 + k * 0.16)], [0.86, 0.32, s * (0.7 + k * 0.18)]], [0.05, 0.04, 0.03], skin, 6, 3);
    arms.push([a0, a1, a2]);
  }
  return {
    title: 'Мозговик', kind: 'medium', rig: b.build(), size: 1.06, height: 3.2, slime: 0xb48cff, voice: 1.05, pace: 1.5,
    animate(p, a) {
      legs.forEach(([l0, l1], i) => {
        const ph = a.stride + i * PI;
        p.rz[l0] = sin(ph) * 0.75 * a.walk + a.fear * 0.35 * (1 - a.panic);
        p.rz[l1] = -max(0, cos(ph)) * 1.0 * a.walk - a.fear * 0.7 * (1 - a.panic);
      });
      p.py[hips] = Math.abs(cos(a.stride)) * 0.09 * a.walk - a.fear * 0.16 * (1 - a.panic);
      p.rz[chest] = -0.18 * a.walk + a.fear * 0.35 * (1 - a.panic) - a.panic * 0.2;
      p.rx[chest] = sin(a.stride) * 0.08 * a.walk;
      // Тяжёлая голова отстаёт и качается
      p.rx[head] = sin(a.stride - 0.6) * 0.14 * (0.3 + a.walk) + sin(a.t * 24) * 0.05 * a.fear;
      p.rz[head] = sin(a.t * 1.3) * 0.05 + a.fear * 0.25 * (1 - a.panic);
      p.ry[head] = sin(a.t * 0.8) * 0.18 * (1 - a.fear) + sin(a.t * 7) * 0.4 * a.panic;
      arms.forEach(([u, f, h], i) => {
        const s = i ? 1 : -1;
        const cover = a.fear * (1 - a.panic);
        p.rz[u] = sin(a.stride + i * PI + PI) * 0.45 * a.walk + a.near * 0.9 + cover * 1.5 + a.panic * (2.3 + sin(a.t * 17 + i * 2) * 0.45);
        p.ry[u] = -s * cover * 0.55;
        p.rz[f] = 0.25 + a.near * 0.5 + cover * 1.35 + a.panic * 0.5;
        p.ry[f] = -s * cover * 0.7;
        p.rz[h] = sin(a.t * 5 + i) * 0.25 + a.near * 0.5;
      });
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.8 * (1 - a.panic * 0.5)));
    },
  };
}

/** Кальмарник: острая мантия на восьми щупальцах, два длинных тянутся к человеку */
function squidder(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0xff7a4a, 0xa02c3c, { spots: 0xffc070, scale: 3.6, low: 1.6 }), rough: 0.25, bump: 0.55 };
  const under = { color: 0xffc9a8, rough: 0.35, bump: 0.4 };
  const body = b.bone(-1, 0, 0, 0);
  const core = b.bone(body, 0, 0.95, 0);
  const mantle = b.bone(core, -0.1, 1.45, 0);
  const tip = b.bone(mantle, -0.35, 2.3, 0);
  b.ball(core, [0, 1.12, 0], [0.62, 0.5, 0.6], skin);
  b.tube([core, mantle, tip], [[0, 1.2, 0], [-0.12, 1.7, 0], [-0.4, 2.35, 0], [-0.72, 2.95, 0]], [0.6, 0.62, 0.36, 0.05], skin, 18, 7);
  for (const s of sides) {
    // Плавники
    const fin = new THREE.SphereGeometry(1, 16, 10);
    fin.scale(0.4, 0.34, 0.07).rotateX(s * 1.1).translate(-0.5, 2.35, s * 0.42);
    b.add(fin, tip, skin);
  }
  const eyes: number[] = [];
  for (const s of sides) {
    const e = b.bone(core, 0.42, 1.28, s * 0.42);
    b.eye(e, [0.4, 1.28, s * 0.4], 0.27, [0.85, 0.12, s * 0.55], 0xfff0c8, 0xffd83a, 1.4, 0.3);
    eyes.push(e);
  }
  const walkers: number[][] = [];
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    const c = cos(a);
    const s = sin(a);
    const pt = (r: number, y: number): V3 => [c * r, y, s * r];
    const t0 = b.bone(core, ...pt(0.4, 0.8));
    const t1 = b.bone(t0, ...pt(0.86, 0.55));
    const t2 = b.bone(t1, ...pt(1.22, 0.1));
    b.tube([t0, t1, t2], [pt(0.36, 0.86), pt(0.86, 0.6), pt(1.2, 0.1), pt(1.72, 0.22)], [0.24, 0.18, 0.12, 0.03], skin, 9);
    for (let k = 0; k < 3; k++) b.ball(k ? t2 : t1, pt(0.98 + k * 0.2, 0.3 - k * 0.14 - 0.02), [0.07, 0.05, 0.07], under, undefined, 8);
    walkers.push([t0, t1, t2]);
  }
  const grabs: number[][] = [];
  for (const s of sides) {
    const pts: V3[] = [[0.42, 0.95, s * 0.2], [0.95, 1.1, s * 0.42], [1.4, 1.35, s * 0.5], [1.85, 1.3, s * 0.42], [2.2, 1.0, s * 0.3]];
    const chain: number[] = [];
    for (let k = 0; k < 4; k++) chain.push(b.bone(k ? chain[k - 1] : core, ...pts[k]));
    b.tube(chain, pts, [0.13, 0.1, 0.08, 0.07, 0.06], skin, 8, 4);
    b.ball(chain[3], [2.26, 0.96, s * 0.28], [0.24, 0.1, 0.15], skin, undefined, 14);
    for (let k = 0; k < 4; k++) b.bead(chain[3], [2.12 + k * 0.09, 0.9, s * (0.22 + (k % 2) * 0.1)], 0.04, 0xffe0a0, 1.6);
    grabs.push(chain);
  }
  return {
    title: 'Кальмарник', kind: 'medium', rig: b.build(), size: 1.0, height: 2.9, slime: 0xff6a3a, voice: 0.95, pace: 1.4,
    animate(p, a) {
      p.py[core] = sin(a.stride * 2) * 0.05 * a.walk - a.fear * 0.18 * (1 - a.panic);
      p.rz[core] = -0.1 * a.walk + a.fear * 0.18 * (1 - a.panic);
      const breathe = 1 + sin(a.t * 2.2) * 0.04 + a.panic * sin(a.t * 14) * 0.09;
      p.sx[mantle] = p.sz[mantle] = breathe;
      p.rz[mantle] = sin(a.t * 1.6) * 0.07 + a.fear * 0.35;
      p.rz[tip] = sin(a.t * 1.6 - 0.8) * 0.16 + a.panic * 0.4;
      p.rx[tip] = sin(a.stride) * 0.18 * a.walk;
      walkers.forEach((c, i) => {
        const ang = ((i + 0.5) / 8) * TAU;
        const ph = a.stride + (i % 2) * PI + i * 0.35;
        const lift = max(0, cos(ph)) * 0.42 * a.walk;
        p.ry[c[0]] = sin(ph) * 0.38 * a.walk * Math.sign(sin(ang) || 1);
        p.rx[c[0]] = -sin(ang) * lift;
        p.rz[c[0]] = cos(ang) * lift;
        p.rx[c[2]] = -sin(ang) * (sin(a.t * 3 + i) * 0.2 + a.fear * 0.4);
        p.rz[c[2]] = cos(ang) * (sin(a.t * 3 + i) * 0.2 + a.fear * 0.4);
      });
      grabs.forEach((c, i) => {
        const s = i ? 1 : -1;
        const cover = a.fear * (1 - a.panic);
        c.forEach((bone, k) => {
          p.rz[bone] = sin(a.t * 2.6 - k * 0.9 + i * 1.7) * (0.16 + a.near * 0.12) + cover * 0.62 - a.near * (k > 1 ? 0.15 : -0.12) + a.panic * (0.5 + sin(a.t * 15 - k) * 0.35);
          p.ry[bone] = -s * (sin(a.t * 1.9 - k + i) * 0.12 + cover * (k ? 0.12 : 0.35)) + s * a.panic * 0.3;
        });
      });
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.82 * (1 - a.panic * 0.5)));
    },
  };
}

/** Серпорук: богомол с лапами-косами и жужжащими крыльями */
function mantis(): Species {
  const b = new RigBuilder();
  const shell = { color: hide(0xa6d83a, 0x3c5a18, { spots: 0x6f9c24, low: 1.4 }), rough: 0.28, bump: 0.4 };
  const dark = { color: 0x2d3f14, rough: 0.35, bump: 0.3 };
  const bone_ = { color: 0xf3e9c4, rough: 0.3, bump: 0.2 };
  const body = b.bone(-1, 0, 0, 0);
  const mid = b.bone(body, -0.1, 1.0, 0);
  const tail = b.bone(mid, -0.35, 1.0, 0);
  const neck = b.bone(mid, 0.1, 1.08, 0);
  const head = b.bone(neck, 0.52, 2.1, 0);
  b.ball(tail, [-1.0, 1.05, 0], [0.82, 0.32, 0.36], shell, (x) => 1 + sin(x * 16) * 0.04, 26);
  b.tube([mid, neck], [[-0.35, 1.0, 0], [0.12, 1.12, 0], [0.5, 2.05, 0]], [0.3, 0.26, 0.15], shell, 12, 6);
  // Треугольная голова
  b.ball(head, [0.62, 2.2, 0], [0.26, 0.22, 0.42], shell, (_, y, z) => 1 - max(0, -y) * 0.35 * (1 - Math.abs(z)));
  b.spike(head, [0.78, 2.08, 0], [0.98, 1.84, 0], 0.09, dark);
  const eyes: number[] = [];
  const scythes: number[][] = [];
  const wings: number[] = [];
  const feelers: number[][] = [];
  for (const s of sides) {
    const e = b.bone(head, 0.68, 2.3, s * 0.36);
    b.ball(e, [0.68, 2.3, s * 0.36], [0.17, 0.21, 0.15], { color: 0xff5a2a, glow: 1.6, rough: 0.1, bump: 0 }, undefined, 14);
    eyes.push(e);
    const f = b.bone(head, 0.7, 2.4, s * 0.12);
    b.tube([f], [[0.7, 2.38, s * 0.12], [0.95, 2.8, s * 0.3], [1.4, 2.95, s * 0.5]], [0.03, 0.025, 0.012], dark, 5);
    feelers.push([f]);
    const a0 = b.bone(neck, 0.42, 1.72, s * 0.18);
    const a1 = b.bone(a0, 0.95, 1.18, s * 0.42);
    const a2 = b.bone(a1, 1.35, 1.85, s * 0.42);
    b.tube([a0, a1], [[0.4, 1.74, s * 0.15], [0.95, 1.18, s * 0.42], [1.35, 1.86, s * 0.42]], [0.12, 0.13, 0.1], shell, 9);
    b.spike(a2, [1.33, 1.88, s * 0.42], [2.2, 1.0, s * 0.34], 0.13, bone_, [0.35, 0.3, 0]);
    for (let k = 0; k < 4; k++) b.spike(a1, [1.0 + k * 0.09, 1.28 + k * 0.15, s * 0.42], [1.2 + k * 0.09, 1.2 + k * 0.15, s * 0.42], 0.035, bone_);
    scythes.push([a0, a1, a2]);
    const w = b.bone(mid, -0.3, 1.25, s * 0.12);
    const wing = new THREE.SphereGeometry(1, 20, 8);
    wing.scale(0.95, 0.03, 0.3).rotateY(s * 0.12).translate(-1.2, 1.42, s * 0.24);
    b.add(wing, w, { color: 0xd8f59a, rough: 0.12, glow: 0.12, bump: 0.6 });
    wings.push(w);
  }
  const legs: number[][] = [];
  for (let i = 0; i < 2; i++)
    for (const s of sides) {
      const x = 0.02 - i * 0.45;
      const f = i ? -0.55 : 0.45;
      const hip = b.bone(mid, x, 0.95, s * 0.2);
      const knee = b.bone(hip, x + f * 0.7, 1.45, s * 0.85);
      b.tube([hip, knee], [[x, 0.95, s * 0.16], [x + f * 0.7, 1.45, s * 0.85], [x + f * 1.6, 0, s * 1.3]], [0.1, 0.075, 0.025], dark, 7);
      legs.push([hip, knee]);
    }
  return {
    title: 'Серпорук', kind: 'medium', rig: b.build(), size: 1.02, height: 2.9, slime: 0xb6ff3a, voice: 1.2, pace: 1.6,
    animate(p, a) {
      crawl(p, legs, a, 0.4, 0.32);
      const cover = a.fear * (1 - a.panic);
      p.py[mid] = sin(a.stride * 2) * 0.04 * a.walk - cover * 0.2;
      p.rz[neck] = sin(a.t * 1.5) * 0.05 + cover * 0.32 - a.panic * 0.45 - a.near * 0.12;
      p.rz[tail] = -0.1 + sin(a.t * 1.8) * 0.05 + a.fear * 0.25;
      p.ry[head] = sin(a.t * 1.2) * 0.5 * (1 - a.fear) + sin(a.t * 8) * 0.5 * a.panic;
      p.rx[head] = sin(a.t * 0.9) * 0.25 * (1 - a.fear);
      scythes.forEach(([u, f, h], i) => {
        const s = i ? 1 : -1;
        const chop = max(0, sin(a.t * 6 + i * PI)) * a.near;
        p.rz[u] = sin(a.t * 1.7 + i) * 0.08 + cover * 0.7 - chop * 0.4 + a.panic * 0.8;
        p.ry[u] = -s * cover * 0.35;
        p.rz[f] = cover * 0.35 - chop * 0.5 + a.panic * sin(a.t * 16 + i) * 0.4;
        p.ry[f] = -s * cover * 0.5;
        p.rz[h] = -0.12 + chop * 0.9 + cover * 0.3;
      });
      // При бегстве раскрывает крылья и пытается взлететь
      wings.forEach((w, i) => {
        const s = i ? 1 : -1;
        p.ry[w] = -s * (a.panic * 0.95 + a.near * 0.25);
        p.rx[w] = -s * (a.panic * (0.55 + sin(a.t * 55) * 0.5) + a.near * 0.2);
      });
      feelers.forEach(([f], i) => (p.rz[f] = sin(a.t * 4 + i) * 0.2 + a.fear * 0.8));
      eyes.forEach((e) => (p.sy[e] = 1 - cover * 0.7));
    },
  };
}

// ───────────────────────────── БОЛЬШИЕ ─────────────────────────────

/** Панцирник: ходячая крепость с шипами, клешнями и раскалёнными трещинами */
function shellback(): Species {
  const b = new RigBuilder();
  const hideSkin = { color: hide(0x8a5a34, 0x3a2418, { spots: 0x5e3a22, low: 0.9 }), rough: 0.6, bump: 1 };
  const horn = { color: 0xe6d2a4, rough: 0.4, bump: 0.5 };
  const body = b.bone(-1, 0, 0, 0);
  const trunk = b.bone(body, 0, 0.7, 0);
  const head = b.bone(trunk, 0.85, 0.72, 0);
  const jaw = b.bone(head, 1.05, 0.6, 0);
  b.ball(trunk, [0, 0.66, 0], [1.0, 0.36, 0.86], hideSkin);
  // Панцирь из шестиугольных щитков: стыки светятся, как остывающая лава
  const plate = (x: number, y: number, z: number) => {
    let d1 = 9;
    let d2 = 9;
    for (let i = 0; i < 26; i++) {
      const py = 1 - (i + 0.3) / 18;
      const pr = Math.sqrt(max(0, 1 - py * py));
      const pa = i * 2.39996;
      const d = Math.hypot(x - cos(pa) * pr, y - py, z - sin(pa) * pr);
      if (d < d1) [d1, d2] = [d, d1];
      else if (d < d2) d2 = d;
    }
    return d2 - d1;
  };
  const unit = (x: number, y: number, z: number) => {
    const v = new THREE.Vector3(x / 1.22, (y - 0.72) / 1.0, z / 1.05);
    return v.normalize();
  };
  const dome = new THREE.SphereGeometry(1, 72, 40, 0, TAU, 0, PI * 0.56);
  const dp = dome.getAttribute('position');
  for (let i = 0; i < dp.count; i++) {
    const x = dp.getX(i), y = dp.getY(i), z = dp.getZ(i);
    const e = plate(x, y, z);
    const k = 1 + THREE.MathUtils.smoothstep(e, 0.02, 0.12) * 0.085 + noise3(x * 5, y * 5, z * 5) * 0.03;
    dp.setXYZ(i, x * 1.22 * k, 0.72 + y * k, z * 1.05 * k);
  }
  dome.computeVertexNormals();
  const seam = new THREE.Color(0xff8a1e).multiplyScalar(1.6);
  const plateCol = new THREE.Color(0xa86a34);
  b.add(dome, trunk, {
    color: (x, y, z) => {
      const u = unit(x, y, z);
      const e = plate(u.x, u.y, u.z);
      return plateCol.clone().multiplyScalar(0.55 + noise3(x * 6, y * 6, z * 6) * 0.7).lerp(seam, 1 - THREE.MathUtils.smoothstep(e, 0.015, 0.06));
    },
    rough: 0.34, glow: 0.12, bump: 0.7,
  });
  const spikes: [number, number][] = [[0, 0], [0.75, 0], [0.75, 1], [0.75, 2], [0.75, 3], [0.75, 4], [0.75, 5], [1.2, 0.5], [1.2, 1.5], [1.2, 2.5], [1.2, 3.5], [1.2, 4.5], [1.2, 5.5]];
  for (const [tilt, k] of spikes) {
    const a = (k / 6) * TAU;
    const d: V3 = [sin(tilt) * cos(a), cos(tilt), sin(tilt) * sin(a)];
    const at = (r: number): V3 => [d[0] * 1.22 * r, 0.72 + d[1] * r, d[2] * 1.05 * r];
    b.spike(trunk, at(1.0), at(tilt ? 1.42 : 1.55), 0.15, horn, [-0.05, 0.05, 0]);
  }
  b.ball(head, [1.18, 0.78, 0], [0.42, 0.34, 0.4], hideSkin, (x, y) => 1 + max(0, y) * 0.1 - max(0, x) * 0.05);
  b.ball(jaw, [1.28, 0.54, 0], [0.34, 0.13, 0.3], hideSkin);
  for (const s of sides) {
    b.spike(head, [1.05, 1.02, s * 0.26], [1.25, 1.5, s * 0.52], 0.1, horn, [-0.12, 0, s * 0.1]);
    for (let k = 0; k < 3; k++) b.spike(jaw, [1.42 + k * 0.06, 0.6, s * (0.24 - k * 0.09)], [1.46 + k * 0.06, 0.8, s * (0.23 - k * 0.09)], 0.045, horn);
  }
  const eyes: number[] = [];
  const arms: number[][] = [];
  const legs: number[][] = [];
  for (const s of sides) {
    for (const [x, y, r] of [[1.46, 0.92, 0.1], [1.3, 1.04, 0.07]]) {
      const e = b.bone(head, x, y, s * 0.24);
      b.bead(e, [x, y, s * 0.24], r, 0xffb02e, 2.6);
      eyes.push(e);
    }
    // Клешни
    const a0 = b.bone(trunk, 0.72, 0.62, s * 0.62);
    const a1 = b.bone(a0, 1.2, 0.72, s * 1.02);
    const c = b.bone(a1, 1.72, 0.66, s * 0.8);
    b.tube([a0, a1], [[0.68, 0.62, s * 0.6], [1.2, 0.74, s * 1.02], [1.6, 0.66, s * 0.84]], [0.2, 0.18, 0.16], hideSkin, 10);
    b.ball(a1, [1.76, 0.66, s * 0.82], [0.32, 0.22, 0.26], hideSkin);
    b.spike(a1, [1.9, 0.62, s * 0.92], [2.42, 0.6, s * 0.62], 0.16, horn, [0.08, 0, s * 0.18]);
    b.spike(c, [1.86, 0.7, s * 0.68], [2.36, 0.68, s * 0.46], 0.12, horn, [0.06, 0, -s * 0.06]);
    arms.push([a0, a1, c]);
  }
  for (let i = 0; i < 3; i++)
    for (const s of sides) {
      const x = 0.55 - i * 0.55;
      const hip = b.bone(trunk, x, 0.6, s * 0.7);
      const knee = b.bone(hip, x * 1.15, 0.62, s * 1.12);
      b.tube([hip, knee], [[x, 0.6, s * 0.62], [x * 1.15, 0.64, s * 1.14], [x * 1.25, 0.08, s * 1.3]], [0.24, 0.2, 0.19], hideSkin, 10);
      for (let k = -1; k <= 1; k++) b.spike(knee, [x * 1.25 + k * 0.1, 0.09, s * 1.36], [x * 1.25 + k * 0.14 + 0.05, 0.02, s * 1.62], 0.06, horn);
      legs.push([hip, knee]);
    }
  return {
    title: 'Панцирник', kind: 'large', rig: b.build(), size: 0.95, height: 2.1, slime: 0xffa21e, voice: 0.55, pace: 1.0,
    animate(p, a) {
      crawl(p, legs, a, 0.32, 0.3);
      const cover = a.fear * (1 - a.panic);
      p.py[trunk] = sin(a.stride * 2) * 0.05 * a.walk - cover * 0.18;
      p.rx[trunk] = sin(a.stride) * 0.05 * a.walk;
      p.rz[trunk] = cover * 0.1 + sin(a.t * 30) * 0.012 * a.fear;
      // Прячет голову под панцирь
      p.px[head] = -cover * 0.4 + a.near * 0.12;
      p.rz[head] = -cover * 0.35 + sin(a.t * 1.4) * 0.06;
      p.rz[jaw] = -0.08 - a.near * (0.3 + sin(a.t * 9) * 0.2) - a.panic * 0.5;
      arms.forEach(([u, f, c], i) => {
        const s = i ? 1 : -1;
        p.rz[u] = sin(a.t * 1.6 + i * 2) * 0.1 + a.near * 0.25 + cover * 0.65 + a.panic * 0.5;
        p.ry[u] = -s * (cover * 0.35 + a.near * 0.2) + s * a.panic * 0.3;
        p.ry[f] = -s * cover * 0.6;
        p.rz[f] = cover * 0.3 + a.panic * sin(a.t * 12 + i) * 0.3;
        p.ry[c] = s * -(0.2 + max(0, sin(a.t * (2 + a.near * 9) + i)) * 0.45);
      });
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.8));
    },
  };
}

/** Циклоп: одноглазый великан с ручищами до земли */
function cyclops(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0x9a6cf0, 0x3a2270, { spots: 0x6a42c0, low: 1.8, scale: 2.4 }), rough: 0.5, bump: 0.9 };
  const horn = { color: 0xf0e2ba, rough: 0.35, bump: 0.4 };
  const body = b.bone(-1, 0, 0, 0);
  const hips = b.bone(body, -0.1, 0.85, 0);
  const chest = b.bone(hips, 0, 1.15, 0);
  const head = b.bone(chest, 0.5, 1.95, 0);
  const jaw = b.bone(head, 0.6, 1.72, 0);
  const lidTop = b.bone(head, 0.78, 2.12, 0);
  const lidLow = b.bone(head, 0.78, 2.12, 0);
  b.ball(hips, [-0.08, 0.92, 0], [0.52, 0.42, 0.56], skin);
  b.ball(chest, [0.08, 1.5, 0], [0.7, 0.66, 0.86], skin, (x, y) => 1 + max(0, y) * 0.1 + max(0, x) * 0.05);
  b.ball(chest, [0.36, 1.15, 0], [0.46, 0.42, 0.52], { color: hide(0xb7a6ff, 0x6a58c0, { low: 1.6 }), rough: 0.55, bump: 0.7 });
  b.ball(head, [0.62, 2.12, 0], [0.5, 0.48, 0.52], skin);
  b.eye(head, [0.8, 2.14, 0], 0.37, [1, 0.12, 0], 0xfff2dc, 0xff4a2e, 1.3, 0.24);
  const lid = (bone: number, rot: number) => {
    const g = new THREE.SphereGeometry(0.42, 24, 10, 0, TAU, 0, PI * 0.5);
    g.rotateZ(rot).translate(0.78, 2.12, 0);
    b.add(g, bone, skin);
  };
  lid(lidTop, 0.55);
  lid(lidLow, PI - 0.5);
  b.ball(jaw, [0.82, 1.68, 0], [0.4, 0.18, 0.42], skin);
  for (const s of sides) {
    b.spike(jaw, [1.08, 1.74, s * 0.24], [1.14, 2.05, s * 0.28], 0.07, horn);
    b.spike(head, [0.5, 2.46, s * 0.3], [0.62, 3.0, s * 0.72], 0.14, horn, [-0.12, -0.05, s * 0.24]);
    for (let k = 0; k < 2; k++) b.spike(jaw, [1.16, 1.75, s * (0.07 + k * 0.08)], [1.18, 1.88, s * (0.07 + k * 0.08)], 0.035, horn);
  }
  // Гребень костяных пластин на спине
  for (let k = 0; k < 4; k++) b.spike(chest, [-0.35 - (k > 1 ? 0.12 : 0) - k * 0.05, 2.02 - k * 0.27, 0], [-0.72 - k * 0.12, 2.3 - k * 0.3, 0], 0.13, horn, [0, 0.08, 0]);
  const arms: number[][] = [];
  const legs: number[][] = [];
  for (const s of sides) {
    b.ball(chest, [0.12, 1.86, s * 0.8], [0.36, 0.34, 0.34], skin);
    const a0 = b.bone(chest, 0.12, 1.84, s * 0.86);
    const a1 = b.bone(a0, 0.3, 1.1, s * 1.22);
    const a2 = b.bone(a1, 0.7, 0.42, s * 1.12);
    b.tube([a0, a1], [[0.12, 1.86, s * 0.82], [0.3, 1.1, s * 1.22], [0.7, 0.44, s * 1.12]], [0.27, 0.24, 0.27], skin, 12, 6);
    b.ball(a2, [0.76, 0.34, s * 1.12], [0.3, 0.25, 0.29], skin);
    for (let k = -1; k <= 1; k++) {
      b.tube([a2], [[0.92, 0.32, s * (1.12 + k * 0.17)], [1.12, 0.24, s * (1.12 + k * 0.2)], [1.16, 0.08, s * (1.12 + k * 0.2)]], [0.1, 0.09, 0.07], skin, 7, 3);
      b.spike(a2, [1.16, 0.1, s * (1.12 + k * 0.2)], [1.3, -0.02, s * (1.12 + k * 0.2)], 0.05, horn);
    }
    b.tube([a2], [[0.7, 0.32, s * 0.9], [0.86, 0.24, s * 0.76]], [0.1, 0.08], skin, 7, 3);
    arms.push([a0, a1, a2]);
    const l0 = b.bone(hips, -0.1, 0.8, s * 0.36);
    const l1 = b.bone(l0, 0.06, 0.42, s * 0.46);
    b.tube([l0, l1], [[-0.1, 0.84, s * 0.32], [0.08, 0.45, s * 0.46], [-0.04, 0.12, s * 0.48]], [0.32, 0.25, 0.2], skin, 11);
    b.ball(l1, [0.12, 0.12, s * 0.48], [0.38, 0.15, 0.26], skin);
    for (let k = -1; k <= 1; k++) b.spike(l1, [0.42, 0.1, s * 0.48 + k * 0.14], [0.6, 0.03, s * 0.48 + k * 0.16], 0.06, horn);
    legs.push([l0, l1]);
  }
  return {
    title: 'Циклоп', kind: 'large', rig: b.build(), size: 0.98, height: 3, slime: 0x9a6bff, voice: 0.42, pace: 0.95,
    animate(p, a) {
      const cover = a.fear * (1 - a.panic);
      legs.forEach(([l0, l1], i) => {
        const ph = a.stride + i * PI;
        p.rz[l0] = sin(ph) * 0.6 * a.walk;
        p.rz[l1] = -max(0, cos(ph)) * 0.8 * a.walk;
      });
      p.py[hips] = Math.abs(cos(a.stride)) * 0.1 * a.walk - cover * 0.12;
      p.rx[hips] = sin(a.stride) * 0.1 * a.walk;
      p.rz[chest] = sin(a.t * 1.3) * 0.03 + cover * 0.3 + a.panic * 0.12;
      p.ry[chest] = sin(a.stride) * 0.16 * a.walk;
      p.rz[head] = sin(a.t * 1.1) * 0.05 + cover * 0.2;
      p.ry[head] = sin(a.t * 0.7) * 0.2 * (1 - a.fear) - sin(a.stride) * 0.12 * a.walk + sin(a.t * 6) * 0.45 * a.panic;
      p.rz[jaw] = -0.05 - a.near * (0.3 + sin(a.t * 5) * 0.12) - a.panic * 0.55;
      const blink = max(0, sin(a.t * 0.8 + 2) - 0.975) * 40;
      const shut = clamp(max(cover, blink, a.panic * 0.2), 0, 1);
      p.rz[lidTop] = -shut * 0.62;
      p.rz[lidLow] = shut * 0.52;
      arms.forEach(([u, f, h], i) => {
        const s = i ? 1 : -1;
        const ph = a.stride + (i ? 0 : PI);
        p.rz[u] = sin(ph) * 0.42 * a.walk + a.near * 0.75 + cover * 1.75 + a.panic * (2.2 + sin(a.t * 11 + i * 2) * 0.4);
        p.ry[u] = -s * (cover * 0.75 + a.near * 0.15);
        p.rz[f] = max(0, cos(ph)) * 0.25 * a.walk + a.near * 0.35 + cover * 0.9 + a.panic * 0.35;
        p.ry[f] = -s * cover * 0.75;
        p.rz[h] = a.near * 0.4 + sin(a.t * 3 + i) * 0.1;
      });
    },
  };
}

/** Слизнегор: слизень с кристаллами на спине, глазами на стеблях и ручонками */
function crystalSlug(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0x2f9fe0, 0x123a70, { spots: 0x6fe0ff, scale: 2.6, low: 1.1 }), rough: 0.14, bump: 0.5 };
  const foot = { color: 0x9fd8e8, rough: 0.2, bump: 0.6 };
  const body = b.bone(-1, 0, 0, 0);
  const pts: V3[] = [[-1.75, 0.16, 0], [-1.15, 0.45, 0], [-0.45, 0.72, 0], [0.3, 0.78, 0], [0.9, 0.98, 0], [1.25, 1.35, 0]];
  const seg: number[] = [];
  for (let i = 0; i < 5; i++) seg.push(b.bone(body, ...pts[i]));
  b.tube(seg, pts, [0.1, 0.46, 0.76, 0.74, 0.52, 0.4], skin, 20, 7);
  // Подошва с волнистым краем
  const g = new THREE.SphereGeometry(1, 40, 10, 0, TAU, 0, PI * 0.5);
  const gp = g.getAttribute('position');
  for (let i = 0; i < gp.count; i++) {
    const a = Math.atan2(gp.getZ(i), gp.getX(i));
    const k = 1 + sin(a * 14) * 0.05;
    gp.setXYZ(i, gp.getX(i) * 1.6 * k - 0.25, gp.getY(i) * 0.24, gp.getZ(i) * 0.95 * k);
  }
  g.computeVertexNormals();
  b.add(g, body, foot);
  const head = seg[4];
  b.ball(head, [1.3, 1.38, 0], [0.46, 0.42, 0.44], skin);
  const mouth = b.bone(head, 1.6, 1.22, 0);
  b.ball(mouth, [1.62, 1.22, 0], [0.13, 0.12, 0.24], { color: 0x2a0a2a, rough: 0.3 }, undefined, 14);
  for (let k = -2; k <= 2; k++) b.spike(mouth, [1.7, 1.32, k * 0.08], [1.74, 1.2, k * 0.08], 0.03, { color: 0xf2f6ff, rough: 0.3 });
  // Кристаллы
  const crystal = (bone: number, x: number, y: number, z: number, h: number, r: number, lean: number, roll: number) => {
    const c = new THREE.CylinderGeometry(r * 0.75, r, h, 6, 1).toNonIndexed();
    const t = new THREE.ConeGeometry(r * 0.75, r * 1.4, 6, 1).toNonIndexed();
    t.translate(0, h / 2 + r * 0.7, 0);
    for (const q of [c, t]) {
      q.translate(0, h / 2, 0).rotateZ(lean).rotateX(roll).translate(x, y, z);
      q.computeVertexNormals();
      b.add(q, bone, {
        color: (_, vy) => new THREE.Color(0xff4fc8).lerp(new THREE.Color(0xffd0ff), clamp((vy - y) / (h + r), 0, 1)),
        rough: 0.08, glow: 0.75, bump: 0,
      });
    }
  };
  crystal(seg[2], -0.35, 1.25, 0.05, 0.95, 0.24, 0.12, 0);
  crystal(seg[2], -0.6, 1.1, 0.4, 0.6, 0.17, 0.35, 0.55);
  crystal(seg[2], -0.2, 1.15, -0.42, 0.66, 0.18, 0.05, -0.6);
  crystal(seg[3], 0.28, 1.36, 0.2, 0.55, 0.16, -0.15, 0.3);
  crystal(seg[3], 0.12, 1.3, -0.24, 0.45, 0.14, -0.1, -0.35);
  crystal(seg[1], -1.02, 0.78, 0.05, 0.55, 0.17, 0.5, 0.05);
  crystal(seg[1], -1.22, 0.62, -0.26, 0.35, 0.12, 0.6, -0.5);
  const stalks: number[][] = [];
  const eyes: number[] = [];
  const arms: number[][] = [];
  for (const s of sides) {
    const q: V3[] = [[1.3, 1.65, s * 0.2], [1.38, 2.05, s * 0.34], [1.55, 2.42, s * 0.46]];
    const s0 = b.bone(head, ...q[0]);
    const s1 = b.bone(s0, ...q[1]);
    const e = b.bone(s1, 1.6, 2.52, s * 0.48);
    b.tube([s0, s1], q, [0.13, 0.1, 0.09], skin, 9);
    b.eye(e, [1.6, 2.52, s * 0.48], 0.22, [1, -0.05, s * 0.15], 0xf4fbff, 0xffe03a, 1.5, 0.3);
    stalks.push([s0, s1]);
    eyes.push(e);
    const a0 = b.bone(head, 1.1, 0.98, s * 0.42);
    const a1 = b.bone(a0, 1.45, 0.72, s * 0.78);
    b.tube([a0, a1], [[1.05, 1.0, s * 0.38], [1.45, 0.72, s * 0.78], [1.95, 0.85, s * 0.66]], [0.15, 0.12, 0.1], skin, 9);
    for (let k = -1; k <= 1; k++) b.tube([a1], [[1.95, 0.85, s * 0.66], [2.12, 0.86 + k * 0.1, s * (0.62 + k * 0.06)], [2.26, 0.8 + k * 0.14, s * (0.56 + k * 0.06)]], [0.06, 0.05, 0.045], skin, 6, 3);
    arms.push([a0, a1]);
  }
  return {
    title: 'Слизнегор', kind: 'large', rig: b.build(), size: 0.88, height: 2.8, slime: 0x37c8ff, voice: 0.5, pace: 0.9,
    animate(p, a) {
      const cover = a.fear * (1 - a.panic);
      const speed = a.stride * 1.6;
      seg.forEach((s, i) => {
        // По телу бежит волна
        p.py[s] = sin(speed - i * 1.1) * 0.09 * a.walk + sin(a.t * 1.5 - i) * 0.015;
        p.pz[s] = sin(a.t * 1.2 - i * 0.7) * 0.04 + sin(speed * 0.5 - i * 0.9) * 0.12 * a.panic;
      });
      p.sx[body] = 1 + sin(speed) * 0.05 * a.walk - cover * 0.12;
      p.px[head] = -cover * 0.35 + a.near * 0.1;
      p.py[head] -= cover * 0.2;
      p.rz[head] = -cover * 0.3 + a.near * 0.12;
      p.sy[mouth] = 0.6 + a.near * 1.6 + a.panic * 1.8 + sin(a.t * 6) * 0.2;
      stalks.forEach(([s0, s1], i) => {
        const s = i ? 1 : -1;
        const k = 1 - cover * 0.55; // втягивает глаза
        p.sy[s0] = k;
        p.rz[s0] = sin(a.t * 1.7 + i * 2) * 0.2 + cover * 0.7 + a.panic * 0.9;
        p.rx[s0] = sin(a.t * 1.3 + i) * 0.15 + sin(a.t * 13 + i) * 0.3 * a.panic;
        p.rz[s1] = sin(a.t * 2.1 + i) * 0.2;
        p.ry[s1] = s * 0.1;
      });
      eyes.forEach((e) => (p.sy[e] = 1 - cover * 0.75));
      arms.forEach(([u, f], i) => {
        const s = i ? 1 : -1;
        p.rz[u] = sin(a.t * 2.2 + i * 1.5) * 0.2 + a.near * 0.4 + cover * 0.9 + a.panic * (1.1 + sin(a.t * 19 + i) * 0.5);
        p.ry[u] = -s * cover * 0.5;
        p.rz[f] = sin(a.t * 3 + i) * 0.2 + cover * 0.8;
        p.ry[f] = -s * cover * 0.6;
      });
    },
  };
}

/** Порядок важен: номер вида связан с повадками в sim/monster.ts */
export function createSpecies(): Record<MonsterKind, Species[]> {
  const more = createMore();
  const old = createDevon();
  return {
    small: [selenite(), eyeling(), sporeling(), ...more.small, ...old.small],
    medium: [brainer(), squidder(), mantis(), ...more.medium, ...old.medium],
    large: [shellback(), cyclops(), crystalSlug(), ...more.large, ...old.large],
  };
}
