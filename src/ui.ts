import type { Daily, DailyRow } from './daily';
import { DIFFICULTIES, type DifficultyId } from './difficulty';
import type { FpsResult } from './fpsTest';
import type { Tutor } from './tutor';
import { type Perk, PER_PLANET, PLANETS, stageOf, type Upgrade, upgradeCost } from './levels';
import { AWARDS, HATS, type Look, RAYS, SUITS } from './meta';
import { cleanNick, MAX_PLAYERS, type Rank, type SaveData } from './save';

export interface Button {
  text: string;
  action: () => void;
  main?: boolean;
}

const $ = (id: string) => document.getElementById(id)!;

export const stage = $('stage');
export const canvas = $('view') as HTMLCanvasElement;
const hud = $('hud');
const screenEl = $('screen');

/** Щелчок по любой кнопке: сюда подключается звук */
export let onClick: () => void = () => {};
export function setOnClick(f: () => void): void {
  onClick = f;
}

function button(b: Button): HTMLButtonElement {
  const el = document.createElement('button');
  el.innerHTML = b.text;
  if (b.main) el.className = 'main';
  el.addEventListener('click', () => {
    onClick();
    b.action();
  });
  return el;
}

/** Показывает экран поверх игры. body - доверенная разметка из этого файла */
function showScreen(kind: string, title: string, body: string, buttons: Button[]): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'panel';
  // Перерисовка того же экрана после покупки не должна мигать и сбрасывать прокрутку
  const same = screenEl.className === kind && screenEl.querySelector('h1')?.textContent === title;
  const scroll = screenEl.querySelector('.scroll')?.scrollTop ?? 0;
  if (same) panel.style.animation = 'none';
  panel.innerHTML = `<h1>${title}</h1>${body}<div class="buttons"></div>`;
  panel.querySelector('.buttons')!.append(...buttons.map(button));
  screenEl.className = kind;
  screenEl.replaceChildren(panel);
  if (same) panel.querySelector('.scroll')?.scrollTo(0, scroll);
  stage.classList.remove('aiming');
  $('hint').classList.remove('show');
  return panel;
}

export function hideScreen(): void {
  screenEl.replaceChildren();
  screenEl.className = '';
  stage.classList.add('aiming');
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const num = (n: number) => n.toLocaleString('ru-RU');
const starRow = (n: number) => `<span class="stars">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">★</i>`).join('')}</span>`;
const dustTag = (n: number) => `<span class="dust">✨ ${num(n)}</span>`;

/** «10 лунатиков», «1 лунатик», «22 лунатика» */
export function count(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  const word = h > 10 && h < 20 ? many : d === 1 ? one : d > 1 && d < 5 ? few : many;
  return `${n} ${word}`;
}
const points = (n: number) => `${num(n)} ${count(n, 'очко', 'очка', 'очков').split(' ')[1]}`;

const musicText = (on: boolean) => (on ? '🎵 Музыка: вкл' : '🔇 Музыка: выкл');

export function showMenu(
  save: SaveData,
  phone: boolean,
  a: { play: () => void; map: () => void; daily: () => void; duo: (two: boolean) => void; phone: (on: boolean) => void; difficulty: () => void; tutor: () => void; players: () => void; music: () => void; dev: () => void; shop: () => void; wardrobe: () => void; album: () => void; awards: () => void; settings: () => void; exit?: () => void },
): void {
  const started = save.unlocked > 1 || save.stars[0] > 0;
  const stars = save.stars.reduce((x, y) => x + y, 0);
  const i = save.unlocked - 1;
  const panel = showScreen(
    'title',
    'Лунатики2',
    started ? `<p class="purse"><span>★ ${stars}</span>${dustTag(save.dust)}</p>` : '<p class="lead">Они боятся света. Поймайте в&nbsp;луч, и&nbsp;лунатик с&nbsp;разбега лопнет о&nbsp;стену!</p>',
    [
      { text: started ? `Играть: ${PLANETS[Math.floor(i / PER_PLANET)].title} ${(i % PER_PLANET) + 1}` : 'Играть', action: a.play, main: true },
      { text: `👤 ${cleanNick(save.nick)}: рейтинг`, action: a.players },
      { text: '🪐 Карта планет', action: a.map },
      { text: '📅 Испытание дня', action: a.daily },
      { text: `${DIFFICULTIES.find((d) => d.id === save.difficulty)?.icon ?? '🎚️'} Сложность${save.difficulty ? `: ${DIFFICULTIES.find((d) => d.id === save.difficulty)!.title.toLowerCase()}` : ''}`, action: a.difficulty },
      { text: '🎓 Обучение', action: a.tutor },
      { text: '🔧 Мастерская', action: a.shop },
      { text: '🎩 Гардероб', action: a.wardrobe },
      { text: '📖 Альбом', action: a.album },
      { text: '🏆 Награды', action: a.awards },
      { text: '⚙️ Настройки', action: a.settings },
      { text: musicText(save.musicOn), action: a.music },
      { text: '🛠️ Разработчик', action: a.dev },
      ...(a.exit ? [{ text: '🚪 Выход', action: a.exit }] : []),
    ],
  );
  panel.classList.add('menu');
  // Два переключателя прямо над кнопкой «Играть»: сколько игроков и на чём играем
  const row = document.createElement('div');
  row.className = 'toggles';
  const pair = (options: [string, boolean, () => void][]) => {
    const box = document.createElement('div');
    box.className = 'players';
    for (const [text, on, action] of options) {
      const b = button({ text, action });
      b.setAttribute('aria-pressed', String(on));
      box.append(b);
    }
    row.append(box);
  };
  pair([['👤 Один', !save.duo, () => a.duo(false)], ['👥 Вдвоём', save.duo, () => a.duo(true)]]);
  pair([['💻 ПК', !phone, () => a.phone(false)], ['📱 Телефон', phone, () => a.phone(true)]]);
  panel.querySelector('.buttons')!.before(row);
  if (save.duo) row.insertAdjacentHTML('afterend', `<p class="note">${phone ? 'Каждый светит своим джойстиком, ходить вдвоём можно только на ПК' : 'Первый: мышь и <kbd>WASD</kbd>. Второй: <kbd>стрелки</kbd> ходить, <kbd>N</kbd><kbd>M</kbd> луч, <kbd>правый Shift</kbd> турбо, <kbd>Enter</kbd> вспышка'}</p>`);
}

export function showMap(
  save: SaveData,
  planet: number,
  a: { play: (i: number) => void; endless: (p: number) => void; look: (p: number) => void; back: () => void },
): void {
  const p = PLANETS[planet];
  const first = planet * PER_PLANET;
  const open = save.unlocked > first;
  const beaten = save.stars[first + PER_PLANET - 1] > 0;
  const panel = showScreen(
    'side',
    p.title,
    `<div class="planets"></div>
     <p>${p.place}. ${p.fact}</p>
     <div class="stages"></div>`,
    [
      { text: 'В меню', action: a.back },
      ...(beaten ? [{ text: `♾️ Бесконечный режим${save.endless[planet] ? `: ${num(save.endless[planet])}` : ''}`, action: () => a.endless(planet) }] : []),
    ],
  );
  const row = panel.querySelector('.planets')!;
  PLANETS.forEach((q, i) => {
    const el = document.createElement('button');
    const ok = save.unlocked > i * PER_PLANET;
    el.className = `ball${i === planet ? ' on' : ''}${ok ? '' : ' locked'}`;
    el.style.background = `radial-gradient(circle at 34% 30%, ${q.colors[0]}, ${q.colors[1]} 78%)`;
    el.title = q.title;
    el.setAttribute('aria-label', q.title);
    el.addEventListener('click', () => {
      onClick();
      showMap(save, i, a);
    });
    row.append(el);
  });
  const list = panel.querySelector('.stages')!;
  for (let s = 0; s < PER_PLANET; s++) {
    const i = first + s;
    const ok = i < save.unlocked;
    const el = document.createElement('button');
    el.className = `stage${ok ? '' : ' locked'}${s === PER_PLANET - 1 ? ' boss' : ''}${i === save.unlocked - 1 ? ' next' : ''}`;
    el.innerHTML = `<b>${ok ? s + 1 : '🔒'}</b><strong>${stageOf(i).title}</strong>${starRow(save.stars[i])}`;
    el.title = stageOf(i).hint;
    if (ok)
      el.addEventListener('click', () => {
        onClick();
        a.play(i);
      });
    else el.disabled = true;
    list.append(el);
  }
  if (!open) panel.querySelector('p')!.insertAdjacentHTML('beforeend', ` <strong>Откроется, когда победите короля: ${PLANETS[planet - 1].title}.</strong>`);
  a.look(planet);
}

export function showShop(save: SaveData, all: Upgrade[], buy: (u: Upgrade) => void, back: () => void): void {
  const panel = showScreen('dim', 'Мастерская', `<p class="purse">${dustTag(save.dust)}<span>Улучшения действуют всегда</span></p><div class="grid"></div>`, [{ text: 'В меню', action: back }]);
  const grid = panel.querySelector('.grid')!;
  for (const u of all) {
    const n = save.upgrades[u.id] ?? 0;
    const cost = upgradeCost(u, n);
    const full = n >= u.max;
    const el = document.createElement('button');
    el.className = `card${full ? ' full' : save.dust < cost ? ' poor' : ' can'}`;
    el.innerHTML = `<b>${u.icon}</b><strong>${u.title}</strong><small>${u.text}</small><span class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span><em>${full ? 'Максимум' : `✨ ${num(cost)}`}</em>`;
    el.addEventListener('click', () => buy(u));
    grid.append(el);
  }
}

export function showWardrobe(save: SaveData, pick: (kind: 'suit' | 'ray' | 'hat', item: Look) => void, back: () => void): void {
  const panel = showScreen('side', 'Гардероб', `<p class="purse">${dustTag(save.dust)}</p><div class="wear scroll"></div>`, [{ text: 'В меню', action: back }]);
  const box = panel.querySelector('.wear')!;
  const group = (title: string, kind: 'suit' | 'ray' | 'hat', list: Look[]) => {
    const h = document.createElement('h2');
    h.textContent = title;
    const row = document.createElement('div');
    row.className = 'swatches';
    for (const q of list) {
      const mine = q.cost === 0 || save.owned.includes(`${kind}-${q.id}`);
      const el = document.createElement('button');
      el.className = `swatch${save[kind] === q.id ? ' on' : ''}${mine ? '' : save.dust < q.cost ? ' poor' : ''}`;
      el.innerHTML = `${kind === 'hat' ? `<b>${q.color}</b>` : `<b style="background:${q.color}"></b>`}<strong>${q.title}</strong><small>${save[kind] === q.id ? 'Надето' : mine ? 'Надеть' : `✨ ${num(q.cost)}`}</small>`;
      el.addEventListener('click', () => pick(kind, q));
      row.append(el);
    }
    box.append(h, row);
  };
  group('Скафандр', 'suit', SUITS);
  group('Шапка', 'hat', HATS);
  group('Луч', 'ray', RAYS);
}

interface AlbumCard {
  key: string;
  title: string;
  text: string;
  color: number;
  kind: 'small' | 'medium' | 'large';
  i: number;
}

export function showAlbum(save: SaveData, cards: AlbumCard[], look: (c: AlbumCard) => void, back: () => void): void {
  const met = cards.filter((c) => save.album[c.key] !== undefined).length;
  const panel = showScreen('album', 'Альбом', `<p class="purse"><span>Встречено ${met} из ${cards.length}</span></p><div class="mugs"></div><div class="bio"></div>`, [{ text: 'В меню', action: back }]);
  const list = panel.querySelector('.mugs')!;
  const bio = panel.querySelector('.bio')!;
  const show = (c: AlbumCard, el: HTMLElement) => {
    list.querySelector('.on')?.classList.remove('on');
    el.classList.add('on');
    const seen = save.album[c.key] !== undefined;
    bio.innerHTML = `<h2>${c.title}</h2><p>${c.text}</p><p>${seen ? `Лопнуто: <strong>${num(save.album[c.key])}</strong>` : 'Вы его ещё не встречали.'}</p>`;
    look(c);
  };
  cards.forEach((c, i) => {
    const el = document.createElement('button');
    const seen = save.album[c.key] !== undefined;
    el.className = `mug ${c.kind}${seen ? '' : ' unseen'}`;
    el.style.setProperty('--c', `#${c.color.toString(16).padStart(6, '0')}`);
    el.textContent = seen ? c.title : '???';
    el.addEventListener('click', () => {
      onClick();
      show(c, el);
    });
    list.append(el);
    if (i === 0) show(c, el);
  });
}

export function showAwards(save: SaveData, back: () => void): void {
  showScreen(
    'dim',
    'Награды',
    `<div class="awards scroll">${AWARDS.map((w) => {
      const v = Math.min(w.goal, w.value(save));
      const done = save.awards.includes(w.id);
      return `<div class="award${done ? ' done' : ''}"><b>${w.icon}</b><span><strong>${w.title}</strong><small>${w.text}</small><i><u style="width:${(v / w.goal) * 100}%"></u></i></span><em>${done ? '✓' : `${num(v)}/${num(w.goal)}`}</em></div>`;
    }).join('')}</div>`,
    [{ text: 'В меню', action: back }],
  );
}

export function showSettings(
  save: SaveData,
  info: string,
  change: () => void,
  a: { fpsTest?: () => void; unlock: () => void; intro?: () => void; back: () => void },
): void {
  const option = (v: string, t: string) => `<option value="${v}"${save.quality === v ? ' selected' : ''}>${t}</option>`;
  const panel = showScreen(
    'side',
    'Настройки',
    `<div class="settings">
      <label>Громкость <input id="s-volume" type="range" min="0" max="100" value="${Math.round(save.volume * 100)}" /></label>
      <label>Музыка <input id="s-music" type="range" min="0" max="100" value="${Math.round(save.music * 100)}" /></label>
      <label>Лунатики болтают <input id="s-voices" type="checkbox"${save.voices ? ' checked' : ''} /></label>
      <label>Управление <select id="s-controls">${(['auto', 'mouse', 'touch'] as const).map((v, i) => `<option value="${v}"${save.controls === v ? ' selected' : ''}>${['Само определит', 'Мышь и клавиатура', 'Кнопки на экране'][i]}</option>`).join('')}</select></label>
      <label>Живая камера <input id="s-lively" type="checkbox"${save.lively ? ' checked' : ''} /></label>
      <label>Графика <select id="s-quality">${option('auto', 'Автоматически')}${option('high', 'Высокая')}${option('medium', 'Средняя')}${option('low', 'Низкая')}</select></label>
      <label>Показывать FPS <input id="s-fps" type="checkbox"${save.showFps ? ' checked' : ''} /></label>
      <p class="note">${info}</p>
      <div class="keys">
        <span><kbd>Мышь</kbd> луч</span><span><kbd>Щелчок</kbd> вспышка</span><span><kbd>Держать левую</kbd> турболуч</span>
        <span><kbd>Правая</kbd> схватить и бросить или вращать камеру</span><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> ходить</span><span><kbd>Q</kbd><kbd>E</kbd> вращать камеру</span>
        <span><kbd>колёсико</kbd> ближе и дальше</span><span><kbd>Esc</kbd> пауза</span><span><kbd>F</kbd> во весь экран</span>
      </div>
    </div>`,
    [
      { text: 'Готово', action: a.back, main: true },
      ...(a.intro ? [{ text: 'Показать заставку', action: a.intro }] : []),
      ...(a.fpsTest ? [{ text: 'Проверить FPS', action: a.fpsTest }] : []),
      ...(save.unlocked < 96 && a.fpsTest ? [{ text: 'Открыть все уровни', action: a.unlock }] : []),
    ],
  );
  const get = <T extends HTMLElement>(id: string) => panel.querySelector<T>(`#${id}`)!;
  panel.addEventListener('input', () => {
    save.volume = Number(get<HTMLInputElement>('s-volume').value) / 100;
    save.music = Number(get<HTMLInputElement>('s-music').value) / 100;
    save.quality = get<HTMLSelectElement>('s-quality').value as SaveData['quality'];
    save.showFps = get<HTMLInputElement>('s-fps').checked;
    save.lively = get<HTMLInputElement>('s-lively').checked;
    save.voices = get<HTMLInputElement>('s-voices').checked;
    save.controls = get<HTMLSelectElement>('s-controls').value as SaveData['controls'];
    change();
  });
  // Щелчок показывает новую громкость на слух
  panel.addEventListener('change', () => onClick());
}

export function showPause(note: string, musicOn: boolean, a: { music: () => void; resume: () => void; restart: () => void; settings: () => void; menu: () => void; dev?: () => void }): void {
  showScreen('dim', 'Пауза', `<p class="note">${note}</p>`, [
    { text: 'Продолжить', action: a.resume, main: true },
    { text: 'Начать заново', action: a.restart },
    { text: musicText(musicOn), action: a.music },
    { text: 'Настройки', action: a.settings },
    ...(a.dev ? [{ text: '🛠️ Разработчик', action: a.dev }] : []),
    { text: 'В меню', action: a.menu },
  ]);
}

export function showCards(perks: Perk[], take: (i: number) => void): void {
  const panel = showScreen('dim cards', 'Выберите улучшение', '<div class="perks"></div>', []);
  const box = panel.querySelector('.perks')!;
  perks.forEach((p, i) => {
    const el = document.createElement('button');
    el.className = 'perk';
    el.style.animationDelay = `${i * 0.08}s`;
    el.innerHTML = `<b>${p.icon}</b><strong>${p.title}</strong><small>${p.text}</small><kbd>${i + 1}</kbd>`;
    el.addEventListener('click', () => take(i));
    box.append(el);
  });
}

export function showWin(
  r: { title: string; stars: number; combo: number; need: number; clean: boolean; seconds: number; score: number; dust: number; last: boolean; next: string },
  a: { next: () => void; again: () => void; menu: () => void },
  ding: (i: number) => void,
): void {
  const task = (ok: boolean, t: string) => `<li class="${ok ? 'ok' : ''}">${ok ? '★' : '☆'} ${t}</li>`;
  const panel = showScreen(
    'dim win',
    r.last ? 'Галактика свободна!' : r.title,
    `<div class="big">${[1, 2, 3].map((i) => `<i class="${i <= r.stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.28}s">★</i>`).join('')}</div>
     <ul>${task(true, 'Уровень пройден')}${task(r.clean, 'Ни одного потерянного сердца')}${task(r.combo >= r.need, `Серия ×${r.need} (у вас ×${r.combo})`)}</ul>
     <p><strong>${points(r.score)}</strong> за ${clock(r.seconds)} ${dustTag(r.dust)}</p>`,
    [
      { text: r.last ? 'В меню' : `Дальше: ${r.next}`, action: a.next, main: true },
      { text: 'Ещё раз', action: a.again },
      { text: 'Карта', action: a.menu },
    ],
  );
  for (let i = 1; i <= r.stars; i++)
    setTimeout(() => {
      if (panel.isConnected) ding(i);
    }, 250 + i * 280);
}

export function showLose(score: number, dust: number, who: string, tip: string, again: () => void, menu: () => void): void {
  showScreen(
    'dim',
    'Вас поймали',
    `<p>${who} добрался до вас. Набрано ${points(score)}, пыль остаётся вам: ${dustTag(dust)}</p><p class="note">${tip}</p>`,
    [
      { text: 'Ещё раз', action: again, main: true },
      { text: 'В меню', action: menu },
    ],
  );
}

export function showEndless(r: { seconds: number; score: number; record: boolean; dust: number; pops: number }, again: () => void, map: () => void): void {
  showScreen(
    'dim',
    r.record ? 'Новый рекорд!' : 'Отличный забег',
    `<p>Вы продержались <strong>${clock(r.seconds)}</strong> и лопнули ${count(r.pops, 'лунатика', 'лунатиков', 'лунатиков')}.</p><p><strong>${points(r.score)}</strong> ${dustTag(r.dust)}</p>`,
    [
      { text: 'Ещё раз', action: again, main: true },
      { text: 'Карта', action: map },
    ],
  );
}

export function showFpsResult(r: FpsResult, info: string, verdict: string, again: () => void, back: () => void): void {
  showScreen(
    'dim',
    `${r.average.toFixed(0)} FPS`,
    `<p>В худшие моменты ${r.low.toFixed(0)} FPS. На кадр уходит: процессор <strong>${r.cpuMs.toFixed(1)} мс</strong>, видеокарта <strong>${
      r.gpuMs === null ? 'неизвестно' : `${r.gpuMs.toFixed(1)} мс`
    }</strong>. Для 60 FPS нужно не больше 16,7 мс.</p>
     <p><strong>${verdict}</strong></p><p class="note">${info.replace(/[<>&]/g, '')}</p>`,
    [
      { text: 'Назад', action: back, main: true },
      { text: 'Повторить', action: again },
    ],
  );
}

// ── Сложность, разработчик, испытание дня ──

export function showDifficulty(now: string, pick: (id: DifficultyId) => void, back?: () => void): void {
  const panel = showScreen('dim cards', 'Выберите сложность', '<div class="perks"></div>', back ? [{ text: 'Назад', action: back }] : []);
  const box = panel.querySelector('.perks')!;
  DIFFICULTIES.forEach((d, i) => {
    const el = document.createElement('button');
    el.className = `perk hard${i}${now === d.id ? ' on' : ''}`;
    el.innerHTML = `<b>${d.icon}</b><strong>${d.title}</strong><small>${d.text}</small><kbd>${i + 1}</kbd>`;
    el.addEventListener('click', () => {
      onClick();
      pick(d.id);
    });
    box.append(el);
  });
}

export interface DevSetup {
  planet: number;
  stage: number;
  digit: number;
  immortal: boolean;
  shop: boolean;
  duo: boolean;
  endless: boolean;
}

/** Рейтинг игроков этого устройства; щелчок по строке сажает игрока за игру */
export function showPlayers(ranks: Rank[], a: { pick: (id: number) => void; add: () => void; rename: () => void; remove: (id: number) => void; back: () => void }): void {
  const panel = showScreen('side', 'Игроки', '<div class="ranks scroll"></div><p class="note">У каждого свои звёзды, пыль, улучшения и рекорды. Выберите, кто играет.</p>', [
    ...(ranks.length < MAX_PLAYERS ? [{ text: '➕ Новый игрок', action: a.add, main: true }] : []),
    { text: 'Переименовать', action: a.rename },
    { text: 'В меню', action: a.back },
  ]);
  const box = panel.querySelector('.ranks')!;
  ranks.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'rank';
    const el = button({
      text: `<b>${['🥇', '🥈', '🥉'][i] ?? i + 1}</b><strong>${cleanNick(r.name)}</strong><span>★ ${r.stars}</span><small>${num(r.score)} очков, лопнуто ${num(r.pops)}, ${PLANETS[Math.floor((r.level - 1) / PER_PLANET)].title} ${((r.level - 1) % PER_PLANET) + 1}</small>`,
      action: () => a.pick(r.id),
    });
    if (r.me) el.classList.add('on');
    row.append(el);
    if (ranks.length > 1) {
      // Удаление со вторым нажатием: прогресс не вернуть
      const del = button({
        text: '🗑️',
        action: () => {
          if (del.classList.contains('sure')) return a.remove(r.id);
          del.classList.add('sure');
          del.textContent = 'Удалить?';
        },
      });
      del.setAttribute('aria-label', `Удалить игрока ${cleanNick(r.name)}`);
      row.append(del);
    }
    box.append(row);
  });
}

/** Ввод имени. done возвращает текст ошибки или '' */
export function showName(title: string, now: string, done: (name: string) => string, back: () => void): void {
  let input: HTMLInputElement;
  const go = () => {
    const wrong = input.value.trim() ? done(input.value) : 'Введите имя';
    if (wrong) panel.querySelector('.note')!.textContent = wrong;
  };
  const panel = showScreen('dim name', title, '<label class="nick">Имя <input maxlength="14" autocomplete="off" /></label><p class="note">До 14 букв и цифр. Под этим именем вы будете в рейтинге.</p>', [
    { text: 'Готово', action: go, main: true },
    { text: 'Назад', action: back },
  ]);
  input = panel.querySelector('input')!;
  input.value = now;
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') go();
  });
  input.focus();
}

/** check возвращает false, если пароль не подошёл */
export function showPassword(check: (text: string) => boolean, back: () => void): void {
  let input: HTMLInputElement;
  const go = () => {
    if (check(input.value)) return;
    input.value = '';
    input.placeholder = 'Неверный пароль';
    input.focus();
  };
  const panel = showScreen('dim', 'Разработчик', '<label class="nick">Пароль <input type="password" inputmode="numeric" autocomplete="off" maxlength="20" /></label>', [
    { text: 'Войти', action: go, main: true },
    { text: 'В меню', action: back },
  ]);
  input = panel.querySelector('input')!;
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') go();
  });
  input.focus();
}

export function showDev(d: DevSetup, look: (p: number) => void, a: { play: () => void; back: () => void }): void {
  const level = d.planet * PER_PLANET + d.stage;
  const names = DIFFICULTIES.map((q) => `${q.title.toLowerCase()} ${q.level}`).join(', ');
  const box = (id: keyof DevSetup, text: string) => `<label><input type="checkbox" data-id="${id}"${d[id] ? ' checked' : ''} /> ${text}</label>`;
  const panel = showScreen(
    'side',
    'Разработчик',
    `<div class="planets"></div>
     <p><strong>${PLANETS[d.planet].title}</strong>. Прогресс и пыль здесь не меняются.</p>
     <div class="stages dev"></div>
     <label class="digit">Сложность <input type="range" min="1" max="10" step="1" value="${d.digit}" /><b>${d.digit}</b></label>
     <p class="note">Сейчас в игре: ${names}.</p>
     <div class="checks">${box('immortal', 'Бессмертие')}${box('shop', 'Вся мастерская')}${box('duo', 'Вдвоём')}${box('endless', 'Бесконечный режим')}</div>`,
    [
      { text: 'Играть', action: a.play, main: true },
      { text: 'В меню', action: a.back },
    ],
  );
  const redraw = () => {
    onClick();
    showDev(d, look, a);
  };
  PLANETS.forEach((q, i) => {
    const el = document.createElement('button');
    el.className = `ball${i === d.planet ? ' on' : ''}`;
    el.style.background = `radial-gradient(circle at 34% 30%, ${q.colors[0]}, ${q.colors[1]} 78%)`;
    el.title = q.title;
    el.setAttribute('aria-label', q.title);
    el.addEventListener('click', () => {
      d.planet = i;
      redraw();
      look(i);
    });
    panel.querySelector('.planets')!.append(el);
  });
  for (let s = 0; s < PER_PLANET; s++) {
    const el = document.createElement('button');
    el.className = `stage${s === PER_PLANET - 1 ? ' boss' : ''}${s === d.stage ? ' next' : ''}`;
    el.innerHTML = `<b>${s + 1}</b><strong>${stageOf(level - d.stage + s).title}</strong>`;
    el.addEventListener('click', () => {
      d.stage = s;
      redraw();
    });
    panel.querySelector('.stages')!.append(el);
  }
  const range = panel.querySelector<HTMLInputElement>('.digit input')!;
  range.addEventListener('input', () => {
    d.digit = Number(range.value);
    panel.querySelector('.digit b')!.textContent = range.value;
  });
  for (const el of panel.querySelectorAll<HTMLInputElement>('.checks input')) el.addEventListener('change', () => ((d as unknown as Record<string, boolean>)[el.dataset.id!] = el.checked));
}

export function showDevEnd(won: boolean, text: string, a: { again: () => void; next: () => void; dev: () => void }): void {
  showScreen(won ? 'win' : 'dim', won ? 'Пройдено' : 'Поймали', `<p>${text}</p>`, [
    { text: 'Ещё раз', action: a.again, main: true },
    { text: 'Следующий уровень', action: a.next },
    { text: '🛠️ Разработчик', action: a.dev },
  ]);
}

/** place > 0: только что сыграли и заняли это место */
export function showDaily(save: SaveData, d: Daily, last: { score: number; seconds: number; place: number } | null, a: { play: () => void; back: () => void; players: () => void }): void {
  const today = save.daily.filter((r) => r.day === d.key);
  const older = [...new Set(save.daily.map((r) => r.day))].filter((x) => x !== d.key).slice(0, 4);
  const date = (key: string) => key.split('-').reverse().slice(0, 2).join('.');
  const row = (r: DailyRow, i: number) => `<tr${last && r.name === save.nick ? ' class="on"' : ''}><td>${i + 1}</td><td>${cleanNick(r.name)}</td><td>${num(r.score)}</td><td>${clock(r.seconds)}</td></tr>`;
  showScreen(
    'side',
    last ? (last.place === 1 ? 'Лучший за день!' : 'Испытание окончено') : 'Испытание дня',
    `${last ? `<p>Набрано <strong>${points(last.score)}</strong>, продержались <strong>${clock(last.seconds)}</strong>.</p>` : ''}
     <p><strong>${date(d.key)}. ${PLANETS[d.planet].title}</strong>. Сегодня: ${d.rules.map((r) => `<span class="rule">${r.icon} ${r.title}</span>`).join(' ')}</p>
     <p class="note">Продержитесь подольше. Лунатики, карточки и правила сегодня одинаковы у всех, улучшения из мастерской отключены.</p>
     <p>Играет <strong>${cleanNick(save.nick)}</strong></p>
     <table class="top">${today.length ? today.map(row).join('') : '<tr><td colspan="4">Сегодня ещё никто не играл</td></tr>'}</table>
     ${older.length ? `<p class="note">Раньше: ${older.map((k) => `${date(k)} ${cleanNick(save.daily.find((r) => r.day === k)!.name)} ${num(save.daily.find((r) => r.day === k)!.score)}`).join(', ')}</p>` : ''}
     <p class="note">Таблица хранится на этом устройстве.</p>`,
    [
      { text: last ? 'Ещё раз' : 'Играть', action: a.play, main: true },
      { text: '👤 Сменить игрока', action: a.players },
      { text: 'В меню', action: a.back },
    ],
  );
}

// ── Обучение, заставка, кнопки на экране ──

export function showTutorEnd(play: () => void, menu: () => void): void {
  showScreen('win', 'Обучение пройдено!', '<p>Теперь вы умеете всё, что нужно охотнику на лунатиков.</p>', [
    { text: 'Играть', action: play, main: true },
    { text: 'В меню', action: menu },
  ]);
}

const tutorEl = $('tutor');
export function setTutor(t: Tutor | null, touch = false): void {
  const s = t?.step ?? null;
  tutorEl.hidden = s === null;
  if (!s) return;
  tutorEl.className = `${s.icon} ${touch ? 'by-touch' : 'by-mouse'}`;
  tutorEl.querySelector('p')!.textContent = touch ? s.touch : s.mouse;
  const [now, all] = t!.progress;
  tutorEl.querySelector('.dots')!.innerHTML = Array.from({ length: all }, (_, i) => `<i class="${i < now ? 'on' : i === now ? 'now' : ''}"></i>`).join('');
}
export const onTutorSkip = (f: () => void) => $('tutor-skip').addEventListener('click', f);

export function caption(text: string): void {
  $('caption').textContent = text;
  stage.classList.toggle('cinema', text !== '');
  replay($('caption'));
}

export function setPad(on: boolean, two: boolean): void {
  $('pad').hidden = !on;
  $('pad').classList.toggle('duo', two);
}

export interface HudState {
  title: string;
  left: string;
  total: string;
  score: number;
  combo: number;
  /** Сколько от серии осталось времени, 0..1 */
  comboLeft: number;
  /** Заряд вспышки, батарейка и опыт до карточки, 0..1 */
  charge: number;
  battery: number;
  overheat: boolean;
  hearts: number;
  dust: number;
  xp: number;
}

const comboEl = $('combo');
const flashEl = $('flash');
const batteryEl = $('battery');
const ringEl = $('ring');

export function setHud(h: HudState | null): void {
  hud.hidden = h === null;
  if (h === null) {
    $('popups').replaceChildren();
    $('perks').replaceChildren();
    return;
  }
  setHtml($('hud-level'), h.title);
  setHtml($('hud-left'), h.left);
  setHtml($('hud-total'), h.total);
  setHtml($('hud-score'), num(h.score));
  setHtml($('hud-dust'), `✨ ${num(h.dust)}`);
  setHtml($('hearts'), '❤️'.repeat(Math.min(9, h.hearts)));
  comboEl.classList.toggle('on', h.combo > 1);
  if (h.combo > 1) setHtml(comboEl.querySelector('em')!, `×${h.combo}`);
  comboEl.querySelector('i')!.style.transform = `scaleX(${h.comboLeft.toFixed(3)})`;
  const charge = Math.min(1, h.charge);
  flashEl.classList.toggle('ready', charge >= 1);
  ringEl.classList.toggle('ready', charge >= 1);
  flashEl.querySelector('i')!.style.transform = `scaleX(${charge.toFixed(3)})`;
  batteryEl.classList.toggle('hot', h.overheat);
  batteryEl.querySelector('i')!.style.transform = `scaleX(${h.battery.toFixed(3)})`;
  $('xp').querySelector('i')!.style.transform = `scaleX(${Math.min(1, h.xp).toFixed(3)})`;
  (ringEl.lastElementChild as SVGElement).style.strokeDashoffset = String(100 - charge * 100);
}

/** Взятые карточки видны значками */
export function addPerk(p: Perk): void {
  const el = document.createElement('span');
  el.textContent = p.icon;
  el.title = p.title;
  $('perks').append(el);
}

/** Кольцо заряда вокруг человека; координаты в долях кадра */
export function placeRing(x: number, y: number, on: boolean): void {
  ringEl.style.visibility = on ? '' : 'hidden';
  ringEl.style.left = `${(x * 100).toFixed(2)}%`;
  ringEl.style.top = `${(y * 100).toFixed(2)}%`;
}

/** Надпись, которая всплывает над площадкой. kind: '' | hot | word | sneeze | bad */
export function popup(x: number, y: number, text: string, kind: string): void {
  const box = $('popups');
  if (box.childElementCount > (kind === 'say' ? 6 : 16)) return;
  const el = document.createElement('span');
  el.textContent = text;
  el.className = kind;
  el.style.left = `${Math.min(0.96, Math.max(0.04, x)) * 100}%`;
  el.style.top = `${Math.min(0.94, Math.max(0.1, y)) * 100}%`;
  if (kind === 'word') {
    el.style.setProperty('--r', `${(Math.random() - 0.5) * 34}deg`);
    el.style.color = `hsl(${Math.random() * 360} 100% 66%)`;
  }
  el.addEventListener('animationend', () => el.remove());
  box.append(el);
}

function replay(el: HTMLElement): void {
  el.classList.remove('show');
  void el.offsetWidth; // перезапускает анимацию
  el.classList.add('show');
}

/** Похвала за длинную серию */
export function praise(text: string, combo: number): void {
  document.querySelector('.praise')?.remove();
  const el = document.createElement('div');
  el.className = 'praise';
  el.textContent = text;
  el.style.setProperty('--h', String((combo * 37) % 360));
  el.addEventListener('animationend', () => el.remove());
  stage.append(el);
}

/** Красная рамка по краям кадра */
export function hurt(): void {
  replay($('ouch'));
}

/** Подсказка внизу экрана */
export function hint(text: string): void {
  $('hint').textContent = text;
  replay($('hint'));
}

/** Всплывающая карточка сбоку: новый вид или награда */
export function toast(title: string, text: string, color = 0xffd08a): void {
  const box = $('toasts');
  if (box.childElementCount > 3) box.firstElementChild?.remove();
  const el = document.createElement('div');
  el.style.setProperty('--c', `#${color.toString(16).padStart(6, '0')}`);
  el.innerHTML = `<b>${title}</b><span>${text}</span>`;
  el.addEventListener('animationend', () => el.remove());
  box.append(el);
}

/** Крупная надпись */
export function announce(title: string, sub: string): void {
  const el = $('announce');
  el.innerHTML = `<b>${title}</b><span>${sub}</span>`;
  replay(el);
}

export function setFps(text: string): void {
  setHtml($('fps'), text);
}

/** Пятно света на заголовке меню идёт за курсором */
export function lightTitle(x: number, y: number): void {
  const h1 = screenEl.querySelector('h1');
  if (!h1) return;
  const r = h1.getBoundingClientRect();
  h1.style.setProperty('--lx', `${x - r.left}px`);
  h1.style.setProperty('--ly', `${y - r.top}px`);
}

const shown = new WeakMap<HTMLElement, string>();
/** Трогает страницу, только когда текст действительно поменялся */
function setHtml(el: HTMLElement, html: string): void {
  if (shown.get(el) === html) return;
  shown.set(el, html);
  el.innerHTML = html;
}
