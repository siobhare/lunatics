import './style.css';
import { Sound } from './audio/sound';
import { AutoQuality } from './autoQuality';
import type { MonsterKind } from './config';
import { addRow, type Daily, dailyOf, dayKey } from './daily';
import { CAMPAIGN, comboGoal, countStars, type DifficultyId, difficultyOf, LEVELS, noMods, PER_PLANET, planetOf, PLANETS, type Stage, stageAt, type Upgrade, UPGRADES, upgradeCost } from './globe/levels';
import { Globe, R } from './globe/moon';
import { NAMES as BEASTS } from './globe/names';
import { Opening } from './globe/opening';
import { poolOf } from './globe/planets';
import { RULES } from './globe/rules';
import { add, anyTangent, bearing, cross, dot, mul, toward, turn, unit, type V, walk } from './globe/vec';
import { View } from './globe/view';
import { type Event, type Extra, type Input, type Monster, World } from './globe/world';
import { claimAwards, HABITS, type Look } from './meta';
import { addPlayer, hasPlayers, loadSave, modsOf, nameTaken, pickPlayer, ranking, recordWin, removePlayer, renamePlayer, type SaveData, writeSave } from './save';
import { clamp, makeRandom } from './sim/math';
import { Tutor } from './tutor';
import * as ui from './ui';
import lines from './voiceLines.json';

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
const save = loadSave();
const stage = $('#stage');
const canvas = $<HTMLCanvasElement>('#view');
function createView(): View {
  try {
    return new View(canvas);
  } catch (e) {
    // Без WebGL 2 игра не запустится: говорим об этом, а не оставляем вечную загрузку
    $('#loading').textContent = 'Не удалось включить 3D-графику. Обновите Chrome или Edge и включите в настройках браузера аппаратное ускорение.';
    throw e;
  }
}
const view = createView();
const sound = new Sound();
const auto = new AutoQuality();

/** Что запущено: уровень, бесконечный режим, испытание дня, обучение или проверка FPS */
interface Run {
  kind: 'level' | 'endless' | 'daily' | 'tutor' | 'fps';
  /** Сквозной номер уровня; у остальных режимов - первый уровень планеты */
  index: number;
  digit: number;
  duo: boolean;
  /** Из меню разработчика: прогресс не трогаем */
  dev: boolean;
}
let run: Run = { kind: 'level', index: 0, digit: 5, duo: false, dev: false };
let globe: Globe;
let world: World;
let state: 'menu' | 'play' | 'pause' | 'end' | 'cine' = 'menu';
/** На этой планете уже играли: перед новой игрой её надо слепить заново */
let used = false;
let slow = 0;
let losses = 0;
let daily: Daily | null = null;
let tutor: Tutor | null = null;
let opening: Opening | null = null;

/** Выход есть только у программы для Windows и приложения для Android: вкладку браузера закрывают сами */
const phone = (window as { LunatikiApp?: { exit(): void } }).LunatikiApp;
const exit = phone ? () => phone.exit() : navigator.userAgent.includes('Electron') ? () => window.close() : undefined;
const touch = () => (save.controls === 'auto' ? !!phone || matchMedia('(pointer: coarse)').matches : save.controls === 'touch');
/** Идёт ли эта игра в зачёт */
const counted = () => !run.dev && (run.kind === 'level' || run.kind === 'endless' || run.kind === 'daily');

function apply(): void {
  view.shaking = save.shake;
  sound.muteMusic = !save.musicOn;
  sound.voices = save.voices;
  sound.setVolume(save.volume, save.music);
  const want = save.quality === 'auto' ? auto.level : save.quality;
  if (want !== view.qualityName) view.setQuality(want);
  if (!save.showFps) $('#fps').textContent = '';
  stage.classList.toggle('touch', touch());
  writeSave(save);
}
const dressUp = () => view.dress(save.suit, save.ray, save.hat);

/** Долгую работу прячем за надписью */
function loading(text: string, then: () => void): void {
  $('#loading').textContent = text;
  $('#loading').hidden = false;
  setTimeout(() => {
    then();
    $('#loading').hidden = true;
  }, 40);
}
function newGlobe(planet: number, seed = 1 + Math.floor(Math.random() * 1e6)): void {
  globe = new Globe(seed, PLANETS[planet]);
  view.setMoon(globe);
  used = false;
}
/** Показывает планету, если на экране другая */
function visit(planet: number, then: () => void): void {
  if (globe.info === PLANETS[planet] && !used) return then();
  loading(`Летим: ${PLANETS[planet].title}`, () => {
    newGlobe(planet);
    then();
  });
}

// ── Сцена за меню: астронавт с фонарём и лунатики, которые щурятся от света ──

/** Где поставить сцену: ровное место, камни и трава не загораживают, в небе видна планета */
function outlook(cast: Cast[]): { n: V; f: V } {
  const all = [...globe.rocks, ...globe.boulders, ...globe.trees, ...globe.lakes, ...globe.burrows, ...globe.wrecks];
  const rnd = makeRandom(7);
  let best = { n: globe.start, f: anyTangent(globe.start), bad: 1e9 };
  for (let i = 0; i < 90; i++) {
    const n = i ? globe.near(globe.start, 1, 30, rnd) : globe.start;
    const e = anyTangent(n);
    const floor = globe.stand(n);
    const steep = Math.sqrt(dot(globe.slope(n), globe.slope(n)));
    for (let k = 0; k < 16; k++) {
      const f = turn(n, e, (k / 16) * Math.PI * 2);
      const side = cross(f, n);
      const spot = (x: number, z: number) => walk(n, unit(add(mul(f, z), side, x)), Math.hypot(x, z) / R);
      let bad = steep * 6 - dot(view.skyMark, f) * 0.8;
      for (const [o, soft] of [...all.map((q) => [q, 0] as const), ...globe.thickets.map((q) => [q, 1] as const)]) {
        const d = Math.acos(clamp(dot(o.n, n), -1, 1)) * R;
        if (d > 17) continue;
        const t = toward(n, o.n);
        const [z, x] = [dot(t, f) * d, dot(t, side) * d];
        // Заросли прямо на сцене закрывают маленьких
        if (soft && z > -o.r && z < 8 && Math.abs(x) < 5 + o.r * 0.5) bad += 1.6;
        if (!soft && z > -1 && Math.abs(x) < 9) bad += (o.r + 0.6) / (3 + d * 0.5);
        if (soft ? Math.hypot(x + 2.5, z + 4) < o.r + 4.5 : Math.hypot(x + 4.2, z + 7) < o.r + 2.6) bad += 5;
      }
      if (bad > best.bad) continue;
      // Лунатиков не должен прятать бугор, а камеру - яма
      for (const [, , x, z] of cast) bad += Math.max(0, Math.abs(globe.stand(spot(x, z)) - floor) - 0.25) * (Math.abs(x) < 4 ? 2.2 : 0.8);
      bad += Math.abs(globe.stand(spot(-4.6, -7.4)) - floor) * 2.5 + Math.max(0, globe.stand(spot(-2.6, -3.7)) - floor) * 3;
      if (bad < best.bad) best = { n, f, bad };
    }
  }
  return best;
}
type Cast = [MonsterKind, number, number, number];
const CAST: Cast[] = [
  ['large', 5, 2.4, 8.6], ['medium', 7, -3.2, 4.6], ['small', 8, -1.7, 1.9], ['medium', 4, -6.4, 7], ['large', 4, -9.2, 8.8],
  ['small', 3, -4.3, 0.2], ['medium', 5, 6.4, 5.6], ['small', 4, -7.2, 2.4], ['small', 1, 1.3, 4],
];
const EARTH_CAST: Cast[] = [
  ['large', 6, 2.4, 8.6], ['medium', 8, -3.2, 4.6], ['small', 9, -1.7, 2], ['medium', 11, -6.4, 7], ['large', 7, -9.2, 8.8],
  ['small', 14, -4.3, 0.2], ['medium', 10, 6.4, 5.6], ['small', 12, -7.2, 2.4], ['small', 10, 1.3, 4],
];
let stand: { globe: Globe | null; n: V; f: V } = { globe: null, n: { x: 0, y: 1, z: 0 }, f: { x: 1, y: 0, z: 0 } };
function menuWorld(only?: [MonsterKind, number]): void {
  world = new World(globe, makeRandom(11), PLANETS.indexOf(globe.info), CAMPAIGN, 5, { frozen: true });
  const { me } = world;
  const near: Record<MonsterKind, [number, number]> = { small: [-1.7, 1.5], medium: [-1.8, 2.6], large: [-1.6, 5.5] };
  const cast: Cast[] = only ? [[...only, ...near[only[0]]] as Cast] : globe.info.own ? EARTH_CAST : CAST;
  if (stand.globe !== globe) stand = { globe, ...outlook(globe.info.own ? EARTH_CAST : CAST) };
  [me.n, me.north] = [{ ...stand.n }, { ...stand.f }];
  me.h = globe.stand(me.n);
  for (const [kind, species, x, z] of cast) {
    const dir = unit(add(mul(me.north, z), cross(me.north, me.n), x));
    const m = world.add(kind, species, false, walk(me.n, dir, Math.hypot(x, z) / R));
    [m.state, m.t] = ['walk', 0];
    if (only) m.heading = unit(add(toward(m.n, me.n), cross(me.north, me.n), -0.7));
  }
  world.takeEvents();
  view.yaw = 0;
  view.night = false;
  view.reset();
}
/** Луч в меню идёт за мышкой, а без неё сам водит из стороны в сторону */
let menuTouch = -1e9;
for (const n of ['pointerdown', 'pointermove'] as const)
  addEventListener(n, (e) => {
    if (state !== 'menu' || e.pointerType === 'mouse') return;
    menuTouch = performance.now();
    [mouse.x, mouse.y] = [(e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2];
    ui.lightTitle(e.clientX, e.clientY);
  });
function menuAim(dt: number): void {
  // Палец отпустили - через несколько секунд луч снова водит сам
  const led = touch() ? performance.now() - menuTouch < 3500 : mouse.seen;
  const want = led && view.flight === 0 ? view.menuAngle(world, mouse.x, mouse.y) : Math.sin(world.time * 0.55) * 0.95 - 0.25;
  const d = want - input.aim;
  input.aim += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 7);
}

// ── Управление ──
const keys = new Set<string>();
const mouse = { x: 0, y: 0, down: false, since: 0, seen: false };
const input: Input = { mx: 0, my: 0, face: 0, aim: 0, turbo: false };
const pads = { move: { id: -1, x: 0, y: 0, x0: 0, y0: 0 }, look: { id: -1, x: 0, y: 0, x0: 0, y0: 0 }, turbo: false };
addEventListener('keydown', (e) => {
  if (e.repeat || e.target instanceof HTMLInputElement) return;
  if (state === 'cine') return endOpening();
  // Карточки сложности выбираются и цифрами
  if (/^Digit[1-3]$/.test(e.code) && state !== 'play') document.querySelectorAll<HTMLElement>('.perk')[Number(e.code[5]) - 1]?.click();
  keys.add(e.code);
  if (state === 'play') {
    if (e.code === 'KeyF') flash();
    if (e.code === 'KeyG' || e.code === 'Space') grab();
    if (e.code === 'Escape' || e.code === 'KeyP') pause();
    if (e.code === 'Enter' && run.duo) flash();
    if (e.code === 'Space' || e.code === 'Enter' || e.code.startsWith('Arrow')) e.preventDefault();
  } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) resume();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => {
  keys.clear();
  mouse.down = false;
  if (state === 'play') pause();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  mouse.x = (e.clientX / innerWidth) * 2 - 1;
  mouse.y = 1 - (e.clientY / innerHeight) * 2;
  mouse.seen = true;
  if (state === 'menu') ui.lightTitle(e.clientX, e.clientY);
});
canvas.addEventListener('mousedown', (e) => {
  if (state !== 'play' || touch()) return;
  if (e.button === 0) Object.assign(mouse, { down: true, since: performance.now() });
  if (e.button === 2) grab();
});
addEventListener('mouseup', (e) => {
  if (e.button !== 0 || !mouse.down) return;
  mouse.down = false;
  // Короткий щелчок - вспышка, удержание - турбо
  if (state === 'play' && performance.now() - mouse.since < 220) flash();
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  view.zoom = clamp(view.zoom * Math.exp(e.deltaY * 0.001), 0.6, 1.6);
  save.zoom = view.zoom;
}, { passive: false });

// Пальцы: левая половина ведёт, правая светит или поворачивает голову
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && !touch()) return;
  if (state !== 'play') return;
  const p = e.clientX < innerWidth / 2 ? pads.move : pads.look;
  if (p.id === -1) Object.assign(p, { id: e.pointerId, x: 0, y: 0, x0: e.clientX, y0: e.clientY });
});
addEventListener('pointermove', (e) => {
  for (const p of [pads.move, pads.look]) {
    if (p.id !== e.pointerId) continue;
    const [dx, dy] = [e.clientX - p.x0, e.clientY - p.y0];
    const l = Math.max(52, Math.hypot(dx, dy));
    [p.x, p.y] = [dx / l, dy / l];
  }
});
for (const n of ['pointerup', 'pointercancel'] as const)
  addEventListener(n, (e) => {
    for (const p of [pads.move, pads.look]) if (p.id === e.pointerId) Object.assign(p, { id: -1, x: 0, y: 0 });
    pads.turbo = false;
  });
$('#pad').addEventListener('pointerdown', (e) => {
  const act = (e.target as HTMLElement).closest('button')?.dataset.act;
  if (act === 'grab') grab();
  if (act === 'flash') flash();
  if (act === 'turbo') pads.turbo = true;
  if (act === 'pause') pause();
  if (act === 'quit') quit();
});

function readInput(): void {
  const key = (...c: string[]) => (c.some((q) => keys.has(q)) ? 1 : 0);
  view.yaw += (key('KeyE') - key('KeyQ')) * slowDt * 2.1;
  const two = run.duo;
  const pads2 = two && touch();
  const arrows = (c: string) => (two ? 0 : key(c));
  input.mx = clamp(key('KeyD') + arrows('ArrowRight') - key('KeyA') - arrows('ArrowLeft') + (pads2 ? 0 : pads.move.x), -1, 1);
  input.my = clamp(key('KeyW') + arrows('ArrowUp') - key('KeyS') - arrows('ArrowDown') - (pads2 ? 0 : pads.move.y), -1, 1);
  input.face = view.yaw;
  const aimBy = (p: { x: number; y: number }, now: number) => (Math.hypot(p.x, p.y) > 0.3 ? view.yaw + Math.atan2(p.x, -p.y) : now);
  if (touch()) input.aim = aimBy(pads2 ? pads.move : pads.look, input.aim);
  else if (view.flight > 0.8) input.aim = view.cursorAngle(world, mouse.x, mouse.y);
  input.turbo = pads.turbo || key('ShiftLeft') > 0 || (!two && key('ShiftRight') > 0) || (mouse.down && performance.now() - mouse.since > 200);
  if (!two) return;
  // Второй игрок: стрелки, N и M крутят луч, на телефоне - свой джойстик
  input2.mx = key('ArrowRight') - key('ArrowLeft');
  input2.my = key('ArrowUp') - key('ArrowDown');
  input2.face = view.yaw;
  input2.aim = pads2 ? aimBy(pads.look, input2.aim) : input2.aim + (key('KeyM') - key('KeyN')) * slowDt * 2.9;
  input2.turbo = key('ShiftRight') > 0;
}
const input2: Input = { mx: 0, my: 0, face: 0, aim: 0, turbo: false };
let slowDt = 0;

function flash(): void {
  if (!world.flash()) sound.play('deny');
}
function grab(): void {
  world.grab();
}

// ── Подписи: мелкие и не больше одной крупной сразу ──
let titleTimer = 0;
function title(big: string, small = '', seconds = 2): void {
  const t = $('#title');
  t.innerHTML = '';
  const b = document.createElement('b');
  b.textContent = big;
  const s = document.createElement('span');
  s.textContent = small;
  t.append(b, s);
  t.classList.add('on');
  clearTimeout(titleTimer);
  titleTimer = window.setTimeout(() => t.classList.remove('on'), seconds * 1000);
}
interface Popup {
  el: HTMLElement;
  at: () => V;
  age: number;
  life: number;
  row: number;
}
let popups: Popup[] = [];
function popup(text: string, at: () => V, cls = '', life = 1.1, tag = 'b'): void {
  if (state === 'cine') return;
  if (popups.length > 5) popups.shift()!.el.remove();
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  $('#popups').append(el);
  popups.push({ el, at, age: 0, life, row: popups.filter((p) => p.age < 0.7 && p.el.tagName === el.tagName).length % 4 });
}
const put = (el: HTMLElement, p: { x: number; y: number }, lift = 0) =>
  (el.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight - lift}px) translate(-50%, -50%)`);

function drawPopups(dt: number): void {
  popups = popups.filter((p) => {
    p.age += dt;
    const q = view.screen(p.at());
    if (p.age > p.life) {
      p.el.remove();
      return false;
    }
    p.el.style.opacity = q ? String(clamp((p.life - p.age) * 3, 0, 1)) : '0';
    if (q) put(p.el, { x: clamp(q.x, -0.92, 0.92), y: clamp(q.y, -0.9, 0.9) }, p.age * 26 + p.row * 20);
    return true;
  });
}

const pool = (box: HTMLElement, i: number, inner = '') => {
  while (box.children.length <= i) box.insertAdjacentHTML('beforeend', `<i hidden>${inner}</i>`);
  return box.children[i] as HTMLElement;
};
/** Полоски разгона над лунатиками и стрелки к тем, кого не видно */
const met = new Set<string>();
let factLeft = 0;
function drawMarks(show: boolean): void {
  let b = 0;
  let a = 0;
  let c = 0;
  const real = globe.info.own === true; // подписи только у настоящих животных
  factLeft -= slowDt;
  if (show)
    for (const m of world.monsters) {
      if (m.state === 'space' || (m.state === 'rise' && m.t < 0)) continue;
      const top = mul(m.n, R + world.globe.relief(m.n) + m.h + view.speciesOf(m).height * view.speciesOf(m).size * m.radius + 0.6);
      const q = view.screen(top);
      const seen = q && Math.abs(q.x) < 0.97 && Math.abs(q.y) < 0.97;
      if (seen && m.charge > 0.06 && m.state === 'walk') {
        const el = pool($('#bars'), b++, '<u></u>');
        el.hidden = false;
        put(el, q, 6);
        (el.firstChild as HTMLElement).style.transform = `scaleX(${m.charge})`;
      }
      const beast = real ? BEASTS[`${m.kind}-${m.species}`] : undefined;
      // У великана макушка может быть за краем кадра: тогда имя держится у края
      const spot = seen ? q : view.screen(world.place(m));
      if (beast && spot && Math.abs(spot.x) < 0.95 && Math.abs(spot.y) < 1) {
        const el = pool($('#names'), c++);
        el.hidden = false;
        el.textContent = beast.name;
        put(el, { x: spot.x, y: Math.min(q && Math.abs(q.x) < 1 ? q.y : spot.y, 0.86) }, m.charge > 0.06 ? 20 : 6);
        // Первая встреча: короткий факт внизу, по одному за раз
        const key = `${m.kind}-${m.species}`;
        if (!met.has(key) && factLeft <= 0 && m.state === 'walk') {
          met.add(key);
          factLeft = 4.5;
          $('#say').innerHTML = `<b>${beast.name}</b>: ${beast.fact}`;
        }
      }
      const d = world.dist(m.n, world.me.n);
      if (!seen && d < 17 && m.state === 'walk') {
        const el = pool($('#arrows'), a++);
        el.hidden = false;
        el.className = m.gold ? 'gold' : '';
        arrow(el, m.n, m.kind === 'large' ? 1.35 : 1);
        el.style.opacity = String(clamp(1.25 - d / 15, 0.18, 1));
      }
    }
  if (show)
    for (const q of world.crystals) {
      const at = view.screen(world.place({ n: q.n, h: 1 }));
      if (at && Math.abs(at.x) < 0.95 && Math.abs(at.y) < 0.95) continue;
      const el = pool($('#arrows'), a++);
      el.hidden = false;
      el.className = 'crystal';
      arrow(el, q.n, 1);
      el.style.opacity = '0.9';
    }
  $('#say').classList.toggle('on', show && real && factLeft > 0.3);
  for (let i = c; i < $('#names').children.length; i++) ($('#names').children[i] as HTMLElement).hidden = true;
  for (let i = b; i < $('#bars').children.length; i++) ($('#bars').children[i] as HTMLElement).hidden = true;
  for (let i = a; i < $('#arrows').children.length; i++) ($('#arrows').children[i] as HTMLElement).hidden = true;
}
function arrow(el: HTMLElement, n: V, scale: number): void {
  const ang = side(n);
  const r = Math.min(innerWidth, innerHeight) * 0.41;
  el.style.transform = `translate(${Math.sin(ang) * r * Math.min(1.5, innerWidth / innerHeight)}px, ${-Math.cos(ang) * r}px) rotate(${ang}rad) scale(${scale})`;
}
/** Угол до точки относительно взгляда: 0 - впереди, вправо больше нуля */
const side = (n: V) => bearing(world.me.n, world.me.north, toward(world.me.n, n)) - view.yaw;
const pan = (n: V) => Math.sin(side(unit(n)));

// ── Экран во время игры ──
let shown = '';
function chrome(): void {
  const play = state === 'play';
  $('#hud').hidden = !play;
  $('#pad').hidden = !play || !touch();
  $('#pad').classList.toggle('duo', run.duo);
  if (!play) $('#tutor').hidden = true;
  if (!play) $('#title').classList.remove('on');
}
function drawHud(): void {
  const w = world;
  const { goal } = w.stage;
  const aimed = goal !== 'clear' && !w.endless;
  const key = `${w.wave} ${w.left} ${w.hearts} ${w.score} ${w.combo} ${Math.floor(w.got)} ${w.shields} ${Math.floor(w.dust)}`;
  if (key !== shown) {
    shown = key;
    $('#h-wave').textContent = !w.wave ? 'Приготовьтесь' : tutor ? 'Обучение' : aimed ? w.stage.title : w.endless ? `Волна ${w.wave}` : `Волна ${w.wave} из ${w.stage.waves}`;
    $('#h-left').textContent = !w.wave || tutor ? '' : !aimed ? `осталось ${w.left}` : goal === 'survive' ? `ещё ${Math.max(0, Math.ceil(w.need - w.got))} с` : `${Math.min(w.got, w.need)} из ${w.need}`;
    $('#h-score').textContent = w.score.toLocaleString('ru');
    $('#h-combo').textContent = w.combo > 1 ? `серия ×${w.combo}` : '';
    $('#h-hearts').innerHTML = Array.from({ length: w.maxHearts }, (_, i) => `<i class="${i < w.hearts ? '' : 'off'}"></i>`).join('') + '<i class="shield"></i>'.repeat(w.shields);
    $('#h-dust').textContent = run.dev ? '' : `✨ ${Math.floor(w.dust)}`;
  }
  const meter = (id: string, k: number) => {
    ($(`${id} u`) as HTMLElement).style.transform = `scaleX(${k})`;
    $(id).classList.toggle('full', k >= 1);
  };
  meter('#m-flash', w.power / w.flashCost);
  meter('#m-turbo', w.battery);
  const t = w.held ?? w.target;
  const name = t && ('hp' in t ? (t.kind === 'barrel' ? 'бочку' : 'камень') : 'лунатика');
  const btn = touch() ? '🧲' : 'Правая кнопка:';
  $('#chip').classList.toggle('on', !!t);
  if (t) $('#chip').textContent = `${btn} ${w.held ? 'бросить' : 'схватить'} ${name}`;
  if (touch()) for (const [q, d] of [['l', pads.move], ['r', pads.look]] as const) $(`#pad .stick.${q} i`).style.transform = `translate(${d.x * 38}px, ${d.y * 38}px)`;
  $('#ouch').style.opacity = String(w.over ? 0 : clamp(w.safe - 1.7, 0, 0.7));
}

// ── Что случилось: звук, эффекты, подписи ──
const talk = (key: string, m: Monster) => {
  const list = (lines as Record<string, string[]>)[key];
  if (!list) return;
  const i = Math.floor(Math.random() * list.length);
  const sec = sound.speak(key, i, pan(m.n));
  if (sec > 0) popup(list[i], () => (m.state === 'space' ? m.p : add(world.place(m), m.n, m.radius + 1)), '', Math.max(1.2, sec), 'q');
};
const NAMES: Record<string, string> = { space: 'в космос!', rock: 'о скалу!', stone: 'камнем!', barrel: 'взрывом!', chunk: 'слизью!', lava: 'в лаву!', bomb: 'бомбулей!' };

function happen(e: Event): void {
  const fx = view.fx;
  switch (e.t) {
    case 'rumble': return sound.play('dig', pan(e.m.n));
    case 'emerge':
      sound.emerge(e.m.kind, pan(e.m.n));
      if (counted()) save.album[`${e.m.kind}-${e.m.species}`] ??= 0;
      if (e.m.king) {
        title(globe.info.kingName, `Чтобы победить, запустите его в космос ${world.kingHits} ${world.kingHits < 5 ? 'раза' : 'раз'}`, 2.6);
        return talk('king', e.m);
      }
      if (Math.random() < 0.22) talk(`hello-${e.m.kind}`, e.m);
      return;
    case 'launch': {
      const s = view.speciesOf(e.m);
      sound.play('toss', pan(e.m.n));
      fx.ring(e.m.n, e.m.radius, e.m.radius * 6, 0.5, [0.5, 0.6, 0.7]);
      fx.puff(e.m.n, 10, e.m.radius, 4, true);
      if (Math.random() < 0.5) talk(`${e.m.kind}-${e.m.species}`, e.m);
      if (e.m.king) sound.play('boom', pan(e.m.n));
      void s;
      return;
    }
    case 'escape':
      sound.play('bounce', pan(e.m.n));
      fx.puff(e.m.n, 18, 2, 7, true);
      fx.shake = Math.min(1, fx.shake + 0.4);
      return popup(e.m.hits > 1 ? `Ещё ${e.m.hits} раза!` : 'Ещё раз!', () => world.place(e.m), 'space', 1.6);
    case 'slam':
      sound.play('slam', pan(e.m.n));
      fx.puff(e.m.n, 26, 2.4, 9);
      fx.ring(e.m.n, 1.5, 16, 0.8, [1.2, 0.5, 0.3]);
      fx.shake = Math.min(1, fx.shake + 0.8);
      return;
    case 'angry': return sound.scare(e.m.kind, 2, view.speciesOf(e.m).voice * 0.8, pan(e.m.n));
    case 'pop': {
      if (counted()) save.album[`${e.m.kind}-${e.m.species}`] = (save.album[`${e.m.kind}-${e.m.species}`] ?? 0) + 1;
      const s = view.speciesOf(e.m);
      const x = pan(e.at);
      sound.pop(e.m.kind, s.voice, x);
      if (e.combo > 2) sound.combo(e.combo);
      fx.burst(e.at, e.m.radius, s.slime, e.why === 'space');
      view.light(e.at, 0.3 + e.m.radius * 0.2, s.slime);
      popup(`+${e.score}${e.why === 'space' ? '' : ' ' + NAMES[e.why]}`, () => e.at, e.why === 'space' ? 'space' : '');
      return;
    }
    case 'splat':
      if (Math.random() < 0.5) sound.play('plop', pan(e.at));
      return fx.plop(e.at, e.size, view.speciesOf(e.m).slime);
    case 'boom':
      sound.play('boom', pan(e.o.n));
      view.light(world.place(e.o), 1);
      return fx.boom(e.o.n, RULES.barrel.radius);
    case 'crack':
      sound.bump(pan(e.o.n), 0.8);
      return fx.chips(e.o.n, e.o.h, 14);
    case 'break':
      sound.play('shatter', pan(e.o.n));
      popup('Камень развалился', () => world.place(e.o));
      return fx.chips(e.o.n, e.o.h, 40);
    case 'land': return sound.play('land', pan(e.o.n), 0.7), fx.puff(e.o.n, 8, 0.9, 3);
    case 'drop': return;
    case 'orbit':
      sound.play('award');
      return title('Камень облетел Луну!', '+1500, и снова у вас в руках', 2);
    case 'grab': case 'grabThing': return sound.play('grab');
    case 'throw': case 'throwThing': return tutor?.threw(), sound.play('throw');
    case 'flash':
      sound.flash();
      view.light(world.place({ n: world.me.n, h: 2 }), 1.3);
      fx.flare(world.place({ n: world.me.n, h: 2 }), 4, [1.4, 1.2, 0.9], 0.35);
      return fx.puff(world.me.n, 40, 1.1, 13, true), fx.ring(world.me.n, 1.5, 24, 0.7, [0.85, 0.72, 0.5]);
    case 'shield':
      sound.play('shatter');
      fx.ring(world.me.n, 1, 6, 0.6, [0.3, 0.9, 1.8]);
      return popup('Щит спас!', () => world.place({ n: world.me.n, h: 2.4 }), 'space', 1.4);
    case 'hurt':
      sound.play('hurt');
      view.ouch();
      fx.shake = 1;
      return fx.puff(world.me.n, 20, 1.2, 8, true);
    case 'heart': return sound.play('pick');
    case 'crystal':
      sound.play('crystal', pan(e.n));
      view.light(world.place({ n: e.n, h: 1 }), 0.7, 0x5ad8ff);
      fx.ring(e.n, 0.8, 7, 0.6, [0.3, 1.2, 1.6]);
      return popup(`${world.got} из ${world.need}`, () => world.place({ n: e.n, h: 1.5 }), 'space', 1.4);
    case 'wave': {
      const { stage } = world;
      sound.play('word', 0, 0.8);
      sound.setTheme(globe.info.id, e.king ? 2 : 1);
      if (tutor) return;
      return title(e.n === 1 ? run.kind === 'level' ? `${globe.info.title} ${(run.index % PER_PLANET) + 1}. ${stage.title}` : run.kind === 'daily' ? 'Испытание дня' : `${globe.info.title}. Без конца` : `Волна ${e.n}`, e.king ? 'Где-то роет ход король' : e.n === 1 ? (run.kind === 'daily' ? daily!.rules.map((q) => q.title).join(' и ') : stage.hint) : 'Лунатики покрупнее', e.n === 1 ? 3 : 2.2);
    }
    case 'warn': {
      const kind = e.d.kind;
      const say = { strike: { meteor: 'Метеориты!', bolt: 'Гроза!', lava: 'Лавовые бомбы!', ice: 'Ледяные глыбы!' }[globe.info.strike ?? 'meteor'], geyser: 'Гейзеры!', twister: 'Пыльный вихрь!', blizzard: 'Ледяной вихрь!', quake: 'Планетотрясение!' }[kind];
      sound.play(kind === 'quake' ? 'quake' : kind === 'strike' ? 'word' : 'dig', pan(e.d.n));
      if (kind === 'strike' && globe.info.strike !== 'bolt') sound.meteorWarn(pan(e.d.n), 2.2);
      return title(say, 'Опасно только для лунатиков', 1.6);
    }
    case 'strike': {
      const kind = globe.info.strike ?? 'meteor';
      sound.meteorHit(pan(e.d.n), kind === 'ice' ? 0.6 : 1);
      if (kind === 'bolt') {
        fx.bolt(e.d.n);
        view.light(world.place({ n: e.d.n, h: 3 }), 1.5, 0xaaccff);
      } else if (kind === 'ice') {
        sound.play('shatter', pan(e.d.n));
        view.light(world.place({ n: e.d.n, h: 2 }), 0.8, 0x9adcff);
      } else view.light(world.place({ n: e.d.n, h: 2 }), 1.1, 0xff9a4a);
      return fx.boom(e.d.n, RULES.hazard.strikeRadius);
    }
    case 'geyser': return sound.play('geyser', pan(e.d.n));
    case 'twister': return sound.play('geyser', pan(e.d.n));
    case 'quake':
      fx.shake = 1;
      return sound.play('boom', 0);
    case 'aim': return sound.scare('large', e.m.species, 0.8, pan(e.m.n));
    case 'rush': return sound.play('blink', pan(e.m.n)), fx.puff(e.m.n, 14, 1.6, 6);
    case 'crash':
      sound.play('slam', pan(e.m.n));
      fx.shake = Math.min(1, fx.shake + 0.6);
      fx.chips(e.m.n, 1.2, 30);
      return popup('Врезался!', () => world.place(e.m), '', 1.4);
    case 'ball': return sound.play('ball', pan(e.n));
    case 'fizz':
      sound.play('burn', pan(e.n));
      return fx.smoke(e.n, [0.4, 0.2, 0.15]);
    case 'smack': return fx.boom(e.n, 1.4);
    case 'blink':
      sound.play('blink', pan(e.m.n));
      return fx.smoke(e.m.n, [0.35, 0.08, 0.12]);
    case 'bomb':
      sound.play('boom', pan(e.m.n));
      return fx.boom(e.m.n, 3);
    case 'freeze': return sound.play('freeze', pan(e.m.n));
    case 'over':
      slow = 1.6;
      sound.lose();
      return void setTimeout(() => finish(false), 2300);
    case 'win':
      sound.win();
      return void setTimeout(() => finish(true), 1800);
  }
}

view.onStep = (m, s) => sound.step(m.kind, s.voice, pan(m.n), Math.sqrt(dot(m.v, m.v)) * clamp(1.4 - world.dist(m.n, world.me.n) / 16, 0.2, 1));

let litBefore = new Set<number>();
function listen(): void {
  const lit = new Set<number>();
  let near = 99;
  for (const m of world.monsters) {
    if (m.state !== 'walk') continue;
    const d = world.dist(m.n, world.me.n);
    near = Math.min(near, d - m.radius);
    if (m.lit) {
      lit.add(m.id);
      if (!litBefore.has(m.id)) {
        sound.scare(m.kind, m.species, view.speciesOf(m).voice, pan(m.n));
        const devil = (m.kind === 'small' && m.species === 8) || (m.kind === 'medium' && m.species === 7);
        if (!m.spoke && Math.random() < 0.3) talk(`${m.kind}-${m.species}`, m);
        if (!devil) m.spoke = true;
      }
    } else if (d < 4 && Math.random() < 0.004) talk(`near-${m.kind}`, m);
  }
  litBefore = lit;
  sound.setTension(clamp((7 - near) / 6, 0, 1) * (world.hearts === 1 ? 1 : 0.75));
  sound.energy = clamp(world.combo / 6, 0, 1);
}

// ── Меню ──
ui.setOnClick(() => {
  sound.start();
  sound.click();
});
const latest = () => save.unlocked - 1;

/** Возвращает сцену меню; plan: hero - астронавт вблизи, planet - планета издали */
function toMenu(plan: 'hero' | 'planet', planet: number, then: () => void): void {
  opening = null;
  tutor = null;
  view.shot = null;
  view.playing = false;
  $('#cine').hidden = true;
  if (state !== 'menu') view.flight = 0;
  state = 'menu';
  run.dev = false;
  chrome();
  visit(planet, () => {
    view.scenePlan = plan;
    menuWorld();
    sound.setTheme(plan === 'planet' ? PLANETS[planet].id : 'menu', 0);
    then();
  });
}
function openMenu(): void {
  daily = null;
  toMenu('hero', planetOf(latest()), () => {
    const redraw = () => (writeSave(save), openMenu());
    ui.showMenu(save, touch(), {
      play: () => ready(() => startLevel(latest())),
      map: () => ready(() => openMap()),
      daily: () => named(() => openDaily()),
      duo: (two) => ((save.duo = two), redraw()),
      phone: (on) => ((save.controls = on ? 'touch' : 'mouse'), apply(), openMenu()),
      difficulty: () => openDifficulty(openMenu),
      music: () => toggleMusic(openMenu),
      players: () => named(openPlayers),
      tutor: startTutor,
      dev: askDev,
      shop: openShop,
      wardrobe: openWardrobe,
      album: openAlbum,
      awards: () => ui.showAwards(save, openMenu),
      settings: openSettings,
      exit,
    });
  });
}
function toggleMusic(redraw: () => void): void {
  save.musicOn = !save.musicOn;
  apply();
  redraw();
}
function openDifficulty(then: () => void): void {
  ui.showDifficulty(save.difficulty, (id: DifficultyId) => {
    save.difficulty = id;
    writeSave(save);
    then();
  }, openMenu);
}
/** Перед первой игрой: мультик, имя, сложность */
function ready(then: () => void): void {
  if (!save.seenIntro) return playOpening(() => ready(then));
  if (!hasPlayers()) return named(() => ready(then));
  if (!save.difficulty) return openDifficulty(then);
  then();
}

// ── Игроки ──
/** За игру сел другой: меняем всё, что зависит от сохранения */
function sit(next: SaveData): void {
  Object.assign(save, next);
  dressUp();
  view.zoom = save.zoom;
  apply();
}
/** Без имени в рейтинг не попасть: спрашиваем один раз на устройстве */
function named(then: () => void): void {
  if (hasPlayers()) return then();
  ui.showName('Как вас зовут?', '', (name) => {
    sit(addPlayer(name, save));
    writeSave(save);
    then();
    return '';
  }, openMenu);
}
function openPlayers(): void {
  const busy = 'Такое имя уже есть';
  ui.showPlayers(ranking(save), {
    pick: (id) => (sit(pickPlayer(id, save)), openMenu()),
    add: () => ui.showName('Новый игрок', '', (name) => {
      if (nameTaken(name)) return busy;
      sit(addPlayer(name, save));
      openMenu();
      return '';
    }, openPlayers),
    rename: () => ui.showName('Новое имя', save.nick, (name) => {
      const me = ranking(save).find((q) => q.me)!;
      if (nameTaken(name, me.id)) return busy;
      renamePlayer(name, save);
      openPlayers();
      return '';
    }, openPlayers),
    remove: (id) => (sit(removePlayer(id, save)), openPlayers()),
    back: openMenu,
  });
}

// ── Карта, мастерская, гардероб, альбом ──
function look(planet: number): void {
  if (globe.info !== PLANETS[planet] || view.scenePlan !== 'planet') toMenu('planet', planet, () => {});
}
function openMap(planet = planetOf(latest())): void {
  ui.showMap(save, planet, { play: (i) => startLevel(i), endless: startEndless, look, back: openMenu });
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
    view.species[kind].map((s, i) => ({ key: `${kind}-${i}`, title: BEASTS[`${kind}-${i}`]?.name ?? s.title, text: HABITS[`${kind}-${i}`], color: s.slime, kind, i })),
  );
  ui.showAlbum(save, cards, (c) => menuWorld([c.kind, c.i]), openMenu);
}
const QUALITY_TITLES = { high: 'высокая', medium: 'средняя', low: 'низкая' };
function openSettings(): void {
  const paused = state === 'pause';
  const now = QUALITY_TITLES[view.qualityName];
  const info = save.quality !== 'auto' ? '' : auto.cap > 0 ? `Сейчас: ${now}. Кадры ограничивает монитор: больше ${auto.cap} в секунду он не показывает.` : `Сейчас: ${now}. Игра сама снизит качество, если кадров станет мало.`;
  ui.showSettings(save, info, apply, {
    back: paused ? showPause : openMenu,
    fpsTest: paused ? undefined : startFpsTest,
    intro: paused ? undefined : () => playOpening(openMenu),
  });
}

// ── Мультик ──
let afterOpening: () => void = () => {};
function playOpening(then: () => void): void {
  save.seenIntro = true;
  writeSave(save);
  loading('Начинаем…', () => {
    afterOpening = then;
    ui.hideScreen();
    state = 'cine';
    opening = new Opening((text) => ($('#cine p').textContent = text));
    world = opening.world;
    view.night = false;
    view.setMoon((globe = opening.globe));
    used = true;
    view.shot = opening.shot;
    opening.update(0);
    $('#cine span').textContent = touch() ? 'Коснитесь, чтобы пропустить' : 'Нажмите любую клавишу, чтобы пропустить';
    $('#cine').hidden = false;
    chrome();
    sound.setTheme('moon', 1);
  });
}
function endOpening(): void {
  if (!opening) return;
  toMenu('hero', planetOf(latest()), afterOpening);
}
$('#cine').addEventListener('pointerdown', () => endOpening());

// ── Разработчик ──
/** Пароль разработчика хранится не словом, а отпечатком. Спрашивается один раз за запуск */
const DEV_PRINT = 1059666944;
const print = (text: string) => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
let devOpen = false;
const devSetup: ui.DevSetup = { planet: 0, stage: 0, digit: 5, immortal: false, shop: false, duo: false, endless: false };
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
  toMenu('planet', devSetup.planet, () => ui.showDev(devSetup, look, { play: startDev, back: openMenu }));
}
function startDev(): void {
  const mods = noMods();
  if (devSetup.shop) for (const u of UPGRADES) u.apply(mods, u.max);
  const index = devSetup.planet * PER_PLANET + devSetup.stage;
  begin({ kind: devSetup.endless ? 'endless' : 'level', index, digit: devSetup.digit, duo: devSetup.duo, dev: true }, devSetup.endless ? CAMPAIGN : stageAt(index), { mods, immortal: devSetup.immortal });
}

// ── Запуск ──
function begin(next: Run, params: Stage, extra: Partial<Extra>, seed?: number): void {
  const planet = daily ? daily.planet : planetOf(next.index);
  const go = () => {
    run = next;
    used = true;
    slow = 0;
    popups.forEach((p) => p.el.remove());
    popups = [];
    met.clear();
    factLeft = 0;
    input.aim = input2.aim = view.yaw = 0;
    // Испытание дня у всех одинаковое: и трудность не зависит от планеты
    world = new World(globe, seed === undefined ? Math.random : makeRandom(seed), daily ? 3 : planet, params, next.digit, { ...extra, duo: next.duo });
    world.endless = next.kind === 'endless' || next.kind === 'daily';
    view.night = !!params.night;
    view.reset();
    view.flight = 0;
    tutor = null;
    (document.activeElement as HTMLElement | null)?.blur();
    resume();
    sound.ready();
  };
  if (seed === undefined && !used && globe.info === PLANETS[planet]) return go();
  loading(state === 'menu' ? `Летим: ${PLANETS[planet].title}` : 'Лепим планету…', () => {
    newGlobe(planet, seed);
    go();
  });
}
const digitNow = () => difficultyOf(save.difficulty).digit;
function startLevel(index: number): void {
  daily = null;
  begin({ kind: 'level', index, digit: digitNow(), duo: save.duo, dev: false }, stageAt(index), { mods: modsOf(save) });
}
function startEndless(planet: number): void {
  daily = null;
  begin({ kind: 'endless', index: planet * PER_PLANET, digit: digitNow(), duo: save.duo, dev: false }, CAMPAIGN, { mods: modsOf(save) });
}
/** Обучение запускается только из меню и на прохождение не влияет */
function startTutor(): void {
  daily = null;
  begin({ kind: 'tutor', index: PER_PLANET, digit: 3, duo: false, dev: false }, { ...CAMPAIGN, waves: 99 }, { immortal: true });
  const wait = () => {
    if (run.kind !== 'tutor' || state !== 'play') return void setTimeout(wait, 50);
    tutor = new Tutor(world, view.yaw, touch());
    ui.setTutor(tutor, touch());
    title('Обучение', 'Повторяйте то, что показано внизу');
  };
  wait();
}
ui.onTutorSkip(() => endTutor());
function endTutor(): void {
  tutor = null;
  state = 'end';
  chrome();
  ui.showTutorEnd(() => ready(() => startLevel(latest())), openMenu);
}
function openDaily(last: Parameters<typeof ui.showDaily>[2] = null): void {
  const d = last && daily ? daily : dailyOf(dayKey(new Date()));
  daily = null;
  toMenu('planet', d.planet, () => ui.showDaily(save, d, last, { play: () => startDaily(d), back: openMenu, players: () => named(openPlayers) }));
}
function startDaily(d: Daily): void {
  daily = d;
  begin({ kind: 'daily', index: d.planet * PER_PLANET, digit: 5, duo: false, dev: false }, d.stage, { pool: poolOf(d.planet), ...d.extra }, d.seed);
}
function restart(): void {
  if (run.kind === 'tutor') startTutor();
  else if (run.kind === 'daily') startDaily(daily!);
  else if (run.dev) startDev();
  else if (run.kind === 'endless') startEndless(planetOf(run.index));
  else startLevel(run.index);
}

// ── Проверка FPS ──
let test: { frames: number[]; cpu: number; left: number } | null = null;
function startFpsTest(): void {
  daily = null;
  begin({ kind: 'fps', index: latest(), digit: 5, duo: false, dev: false }, CAMPAIGN, { immortal: true });
  const wait = () => {
    if (run.kind !== 'fps' || state !== 'play') return void setTimeout(wait, 50);
    world.hold = true;
    const kinds = ['small', 'medium', 'large'] as const;
    for (let i = 0; i < 15; i++) world.add(kinds[i % 3], undefined, false, globe.near(world.me.n, 5, 16));
    world.takeEvents();
    test = { frames: [], cpu: 0, left: 9 };
    title('Проверка FPS', 'Девять секунд, ничего не нажимайте', 3);
  };
  wait();
}
function measure(real: number, cpu: number): void {
  if (!test) return;
  test.left -= real;
  // Первую секунду планета ещё подлетает
  if (test.left < 7.5) {
    test.frames.push(real);
    test.cpu += cpu;
  }
  if (test.left > 0) return;
  const f = [...test.frames].sort((a, b) => b - a);
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
  const average = 1 / mean(f);
  const low = 1 / mean(f.slice(0, Math.max(1, Math.round(f.length * 0.02))));
  const verdict = average > 55 ? 'Всё плавно.' : average > 35 ? 'Играть можно, но плавнее будет с графикой пониже.' : 'Тяжело. Поставьте в настройках «Графика: Низкая».';
  const cpuMs = test.cpu / Math.max(1, f.length);
  test = null;
  state = 'end';
  chrome();
  ui.showFpsResult({ average, low, cpuMs }, `Видеокарта: ${view.gpu}. Графика: ${QUALITY_TITLES[view.qualityName]}.`, verdict, startFpsTest, () => toMenu('hero', planetOf(latest()), openSettings));
}

// ── Пауза ──
/** Останавливает игру; false - останавливать нечего */
function hold(): boolean {
  if (state !== 'play' || world.over || (world.won && !world.endless) || test) return false;
  state = 'pause';
  mouse.down = false;
  Object.assign(pads.move, { id: -1, x: 0, y: 0 });
  Object.assign(pads.look, { id: -1, x: 0, y: 0 });
  pads.turbo = false;
  chrome();
  return true;
}
function showPause(): void {
  const how = run.kind === 'tutor' ? 'Обучение' : run.kind === 'daily' ? 'Испытание дня' : `Сложность ${run.digit} из 10${run.duo && !touch() ? '. Второй игрок: стрелки ходить, N и M луч, правый Shift турбо, Enter вспышка' : ''}`;
  ui.showPause(how, save.musicOn, {
    music: () => toggleMusic(showPause),
    resume,
    restart,
    settings: openSettings,
    help: () => ui.showHelp(touch(), showPause),
    menu: openMenu,
    dev: run.dev ? openDev : undefined,
    exit,
  });
}
function pause(): void {
  if (hold()) showPause();
}
function quit(): void {
  if (hold()) ui.showQuit({ stay: resume, menu: openMenu, exit });
}
function resume(): void {
  state = 'play';
  ui.hideScreen();
  view.playing = true;
  chrome();
  if (tutor) ui.setTutor(tutor, touch());
}

// ── Итоги ──
const TIPS = [
  'Кто-то подобрался вплотную? Вспышка отбросит всех сразу.',
  'Большому нужен долгий разгон. Светите на него заранее, пока он далеко.',
  'С вершины холма лунатик улетает раньше, чем со дна впадины.',
  'Скала между вами и королём спасает от его рывка.',
  'Огненный ком короля сгорает в луче. Не отворачивайтесь от него.',
  'Чёрт исчез в дыму? Ищите его сбоку.',
  'В воде и в высокой траве все медленные, и вы тоже. Не застревайте там.',
];
/** Подсчёт после игры: пыль, счётчики, награды */
function settle(won: boolean): number {
  const w = world;
  const s = save.stats;
  s.pops += w.kills;
  s.combo = Math.max(s.combo, w.bestCombo);
  s.gold += w.tally.gold;
  s.kings += w.tally.kings;
  s.boom += w.tally.boom;
  s.thrown += w.tally.thrown;
  s.flash += w.tally.flash;
  s.burned += w.tally.burned;
  s.space += w.launched;
  s.seconds += Math.round(w.time);
  if (won && w.hurts === 0) s.clean++;
  const dust = Math.round(w.dust * (1 + (run.digit - 5) * 0.08));
  save.dust += dust;
  return dust;
}
function rewards(): void {
  for (const a of claimAwards(save)) ui.toast(`${a.icon} ${a.title}`, `${a.text}. +${a.dust} пыли`);
  writeSave(save);
}
function finish(won: boolean): void {
  if (state !== 'play') return;
  state = 'end';
  chrome();
  const w = world;
  const planet = planetOf(run.index);
  if (run.dev)
    return ui.showDevEnd(won, `Сложность <strong>${run.digit}</strong>, время <strong>${ui.clock(w.time)}</strong>, потеряно сердец: <strong>${w.hurts}</strong>, очков: <strong>${w.score.toLocaleString('ru')}</strong>.`, {
      again: restart,
      next: () => {
        const next = (run.index + 1) % LEVELS;
        [devSetup.planet, devSetup.stage] = [planetOf(next), next % PER_PLANET];
        startDev();
      },
      dev: openDev,
    });
  const dust = settle(won);
  if (run.kind === 'daily') {
    const place = addRow(save.daily, { day: daily!.key, name: save.nick, score: w.score, seconds: w.time });
    rewards();
    return openDaily({ score: w.score, seconds: w.time, place });
  }
  if (run.kind === 'endless') {
    const old = save.endless[planet];
    if (!run.duo) save.endless[planet] = Math.max(old, w.score);
    rewards();
    return ui.showEndless({ seconds: w.time, score: w.score, record: !run.duo && w.score > old && old > 0, dust, pops: w.kills }, restart, () => openMap(planet));
  }
  if (!won) {
    rewards();
    return ui.showLose(w.score, dust, 'Лунатик', TIPS[losses++ % TIPS.length], restart, openMenu);
  }
  const level = run.index % PER_PLANET;
  const stars = countStars(planet, level, w.hurts, w.bestCombo);
  const more = recordWin(save, run.index, w.time, w.score, stars);
  const bonus = Math.round(more * 15 * (1 + planet * 0.3));
  save.dust += bonus;
  rewards();
  const king = level === PER_PLANET - 1;
  const last = run.index === LEVELS - 1;
  const index = run.index;
  ui.showWin(
    {
      title: king ? `${globe.info.title}: победа!` : 'Уровень пройден!',
      stars, combo: w.bestCombo, need: comboGoal(planet, level), clean: w.hurts === 0, seconds: w.time, score: w.score, dust: dust + bonus, last,
      next: last ? '' : king ? PLANETS[planet + 1].title : stageAt(index + 1).title,
    },
    { next: () => (last ? openMenu() : startLevel(index + 1)), again: restart, menu: () => openMap(planet) },
    (i) => sound.play('star', 0, i / 3),
  );
}

// Кнопка «Назад» на Android: пауза, возврат в меню, а из меню свернуть игру (false)
Object.assign(window, {
  lunatikiBack(): boolean {
    if (state === 'cine') endOpening();
    else if (state === 'play') pause();
    else if (document.querySelector('.panel.menu')) return false;
    else openMenu();
    return true;
  },
});

// ── Кадры ──
let last = performance.now();
function tick(real: number): void {
  const started = performance.now();
  const dt = Math.min(real, 0.05);
  slowDt = dt;
  slow = Math.max(0, slow - dt);
  const live = state === 'play' && view.flight > 0.55;
  if (state === 'cine' && opening) {
    opening.update(dt);
    world.takeEvents().forEach(happen);
    if (opening.done) endOpening();
  }
  if (state === 'menu') {
    menuAim(dt);
    world.step(dt, input);
  }
  if (live) {
    if (test) Object.assign(input, { mx: 0, my: 0, aim: world.time * 0.9, turbo: false });
    else readInput();
    const pace = slow > 0 ? 0.4 : 1;
    const n = Math.max(1, Math.ceil((dt * pace) / (1 / 60)));
    for (let i = 0; i < n; i++) world.step((dt * pace) / n, input, input2);
    world.takeEvents().forEach(happen);
    listen();
    if (tutor && tutor.update(dt, view.yaw)) {
      sound.play('star', 0, tutor.progress[0] / tutor.progress[1]);
      if (tutor.step) ui.setTutor(tutor, touch());
      else endTutor();
    }
  }
  const still = state === 'pause' ? 0 : dt;
  view.render(world, still);
  sound.update(state === 'play');
  drawMarks(state === 'play');
  drawPopups(still);
  if (state === 'play') drawHud();
  if (test) measure(real, performance.now() - started);
}
let count = 0;
let since = 0;
function loop(now: number): void {
  const real = (now - last) / 1000;
  last = now;
  tick(real);
  count++;
  if ((since += real) > 0.5) {
    if (save.showFps) $('#fps').textContent = `${Math.round(count / since)} FPS`;
    count = since = 0;
  }
  if (save.quality === 'auto' && !document.hidden) {
    const q = auto.frame(real);
    if (q) view.setQuality(q);
  }
  requestAnimationFrame(loop);
}
addEventListener('resize', () => {
  view.resize(innerWidth, innerHeight);
  stage.classList.toggle('touch', touch());
});

setTimeout(() => {
  if (touch()) auto.phone();
  view.resize(innerWidth, innerHeight);
  view.zoom = save.zoom;
  dressUp();
  newGlobe(planetOf(latest()));
  menuWorld();
  apply();
  openMenu();
  $('#loading').hidden = true;
  if (location.hash.startsWith('#test')) Object.assign(window, { game: { view, input, save, tick, happen, devSetup, get world() { return world; }, get state() { return state; }, get run() { return run; }, get tutor() { return tutor; }, startLevel, startEndless, startDaily, startDev, startTutor, startFpsTest, playOpening, openMenu, openMap, openShop, openWardrobe, openAlbum, openSettings, openDaily, openDev, openPlayers, openDifficulty, ready, finish, apply, dailyOf } });
  if (location.hash !== '#test') requestAnimationFrame((t) => ((last = t), loop(t)));
}, 30);
