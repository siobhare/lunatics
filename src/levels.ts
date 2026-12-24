import { CONFIG, type MonsterKind } from './config';

/** Цель уровня */
export type Goal = 'clear' | 'survive' | 'collect' | 'gold' | 'boss';
/** Особое правило уровня */
export type Twist = '' | 'swarm' | 'barrels' | 'night' | 'giants';

/** Гора на поле боя */
export interface Hill {
  x: number;
  z: number;
  radius: number;
}

/** У каждой планеты горы стоят по-своему: на первом уровне Луны одна, дальше две */
export function hillsOf(planet: number, count = 2): Hill[] {
  const c = CONFIG.hills;
  const a = -0.75 + planet * 1.13;
  return [a, a + 2.5 + (planet % 3) * 0.3].slice(0, count).map((q, i) => {
    const d = c.distance + (i ? 0.7 : 0);
    return { x: Math.cos(q) * d, z: Math.sin(q) * d, radius: c.radius * (i ? 0.88 : 1.05) };
  });
}

export interface LevelParams {
  name: string;
  planet: string;
  goal: Goal;
  counts: Record<MonsterKind, number>;
  /** Какие виды каждого класса встречаются (номера) */
  pool: Record<MonsterKind, number[]>;
  maxOnField: number;
  spawnIntervalStart: number;
  spawnIntervalEnd: number;
  beamHalfAngle: number;
  attackScale: number;
  popScale: number;
  cunning: number;
  meteorInterval: number;
  /** Какие стихии бывают на планете */
  hazards: string[];
  /** Сколько раз за уровень прилетят союзники */
  allies: number;
  kingHits: number;
  kingSpecies: number;
  /** Для «продержись» - секунды, для «собери» - число кристаллов */
  amount: number;
  twist: Twist;
  /** Сколько бочек и камней лежит на поле */
  props: number;
  /** Горы на поле */
  hills?: Hill[];
  /** Сердец в начале; не задано - как обычно */
  hearts?: number;
}

export interface PlanetInfo {
  id: string;
  title: string;
  place: string;
  /** Правдивый факт для экрана загрузки */
  fact: string;
  /** Какие стихии бывают на планете */
  hazards: string[];
  /** Кто появляется здесь впервые: класс и номер вида */
  fresh: [MonsterKind, number][];
  king: number;
  /** Цвета шарика на карте */
  colors: [string, string];
}

export const PLANETS: PlanetInfo[] = [
  { id: 'moon', title: 'Луна', place: 'Море Спокойствия', hazards: ['meteor', 'quake'], king: 5, colors: ['#e4e8f2', '#6d7488'], fresh: [['small', 0], ['small', 1], ['small', 8], ['medium', 0], ['large', 1]], fact: 'С Луны Земля выглядит почти в четыре раза шире, чем Луна с Земли.' },
  { id: 'mars', title: 'Марс', place: 'Равнина Эллада', hazards: ['twister', 'quake'], king: 0, colors: ['#ff9a62', '#8c3218'], fresh: [['small', 3], ['small', 2], ['medium', 2], ['medium', 7]], fact: 'Закат на Марсе голубой: так рассеивает свет мелкая пыль.' },
  { id: 'venus', title: 'Венера', place: 'Равнина Снегурочки', hazards: ['volcano', 'lava'], king: 0, colors: ['#ffe09a', '#b06a1e'], fresh: [['medium', 3], ['large', 0]], fact: 'На Венере жарче, чем на Меркурии: около 460 градусов.' },
  { id: 'mercury', title: 'Меркурий', place: 'Равнина Жары', hazards: ['quake', 'meteor'], king: 3, colors: ['#e8d2b0', '#6a5a4a'], fresh: [['small', 5], ['large', 3]], fact: 'Солнце в небе Меркурия примерно в три раза шире, чем в небе Земли.' },
  { id: 'io', title: 'Ио', place: 'Вулкан Локи', hazards: ['volcano', 'volcano', 'geyser'], king: 1, colors: ['#fff07a', '#c06a20'], fresh: [['small', 4], ['medium', 1]], fact: 'Ио, спутник Юпитера, самое вулканическое место в Солнечной системе.' },
  { id: 'europa', title: 'Европа', place: 'Хаос Коннемара', hazards: ['geyser', 'blizzard'], king: 2, colors: ['#eaf6ff', '#6fa0c8'], fresh: [['medium', 4], ['medium', 6]], fact: 'Подо льдом Европы, вероятно, прячется солёный океан.' },
  { id: 'iapetus', title: 'Япет', place: 'Область Кассини', hazards: ['ice', 'blizzard'], king: 2, colors: ['#f2efe6', '#2c2622'], fresh: [['small', 6], ['large', 2]], fact: 'Одно полушарие Япета светлое, как снег, а другое тёмное, как уголь.' },
  { id: 'miranda', title: 'Миранда', place: 'Уступ Верона', hazards: ['quake', 'blizzard'], king: 3, colors: ['#c8f4f0', '#5a8a96'], fresh: [['medium', 5]], fact: 'На Миранде, спутнике Урана, есть обрыв высотой около 20 километров.' },
  { id: 'triton', title: 'Тритон', place: 'Равнина Леопардовой Кожи', hazards: ['geyser', 'blizzard', 'ice'], king: 2, colors: ['#ffd6e4', '#5c74c8'], fresh: [['large', 4]], fact: 'Тритон кружит вокруг Нептуна задом наперёд, а его гейзеры бьют азотом.' },
  { id: 'pluto', title: 'Плутон', place: 'Равнина Спутника', hazards: ['blizzard', 'twister', 'quake'], king: 4, colors: ['#f6e2c8', '#8a5a40'], fresh: [], fact: 'На Плутоне есть светлая равнина в форме сердца.' },
  { id: 'jungle', title: 'Грибная планета', place: 'Далёкая звезда', hazards: ['geyser', 'volcano', 'twister'], king: 3, colors: ['#7affc8', '#5a2a9c'], fresh: [], fact: 'Эту планету мы придумали. Но у других звёзд уже открыты тысячи настоящих!' },
  { id: 'abyss', title: 'Край бездны', place: 'У чёрной дыры', hazards: ['quake', 'meteor', 'volcano', 'blizzard'], king: 1, colors: ['#ffb45a', '#1a0a2c'], fresh: [], fact: 'Из чёрной дыры не может вырваться даже свет.' },
];

export const PER_PLANET = 8;
/** Восемь уровней каждой планеты: у каждого свой характер */
const STAGES: { title: string; hint: string; goal: Goal; twist: Twist }[] = [
  { title: 'Высадка', hint: 'Очистите площадку от лунатиков', goal: 'clear', twist: '' },
  { title: 'Рой', hint: 'Мелкие лопаются друг от друга, как попкорн', goal: 'clear', twist: 'swarm' },
  { title: 'Кристаллы', hint: 'Держите луч на кристалле, чтобы забрать его', goal: 'collect', twist: '' },
  { title: 'Бочки', hint: 'Правая кнопка мыши: схватите бочку и швырните в толпу', goal: 'clear', twist: 'barrels' },
  { title: 'Осада', hint: 'Продержитесь до конца отсчёта', goal: 'survive', twist: '' },
  { title: 'Затмение', hint: 'Темно: в темноте видны только глаза', goal: 'clear', twist: 'night' },
  { title: 'Великаны', hint: 'Большим нужен долгий разбег', goal: 'clear', twist: 'giants' },
  { title: 'Король', hint: 'Сжигайте лучом комья, которые он бросает', goal: 'boss', twist: '' },
];
const RUSH = { title: 'Золотая лихорадка', hint: 'Ловите золотых: они убегают, но не кусаются', goal: 'gold' as Goal, twist: '' as Twist };

/** Седьмой уровень чередуется: на одной планете великаны, на другой золото */
export const stageOf = (index: number) => {
  const s = index % PER_PLANET;
  return s === 6 && Math.floor(index / PER_PLANET) % 2 === 0 ? RUSH : STAGES[s];
};

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Уровень 0..95. Внутри планеты сложность растёт, на новой планете сначала передышка */
export function makeLevel(index: number): LevelParams {
  const p = Math.floor(index / PER_PLANET);
  const s = index % PER_PLANET;
  const planet = PLANETS[p];
  const stage = stageOf(index);
  const { goal, twist } = stage;
  const d = Math.min(1, (p + (s / PER_PLANET) * 1.6) / 12.4);
  const pool: LevelParams['pool'] = { small: [], medium: [], large: [] };
  // Свежие виды этой планеты встречаются чаще, старые подмешиваются
  PLANETS.slice(0, p + 1).forEach((q, i) =>
    q.fresh.forEach(([k, n]) => {
      for (let j = 0; j < (i === p ? 3 : 1); j++) pool[k].push(n);
    }),
  );
  let total = Math.round(goal === 'boss' ? mix(8, 52, d) : mix(10, 96, d));
  let large = Math.round(total * mix(0.08, 0.16, d) * (index < 2 ? 0 : 1));
  let medium = Math.round(total * mix(0.22, 0.32, d));
  let field = mix(4, 19, d);
  let pace = 1;
  if (twist === 'swarm') {
    total = Math.round(total * 1.9);
    medium = Math.round(total * 0.1);
    large = 0;
    field *= 1.7;
    pace = 0.42;
  } else if (twist === 'giants') {
    total = Math.round(mix(6, 34, d));
    large = Math.round(total * 0.6);
    medium = total - large;
    field = mix(3, 10, d);
    pace = 1.35;
  } else if (twist === 'barrels') {
    total = Math.round(total * 1.4);
    field *= 1.4;
    pace = 0.68;
  } else if (goal === 'gold') {
    field *= 0.6;
    pace = 1.5;
  }
  return {
    name: stage.title,
    planet: planet.id,
    goal,
    twist,
    counts: { small: total - large - medium, medium, large },
    pool,
    maxOnField: Math.round(field),
    spawnIntervalStart: mix(4.2, 1.9, d) * pace,
    spawnIntervalEnd: mix(2.6, 0.75, d) * pace,
    beamHalfAngle: mix(10, 7.5, d),
    attackScale: mix(0.55, 1.5, d) * (twist === 'swarm' ? 0.85 : 1),
    popScale: 1,
    cunning: mix(0.2, 1, d),
    meteorInterval: mix(22, 12, d),
    hazards: planet.hazards,
    allies: index === 0 ? 2 : p === 0 ? 1 : 1 + (d > 0.35 ? 1 : 0) + (d > 0.7 ? 1 : 0),
    kingHits: goal === 'boss' ? Math.round(mix(2, 9, d)) : 0,
    kingSpecies: planet.king,
    amount: goal === 'survive' ? Math.round(mix(45, 170, d)) : goal === 'collect' ? Math.round(mix(6, 26, d)) : goal === 'gold' ? Math.round(mix(7, 24, d)) : 0,
    hills: hillsOf(p, index === 0 ? 1 : 2),
    props: twist === 'barrels' ? 6 : Math.min(4, 1 + Math.floor(index / 8)),
  };
}

export const LEVELS = Array.from({ length: PLANETS.length * PER_PLANET }, (_, i) => makeLevel(i));

/** Серия, за которую дают третью звезду */
export const comboGoal = (index: number) => {
  const { goal, twist } = stageOf(index);
  const base = 3 + Math.min(3, Math.floor(index / 24));
  return twist === 'swarm' ? base + 3 : twist === 'giants' ? 3 : goal === 'gold' ? 3 : base;
};

/** Звёзды: прошёл, не потерял ни одного сердца, собрал серию */
export const countStars = (index: number, hits: number, combo: number) => 1 + (hits === 0 ? 1 : 0) + (combo >= comboGoal(index) ? 1 : 0);

/** Бесконечный режим: нарастает без предела */
export function endlessLevel(planet: number): LevelParams {
  const l = makeLevel(planet * PER_PLANET + 4);
  return { ...l, name: 'Бесконечный режим', amount: 1e9, maxOnField: 6, spawnIntervalStart: 3.2, spawnIntervalEnd: 1.1, attackScale: 0.65, props: 3, allies: 999 };
}

// ── Улучшения из мастерской: покупаются за звёздную пыль и остаются навсегда ──

export interface Mods {
  /** Ширина луча, сила испуга, ёмкость батареи */
  beam: number;
  power: number;
  battery: number;
  /** Скорость атаки монстров и порог удара о стену: меньше - легче */
  slow: number;
  pop: number;
  /** Цена вспышки, радиус цепных взрывов, число кусков слизи */
  flash: number;
  chain: number;
  chunks: number;
  /** Удача на бонусы, прибавка к пыли, щитов на старте, спутников-фонариков */
  luck: number;
  coins: number;
  shields: number;
  drones: number;
  /** Насколько короче серия для лазера */
  laser: number;
  /** Карточки, которые меняют игру: 0 - нет, 1 - есть */
  mirror: number;
  chill: number;
  lure: number;
  bounce: number;
  comet: number;
}

export const noMods = (): Mods => ({
  beam: 1, power: 1, battery: 1, slow: 1, pop: 1, flash: 1, chain: 1, chunks: 1, luck: 1, coins: 1, shields: 0, drones: 0, laser: 0, mirror: 0, chill: 0, lure: 0, bounce: 0, comet: 0,
});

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
  { id: 'power', icon: '💡', title: 'Лампа', text: 'Монстры пугаются сильнее', max: 10, cost: 50, apply: (m, n) => (m.power *= 1 + n * 0.06) },
  { id: 'battery', icon: '🔋', title: 'Батарейка', text: 'Турболуч и захват работают дольше', max: 8, cost: 50, apply: (m, n) => (m.battery *= 1 + n * 0.15) },
  { id: 'flash', icon: '⚡', title: 'Вспышка', text: 'Заряжается быстрее', max: 8, cost: 70, apply: (m, n) => (m.flash *= 1 - n * 0.05) },
  { id: 'chain', icon: '💥', title: 'Взрывная слизь', text: 'Взрывы задевают дальше', max: 8, cost: 60, apply: (m, n) => (m.chain *= 1 + n * 0.08) },
  { id: 'shields', icon: '🛡️', title: 'Скафандр', text: 'Щиты в начале уровня', max: 3, cost: 250, apply: (m, n) => (m.shields += n) },
  { id: 'luck', icon: '🍀', title: 'Удача', text: 'Бонусы выпадают чаще', max: 6, cost: 60, apply: (m, n) => (m.luck *= 1 + n * 0.15) },
  { id: 'coins', icon: '✨', title: 'Пылесборник', text: 'Больше звёздной пыли', max: 8, cost: 80, apply: (m, n) => (m.coins *= 1 + n * 0.12) },
  { id: 'drones', icon: '🛸', title: 'Спутник', text: 'Летает вокруг и светит сам', max: 2, cost: 600, apply: (m, n) => (m.drones += n) },
];

export const upgradeCost = (u: Upgrade, level: number) => Math.round((u.cost * 1.45 ** level) / 5) * 5;

// ── Карточки: выбор одной из трёх прямо во время уровня ──

export interface Perk {
  id: string;
  icon: string;
  title: string;
  text: string;
  /** Меняет саму игру: берётся один раз, и хотя бы одна такая есть в каждом выборе */
  trick?: boolean;
  apply(m: Mods): void;
}

export const PERKS: Perk[] = [
  { id: 'mirror', icon: '🪞', title: 'Зеркало', text: 'Луч отражается от стены двумя зайчиками', trick: true, apply: (m) => (m.mirror = 1) },
  { id: 'chill', icon: '❄️', title: 'Ледяная слизь', text: 'Лопнувший замораживает соседей', trick: true, apply: (m) => (m.chill = 1) },
  { id: 'lure', icon: '🍯', title: 'Бочки с вареньем', text: 'Лунатики сбегаются к бочкам, а бочки взрываются от луча', trick: true, apply: (m) => (m.lure = 1) },
  { id: 'bounce', icon: '🏓', title: 'Прыгучая слизь', text: 'Куски слизи отскакивают от стен', trick: true, apply: (m) => ((m.bounce = 1), (m.chunks *= 1.5)) },
  { id: 'comet', icon: '☄️', title: 'Звездопад', text: 'Каждый восьмой лопнувший вызывает метеорит', trick: true, apply: (m) => (m.comet = 1) },
  { id: 'beam', icon: '🔦', title: 'Широкая линза', text: 'Луч на 20% шире', apply: (m) => (m.beam *= 1.2) },
  { id: 'power', icon: '😱', title: 'Жуткий свет', text: 'Монстры бегут на 25% резвее', apply: (m) => (m.power *= 1.25) },
  { id: 'battery', icon: '🔋', title: 'Запасной аккумулятор', text: 'Батарейка на 50% больше', apply: (m) => (m.battery *= 1.5) },
  { id: 'chunks', icon: '🟢', title: 'Липкий салют', text: 'Кусков слизи вдвое больше', apply: (m) => (m.chunks *= 2) },
  { id: 'chain', icon: '💥', title: 'Большой бум', text: 'Взрывы на 40% дальше', apply: (m) => (m.chain *= 1.4) },
  { id: 'slow', icon: '🐌', title: 'Клей', text: 'Монстры на 15% медленнее', apply: (m) => (m.slow *= 0.85) },
  { id: 'shield', icon: '🛡️', title: 'Щит', text: 'Спасает от одного касания', apply: (m) => (m.shields += 1) },
  { id: 'flash', icon: '⚡', title: 'Быстрая вспышка', text: 'Заряд копится на треть быстрее', apply: (m) => (m.flash *= 0.75) },
  { id: 'luck', icon: '🍀', title: 'Везунчик', text: 'Бонусы выпадают вдвое чаще', apply: (m) => (m.luck *= 2) },
  { id: 'pop', icon: '🧱', title: 'Колючие стены', text: 'Лопаются от удара на 20% слабее', apply: (m) => (m.pop *= 0.8) },
  { id: 'laser', icon: '🔵', title: 'Лазерщик', text: 'Для лазера нужна серия на 1 короче', apply: (m) => (m.laser += 1) },
  { id: 'drone', icon: '🛸', title: 'Фонарик-спутник', text: 'Летает вокруг и пугает монстров', apply: (m) => (m.drones += 1) },
];
