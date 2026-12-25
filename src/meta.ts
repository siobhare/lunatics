import { NAMES } from './globe/names';
import type { SaveData } from './save';

/** Счётчики за всё время: по ним выдаются награды */
export interface Stats {
  pops: number;
  combo: number;
  gold: number;
  kings: number;
  boom: number;
  thrown: number;
  /** Улетели в космос */
  space: number;
  flash: number;
  burned: number;
  clean: number;
  seconds: number;
}

export const noStats = (): Stats => ({
  pops: 0, combo: 0, gold: 0, kings: 0, boom: 0, thrown: 0, space: 0, flash: 0, burned: 0, clean: 0, seconds: 0,
});

export interface Award {
  id: string;
  icon: string;
  title: string;
  text: string;
  dust: number;
  goal: number;
  value(s: SaveData): number;
}

const stars = (s: SaveData) => s.stars.reduce((a, b) => a + b, 0);
const a = (id: string, icon: string, title: string, text: string, dust: number, goal: number, value: Award['value']): Award => ({ id, icon, title, text, dust, goal, value });

export const AWARDS: Award[] = [
  a('pop1', '🟢', 'Первый чпок', 'Лопните 1 лунатика', 10, 1, (s) => s.stats.pops),
  a('pop2', '🫧', 'Лопатель', 'Лопните 100 лунатиков', 50, 100, (s) => s.stats.pops),
  a('pop3', '🎈', 'Гроза Луны', 'Лопните 1000 лунатиков', 200, 1000, (s) => s.stats.pops),
  a('pop4', '🌌', 'Легенда Галактики', 'Лопните 5000 лунатиков', 800, 5000, (s) => s.stats.pops),
  a('combo1', '🔥', 'Разогрев', 'Серия из 5 подряд', 40, 5, (s) => s.stats.combo),
  a('combo2', '🌋', 'Вулкан', 'Серия из 10 подряд', 120, 10, (s) => s.stats.combo),
  a('combo3', '☄️', 'Неудержимый', 'Серия из 20 подряд', 400, 20, (s) => s.stats.combo),
  a('gold1', '🏅', 'Золотая лихорадка', 'Поймайте 10 золотых', 80, 10, (s) => s.stats.gold),
  a('gold2', '👑', 'Мидас', 'Поймайте 100 золотых', 400, 100, (s) => s.stats.gold),
  a('king1', '🏰', 'Свергатель', 'Победите короля', 80, 1, (s) => s.stats.kings),
  a('king2', '⚔️', 'Гроза королей', 'Победите 13 королей', 500, 13, (s) => s.stats.kings),
  a('boom1', '💣', 'Подрывник', 'Устройте 25 взрывов', 80, 25, (s) => s.stats.boom),
  a('throw1', '🥎', 'Метатель', 'Сбейте броском 25 лунатиков', 100, 25, (s) => s.stats.thrown),
  a('throw2', '🎳', 'Боулинг', 'Сбейте броском 200 лунатиков', 400, 200, (s) => s.stats.thrown),
  a('space1', '🛰️', 'Космодром', 'Отправьте в космос 100 лунатиков', 100, 100, (s) => s.stats.space),
  a('space2', '🌠', 'Звёздный путь', 'Отправьте в космос 2000 лунатиков', 600, 2000, (s) => s.stats.space),
  a('burn1', '🧯', 'Пожарный', 'Сожгите 30 комьев королей', 120, 30, (s) => s.stats.burned),
  a('clean1', '💖', 'Без царапины', 'Пройдите 10 уровней без потерь', 120, 10, (s) => s.stats.clean),
  a('clean2', '🛡️', 'Неуязвимый', 'Пройдите 50 уровней без потерь', 500, 50, (s) => s.stats.clean),
  a('album1', '📖', 'Натуралист', 'Встретьте 10 видов', 100, 10, (s) => Object.keys(s.album).length),
  a('album2', '🔬', 'Профессор', 'Встретьте 30 видов', 500, 30, (s) => Object.keys(s.album).length),
  a('star1', '⭐', 'Звездочёт', 'Соберите 30 звёзд', 120, 30, stars),
  a('star2', '🌟', 'Созвездие', 'Соберите 120 звёзд', 400, 120, stars),
  a('star3', '💫', 'Вся Вселенная', 'Соберите 312 звёзд', 2000, 312, stars),
  a('planet1', '🚀', 'Первый рейс', 'Долетите до Луны', 60, 9, (s) => s.unlocked),
  a('planet2', '🪐', 'Кольца Сатурна', 'Долетите до Япета', 250, 57, (s) => s.unlocked),
  a('planet3', '🕳️', 'На краю бездны', 'Долетите до чёрной дыры', 600, 97, (s) => s.unlocked),
];

/** Какие награды только что заслужены; сразу отмечает их и начисляет пыль */
export function claimAwards(s: SaveData): Award[] {
  const fresh = AWARDS.filter((w) => !s.awards.includes(w.id) && w.value(s) >= w.goal);
  for (const w of fresh) {
    s.awards.push(w.id);
    s.dust += w.dust;
  }
  return fresh;
}

export interface Look {
  id: string;
  title: string;
  cost: number;
  /** Цвет образца в гардеробе */
  color: string;
}

export const SUITS: (Look & { cloth: number; trim: number; visor: number })[] = [
  { id: 'white', title: 'Классика', cost: 0, color: '#e6eaf2', cloth: 0xdfe3ea, trim: 0xe8641e, visor: 0xffb648 },
  { id: 'red', title: 'Гонщик', cost: 80, color: '#ff4a3a', cloth: 0xe8321e, trim: 0xf4f4f4, visor: 0x6ae0ff },
  { id: 'lime', title: 'Лягушонок', cost: 120, color: '#8cf03a', cloth: 0x6fd42a, trim: 0xffe14a, visor: 0xff7ac8 },
  { id: 'pink', title: 'Жвачка', cost: 160, color: '#ff7ac8', cloth: 0xff6ab8, trim: 0x7affea, visor: 0xffe04a },
  { id: 'blue', title: 'Глубина', cost: 220, color: '#3a7aff', cloth: 0x2a5cf0, trim: 0xffd23a, visor: 0x9affd8 },
  { id: 'black', title: 'Ниндзя', cost: 320, color: '#2a2c38', cloth: 0x262834, trim: 0xff2a4a, visor: 0xff3a3a },
  { id: 'violet', title: 'Волшебник', cost: 450, color: '#8a4aff', cloth: 0x7436f0, trim: 0xffd84a, visor: 0x6affff },
  { id: 'gold', title: 'Чемпион', cost: 900, color: '#ffc02a', cloth: 0xffb41e, trim: 0xffffff, visor: 0x4a7aff },
];

export const RAYS: (Look & { rgb: [number, number, number] })[] = [
  { id: 'warm', title: 'Тёплый', cost: 0, color: '#ffd08a', rgb: [1, 0.78, 0.5] },
  { id: 'ice', title: 'Ледяной', cost: 100, color: '#9ae4ff', rgb: [0.55, 0.88, 1.25] },
  { id: 'lime', title: 'Кислотный', cost: 180, color: '#a8ff4a', rgb: [0.6, 1.2, 0.35] },
  { id: 'rose', title: 'Розовый', cost: 260, color: '#ff8ad8', rgb: [1.2, 0.5, 0.95] },
  { id: 'violet', title: 'Ультрафиолет', cost: 380, color: '#a07aff', rgb: [0.75, 0.5, 1.5] },
  { id: 'rainbow', title: 'Радуга', cost: 800, color: 'linear-gradient(90deg,#ff5a5a,#ffd84a,#6aff7a,#5ac8ff,#c86aff)', rgb: [1, 1, 1] },
];

export const HATS: Look[] = [
  { id: 'none', title: 'Без шапки', cost: 0, color: '🚫' },
  { id: 'party', title: 'Колпак', cost: 90, color: '🥳' },
  { id: 'cat', title: 'Кошачьи уши', cost: 150, color: '🐱' },
  { id: 'heli', title: 'Пропеллер', cost: 240, color: '🚁' },
  { id: 'top', title: 'Цилиндр', cost: 320, color: '🎩' },
  { id: 'horns', title: 'Рожки чертёнка', cost: 420, color: '😈' },
  { id: 'crown', title: 'Корона', cost: 1000, color: '👑' },
];

/** Что умеет каждый вид: показываем при первой встрече и в альбоме */
export const HABITS: Record<string, string> = {
  'small-0': 'Идёт напрямик и щёлкает жвалами. С него всё началось.',
  'small-1': 'Огромный глаз замечает луч издалека и уворачивается.',
  'small-2': 'Гриб на ножках. Сыплет спорами и тянет к вам ручки.',
  'small-3': 'Прыгает и перелетает через низкие камни.',
  'small-4': 'Летает над всеми, ему нипочём вода и камни.',
  'small-5': 'Подержите в луче подольше, и он взорвётся вместе с соседями.',
  'small-6': 'Почти невидим, пока на него не посветишь.',
  'small-7': 'Осколок Студня. Мелкий, но настырный.',
  'small-8': 'Под лучом исчезает в дыму и возникает сбоку.',
  'medium-0': 'Мозг на ножках. Хитрый: заходит за спину.',
  'medium-1': 'Кальмар с Ио. Шлёпает щупальцами и виляет.',
  'medium-2': 'Серпорук. Быстрый и длинноногий.',
  'medium-3': 'Свернулся клубком и катится прямо на вас.',
  'medium-4': 'Медленно парит. Щупальца светятся в темноте.',
  'medium-5': 'Вылезает из любой норы и роет когтями.',
  'medium-6': 'Улетая, оставляет на планете две капельки.',
  'medium-7': 'Козлиные рога, свиной пятачок и вилы. Исчезает в дыму!',
  'large-0': 'Ходячая крепость. Разворачивается целую вечность.',
  'large-1': 'Одноглазый великан. Берегите пятки.',
  'large-2': 'Кристальный слизень. Тяжёлый и блестящий.',
  'large-3': 'Прыгает так, что трясётся земля.',
  'large-4': 'Парит на крыльях-плавниках. Очень красивый и очень опасный.',
  'large-5': 'Главный чёрт. Бросается огненными комьями и зовёт чертят.',
  // Девонские животные настоящие: про них рассказывают факты
  ...Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, `Жил на Земле в девоне. ${v.fact[0].toUpperCase()}${v.fact.slice(1)}.`])),
};
