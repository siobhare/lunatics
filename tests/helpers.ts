import { CONFIG, type MonsterKind } from '../src/config';
import type { Monster } from '../src/sim/monster';
import { STEP, World } from '../src/sim/world';

export const KINDS: MonsterKind[] = ['small', 'medium', 'large'];

/** Пустая площадка без появления монстров */
export function emptyWorld(invulnerable = true): World {
  return new World(null, { invulnerable });
}

/** Ставит монстра с точными параметрами класса, без случайного разброса */
export function place(world: World, kind: MonsterKind, x: number, z: number): Monster {
  const m = world.addMonster(kind, x, z, true);
  const p = CONFIG.monsters[kind];
  m.radius = p.radius;
  m.mass = p.mass;
  m.attackAccel = p.attackAccel;
  m.attackMaxSpeed = p.attackMaxSpeed;
  m.fleeAccel = p.fleeAccel;
  m.fleeMaxSpeed = p.fleeMaxSpeed;
  m.popSpeed = p.popSpeed;
  return m;
}

/** Мгновенно направить луч под углом (в градусах) */
export function aimAt(world: World, degrees: number): void {
  world.aim = world.targetAim = (degrees * Math.PI) / 180;
}

export function run(world: World, seconds: number, each?: () => boolean | void): number {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    world.step();
    if (each?.() === true) return (i + 1) * STEP;
  }
  return seconds;
}

/** Скорость прочь от человека: плюс - убегает, минус - наступает */
export function outward(m: Monster): number {
  const d = Math.hypot(m.x, m.z);
  return (m.vx * m.x + m.vz * m.z) / d;
}
