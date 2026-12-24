import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { buildQueue, craterExit, createCraters, Spawner } from '../src/sim/spawner';
import { STEP, World } from '../src/sim/world';
import { LEVELS, PLANETS } from '../src/levels';
import { boughtBy, Expert, Gamer } from './bot';
import { aimAt, emptyWorld, KINDS, place, run } from './helpers';

const level = LEVELS[0];

describe('появление монстров', () => {
  it('сначала маленькие, потом средние, потом большие', () => {
    const q = buildQueue({ small: 7, medium: 2, large: 1 });
    expect(q).toHaveLength(10);
    expect(q[0]).toBe('small');
    expect(q.indexOf('small')).toBeLessThan(q.indexOf('medium'));
    expect(q.indexOf('medium')).toBeLessThan(q.indexOf('large'));
    expect(q.at(-1)).toBe('large');
  });

  it('уровень начинается с одного монстра, темп нарастает', () => {
    const w = new World(level, { seed: 3, invulnerable: true });
    const times: number[] = [];
    run(w, 60, () => {
      w.targetAim += 0.03;
      for (const e of w.takeEvents()) if (e.type === 'emerge' && !e.monster.gold) times.push(w.time);
      if (w.time < 1.5) expect(w.monsters.length).toBeLessThanOrEqual(1);
    });
    const s = new Spawner(level);
    const intervals: number[] = [];
    while (!s.done) {
      s.confirm();
      intervals.push(s.interval);
    }
    for (let i = 1; i < intervals.length; i++)
      expect(intervals[i]).toBeLessThanOrEqual(intervals[i - 1]);
    expect(times.length).toBeGreaterThanOrEqual(level.maxOnField);
    expect(times[1] - times[0]).toBeGreaterThan(3); // первый какое-то время один
  });

  it('на площадке не бывает больше монстров, чем разрешено', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = new World(level, { seed, invulnerable: true });
      aimAt(w, 0);
      run(w, 60, () => {
        expect(w.monsters.filter((m) => !m.gold).length).toBeLessThanOrEqual(level.maxOnField);
      });
    }
  });

  it('вылезают с разных сторон', () => {
    const sides = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) {
      const w = new World(level, { seed, invulnerable: true });
      run(w, 30, () => {
        w.targetAim += 0.04;
        for (const e of w.takeEvents())
          if (e.type === 'emerge') {
            const { x, z } = e.monster;
            sides.add(Math.abs(x) > Math.abs(z) ? (x > 0 ? 'право' : 'лево') : z > 0 ? 'низ' : 'верх');
          }
      });
    }
    expect(sides.size).toBe(4);
  });
});

describe('кратеры', () => {
  it('у самого кратера монстра не лопнуть ни на одном уровне: сначала надо дать выйти', () => {
    for (const lv of LEVELS.filter((_, i) => i % 8 === 0))
      for (const kind of KINDS)
        for (const c of createCraters())
          for (let seed = 1; seed <= 6; seed++) {
            const w = new World({ ...lv, counts: { small: 0, medium: 0, large: 0 }, goal: 'survive', amount: 99, allies: 0, hills: [], meteorInterval: 0, props: 0, pool: { small: [0], medium: [0], large: [0] } }, { seed, invulnerable: true });
            w.status = 'playing';
            const m = w.addMonster(kind, 0, 0);
            const p = craterExit(c, m.radius);
            m.x = p.x;
            m.z = p.z;
            m.cunning = 0;
            // Уровень без монстров сразу засчитал бы победу
            run(w, 6, () => {
              w.aim = w.targetAim = Math.atan2(m.z, m.x);
            });
            expect(w.popped).toBe(0);
          }
  });

  it('стоит монстру отойти на несколько шагов, и он лопается', () => {
    for (const kind of KINDS) {
      const w = emptyWorld();
      aimAt(w, 0);
      const p = CONFIG.monsters[kind];
      const need = p.popSpeed ** 2 / (2 * p.fleeAccel);
      place(w, kind, w.radius - p.radius - need * 1.15, 0);
      run(w, 5);
      expect(w.popped).toBe(1);
    }
  });
});

describe('конец игры', () => {
  it('касание человека: поражение, и мир замирает', () => {
    const w = emptyWorld(false);
    aimAt(w, 180);
    place(w, 'small', 5, 0);
    run(w, 10);
    expect(w.status).toBe('lost');
    const t = w.time;
    run(w, 1);
    expect(w.time).toBe(t);
  });

  it('без игрока первый уровень почти всегда проигран', () => {
    let lost = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const w = new World({ ...level, allies: 0, meteorInterval: 0 }, { seed });
      run(w, 160, () => w.status !== 'playing');
      if (w.status === 'lost') lost++;
    }
    expect(lost).toBeGreaterThanOrEqual(20);
  });

  it('кампанию можно пройти: игрок с улучшениями берёт любой уровень', () => {
    const lost: string[] = [];
    let first = 0;
    for (let i = 0; i < LEVELS.length; i++) {
      let wins = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const w = new World(LEVELS[i], { seed: seed * 91 + i, mods: boughtBy(i) });
        const bot = new Gamer(w, seed);
        while (w.status === 'playing' && w.time < 600) {
          bot.update(STEP);
          w.step();
        }
        if (w.status === 'won') wins++;
      }
      if (wins === 0) lost.push(`уровень ${i + 1}`);
      if (i < 8) first += wins;
    }
    expect(lost).toEqual([]);
    expect(first).toBeGreaterThanOrEqual(31); // первая планета почти без поражений
  }, 120000);

  it('опытный проходит первый уровень без единой потери', () => {
    const w = new World(level, { seed: 7 });
    const bot = new Expert(w, 7);
    while (w.status === 'playing' && w.time < 300) {
      bot.update(STEP);
      w.step();
      w.takeEvents();
    }
    expect([w.status, w.hitsTaken]).toEqual(['won', 0]);
  });

  it('96 уровней на 12 планетах, к концу монстров на порядок больше', () => {
    expect([LEVELS.length, PLANETS.length]).toEqual([96, 12]);
    const n = (i: number) => buildQueue(LEVELS[i].counts).length;
    expect(n(0)).toBeLessThan(12);
    expect(n(88)).toBeGreaterThan(80);
  });
});
