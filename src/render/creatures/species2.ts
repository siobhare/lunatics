import * as THREE from 'three';
import { clamp } from '../../sim/math';
import { hide, RigBuilder, type Rig, type V3 } from './rig';
import type { Species } from './species';

const { sin, cos, PI, max, abs } = Math;
const TAU = PI * 2;
const sides = [-1, 1] as const;

/** Большие мультяшные глаза: веки закрываются костью */
export function face(b: RigBuilder, head: number, x: number, y: number, z: number, r: number, iris: number, skin: number): number[] {
  return sides.map((s) => {
    const e = b.bone(head, x, y, s * z);
    b.eye(e, [x, y, s * z], r, [1, 0.12, s * 0.12], 0xffffff, iris, 1.1, 0.34);
    // Блик делает взгляд живым
    b.bead(e, [x + r * 0.86, y + r * 0.42, s * z + r * 0.18], r * 0.15, 0xffffff, 2);
    const g = new THREE.SphereGeometry(r * 1.14, 16, 8, 0, TAU, 0, PI * 0.5);
    g.rotateZ(0.95).translate(x, y, s * z);
    b.add(g, e, { color: skin, rough: 0.35, bump: 0.2 });
    return e;
  });
}

export function grin(b: RigBuilder, bone: number, x: number, y: number, w: number, teeth: number): void {
  const pts: V3[] = [];
  for (let i = 0; i <= 6; i++) {
    const k = i / 3 - 1;
    pts.push([x - k * k * w * 0.5, y + k * k * w * 0.32, k * w]);
  }
  b.tube([bone], pts, pts.map(() => 0.05), { color: 0x2a0818, rough: 0.4, bump: 0 }, 6, 2);
  for (let i = 0; i < teeth; i++) {
    const k = ((i + 0.5) / teeth) * 2 - 1;
    const px = x - k * k * w * 0.5 + 0.03;
    b.spike(bone, [px, y + k * k * w * 0.32 + 0.03, k * w], [px + 0.03, y + k * k * w * 0.32 - 0.13, k * w], 0.045, { color: 0xfffbe8, rough: 0.2, bump: 0 });
  }
}

/** Прыг-скок: кузнечик-мячик на длинных пружинистых лапах */
function hopper(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0xa6f03c, 0xeaffb0, { spots: 0x4fb81e, scale: 3 }), rough: 0.3, bump: 0.3 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, 0, 1, 0);
  b.ball(body, [0, 1.05, 0], [0.68, 0.62, 0.62], skin, (_, y) => 1 + max(0, y) * 0.12);
  const eyes = face(b, body, 0.36, 1.42, 0.27, 0.27, 0xff8a1e, 0x8fdc30);
  grin(b, body, 0.66, 0.92, 0.3, 4);
  const legs: number[][] = [];
  for (const s of sides) {
    const l0 = b.bone(root, -0.1, 0.9, s * 0.5);
    const l1 = b.bone(l0, -0.75, 1.35, s * 0.78);
    const l2 = b.bone(l1, -0.15, 0.12, s * 0.85);
    b.tube([l0, l1], [[-0.1, 0.9, s * 0.45], [-0.75, 1.35, s * 0.78], [-0.15, 0.12, s * 0.85]], [0.2, 0.15, 0.1], skin, 8);
    b.ball(l2, [0.12, 0.08, s * 0.85], [0.4, 0.1, 0.2], { color: 0xff7a3c, rough: 0.4 });
    legs.push([l0, l1, l2]);
    const a = b.bone(body, 0.35, 0.75, s * 0.4);
    b.tube([a], [[0.35, 0.75, s * 0.4], [0.62, 0.5, s * 0.5]], [0.09, 0.06], skin, 6);
    const f = b.bone(body, 0.05, 1.6, s * 0.15);
    b.tube([f], [[0.05, 1.6, s * 0.15], [-0.2, 2.1, s * 0.4]], [0.04, 0.03], skin, 6);
    b.bead(f, [-0.2, 2.12, s * 0.4], 0.11, 0xfff04a, 2.4);
    legs[legs.length - 1].push(f, a);
  }
  return {
    title: 'Прыг-скок', kind: 'small', rig: b.build(), size: 1.05, height: 2.1, slime: 0xb6ff2e, voice: 1.7, pace: 1,
    animate(p, a) {
      const up = clamp((a.air ?? 0) / 1.2, 0, 1);
      const crouch = (1 - up) * (0.5 + sin(a.t * 9) * 0.5) * 0.16;
      p.py[body] = up * 0.2 - crouch;
      p.sy[body] = 1 + up * 0.22 - crouch * 0.9;
      p.sx[body] = p.sz[body] = 1 - up * 0.1 + crouch * 0.5;
      p.rz[body] = up * 0.25;
      legs.forEach(([l0, l1, l2, f, arm], i) => {
        p.rz[l0] = -up * 1.0 + crouch;
        p.rz[l1] = up * 1.5 - crouch;
        p.rz[l2] = -up * 0.9;
        p.rz[f] = sin(a.t * 5 + i) * 0.25 + up * 0.5;
        p.rz[arm] = up * 1.6 + sin(a.t * 7 + i) * 0.2;
      });
      eyes.forEach((e) => (p.sy[e] = 1 + a.fear * 0.35));
    },
  };
}

/** Нетопырь: пушистый шарик с перепончатыми крыльями */
function bat(): Species {
  const b = new RigBuilder();
  const fur = { color: hide(0x7a4cff, 0xd9b8ff, { spots: 0x4a22c0, scale: 5 }), rough: 0.7, bump: 1 };
  const skin = { color: 0xff6ad0, rough: 0.35, bump: 0.3, glow: 0.25 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, 0, 0.9, 0);
  b.ball(body, [0, 0.9, 0], [0.55, 0.55, 0.52], fur, (x, y, z) => 1 + sin(x * 19 + z * 13) * sin(y * 17) * 0.035);
  const eyes = face(b, body, 0.34, 1.02, 0.22, 0.22, 0xffe02e, 0x5c30d8);
  for (const s of sides) {
    b.spike(body, [0.02, 1.3, s * 0.24], [-0.1, 1.95, s * 0.46], 0.2, fur, [0, 0, s * 0.1]);
    b.spike(body, [0.52, 0.72, s * 0.11], [0.57, 0.5, s * 0.1], 0.05, { color: 0xffffff, rough: 0.2, bump: 0 });
    b.spike(body, [0.1, 0.45, s * 0.2], [0.16, 0.2, s * 0.22], 0.07, skin);
  }
  const wings: number[][] = [];
  for (const s of sides) {
    const w0 = b.bone(body, 0, 1.05, s * 0.4);
    const w1 = b.bone(w0, 0, 1.4, s * 1.2);
    b.tube([w0, w1], [[0.1, 1.05, s * 0.38], [0.16, 1.42, s * 1.2], [-0.1, 1.2, s * 2.1]], [0.07, 0.06, 0.03], fur, 6);
    // Перепонка из двух лоскутов с фестонами
    const quad = (bone: number, p: V3[]) => {
      const g = new THREE.BufferGeometry();
      const v = [p[0], p[1], p[2], p[0], p[2], p[3]].flat();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...v, ...[p[0], p[2], p[1], p[0], p[3], p[2]].flat().map((q, i) => (i % 3 === 1 ? q - 0.02 : q))], 3));
      g.computeVertexNormals();
      b.add(g, bone, skin);
    };
    quad(w0, [[0.1, 1.05, s * 0.38], [0.16, 1.42, s * 1.2], [-0.85, 1.05, s * 1.1], [-0.45, 0.8, s * 0.4]]);
    quad(w1, [[0.16, 1.42, s * 1.2], [-0.1, 1.2, s * 2.1], [-0.7, 1.0, s * 1.75], [-0.85, 1.05, s * 1.1]]);
    wings.push([w0, w1]);
  }
  return {
    title: 'Нетопырь', kind: 'small', rig: b.build(), size: 1.1, height: 1.7, slime: 0xc04aff, voice: 2.2, pace: 1,
    animate(p, a) {
      const f = a.t * (13 + a.fear * 9);
      p.py[body] = -sin(f) * 0.1;
      p.rz[body] = -0.2 * a.walk + a.fear * 0.3 + sin(a.t * 3) * 0.1;
      wings.forEach(([w0, w1], i) => {
        const s = i ? 1 : -1;
        p.rx[w0] = -s * (sin(f) * 0.75 + 0.05);
        p.rx[w1] = -s * (sin(f - 0.9) * 0.6);
      });
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.5));
    },
  };
}

/** Бомбуля: круглая бомба на ножках с горящим фитилём */
function bomb(): Species {
  const b = new RigBuilder();
  const iron = { color: hide(0x3a4468, 0x20283f, {}), rough: 0.22, metal: 0.35, bump: 0.2 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, 0, 0.95, 0);
  b.ball(body, [0, 0.98, 0], [0.7, 0.7, 0.7], iron, undefined, 28);
  b.add(new THREE.TorusGeometry(0.69, 0.05, 8, 32).rotateX(PI / 2).translate(0, 0.98, 0), body, { color: 0xff4a1e, glow: 1.6, bump: 0 });
  b.add(new THREE.CylinderGeometry(0.2, 0.24, 0.18, 16).translate(0, 1.72, 0), body, { color: 0xffb020, metal: 0.8, rough: 0.25, bump: 0 });
  const fuse = b.bone(body, 0, 1.8, 0);
  b.tube([fuse], [[0, 1.78, 0], [0.02, 2.05, 0.1], [-0.12, 2.25, 0.22]], [0.05, 0.05, 0.04], { color: 0xe8d8a8, rough: 0.9 }, 6);
  const spark = b.bone(fuse, -0.12, 2.27, 0.22);
  b.ball(spark, [-0.12, 2.27, 0.22], [0.13, 0.13, 0.13], { color: 0xffc040, glow: 5, bump: 0 }, undefined, 10);
  const eyes = face(b, body, 0.5, 1.22, 0.24, 0.24, 0xff3a1e, 0x2c3554);
  grin(b, body, 0.68, 0.78, 0.3, 5);
  const legs: number[] = [];
  for (const s of sides) {
    const l = b.bone(root, 0, 0.45, s * 0.32);
    b.tube([l], [[0, 0.45, s * 0.3], [0, 0.12, s * 0.36]], [0.11, 0.1], iron, 7);
    b.ball(l, [0.12, 0.1, s * 0.36], [0.3, 0.13, 0.19], { color: 0xff4a1e, rough: 0.35 });
    legs.push(l);
  }
  return {
    title: 'Бомбуля', kind: 'small', rig: b.build(), size: 1.05, height: 2.2, slime: 0xff6a1a, voice: 1.2, pace: 1.7,
    animate(p, a) {
      const hot = a.fuse ?? 0;
      const beat = sin(a.t * (8 + hot * 34));
      p.scale(body, 1 + hot * 0.22 + beat * (0.02 + hot * 0.06));
      p.py[body] = abs(sin(a.stride)) * 0.14 * a.walk;
      p.rx[body] = sin(a.stride) * 0.16 * a.walk;
      p.scale(spark, 1 + beat * 0.3 + hot * 1.4);
      p.rz[fuse] = sin(a.t * 4) * 0.15;
      legs.forEach((l, i) => {
        p.rz[l] = sin(a.stride + i * PI) * 0.8 * a.walk;
        p.py[l] = max(0, cos(a.stride + i * PI)) * 0.16 * a.walk;
      });
      eyes.forEach((e) => (p.sy[e] = 1 + hot * 0.4));
    },
  };
}

/** Призрак: виден только в луче, в темноте одни глаза */
function ghost(): Species {
  const b = new RigBuilder();
  const mist = { color: hide(0xd8f4ff, 0x5ab8ff, { low: 1.6 }), rough: 0.15, glow: 0.45, bump: 0 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, 0, 1.2, 0);
  const prof = [[0.02, 2.05], [0.32, 1.98], [0.55, 1.75], [0.66, 1.4], [0.68, 1.0], [0.76, 0.6], [0.88, 0.3]];
  b.add(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 26), body, mist);
  const hem: number[] = [];
  for (let i = 0; i < 7; i++) {
    const q = (i / 7) * TAU;
    const h = b.bone(body, cos(q) * 0.7, 0.45, sin(q) * 0.7);
    b.ball(h, [cos(q) * 0.7, 0.32, sin(q) * 0.7], [0.27, 0.34, 0.27], mist, undefined, 12);
    hem.push(h);
  }
  const eyes = sides.map((s) => {
    const e = b.bone(body, 0.55, 1.5, s * 0.24);
    b.ball(e, [0.55, 1.5, s * 0.24], [0.12, 0.23, 0.15], { color: 0x0a1030, rough: 0.1, bump: 0 }, undefined, 14);
    b.bead(e, [0.66, 1.56, s * 0.24], 0.055, 0x8ff4ff, 6);
    return e;
  });
  const mouth = b.bone(body, 0.62, 1.1, 0);
  b.ball(mouth, [0.62, 1.1, 0], [0.08, 0.16, 0.14], { color: 0x101a48, rough: 0.1, bump: 0 }, undefined, 12);
  const arms = sides.map((s) => {
    const a = b.bone(body, 0.15, 1.2, s * 0.6);
    b.tube([a], [[0.1, 1.2, s * 0.55], [0.5, 1.15, s * 0.9]], [0.18, 0.12], mist, 8);
    return a;
  });
  return {
    title: 'Призрак', kind: 'small', rig: b.build(), size: 1.05, height: 2.1, slime: 0x7ae8ff, voice: 1.4, pace: 1,
    animate(p, a) {
      p.py[body] = 0.25 + sin(a.t * 2.2) * 0.14;
      p.rz[body] = -0.18 * a.walk + a.fear * 0.25;
      hem.forEach((h, i) => (p.py[h] = sin(a.t * 5 + i * 1.8) * 0.14));
      eyes.forEach((e) => (p.sy[e] = 1 + a.fear * 0.5));
      p.sy[mouth] = 1 + a.near * 1.2 + a.fear * 1.6;
      arms.forEach((m, i) => (p.rz[m] = 0.3 + a.near * 0.9 + sin(a.t * 3 + i * 2) * 0.25 + a.fear * 1.2));
    },
  };
}

/** Капелька: осколок студня */
function droplet(): Species {
  const b = new RigBuilder();
  const jelly = { color: hide(0x2affc0, 0x0fae9a, {}), rough: 0.06, glow: 0.35, bump: 0 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, 0, 0, 0);
  b.ball(body, [0, 0.62, 0], [0.7, 0.62, 0.7], jelly, (_, y) => 1 + max(0, -y) * 0.15);
  b.spike(body, [0, 1.1, 0], [-0.1, 1.6, 0], 0.24, jelly);
  const eyes = face(b, body, 0.46, 0.85, 0.24, 0.2, 0x3a5aff, 0x1fd6a8);
  return {
    title: 'Капелька', kind: 'small', rig: b.build(), size: 1, height: 1.5, slime: 0x2affc0, voice: 2.4, pace: 1.6,
    animate(p, a) {
      const h = abs(sin(a.stride));
      p.py[body] = h * 0.35 * a.walk;
      p.sy[body] = 0.85 + h * 0.3;
      p.sx[body] = p.sz[body] = 1.1 - h * 0.15;
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.4));
    },
  };
}

/** Катун: броненосец, который сворачивается в шар */
function roller(): Species {
  const b = new RigBuilder();
  const shell = { color: hide(0xff8a2a, 0xffd27a, { spots: 0xd8461a, scale: 2.4 }), rough: 0.28, bump: 0.6 };
  const soft = { color: 0xffe2b8, rough: 0.6, bump: 0.5 };
  const root = b.bone(-1, 0, 0, 0);
  const ball = b.bone(root, 0, 0.95, 0);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const g = new THREE.TorusGeometry(0.62, 0.36, 12, 10, TAU / 7 + 0.05).rotateZ(a);
    g.scale(1, 1, 1.75).translate(0, 0.95, 0);
    b.add(g, ball, shell);
    b.spike(ball, [cos(a) * 0.9, 0.95 + sin(a) * 0.9, 0], [cos(a) * 1.28, 0.95 + sin(a) * 1.28, 0], 0.15, { color: 0xfff0c8, rough: 0.3, bump: 0 });
  }
  for (const s of sides) b.ball(ball, [0, 0.95, s * 0.42], [0.62, 0.62, 0.22], shell);
  const head = b.bone(root, 0.72, 0.85, 0);
  b.ball(head, [0.92, 0.85, 0], [0.46, 0.4, 0.42], soft);
  b.ball(head, [1.34, 0.76, 0], [0.13, 0.11, 0.13], { color: 0x5a2418, rough: 0.15, bump: 0 }, undefined, 12);
  const eyes = face(b, head, 1.14, 1.06, 0.2, 0.18, 0x3ac8ff, 0xffcf96);
  const legs: number[] = [];
  for (const x of [0.4, -0.4]) for (const s of sides) {
    const l = b.bone(root, x, 0.4, s * 0.45);
    b.tube([l], [[x, 0.4, s * 0.45], [x + 0.05, 0.08, s * 0.5]], [0.15, 0.13], soft, 7);
    legs.push(l);
  }
  return {
    title: 'Катун', kind: 'medium', rig: b.build(), size: 1, height: 1.9, slime: 0xffa02a, voice: 1.0, pace: 1.5,
    animate(p, a) {
      const r = a.roll ?? 0;
      p.rz[ball] = r ? -a.stride * 1.6 : sin(a.stride) * 0.08;
      p.scale(head, r ? 0.01 : 1);
      p.ry[head] = sin(a.t * 1.6) * 0.2;
      p.rz[head] = -a.fear * 0.3;
      legs.forEach((l, i) => {
        p.scale(l, r ? 0.01 : 1);
        p.rz[l] = sin(a.stride + (i % 3 ? PI : 0)) * 0.6 * a.walk;
      });
      eyes.forEach((e) => (p.sy[e] = 1 + a.fear * 0.4));
    },
  };
}

/** Медуза: светящийся купол и ленты щупалец */
function jelly(): Species {
  const b = new RigBuilder();
  const dome = { color: hide(0xff5ab8, 0x8a3cff, { low: 1.7, spots: 0xffb0e8, scale: 2 }), rough: 0.08, glow: 0.4, bump: 0 };
  const root = b.bone(-1, 0, 0, 0);
  const bell = b.bone(root, 0, 1.3, 0);
  const prof = [[0.02, 2.2], [0.5, 2.1], [0.9, 1.8], [1.08, 1.4], [1.02, 1.2], [0.7, 1.32], [0.02, 1.45]];
  b.add(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 30), bell, dome);
  for (let i = 0; i < 12; i++) b.bead(bell, [cos((i / 12) * TAU) * 1.06, 1.33, sin((i / 12) * TAU) * 1.06], 0.075, 0x8ffcff, 3);
  const eyes = face(b, bell, 0.78, 1.66, 0.3, 0.24, 0x22e0ff, 0xff7cc8);
  const chains: number[][] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const [c, s] = [cos(a) * 0.6, sin(a) * 0.6];
    const t0 = b.bone(bell, c, 1.3, s);
    const t1 = b.bone(t0, c * 1.1, 0.85, s * 1.1);
    const t2 = b.bone(t1, c, 0.4, s);
    b.tube([t0, t1, t2], [[c, 1.32, s], [c * 1.1, 0.85, s * 1.1], [c, 0.4, s], [c * 1.15, 0, s * 1.15]], [0.1, 0.08, 0.06, 0.02], { ...dome, color: i % 2 ? 0xff9ae0 : 0x9a6cff }, 7, 4);
    chains.push([t0, t1, t2]);
  }
  return {
    title: 'Медуза', kind: 'medium', rig: b.build(), size: 1.05, height: 2.2, slime: 0xff5ad0, voice: 0.9, pace: 1,
    animate(p, a) {
      const k = sin(a.t * (2.6 + a.fear * 6));
      p.sy[bell] = 1 + k * 0.1;
      p.sx[bell] = p.sz[bell] = 1 - k * 0.08;
      p.py[bell] = k * 0.14;
      p.rz[bell] = -0.22 * a.walk * (1 - a.fear) + a.fear * 0.3;
      chains.forEach((c, i) => c.forEach((q, j) => {
        p.rz[q] = sin(a.t * 2.6 + i - j * 0.9) * 0.24 - 0.12 * a.walk;
        p.rx[q] = cos(a.t * 2.1 + i * 2 - j * 0.8) * 0.2;
      }));
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.5));
    },
  };
}

/** Крот: копает ходы, огромные лапы и каска с фонариком */
function mole(): Species {
  const b = new RigBuilder();
  const fur = { color: hide(0x8a6cff, 0x4a34a0, { spots: 0xb09cff, scale: 6 }), rough: 0.75, bump: 1 };
  const pink = { color: 0xff9ab0, rough: 0.4, bump: 0.3 };
  const claw = { color: 0xfff2d0, rough: 0.25, bump: 0 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, 0, 0.8, 0);
  b.ball(body, [-0.1, 0.85, 0], [0.95, 0.78, 0.76], fur, (x) => 1 - max(0, x) * 0.14);
  const nose = b.bone(body, 0.85, 0.8, 0);
  b.ball(nose, [0.9, 0.82, 0], [0.4, 0.28, 0.3], fur);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    b.spike(nose, [1.26, 0.82, 0], [1.42, 0.82 + sin(a) * 0.3, cos(a) * 0.3], 0.06, pink);
  }
  b.ball(nose, [1.27, 0.82, 0], [0.12, 0.13, 0.13], pink, undefined, 12);
  b.ball(body, [-0.02, 1.38, 0], [0.6, 0.38, 0.56], { color: 0xffc81e, rough: 0.25, metal: 0.2, bump: 0 });
  b.add(new THREE.CylinderGeometry(0.72, 0.74, 0.07, 26).translate(0.04, 1.36, 0), body, { color: 0xffc81e, rough: 0.25, bump: 0 });
  b.bead(body, [0.56, 1.52, 0], 0.14, 0xfff6c0, 4);
  const eyes = face(b, body, 0.62, 1.14, 0.3, 0.15, 0xff5a8a, 0x6a50d0);
  const paws = sides.map((s) => {
    const a = b.bone(body, 0.35, 0.6, s * 0.66);
    b.tube([a], [[0.3, 0.6, s * 0.6], [0.7, 0.42, s * 0.92]], [0.2, 0.18], fur, 8);
    b.ball(a, [0.82, 0.38, s * 0.95], [0.3, 0.16, 0.32], pink);
    for (let k = -1.5; k <= 1.5; k++) b.spike(a, [1.0, 0.38, s * 0.95 + k * 0.15], [1.42, 0.3, s * 0.95 + k * 0.19], 0.07, claw);
    return a;
  });
  return {
    title: 'Крот', kind: 'medium', rig: b.build(), size: 1, height: 1.8, slime: 0x9a7aff, voice: 0.85, pace: 1.6,
    animate(p, a) {
      p.py[body] = abs(sin(a.stride)) * 0.1 * a.walk;
      p.rx[body] = sin(a.stride) * 0.1 * a.walk;
      p.rz[body] = a.fear * 0.35;
      p.rz[nose] = sin(a.t * 9) * 0.1;
      paws.forEach((q, i) => {
        p.ry[q] = sin(a.stride + i * PI) * 0.6 * a.walk;
        p.rz[q] = max(0, cos(a.stride + i * PI)) * 0.7 * a.walk + a.fear * 0.9;
      });
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.7));
    },
  };
}

/** Студень: желейный куб, внутри которого плавают капельки */
function cube(): Species {
  const b = new RigBuilder();
  const jellyMat = { color: hide(0x3affc8, 0x0c9c94, { low: 1.4 }), rough: 0.05, glow: 0.28, bump: 0 };
  const root = b.bone(-1, 0, 0, 0);
  const low = b.bone(root, 0, 0, 0);
  const top = b.bone(low, 0, 0.9, 0);
  const g = new THREE.BoxGeometry(1.7, 1.7, 1.7, 9, 9, 9);
  const q = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < q.count; i++) {
    v.fromBufferAttribute(q, i);
    const s = v.clone().normalize().multiplyScalar(1.12);
    v.lerp(s, 0.42);
    q.setXYZ(i, v.x, v.y + 0.9, v.z);
  }
  g.computeVertexNormals();
  b.add(g, low, jellyMat, top, (_, y) => clamp(y / 1.8, 0, 1));
  const eyes = face(b, top, 0.88, 1.22, 0.34, 0.27, 0xff5a3a, 0x24d8a8);
  grin(b, top, 1.0, 0.7, 0.4, 6);
  for (const [y, z] of [[1.75, 0.3], [1.72, -0.4], [1.78, 0]]) b.bead(top, [-0.2 + z, y, z], 0.13, 0xb8fff0, 1.4);
  return {
    title: 'Студень', kind: 'medium', rig: b.build(), size: 0.95, height: 1.9, slime: 0x2affc0, voice: 0.7, pace: 1.1,
    animate(p, a) {
      const h = sin(a.stride);
      p.sy[low] = 1 + h * 0.14 * a.walk + sin(a.t * 3) * 0.03 - a.fear * 0.08;
      p.sx[low] = p.sz[low] = 1 - h * 0.08 * a.walk;
      p.px[top] = -cos(a.stride) * 0.18 * a.walk - a.fear * 0.3 + sin(a.t * 34) * 0.04 * a.fear;
      p.pz[top] = sin(a.t * 2.4) * 0.08;
      eyes.forEach((e) => (p.sy[e] = 1 + a.fear * 0.3));
    },
  };
}

/** Жаба-великан: приземляется так, что трясётся земля */
function toad(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0x3ab84a, 0xf0e8a0, { spots: 0x1e7a46, scale: 1.8 }), rough: 0.35, bump: 0.9 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, -0.1, 0.8, 0);
  b.ball(body, [-0.1, 0.85, 0], [1.05, 0.72, 0.95], skin, (x, y) => 1 + max(0, y) * 0.08 - max(0, x) * 0.06, 30);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4;
    const r = Math.sqrt(i / 12) * 0.62;
    b.bead(body, [-0.35 + cos(a) * r, 1.42 - r * r * 0.5, sin(a) * r], 0.1 + (i % 3) * 0.03, 0xff7ae0, 1.3);
  }
  grin(b, body, 1.0, 0.86, 0.72, 0);
  const eyes = face(b, body, 0.5, 1.5, 0.46, 0.3, 0xffb01e, 0x2f9c40);
  const throat = b.bone(body, 0.72, 0.5, 0);
  b.ball(throat, [0.7, 0.5, 0], [0.36, 0.34, 0.5], { color: 0xffe88a, glow: 0.35, rough: 0.25, bump: 0 });
  const legs: number[][] = [];
  for (const s of sides) {
    const l0 = b.bone(root, -0.5, 0.7, s * 0.8);
    const l1 = b.bone(l0, 0.15, 0.95, s * 1.2);
    b.tube([l0, l1], [[-0.6, 0.65, s * 0.75], [0.15, 0.95, s * 1.18], [-0.45, 0.1, s * 1.25]], [0.34, 0.24, 0.14], skin, 9);
    for (let k = -1; k <= 1; k++) b.spike(l1, [-0.4, 0.1, s * 1.25], [0.2, 0.06, s * 1.25 + k * 0.28], 0.1, skin);
    legs.push([l0, l1]);
    const a0 = b.bone(body, 0.6, 0.5, s * 0.7);
    b.tube([a0], [[0.55, 0.5, s * 0.65], [0.85, 0.1, s * 0.85]], [0.18, 0.12], skin, 8);
    legs[legs.length - 1].push(a0);
  }
  return {
    title: 'Жаба-великан', kind: 'large', rig: b.build(), size: 1.05, height: 1.9, slime: 0x6aff3a, voice: 0.6, pace: 0.8,
    animate(p, a) {
      const up = clamp((a.air ?? 0) / 1.6, 0, 1);
      const breathe = sin(a.t * 3);
      p.sy[body] = 1 + up * 0.14 + breathe * 0.02 * (1 - up);
      p.rz[body] = up * 0.35;
      p.scale(throat, 1 + max(0, breathe) * 0.35 * (1 - up));
      legs.forEach(([l0, l1, a0]) => {
        p.rz[l0] = -up * 1.3;
        p.rz[l1] = up * 1.7;
        p.rz[a0] = up * 1.2;
      });
      const blink = max(0, sin(a.t * 0.8) - 0.96) * 25;
      eyes.forEach((e) => (p.sy[e] = clamp(1 - blink - a.fear * 0.3, 0.1, 1)));
    },
  };
}

/** Небесный скат: парит на огромных крыльях-плавниках, сзади хвост с огоньком */
function manta(): Species {
  const b = new RigBuilder();
  const skin = { color: hide(0x2a6cff, 0xbfe8ff, { spots: 0x7af0ff, scale: 1.7 }), rough: 0.2, glow: 0.12, bump: 0.3 };
  const root = b.bone(-1, 0, 0, 0);
  const body = b.bone(root, 0, 0.9, 0);
  b.ball(body, [0, 0.9, 0], [1.05, 0.36, 0.62], skin, (x) => 1 + max(0, x) * 0.1, 28);
  const eyes = face(b, body, 0.72, 1.12, 0.42, 0.2, 0xffe04a, 0x2458d8);
  grin(b, body, 1.04, 0.86, 0.36, 8);
  const wings: number[][] = [];
  for (const s of sides) {
    const w0 = b.bone(body, 0, 0.95, s * 0.45);
    const w1 = b.bone(w0, -0.05, 0.98, s * 1.15);
    const g = new THREE.SphereGeometry(1, 24, 12);
    const q = g.getAttribute('position');
    for (let i = 0; i < q.count; i++) {
      const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)];
      const k = clamp(z * 0.5 + 0.5, 0, 1); // 0 у тела, 1 на кончике
      q.setXYZ(i, x * (0.85 - k * 0.68) - k * k * 0.55, 0.95 + y * 0.16 * (1 - k * 0.7), s * (0.3 + k * 1.55));
    }
    if (s < 0) {
      const ix = g.getIndex()!;
      for (let i = 0; i < ix.count; i += 3) {
        const t = ix.getX(i);
        ix.setX(i, ix.getX(i + 1));
        ix.setX(i + 1, t);
      }
    }
    g.computeVertexNormals();
    b.add(g, w0, skin, w1, (_x, _y, z) => clamp((abs(z) - 0.7) / 0.8, 0, 1));
    for (let i = 0; i < 4; i++) b.bead(i > 1 ? w1 : w0, [0.1 - i * 0.2, 1.1 - i * 0.03, s * (0.7 + i * 0.27)], 0.075, 0x8ffcff, 3);
    b.spike(body, [0.85, 0.9, s * 0.4], [1.42, 0.72, s * 0.34], 0.12, skin, [0, 0, s * 0.08]);
    wings.push([w0, w1]);
  }
  const t0 = b.bone(body, -0.9, 0.9, 0);
  const t1 = b.bone(t0, -1.5, 0.95, 0);
  b.tube([t0, t1], [[-0.85, 0.9, 0], [-1.5, 0.95, 0], [-2.3, 1.05, 0]], [0.14, 0.08, 0.03], skin, 7);
  b.bead(t1, [-2.32, 1.06, 0], 0.17, 0xff5ad8, 4);
  return {
    title: 'Небесный скат', kind: 'large', rig: b.build(), size: 1.15, height: 1.5, slime: 0x4a9cff, voice: 0.7, pace: 0.8,
    animate(p, a) {
      const f = a.t * (2.6 + a.fear * 4);
      wings.forEach(([w0, w1], i) => {
        const s = i ? 1 : -1;
        p.rx[w0] = -s * sin(f) * 0.42;
        p.rx[w1] = -s * sin(f - 1) * 0.5;
      });
      p.py[body] = -sin(f) * 0.12;
      p.rz[body] = sin(a.t * 1.3) * 0.08 + a.fear * 0.3;
      p.ry[t0] = sin(a.t * 2) * 0.3;
      p.ry[t1] = sin(a.t * 2 - 1) * 0.5;
      eyes.forEach((e) => (p.sy[e] = 1 - a.fear * 0.5));
    },
  };
}

/** Черти: козлиные рога и копыта, свиной пятачок, хвост с кисточкой и вилы */
/** Настоящий свиной пятачок: труба, круглый диск с валиком по краю и две глубокие ноздри */
function snout(b: RigBuilder, head: number, at: V3, size: number, color: number): void {
  const tilt = 0.34;
  const [ct, st] = [cos(tilt), Math.sin(tilt)];
  const len = 0.36;
  const own = new THREE.Color(color);
  const rim = own.clone().lerp(new THREE.Color(0xffffff), 0.16);
  const hole = new THREE.Color(color).multiplyScalar(0.05);
  /** Насколько точка диска внутри ноздри, 0..1 */
  const nostril = (y: number, z: number) => {
    const q = Math.hypot((abs(z) - 0.42 - y * 0.12) / 0.23, (y - 0.02) / 0.44);
    return 1 - THREE.MathUtils.smoothstep(q, 0.62, 1);
  };
  const place = (g: THREE.BufferGeometry) => g.rotateZ(tilt).translate(...at);
  const local = (x: number, y: number, z: number): V3 => {
    const [dx, dy] = [x - at[0], y - at[1]];
    return [dx * ct + dy * st, (-dx * st + dy * ct) / size / 0.9, (z - at[2]) / size];
  };
  // Поперечные складки кожи на рыльце
  const skin = { color: (x: number, y: number, z: number) => own.clone().multiplyScalar(0.82 + 0.18 * abs(sin(local(x, y, z)[0] * 30))), rough: 0.32, bump: 0.25 };
  const front = { color: (x: number, y: number, z: number) => {
    const [, ly, lz] = local(x, y, z);
    return own.clone().lerp(rim, THREE.MathUtils.smoothstep(Math.hypot(ly, lz), 0.74, 0.9)).lerp(hole, nostril(ly, lz));
  }, rough: 0.4, bump: 0.2 };
  const tube = new THREE.CylinderGeometry(size * 0.93, size * 1.12, len, 28, 6, true).rotateZ(-PI / 2).translate(len / 2, 0, 0).scale(1, 0.9, 1);
  b.add(place(tube), head, skin);
  const R = 22;
  const A = 44;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= R; i++)
    for (let j = 0; j <= A; j++) {
      const r = i / R;
      const a = (j / A) * TAU;
      const [y, z] = [sin(a) * r, cos(a) * r];
      const bead = Math.exp(-(((r - 0.86) / 0.1) ** 2)) * 0.05 - THREE.MathUtils.smoothstep(r, 0.9, 1) * 0.09;
      pos.push(len + 0.04 + size * (bead * 2.2 - nostril(y, z) * 0.62), y * size * 0.9 * 1.05, z * size * 1.05);
      if (i < R && j < A) {
        const k = i * (A + 1) + j;
        idx.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Диск смотрит вперёд: проверяем обход по нормали в середине
  if (g.getAttribute('normal').getX(A * 3) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  b.add(place(g), head, front);
}

function devil(o: {
  title: string; kind: Species['kind']; size: number; voice: number; pace: number;
  fur: number; belly: number; skin: number; horn: number; big: number; fork: boolean; cloak?: boolean;
}): Species {
  const b = new RigBuilder();
  const fur = { color: hide(o.fur, o.belly, { spots: new THREE.Color(o.fur).multiplyScalar(0.55).getHex(), scale: 6, low: 0.7 }), rough: 0.8, bump: 1 };
  const skin = { color: hide(o.skin, o.skin, { low: 0.6 }), rough: 0.45, bump: 0.5 };
  const hoof = { color: 0x1a1418, rough: 0.25, bump: 0.2 };
  const shade = (k: number) => new THREE.Color(o.skin).multiplyScalar(k).getHex();
  const light = new THREE.Color(o.skin).lerp(new THREE.Color(0xffb070), 0.07).getHex();
  /** Косматость: у мелких короче, у главного до копыт */
  const hair = 0.2 + o.big * 0.05;
  const lush = o.kind === 'small' ? 1.5 : 2.4;
  const root = b.bone(-1, 0, 0, 0);
  const hips = b.bone(root, 0, 0.95, 0);
  const torso = b.bone(hips, 0, 1.0, 0);
  const head = b.bone(torso, 0.08, 1.72, 0);
  b.ball(hips, [0, 0.95, 0], [0.42, 0.36, 0.46], fur);
  b.ball(torso, [0.02, 1.32, 0], [0.42, 0.48, 0.5], skin, (x, y) => 1 + max(0, -y) * 0.14 + max(0, x) * max(0, -y) * 0.3);
  // Шерсть по всему телу того же цвета, что и сам чёрт, только потемнее у корней
  b.fur(torso, [0.02, 1.32, 0], [0.43, 0.5, 0.51], 210 * lush | 0, hair, shade(0.35), light);
  b.fur(hips, [0, 0.95, 0], [0.44, 0.38, 0.48], 130 * lush | 0, hair * 1.1, shade(0.3), shade(0.85), (_, y) => y < 0.6);
  // Грива на плечах
  b.fur(torso, [0, 1.66, 0], [0.34, 0.16, 0.42], 60 * lush | 0, hair * 1.5, shade(0.35), light, (x) => x < 0.75);
  // Голова, щёки и лоб
  b.ball(head, [0.1, 2.0, 0], [0.42, 0.42, 0.42], skin, (x, y) => 1 + max(0, -y) * max(0, x) * 0.3, 26);
  snout(b, head, [0.36, 1.9, 0], 0.235, o.skin);
  // На носу шерсть короткая, а сам пятачок голый: ноздри должны быть видны
  b.fur(head, [0.46, 1.95, 0], [0.24, 0.225, 0.245], 200, 0.075, shade(0.45), light, (x) => x < 0.62 && x > -0.75);
  // Лохматые щёки, загривок и лоб; морда остаётся голой
  b.fur(head, [0.1, 2.0, 0], [0.43, 0.43, 0.43], 190 * lush | 0, hair * 0.95, shade(0.4), light, (x, y, z) => x < 0.45 - max(0, y) * 0.1 || (y > 0.78 && x < 0.62) || (abs(z) > 0.72 && y < 0.1));
  // Ухмылка с клыками
  const mouth: V3[] = [[0.38, 1.74, -0.3], [0.5, 1.64, -0.15], [0.54, 1.61, 0], [0.5, 1.64, 0.15], [0.38, 1.74, 0.3]];
  b.tube([head], mouth, mouth.map(() => 0.045), { color: 0x2a0410, rough: 0.4, bump: 0 }, 6, 3);
  for (const s of sides) b.spike(head, [0.49, 1.64, s * 0.2], [0.55, 1.83, s * 0.25], 0.05, { color: 0xfffbe8, rough: 0.2, bump: 0 });
  // Козлиная бородка
  for (let i = -2; i <= 2; i++) b.spike(head, [0.4, 1.6, i * 0.07], [0.5 + abs(i) * -0.05, 1.26 + abs(i) * 0.09, i * 0.05], 0.085, fur, [0.06, 0, 0]);
  const eyes = face(b, head, 0.37, 2.2, 0.19, 0.145, 0xffd21a, o.skin);
  for (const s of sides) b.spike(head, [0.53, 2.33, s * 0.05], [0.38, 2.5, s * 0.4], 0.075, fur);
  // Рога: кольчатые, загнуты назад и в стороны, как у козла
  const k = o.big;
  const c0 = new THREE.Color(o.horn);
  const c1 = c0.clone().multiplyScalar(0.42);
  const horn = { color: (x: number, y: number) => (sin((y - x * 1.2) * 30) > 0.1 ? c0 : c1).clone(), rough: 0.35, bump: 0.2 };
  for (const s of sides) {
    const p: V3[] = [[0.12, 2.3, s * 0.2], [0.1, 2.3 + 0.42 * k, s * (0.24 + 0.12 * k)], [-0.18 * k, 2.3 + 0.68 * k, s * (0.24 + 0.26 * k)], [-0.52 * k, 2.3 + 0.62 * k, s * (0.24 + 0.36 * k)], [-0.72 * k, 2.3 + 0.36 * k, s * (0.24 + 0.4 * k)]];
    b.tube([head], p, [0.135, 0.12, 0.095, 0.06, 0.018].map((r) => r * (0.7 + 0.35 * k)), horn, 9, 6);
    // Уши торчат в стороны
    b.spike(head, [0.02, 2.12, s * 0.36], [-0.08, 2.16, s * 0.85], 0.12, skin, [0, 0.08, 0]);
  }
  const legs = sides.map((s) => {
    const l0 = b.bone(hips, 0, 0.92, s * 0.24);
    const l1 = b.bone(l0, -0.2, 0.42, s * 0.28);
    b.tube([l0, l1], [[0, 0.95, s * 0.22], [0.24, 0.66, s * 0.27], [-0.2, 0.42, s * 0.28], [0, 0.1, s * 0.28]], [0.25, 0.19, 0.11, 0.09], fur, 9);
    b.fur(l0, [0.12, 0.8, s * 0.26], [0.25, 0.26, 0.2], 46 * lush | 0, hair, shade(0.3), shade(0.85));
    b.fur(l1, [-0.1, 0.34, s * 0.28], [0.15, 0.24, 0.13], 40 * lush | 0, hair * 0.95, shade(0.3), shade(0.8));
    // Копыто с раздвоением
    for (const q of sides) b.ball(l1, [0.07, 0.07, s * 0.28 + q * 0.055], [0.15, 0.09, 0.06], hoof, undefined, 10);
    return [l0, l1];
  });
  const arms = sides.map((s) => {
    const a0 = b.bone(torso, 0.04, 1.56, s * 0.46);
    const a1 = b.bone(a0, 0.24, 1.18, s * 0.72);
    b.tube([a0, a1], [[0.02, 1.58, s * 0.42], [0.24, 1.18, s * 0.72], [0.62, 1.22, s * 0.62]], [0.14, 0.11, 0.09], skin, 8);
    b.ball(a1, [0.68, 1.22, s * 0.61], [0.12, 0.11, 0.11], skin, undefined, 12);
    b.fur(a0, [0.12, 1.38, s * 0.57], [0.17, 0.25, 0.17], 40 * lush | 0, hair * 0.85, shade(0.35), light);
    b.fur(a1, [0.42, 1.2, s * 0.67], [0.22, 0.12, 0.12], 34 * lush | 0, hair * 0.8, shade(0.35), light);
    for (let i = -1; i <= 1; i++) b.spike(a1, [0.74, 1.24 + i * 0.06, s * 0.6], [0.92, 1.2 + i * 0.09, s * 0.56], 0.035, hoof);
    return [a0, a1];
  });
  if (o.fork) {
    // Вилы в правой лапе
    const metal = { color: 0xd8e0ee, rough: 0.2, metal: 0.75, glow: 0.12, bump: 0 };
    const a1 = arms[1][1];
    b.tube([a1], [[0.68, 0.25, 0.62], [0.68, 2.35, 0.62]], [0.045, 0.045], { color: 0x7a4a20, rough: 0.7 }, 7, 2);
    b.tube([a1], [[0.68, 2.3, 0.3], [0.68, 2.3, 0.94]], [0.045, 0.045], metal, 7, 2);
    for (const z of [0.3, 0.62, 0.94]) {
      b.spike(a1, [0.68, 2.28, z], [0.68, 2.95, z], 0.055, metal);
      if (z !== 0.62) b.spike(a1, [0.68, 2.92, z], [0.68, 2.72, z + (z < 0.62 ? -0.13 : 0.13)], 0.04, metal);
    }
  }
  if (o.cloak) {
    const g = new THREE.CylinderGeometry(0.42, 1.0, 1.35, 22, 5, true, PI * 0.6, PI * 0.8);
    g.rotateY(PI / 2).translate(-0.08, 1.02, 0);
    b.add(g, torso, { color: 0xb8102a, rough: 0.6, bump: 0.4, glow: 0.12 });
    const back = g.clone();
    const ix = back.getIndex()!;
    for (let i = 0; i < ix.count; i += 3) {
      const t = ix.getX(i);
      ix.setX(i, ix.getX(i + 1));
      ix.setX(i + 1, t);
    }
    back.computeVertexNormals();
    b.add(back, torso, { color: 0x3a0612, rough: 0.7, bump: 0.4 });
    b.bead(torso, [0.42, 1.62, 0], 0.09, 0xffd23a, 2);
  }
  const t0 = b.bone(hips, -0.36, 0.98, 0);
  const t1 = b.bone(t0, -0.85, 0.72, 0);
  const t2 = b.bone(t1, -1.25, 1.1, 0);
  b.tube([t0, t1, t2], [[-0.3, 1.0, 0], [-0.85, 0.72, 0], [-1.25, 1.1, 0], [-1.3, 1.55, 0]], [0.09, 0.07, 0.05, 0.04], skin, 7);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    b.spike(t2, [-1.3, 1.5, 0], [-1.3 + cos(a) * 0.17, 1.98, sin(a) * 0.17], 0.09, fur, [cos(a) * 0.12, 0, sin(a) * 0.12]);
  }
  return {
    title: o.title, kind: o.kind, rig: b.build(), size: o.size, height: 2.3 + 0.7 * k, slime: 0xff3a1e, voice: o.voice, pace: o.pace,
    animate(p, a) {
      const w = a.walk;
      const step = sin(a.stride);
      p.py[hips] = abs(cos(a.stride)) * 0.09 * w - a.fear * 0.08 * (1 - w);
      p.rz[torso] = -0.12 * w + sin(a.t * 2) * 0.03 + a.fear * 0.22 * (1 - a.panic) - a.panic * 0.25;
      p.ry[torso] = step * 0.16 * w;
      p.rz[head] = sin(a.t * 1.7) * 0.05 - a.near * 0.1 + a.fear * 0.15;
      p.ry[head] = sin(a.t * 1.1) * 0.22 * (1 - a.fear);
      p.rx[head] = sin(a.t * 0.8) * 0.08 + sin(a.t * 36) * 0.04 * a.fear;
      legs.forEach(([l0, l1], i) => {
        const ph = a.stride + i * PI;
        p.rz[l0] = sin(ph) * 0.62 * w;
        p.rz[l1] = -max(0, cos(ph)) * 0.75 * w;
      });
      arms.forEach(([a0, a1], i) => {
        const s = i ? 1 : -1;
        // Пугается - закрывает глаза свободной лапой, рядом с человеком замахивается вилами
        p.rz[a0] = -sin(a.stride + i * PI) * 0.4 * w + a.fear * (i && o.fork ? 0.3 : 1.7) + a.near * (i ? 0.5 + sin(a.t * 9) * 0.35 : 0.6);
        p.rx[a0] = -s * (0.1 + a.panic * 0.6);
        p.rz[a1] = a.fear * (i && o.fork ? 0 : 0.7) + sin(a.t * 2.3 + i) * 0.08;
      });
      p.ry[t0] = sin(a.t * 2.6) * 0.4;
      p.ry[t1] = sin(a.t * 2.6 - 0.8) * 0.4;
      p.rz[t1] = sin(a.t * 1.9) * 0.2 + a.fear * 0.5;
      p.ry[t2] = sin(a.t * 2.6 - 1.6) * 0.5;
      const blink = max(0, sin(a.t * 0.9) - 0.97) * 33;
      eyes.forEach((e) => (p.sy[e] = clamp(1 - blink - a.fear * 0.55, 0.12, 1)));
    },
  };
}

const imp = () => devil({ title: 'Чертёнок', kind: 'small', size: 0.98, voice: 1.6, pace: 1.7, fur: 0xa8241a, belly: 0x5a120e, skin: 0xf0402c, horn: 0xf0dca8, big: 0.62, fork: false });
const chort = () => devil({ title: 'Чёрт', kind: 'medium', size: 0.86, voice: 0.95, pace: 1.6, fur: 0x5e2417, belly: 0x2c0f0a, skin: 0xa8442a, horn: 0xe0c890, big: 0.95, fork: true });
const chief = () => devil({ title: 'Главный чёрт', kind: 'large', size: 0.86, voice: 0.55, pace: 1.3, fur: 0x7a1010, belly: 0x380808, skin: 0xc41c1c, horn: 0xd8b868, big: 1.35, fork: true, cloak: true });

export const createMore = () => ({
  small: [hopper(), bat(), bomb(), ghost(), droplet(), imp()],
  medium: [roller(), jelly(), mole(), cube(), chort()],
  large: [toad(), manta(), chief()],
});

/** Предметы площадки: бочка, камень, кристалл и спутник-фонарик */
export function createThings(): Rig[] {
  const barrel = new RigBuilder();
  let r = barrel.bone(-1, 0, 0, 0);
  barrel.add(new THREE.LatheGeometry([[0.01, 0], [0.5, 0], [0.56, 0.5], [0.56, 0.8], [0.5, 1.3], [0.01, 1.3]].map(([x, y]) => new THREE.Vector2(x, y)), 26), r, { color: 0xff3a24, rough: 0.3, metal: 0.2, bump: 0.2 });
  for (const y of [0.22, 1.08]) barrel.add(new THREE.TorusGeometry(0.55, 0.06, 8, 28).rotateX(PI / 2).translate(0, y, 0), r, { color: 0xffd23a, glow: 0.9, bump: 0 });
  barrel.add(new THREE.CylinderGeometry(0.575, 0.575, 0.32, 26, 1, true).translate(0, 0.65, 0), r, { color: (x, _y, z) => new THREE.Color(sin(Math.atan2(z, x) * 8) > 0 ? 0xffd23a : 0x181a20), glow: 0.4, bump: 0 });
  barrel.bead(r, [0, 1.36, 0], 0.13, 0xff6a2a, 4);

  const rock = new RigBuilder();
  r = rock.bone(-1, 0, 0, 0);
  rock.ball(r, [0, 0.55, 0], [0.7, 0.6, 0.65], { color: hide(0xc8d0e0, 0x707a90, { spots: 0x8a94ac, scale: 3 }), rough: 0.8, bump: 1 }, (x, y, z) => 1 + sin(x * 7 + 1) * sin(y * 5) * 0.1 + sin(z * 6) * 0.07);
  rock.add(new THREE.TorusGeometry(0.72, 0.045, 6, 30).rotateX(1.35).translate(0, 0.55, 0), r, { color: 0x6affff, glow: 1.6, bump: 0 });

  const gem = new RigBuilder();
  r = gem.bone(-1, 0, 0, 0);
  gem.add(new THREE.OctahedronGeometry(0.6).scale(0.8, 1.35, 0.8), r, { color: 0x4ae8ff, glow: 0.9, rough: 0.05, bump: 0 });
  for (let i = 0; i < 3; i++) gem.add(new THREE.OctahedronGeometry(0.22).scale(0.7, 1.5, 0.7).translate(cos(i * 2.1) * 0.75, -0.25, sin(i * 2.1) * 0.75), r, { color: 0xff7af0, glow: 1.2, rough: 0.05, bump: 0 });

  const drone = new RigBuilder();
  r = drone.bone(-1, 0, 0, 0);
  drone.ball(r, [0, 0, 0], [0.36, 0.3, 0.36], { color: 0xf0f4ff, rough: 0.2, metal: 0.3, bump: 0 });
  drone.add(new THREE.TorusGeometry(0.55, 0.06, 8, 28).rotateX(PI / 2), r, { color: 0xffa02a, rough: 0.3, bump: 0 });
  drone.bead(r, [0, -0.28, 0], 0.17, 0xfff0b0, 6);
  drone.bead(r, [0.3, 0.06, 0], 0.13, 0x3ae0ff, 4);
  return [barrel.build(), rock.build(), gem.build(), drone.build()];
}

/** Шапки в том же порядке, что в meta.ts, без пункта «без шапки». Начало координат - макушка шлема */
export function createHats(): Rig[] {
  const make = (f: (b: RigBuilder, r: number) => void): Rig => {
    const b = new RigBuilder();
    f(b, b.bone(-1, 0, 0, 0));
    return b.build();
  };
  const plain = (color: number, glow = 0.1) => ({ color, glow, rough: 0.45, bump: 0 });
  return [
    make((b, r) => {
      b.add(new THREE.ConeGeometry(0.24, 0.62, 24, 8).translate(0, 0.28, 0), r, { color: (_x, y) => new THREE.Color(sin(y * 30) > 0 ? 0xff4ab0 : 0xffe04a), glow: 0.3, rough: 0.4, bump: 0 });
      b.ball(r, [0, 0.62, 0], [0.1, 0.1, 0.1], plain(0x4affff, 1), (x, y, z) => 1 + sin(x * 20) * sin(y * 20) * sin(z * 20) * 0.2);
    }),
    make((b, r) => {
      for (const s of sides) {
        b.spike(r, [0, -0.1, s * 0.2], [0.02, 0.42, s * 0.34], 0.17, plain(0x3a3448));
        b.spike(r, [0.05, -0.06, s * 0.21], [0.07, 0.32, s * 0.32], 0.1, plain(0xff8ab8, 0.3));
      }
    }),
    make((b, r) => {
      b.add(new THREE.SphereGeometry(0.3, 24, 10, 0, TAU, 0, 1.3).scale(1, 0.55, 1).translate(0, -0.05, 0), r, { color: (x, _y, z) => new THREE.Color([0xff3a3a, 0xffe04a, 0x3a9aff][Math.floor(((Math.atan2(z, x) / TAU + 1) * 6) % 3)]), rough: 0.4, bump: 0 });
      b.add(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8).translate(0, 0.18, 0), r, plain(0xffffff));
      const p = b.bone(r, 0, 0.28, 0);
      for (const s of sides) b.ball(p, [s * 0.2, 0.28, 0], [0.2, 0.015, 0.06], plain(s > 0 ? 0xff3a3a : 0xffe04a, 0.4), undefined, 12);
    }),
    make((b, r) => {
      b.add(new THREE.CylinderGeometry(0.42, 0.42, 0.035, 30).translate(0, -0.02, 0), r, plain(0x1c1a28));
      b.add(new THREE.CylinderGeometry(0.29, 0.25, 0.42, 28).translate(0, 0.2, 0), r, plain(0x1c1a28));
      b.add(new THREE.CylinderGeometry(0.262, 0.257, 0.09, 28).translate(0, 0.05, 0), r, plain(0xff2a5a, 0.5));
    }),
    make((b, r) => {
      const horn = { color: (_x: number, y: number) => new THREE.Color(sin(y * 60) > 0 ? 0xf0dca8 : 0x8a6a40), rough: 0.35, bump: 0.2 };
      for (const s of sides) b.tube([r], [[0, -0.08, s * 0.2], [-0.02, 0.16, s * 0.3], [-0.14, 0.32, s * 0.38], [-0.32, 0.32, s * 0.42]], [0.085, 0.07, 0.045, 0.012], horn, 8, 5);
    }),
    make((b, r) => {
      const gold = { color: 0xffb020, metal: 0.85, rough: 0.2, glow: 0.35, bump: 0 };
      b.add(new THREE.CylinderGeometry(0.27, 0.25, 0.13, 30, 1, true).translate(0, 0.02, 0), r, gold);
      b.add(new THREE.TorusGeometry(0.26, 0.035, 8, 30).rotateX(PI / 2).translate(0, -0.04, 0), r, gold);
      for (let i = 0; i < 7; i++) {
        const q = (i / 7) * TAU;
        b.spike(r, [cos(q) * 0.265, 0.05, sin(q) * 0.265], [cos(q) * 0.31, 0.3, sin(q) * 0.31], 0.06, gold);
        b.bead(r, [cos(q) * 0.31, 0.32, sin(q) * 0.31], 0.04, i % 2 ? 0xff3050 : 0x3ae0ff, 3);
      }
    }),
  ];
}
