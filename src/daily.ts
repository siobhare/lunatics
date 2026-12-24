import { endlessLevel, hillsOf, type LevelParams, PLANETS } from './levels';
import { makeRandom } from './sim/math';

/**
 * Испытание дня. Всё выводится из даты, поэтому в один день у всех одинаковы планета, правила,
 * порядок лунатиков и карточки. Покупки из мастерской не действуют: условия честные.
 */
export interface Daily {
  key: string;
  seed: number;
  planet: number;
  rules: { icon: string; title: string }[];
  level: LevelParams;
}

const RULES: { icon: string; title: string; apply(l: LevelParams): LevelParams }[] = [
  { icon: '🌑', title: 'Затмение', apply: (l) => ({ ...l, twist: 'night' }) },
  { icon: '🛢️', title: 'Бочек вдвое больше', apply: (l) => ({ ...l, props: 7 }) },
  { icon: '😈', title: 'Нашествие чертей', apply: (l) => ({ ...l, pool: { small: [8, 8, 0], medium: [7, 7, 3], large: [5, 3] } }) },
  { icon: '🦘', title: 'Прыгуны и летуны', apply: (l) => ({ ...l, pool: { small: [3, 4, 3], medium: [4, 3], large: [3, 4] } }) },
  { icon: '💣', title: 'Бомбули повсюду', apply: (l) => ({ ...l, pool: { small: [5, 5, 0, 1], medium: [0, 1, 6], large: [0, 1] } }) },
  { icon: '🐘', title: 'Больше великанов', apply: (l) => ({ ...l, counts: { small: 20, medium: 20, large: 26 } }) },
  { icon: '🔦', title: 'Узкий луч', apply: (l) => ({ ...l, beamHalfAngle: l.beamHalfAngle * 0.72 }) },
  { icon: '🌪️', title: 'Стихии разбушевались', apply: (l) => ({ ...l, meteorInterval: l.meteorInterval * 0.4 }) },
  { icon: '👨‍🚀', title: 'Без подмоги', apply: (l) => ({ ...l, allies: 0 }) },
];

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function dailyOf(key: string): Daily {
  let seed = 2166136261;
  for (const ch of key) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const r = makeRandom(seed);
  const planet = Math.floor(r() * PLANETS.length);
  const bag = [...RULES];
  const rules = [0, 1].map(() => bag.splice(Math.floor(r() * bag.length), 1)[0]);
  // У всех планет одна исходная сложность: иначе день на Луне был бы легче дня у чёрной дыры
  const base: LevelParams = { ...endlessLevel(3), name: 'Испытание дня', planet: PLANETS[planet].id, hazards: PLANETS[planet].hazards, hills: hillsOf(planet), pool: { small: [0, 1, 2, 3, 4, 8], medium: [0, 1, 2, 3, 7], large: [0, 1, 2, 5] } };
  return { key, seed, planet, rules, level: rules.reduce((l, q) => q.apply(l), base) };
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
