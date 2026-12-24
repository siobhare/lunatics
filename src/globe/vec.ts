/** Точки и направления на шаре. Точка планеты - единичный вектор от её центра */
export interface V {
  x: number;
  y: number;
  z: number;
}
export const v3 = (x = 0, y = 0, z = 0): V => ({ x, y, z });
export const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: V) => Math.sqrt(dot(a, a));
export const add = (a: V, b: V, k = 1): V => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
export const mul = (a: V, k: number): V => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export function unit(a: V): V {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : v3(1, 0, 0);
}
/** Убирает из вектора часть, направленную вверх: остаётся касательная к планете */
export const flat = (a: V, n: V): V => add(a, n, -dot(a, n));
/** Угол между двумя точками планеты, радианы */
export const angle = (a: V, b: V) => Math.atan2(len(cross(a, b)), dot(a, b));
/** Куда идти из a, чтобы кратчайшим путём попасть в b */
export function toward(a: V, b: V): V {
  const t = flat(b, a);
  return len(t) > 1e-6 ? unit(t) : anyTangent(a);
}
export function anyTangent(n: V): V {
  return unit(flat(Math.abs(n.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0), n));
}
/**
 * Идёт из n по прямой (по дуге большого круга) вдоль d на угол a. Все касательные
 * из carry поворачиваются вместе с ходьбой: «вперёд» остаётся «вперёд» и за полюсом.
 */
export function walk(n: V, d: V, a: number, carry: V[] = []): V {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const side = cross(n, d);
  const to = unit(add(mul(n, c), d, s));
  const ahead = add(mul(d, c), n, -s);
  for (const t of carry) {
    const [f, r] = [dot(t, d), dot(t, side)];
    t.x = ahead.x * f + side.x * r;
    t.y = ahead.y * f + side.y * r;
    t.z = ahead.z * f + side.z * r;
  }
  return to;
}
/** Направление под углом a: 0 - вдоль e, дальше к его правой руке */
export function turn(n: V, e: V, a: number): V {
  return add(mul(e, Math.cos(a)), cross(e, n), Math.sin(a));
}
/** Угол направления d относительно e */
export const bearing = (n: V, e: V, d: V) => Math.atan2(dot(d, cross(e, n)), dot(d, e));
