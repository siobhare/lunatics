import { describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../src/config';
import { addRow, type DailyRow, dailyOf } from '../src/daily';
import { DIFFICULTIES, forTwo, withDifficulty } from '../src/difficulty';
import { LEVELS, noMods, PERKS } from '../src/levels';
import { addPlayer, cleanNick, hasPlayers, nameTaken, parsePlayers, parseSave, pickPlayer, ranking, removePlayer, renamePlayer } from '../src/save';
import { type GameEvent, NEUTRAL, World } from '../src/sim/world';
import { Tutor } from '../src/tutor';
import { Gamer } from './bot';
import { aimAt, emptyWorld, place, run } from './helpers';

const kingWorld = (species: number, invulnerable = false) => {
  const w = new World({ ...NEUTRAL, goal: 'boss', kingHits: 3, kingSpecies: species, cunning: 0.5 }, { seed: 4, invulnerable });
  run(w, 4, () => w.king?.emergeLeft === 0);
  return w;
};

const watchEvents = (w: World, seconds: number, each: () => boolean) => {
  const all: string[] = [];
  run(w, seconds, () => {
    all.push(...w.takeEvents().map((e) => e.type));
    return each();
  });
  all.push(...w.takeEvents().map((e) => e.type));
  return all;
};

describe('сложность', () => {
  it('пятёрка ничего не меняет, а от 1 до 10 всё только труднее', () => {
    for (const l of [LEVELS[0], LEVELS[7], LEVELS[50], LEVELS[95]]) {
      expect(withDifficulty(l, 5)).toBe(l);
      for (let d = 2; d <= 10; d++) {
        const [a, b] = [withDifficulty(l, d - 1), withDifficulty(l, d)];
        expect(b.attackScale).toBeGreaterThan(a.attackScale);
        expect(b.maxOnField).toBeGreaterThanOrEqual(a.maxOnField);
        expect(b.spawnIntervalEnd).toBeLessThan(a.spawnIntervalEnd);
        expect(b.hearts ?? 3).toBeLessThanOrEqual(a.hearts ?? 3);
      }
    }
    expect(DIFFICULTIES.map((d) => d.level)).toEqual([...DIFFICULTIES.map((d) => d.level)].sort((a, b) => a - b));
  });
  it('сердца по сложности попадают в мир', () => {
    expect(new World(withDifficulty(LEVELS[3], 1), {}).shields).toBe(4);
    expect(new World(withDifficulty(LEVELS[3], 10), {}).shields).toBe(1);
  });
  it('лёгкую первую планету новичок проходит', () => {
    let won = 0;
    for (let i = 0; i < 8; i++) {
      const w = new World(withDifficulty(LEVELS[i], 3), { seed: i + 1 });
      const g = new Gamer(w, i + 1);
      run(w, 500, () => (g.update(1 / 60), w.status !== 'playing'));
      if (w.status === 'won') won++;
    }
    expect(won).toBeGreaterThanOrEqual(7);
  });
});

describe('слизь больших', () => {
  it('большой кусок пробивает нескольких мелких, но не больше положенного', () => {
    const w = emptyWorld();
    aimAt(w, 90);
    const big = place(w, 'large', -9, 0);
    big.attackMaxSpeed = 0;
    for (let i = 0; i < 6; i++) place(w, 'small', -4 + i * 1.6, 0).attackMaxSpeed = 0;
    w.chunks.push({ x: -6, z: 0, vx: 11, vz: 0, size: 0.95, left: 3, pierce: 4, heavy: true, from: big });
    run(w, 1.5);
    expect(w.monsters.filter((m) => m.kind === 'small')).toHaveLength(2);
    expect(w.takeEvents().filter((e) => e.type === 'smash')).toHaveLength(4);
  });
});

describe('короли бьют по-разному', () => {
  const watch = (w: World, seconds: number, each?: (e: GameEvent[]) => boolean | void) => {
    const all: GameEvent[] = [];
    run(w, seconds, () => {
      const e = w.takeEvents();
      all.push(...e);
      return each?.(e);
    });
    return all;
  };
  it('таран: свет сбивает, без света больно', () => {
    const hit = kingWorld(0);
    aimAt(hit, 0);
    const away = () => (hit.targetAim = Math.atan2(hit.king!.z, hit.king!.x) + Math.PI);
    expect(watch(hit, 25, (e) => (away(), e.some((q) => q.type === 'shield'))).some((e) => e.type === 'kingMove')).toBe(true);
    expect(hit.hitsTaken).toBe(1);
    const w = kingWorld(0);
    const seen = watch(w, 25, (e) => {
      if (w.king!.move) w.aim = w.targetAim = Math.atan2(w.king!.z, w.king!.x);
      else w.aim = w.targetAim = Math.atan2(w.king!.z, w.king!.x) + Math.PI;
      return e.some((q) => q.type === 'kingStop' || q.type === 'shield');
    });
    expect(seen.at(-1)!.type).toBe('kingStop');
  });
  it('скат: в вышине недосягаем, на пикировании луч его отбрасывает', () => {
    const w = kingWorld(4);
    const seen = watch(w, 30, (e) => {
      w.aim = w.targetAim = Math.atan2(w.king!.z, w.king!.x) + (w.king!.move ? 0 : Math.PI);
      if (w.king!.move === 'up' && w.king!.moveLeft < 2) expect(w.king!.lit).toBe(false);
      return e.some((q) => q.type === 'kingStop' || q.type === 'shield');
    });
    expect(seen.at(-1)!.type).toBe('kingStop');
  });
  it('жаба пускает волну, луч её гасит', () => {
    const w = kingWorld(3);
    w.king!.attackMaxSpeed = 0;
    const seen = watch(w, 25, (e) => {
      const b = w.balls[0];
      if (b) w.aim = w.targetAim = Math.atan2(b.z, b.x);
      return e.some((q) => q.type === 'ballBurn');
    });
    const burnt = seen.find((e) => e.type === 'ballBurn');
    expect(burnt?.type === 'ballBurn' && burnt.ball.kind).toBe('wave');
  });
  it('глыба раскалывается надвое', () => {
    const w = kingWorld(2, true);
    const seen = watch(w, 25, (e) => {
      const b = w.balls.find((q) => q.kind === 'shard');
      if (b) w.aim = w.targetAim = Math.atan2(b.z, b.x);
      return e.some((q) => q.type === 'ballBurn');
    });
    expect(seen.some((e) => e.type === 'ballBurn')).toBe(true);
    expect(w.balls.filter((b) => b.kind === 'ball')).toHaveLength(2);
  });
  it('двойники тают в луче, не ранят и не мешают победить', () => {
    const w = kingWorld(5);
    watch(w, 20, () => w.monsters.some((m) => m.fake));
    const fake = w.monsters.find((m) => m.fake)!;
    const shields = w.shields;
    fake.x = 0.5;
    fake.z = 0;
    run(w, 0.1);
    expect(w.monsters).not.toContain(fake);
    expect(w.shields).toBe(shields);
    expect(w.popped).toBe(0);
  });
});

describe('карточки, меняющие игру', () => {
  const world = (mod: Partial<ReturnType<typeof noMods>>) => {
    const w = new World(null, { invulnerable: true, mods: { ...noMods(), ...mod } });
    aimAt(w, 0);
    return w;
  };
  it('в каждом выборе есть хотя бы одна, а взятая не повторяется', () => {
    const w = new World(LEVELS[40], { seed: 2, invulnerable: true });
    const g = w as unknown as { gainXp(n: number): void };
    const taken = new Set<string>();
    for (let i = 0; i < 5; i++) {
      g.gainXp(w.cardCost);
      const e = w.takeEvents().find((q) => q.type === 'cards');
      if (e?.type !== 'cards') throw new Error('нет карточек');
      const trick = e.perks.find((p) => p.trick)!;
      expect(taken.has(trick.id)).toBe(false);
      taken.add(trick.id);
      w.take(trick);
    }
    expect(taken.size).toBe(PERKS.filter((p) => p.trick).length);
  });
  it('зеркало освещает сбоку от точки на стене', () => {
    const [r] = world({ mirror: 1 }).mirrors(0);
    const p = [r.x + r.dx * 7, r.z + r.dz * 7] as const;
    expect(world({}).isInBeam(...p, 0.3)).toBe(false);
    expect(world({ mirror: 1 }).isInBeam(...p, 0.3)).toBe(true);
  });
  it('ледяная слизь замораживает соседа', () => {
    const w = world({ chill: 1 });
    aimAt(w, 180);
    const a = place(w, 'small', 6, 0);
    const b = place(w, 'medium', 7.5, 1);
    a.fuse = 0;
    run(w, 0.05);
    expect(b.ice).toBeGreaterThan(1.5);
  });
  it('лунатики бегут к бочке с вареньем', () => {
    const go = (lure: number) => {
      const w = world({ lure });
      w.aim = w.targetAim = -Math.PI / 2;
      w.props.push({ id: 5, kind: 'barrel', x: 8, z: 6, vx: 0, vz: 0, y: 0, radius: 0.65, spin: 0, held: false });
      const m = place(w, 'small', 9, 0);
      run(w, 3.5);
      return Math.hypot(m.x - 8, m.z - 6);
    };
    expect(go(1)).toBeLessThan(2.5);
    expect(go(0)).toBeGreaterThan(4);
  });
  it('прыгучая слизь отскакивает', () => {
    const fly = (bounce: number) => {
      const w = world({ bounce });
      const from = place(w, 'large', -8, -8);
      w.chunks.push({ x: 10, z: 0, vx: 11, vz: 0, size: 0.4, left: 0.9, pierce: 1, heavy: false, from });
      run(w, 0.6);
      return w.chunks.length;
    };
    expect([fly(0), fly(1)]).toEqual([0, 1]);
  });
});

describe('горы на поле', () => {
  const hill = { x: 6, z: 0, radius: 1.75 };
  const field = () => {
    const w = new World({ ...NEUTRAL, goal: 'survive', amount: 999, hills: [hill] }, { invulnerable: true });
    w.hold = true;
    w.aim = w.targetAim = 0;
    return w;
  };
  it('за горой темно, летуна видно', () => {
    const w = field();
    expect(w.isInBeam(3, 0, 0.4)).toBe(true);
    expect(w.isInBeam(9.5, 0, 0.4)).toBe(false);
    expect(w.isInBeam(9.5, 0, 0.4, 1.9)).toBe(true);
  });
  it('испуганный лопается о гору', () => {
    const w = field();
    const m = place(w, 'small', 1.5, 0);
    run(w, 2);
    expect(w.monsters).not.toContain(m);
    expect(w.takeEvents().some((e) => e.type === 'hill')).toBe(true);
  });
  it('наступающие обходят гору и доходят до человека', () => {
    for (const kind of ['small', 'medium', 'large'] as const) {
      const w = field();
      const m = place(w, kind, 11, 0.02);
      m.cunning = 0;
      // Луч всё время смотрит в другую сторону
      run(w, 30, () => ((w.aim = w.targetAim = Math.atan2(m.z, m.x) + Math.PI), Math.hypot(m.x, m.z) < 2.5));
      expect(Math.hypot(m.x, m.z), kind).toBeLessThan(2.6);
      expect(w.monsters).toContain(m);
    }
  });
  it('горы не загораживают норы и не стоят вплотную к человеку', () => {
    for (const l of LEVELS)
      for (const h of l.hills!) {
        expect(Math.hypot(h.x, h.z) - h.radius).toBeGreaterThan(4.5);
        expect(Math.hypot(h.x, h.z) + h.radius).toBeLessThan(10);
      }
  });
});

describe('человек ходит по полю', () => {
  const go = (w: World, x: number, z: number) => Object.assign(w.me, { walkX: x, walkZ: z });
  it('идёт куда просят, но не за стену, не в нору и не сквозь гору', () => {
    const w = new World({ ...NEUTRAL, goal: 'survive', amount: 999, hills: [{ x: 6, z: 0, radius: 1.75 }] }, { invulnerable: true });
    w.hold = true;
    go(w, 1, 0);
    run(w, 0.5);
    expect(w.me.x).toBeGreaterThan(1.2);
    run(w, 5, () => {
      expect(Math.hypot(w.me.x - 6, w.me.z)).toBeGreaterThan(2.2);
    });
    for (let a = 0; a < 6.28; a += 0.4) {
      go(w, Math.cos(a), Math.sin(a));
      run(w, 5);
      expect(Math.hypot(w.me.x, w.me.z)).toBeLessThan(w.radius - 0.6);
      for (const c of w.craters) expect(Math.hypot(c.nx * 13.8 - w.me.x, c.nz * 13.8 - w.me.z)).toBeGreaterThan(1.6);
    }
  });
  it('монстры идут за человеком, а луч светит из его рук', () => {
    const w = emptyWorld();
    w.me.x = 6;
    aimAt(w, 90);
    expect([w.isInBeam(6, 7, 0.4), w.isInBeam(0, 7, 0.4)]).toEqual([true, false]);
    const m = place(w, 'small', -6, 0);
    run(w, 6, () => m.x > 4);
    expect(m.x).toBeGreaterThan(4);
  });
  it('от медленного можно убежать', () => {
    const w = emptyWorld(false);
    aimAt(w, 180);
    place(w, 'large', 4, 0);
    go(w, -1, 0);
    run(w, 2.5);
    expect(w.status).toBe('playing');
  });
  it('прижатый лучом к стене лопается, только если на него бежать', () => {
    for (const kind of ['small', 'medium', 'large'] as const) {
      const pin = (run2: number) => {
        const w = emptyWorld();
        aimAt(w, 0);
        const m = place(w, kind, w.radius - CONFIG.monsters[kind].radius - 0.05, 0);
        w.me.x = 5;
        run(w, 1.5);
        expect(w.monsters).toContain(m);
        go(w, run2, 0);
        run(w, 0.9);
        return w.takeEvents().some((e) => e.type === 'squash');
      };
      expect([pin(0), pin(-1), pin(1)], kind).toEqual([false, false, true]);
    }
  });
  it('прижатый к горе тоже лопается', () => {
    const w = new World({ ...NEUTRAL, goal: 'survive', amount: 999, hills: [{ x: 7, z: 0, radius: 1.75 }] }, { invulnerable: true });
    w.hold = true;
    aimAt(w, 0);
    const m = place(w, 'small', 4.72, 0);
    w.me.x = 0;
    run(w, 1);
    expect(w.monsters).toContain(m);
    go(w, 1, 0);
    run(w, 0.8);
    expect(w.monsters).not.toContain(m);
  });
  it('короля-таран можно увести в стену: отскочил, и он врезался', () => {
    const w = kingWorld(0, true);
    w.me.x = 0;
    w.aim = w.targetAim = 0;
    const seen = watchEvents(w, 25, () => {
      const k = w.king!;
      w.aim = w.targetAim = Math.atan2(k.z - w.me.z, k.x - w.me.x) + Math.PI;
      const a = Math.atan2(k.z, k.x) + Math.PI / 2;
      go(w, k.move === 'rush' ? Math.cos(a) : 0, k.move === 'rush' ? Math.sin(a) : 0);
      return w.king!.hits < 3;
    });
    expect(seen).toContain('crack');
  });
});

describe('вдвоём, испытание дня, обучение', () => {
  it('второй фонарь светит независимо', () => {
    const w = new World(null, { duo: true, invulnerable: true });
    aimAt(w, 0);
    expect(w.isInBeam(-8, 0, 0.3)).toBe(false);
    w.p2!.aim = w.p2!.targetAim = Math.PI;
    expect(w.isInBeam(-8, 0, 0.3)).toBe(true);
    expect(w.isInBeam(8, 0, 0.3)).toBe(true);
    expect(forTwo(LEVELS[5]).maxOnField).toBeGreaterThan(LEVELS[5].maxOnField);
  });
  it('в один день условия одинаковы, в разные дни отличаются', () => {
    expect(dailyOf('2026-12-24')).toEqual(dailyOf('2026-12-24'));
    const days = Array.from({ length: 28 }, (_, i) => dailyOf(`2027-01-${String(i + 1).padStart(2, '0')}`));
    expect(new Set(days.map((d) => `${d.planet}${d.rules.map((r) => r.title)}`)).size).toBeGreaterThan(20);
    for (const d of days) expect(d.rules[0].title).not.toBe(d.rules[1].title);
  });
  it('таблица хранит лучший результат каждого имени', () => {
    const rows: DailyRow[] = [];
    const add = (name: string, score: number) => addRow(rows, { day: '2026-12-24', name, score, seconds: 9 });
    expect([add('Аня', 100), add('Боря', 200), add('Аня', 300), add('Аня', 50)]).toEqual([1, 1, 1, 1]);
    expect(rows.map((r) => r.score)).toEqual([300, 200]);
  });
  it('имя и сохранение не пропускают разметку', () => {
    expect(cleanNick('<img src=x>')).toBe('img srcx');
    const s = parseSave(JSON.stringify({ stars: [], difficulty: 'взлом', daily: [{ day: '2026-12-24', name: '<b>', score: 'x' }, null, 5] }));
    expect(s.difficulty).toBe('');
    expect(s.daily).toEqual([{ day: '2026-12-24', name: 'b', score: 0, seconds: 0 }]);
  });
  it('обучение ждёт действия игрока и только потом начинает уровень', () => {
    const w = new World(LEVELS[0], { seed: 1 });
    const t = new Tutor(w, 0);
    run(w, 20, () => void t.update(1 / 60, 0));
    expect(t.step?.icon).toBe('move');
    expect(w.monsters).toHaveLength(0);
    run(w, 4, () => ((w.targetAim += 0.05), void t.update(1 / 60, 0)));
    expect(t.step?.icon).toBe('walk');
    w.me.walkX = 1;
    run(w, 2, () => void t.update(1 / 60, 0));
    w.me.walkX = 0;
    expect(t.step?.icon).toBe('light');
    expect(w.monsters.length).toBeLessThanOrEqual(1);
    t.finish();
    expect(w.hold || w.invulnerable).toBe(false);
  });
});

describe('игроки на одном устройстве', () => {
  it('у каждого свой прогресс, рейтинг общий', () => {
    const disk = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) });
    expect(hasPlayers()).toBe(false);
    const old = parseSave(null);
    old.stars[0] = 2;
    old.volume = 0.3;
    // Первый назвавшийся сохраняет уже наигранное
    const anya = addPlayer('Аня', old);
    expect([anya.nick, anya.stars[0]]).toEqual(['Аня', 2]);
    anya.daily.push({ day: '2026-12-24', name: 'Аня', score: 5, seconds: 1 });
    const borya = addPlayer('Боря', anya);
    expect([borya.stars[0], borya.dust, borya.volume, borya.daily.length]).toEqual([0, 0, 0.3, 1]);
    borya.stars[0] = 3;
    expect(ranking(borya).map((r) => [r.name, r.stars, r.me])).toEqual([['Боря', 3, true], ['Аня', 2, false]]);
    expect([nameTaken('аня'), nameTaken('Вика')]).toEqual([true, false]);
    const back = pickPlayer(0, borya);
    expect([back.nick, back.stars[0], back.daily.length]).toEqual(['Аня', 2, 1]);
    renamePlayer('Анна', back);
    expect(back.daily[0].name).toBe('Анна');
    const left = removePlayer(0, back);
    expect([left.nick, left.stars[0]]).toEqual(['Боря', 3]);
    expect(removePlayer(1, left)).toBe(left); // последнего не удалить
    expect(parsePlayers('{"now":9,"list":[{"id":2,"name":"<i>"},{"id":"x"}]}')).toEqual({ now: 2, list: [{ id: 2, name: 'i' }] });
    vi.unstubAllGlobals();
  });
});
