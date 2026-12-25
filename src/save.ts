import type { DailyRow } from './daily';
import { DIFFICULTIES, type DifficultyId, LEVELS, type Mods, noMods, PER_PLANET, PLANETS, UPGRADES } from './globe/levels';
import { HATS, noStats, RAYS, type Stats, SUITS } from './meta';
import type { QualityName } from './render/pipeline';

export interface SaveData {
  /** Сколько уровней открыто, начиная с 1 */
  unlocked: number;
  /** Лучшее время каждого уровня в секундах, null - ещё не пройден */
  best: (number | null)[];
  score: number[];
  /** Звёзды за уровни, 0..3 */
  stars: number[];
  /** Рекорды бесконечного режима по планетам */
  endless: number[];
  /** Звёздная пыль: валюта мастерской и гардероба */
  dust: number;
  upgrades: Record<string, number>;
  /** Кого уже встречали: вид и сколько лопнули */
  album: Record<string, number>;
  awards: string[];
  stats: Stats;
  /** Купленные наряды и что надето */
  owned: string[];
  suit: string;
  ray: string;
  hat: string;
  volume: number;
  music: number;
  /** Выключатель в меню: музыка молчит, звуки остаются */
  musicOn: boolean;
  quality: QualityName | 'auto';
  showFps: boolean;
  /** Камера вздрагивает от взрывов */
  shake: boolean;
  /** Любимое приближение камеры: 1 - обычное */
  zoom: number;
  /** Выбранная сложность, '' - ещё не выбирали */
  difficulty: '' | DifficultyId;
  /** Заставка уже показана */
  seenIntro: boolean;
  /** В меню выбрана игра вдвоём */
  duo: boolean;
  /** Управление: auto - по тому, чем коснулись */
  controls: 'auto' | 'mouse' | 'touch';
  /** Реплики лунатиков */
  voices: boolean;
  /** Имя для таблицы рекордов и сама таблица испытаний дня */
  nick: string;
  daily: DailyRow[];
}

const KEY = 'lunatiki3.save';

function defaults(): SaveData {
  return {
    unlocked: 1,
    best: Array<number | null>(LEVELS).fill(null),
    score: Array<number>(LEVELS).fill(0),
    stars: Array<number>(LEVELS).fill(0),
    endless: PLANETS.map(() => 0),
    dust: 0,
    upgrades: {},
    album: {},
    awards: [],
    stats: noStats(),
    owned: [],
    suit: 'white',
    ray: 'warm',
    hat: 'none',
    volume: 0.8,
    music: 0.7,
    musicOn: true,
    quality: 'auto',
    showFps: false,
    shake: true,
    zoom: 1,
    difficulty: '',
    seenIntro: false,
    duo: false,
    controls: 'auto',
    voices: true,
    nick: 'Игрок',
    daily: [],
  };
}

const num = (v: unknown, lo: number, hi: number, or: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or;
const list = (v: unknown, d: number[], hi: number) => (Array.isArray(v) ? d.map((_, i) => Math.round(num(v[i], 0, hi, 0))) : d);
const counts = (v: unknown, hi: number): Record<string, number> => {
  const out: Record<string, number> = {};
  if (v && typeof v === 'object' && !Array.isArray(v))
    for (const [k, n] of Object.entries(v).slice(0, 200)) if (/^[\w-]{1,24}$/.test(k)) out[k] = Math.round(num(n, 0, hi, 0));
  return out;
};
const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length < 32).slice(0, 200) : []);

/** Имя попадает в разметку, поэтому оставляем только буквы, цифры, пробел и дефис */
export const cleanNick = (v: string) => v.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 14) || 'Игрок';

/** Читает сохранение. Испорченные или чужие данные не ломают игру */
export function parseSave(raw: string | null): SaveData {
  const d = defaults();
  if (!raw) return d;
  try {
    const s = JSON.parse(raw) as Partial<Record<keyof SaveData, unknown>>;
    d.volume = num(s.volume, 0, 1, d.volume);
    d.music = num(s.music, 0, 1, d.music);
    d.musicOn = s.musicOn !== false;
    if (['auto', 'low', 'medium', 'high'].includes(s.quality as string)) d.quality = s.quality as SaveData['quality'];
    d.showFps = s.showFps === true;
    if (!Array.isArray(s.stars)) return d;
    d.unlocked = Math.round(num(s.unlocked, 1, LEVELS, 1));
    if (Array.isArray(s.best)) d.best = d.best.map((_, i) => num((s.best as unknown[])[i], 0, 1e5, NaN) || null);
    d.score = list(s.score, d.score, 1e9);
    d.stars = list(s.stars, d.stars, 3);
    d.endless = list(s.endless, d.endless, 1e9);
    d.dust = Math.round(num(s.dust, 0, 1e9, 0));
    d.upgrades = counts(s.upgrades, 20);
    for (const u of UPGRADES) if (d.upgrades[u.id] > u.max) d.upgrades[u.id] = u.max;
    d.album = counts(s.album, 1e9);
    d.awards = words(s.awards);
    const st = counts(s.stats, 1e9);
    for (const k of Object.keys(d.stats) as (keyof Stats)[]) d.stats[k] = st[k] ?? 0;
    d.owned = words(s.owned);
    const wear = (v: unknown, all: { id: string; cost: number }[], kind: string, or: string) =>
      all.some((x) => x.id === v && (x.cost === 0 || d.owned.includes(`${kind}-${x.id}`))) ? (v as string) : or;
    d.suit = wear(s.suit, SUITS, 'suit', d.suit);
    d.ray = wear(s.ray, RAYS, 'ray', d.ray);
    d.hat = wear(s.hat, HATS, 'hat', d.hat);
    d.shake = s.shake !== false;
    d.zoom = num(s.zoom, 0.6, 1.6, d.zoom);
    if (DIFFICULTIES.some((x) => x.id === s.difficulty)) d.difficulty = s.difficulty as DifficultyId;
    d.seenIntro = s.seenIntro === true;
    d.duo = s.duo === true;
    if (s.controls === 'mouse' || s.controls === 'touch') d.controls = s.controls;
    d.voices = s.voices !== false;
    if (typeof s.nick === 'string') d.nick = cleanNick(s.nick);
    if (Array.isArray(s.daily))
      d.daily = (s.daily as Partial<DailyRow>[])
        .filter((r) => r && typeof r.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(r.day) && typeof r.name === 'string')
        .slice(0, 140)
        .map((r) => ({ day: r.day!, name: cleanNick(r.name!), score: Math.round(num(r.score, 0, 1e9, 0)), seconds: num(r.seconds, 0, 1e6, 0) }));
  } catch {
    // Не разобрали: начинаем с чистого листа
  }
  return d;
}

/** Уровень пройден: открывает следующий, запоминает лучшее. Возвращает, сколько звёзд добавилось */
export function recordWin(d: SaveData, level: number, seconds: number, score = 0, stars = 1): number {
  d.unlocked = Math.max(d.unlocked, Math.min(LEVELS, level + 2));
  const old = d.best[level];
  if (old === null || seconds < old) d.best[level] = seconds;
  d.score[level] = Math.max(d.score[level], score);
  const more = Math.max(0, stars - d.stars[level]);
  d.stars[level] += more;
  return more;
}

/** Свойства фонаря и скафандра с учётом купленного в мастерской */
export function modsOf(d: SaveData): Mods {
  const m = noMods();
  for (const u of UPGRADES) if (d.upgrades[u.id]) u.apply(m, d.upgrades[u.id]);
  return m;
}

// ── Игроки: у каждого своё сохранение, таблица испытаний дня общая ──

export interface Player {
  id: number;
  name: string;
}
interface Players {
  now: number;
  list: Player[];
}
const PLAYERS_KEY = 'lunatiki3.players';
const DAILY_KEY = 'lunatiki3.daily';
export const MAX_PLAYERS = 12;
/** Первый игрок хранится под старым ключом: прогресс из прежних сборок не теряется */
const keyOf = (id: number) => (id === 0 ? KEY : `${KEY}.${id}`);

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // хранилище запрещено настройками браузера
  }
};
const store = (key: string, text: string | null): void => {
  try {
    if (text === null) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
  } catch {
    // Сохранить негде: играть это не мешает
  }
};

/** Список игроков. null - ещё никто не назвался */
export function parsePlayers(raw: string | null): Players | null {
  try {
    const p = JSON.parse(raw ?? 'null') as Partial<Players> | null;
    if (!p || !Array.isArray(p.list)) return null;
    const list = p.list
      .filter((q) => q && Number.isInteger(q.id) && q.id >= 0 && typeof q.name === 'string')
      .slice(0, MAX_PLAYERS)
      .map((q) => ({ id: q.id, name: cleanNick(q.name) }));
    if (list.length === 0) return null;
    return { list, now: list.some((q) => q.id === p.now) ? p.now! : list[0].id };
  } catch {
    return null;
  }
}

let players: Players | null = parsePlayers(read(PLAYERS_KEY));
const keepPlayers = () => store(PLAYERS_KEY, JSON.stringify(players));

/** Назвался ли уже хоть кто-то на этом устройстве */
export const hasPlayers = () => players !== null;

function load(id: number, name: string): SaveData {
  const d = parseSave(read(keyOf(id)));
  const shared = read(DAILY_KEY);
  if (shared) d.daily = parseSave(`{"stars":[],"daily":${shared}}`).daily;
  d.nick = name;
  return d;
}

/** Версии 3.0 и 3.1 проходили планету целиком: переносим пройденные планеты и настройки */
export function inherit(raw: string | null): SaveData {
  const d = defaults();
  try {
    const s = JSON.parse(raw ?? '{}') as { won?: Record<string, number>; volume?: number; music?: boolean; voices?: boolean; shake?: boolean; quality?: string; control?: string };
    let n = 0;
    while (n < PLANETS.length && s.won?.[PLANETS[n].id]) n++;
    d.stars.fill(1, 0, n * PER_PLANET);
    d.unlocked = Math.min(LEVELS, n * PER_PLANET + 1);
    d.volume = num(s.volume, 0, 1, d.volume);
    [d.musicOn, d.voices, d.shake] = [s.music !== false, s.voices !== false, s.shake !== false];
    if (['low', 'medium', 'high'].includes(s.quality ?? '')) d.quality = s.quality as QualityName;
    if (s.control === 'pc' || s.control === 'touch') d.controls = s.control === 'pc' ? 'mouse' : 'touch';
  } catch {
    // Старое сохранение не разобрали: начинаем с чистого листа
  }
  return d;
}

export function loadSave(): SaveData {
  const p = players?.list.find((q) => q.id === players!.now);
  if (p) return load(p.id, p.name);
  const raw = read(KEY);
  return raw ? parseSave(raw) : inherit(read('lunatiki3d'));
}

export function writeSave(d: SaveData): void {
  store(keyOf(players?.now ?? 0), JSON.stringify(d));
  store(DAILY_KEY, JSON.stringify(d.daily));
}

/** Свободное ли имя (без учёта регистра) */
export const nameTaken = (name: string, except = -1) => (players?.list ?? []).some((q) => q.id !== except && q.name.toLowerCase() === cleanNick(name).toLowerCase());

/** Новый игрок начинает с нуля, но громкость, графика и управление остаются как были */
export function addPlayer(name: string, from: SaveData): SaveData {
  writeSave(from);
  const nick = cleanNick(name);
  if (!players) {
    // Первый назвавшийся забирает то, что уже наиграно на устройстве
    players = { now: 0, list: [{ id: 0, name: nick }] };
    keepPlayers();
    return { ...from, nick };
  }
  const id = Math.max(...players.list.map((q) => q.id)) + 1;
  players.list.push({ id, name: nick });
  players.now = id;
  keepPlayers();
  const { volume, music, musicOn, quality, showFps, shake, zoom, controls, voices, daily, seenIntro } = from;
  const d = { ...defaults(), nick, volume, music, musicOn, quality, showFps, shake, zoom, controls, voices, daily, seenIntro };
  writeSave(d);
  return d;
}

export function pickPlayer(id: number, from: SaveData): SaveData {
  writeSave(from);
  if (players?.list.some((q) => q.id === id)) players.now = id;
  keepPlayers();
  return loadSave();
}

/** Новое имя переходит и на прежние строки испытаний дня */
export function renamePlayer(name: string, d: SaveData): void {
  const nick = cleanNick(name);
  const p = players?.list.find((q) => q.id === players!.now);
  if (!p) return;
  for (const r of d.daily) if (r.name === p.name) r.name = nick;
  p.name = d.nick = nick;
  keepPlayers();
  writeSave(d);
}

/** Последнего игрока удалить нельзя. Возвращает сохранение того, кто остался за игрой */
export function removePlayer(id: number, from: SaveData): SaveData {
  if (!players || players.list.length < 2) return from;
  writeSave(from);
  players.list = players.list.filter((q) => q.id !== id);
  store(keyOf(id), null);
  if (players.now === id) players.now = players.list[0].id;
  keepPlayers();
  return loadSave();
}

export interface Rank extends Player {
  me: boolean;
  stars: number;
  score: number;
  pops: number;
  level: number;
}

/** Рейтинг: звёзды, при равенстве очки за все уровни */
export function ranking(now: SaveData): Rank[] {
  return (players?.list ?? [])
    .map((q) => {
      const me = q.id === players!.now;
      const d = me ? now : parseSave(read(keyOf(q.id)));
      const sum = (list: number[]) => list.reduce((x, y) => x + y, 0);
      return { ...q, me, stars: sum(d.stars), score: sum(d.score) + sum(d.endless), pops: d.stats.pops, level: d.unlocked };
    })
    .sort((a, b) => b.stars - a.stars || b.score - a.score);
}
