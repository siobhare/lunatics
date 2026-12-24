import * as THREE from 'three';
import type { Shot } from './render/view';
import { type Ally, World } from './sim/world';
import { craterExit } from './sim/spawner';
import { clamp, lerp } from './sim/math';

/**
 * Заставка: лунатики лезут из нор, огнемётчик жарит их, бочки взрываются,
 * и камера передаёт фонарь игроку. Это обычный мир игры, которым управляет сценарий.
 */
export class Opening {
  readonly world = new World(null, { invulnerable: true, seed: 5 });
  time = 0;
  readonly seconds = 12.2;
  private readonly todo: [number, () => void][];
  private readonly home: { x: number; z: number };
  readonly shot: Shot = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 40 };

  constructor(say: (text: string) => void) {
    const w = this.world;
    // Нора напротив камеры: за ней горизонт и Земля
    const craters = [...w.craters].sort((a, b) => a.nz - b.nz).slice(0, 5);
    this.home = craterExit(craters[0], 0.9);
    const out = (i: number, kind: 'small' | 'medium' | 'large', species: number) => {
      const p = craterExit(craters[i], 1.2);
      const m = w.addMonster(kind, p.x, p.z);
      Object.assign(m, { species, trait: 'walk', prevX: p.x, prevZ: p.z, cunning: 0, attackMaxSpeed: kind === 'large' ? 1.1 : 1.5 });
    };
    w.aim = w.prevAim = w.targetAim = Math.PI / 2;
    this.todo = [
      [0, () => (say('Ночью из лунных нор вылезают лунатики…'), out(0, 'medium', 7), out(1, 'small', 8))],
      [0.6, () => (out(2, 'small', 8), out(3, 'large', 3))],
      [1.6, () => (out(4, 'small', 2), out(1, 'small', 5))],
      [2.6, () => out(2, 'small', 1)],
      [3.4, () => {
        say('Они боятся огня…');
        const a: Ally = { id: 900, kind: 'fire', x: 2.5, z: this.home.z * 0.42, y: 7, heading: -Math.PI / 2, left: 6, clock: 0.4, walking: 0, active: false };
        w.allies.push(a);
      }],
      [7.1, () => (say('…взрывов…'), w.boom(-2, this.home.z * 0.55, 5))],
      [7.45, () => (w.boom(3.5, this.home.z * 0.7, 5), this.burst())],
      [7.9, () => (w.boom(0, this.home.z * 0.8, 6), this.burst())],
      [9.5, () => (say('…и света. А фонарик сегодня у вас!'), (w.targetAim = -Math.PI / 2))],
    ];
  }

  private burst(): void {
    for (const m of this.world.monsters) if (m.emergeLeft === 0) m.fuse = Math.min(m.fuse, Math.random() * 0.35);
  }

  get done(): boolean {
    return this.time >= this.seconds;
  }

  update(dt: number): void {
    this.time += dt;
    while (this.todo.length && this.todo[0][0] <= this.time) this.todo.shift()![1]();
    const t = this.time;
    const { pos, look } = this.shot;
    const h = this.home;
    if (t < 3.4) {
      // У самой норы, камера пятится
      const k = t / 3.4;
      pos.set(h.x + 2.2 - k * 0.8, lerp(0.8, 1.5, k), h.z + lerp(3, 6.2, k));
      look.set(h.x, lerp(1.2, 1.9, k), h.z);
      this.shot.fov = 46;
    } else if (t < 7) {
      const k = (t - 3.4) / 3.6;
      pos.set(lerp(9.5, 7.5, k), 2.3, h.z * 0.42 + lerp(5.5, 3.5, k));
      look.set(lerp(1, -0.5, k), 1.5, h.z * 0.55);
      this.shot.fov = 44;
    } else if (t < 9.5) {
      const k = clamp((t - 7) / 2.5, 0, 1);
      pos.set(-3, lerp(4.6, 6, k), lerp(4.5, 7, k));
      look.set(0, 1, h.z * 0.6);
      this.shot.fov = lerp(50, 44, k);
    } else {
      // Облёт астронавта: он разворачивается с фонариком к полю боя
      const k = clamp((t - 9.5) / 2.7, 0, 1);
      const e = k * k * (3 - 2 * k);
      const a = lerp(-0.6, Math.PI / 2, e);
      const d = lerp(5, 10, e);
      pos.set(Math.cos(a) * d, lerp(1.8, 5, e), Math.sin(a) * d);
      look.set(0, 1.6, lerp(0, -2, e));
      this.shot.fov = 44;
    }
  }
}
