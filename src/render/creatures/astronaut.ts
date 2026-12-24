import * as THREE from 'three';
import { noise3 } from '../noise';
import { type Pose, type Rig, RigBuilder, type V3 } from './rig';

/** Астронавт в скафандре с фонарём. Рост около 2 единиц, стоит в начале координат */
export function createAstronaut(look = { cloth: 0xdfe3ea, trim: 0xe8641e, visor: 0xffb648 }, gear: 'torch' | 'fire' | 'gas' | 'hammer' = 'torch'): {
  rig: Rig;
  /** legs - насколько ноги отстали от корпуса, step - фаза переступания */
  animate(p: Pose, t: number, legs: number, step: number, fall: number, joy?: number): void;
} {
  const b = new RigBuilder();
  const cloth = {
    color: (x: number, y: number, z: number) =>
      new THREE.Color(look.cloth).multiplyScalar(0.72 + noise3(x * 6, y * 6, z * 6) * 0.3 - Math.max(0, 0.45 - y) * 0.5),
    rough: 0.75, bump: 0.7,
  };
  const joint = { color: 0x5c6470, rough: 0.6, bump: 0.3 };
  const orange = { color: look.trim, rough: 0.5, bump: 0.2 };
  const metal = { color: 0xb8c0cc, rough: 0.3, metal: 0.8, bump: 0 };
  const dark = { color: 0x23272f, rough: 0.45, metal: 0.3, bump: 0.2 };

  const body = b.bone(-1, 0, 0, 0);
  const hips = b.bone(body, 0, 0.85, 0);
  const torso = b.bone(body, 0, 0.9, 0);
  const head = b.bone(torso, 0, 1.52, 0);

  b.ball(hips, [0, 0.84, 0], [0.27, 0.2, 0.3], cloth);
  b.ball(torso, [0, 1.18, 0], [0.32, 0.38, 0.38], cloth, (_, y) => 1 + Math.max(0, y) * 0.08);
  const ring = (bone: number, y: number, r: number, tube: number, skin: typeof metal, x = 0) => {
    const g = new THREE.TorusGeometry(r, tube, 10, 28);
    g.rotateX(Math.PI / 2).translate(x, y, 0);
    b.add(g, bone, skin);
  };
  ring(torso, 0.92, 0.29, 0.045, metal);
  ring(torso, 1.5, 0.24, 0.05, metal);

  // Шлем с золотым стеклом
  b.ball(head, [0, 1.8, 0], [0.36, 0.37, 0.36], { color: 0xeef1f6, rough: 0.28, bump: 0 }, undefined, 30);
  b.ball(head, [0.11, 1.8, 0], [0.29, 0.25, 0.3], { color: look.visor, rough: 0.05, metal: 1, bump: 0 }, undefined, 30);
  const visor = new THREE.TorusGeometry(0.27, 0.035, 10, 32);
  visor.rotateY(Math.PI / 2).scale(1, 0.92, 1.05).translate(0.2, 1.8, 0);
  b.add(visor, head, metal);
  for (const s of [-1, 1]) {
    const lamp = new THREE.CylinderGeometry(0.06, 0.07, 0.16, 12).rotateZ(Math.PI / 2).translate(0.08, 1.98, s * 0.31);
    b.add(lamp, head, dark);
    b.bead(head, [0.17, 1.98, s * 0.31], 0.045, 0xbfe4ff, 2.4);
  }
  b.tube([head], [[-0.1, 2.12, 0.2], [-0.12, 2.42, 0.22]], [0.015, 0.012], dark, 5);
  b.bead(head, [-0.12, 2.44, 0.22], 0.035, 0xff3a2a, 4);

  // Ранец жизнеобеспечения
  const box = (bone: number, c: V3, s: V3, skin: typeof metal | typeof cloth) => {
    const g = new THREE.BoxGeometry(s[0], s[1], s[2], 2, 2, 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      // Чуть скругляем углы
      const x = p.getX(i) / s[0], y = p.getY(i) / s[1], z = p.getZ(i) / s[2];
      const k = 1 - 0.1 * Math.max(0, Math.abs(x) + Math.abs(y) + Math.abs(z) - 1);
      p.setXYZ(i, c[0] + p.getX(i) * k, c[1] + p.getY(i) * k, c[2] + p.getZ(i) * k);
    }
    g.computeVertexNormals();
    b.add(g, bone, skin);
  };
  box(torso, [-0.42, 1.3, 0], [0.32, 0.82, 0.64], { color: 0xc9ced8, rough: 0.5, metal: 0.15, bump: 0.3 });
  box(torso, [-0.6, 1.46, 0], [0.08, 0.3, 0.44], orange as typeof metal);
  for (const s of [-1, 1]) {
    b.tube([torso], [[-0.58, 0.98, s * 0.2], [-0.58, 1.2, s * 0.2]], [0.09, 0.09], metal, 10, 2);
    b.tube([torso], [[-0.3, 1.62, s * 0.24], [-0.02, 1.62, s * 0.36], [0.24, 1.4, s * 0.22]], [0.035, 0.035, 0.035], dark, 7);
    b.bead(torso, [-0.64, 1.62, s * 0.16], 0.03, s > 0 ? 0x5affa0 : 0xff5a3a, 3);
  }
  // Пульт на груди
  box(torso, [0.3, 1.2, 0], [0.12, 0.2, 0.3], dark);
  [0x5affa0, 0xffc040, 0x58c8ff].forEach((c, i) => b.bead(torso, [0.37, 1.24, (i - 1) * 0.085], 0.024, c, 3));

  const legs: number[][] = [];
  for (const s of [-1, 1]) {
    const l0 = b.bone(body, 0, 0.8, s * 0.16);
    const l1 = b.bone(l0, 0.02, 0.46, s * 0.2);
    b.tube([l0, l1], [[0, 0.82, s * 0.16], [0.03, 0.46, s * 0.2], [0, 0.14, s * 0.21]], [0.17, 0.145, 0.13], cloth, 12);
    const knee = new THREE.TorusGeometry(0.14, 0.035, 8, 20).rotateX(Math.PI / 2).translate(0.03, 0.47, s * 0.2);
    b.add(knee, l1, joint);
    b.ball(l1, [0.06, 0.09, s * 0.21], [0.22, 0.12, 0.14], { color: 0x8a919e, rough: 0.7, bump: 0.5 });
    b.ball(l1, [0.06, 0.03, s * 0.21], [0.24, 0.05, 0.155], dark);
    const band = new THREE.TorusGeometry(0.165, 0.028, 8, 20).rotateX(Math.PI / 2).translate(0.01, 0.66, s * 0.18);
    b.add(band, l0, orange);
    legs.push([l0, l1]);
  }
  // Правая рука держит фонарь у плеча, левая поддерживает
  const arms: number[][] = [];
  const reach: [number, V3[]][] = [
    [1, [[0, 1.42, 0.36], [0.2, 1.12, 0.5], [0.52, 1.34, 0.16]]],
    [-1, [[0, 1.42, -0.36], [0.24, 1.1, -0.42], [0.58, 1.24, -0.02]]],
  ];
  for (const [, p] of reach) {
    const a0 = b.bone(torso, ...p[0]);
    const a1 = b.bone(a0, ...p[1]);
    b.tube([a0, a1], p, [0.135, 0.115, 0.1], cloth, 11);
    b.ball(a1, p[2], [0.11, 0.1, 0.1], joint, undefined, 12);
    b.ball(a0, [p[0][0], p[0][1], p[0][2] * 1.02], [0.17, 0.17, 0.15], cloth, undefined, 14);
    arms.push([a0, a1]);
  }
  const torch = b.bone(torso, 0.55, 1.33, 0.07);
  if (gear === 'fire') {
    // Огнемёт: ствол с горелкой и два красных баллона за спиной
    for (const s of [-1, 1]) b.tube([torso], [[-0.72, 0.95, s * 0.17], [-0.72, 1.65, s * 0.17]], [0.15, 0.15], { color: 0xff3a1e, rough: 0.25, metal: 0.4, bump: 0 }, 14, 2);
    b.tube([torch], [[0.3, 1.36, 0.07], [1.35, 1.36, 0.07]], [0.075, 0.06], metal, 12, 2);
    b.add(new THREE.CylinderGeometry(0.13, 0.08, 0.2, 16).rotateZ(Math.PI / 2).translate(1.38, 1.36, 0.07), torch, dark);
    b.bead(torch, [1.5, 1.36, 0.07], 0.06, 0xff8a1e, 6);
    b.tube([torso, torch], [[-0.6, 1.1, 0.3], [0, 0.95, 0.45], [0.4, 1.28, 0.1]], [0.035, 0.035, 0.035], dark, 6);
  } else if (gear === 'gas') {
    // Распылитель, баллон с газом и противогаз
    b.tube([torso], [[-0.74, 0.95, 0], [-0.74, 1.72, 0]], [0.24, 0.24], { color: 0x5ad82a, rough: 0.25, metal: 0.3, bump: 0 }, 16, 2);
    b.bead(torso, [-0.74, 1.98, 0], 0.08, 0xc8ff3a, 3);
    b.tube([torch], [[0.35, 1.36, 0.07], [0.95, 1.4, 0.07], [1.25, 1.52, 0.07]], [0.1, 0.13, 0.2], metal, 14, 3);
    b.ball(torch, [1.27, 1.54, 0.07], [0.12, 0.15, 0.15], { color: 0x9aff2a, glow: 1.5, bump: 0 }, undefined, 12);
    for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 16).rotateZ(Math.PI / 2 - 0.3).translate(0.36, 1.62, s * 0.17), head, dark);
  } else if (gear === 'hammer') {
    b.tube([torch], [[0.2, 1.0, 0.07], [1.15, 1.95, 0.07]], [0.05, 0.05], { color: 0x8a5a2a, rough: 0.6, bump: 0.3 }, 9, 2);
    b.add(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 22).rotateX(Math.PI / 2).translate(1.2, 2.0, 0.07), torch, { color: 0x4a7aff, rough: 0.25, metal: 0.4, bump: 0 });
    for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.33, 0.33, 0.1, 22).rotateX(Math.PI / 2).translate(1.2, 2.0, 0.07 + s * 0.38), torch, { color: 0xffd23a, rough: 0.2, glow: 0.4, bump: 0 });
  }
  const cyl = (r0: number, r1: number, len: number, x: number, skin: typeof metal) =>
    b.add(new THREE.CylinderGeometry(r1, r0, len, 18).rotateZ(-Math.PI / 2).translate(x, 1.36, 0.07), torch, skin);
  if (gear === 'torch') {
    cyl(0.07, 0.07, 0.5, 0.52, dark);
    cyl(0.08, 0.15, 0.16, 0.82, metal);
    cyl(0.15, 0.15, 0.06, 0.92, orange as typeof metal);
    b.add(new THREE.CircleGeometry(0.135, 20).rotateY(Math.PI / 2).translate(0.955, 1.36, 0.07), torch, { color: 0xffe2ac, glow: 9, rough: 0.3, bump: 0 });
  }

  return {
    rig: b.build(),
    animate(p, t, lag, step, fall, joy = 0) {
      const breathe = Math.sin(t * 1.9);
      p.py[torso] = breathe * 0.012;
      p.rz[torso] = -0.04 + breathe * 0.01 + fall * 0.5;
      p.rz[head] = Math.sin(t * 0.8) * 0.03 + fall * 0.35;
      p.ry[hips] = lag * 0.6;
      p.rz[body] = fall * 0.75; // при поражении заваливается назад
      p.py[body] = -fall * 0.05;
      legs.forEach(([l0, l1], i) => {
        const up = Math.max(0, Math.sin(step + i * Math.PI));
        p.ry[l0] = lag;
        p.rz[l0] = up * 0.55 + (i ? -0.08 : 0.1) - fall * 0.7;
        p.rz[l1] = -up * 0.8 - 0.05;
      });
      arms.forEach(([a0], i) => (p.rz[a0] = breathe * 0.015 + fall * (i ? 1.6 : 1.2)));
      p.rz[torch] = fall * 0.9;
      if (joy > 0) {
        // Победный танец: прыжки, руки вверх, покачивание бёдрами
        const hop = Math.abs(Math.sin(t * 6));
        p.py[body] = hop * 0.42 * joy;
        p.rx[body] = Math.sin(t * 6) * 0.14 * joy;
        p.ry[torso] = Math.sin(t * 3) * 0.35 * joy;
        p.rz[head] += Math.sin(t * 12) * 0.1 * joy;
        arms.forEach(([a0, a1], i) => {
          p.rz[a0] = (1.9 + Math.sin(t * 12 + i * 2) * 0.35) * joy;
          p.rx[a0] = (i ? 1 : -1) * 0.35 * joy;
          p.rz[a1] = 0.5 * joy;
        });
        p.rz[torch] = 1.4 * joy;
        p.py[torch] = 0.5 * joy;
        legs.forEach(([l0, l1], i) => {
          const up = Math.max(0, Math.sin(t * 6 + i * Math.PI));
          p.rz[l0] = up * 0.7 * joy;
          p.rz[l1] = -up * 1.0 * joy;
        });
      }
    },
  };
}
