import * as THREE from 'three';
import { type Globe, R } from './moon';
import { add, cross, dot, type V, unit } from './vec';

/** Матрица места на планете: X вдоль d, Y вверх */
export function placeAt(n: V, d: V, h: number, out = new THREE.Matrix4()): THREE.Matrix4 {
  const z = cross(d, n);
  return out.set(d.x, n.x, z.x, n.x * h, d.y, n.y, z.y, n.y * h, d.z, n.z, z.z, n.z * h, 0, 0, 0, 1);
}

/** То же, но существо наклоняется вместе со склоном: lean 0 - стоит столбом, 1 - точно по грунту */
export function placeOn(globe: Globe, n: V, d: V, h: number, lean = 0.75, floor = globe.relief(n)): THREE.Matrix4 {
  const up = unit(add(n, globe.slope(n), -lean));
  const f = unit(add(d, up, -dot(d, up)));
  const z = cross(f, up);
  const r = R + floor + h;
  return new THREE.Matrix4().set(f.x, up.x, z.x, n.x * r, f.y, up.y, z.y, n.y * r, f.z, up.z, z.z, n.z * r, 0, 0, 0, 1);
}
