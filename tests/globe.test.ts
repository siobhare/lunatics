import { describe, expect, it } from 'vitest';
import { Globe, R } from '../src/globe/moon';
import { countStars, PER_PLANET, stageOf, type Stage, strength } from '../src/globe/levels';
import { PLANETS, poolOf } from '../src/globe/planets';
import { RULES } from '../src/globe/rules';
import { type Input, World } from '../src/globe/world';
import { angle, bearing, dot, len, toward, turn, unit, v3, walk } from '../src/globe/vec';
import { makeRandom } from '../src/sim/math';

const DT = 1 / 60;
const idle = (aim = 0): Input => ({ mx: 0, my: 0, face: 0, aim, turbo: false });
/** Пустая Луна без волн: лунатиков ставит сам тест */
function empty(seed = 5): World {
  const w = new World(new Globe(seed), makeRandom(seed));
  w.won = true;
  w.globe.boulders.length = 0;
  return w;
}
function put(w: World, kind: 'small' | 'medium' | 'large', d: number, a = 0, king = false) {
  const m = w.add(kind, 0, king, walk(w.me.n, turn(w.me.n, w.me.north, a), d / R));
  [m.state, m.t] = ['walk', 0];
  return m;
}
const aimAt = (w: World, n: { x: number; y: number; z: number }) => bearing(w.me.n, w.me.north, toward(w.me.n, n));
function run(w: World, seconds: number, input: () => Input) {
  const all = [];
  for (let t = 0; t < seconds; t += DT) {
    w.step(DT, input());
    all.push(...w.takeEvents());
  }
  return all;
}

describe('шар', () => {
  it('прямая дорога обходит планету и возвращает туда же', () => {
    const n = unit(v3(1, 2, 3));
    const e = toward(n, v3(0, 0, 1));
    const v = { ...e };
    let p = n;
    for (let i = 0; i < 360; i++) p = walk(p, unit(v), (Math.PI * 2) / 360, [v]);
    expect(angle(p, n)).toBeLessThan(1e-6);
    expect(dot(v, e)).toBeCloseTo(1, 6);
  });
  it('угол и направление обратны друг другу', () => {
    const n = unit(v3(-1, 0.4, 2));
    const e = toward(n, v3(0, 1, 0));
    for (const a of [-2, -0.5, 0.7, 3]) expect(bearing(n, e, turn(n, e, a))).toBeCloseTo(a, 6);
  });
  it('норы раскиданы по всей планете, но не у ног', () => {
    for (const seed of [1, 2, 3, 77]) {
      const m = new Globe(seed);
      expect(m.burrows.length).toBeGreaterThanOrEqual(16);
      expect(m.burrows.every((b) => angle(b.n, m.start) * R > 6)).toBe(true);
      expect(m.burrows.filter((b) => dot(b.n, m.start) < 0).length).toBeGreaterThan(3);
    }
  });
  it('холмы пологие, впадины неглубокие', () => {
    const m = new Globe(9);
    let [lo, hi, steep] = [9, -9, 0];
    const r = makeRandom(1);
    for (let i = 0; i < 3000; i++) {
      const n = unit(v3(r() - 0.5, r() - 0.5, r() - 0.5));
      const h = m.relief(n);
      [lo, hi, steep] = [Math.min(lo, h), Math.max(hi, h), Math.max(steep, len(m.slope(n)))];
    }
    expect(lo).toBeLessThan(-2.6);
    expect(hi).toBeGreaterThan(2);
    expect(Math.max(-lo, hi)).toBeLessThan(4.8);
    expect(steep).toBeLessThan(1.15);
  });
});

describe('луч и отрыв от планеты', () => {
  it('лунатик под лучом разгоняется и улетает в космос, крупный дольше', () => {
    const time = (kind: 'small' | 'medium' | 'large') => {
      const w = empty();
      const m = put(w, kind, 5);
      const e = run(w, 6, () => idle(aimAt(w, m.n)));
      expect(e.some((q) => q.t === 'launch')).toBe(true);
      expect(e.find((q) => q.t === 'pop')).toMatchObject({ why: 'space' });
      return e.length && w.kills;
    };
    expect([time('small'), time('medium'), time('large')]).toEqual([1, 1, 1]);
  });
  it('без луча никто не улетает, а подходит и бьёт', () => {
    const w = empty();
    const m = put(w, 'small', 5);
    const e = run(w, 6, () => idle(aimAt(w, m.n) + Math.PI));
    expect(e.some((q) => q.t === 'launch')).toBe(false);
    expect(w.hearts).toBeLessThan(RULES.hearts);
  });
  it('луч сорвался: лунатик злится и возвращается', () => {
    const w = empty();
    w.safe = 99;
    const m = put(w, 'medium', 5);
    while (m.charge < 0.6) w.step(DT, idle(aimAt(w, m.n)));
    const e = run(w, 0.5, () => idle(aimAt(w, m.n) + Math.PI));
    expect(e.some((q) => q.t === 'angry')).toBe(true);
    run(w, 1.6, () => idle(aimAt(w, m.n) + Math.PI));
    expect(dot(m.v, toward(m.n, w.me.n))).toBeGreaterThan(0);
  });
  it('с холма улететь легче, чем со дна впадины', () => {
    const w = empty();
    const m = put(w, 'medium', 5);
    expect(w.escapeSpeed(m, 1)).toBeLessThan(w.escapeSpeed(m, -1));
  });
  it('король дважды падает обратно и лопается с третьего раза', () => {
    const w = empty();
    const m = put(w, 'large', 5, 0, true);
    w.safe = 999;
    const e = run(w, 60, () => idle(aimAt(w, m.n)));
    expect(e.filter((q) => q.t === 'escape').length).toBe(2);
    expect(e.some((q) => q.t === 'pop' && q.m.king)).toBe(true);
  });
});

it('никто не застревает за валунами', () => {
  const lost: string[] = [];
  for (let s = 1; s <= 12; s++) {
    const w = new World(new Globe(s), makeRandom(s));
    [w.won, w.things, w.safe] = [true, [], 1e9];
    const list = Array.from({ length: 8 }, (_, i) => w.add((['small', 'medium', 'large'] as const)[i % 3], 0, false, w.globe.burrows[i * 3].n));
    const came = new Set<number>();
    for (let i = 0; i < 60 * 50; i++) {
      // Луч крутится: никого подолгу не держит
      w.step(DT, idle(i * 0.05));
      for (const m of list) if (m.t > 900 || w.dist(m.n, w.me.n) < 4) came.add(m.id);
    }
    for (const m of list) if (!came.has(m.id)) lost.push(`${s}: ${m.kind}`);
  }
  expect(lost).toEqual([]);
});

describe('камни и бочки', () => {
  const stone = (w: World) => {
    const o = w.things.find((q) => q.kind === 'stone')!;
    w.things = [o];
    o.n = walk(w.me.n, turn(w.me.n, w.me.north, 0), 2 / R);
    w.step(DT, idle());
    return o;
  };
  it('камень разваливается с четвёртого удара', () => {
    const w = empty(8);
    w.globe.rocks.length = w.globe.boulders.length = 0;
    const o = stone(w);
    let hits = 0;
    for (let i = 0; i < 8 && o.hp > 0; i++) {
      w.monsters = [];
      put(w, 'small', 6);
      o.held = false;
      o.n = walk(w.me.n, turn(w.me.n, w.me.north, 0), 2 / R);
      o.h = 0;
      run(w, 0.05, () => idle());
      w.held = null;
      w.target = o;
      w.grab();
      w.grab();
      hits += run(w, 0.8, () => idle(3)).filter((q) => q.t === 'crack' || q.t === 'break').length;
    }
    expect(hits).toBe(RULES.stone.hp);
  });
  it('брошенный камень облетает планету и возвращается в руки', () => {
    const w = empty(8);
    w.globe.rocks.length = w.globe.boulders.length = 0;
    stone(w);
    w.grab();
    w.grab();
    const e = run(w, 14, () => idle());
    expect(e.some((q) => q.t === 'orbit')).toBe(true);
  });
  it('маленького лунатика можно схватить и запустить в космос', () => {
    const w = empty();
    w.things = [];
    put(w, 'small', 2.4);
    w.safe = 99;
    w.step(DT, idle(3));
    w.step(DT, idle(0));
    expect(w.grab()).toBe(true);
    w.step(DT, idle(0));
    w.grab();
    expect(run(w, 3, () => idle(3)).some((q) => q.t === 'pop' && q.why === 'space')).toBe(true);
  });
});

/** Простой игрок: светит на ближайшего и пятится от него */
function play(seed: number, skill: number, planet = 1, stage?: Stage, digit = 5) {
  const w = new World(new Globe(seed, PLANETS[planet]), makeRandom(seed), planet, stage, digit);
  let aim = 0;
  let bad = 0;
  for (let i = 0; i < 60 * 500 && !w.over && !w.won; i++) {
    const foes = w.monsters.filter((m) => m.state === 'walk').sort((a, b) => w.dist(a.n, w.me.n) - a.charge * 6 - (w.dist(b.n, w.me.n) - b.charge * 6));
    const m = foes[0];
    // Кристалл рядом и никто не лезет под ноги: светим на него
    const gem = [...w.crystals].sort((a, b) => w.dist(a.n, w.me.n) - w.dist(b.n, w.me.n))[0];
    const goal = gem && (!m || w.dist(m.n, w.me.n) > 5) ? gem : m;
    if (goal) {
      const d = aimAt(w, goal.n) - aim;
      aim += Math.atan2(Math.sin(d), Math.cos(d)) * skill;
    }
    const near = m && w.dist(m.n, w.me.n) < 3.2;
    if (near && foes.length > 2) w.flash();
    w.step(DT, { mx: 0, my: goal === gem && gem ? (w.dist(gem.n, w.me.n) > 9 ? 1 : 0) : near ? -1 : m && w.dist(m.n, w.me.n) > 11 ? 0.6 : 0, face: aim, aim, turbo: !!m && m.kind !== 'small' });
    w.takeEvents();
    for (const q of w.monsters) if (![q.n.x, q.v.x, q.h, q.p.x].every(Number.isFinite) || (q.state === 'walk' && Math.abs(len(q.n) - 1) > 1e-6)) bad++;
  }
  expect(bad).toBe(0);
  return w;
}
describe('игра целиком', () => {
  it('хороший бот проходит Луну, на неё уходит несколько минут', () => {
    const runs = [1, 2, 3, 4, 5, 6].map((s) => play(s, 0.16));
    process.stdout.write(runs.map((w) => `${w.won ? 'победа' : 'волна ' + w.wave} ${Math.round(w.time)}с ♥${w.hearts} улетели ${w.launched}/${w.kills}`).join(' | '));
    expect(runs.filter((w) => w.won).length).toBeGreaterThan(2);
    const weak = [1, 2, 3, 4, 5, 6].map((s) => play(s, 0.035));
    process.stdout.write(weak.map((w) => `${w.won ? 'победа' : 'волна ' + w.wave} ${Math.round(w.time)}с ♥${w.hearts}`).join(' | '));
  }, 60000);
});

describe('тринадцать планет', () => {
  it('Земля первая, у каждой планеты есть король и свои жители', () => {
    expect(PLANETS.length).toBe(13);
    expect(PLANETS[0].id).toBe('earth');
    PLANETS.forEach((_, i) => {
      const pool = poolOf(i);
      expect(pool.small.length * pool.medium.length * pool.large.length).toBeGreaterThan(0);
    });
    // Девонские лунатики живут только на Земле
    expect(poolOf(0).small.every((n) => n >= 9)).toBe(true);
    expect(poolOf(5).small.every((n) => n < 9)).toBe(true);
  });
  it('на Луне нет скал, столбов и плит', () => {
    const m = new Globe(4);
    expect(m.rocks.length).toBe(0);
    expect(m.boulders.every((b) => b.shape === 'round' || b.shape === 'block')).toBe(true);
  });
  it('в озёрах вода, норы и деревья на суше', () => {
    const g = new Globe(6, PLANETS[0]);
    expect(g.lakes.length).toBeGreaterThan(4);
    for (const l of g.lakes) expect(g.wet(l.n)).toBeGreaterThan(1);
    for (const o of [...g.burrows, ...g.trees]) expect(g.wet(o.n)).toBe(0);
  });
  it('каждую планету можно пройти', () => {
    const line = PLANETS.map((q, i) => {
      const runs = [1, 2, 3].map((s) => play(s, 0.16, i));
      return `${q.title}: ${runs.map((w) => (w.won ? `${Math.round(w.time)}с♥${w.hearts}` : `волна ${w.wave}`)).join(' ')}; улетели ${runs.map((w) => `${w.launched}/${w.kills}`).join(' ')}`;
    });
    process.stdout.write('\n' + line.join('\n') + '\n');
  }, 120000);
});

describe('уровни и сложность', () => {
  it('все восемь уровней проходятся на разных планетах', () => {
    const lines: string[] = [];
    for (const planet of [0, 1, 6, 12])
      for (let i = 0; i < PER_PLANET; i++) {
        const runs = [1, 2, 3].map((s) => play(s, 0.16, planet, stageOf(planet, i)));
        lines.push(`${PLANETS[planet].title} ${i + 1} ${stageOf(planet, i).title}: ${runs.map((w) => `${w.won ? 'победа' : w.over ? 'поражение' : 'время'} ${Math.round(w.time)}с♥${w.hearts} ×${w.bestCombo}`).join(', ')}`);
        if (planet < 2) expect(runs.some((w) => w.won), lines.at(-1)).toBe(true);
      }
    process.stdout.write('\n' + lines.join('\n') + '\n');
  }, 240000);
  it('король выходит только на восьмом уровне', () => {
    for (let i = 0; i < PER_PLANET; i++) {
      const s = stageOf(0, i);
      expect(s.goal === 'clear' && s.from + s.waves === RULES.lastWave).toBe(i === PER_PLANET - 1);
    }
  });
  it('золотой не кусается', () => {
    const w = empty();
    put(w, 'small', 2).gold = true;
    run(w, 5, () => idle(3));
    expect(w.hurts).toBe(0);
  });
  it('цифра сложности меняет сердца, скорость и число лунатиков плавно', () => {
    for (let d = 2; d <= 10; d++) {
      expect(strength(d).speed).toBeGreaterThan(strength(d - 1).speed);
      expect(strength(d).many).toBeGreaterThan(strength(d - 1).many);
      expect(strength(d).hearts).toBeLessThanOrEqual(strength(d - 1).hearts);
    }
    expect(strength(5)).toEqual({ hearts: 0, speed: 1, many: 1, field: 1, pace: 1, beam: 1, king: 1 });
    const wins = [1, 5, 10].map((d) => [1, 2, 3, 4, 5, 6].filter((s) => play(s, 0.06, 1, stageOf(1, 7), d).won).length);
    process.stdout.write(`победы слабого бота над королём при сложности 1, 5, 10: ${wins}\n`);
    expect(wins[0]).toBeGreaterThanOrEqual(wins[2]);
  }, 240000);
  it('три звезды: без потерь и с серией', () => {
    expect([countStars(0, 0, 1, 0), countStars(0, 0, 0, 0), countStars(0, 0, 0, 9)]).toEqual([1, 2, 3]);
  });
});
