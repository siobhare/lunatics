import type { MonsterKind } from '../config';

/**
 * ВСЕ НАСТРОЙКИ «ЛУНАТИКОВ 4D».
 * Расстояния в единицах (астронавт около двух единиц ростом), скорости в единицах в секунду.
 */
export const RULES = {
  hearts: 3,
  walk: 5.2,
  bodyRadius: 0.6,
  beam: { half: 9, reach: 15, /** Разогнавшегося луч провожает ещё дальше */ chase: 9, touch: 0.8 },
  /** Скорость, с которой планета перестаёт удерживать лунатика */
  escape: { small: 9, medium: 9, large: 8.6 } satisfies Record<MonsterKind, number>,
  /** С вершины холма улететь легче, со дна впадины труднее: доля скорости на единицу высоты */
  hillHelp: 0.07,
  monsters: {
    small: { radius: 0.6, mass: 1, attack: 3, speed: 2.7, flee: 11, rise: 1.2, agility: 1, score: 100, charge: 1 },
    medium: { radius: 1, mass: 5, attack: 2.2, speed: 3.3, flee: 7.6, rise: 1.6, agility: 0.7, score: 250, charge: 2 },
    large: { radius: 1.6, mass: 20, attack: 1.5, speed: 3.6, flee: 4.8, rise: 2.2, agility: 0.3, score: 600, charge: 3 },
  } satisfies Record<MonsterKind, object>,
  king: { radius: 2.2, hits: 3, score: 3000 },
  /** Аммонит-великан */
  huge: { size: 1.75, speed: 0.72, flee: 0.88 },
  /** Луч сорвался: лунатик злится и какое-то время бежит быстрее */
  angry: { seconds: 3.5, boost: 1.35, from: 0.35 },
  flash: { cost: 8, radius: 12, push: 7, stun: 1.3 },
  turbo: { boost: 1.9, narrow: 0.75, drain: 0.34, recharge: 0.17 },
  /** Камень и бочка: дальность хвата, скорость броска */
  grab: { reach: 3, cone: 75, hold: 2.5, throwSpeed: 17, smallSeconds: 3.5 },
  /** Прочность камня: сколько ударов выдержит. Большой лунатик снимает два */
  stone: { hp: 4, big: 2, slow: 0.72, drag: 0.055, hit: 5, respawn: 14 },
  barrel: { radius: 4.4 },
  /** Сколько секунд улетевший виден, прежде чем лопнет */
  space: { seconds: 1.65, gain: 7 },
  chunks: { small: 0, medium: 3, large: 7, gravity: 13 } as Record<MonsterKind | 'gravity', number>,
  comboSeconds: 4.5,
  comboMax: 8,
  /** Волна такой силы выходит с королём */
  lastWave: 4,
  /** Кристаллы: сколько нужно, сколько лежит сразу, сколько секунд держать луч */
  crystal: { amount: 7, more: 0.35, field: 2, hold: 2, from: 15, to: 36 },
  /** Осада: секунд на первой планете и прибавка на каждой следующей */
  siege: { seconds: 60, more: 4 },
  /** Золотые лунатики: сколько нужно, как быстро бегают, во сколько раз дороже */
  gold: { amount: 8, more: 0.6, speed: 1.25, score: 3, /** Доля золотых среди мелочи на обычных уровнях */ chance: 0.03 },
  /** В меню: на сколько шагов лунатик отступает от луча */
  shy: 1,
  /** Вдвоём: на сколько второй отходит от первого */
  duo: { leash: 13 },
  /** Насколько труднее каждая следующая планета */
  harder: { speed: 0.022, more: 0.9 },
  water: { me: 0.62, them: 0.7, flee: 0.82 },
  thicket: 0.72,
  /** Стихии: астронавта не трогают */
  hazard: { every: [13, 21], strikes: 3, strikeWarn: 2.2, strikeRadius: 3, geyserWarn: 1.7, geyserBlow: 2.6, geyserRadius: 1.8, twister: 9, freeze: 3.6 },
  /** Приёмы королей */
  attack: { every: 6.5, aim: 1.2, rush: 11, rushSeconds: 1.25, ball: 5.2, burn: 0.32, ballSeconds: 7, leapRadius: 3.4 },
};
