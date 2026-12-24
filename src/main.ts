import './style.css';
import { Sound } from './audio/sound';
import { AutoQuality } from './autoQuality';
import { Globe, R } from './globe/moon';
import { NAMES as BEASTS } from './globe/names';
import { PLANETS } from './globe/planets';
import { RULES } from './globe/rules';
import { add, bearing, dot, mul, toward, unit, type V } from './globe/vec';
import { View } from './globe/view';
import { type Event, type Input, type Monster, World } from './globe/world';
import type { QualityName } from './render/pipeline';
import { clamp } from './sim/math';
import lines from './voiceLines.json';

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
const KEY = 'lunatiki3d';

// ── Настройки и рекорд ──
const store = {
  best: 0,
  bestWave: 0,
  planet: 0,
  /** Сколько сердец осталось после победы на каждой планете */
  won: {} as Record<string, number>,
  volume: 0.8,
  music: true,
  voices: true,
  shake: true,
  quality: 'auto' as QualityName | 'auto',
  control: 'auto' as 'auto' | 'pc' | 'touch',
};
try {
  Object.assign(store, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  store.won ??= {};
  store.planet = clamp(Math.round(store.planet) || 0, 0, PLANETS.length - 1);
} catch {
  // хранилище закрыто: играем без сохранения
}
function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // не страшно
  }
}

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
let world: World;
let state: 'menu' | 'play' | 'pause' | 'end' = 'menu';
let used = false; // на этой Луне уже играли
let slow = 0;

/** Выход есть только у программы для Windows и приложения для Android: вкладку браузера закрывают сами */
const phone = (window as { LunatikiApp?: { exit(): void } }).LunatikiApp;
const exit = phone ? () => phone.exit() : navigator.userAgent.includes('Electron') ? () => window.close() : undefined;
const touch = () => (store.control === 'auto' ? matchMedia('(pointer: coarse)').matches : store.control === 'touch');

function apply(): void {
  view.shaking = store.shake;
  sound.muteMusic = !store.music;
  sound.voices = store.voices;
  sound.setVolume(store.volume, 0.6);
  view.setQuality(store.quality === 'auto' ? auto.level : store.quality);
  stage.classList.toggle('touch', touch());
  save();
}

const here = () => PLANETS[store.planet];
/** Пароль разработчика хранится не словом, а отпечатком. Действует до закрытия игры */
const DEV_PRINT = 1059666944;
const print = (text: string) => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
let dev = false;
/** Планеты открываются по очереди: победил короля - можно лететь дальше */
const open = (i: number) => dev || i === 0 || !!store.won[PLANETS[i - 1].id];

function newGlobe(): void {
  const globe = new Globe(1 + Math.floor(Math.random() * 1e6), here());
  world = new World(globe);
  view.setMoon(globe);
  used = false;
}

// ── Управление ──
const keys = new Set<string>();
const mouse = { x: 0, y: 0, down: false, since: 0 };
const input: Input = { mx: 0, my: 0, face: 0, aim: 0, turbo: false };
const pads = { move: { id: -1, x: 0, y: 0, x0: 0, y0: 0 }, look: { id: -1, x: 0, y: 0, x0: 0, y0: 0 }, turbo: false };
addEventListener('keydown', (e) => {
  if (e.repeat || e.target instanceof HTMLInputElement) return;
  keys.add(e.code);
  if (state === 'play') {
    if (e.code === 'KeyF') flash();
    if (e.code === 'KeyG' || e.code === 'Space') grab();
    if (e.code === 'Escape' || e.code === 'KeyP') pause();
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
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
});

function readInput(): void {
  const key = (...c: string[]) => (c.some((q) => keys.has(q)) ? 1 : 0);
  const spin = (key('KeyE') - key('KeyQ')) * slowDt * 2.1;
  view.yaw += spin;
  input.mx = clamp(key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') + pads.move.x, -1, 1);
  input.my = clamp(key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') - pads.move.y, -1, 1);
  input.face = view.yaw;
  if (touch()) {
    if (Math.hypot(pads.look.x, pads.look.y) > 0.3) input.aim = view.yaw + Math.atan2(pads.look.x, -pads.look.y);
  } else if (view.flight > 0.8) input.aim = view.cursorAngle(world, mouse.x, mouse.y);
  input.turbo = pads.turbo || key('ShiftLeft', 'ShiftRight') > 0 || (mouse.down && performance.now() - mouse.since > 200);
}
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
  const real = here().own === true; // подписи только у настоящих животных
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
        const ang = side(m.n);
        const r = Math.min(innerWidth, innerHeight) * 0.41;
        el.style.transform = `translate(${Math.sin(ang) * r * Math.min(1.5, innerWidth / innerHeight)}px, ${-Math.cos(ang) * r}px) rotate(${ang}rad) scale(${m.kind === 'large' ? 1.35 : 1})`;
        el.style.opacity = String(clamp(1.25 - d / 15, 0.18, 1));
      }
    }
  $('#say').classList.toggle('on', show && real && factLeft > 0.3);
  for (let i = c; i < $('#names').children.length; i++) ($('#names').children[i] as HTMLElement).hidden = true;
  for (let i = b; i < $('#bars').children.length; i++) ($('#bars').children[i] as HTMLElement).hidden = true;
  for (let i = a; i < $('#arrows').children.length; i++) ($('#arrows').children[i] as HTMLElement).hidden = true;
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
  stage.classList.toggle('aim', play);
}
function drawHud(): void {
  const w = world;
  const key = `${w.wave} ${w.left} ${w.hearts} ${w.score} ${w.combo}`;
  if (key !== shown) {
    shown = key;
    $('#h-wave').textContent = !w.wave ? 'Приготовьтесь' : w.endless ? `Волна ${w.wave}` : `Волна ${w.wave} из ${RULES.lastWave}`;
    $('#h-left').textContent = w.wave ? `осталось ${w.left}` : '';
    $('#h-score').textContent = w.score.toLocaleString('ru');
    $('#h-combo').textContent = w.combo > 1 ? `серия ×${w.combo}` : '';
    $('#h-hearts').innerHTML = Array.from({ length: RULES.hearts }, (_, i) => `<i class="${i < w.hearts ? '' : 'off'}"></i>`).join('');
  }
  const meter = (id: string, k: number) => {
    ($(`${id} u`) as HTMLElement).style.transform = `scaleX(${k})`;
    $(id).classList.toggle('full', k >= 1);
  };
  meter('#m-flash', w.power / RULES.flash.cost);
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
      if (e.m.king) {
        title(here().kingName, `Чтобы победить, запустите его в космос ${world.kingHits} ${world.kingHits < 5 ? 'раза' : 'раз'}`, 2.6);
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
    case 'throw': case 'throwThing': return sound.play('throw');
    case 'flash':
      sound.flash();
      view.light(world.place({ n: world.me.n, h: 2 }), 1.3);
      fx.flare(world.place({ n: world.me.n, h: 2 }), 4, [1.4, 1.2, 0.9], 0.35);
      return fx.puff(world.me.n, 40, 1.1, 13, true), fx.ring(world.me.n, 1.5, 24, 0.7, [0.85, 0.72, 0.5]);
    case 'hurt':
      sound.play('hurt');
      view.ouch();
      fx.shake = 1;
      return fx.puff(world.me.n, 20, 1.2, 8, true);
    case 'heart': return sound.play('pick');
    case 'wave':
      sound.play('word', 0, 0.8);
      sound.setTheme(here().id, e.king ? 2 : 1);
      return title(e.n === 1 ? here().title : `Волна ${e.n}`, e.king ? 'Где-то роет ход король' : [here().place, 'Лунатики покрупнее', 'Они лезут отовсюду'][Math.min(2, e.n - 1)], 2.2);
    case 'warn': {
      const kind = e.d.kind;
      const say = { strike: { meteor: 'Метеориты!', bolt: 'Гроза!', lava: 'Лавовые бомбы!', ice: 'Ледяные глыбы!' }[here().strike ?? 'meteor'], geyser: 'Гейзеры!', twister: 'Пыльный вихрь!', blizzard: 'Ледяной вихрь!', quake: 'Планетотрясение!' }[kind];
      sound.play(kind === 'quake' ? 'quake' : kind === 'strike' ? 'word' : 'dig', pan(e.d.n));
      if (kind === 'strike' && here().strike !== 'bolt') sound.meteorWarn(pan(e.d.n), 2.2);
      return title(say, 'Опасно только для лунатиков', 1.6);
    }
    case 'strike': {
      const kind = here().strike ?? 'meteor';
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

// ── Экраны ──
const screen = $('#screen');
function show(html: string, dim: boolean): void {
  screen.innerHTML = `<div class="panel">${html}</div>`;
  screen.className = dim ? 'on dim' : 'on';
}
const heart = (n: number) => '♥'.repeat(n) + '♡'.repeat(Math.max(0, RULES.hearts - n));
function menu(): void {
  state = 'menu';
  view.playing = false;
  sound.setTheme('menu', 0);
  chrome();
  const p = here();
  const done = Object.keys(store.won).length;
  show(`<h1>Лунатики 3D <em>Земляне</em></h1>
    <div class="menu"><button class="go" data-do="play">Играть: ${p.title}</button></div>
    <div class="planets" role="group" aria-label="Планета">${PLANETS.map((q, i) => `<button data-planet="${i}" ${open(i) ? '' : 'disabled'} aria-pressed="${i === store.planet}" aria-label="${open(i) ? q.title : 'Закрытая планета'}" title="${open(i) ? q.title : 'Сначала пройдите предыдущую'}" style="--a:${q.colors[0]};--b:${q.colors[1]}"><i></i>${store.won[q.id] ? '<u>✓</u>' : open(i) ? '' : '<s>🔒</s>'}</button>`).join('')}</div>
    <p class="about"><b>${store.planet + 1}. ${p.title}</b>, ${p.place.replace(/^./, (c) => c.toLowerCase()).replace(/^(море|равнина|вулкан|хаос|область|уступ)/, (c) => c)}${store.won[p.id] ? ` <span>${heart(store.won[p.id])}</span>` : ''}<br>${p.fact}</p>
    <div class="menu two"><button data-do="help">Как играть</button><button data-do="settings">Настройки</button></div>
    ${exit ? '<div class="menu"><button data-do="exit">Выход</button></div>' : ''}
    ${store.best ? `<p>Рекорд: <b>${store.best.toLocaleString('ru')}</b>${done ? `, планет пройдено: ${done} из ${PLANETS.length}` : ''}</p>` : ''}`, false);
}
/** Перелёт на другую планету: пока лепится рельеф, меню остаётся на месте */
function travel(i: number): void {
  store.planet = i;
  save();
  menu();
  $('#loading').textContent = `Летим: ${here().title}`;
  $('#loading').hidden = false;
  setTimeout(() => {
    newGlobe();
    $('#loading').hidden = true;
  }, 40);
}
function help(): void {
  const t = touch();
  show(`<h2>Как играть</h2><ul>
    <li><b>Светите на лунатика и не отпускайте.</b> Полоска над ним растёт. Заполнилась: он оторвался от планеты и лопнет в космосе.</li>
    <li>Луч сорвался: лунатик злится и бежит быстрее.</li>
    <li>С холма лунатик улетает раньше, из впадины позже. Лопнуть он может и о скалу, и в озере лавы.</li>
    <li>В воде и в высокой траве все вязнут. Огненные комья короля сжигайте лучом, от рывка уходите за скалу.</li>
    <li>${t ? 'Левая половина экрана: ходить. Правая: светить.' : `<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> ходить, мышь светит`}</li>
    <li>${t ? '⚡ вспышка отбрасывает всех, 🔋 держать: турболуч' : 'Левая кнопка: щелчок даёт вспышку, удержание включает турболуч'}</li>
    <li>${t ? '🧲' : 'Правая кнопка'}: схватить и бросить бочку, камень или маленького лунатика. Камень выдерживает четыре удара.</li>
    <li>${t ? '⏸ ставит паузу' : `<kbd>Q</kbd> <kbd>E</kbd> поворачивают камеру, колесо приближает, <kbd>Esc</kbd> ставит паузу`}</li></ul>
    <div class="menu"><button class="go" data-do="back">Понятно</button></div>`, true);
}
function settings(): void {
  const set = (key: string, list: [string, string][]) => `<div class="set">${list.map(([v, n]) => `<button data-set="${key}:${v}" aria-pressed="${String(store[key as keyof typeof store]) === v}">${n}</button>`).join('')}</div>`;
  const yes: [string, string][] = [['true', 'Вкл'], ['false', 'Выкл']];
  const range = (key: string, a: number, b: number, s: number, name: string) => `<label class="row">${name}<input type="range" data-range="${key}" min="${a}" max="${b}" step="${s}" value="${store[key as keyof typeof store]}" /></label>`;
  show(`<h2>Настройки</h2>
    ${range('volume', 0, 1, 0.05, 'Громкость')}
    <div class="row">Музыка${set('music', yes)}</div>
    <div class="row">Голоса лунатиков${set('voices', yes)}</div>
    <div class="row">Тряска камеры${set('shake', yes)}</div>
    <div class="row">Графика${set('quality', [['auto', 'Авто'], ['low', 'Низ.'], ['medium', 'Ср.'], ['high', 'Выс.']])}</div>
    <div class="row">Управление${set('control', [['auto', 'Авто'], ['pc', 'ПК'], ['touch', 'Телефон']])}</div>
    <form class="row" id="dev">${dev ? 'Режим разработчика включён' : '<label for="code">Режим разработчика</label><div class="set"><input id="code" type="password" autocomplete="off" placeholder="Пароль" /><button>Войти</button></div>'}</form>
    <div class="menu"><button class="go" data-do="back">Готово</button></div>`, true);
}
function pause(): void {
  if (state !== 'play' || world.over) return;
  state = 'pause';
  mouse.down = false;
  chrome();
  show(`<h2>Пауза</h2><div class="menu"><button class="go" data-do="resume">Продолжить</button>
    <button data-do="settings">Настройки</button><button data-do="help">Как играть</button><button data-do="menu">Выйти в меню</button></div>`, true);
}
function resume(): void {
  state = 'play';
  screen.className = '';
  view.playing = true;
  chrome();
}
function finish(won: boolean): void {
  if (state !== 'play') return;
  state = 'end';
  const w = world;
  const record = w.score > store.best;
  if (record && !dev) [store.best, store.bestWave] = [w.score, w.wave];
  save();
  chrome();
  const last = store.planet === PLANETS.length - 1;
  // В режиме разработчика прогресс не трогаем
  if (won && !dev) store.won[here().id] = Math.max(store.won[here().id] ?? 0, w.hearts);
  save();
  show(`<h2>${won ? `${here().title}: победа!` : 'Лунатики победили'}</h2>
    <p>${won ? (last ? 'Вы прошли все тринадцать планет. Лунатиков больше нет!' : 'Король лопнул в космосе. Можно лететь дальше или остаться: волны не кончатся.') : `Вы дошли до волны ${w.wave}.`}${record ? ' <b>Новый рекорд!</b>' : ''}</p>
    <div class="stats"><b>${w.score.toLocaleString('ru')}</b><span>очков</span><b>${w.launched}</b><span>улетели в космос</span><b>×${w.bestCombo}</b><span>лучшая серия</span></div>
    <div class="menu">${won && !last ? `<button class="go" data-do="next">Дальше: ${PLANETS[store.planet + 1].title}</button>` : ''}${won ? '<button data-do="endless">Остаться здесь</button>' : ''}<button class="${won && !last ? '' : 'go'}" data-do="play">Ещё раз</button><button data-do="menu">В меню</button></div>`, true);
}
function start(): void {
  const go = () => {
    $('#loading').hidden = true;
    used = true;
    slow = 0;
    popups.forEach((p) => p.el.remove());
    popups = [];
    met.clear();
    factLeft = 0;
    input.aim = view.yaw = 0;
    view.reset();
    resume();
    sound.ready();
  };
  if (!used) return go();
  $('#loading').hidden = false;
  setTimeout(() => {
    newGlobe();
    go();
  }, 40);
}

let from: 'menu' | 'pause' = 'menu';
const back = () => (from === 'pause' ? ((state = 'play'), pause()) : menu());
screen.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  sound.start();
  sound.click();
  if (b.dataset.planet) return void (Number(b.dataset.planet) !== store.planet && travel(Number(b.dataset.planet)));
  if (b.dataset.set) {
    const [k, v] = b.dataset.set.split(':');
    (store as Record<string, unknown>)[k] = v === 'true' ? true : v === 'false' ? false : v;
    apply();
    const top = screen.firstElementChild!.scrollTop;
    settings();
    screen.firstElementChild!.scrollTop = top;
    return;
  }
  const act = b.dataset.do;
  if (act === 'help' || act === 'settings') from = state === 'pause' ? 'pause' : 'menu';
  if (act === 'play') start();
  if (act === 'next') {
    store.planet++;
    used = true;
    $('#loading').textContent = `Летим: ${here().title}`;
    start();
  }
  if (act === 'help') help();
  if (act === 'settings') settings();
  if (act === 'back') back();
  if (act === 'resume') resume();
  if (act === 'menu') menu();
  if (act === 'exit') exit?.();
  if (act === 'endless') {
    world.endless = true;
    world.won = false;
    resume();
  }
});
screen.addEventListener('submit', (e) => {
  e.preventDefault();
  const field = $<HTMLInputElement>('#code');
  if (print(field.value.trim()) === DEV_PRINT) {
    dev = true;
    sound.play('award');
    settings();
  } else {
    sound.play('deny');
    field.value = '';
    field.placeholder = 'Неверный пароль';
  }
});
screen.addEventListener('input', (e) => {
  const r = e.target as HTMLInputElement;
  if (!r.dataset.range) return;
  (store as Record<string, unknown>)[r.dataset.range] = Number(r.value);
  apply();
});

// Кнопка «Назад» на Android: пауза, возврат в меню, а из меню свернуть игру (false)
Object.assign(window, {
  lunatikiBack(): boolean {
    if (state === 'play') pause();
    else if (screen.querySelector('[data-do="back"]')) back();
    else if (state === 'menu') return false;
    else menu();
    return true;
  },
});

// ── Кадры ──
let last = performance.now();
function tick(real: number): void {
  const dt = Math.min(real, 0.05);
  slowDt = dt;
  slow = Math.max(0, slow - dt);
  const live = state === 'play' && view.flight > 0.55;
  if (live) {
    readInput();
    const pace = slow > 0 ? 0.4 : 1;
    const n = Math.max(1, Math.ceil((dt * pace) / (1 / 60)));
    for (let i = 0; i < n; i++) world.step((dt * pace) / n, input);
    world.takeEvents().forEach(happen);
    listen();
  }
  const still = state === 'pause' ? 0 : dt;
  view.render(world, still);
  sound.update(state === 'play');
  drawMarks(state === 'play');
  drawPopups(still);
  if (state === 'play') drawHud();
}
function loop(now: number): void {
  const real = (now - last) / 1000;
  last = now;
  tick(real);
  if (store.quality === 'auto' && !document.hidden) {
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
  while (!open(store.planet)) store.planet--;
  if (touch()) auto.phone();
  view.resize(innerWidth, innerHeight);
  newGlobe();
  apply();
  menu();
  $('#loading').hidden = true;
  if (location.hash.startsWith('#test')) Object.assign(window, { game: { view, input, store, tick, happen, get world() { return world; }, get state() { return state; }, start, menu, finish, apply, travel } });
  if (location.hash !== '#test') requestAnimationFrame((t) => ((last = t), loop(t)));
}, 30);
