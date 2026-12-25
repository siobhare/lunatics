import { PLANETS as PLANET_LIST } from './planets';

/** Цель уровня: очистить волны, собрать кристаллы, продержаться, переловить золотых */
export type Goal = 'clear' | 'collect' | 'survive' | 'gold';
export interface Stage {
  title: string;
  /** Подсказка в начале уровня */
  hint: string;
  goal: Goal;
  waves: number;
  /** С какой силы начинаются волны: в волне силы 4 выходит король */
  from: number;
  /** Во сколько раз больше лунатиков, теснее на поле и дольше ждать следующего */
  many: number;
  field: number;
  pace: number;
  /** swarm - одна мелочь, giants - большие и средние */
  crowd?: 'swarm' | 'giants';
  night?: boolean;
  barrels?: number;
}

const wave = { goal: 'clear' as Goal, waves: 2, from: 0, many: 1, field: 1, pace: 1 };
/** Весь поход разом: четыре волны, в последней король */
export const CAMPAIGN: Stage = { ...wave, title: 'Поход', hint: '', waves: 4 };
const KING: Stage = { ...wave, title: 'Король', hint: 'Следите за его приёмом и уворачивайтесь', from: 2 };
/** Восемь уровней каждой планеты: у каждого свой характер */
const STAGES: Stage[] = [
  { ...wave, title: 'Высадка', hint: 'Держите лунатика в луче, пока не улетит' },
  { ...wave, title: 'Рой', hint: 'Их много, но они мелкие', many: 1.55, field: 1.6, pace: 0.5, crowd: 'swarm' },
  { ...wave, title: 'Кристаллы', hint: 'Светите на кристалл, чтобы забрать его', goal: 'collect', field: 0.7, pace: 1.3 },
  { ...wave, title: 'Бочки', hint: 'Хватайте бочки и бросайте в толпу', from: 1, many: 1.3, field: 1.4, pace: 0.7, barrels: 6 },
  { ...wave, title: 'Осада', hint: 'Продержитесь до конца отсчёта', goal: 'survive', from: 1, field: 1.1, pace: 0.9 },
  { ...wave, title: 'Затмение', hint: 'Солнце погасло: ищите лунатиков лучом', from: 1, night: true },
  { ...wave, title: 'Великаны', hint: 'Большим нужен долгий разгон', from: 1, many: 0.55, field: 0.6, pace: 1.35, crowd: 'giants' },
  KING,
];
const RUSH: Stage = { ...wave, title: 'Золотая лихорадка', hint: 'Золотые убегают, но не кусаются', goal: 'gold', field: 0.8, pace: 0.9 };

export const PER_PLANET = STAGES.length;
/** Седьмой уровень чередуется: на одной планете золото, на другой великаны */
export const stageOf = (planet: number, level: number): Stage => (level === 6 && planet % 2 === 0 ? RUSH : STAGES[level]);

/** Серия, за которую дают третью звезду */
export const comboGoal = (planet: number, level: number) => (level === 1 ? 5 : level === 6 ? 2 : 3) + Math.floor(planet / 5);
/** Звёзды: прошёл, не потерял ни одного сердца, собрал серию */
export const countStars = (planet: number, level: number, hits: number, combo: number) => 1 + (hits === 0 ? 1 : 0) + (combo >= comboGoal(planet, level) ? 1 : 0);

/** Три сложности из меню и какой цифре от 1 до 10 каждая соответствует. Цифры меняются только здесь */
export const DIFFICULTIES = [
  { id: 'easy', icon: '🐣', title: 'Лёгкая', text: 'Лунатики медленные, сердец больше', digit: 3 },
  { id: 'medium', icon: '🚀', title: 'Средняя', text: 'Как задумано', digit: 5 },
  { id: 'hard', icon: '😈', title: 'Тяжёлая', text: 'Их больше, они быстрее, а луч уже', digit: 8 },
] as const;
export type DifficultyId = (typeof DIFFICULTIES)[number]['id'];
export const difficultyOf = (id: string) => DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1];

/** Пятёрка - правила как в rules.ts, остальное плавно легче или тяжелее */
export function strength(digit: number) {
  const t = Math.min(10, Math.max(1, digit)) - 5;
  return {
    hearts: digit <= 2 ? 2 : digit <= 4 ? 1 : digit >= 9 ? -1 : 0,
    speed: 1.08 ** t,
    many: 1.07 ** t,
    field: 1.12 ** t,
    pace: 0.9 ** t,
    beam: 0.975 ** t,
    king: 1.08 ** t,
  };
}

// ── Сквозные номера уровней: планета за планетой ──

export { PLANETS } from './planets';
export const LEVELS = PLANET_LIST.length * PER_PLANET;
export const planetOf = (index: number) => Math.min(PLANET_LIST.length - 1, Math.floor(index / PER_PLANET));
export const stageAt = (index: number): Stage => stageOf(planetOf(index), index % PER_PLANET);

// ── Улучшения из мастерской: покупаются за звёздную пыль и остаются навсегда ──

export interface Mods {
  /** Ширина луча, сила испуга, ёмкость батареи */
  beam: number;
  power: number;
  battery: number;
  /** Цена вспышки, радиус взрывов */
  flash: number;
  chain: number;
  /** Как часто выходят золотые, прибавка к пыли */
  luck: number;
  coins: number;
  /** Щитов на старте, спутников-фонариков */
  shields: number;
  drones: number;
}
export const noMods = (): Mods => ({ beam: 1, power: 1, battery: 1, flash: 1, chain: 1, luck: 1, coins: 1, shields: 0, drones: 0 });

export interface Upgrade {
  id: string;
  icon: string;
  title: string;
  text: string;
  max: number;
  cost: number;
  apply(m: Mods, level: number): void;
}
export const UPGRADES: Upgrade[] = [
  { id: 'beam', icon: '🔦', title: 'Линза', text: 'Луч шире', max: 8, cost: 60, apply: (m, n) => (m.beam *= 1 + n * 0.05) },
  { id: 'power', icon: '💡', title: 'Лампа', text: 'Лунатики разгоняются быстрее', max: 10, cost: 50, apply: (m, n) => (m.power *= 1 + n * 0.04) },
  { id: 'battery', icon: '🔋', title: 'Батарейка', text: 'Турболуч работает дольше', max: 8, cost: 50, apply: (m, n) => (m.battery *= 1 + n * 0.15) },
  { id: 'flash', icon: '⚡', title: 'Вспышка', text: 'Заряжается быстрее', max: 8, cost: 70, apply: (m, n) => (m.flash *= 1 - n * 0.05) },
  { id: 'chain', icon: '💥', title: 'Порох', text: 'Взрывы задевают дальше', max: 8, cost: 60, apply: (m, n) => (m.chain *= 1 + n * 0.07) },
  { id: 'shields', icon: '🛡️', title: 'Скафандр', text: 'Щиты в начале уровня', max: 3, cost: 250, apply: (m, n) => (m.shields += n) },
  { id: 'luck', icon: '🍀', title: 'Удача', text: 'Золотые лунатики выходят чаще', max: 6, cost: 60, apply: (m, n) => (m.luck *= 1 + n * 0.5) },
  { id: 'coins', icon: '✨', title: 'Пылесборник', text: 'Больше звёздной пыли', max: 8, cost: 80, apply: (m, n) => (m.coins *= 1 + n * 0.12) },
  { id: 'drones', icon: '🛸', title: 'Спутник', text: 'Летает вокруг и светит сам', max: 2, cost: 600, apply: (m, n) => (m.drones += n) },
];
export const upgradeCost = (u: Upgrade, level: number) => Math.round((u.cost * 1.45 ** level) / 5) * 5;
