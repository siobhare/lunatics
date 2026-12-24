import type { MonsterKind } from '../config';

export type PlanetId = 'moon' | 'earth' | 'mars' | 'venus' | 'mercury' | 'io' | 'europa' | 'iapetus' | 'miranda' | 'triton' | 'pluto' | 'jungle' | 'abyss';
/** round - окатанный, flat - плоская плита, block - колотый, tall - высокий столб */
export type Shape = 'round' | 'flat' | 'block' | 'tall';
/** strike - удары с неба, geyser - фонтаны, twister - вихрь, blizzard - ледяной вихрь, quake - тряска */
export type Hazard = 'strike' | 'geyser' | 'twister' | 'blizzard' | 'quake';
export type RGB = [number, number, number];

export interface PlanetInfo {
  id: PlanetId;
  title: string;
  place: string;
  /** Правдивый факт */
  fact: string;
  colors: [string, string];
  /** Кто появляется здесь впервые */
  fresh: [MonsterKind, number][];
  /** Местные ни с кем не смешиваются: так на девонской Земле */
  own?: boolean;
  /** Номер короля среди больших */
  king: number;
  kingName: string;
  hazards: Hazard[];
  /** Как выглядит удар с неба */
  strike?: 'meteor' | 'bolt' | 'lava' | 'ice';
  land: {
    /** Сколько холмов и впадин и какой они высоты */
    swells: number;
    height: number;
    craters: number;
    boulders: number;
    /** Какие камни здесь бывают на самом деле */
    shapes: Shape[];
    /** Большие скалы */
    cliffs: number;
    /** Чем залиты впадины */
    liquid?: 'water' | 'lava' | 'slime';
    /** Заросли вместо кратеров */
    thickets?: number;
    trees?: number;
  };
  look: {
    sun: number;
    sunPower: number;
    sky: number;
    ground: number;
    ambient: number;
    /** Свет на ночной стороне: Земля, Луна, планета-хозяйка */
    night: number;
    nightPower: number;
    rock: RGB;
    /** Свет из нор */
    burrow: RGB;
    /** Свечение трещин и шероховатость грунта */
    glow: RGB;
    rough: number;
    /** Воздух: цвет у горизонта и в вышине, насколько прячет звёзды */
    air?: { low: RGB; high: RGB; cover: number; clouds: number };
    /** Цвет пара, брызг и вихрей */
    steam: RGB;
  };
}

const bare = { sunPower: 3.6, ambient: 0.5, nightPower: 0.85, rough: 0.96, glow: [1.5, 0.34, 0.04] as RGB };

/** Тринадцать планет по порядку прохождения */
export const PLANETS: PlanetInfo[] = [
  {
    id: 'earth', title: 'Земля', place: 'Девонский период, 375 млн лет назад', colors: ['#7ad86a', '#1d6fb8'], king: 6, kingName: 'Король дунклеостеев',
    fact: 'В девоне сушу заселили многоножки и пауки, а за ними выбрались рыбы. Настоящей травы ещё не было: берега покрывали безлистные риниофиты.',
    fresh: [['small', 9], ['small', 10], ['small', 11], ['small', 12], ['small', 13], ['small', 14], ['medium', 8], ['medium', 9], ['medium', 10], ['medium', 11], ['large', 6], ['large', 7], ['large', 8]], own: true, hazards: ['strike', 'geyser'], strike: 'bolt',
    land: { swells: 16, height: 3.5, craters: 0, boulders: 20, shapes: ['round', 'flat', 'round', 'round'], cliffs: 3, liquid: 'water', thickets: 70, trees: 23 },
    look: { sun: 0xfff0d0, sunPower: 3.7, sky: 0xbfe0ff, ground: 0x4a5a30, ambient: 0.95, night: 0xa8c0f0, nightPower: 1.25, rock: [1.25, 0.86, 0.68], burrow: [0.9, 0.55, 0.12], glow: [0, 0, 0], rough: 0.95, air: { low: [0.42, 0.64, 0.86], high: [0.07, 0.24, 0.66], cover: 0.97, clouds: 1 }, steam: [0.8, 1.1, 1.3] },
  },
  {
    id: 'moon', title: 'Луна', place: 'Море Спокойствия', colors: ['#e4e8f2', '#6d7488'], king: 5, kingName: 'Главный чёрт',
    fact: 'Дождя и ветра на Луне нет, поэтому след астронавта продержится миллионы лет.',
    fresh: [['small', 0], ['small', 1], ['small', 8], ['medium', 0], ['large', 1]], hazards: ['strike'], strike: 'meteor',
    // Ни воды, ни ветра: только обломки от ударов, обкатанные микрометеоритами
    land: { swells: 16, height: 3.5, craters: 270, boulders: 46, shapes: ['round', 'block', 'round', 'block'], cliffs: 0 },
    look: { ...bare, sun: 0xffe9c4, sky: 0x9db8ff, ground: 0x3c3f58, night: 0x86aef0, rock: [1, 1, 1], burrow: [0.1, 0.95, 0.6], steam: [0.9, 0.9, 1] },
  },
  {
    id: 'mars', title: 'Марс', place: 'Равнина Эллада', colors: ['#ff9a62', '#8c3218'], king: 0, kingName: 'Король панцирников',
    fact: 'Закат на Марсе голубой: так рассеивает свет мелкая пыль.',
    fresh: [['small', 3], ['small', 2], ['medium', 2], ['medium', 7]], hazards: ['twister', 'quake'],
    // Слоистые плиты, галька древних рек и останцы
    land: { swells: 14, height: 3.6, craters: 80, boulders: 60, shapes: ['flat', 'round', 'block', 'flat'], cliffs: 7 },
    look: { ...bare, sun: 0xffdcb4, sunPower: 2.9, sky: 0xf0a888, ground: 0x4c2820, ambient: 0.7, night: 0xb08a90, nightPower: 0.55, rock: [1.4, 0.7, 0.46], burrow: [0.9, 0.24, 0.07], air: { low: [0.46, 0.25, 0.145], high: [0.13, 0.065, 0.055], cover: 0.75, clouds: 0.25 }, steam: [0.95, 0.6, 0.4] },
  },
  {
    id: 'venus', title: 'Венера', place: 'Равнина Снегурочки', colors: ['#ffe09a', '#b06a1e'], king: 0, kingName: 'Король панцирников',
    fact: 'На Венере жарче, чем на Меркурии: около 460 градусов. Аппараты «Венера» сняли там плоские каменные плиты.',
    fresh: [['medium', 3], ['large', 0]], hazards: ['strike', 'quake'], strike: 'lava',
    land: { swells: 12, height: 3, craters: 12, boulders: 48, shapes: ['flat', 'flat', 'flat', 'block'], cliffs: 0, liquid: 'lava' },
    look: { ...bare, sun: 0xffc27a, sunPower: 2.2, sky: 0xffb765, ground: 0x5a2410, ambient: 0.95, night: 0xff8a4a, nightPower: 0.6, rock: [1.05, 0.66, 0.44], burrow: [1.6, 0.4, 0.04], air: { low: [0.62, 0.36, 0.12], high: [0.30, 0.15, 0.045], cover: 1, clouds: 1 }, steam: [2.4, 0.8, 0.15] },
  },
  {
    id: 'mercury', title: 'Меркурий', place: 'Равнина Жары', colors: ['#e8d2b0', '#6a5a4a'], king: 3, kingName: 'Король жаб',
    fact: 'Солнце в небе Меркурия примерно в три раза шире, чем в небе Земли.',
    fresh: [['small', 5], ['large', 3]], hazards: ['strike', 'quake'], strike: 'meteor',
    land: { swells: 14, height: 3, craters: 340, boulders: 46, shapes: ['block', 'round', 'block', 'block'], cliffs: 4 },
    look: { ...bare, sun: 0xfff0c8, sunPower: 4.6, sky: 0xffd8a0, ground: 0x4a3c30, night: 0x8a94b8, nightPower: 0.6, rock: [1.15, 1, 0.8], burrow: [1.4, 0.7, 0.12], steam: [1.3, 1, 0.6] },
  },
  {
    id: 'io', title: 'Ио', place: 'Вулкан Локи', colors: ['#fff07a', '#c06a20'], king: 1, kingName: 'Король циклопов',
    fact: 'На Ио, спутнике Юпитера, есть настоящее озеро лавы: патера Локи шириной около 200 километров.',
    fresh: [['small', 4], ['medium', 1]], hazards: ['strike', 'geyser'], strike: 'lava',
    land: { swells: 16, height: 3.4, craters: 0, boulders: 30, shapes: ['block', 'round', 'block', 'flat'], cliffs: 7, liquid: 'lava' },
    look: { ...bare, sun: 0xfff2c0, sunPower: 3.1, sky: 0xffe07a, ground: 0x5a3a18, ambient: 0.6, night: 0xe8b070, nightPower: 0.8, rock: [1.5, 1.25, 0.5], burrow: [1.8, 0.6, 0.06], glow: [1.5, 0.6, 0.06], steam: [1.5, 1.2, 0.35] },
  },
  {
    id: 'europa', title: 'Европа', place: 'Хаос Коннемара', colors: ['#eaf6ff', '#6fa0c8'], king: 2, kingName: 'Король слизнегоров',
    fact: 'Подо льдом Европы, вероятно, прячется солёный океан.',
    fresh: [['medium', 4], ['medium', 6]], hazards: ['geyser', 'blizzard'],
    // Камней нет: только лёд, плиты взломанной коры и ледяные столбы
    land: { swells: 12, height: 2.4, craters: 10, boulders: 50, shapes: ['flat', 'tall', 'block', 'tall'], cliffs: 0 },
    look: { ...bare, sun: 0xe8f4ff, sunPower: 3, sky: 0xa8d4ff, ground: 0x3a5a78, ambient: 0.65, night: 0xd8a878, rock: [2, 2.5, 3], burrow: [0.1, 0.8, 1.5], glow: [0.1, 0.5, 0.9], rough: 0.35, steam: [0.9, 1.3, 1.7] },
  },
  {
    id: 'iapetus', title: 'Япет', place: 'Область Кассини', colors: ['#f2efe6', '#2c2622'], king: 2, kingName: 'Король слизнегоров',
    fact: 'Одно полушарие Япета светлое, как снег, а другое тёмное, как уголь.',
    fresh: [['small', 6], ['large', 2]], hazards: ['strike', 'blizzard'], strike: 'ice',
    land: { swells: 14, height: 3.6, craters: 280, boulders: 44, shapes: ['round', 'block', 'round', 'round'], cliffs: 4 },
    look: { ...bare, sun: 0xf0f2ff, sunPower: 3, sky: 0xc8d2ff, ground: 0x4a4440, night: 0xd8c090, rock: [1.3, 1.36, 1.5], burrow: [0.08, 0.5, 1.1], rough: 0.6, steam: [0.8, 1.2, 1.7] },
  },
  {
    id: 'miranda', title: 'Миранда', place: 'Уступ Верона', colors: ['#c8f4f0', '#5a8a96'], king: 3, kingName: 'Король жаб',
    fact: 'На Миранде, спутнике Урана, есть обрыв высотой около 20 километров.',
    fresh: [['medium', 5]], hazards: ['quake', 'blizzard'],
    land: { swells: 16, height: 4.6, craters: 120, boulders: 34, shapes: ['block', 'block', 'tall', 'flat'], cliffs: 11 },
    look: { ...bare, sun: 0xe0fff8, sunPower: 2.8, sky: 0x9cf0e8, ground: 0x2c4450, night: 0x78c8d0, rock: [1.1, 1.5, 1.5], burrow: [0.1, 1.1, 0.85], glow: [0.1, 0.9, 0.7], rough: 0.6, steam: [0.6, 1.4, 1.4] },
  },
  {
    id: 'triton', title: 'Тритон', place: 'Равнина Леопардовой Кожи', colors: ['#ffd6e4', '#5c74c8'], king: 2, kingName: 'Король слизнегоров',
    fact: 'Тритон кружит вокруг Нептуна задом наперёд, а его гейзеры бьют азотом.',
    fresh: [['large', 4]], hazards: ['geyser', 'blizzard', 'geyser'],
    land: { swells: 14, height: 2.8, craters: 40, boulders: 36, shapes: ['round', 'flat', 'round', 'block'], cliffs: 2 },
    look: { ...bare, sun: 0xf4e4ff, sunPower: 2.6, sky: 0xc0b8ff, ground: 0x4a3450, ambient: 0.62, night: 0x6a8cf0, rock: [1.9, 1.5, 1.8], burrow: [0.9, 0.25, 1.4], glow: [0.6, 0.2, 1], rough: 0.4, steam: [1.2, 0.9, 1.5] },
  },
  {
    id: 'pluto', title: 'Плутон', place: 'Равнина Спутника', colors: ['#f6e2c8', '#8a5a40'], king: 4, kingName: 'Король скатов',
    fact: 'На Плутоне есть светлая равнина в форме сердца и поля ледяных лезвий высотой с небоскрёб.',
    fresh: [], hazards: ['blizzard', 'quake'],
    land: { swells: 14, height: 3.6, craters: 110, boulders: 52, shapes: ['tall', 'tall', 'block', 'round'], cliffs: 5 },
    look: { ...bare, sun: 0xffeedc, sunPower: 2.5, sky: 0xd8c4ff, ground: 0x4a3830, ambient: 0.62, night: 0xb8a8d0, rock: [1.6, 1.3, 1.1], burrow: [1.1, 0.5, 0.25], rough: 0.6, steam: [1.1, 1.1, 1.5] },
  },
  {
    id: 'jungle', title: 'Грибная планета', place: 'Далёкая звезда', colors: ['#7affc8', '#5a2a9c'], king: 3, kingName: 'Король жаб',
    fact: 'Эту планету мы придумали. Но у других звёзд уже открыты тысячи настоящих!',
    fresh: [], hazards: ['geyser', 'twister'],
    land: { swells: 16, height: 3.6, craters: 0, boulders: 10, shapes: ['round'], cliffs: 0, liquid: 'slime', thickets: 40, trees: 46 },
    look: { sun: 0xffc8f0, sunPower: 2.4, sky: 0x7affd0, ground: 0x3a1a5a, ambient: 1, night: 0x7aa8ff, nightPower: 0.9, rock: [0.8, 0.7, 1.5], burrow: [0.2, 1.8, 0.9], glow: [0.15, 1.3, 0.8], rough: 0.8, air: { low: [0.26, 0.42, 0.46], high: [0.16, 0.06, 0.3], cover: 0.6, clouds: 0.6 }, steam: [0.5, 1.5, 0.9] },
  },
  {
    id: 'abyss', title: 'Край бездны', place: 'У чёрной дыры', colors: ['#ffb45a', '#1a0a2c'], king: 1, kingName: 'Король циклопов',
    fact: 'Из чёрной дыры не может вырваться даже свет.',
    fresh: [], hazards: ['strike', 'quake', 'blizzard'], strike: 'meteor',
    land: { swells: 16, height: 4.2, craters: 60, boulders: 44, shapes: ['tall', 'block', 'tall', 'tall'], cliffs: 9 },
    look: { ...bare, sun: 0xffb878, sunPower: 3.2, sky: 0xff9a5a, ground: 0x2a1050, ambient: 0.6, night: 0x9a6aff, nightPower: 1, rock: [0.85, 0.65, 1.2], burrow: [1.7, 0.4, 1.8], glow: [1.3, 0.25, 1.4], steam: [1.6, 0.7, 1.8] },
  },
];

/** Луна: на ней проверяются общие правила */
export const MOON = PLANETS.find((p) => p.id === 'moon')!;

/** Кто водится на планете: местные новички чаще, знакомые с прошлых планет подмешиваются */
export function poolOf(index: number): Record<MonsterKind, number[]> {
  const pool: Record<MonsterKind, number[]> = { small: [], medium: [], large: [] };
  PLANETS.slice(0, index + 1).forEach((q, i) => {
    if (i !== index && (q.own || PLANETS[index].own)) return;
    for (const [k, n] of q.fresh) for (let j = 0; j < (i === index ? 3 : 1); j++) pool[k].push(n);
  });
  return pool;
}
