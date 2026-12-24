import './style.css';
import { AutoQuality } from './autoQuality';
import { Sound } from './audio/sound';
import voiceLines from './voiceLines.json';
import { addRow, type Daily, dailyOf, dayKey } from './daily';
import { digitOf, type DifficultyId, dustScale, forTwo, withDifficulty } from './difficulty';
import { Opening } from './opening';
import { Tutor } from './tutor';
import { CONFIG, type MonsterKind } from './config';
import { explain, FpsTest } from './fpsTest';
import { GpuTimer } from './gpuTimer';
import { comboGoal, countStars, endlessLevel, LEVELS, type LevelParams, noMods, PER_PLANET, type Perk, PLANETS, stageOf, type Upgrade, UPGRADES, upgradeCost } from './levels';
import { claimAwards, HABITS, type Look } from './meta';
import { QUALITY } from './render/pipeline';
import type { PlanetId } from './render/planets';
import { View } from './render/view';
import { addPlayer, hasPlayers, loadSave, modsOf, nameTaken, pickPlayer, ranking, recordWin, removePlayer, renamePlayer, type SaveData, writeSave } from './save';
import type { Monster } from './sim/monster';
import { type GameEvent, STEP, World } from './sim/world';
import * as ui from './ui';

type Mode = 'menu' | 'intro' | 'playing' | 'cards' | 'paused' | 'ending' | 'ended' | 'fps' | 'cine';

const ASPECT = 16 / 9;
/** Если кадр сильно затянулся, не пытаемся догнать больше стольких шагов физики */
const MAX_STEPS_PER_FRAME = 6;
/** Пауза между концом игры и экраном результата, чтобы успеть увидеть развязку */
const WIN_SECONDS = 3.4;
const LOSE_SECONDS = 1.6;
/** Кнопку держат дольше стольких секунд - это турболуч, короче - вспышка */
const HOLD = 0.19;

const BONUS_TITLE = { wide: 'Широкий луч', back: 'Луч за спиной', frost: 'Заморозка', shield: '+1 сердце', ally: 'Подмога!' };
const ALLY_TITLE = { fire: ['Огнемётчик', 'Жарит всех, кто рядом'], gas: ['Газовщик', 'От его газа лунатики чихают и лопаются'], hammer: ['Молотобоец', 'Бьёт молотом так, что все подлетают'] };
const WORDS = ['БУМ!', 'ШМЯК!', 'ЧПОК!', 'ПЛЮХ!', 'БАЦ!', 'ШЛЁП!', 'БДЫЩ!', 'ПУФ!'];
const KING_MOVE: Record<number, [string, string]> = {
  0: ['Таран!', 'Светите на него, пока не добежал'],
  2: ['Глыба!', 'Расколется от луча надвое'],
  3: ['Ударная волна!', 'Встретьте её лучом'],
  4: ['Взмыл в небо!', 'Сейчас спикирует: ловите в луч'],
  5: ['Двойники!', 'У ненастоящих нет тени'],
};
const KING_HELLO: Record<number, [string, string]> = {
  0: ['Король-таран', 'Разбегается и бьёт. Сбейте его светом'],
  1: ['Король-циклоп', 'Бросает комья. Сжигайте их лучом'],
  2: ['Ледяной король', 'Мечет глыбы, они раскалываются'],
  3: ['Король-жаба', 'Пускает ударные волны'],
  4: ['Небесный король', 'Пикирует с высоты'],
  5: ['Главный чёрт!', 'Прячется среди двойников'],
};
const PRAISE: Record<number, string> = { 4: 'КЛАСС!', 6: 'СУПЕР!', 8: 'МЕГА!', 11: 'УЛЬТРА!', 15: 'КОСМОС!', 20: 'ЛЕГЕНДА!' };

const TIPS = [
  'Держите левую кнопку: турболуч разгоняет монстров вдвое быстрее.',
  'Правой кнопкой хватайте бочки, камни и мелких лунатиков. Отпустите на лету, и они полетят.',
  'Прижмите лунатика лучом к стене и бегите на него: он лопнет.',
  'Король-таран мчится по прямой. Отскочите, и он врежется в стену.',
  'За горой лунатика не достать лучом. Обойдите её.',
  'Q и E вращают камеру, колёсико приближает. Из-за плеча играть страшнее, сверху удобнее.',
  'Лопните пятерых подряд без пауз, и фонарик на 4 секунды станет лазером.',
  'Подержите луч на светящемся шаре, чтобы забрать бонус.',
  'После удара король пару секунд не боится света. Переждите и светите снова.',
  'Кто-то подобрался вплотную? Щёлкните мышкой: вспышка отбросит всех сразу.',
  'У самой стены монстра не разогнать. Дайте ему отойти на пару шагов и только потом светите.',
  'Большому нужно много времени на разворот. Светите на него заранее, пока он далеко.',
  'Чёрт исчез в дыму? Ищите его сбоку: в спину он не прыгает.',
  'Замороженного лунатика можно разбить: бросьте в него другого.',
];
/** Подсказки первых уровней: [уровень, секунда, текст] */
const HINTS: [number, number, string][] = [
  [0, 1.5, 'Луч идёт за мышкой, WASD ходить. Поймайте лунатика в луч: он лопнет о стену'],
  [0, 14, 'Прижали лучом к стене? Бегите на него, и он лопнет'],
  [1, 2, 'Правая кнопка: схватите лунатика или бочку и швырните'],
  [1, 16, 'Правой кнопкой по пустому месту тоже можно вращать камеру'],
  [2, 2, 'Кристалл забирается быстрее, если держать турболуч'],
  [4, 2, 'Крутаните колёсико: камера спустится за плечо'],
];

const save = loadSave();
const sound = new Sound();
sound.muteMusic = !save.musicOn;
sound.setVolume(save.volume, save.music);
const view = new View(ui.canvas);
const gpu = new GpuTimer(view.renderer.getContext() as WebGL2RenderingContext);
const auto = new AutoQuality();

let mode: Mode = 'menu';
/** Уровень кампании или планета бесконечного режима */
let level = 0;
let endless = -1;
let world = new World(null);
let fpsTest: FpsTest | null = null;
let accumulator = 0;
let endingLeft = 0;
let losses = 0;
let shownLevel = -1;
let caughtBy: Monster | null = null;
let cursor: { x: number; y: number } | null = null;
let hitStop = 0;
let hintAt = 0;
/** Чем занята мышь */
const mouse = { left: -1, since: 0, orbit: false, x: 0, y: 0 };
const keys = new Set<string>();
/** Какая цифра сложности действует сейчас */
let digit = 5;
let duo = false;
let daily: Daily | null = null;
const devSetup: ui.DevSetup = { planet: 0, stage: 0, digit: 5, immortal: false, shop: false, duo: false, endless: false };
/** Запущено из меню разработчика: прогресс не трогаем */
let dev = false;
let tutor: Tutor | null = null;
let opening: Opening | null = null;
/** Джойстики на экране: сила 0 - не нажат */
const sticks = [
  { x: 0, y: 0, id: -1 },
  { x: 0, y: 0, id: -1 },
];
/** В приложении для Android джойстики нужны сразу, до первого касания */
let byTouch = navigator.userAgent.includes('LunatikiApp');
let padShown = false;
const hidePad = () => ui.setPad((padShown = false), false);
const touchOn = () => (save.controls === 'auto' ? byTouch : save.controls === 'touch');

// ── Экраны ──

const planetOf = (i: number) => LEVELS[i].planet as PlanetId;
const dressUp = () => view.dress(save.suit, save.ray, save.hat);

function openMenu(): void {
  toMenuScene();
  dev = false;
  duo = save.duo;
  daily = null;
  ui.showMenu(save, touchOn(), {
    play: () => chosen(() => firstTime(() => startLevel(save.unlocked - 1))),
    map: () => chosen(() => openMap()),
    daily: () => named(() => openDaily()),
    duo: (two) => {
      save.duo = two;
      writeSave(save);
      openMenu();
    },
    phone: (on) => {
      save.controls = on ? 'touch' : 'mouse';
      writeSave(save);
      layout();
      openMenu();
    },
    difficulty: () => openDifficulty(openMenu, openMenu),
    music: () => toggleMusic(openMenu),
    players: () => named(openPlayers),
    tutor: startTutor,
    dev: askDev,
    shop: openShop,
    wardrobe: openWardrobe,
    album: openAlbum,
    awards: () => ui.showAwards(save, openMenu),
    settings: openSettings,
    // Кнопка выхода нужна только в отдельной программе: во вкладке браузера её роль играет крестик
    exit: navigator.userAgent.includes('Electron') ? () => window.close() : undefined,
  });
}

function openDifficulty(then: () => void, back?: () => void): void {
  ui.showDifficulty(
    save.difficulty,
    (id: DifficultyId) => {
      save.difficulty = id;
      writeSave(save);
      then();
    },
    back,
  );
}

/** За игру сел другой: меняем всё, что зависит от сохранения */
function sit(next: SaveData): void {
  Object.assign(save, next);
  dressUp();
  view.zoom = save.zoom;
  applySettings();
}

/** Без имени в рейтинг не попасть: спрашиваем один раз на устройстве */
function named(then: () => void): void {
  if (hasPlayers()) return then();
  ui.showName(
    'Как вас зовут?',
    '',
    (name) => {
      sit(addPlayer(name, save));
      writeSave(save);
      then();
      return '';
    },
    openMenu,
  );
}

function openPlayers(): void {
  if (mode !== 'menu') toMenuScene();
  const busy = 'Такое имя уже есть';
  ui.showPlayers(ranking(save), {
    pick: (id) => {
      sit(pickPlayer(id, save));
      openMenu();
    },
    add: () =>
      ui.showName('Новый игрок', '', (name) => {
        if (nameTaken(name)) return busy;
        sit(addPlayer(name, save));
        openMenu();
        return '';
      }, openPlayers),
    rename: () =>
      ui.showName('Новое имя', save.nick, (name) => {
        const me = ranking(save).find((r) => r.me)!;
        if (nameTaken(name, me.id)) return busy;
        renamePlayer(name, save);
        openPlayers();
        return '';
      }, openPlayers),
    remove: (id) => {
      sit(removePlayer(id, save));
      openPlayers();
    },
    back: openMenu,
  });
}

/** Первый запуск: сначала имя и выбор сложности */
function chosen(then: () => void): void {
  if (!hasPlayers()) return named(() => chosen(then));
  if (save.difficulty) then();
  else openDifficulty(then, openMenu);
}

/** Самая первая игра начинается с заставки */
function firstTime(then: () => void): void {
  if (save.seenIntro || save.stars[0] > 0) return then();
  startOpening(then);
}

let afterOpening: () => void = () => {};
function startOpening(then: () => void): void {
  save.seenIntro = true;
  writeSave(save);
  afterOpening = then;
  ui.hideScreen();
  view.setPlanet('moon');
  view.night = false;
  opening = new Opening(ui.caption);
  world.aim = Math.PI / 2; // спиной к норам: первый кадр без фонаря
  useWorld(opening.world);
  mode = 'cine';
  view.cine = opening.shot;
  opening.update(0);
  sound.setTheme('moon', 2);
}

function endOpening(): void {
  if (!opening) return;
  opening = null;
  view.cine = null;
  ui.caption('');
  mode = 'menu';
  afterOpening();
}

function toggleMusic(redraw: () => void): void {
  save.musicOn = !save.musicOn;
  applySettings();
  redraw();
}

/** Пароль разработчика хранится не словом, а отпечатком. Спрашивается один раз за запуск */
const DEV_PRINT = 1059666944;
let devOpen = false;
const print = (text: string) => [...text].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);

function askDev(): void {
  if (devOpen) return openDev();
  ui.showPassword((text) => {
    if (print(text.trim()) !== DEV_PRINT) {
      sound.play('deny');
      return false;
    }
    devOpen = true;
    openDev();
    return true;
  }, openMenu);
}

function openDev(): void {
  if (mode !== 'menu') toMenuScene(PLANETS[devSetup.planet].id as PlanetId);
  dev = duo = false;
  daily = null;
  const look = (p: number) => {
    view.setPlanet(PLANETS[p].id as PlanetId);
    sound.setTheme(PLANETS[p].id, 0);
  };
  look(devSetup.planet);
  ui.showDev(devSetup, look, { play: startDev, back: openMenu });
}

/** Обучение запускается только из меню и на прохождение не влияет */
function startTutor(): void {
  dev = duo = false;
  daily = null;
  level = shownLevel = 0;
  endless = -1;
  begin(LEVELS[0], 'moon', true);
  tutor = new Tutor(world, view.yaw);
  ui.announce('Обучение', 'Повторяйте то, что показано внизу');
}

function startDev(): void {
  dev = true;
  duo = devSetup.duo;
  if (devSetup.endless) startEndless(devSetup.planet);
  else startLevel(devSetup.planet * PER_PLANET + devSetup.stage);
}

function openDaily(last: Parameters<typeof ui.showDaily>[2] = null): void {
  if (mode !== 'menu') toMenuScene();
  dev = duo = false;
  const d = last && daily ? daily : dailyOf(dayKey(new Date()));
  daily = null;
  view.setPlanet(PLANETS[d.planet].id as PlanetId);
  ui.showDaily(save, d, last, { play: () => startDaily(d), back: openMenu, players: () => named(openPlayers) });
}

function startDaily(d: Daily): void {
  daily = d;
  endless = d.planet;
  level = d.planet * PER_PLANET;
  begin(d.level, planetOf(level), true);
  ui.announce('Испытание дня', d.rules.map((r) => r.title).join(' и '));
}

function toMenuScene(planet: PlanetId = planetOf(mode === 'menu' ? save.unlocked - 1 : level)): void {
  opening = null;
  view.cine = null;
  ui.caption('');
  stopTutor();
  hidePad();
  view.setPlanet(planet);
  view.night = false;
  if (mode !== 'menu') view.lookAtGame(false);
  mode = 'menu';
  fpsTest = null;
  useWorld(menuWorld());
  ui.setHud(null);
  sound.setTheme('menu', 0);
}

/** В меню монстры стоят в темноте и жмурятся, если на них посветить */
function menuWorld(only?: [MonsterKind, number]): World {
  const w = new World(null, { frozen: true, invulnerable: true, seed: 11 });
  const cast: [MonsterKind, number, number, number][] = only
    ? [[only[0], only[1], ...({ small: [-1.9, 0.2], medium: [-2.1, -1.2], large: [-2.4, -5] } as const)[only[0]]] as [MonsterKind, number, number, number]]
    : [
        ['large', 5, 2.6, -9.5], ['medium', 7, -3.4, -5.2], ['small', 8, -2.0, -1.4], ['medium', 4, -6.4, -7.5], ['large', 4, -9.5, -9.8],
        ['small', 3, -4.3, 0.4], ['medium', 5, 6.8, -6.5], ['small', 4, -7.2, -2.4], ['small', 1, 1.2, -4.2],
      ];
  for (const [kind, species, x, z] of cast) {
    const m = w.addMonster(kind, x, z, true);
    m.species = species;
    if ((kind === 'small' && species === 4) || (kind !== 'small' && species === 4)) m.y = only ? 0.5 : 1.8;
  }
  return w;
}

function openMap(planet = Math.floor((save.unlocked - 1) / PER_PLANET)): void {
  if (mode !== 'menu') toMenuScene();
  ui.showMap(save, planet, {
    play: startLevel,
    endless: startEndless,
    look: (p) => {
      view.setPlanet(PLANETS[p].id as PlanetId);
      sound.setTheme(PLANETS[p].id, 0);
    },
    back: openMenu,
  });
}

function openShop(): void {
  const buy = (u: Upgrade) => {
    const n = save.upgrades[u.id] ?? 0;
    const cost = upgradeCost(u, n);
    if (n >= u.max || save.dust < cost) return sound.play('deny');
    save.dust -= cost;
    save.upgrades[u.id] = n + 1;
    sound.play('buy');
    writeSave(save);
    openShop();
  };
  ui.showShop(save, UPGRADES, buy, openMenu);
}

function openWardrobe(): void {
  const pick = (kind: 'suit' | 'ray' | 'hat', item: Look) => {
    const key = `${kind}-${item.id}`;
    if (item.cost > 0 && !save.owned.includes(key)) {
      if (save.dust < item.cost) return sound.play('deny');
      save.dust -= item.cost;
      save.owned.push(key);
      sound.play('buy');
    } else sound.play('pick');
    save[kind] = item.id;
    dressUp();
    writeSave(save);
    openWardrobe();
  };
  ui.showWardrobe(save, pick, openMenu);
}

function openAlbum(): void {
  const cards = (['small', 'medium', 'large'] as const).flatMap((kind) =>
    view.species[kind].map((s, i) => ({ key: `${kind}-${i}`, title: s.title, text: HABITS[`${kind}-${i}`], color: s.slime, kind, i })),
  );
  ui.showAlbum(save, cards, (c) => {
    const w = menuWorld([c.kind, c.i]);
    w.aim = w.prevAim = w.targetAim = Math.PI * 0.92;
    w.monsters[0].heading = w.monsters[0].prevHeading = 1.15;
    world = w;
    view.setWorld(w);
  }, openMenu);
}

function openSettings(): void {
  const back = mode === 'paused' ? showPause : openMenu;
  const now = QUALITY_TITLES[view.qualityName];
  const info =
    save.quality !== 'auto'
      ? ''
      : auto.cap > 0
        ? `Сейчас: ${now}. Кадры ограничивает монитор: больше ${auto.cap} в секунду он не показывает.`
        : `Сейчас: ${now}. Игра сама снизит качество, если кадров станет мало.`;
  ui.showSettings(save, info, applySettings, {
    back,
    fpsTest: mode === 'paused' ? undefined : startFpsTest,
    intro:
      mode === 'paused'
        ? undefined
        : () => startOpening(openMenu),
    unlock: () => {
      save.unlocked = LEVELS.length;
      sound.play('award');
      writeSave(save);
      openSettings();
    },
  });
}

const QUALITY_TITLES = { high: 'высокая', medium: 'средняя', low: 'низкая' };

function applySettings(): void {
  sound.muteMusic = !save.musicOn;
  sound.setVolume(save.volume, save.music);
  const want = save.quality === 'auto' ? auto.level : save.quality;
  if (want !== view.qualityName) view.setQuality(want);
  if (!save.showFps) ui.setFps('');
  view.lively = save.lively;
  sound.voices = save.voices;
  layout();
  writeSave(save);
}

function begin(params: LevelParams, planet: PlanetId, fresh: boolean): void {
  digit = daily ? 5 : dev ? devSetup.digit : digitOf(save.difficulty);
  let rules = withDifficulty(params, digit);
  if (duo) rules = forTwo(rules);
  const mods = daily ? noMods() : modsOf(save);
  if (dev && devSetup.shop) for (const u of UPGRADES) u.apply(mods, u.max - (save.upgrades[u.id] ?? 0));
  useWorld(new World(rules, { seed: daily ? daily.seed : Math.floor(Math.random() * 2 ** 31), mods, duo, invulnerable: dev && devSetup.immortal }));
  stopTutor();
  view.setPlanet(planet);
  view.night = params.twist === 'night';
  view.zoom = save.zoom;
  if (fresh) view.resetYaw();
  // Новая планета: сначала показываем горизонт и небо, потом камера взлетает
  if (fresh) view.lookAtGame(false, true);
  view.lookAtGame(true, false, fresh ? 1.6 : 0);
  mode = 'intro';
  hintAt = 0;
  hitStop = 0;
  ui.hideScreen();
  sound.setTheme(planet, 1);
}

function startLevel(index: number): void {
  const fresh = mode === 'menu' || endless >= 0 || index !== shownLevel;
  level = shownLevel = index;
  endless = -1;
  begin(LEVELS[level], planetOf(level), fresh);
  const s = stageOf(level);
  ui.announce(`${PLANETS[Math.floor(level / PER_PLANET)].title} ${(level % PER_PLANET) + 1}. ${s.title}`, s.hint);
}

function startEndless(planet: number): void {
  endless = planet;
  level = planet * PER_PLANET;
  begin(endlessLevel(planet), planetOf(level), true);
  ui.announce('Бесконечный режим', `${PLANETS[planet].title}. Рекорд: ${save.endless[planet].toLocaleString('ru-RU')}`);
}

const restart = () => (tutor ? startTutor() : daily ? startDaily(daily) : endless >= 0 ? startEndless(endless) : startLevel(level));

function startFpsTest(): void {
  fpsTest = new FpsTest();
  gpu.total = gpu.count = 0;
  useWorld(fpsTest.world);
  mode = 'fps';
  view.lookAtGame(true, true);
  ui.hideScreen();
}

function stopTutor(): void {
  tutor = null;
  ui.setTutor(null);
}

function showPause(): void {
  const how = tutor ? 'Обучение' : daily ? 'Испытание дня' : `Сложность ${digit} из 10${duo ? '. Второй игрок: стрелки ходить, N и M луч, правый Shift турбо, Enter вспышка' : ''}`;
  ui.showPause(how, save.musicOn, { music: () => toggleMusic(showPause), dev: dev ? openDev : undefined, resume, restart, settings: openSettings, menu: openMenu });
}

function pause(): void {
  if (mode !== 'playing' && mode !== 'intro') return;
  mode = 'paused';
  letGo();
  showPause();
}

function resume(): void {
  if (mode !== 'paused') return;
  mode = view.flying ? 'intro' : 'playing';
  ui.hideScreen();
}

/** Отпустить всё, что держит мышь: иначе после паузы кнопка «залипнет» */
function letGo(): void {
  mouse.left = -1;
  mouse.orbit = false;
  world.wantTurbo = false;
  if (world.p2) world.p2.wantTurbo = false;
  for (const p of world.players) p.walkX = p.walkZ = 0;
  world.release();
  keys.clear();
  for (const s of sticks) s.id = -1;
}

function useWorld(next: World): void {
  next.aim = next.prevAim = next.targetAim = world.aim;
  if (next.p2) next.p2.aim = next.p2.prevAim = next.p2.targetAim = next.aim + Math.PI;
  world = next;
  accumulator = 0;
  mouse.left = -1;
  view.setWorld(world);
}

let offered: Perk[] = [];
function offerCards(perks: Perk[]): void {
  mode = 'cards';
  offered = perks;
  letGo();
  sound.play('card');
  ui.showCards(perks, takeCard);
}

function takeCard(i: number): void {
  if (mode !== 'cards' || !offered[i]) return;
  world.take(offered[i]);
  ui.addPerk(offered[i]);
  sound.play('pick');
  mode = 'playing';
  ui.hideScreen();
}

/** Подсчёт после уровня: пыль, счётчики, награды */
function settle(won: boolean): { dust: number } {
  const t = save.stats;
  const w = world.tally;
  t.combo = Math.max(t.combo, world.bestCombo);
  t.gold += w.gold;
  t.boom += w.boom;
  t.thrown += w.thrown;
  t.laser += w.laser;
  t.flash += w.flash;
  t.burned += w.burned;
  t.cards += world.cardsTaken;
  t.seconds += Math.round(world.time);
  if (won && world.hitsTaken === 0) t.clean++;
  const dust = Math.round(world.dust * dustScale(digit));
  save.dust += dust;
  return { dust };
}

function celebrateAwards(): void {
  for (const a of claimAwards(save)) {
    ui.toast(`${a.icon} ${a.title}`, `${a.text}. +${a.dust} пыли`);
    sound.play('award');
  }
  writeSave(save);
}

function finish(): void {
  mode = 'ended';
  hidePad();
  if (dev) {
    const won = world.status === 'won';
    const text = `Сложность <strong>${digit}</strong>, время <strong>${ui.clock(world.time)}</strong>, потеряно сердец: <strong>${world.hitsTaken}</strong>, лучшая серия: <strong>${world.bestCombo}</strong>, очки: <strong>${world.score.toLocaleString('ru-RU')}</strong>.`;
    return ui.showDevEnd(won, text, {
      again: restart,
      next: () => {
        const next = (devSetup.planet * PER_PLANET + devSetup.stage + 1) % LEVELS.length;
        devSetup.planet = Math.floor(next / PER_PLANET);
        devSetup.stage = next % PER_PLANET;
        startDev();
      },
      dev: openDev,
    });
  }
  if (daily) {
    settle(false);
    const row = { day: daily.key, name: save.nick, score: world.score, seconds: world.time };
    const place = addRow(save.daily, row);
    celebrateAwards();
    return openDaily({ score: world.score, seconds: world.time, place });
  }
  const { dust } = settle(world.status === 'won');
  if (endless >= 0) {
    const old = save.endless[endless];
    if (!duo) save.endless[endless] = Math.max(old, world.score);
    celebrateAwards();
    return ui.showEndless({ seconds: world.time, score: world.score, record: !duo && world.score > old && old > 0, dust, pops: world.popped }, restart, () => {
      const p = endless;
      toMenuScene();
      openMap(p);
    });
  }
  if (world.status === 'lost') {
    const who = caughtBy ? (caughtBy.hits ? 'Король' : view.speciesOf(caughtBy).title) : 'Лунатик';
    celebrateAwards();
    ui.showLose(world.score, dust, who, TIPS[losses++ % TIPS.length], restart, openMenu);
    return;
  }
  const stars = countStars(level, world.hitsTaken, world.bestCombo);
  const more = recordWin(save, level, world.time, world.score, stars);
  const bonus = Math.round(more * 15 * (1 + Math.floor(level / PER_PLANET) * 0.3));
  save.dust += bonus;
  celebrateAwards();
  const last = level === LEVELS.length - 1;
  const p = Math.floor(level / PER_PLANET);
  ui.showWin(
    {
      title: level % PER_PLANET === PER_PLANET - 1 ? `${PLANETS[p].title} свободна!`.replace(/(Марс|Меркурий|Япет|Тритон|Плутон|Край бездны) свободна/, '$1 свободен') : 'Уровень пройден!',
      stars,
      combo: world.bestCombo,
      need: comboGoal(level),
      clean: world.hitsTaken === 0,
      seconds: world.time,
      score: world.score,
      dust: dust + bonus,
      last,
      next: last ? '' : stageOf(level + 1).title,
    },
    {
      next: () => (last ? openMenu() : startLevel(level + 1)),
      again: restart,
      menu: () => {
        toMenuScene();
        openMap(p);
      },
    },
    (i) => sound.play('star', 0, i),
  );
}

// ── Игровой цикл ──

/** Делает из времени кадра целое число одинаковых шагов физики */
function simulate(dt: number): void {
  accumulator = Math.min(accumulator + dt, STEP * MAX_STEPS_PER_FRAME);
  while (accumulator >= STEP) {
    accumulator -= STEP;
    if (mode === 'fps') fpsTest!.update();
    else if (mode === 'cine') void 0;
    else if (touchOn() && sticks[duo ? 0 : 1].id >= 0) aimByStick(sticks[duo ? 0 : 1]);
    else if (cursor && !(touchOn() && mode === 'playing' && touches.size === 0)) {
      world.targetAim = view.aimAngle(cursor.x, cursor.y) ?? world.targetAim;
      Object.assign(world.hand, view.groundPoint(cursor.x, cursor.y));
    }
    if (world.p2 && mode === 'playing') aimSecond(STEP);
    world.step();
    let perks: Perk[] | null = null;
    for (const e of world.takeEvents()) {
      view.handle(e);
      if (mode === 'menu') continue;
      if (e.type === 'throw') tutor?.threw();
      if (e.type === 'win' || e.type === 'lose') {
        mode = 'ending';
        letGo();
        endingLeft = e.type === 'win' ? WIN_SECONDS : LOSE_SECONDS;
        if (e.type === 'win') {
          sound.win();
          view.party = true;
          view.celebrate();
        } else {
          caughtBy = e.monster;
          sound.lose();
        }
        accumulator = 0;
        return;
      }
      if (e.type === 'cards') perks = e.perks;
      else hear(e);
    }
    if (perks) return offerCards(perks);
  }
}

/** Джойстик показывает направление на экране, а поле может быть повёрнуто */
const stickAngle = (s: { x: number; y: number }) => view.facing + Math.atan2(s.x, -s.y);

function aimByStick(s: { x: number; y: number }): void {
  const k = Math.hypot(s.x, s.y);
  if (k > 0.2) world.targetAim = stickAngle(s);
  // Схваченное держится перед фонарём: дальше отвёл джойстик, дальше и груз
  const d = 3.5 + k * 6;
  world.hand.x = world.me.x + Math.cos(world.aim) * d;
  world.hand.z = world.me.z + Math.sin(world.aim) * d;
}

const gamepad = () => navigator.getGamepads?.().find((g) => g?.connected) ?? null;

/** Фонарь второго игрока: N и M, правый стик геймпада или правый джойстик на экране */
function aimSecond(dt: number): void {
  const p = world.p2!;
  const turn = (keys.has('KeyM') ? 1 : 0) - (keys.has('KeyN') ? 1 : 0);
  p.targetAim += turn * CONFIG.duo.turn * (Math.PI / 180) * dt;
  p.wantTurbo = keys.has('ShiftRight');
  const s = sticks[1];
  if (s.id >= 0 && Math.hypot(s.x, s.y) > 0.2) p.targetAim = stickAngle(s);
  const pad = gamepad();
  if (pad) {
    const [, , x, y] = pad.axes;
    if (Math.hypot(x, y) > 0.35) p.targetAim = view.facing + Math.atan2(x, -y);
    if (pad.buttons[7]?.pressed) p.wantTurbo = true;
    if (pad.buttons[0]?.pressed) world.flash();
  }
}

let quietUntil = 0;
type Mood = 'scare' | 'hello' | 'near' | 'tease' | 'king';

/** Лунатик говорит то, что написано в облачке. Убегая, каждый вид кричит своё. В толпе говорят реже */
function say(m: Monster, mood: Mood, chance: number): boolean {
  if (!save.voices || mode === 'fps' || world.time < quietUntil || Math.random() > chance * (1 - view.crowding * 0.8)) return false;
  const sp = view.speciesOf(m);
  // Марсианский король с виду серпорук, а не панцирник: ему королевские реплики
  const king = mood === 'king' || (mood === 'scare' && m.kind !== sp.kind);
  const key = king ? 'king' : mood === 'scare' ? `${m.kind}-${m.species}` : `${mood}-${m.kind}`;
  const list = (voiceLines as Record<string, string[]>)[key];
  const i = Math.floor(Math.random() * list.length);
  const seconds = sound.speak(key, i, m.x / world.radius);
  quietUntil = world.time + Math.max(0.9, seconds + 0.35) + view.crowding * 1.5;
  ui.popup(...at(m.x, sp.height * sp.size * m.radius + 0.9 + m.y, m.z), list[i], 'say');
  return true;
}

const at = (x: number, y: number, z: number): [number, number] => {
  const p = view.project(x, y, z);
  return [(p.x + 1) / 2, (1 - p.y) / 2];
};

/** Звук и всплывающие надписи для одного события */
function hear(e: GameEvent): void {
  const R = world.radius;
  switch (e.type) {
    case 'flash':
      return sound.flash();
    case 'meteorWarn':
      return sound.meteorWarn(e.meteor.x / R, e.meteor.left);
    case 'meteorHit':
      return sound.meteorHit(e.meteor.x / R, e.meteor.kind === 'bomb' ? 0.6 : 1);
    case 'laser':
      ui.announce('ЛАЗЕР!', 'Водите лучом: всё лопается от касания');
      return sound.flash();
    case 'splash':
      return e.chunk.heavy ? sound.play('plop', e.chunk.x / R) : sound.bump(e.chunk.x / R, 0.2);
    case 'shield':
      ui.hurt();
      hitStop = 0.09;
      if (mode !== 'fps') ui.popup(0.5, 0.42, 'Ай! Минус сердце', 'bad');
      {
        const joker = world.monsters.find((o) => o.emergeLeft === 0 && !o.gold);
        quietUntil = 0;
        if (joker) say(joker, 'tease', 3);
      }
      return sound.play('hurt');
    case 'twister':
      ui.announce(e.twister.ice ? 'Ледяной вихрь' : 'Пыльный вихрь', e.twister.ice ? 'Замораживает лунатиков на 5 секунд' : 'Он швыряет монстров о стену');
      return e.twister.ice ? sound.play('freeze') : sound.meteorHit(0, 0.4);
    case 'quake':
      ui.announce('Планетотрясение!', 'Лунатики падают в трещину');
      return sound.play('quake');
    case 'geyser':
      ui.announce('Гейзеры!', 'Кто взлетит, тот лопнет');
      return sound.play('geyser', e.geyser.x / R);
    case 'volcano':
      ui.announce('Извержение!', 'Лава прорывается на площадку');
      return sound.play('volcano');
    case 'ally': {
      const [title, text] = ALLY_TITLE[e.ally.kind];
      ui.announce(title, text);
      return sound.play('ally', e.ally.x / R);
    }
    case 'allyLeave':
      return sound.play('allyLeave', e.ally.x / R);
    case 'slam':
      hitStop = 0.05;
      return sound.play('slam', e.ally.x / R);
    case 'gas':
      return sound.play('gas', e.cloud.x / R);
    case 'boom':
      ui.popup(...at(e.x, 2, e.z), 'БАБАХ!', 'word');
      hitStop = 0.05;
      return sound.play('boom', e.x / R);
    case 'crystal':
      ui.popup(...at(e.crystal.x, 2, e.crystal.z), `Кристалл ${world.collected}`, 'hot');
      return sound.play('crystal', e.crystal.x / R);
    case 'grab':
    case 'throw':
      return sound.play(e.type, world.hand.x / R);
    case 'ballThrow':
      if (e.ball.kind !== 'ball' && kingShown < 3) {
        kingShown++;
        ui.announce(...KING_MOVE[e.ball.from.species]);
      }
      return sound.play(e.ball.kind === 'wave' ? 'slam' : 'ball', e.ball.x / R);
    case 'ballBurn':
      ui.popup(...at(e.ball.x, 2, e.ball.z), e.ball.kind === 'wave' ? 'Погасла!' : e.ball.kind === 'shard' ? 'Раскололась!' : 'Сожжён!', '');
      return sound.play('burn', e.ball.x / R);
    case 'bonusDrop':
    case 'bonus':
      ui.popup(...at(e.bonus.x, 2, e.bonus.z), BONUS_TITLE[e.bonus.kind], e.type === 'bonus' ? 'hot' : '');
      return e.type === 'bonus' ? sound.gold() : sound.ready();
    case 'king':
      kingShown = 0;
      ui.announce(...KING_HELLO[e.monster.species]);
      quietUntil = 0;
      say(e.monster, 'king', 9);
      sound.setTheme(planetOf(level), 2);
      return sound.lose();
    case 'crack':
      sound.pop('large', 0.4, 0);
      hitStop = 0.1;
      return ui.announce('Есть удар!', `Осталось: ${e.monster.hits}`);
    case 'win':
    case 'lose':
    case 'cards':
      return;
  }
  const m = e.monster;
  const pan = m.x / R;
  switch (e.type) {
    case 'kingMove':
      if (m.move !== 'dive' && kingShown < 3) {
        kingShown++;
        ui.announce(...KING_MOVE[m.species]);
      }
      return m.move === 'dive' ? sound.play('fell', pan) : void say(m, 'king', 0.8);
    case 'kingStop':
      ui.popup(...at(m.x, 3, m.z), 'Сбит!', 'hot');
      hitStop = 0.08;
      return sound.play('slam', pan);
    case 'double':
      if (kingShown++ < 2) ui.announce(...KING_MOVE[5]);
      return sound.play('blink', pan);
    case 'fakeGone':
      ui.popup(...at(m.x, 3, m.z), 'Двойник!', '');
      return sound.play('blink', pan);
    case 'squash':
      ui.popup(...at(m.x, 2.6, m.z), 'ПРИЖАТ!', 'word');
      hitStop = 0.06;
      return sound.play('slam', pan);
    case 'hill':
      ui.popup(...at(m.x, 2.6, m.z), 'Об гору!', 'sneeze');
      return sound.bump(pan, 1);
    case 'smash':
      if (Math.random() < 1 - view.crowding * 0.5) ui.popup(...at(m.x, 1.4, m.z), 'Шмяк слизью!', 'sneeze');
      return sound.play('plop', pan);
  }
  const big = m.kind === 'large' ? 1 : m.kind === 'medium' ? 0.5 : 0;
  const sp = view.speciesOf(m);
  switch (e.type) {
    case 'pop': {
      sound.pop(m.kind, sp.voice, pan);
      if (m.gold) sound.gold();
      if (mode === 'fps' || mode === 'cine') return;
      if (m.hits) {
        if (!dev) save.stats.kings++;
        sound.setTheme(planetOf(level), 1);
      }
      if (!dev) {
        save.stats.pops++;
        const key = `${m.kind}-${m.species}`;
        save.album[key] = (save.album[key] ?? 0) + 1;
      }
      if (m.kind === 'large' || m.hits) hitStop = 0.08;
      if (e.combo > 1) sound.combo(e.combo);
      const [x, y] = at(m.x, 1.5 + m.y, m.z);
      ui.popup(x, y, `+${e.score.toLocaleString('ru-RU')}`, e.combo > 2 || m.gold ? 'hot' : '');
      if (Math.random() < (big > 0 ? 1 : 0.25) * (1 - view.crowding * 0.8)) ui.popup(x + (Math.random() - 0.5) * 0.08, y - 0.05, WORDS[Math.floor(Math.random() * WORDS.length)], 'word');
      if (PRAISE[e.combo]) {
        ui.praise(PRAISE[e.combo], e.combo);
        sound.play('word', 0, e.combo / 20);
      }
      return;
    }
    case 'scare':
      return say(m, 'scare', 0.7) ? undefined : sound.scare(m.kind, m.species, sp.voice, pan);
    case 'bump':
      return sound.bump(pan, m.kind === 'large' ? 1 : 0.3);
    case 'sneeze':
      ui.popup(...at(m.x, 1.8 + m.radius, m.z), 'Апчхи!', 'sneeze');
      return sound.play('sneeze', pan, 1 - big);
    case 'emerge': {
      const key = `${m.kind}-${m.species}`;
      if (!m.gold && mode !== 'fps' && mode !== 'cine' && !dev && !tutor && save.album[key] === undefined) {
        save.album[key] = 0;
        ui.toast(`Новый лунатик: ${sp.title}`, HABITS[key] ?? '', sp.slime);
      }
      say(m, 'hello', 0.3);
      return m.gold ? sound.gold() : sound.emerge(m.kind, pan);
    }
    case 'leave':
      return;
    case 'undig':
      return sound.play('dig', pan, big);
    default:
      return sound.play(e.type, pan, big);
  }
}

let kingShown = 0;

/** Опасность растёт, когда неосвещённый монстр подходит ближе */
function tension(): number {
  let t = 0;
  for (const m of world.monsters)
    if (m.emergeLeft === 0 && !m.lit && !m.gold && m.ice === 0) t = Math.max(t, 1 - (Math.hypot(m.x - world.me.x, m.z - world.me.z) - m.radius) / 9);
  return t;
}

/** WASD и стрелки ходят, Q и E крутят камеру */
function steer(dt: number): void {
  const on = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0);
  const turn = on('KeyE') - on('KeyQ');
  const zoom = on('Minus', 'PageDown') - on('Equal', 'PageUp');
  // «Вперёд» - туда, куда смотрит камера
  const go = (who: { walkX: number; walkZ: number }, side: number, ahead: number) => {
    const [c, s] = [Math.cos(view.facing), Math.sin(view.facing)];
    who.walkX = c * ahead - s * side;
    who.walkZ = s * ahead + c * side;
  };
  const solo = duo ? [] : ['Arrow'];
  const key = (letter: string, arrow: string) => on(`Key${letter}`, ...solo.map((a) => a + arrow));
  const stick = sticks[0];
  if (!duo && stick.id >= 0) go(world.me, stick.x, -stick.y);
  else go(world.me, key('D', 'Right') - key('A', 'Left'), key('W', 'Up') - key('S', 'Down'));
  if (world.p2) {
    const pad = gamepad();
    const [px, py] = pad ? pad.axes : [0, 0];
    if (Math.hypot(px, py) > 0.25) go(world.p2, px, -py);
    else go(world.p2, on('ArrowRight') - on('ArrowLeft'), on('ArrowUp') - on('ArrowDown'));
  }
  if (turn || zoom) {
    view.orbit(turn * dt * 1.7, zoom * dt * 0.75);
    if (zoom) save.zoom = view.zoom;
  }
}

function hud(): void {
  const king = world.king && world.king.hits > 0 && world.monsters.includes(world.king) ? world.king : null;
  const goal = world.goal;
  const left = Math.max(0, world.amount - world.time);
  const [big, small] = king
    ? [`${king.hits}`, 'ударов до победы']
    : endless >= 0
      ? [ui.clock(world.time), 'продержались']
      : goal === 'survive'
        ? [ui.clock(Math.ceil(left)), 'осталось продержаться']
        : goal === 'collect'
          ? [`${world.collected}/${world.amount}`, 'кристаллов']
          : goal === 'gold'
            ? [`${world.collected}/${world.amount}`, 'золотых поймано']
            : [`${Math.max(0, world.remaining)}`, 'лунатиков осталось'];
  ui.setHud({
    title: tutor ? 'Обучение' : daily ? 'Испытание дня' : endless >= 0 ? `${PLANETS[endless].title}. Бесконечный` : `${PLANETS[Math.floor(level / PER_PLANET)].title} ${(level % PER_PLANET) + 1}. ${LEVELS[level].name}`,
    left: big,
    total: small,
    score: world.score,
    combo: world.combo,
    comboLeft: Math.max(0, world.comboLeft) / CONFIG.score.comboSeconds,
    charge: world.charge / world.flashCost,
    battery: world.battery,
    overheat: world.overheat,
    hearts: world.shields + 1,
    dust: Math.round(world.dust),
    xp: world.xp / world.cardCost,
  });
}

let last = performance.now();
let wasReady = true;
let fpsFrames = 0;
let fpsSince = last;

function frame(now: number): void {
  requestAnimationFrame(frame);
  tick(Math.max(0, (now - last) / 1000), now);
  last = now;
}

function tick(dt: number, now: number): void {
  const started = performance.now();
  if (mode === 'intro' && !view.flying) mode = 'playing';
  const live = mode === 'playing' || mode === 'fps' || mode === 'menu' || mode === 'cine';
  if (opening) {
    opening.update(dt);
    if (opening.done) endOpening();
  }
  let pace = 1;
  if (hitStop > 0) {
    // Сильный удар на мгновение почти останавливает время
    hitStop -= dt;
    pace = 0.12;
  }
  if (mode === 'playing') {
    steer(dt);
    if (mouse.left >= 0 && (mouse.left += dt) > HOLD) world.wantTurbo = true;
    if (tutor) {
      if (tutor.step?.icon === 'grab' && world.props.length === 0 && !world.grabbed) world.props.push({ id: 9000, kind: 'rock', x: world.me.x * 0.3 + Math.cos(world.aim + 0.5) * 5, z: world.me.z * 0.3 + Math.sin(world.aim + 0.5) * 5, vx: 0, vz: 0, y: 6, radius: 0.65, spin: 0, held: false });
      if (tutor.update(dt, view.yaw)) {
        sound.play('star', 0, tutor.progress[0] / 4);
        ui.popup(0.5, 0.3, 'Отлично!', 'hot');
      }
      ui.setTutor(tutor, touchOn());
      if (!tutor.step) return endTutor();
    }
    near();
    for (const [l, s, text] of HINTS)
      if (!tutor && !dev && !duo && endless < 0 && l === level && save.stars[level] === 0 && hintAt < s && world.time >= s) {
        hintAt = s;
        ui.hint(text);
      }
  }
  if (live) simulate(dt * pace);
  if (mode === 'ending' && (endingLeft -= dt) <= 0) finish();

  let shown = mode === 'paused' ? 0 : Math.min(dt, 0.1) * pace;
  if (mode === 'cards') shown *= 0.15;
  if (mode === 'menu') view.prepare(5);
  // До отрисовки: смена качества очищает холст, и после неё кадр остался бы чёрным
  if (save.quality === 'auto' && mode !== 'fps' && document.hasFocus()) {
    const next = auto.frame(dt);
    if (next && next !== view.qualityName) view.setQuality(next);
  }
  gpu.begin();
  view.render(live ? accumulator / STEP : 1, shown);
  gpu.end();
  if (world.allies.some((a) => a.active) && live) sound.play('flame');
  sound.setTension(mode === 'playing' ? tension() : 0);
  sound.energy = mode === 'playing' ? Math.min(1, world.combo / 8) : 0;
  sound.update(mode === 'playing' || mode === 'intro');

  if (mode === 'fps') {
    ui.setHud({ title: 'Проверка FPS', left: `${Math.round(fpsTest!.progress * 100)}%`, total: '', score: 0, combo: 0, comboLeft: 0, charge: 0, battery: 1, overheat: false, hearts: 1, dust: 0, xp: 0 });
    const result = fpsTest!.record(dt, performance.now() - started, gpu.ms);
    if (result) {
      toMenuScene();
      const info = `${CONFIG.fpsTest.monsters} монстров, графика ${QUALITY_TITLES[view.qualityName]}, картинка ${view.resolution}. ${view.gpuName}`;
      ui.showFpsResult(result, info, explain(result, view.qualityName === 'low'), startFpsTest, openSettings);
    }
  } else if (mode === 'intro' || mode === 'ended' || mode === 'cine') {
    ui.setHud(null);
  } else if (mode !== 'menu') {
    hud();
    ui.placeRing(...at(world.me.x, 0.9, world.me.z), mode === 'playing' && view.zoom > 0.35);
    if (world.flashReady && !wasReady && world.popped > 0) sound.ready();
    wasReady = world.flashReady;
  }

  const pad = touchOn() && mode === 'playing';
  if (pad !== padShown) ui.setPad((padShown = pad), duo);

  fpsFrames++;
  if (now - fpsSince >= 500) {
    if (save.showFps) ui.setFps(`${Math.round((fpsFrames * 1000) / (now - fpsSince))} FPS`);
    fpsFrames = 0;
    fpsSince = now;
  }
}


function endTutor(): void {
  stopTutor();
  letGo();
  mode = 'ended';
  sound.win();
  hidePad();
  ui.showTutorEnd(() => chosen(() => startLevel(save.unlocked - 1)), openMenu);
}

/** Подобравшийся вплотную ехидничает */
function near(): void {
  const m = world.monsters.find((o) => o.emergeLeft === 0 && !o.lit && !o.gold && !o.fake && o.ice === 0 && Math.hypot(o.x - world.me.x, o.z - world.me.z) - o.radius < 3);
  if (m) say(m, 'near', 0.02);
}

/** Картинка всегда 16:9, на экранах других пропорций остаются чёрные поля */
function layout(): void {
  const w = Math.min(window.innerWidth, window.innerHeight * ASPECT);
  const h = w / ASPECT;
  ui.stage.style.width = `${w}px`;
  ui.stage.style.height = `${h}px`;
  ui.stage.style.setProperty('--u', `${h / 100}px`);
  ui.stage.classList.toggle('touch', touchOn());
  view.resize(w, h);
}

view.onStep = ({ monster: m, species }) => {
  if (mode === 'playing' || mode === 'ending') sound.step(m.kind, species.voice, m.x / world.radius, Math.hypot(m.vx, m.vz));
};
view.sky.onThunder = () => sound.meteorHit(Math.random() - 0.5, 0.25);
ui.setOnClick(() => sound.click());

// ── Мышь, клавиатура, сенсорный экран ──

window.addEventListener('resize', layout);
const touches = new Map<number, { x: number; y: number }>();

// Первое же касание пальцем включает джойстик и крупные кнопки, движение мыши возвращает обычный вид
window.addEventListener(
  'pointerdown',
  (e) => {
    const t = e.pointerType === 'touch';
    if (t === byTouch) return;
    byTouch = t;
    layout();
  },
  true,
);
for (const el of document.querySelectorAll<HTMLElement>('#pad .stick')) {
  const s = sticks[Number(el.dataset.who) - 1];
  const knob = el.querySelector('i')!;
  const move = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    s.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    s.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    const k = Math.max(1, Math.hypot(s.x, s.y));
    s.x /= k;
    s.y /= k;
    knob.style.transform = `translate(${s.x * 90}%, ${s.y * 90}%)`;
  };
  el.addEventListener('pointerdown', (e) => {
    s.id = e.pointerId;
    el.setPointerCapture(e.pointerId);
    move(e);
  });
  el.addEventListener('pointermove', (e) => e.pointerId === s.id && move(e));
  for (const type of ['pointerup', 'pointercancel'])
    el.addEventListener(type, () => {
      s.id = -1;
      knob.style.transform = '';
    });
}
for (const el of document.querySelectorAll<HTMLElement>('#pad [data-act]')) {
  const act = el.dataset.act;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (mode !== 'playing') return;
    el.setPointerCapture(e.pointerId);
    el.classList.add('down');
    if (act === 'flash' && !world.flash()) sound.play('deny');
    if (act === 'turbo') world.wantTurbo = true;
    if (act === 'pause') pause();
    if (act === 'grab') grabAhead();
  });
  for (const type of ['pointerup', 'pointercancel'])
    el.addEventListener(type, () => {
      el.classList.remove('down');
      if (act === 'turbo') world.wantTurbo = false;
      if (act === 'grab') world.release(15);
    });
}

/** Пальцем в бочку не прицелишься: берём ближайшее из того, на что смотрит фонарь */
function grabAhead(): void {
  let best: { x: number; z: number } | null = null;
  let cost = 1.1;
  for (const o of [...world.props, ...world.monsters.filter((m) => m.kind === 'small' && m.emergeLeft === 0 && !m.gold)]) {
    const [dx, dz] = [o.x - world.me.x, o.z - world.me.z];
    const a = Math.atan2(dz, dx) - world.aim;
    const off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) + Math.hypot(dx, dz) * 0.02;
    if (off < cost) [cost, best] = [off, o];
  }
  if (best) Object.assign(world.hand, { x: best.x, z: best.z });
  if (!best || !world.grab()) sound.play('deny');
}
ui.onTutorSkip(() => {
  sound.click();
  endTutor();
});

window.addEventListener('pointermove', (e) => {
  const t = touches.get(e.pointerId);
  if (t && touches.size === 2) {
    // Два пальца: поворот и щипок
    const other = [...touches.entries()].find(([id]) => id !== e.pointerId)![1];
    const before = Math.hypot(t.x - other.x, t.y - other.y);
    view.orbit((t.x - e.clientX) * 0.004, 0);
    t.x = e.clientX;
    t.y = e.clientY;
    view.orbit(0, (before - Math.hypot(t.x - other.x, t.y - other.y)) * 0.003);
    return;
  }
  if (mouse.orbit) {
    // Тянем мир за правую кнопку: вбок - вращение, вверх-вниз - приближение
    view.orbit((mouse.x - e.clientX) * 0.0045, (mouse.y - e.clientY) * -0.0016);
    save.zoom = view.zoom;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    return;
  }
  const r = ui.canvas.getBoundingClientRect();
  cursor = {
    x: ((e.clientX - r.left) / r.width) * 2 - 1,
    y: 1 - ((e.clientY - r.top) / r.height) * 2,
  };
  if (mode === 'menu') ui.lightTitle(e.clientX, e.clientY);
});

ui.canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'playing') return;
  ui.canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size > 1) {
      mouse.left = -1;
      world.wantTurbo = false;
      return;
    }
  }
  // С кнопками на экране касание поля только направляет луч
  if (e.button === 0 && !(touchOn() && e.pointerType === 'touch')) {
    mouse.left = 0;
    mouse.since = e.timeStamp;
  }
  if (e.button === 2) {
    if (cursor) Object.assign(world.hand, view.groundPoint(cursor.x, cursor.y));
    if (!world.grab()) {
      mouse.orbit = true;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    }
  }
});

window.addEventListener('pointerup', (e) => {
  touches.delete(e.pointerId);
  if (e.button === 0 && mouse.left >= 0) {
    // Короткий щелчок - вспышка, долгий был турболучом
    // Время берём у самого нажатия: на слабом компьютере кадр может длиться дольше щелчка
    if (e.timeStamp - mouse.since <= HOLD * 1000 && mode === 'playing' && !world.flash()) sound.play('deny');
    mouse.left = -1;
    world.wantTurbo = false;
  }
  if (e.button === 2) {
    mouse.orbit = false;
    world.release();
  }
});
window.addEventListener('pointercancel', (e) => {
  touches.delete(e.pointerId);
  letGo();
});
window.addEventListener(
  'wheel',
  (e) => {
    if (mode !== 'playing') return;
    view.orbit(0, Math.sign(e.deltaY) * 0.07);
    save.zoom = view.zoom;
  },
  { passive: true },
);
// Звук можно включить только по действию игрока
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => sound.start(), true);
window.addEventListener('pointerdown', () => mode === 'cine' && opening!.time > 0.4 && endOpening());
window.addEventListener('keydown', (e) => {
  if (mode === 'cine' && !e.repeat) return endOpening();
  if (mode === 'playing' && /^(Arrow|Space)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (mode === 'playing' || mode === 'intro') pause();
    else if (mode === 'paused') resume();
    else if (mode === 'fps') openMenu();
  } else if (e.code === 'Space' && mode === 'playing') {
    if (!world.flash()) sound.play('deny');
  } else if (/^Digit[123]$/.test(e.code)) takeCard(Number(e.code[5]) - 1);
  else if (e.code === 'Enter' && duo && mode === 'playing') {
    if (!world.flash()) sound.play('deny');
  } else if (e.code === 'KeyF') void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
// Свернули окно или переключились на другое: игра не должна идти без игрока
window.addEventListener('blur', pause);
window.addEventListener('contextmenu', (e) => e.preventDefault());

if (save.quality === 'auto' && (byTouch || matchMedia('(pointer: coarse)').matches)) view.setQuality(auto.phone());
if (save.quality !== 'auto') view.setQuality(save.quality in QUALITY ? save.quality : 'high');
view.lively = save.lively;
sound.voices = save.voices;
dressUp();
layout();
view.lookAtGame(false, true);
openMenu();
requestAnimationFrame(frame);
document.getElementById('loading')?.remove();

// Кнопка «Назад» на Android: пауза, возврат в меню, а из меню - свернуть игру (false)
Object.assign(window, {
  lunatikiBack(): boolean {
    if (mode === 'menu' && document.querySelector('.panel.menu')) return false;
    if (mode === 'cine') endOpening();
    else if (mode === 'playing' || mode === 'intro') pause();
    else if (mode !== 'cards' && mode !== 'ending') openMenu();
    return true;
  },
});

// Адрес с #debug открывает доступ к игре для автоматической проверки
if (location.hash === '#debug') {
  Object.assign(window, { game: { view, sound, save, devSetup, startDev, openDev, openDaily, startOpening, openMenu, tutor: () => tutor, startLevel, startEndless, openMap, openShop, openWardrobe, openAlbum, tick, world: () => world, mode: () => mode } });
}
