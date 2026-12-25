import { PLANETS, type Stage } from './globe/levels';
import type { Extra } from './globe/world';
import { makeRandom } from './sim/math';

/**
 * Испытание дня. Всё выводится из даты, поэтому в один день у всех одинаковы планета, правила
 * и порядок лунатиков. Покупки из мастерской не действуют: условия честные.
 */
export interface Daily {
  key: string;
  seed: number;
  planet: number;
  rules: { icon: string; title: string }[];
  stage: Stage;
  extra: Partial<Extra>;
}
const TWISTS: { icon: string; title: string; stage?: Partial<Stage>; extra?: Partial<Extra> }[] = [
  { icon: '🌑', title: 'Затмение', stage: { night: true } },
  { icon: '🛢️', title: 'Бочки повсюду', stage: { barrels: 7 } },
  { icon: '😈', title: 'Нашествие чертей', extra: { pool: { small: [8, 8, 0], medium: [7, 7, 3], large: [5, 3] } } },
  { icon: '🦘', title: 'Прыгуны и летуны', extra: { pool: { small: [3, 4, 3], medium: [4, 3], large: [3, 4] } } },
  { icon: '💣', title: 'Бомбули', extra: { pool: { small: [5, 5, 0, 1], medium: [0, 1, 6], large: [0, 1] } } },
  { icon: '🔦', title: 'Узкий луч', extra: { beam: 0.72 } },
  { icon: '🌪️', title: 'Стихии разбушевались', extra: { hazards: 2.5 } },
  { icon: '🔌', title: 'Без вспышки', extra: { noFlash: true } },
  { icon: '🏃', title: 'Лунатики спешат', extra: { speed: 1.18 } },
];

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function dailyOf(key: string): Daily {
  let seed = 2166136261;
  for (const ch of key) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const r = makeRandom(seed);
  const planet = Math.floor(r() * PLANETS.length);
  const bag = [...TWISTS];
  const rules = [bag.splice(Math.floor(r() * bag.length), 1)[0]];
  // Состав лунатиков меняет только одно из двух правил
  const rest = bag.filter((q) => !(q.extra?.pool && rules[0].extra?.pool));
  rules.push(rest[Math.floor(r() * rest.length)]);
  const stage: Stage = { title: 'Испытание дня', hint: '', goal: 'clear', waves: 4, from: 0, many: 1, field: 1, pace: 1 };
  return { key, seed, planet, rules, stage: Object.assign(stage, ...rules.map((q) => q.stage)), extra: Object.assign({}, ...rules.map((q) => q.extra)) };
}

export interface DailyRow {
  day: string;
  name: string;
  score: number;
  seconds: number;
}

/** Добавляет результат: у одного имени за день хранится только лучший. Возвращает место в таблице дня */
export function addRow(rows: DailyRow[], row: DailyRow): number {
  const old = rows.find((r) => r.day === row.day && r.name === row.name);
  if (old) {
    if (row.score > old.score) Object.assign(old, row);
  } else rows.push({ ...row });
  rows.sort((a, b) => (a.day === b.day ? b.score - a.score : a.day < b.day ? 1 : -1));
  // Помним последние две недели, по десятку имён на день
  const days = [...new Set(rows.map((r) => r.day))].slice(0, 14);
  const kept = days.flatMap((d) => rows.filter((r) => r.day === d).slice(0, 10));
  rows.splice(0, rows.length, ...kept);
  return rows.filter((r) => r.day === row.day).findIndex((r) => r.name === row.name) + 1;
}
