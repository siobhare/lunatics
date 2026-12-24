import { CONFIG } from './config';
import type { LevelParams } from './levels';
import { clamp } from './sim/math';

/** Три сложности из меню и какой цифре от 1 до 10 каждая соответствует. Цифры меняются только здесь */
export const DIFFICULTIES = [
  { id: 'easy', icon: '🐣', title: 'Лёгкая', text: 'Лунатики медленные, сердец больше', level: 3 },
  { id: 'medium', icon: '🚀', title: 'Средняя', text: 'Как задумано', level: 5 },
  { id: 'hard', icon: '😈', title: 'Тяжёлая', text: 'Их много, они хитрые, ошибаться почти нельзя', level: 8 },
] as const;
export type DifficultyId = (typeof DIFFICULTIES)[number]['id'];

export const digitOf = (id: string) => DIFFICULTIES.find((d) => d.id === id)?.level ?? 5;

/** Пятёрка - уровень как он описан в levels.ts, остальное плавно легче или тяжелее */
export function withDifficulty(l: LevelParams, digit: number): LevelParams {
  const t = clamp(digit, 1, 10) - 5;
  if (t === 0) return l;
  const many = 1.07 ** t;
  const n = (v: number) => (v > 0 ? Math.max(1, Math.round(v * many)) : 0);
  // «Собери» и «поймай»: цель растёт, а «продержись» остаётся в секундах
  const amount = l.goal === 'survive' && l.amount < 1e6 ? l.amount * 1.03 ** t : l.goal === 'collect' || l.goal === 'gold' ? n(l.amount) : l.amount;
  return {
    ...l,
    counts: { small: n(l.counts.small), medium: n(l.counts.medium), large: n(l.counts.large) },
    maxOnField: Math.max(2, Math.round(l.maxOnField * 1.12 ** t)),
    spawnIntervalStart: l.spawnIntervalStart * 0.9 ** t,
    spawnIntervalEnd: l.spawnIntervalEnd * 0.9 ** t,
    attackScale: l.attackScale * 1.1 ** t,
    cunning: clamp(l.cunning * (1 + t * 0.09), 0, 1.3),
    beamHalfAngle: l.beamHalfAngle * 0.975 ** t,
    kingHits: l.kingHits > 0 ? Math.max(2, Math.round(l.kingHits * 1.08 ** t)) : 0,
    amount: l.amount > 1e6 ? l.amount : Math.round(amount),
    hearts: CONFIG.human.hearts + (digit <= 2 ? 2 : digit <= 4 ? 1 : digit >= 9 ? -1 : 0),
  };
}

/** Чем тяжелее, тем больше пыли */
export const dustScale = (digit: number) => 1 + (digit - 5) * 0.08;

/** Вдвоём светить легче, поэтому лунатиков больше */
export function forTwo(l: LevelParams): LevelParams {
  const n = (v: number) => Math.round(v * 1.35);
  return { ...l, counts: { small: n(l.counts.small), medium: n(l.counts.medium), large: n(l.counts.large) }, maxOnField: Math.round(l.maxOnField * 1.4) + 1, spawnIntervalStart: l.spawnIntervalStart * 0.72, spawnIntervalEnd: l.spawnIntervalEnd * 0.72, kingHits: l.kingHits ? l.kingHits + 1 : 0 };
}
