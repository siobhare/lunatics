import { CONFIG } from '../config';

/** Площадка - настоящий круг: камера вращается, поэтому вытягивать её под один ракурс нельзя */
export const STRETCH = 1;
export const RX = CONFIG.arena.radius;
export const RZ = CONFIG.arena.radius;

export const worldAngle = (a: number) => a;
export const angleScale = (_: number) => 1;

/** Расстояние от стены наружу; внутри отрицательное */
export function outside(x: number, z: number): number {
  return Math.hypot(x, z) - CONFIG.arena.radius;
}
