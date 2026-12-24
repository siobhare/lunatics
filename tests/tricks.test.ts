import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { wrapAngle } from '../src/sim/math';
import { LEVELS } from '../src/levels';
import { World } from '../src/sim/world';

/** Тихий уровень: без стихий, союзников и предметов */
const QUIET = { ...LEVELS[0], allies: 0, meteorInterval: 0, props: 0, pool: { small: [0], medium: [0], large: [0] } };
import { aimAt, emptyWorld, place, run } from './helpers';

const angle = (m: { x: number; z: number }) => Math.atan2(m.z, m.x);

describe('хитрость монстров', () => {
  it('уворачивается от луча, который светит рядом', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    const sly = place(w, 'small', Math.cos(0.4) * 11, Math.sin(0.4) * 11);
    sly.cunning = 1;
    run(w, 1.5);
    expect(angle(sly)).toBeGreaterThan(0.4 + 0.12); // ушёл дальше от луча
    expect(sly.lit).toBe(false);
  });

  it('обходит человека и заходит со спины, но всё равно добирается', () => {
    const w = emptyWorld(false);
    aimAt(w, 0);
    const sly = place(w, 'small', Math.cos(0.7) * 13, Math.sin(0.7) * 13);
    sly.cunning = 1;
    let widest = 0;
    run(w, 40, () => {
      widest = Math.max(widest, Math.abs(wrapAngle(angle(sly) - w.aim)));
      return w.status !== 'playing';
    });
    expect(widest).toBeGreaterThan(1.6); // больше 90 градусов от луча
    expect(w.status).toBe('lost');
  });

  it('под лучом выскальзывает вбок, но бежит от человека', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    const sly = place(w, 'small', 8, 0.4);
    sly.cunning = 1;
    run(w, 0.6);
    expect(sly.vz).toBeGreaterThan(0.5);
    expect(sly.vx).toBeGreaterThan(sly.vz);
  });

  it('скорость по-прежнему меняется только через ускорение', () => {
    const w = new World({ ...LEVELS[40], allies: 0, meteorInterval: 0, props: 0, pool: { small: [0], medium: [0], large: [0] } }, { seed: 5, invulnerable: true });
    const prev = new Map<number, [number, number]>();
    run(w, 12, () => {
      w.targetAim += 0.02;
      // Пары, которые столкнулись, пропускаем: там скорость меняет удар
      for (const m of w.monsters) {
        const p = prev.get(m.id);
        const touching = w.monsters.some((o) => o !== m && Math.hypot(o.x - m.x, o.z - m.z) < o.radius + m.radius + 0.3);
        const atWall = Math.hypot(m.x, m.z) > w.radius - m.radius - 0.1;
        if (p && !touching && !atWall && !m.gold && !w.drones.length)
          expect(Math.hypot(m.vx - p[0], m.vz - p[1])).toBeLessThanOrEqual(m.fleeAccel / 60 + 1e-6);
        prev.set(m.id, [m.vx, m.vz]);
      }
    });
  });
});

describe('вспышка', () => {
  it('отбрасывает всех сразу, тратит заряд, заряд копится заново', () => {
    const w = emptyWorld();
    aimAt(w, 90);
    const ring = [0, 2, 4].map((a) => place(w, 'medium', Math.cos(a) * 4, Math.sin(a) * 4));
    expect(w.flash()).toBe(true);
    expect(w.flash()).toBe(false);
    run(w, 0.8);
    for (const m of ring) expect(m.vx * m.x + m.vz * m.z).toBeGreaterThan(0);
    run(w, 6);
    expect(w.charge).toBeGreaterThan(0);
  });

  it('не действует на тех, кто ещё вылезает', () => {
    const w = emptyWorld();
    const m = w.addMonster('small', 10, 0);
    w.flash();
    w.step();
    expect(m.lit).toBe(false);
  });
});

describe('цепная реакция и серии', () => {
  it('взрыв большого лопает соседей поменьше, очки умножаются', () => {
    const w = emptyWorld();
    aimAt(w, 180);
    const big = place(w, 'large', w.radius - 2, 0);
    big.vx = 6;
    place(w, 'small', 11.5, 3.4);
    place(w, 'medium', 11.5, -3.6);
    const far = place(w, 'small', -9, 0);
    run(w, 1);
    expect(w.popped).toBe(3);
    expect(w.bestCombo).toBe(3);
    expect(w.monsters).toEqual([far]);
    expect(w.score).toBeGreaterThan(600 + 100 + 250);
  });
});

describe('метеориты', () => {
  it('предупреждают, лопают монстров в круге и отбрасывают соседей', () => {
    const w = emptyWorld();
    aimAt(w, 180);
    w.meteors.push({ x: 8, z: 0, left: 0.05 });
    place(w, 'medium', 8, 0.5);
    const near = place(w, 'small', 8, 4.5);
    run(w, 0.1);
    expect(w.popped).toBe(1);
    expect(near.vz).toBeGreaterThan(0.5);
  });

  it('человека не задевают', () => {
    expect(CONFIG.meteor.minDistance).toBeGreaterThan(CONFIG.meteor.killRadius + CONFIG.human.radius);
  });
});

describe('золотой лунатик', () => {
  it('появляется, не трогает человека, не мешает победе и уходит сам', () => {
    const w = new World({ ...QUIET, maxOnField: 0 }, { seed: 2 });
    let seen = false;
    let left = false;
    run(w, CONFIG.gold.firstDelay + CONFIG.gold.staySeconds + 5, () => {
      // Светим в другую сторону, чтобы случайно его не лопнуть
      if (w.monsters[0]) w.aim = w.targetAim = angle(w.monsters[0]) + Math.PI;
      for (const e of w.takeEvents()) {
        if (e.type === 'emerge') seen = e.monster.gold;
        if (e.type === 'leave') left = true;
      }
    });
    expect([seen, left, w.status, w.remaining]).toEqual([true, true, 'playing', w.total]);
  });

  it('за него дают очки и полный заряд, но в счёт уровня он не идёт', () => {
    const w = emptyWorld();
    w.charge = 0;
    aimAt(w, 0);
    const m = place(w, 'small', 8, 0);
    m.gold = true;
    m.phase = 1;
    m.stayLeft = 9;
    run(w, 4, () => {
      w.targetAim = angle(m);
    });
    expect(w.monsters).toHaveLength(0);
    expect(w.score).toBe(CONFIG.score.gold);
    expect(w.flashReady).toBe(true);
    expect(w.popped).toBe(0);
  });
});

describe('король, бонусы, вихрь', () => {
  it('король выходит последним и лопается только с нужного удара', () => {
    const w = new World({ ...QUIET, goal: 'boss', kingHits: 3, kingSpecies: 0, counts: { small: 0, medium: 0, large: 0 } }, { seed: 4, invulnerable: true });
    let cracks = 0;
    run(w, 200, () => {
      const k = w.king;
      // Подручных убираем, чтобы проверить самого короля
      for (const m of w.monsters) if (m !== k) m.fuse = 0;
      if (k) {
        const near = w.radius - k.radius - Math.hypot(k.x, k.z) < 3 && !k.lit;
        w.aim = w.targetAim = angle(k) + (near ? Math.PI / 2 : 0);
      }
      for (const e of w.takeEvents()) if (e.type === 'crack') cracks++;
      return w.status === 'won';
    });
    expect(w.status).toBe('won');
    expect(cracks).toBe(2);
  });

  it('бонус собирается лучом, задний луч и щит работают', () => {
    const w = emptyWorld(false);
    aimAt(w, 0);
    w.bonuses.push({ kind: 'back', x: 6, z: 0, left: 5, hold: 0 }, { kind: 'shield', x: 8, z: 0, left: 5, hold: 0 });
    run(w, 1);
    expect(w.bonuses).toHaveLength(0);
    expect(w.isInBeam(-8, 0, 0.5)).toBe(true);
    const m = place(w, 'small', 0, 1.15);
    run(w, 0.2);
    expect(w.status).toBe('playing');
    expect(w.shields).toBe(0);
    expect(m.vz).toBeGreaterThan(2);
  });

  it('вихрь швыряет монстра о стену', () => {
    const w = emptyWorld();
    aimAt(w, 180);
    w.twisters.push({ x: 0, z: 0, angle: 0, left: 5 });
    place(w, 'small', 9, 0.5);
    run(w, 3);
    expect(w.popped).toBe(1);
  });
});

describe('куски слизи', () => {
  it('из большого летят внутрь и лопают мелкого, а среднего не трогают', () => {
    const w = emptyWorld();
    aimAt(w, 180);
    place(w, 'large', w.radius - 2, 0).vx = 6;
    for (let i = -4; i <= 4; i++) place(w, 'small', 6.5, i * 1.3);
    const medium = place(w, 'medium', 3.5, 0);
    run(w, 1.4);
    expect(w.popped).toBeGreaterThan(1);
    expect(w.monsters).toContain(medium);
    expect(w.chunks).toHaveLength(0);
  });
});

describe('лазер', () => {
  it('включается за серию, лопает от касания и гаснет', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    w.combo = CONFIG.laser.combo - 1;
    w.comboLeft = 2;
    place(w, 'small', w.radius - 0.7, 0).vx = 6;
    run(w, 0.1);
    expect(w.laserLeft).toBeGreaterThan(3);
    const m = place(w, 'large', 6, 0);
    run(w, 0.3);
    expect(w.monsters).not.toContain(m);
    run(w, 5);
    expect(w.laserLeft).toBe(0);
  });
});

describe('новые повадки', () => {
  const lone = (kind: 'small' | 'medium' | 'large', trait: string, x: number, invulnerable = true) => {
    const w = emptyWorld(invulnerable);
    aimAt(w, 0);
    const m = place(w, kind, x, 0);
    m.trait = trait as typeof m.trait;
    return { w, m };
  };
  const seen = (w: World, seconds: number, type: string) => {
    let n = 0;
    run(w, seconds, () => {
      for (const e of w.takeEvents()) if (e.type === type) n++;
    });
    return n;
  };

  it('прыгун скачет, а от луча прыгает к стене и лопается', () => {
    const a = lone('small', 'jump', 10);
    a.w.targetAim = a.w.aim = 2;
    expect(seen(a.w, 5, 'land')).toBeGreaterThan(1);
    const b = lone('small', 'jump', 7);
    run(b.w, 5);
    expect(b.w.popped).toBe(1);
  });
  it('у самой стены прыгун не лопается сразу', () => {
    const { w } = lone('small', 'jump', 14);
    run(w, 1.2);
    expect(w.popped).toBe(0);
  });
  it('катун один раз отскакивает и только потом лопается', () => {
    const { w, m } = lone('medium', 'roll', 9);
    expect(seen(w, 4, 'bounce')).toBe(1);
    expect(w.monsters).toContain(m);
  });
  it('чёрт исчезает из-под луча и появляется сбоку, но не ближе', () => {
    const { w, m } = lone('medium', 'blink', 8);
    expect(seen(w, 1, 'blink')).toBe(1);
    expect(Math.abs(angle(m))).toBeGreaterThan(0.5);
    expect(Math.hypot(m.x, m.z)).toBeGreaterThan(6.5);
  });
  it('бомбуля взрывается от света и забирает соседа', () => {
    const { w, m } = lone('small', 'bomb', 9);
    m.fleeAccel = m.fleeMaxSpeed = 0.01;
    m.attackAccel = 0.01;
    const near = place(w, 'medium', 9, 3);
    near.attackAccel = 0.01;
    expect(seen(w, CONFIG.moves.bombFuse + 0.6, 'boom')).toBe(1);
    expect(w.monsters).toHaveLength(0);
  });
  it('крот под землёй недосягаем для луча', () => {
    const { w, m } = lone('medium', 'dig', 12);
    w.targetAim = w.aim = 2;
    m.clock = 0;
    run(w, 0.2);
    expect(m.buried).toBe(true);
    aimAt(w, 0);
    run(w, 0.3);
    expect(m.lit).toBe(false);
  });
  it('студень распадается на три капельки', () => {
    const { w, m } = lone('medium', 'split', 12);
    m.vx = 9;
    aimAt(w, 120);
    run(w, 0.45);
    expect(w.monsters).toHaveLength(3);
  });
});

describe('инструменты', () => {
  it('турболуч гонит быстрее, батарейка садится и заряжается', () => {
    const flee = (turbo: boolean) => {
      const w = emptyWorld();
      aimAt(w, 0);
      w.wantTurbo = turbo;
      const m = place(w, 'large', 5, 0);
      run(w, 1.5);
      return [m.x, w.battery] as const;
    };
    expect(flee(true)[0]).toBeGreaterThan(flee(false)[0] + 0.8);
    expect(flee(true)[1]).toBeLessThan(0.6);
  });
  it('схваченного лунатика можно швырнуть в другого', () => {
    const w = emptyWorld();
    aimAt(w, 180);
    place(w, 'small', 5, 0);
    place(w, 'medium', 5, 9).attackMaxSpeed = 0;
    Object.assign(w.hand, { x: 5, z: 0 });
    expect(w.grab()).toBe(true);
    Object.assign(w.hand, { x: 5, z: 7 });
    run(w, 0.25);
    w.release();
    run(w, 0.6);
    expect(w.popped).toBe(2);
  });
  it('у человека три сердца, последнее вызывает подмогу', () => {
    const w = new World({ ...QUIET, maxOnField: 0 }, { seed: 1 });
    aimAt(w, 180);
    expect(w.shields).toBe(2);
    for (let i = 0; i < 2; i++) {
      place(w, 'small', 1.1, 0);
      run(w, 0.1);
      w.monsters.length = 0;
    }
    expect([w.shields, w.status, w.allies.length]).toEqual([0, 'playing', 1]);
    place(w, 'small', 1.1, 0);
    run(w, 0.1);
    expect(w.status).toBe('lost');
  });
  it('карточка улучшения действует сразу', () => {
    const w = new World(QUIET, { seed: 1 });
    const before = w.halfAngle;
    w.take({ id: 'beam', icon: '', title: '', text: '', apply: (m) => (m.beam *= 1.2) });
    expect(w.halfAngle).toBeCloseTo(before * 1.2);
  });
});

describe('союзники и стихии', () => {
  const crowd = () => {
    const w = emptyWorld();
    aimAt(w, 180);
    for (let i = 0; i < 5; i++) place(w, 'small', 7 + (i % 3), i - 2).attackMaxSpeed = 0.2;
    return w;
  };
  for (const kind of ['fire', 'gas', 'hammer'] as const)
    it(`союзник ${kind} лопает лунатиков сам и улетает`, () => {
      const w = crowd();
      w.callAlly();
      w.allies[0].kind = kind;
      Object.assign(w.allies[0], { x: 4, z: 0 });
      run(w, 12);
      expect(w.popped).toBeGreaterThan(2);
      run(w, 8);
      expect(w.allies).toHaveLength(0);
    });
  it('трещина глотает тех, кто на земле, но не летающих', () => {
    const w = emptyWorld();
    aimAt(w, 90);
    w.quake = { angle: 0, off: 6, warn: 0, left: 2 };
    place(w, 'small', 6.3, 0.5);
    const fly = place(w, 'small', 6.3, -4);
    fly.trait = 'fly';
    fly.y = 1.9;
    run(w, 0.8);
    expect(w.monsters).toEqual([fly]);
  });
  it('гейзер подбрасывает, и лунатик лопается при падении', () => {
    const w = emptyWorld();
    aimAt(w, 180);
    w.geysers.push({ x: 7, z: 0, warn: 0, left: 1 });
    const m = place(w, 'medium', 7, 0);
    run(w, 0.6);
    expect(m.y).toBeGreaterThan(4);
    run(w, 1.2);
    expect(w.popped).toBe(1);
  });
  it('лавовая река лопает тех, кто в неё вошёл', () => {
    const w = emptyWorld();
    aimAt(w, 90);
    const a = (CONFIG.hazards.volcano.angle * Math.PI) / 180;
    w.river = { angle: a, left: 3, reach: 0 };
    place(w, 'medium', Math.cos(a) * 11, Math.sin(a) * 11);
    run(w, 0.2);
    expect(w.popped).toBe(1);
  });
  it('ледяной вихрь замораживает на пять секунд, замороженный бьётся от удара', () => {
    const w = emptyWorld();
    aimAt(w, 180);
    w.twisters.push({ x: 0, z: 0, angle: 0, left: 0.5, ice: true });
    const m = place(w, 'medium', 9, 0.4);
    run(w, 1);
    expect(m.ice).toBeGreaterThan(3.5);
    const still = Math.hypot(m.vx, m.vz);
    expect(still).toBeLessThan(0.1);
    const hit = place(w, 'small', m.x - 2.5, m.z);
    hit.vx = 9;
    run(w, 0.5);
    expect(w.monsters).not.toContain(m);
  });
  it('ком короля летит в человека, луч его сжигает', () => {
    const make = (deg: number) => {
      const w = emptyWorld(false);
      aimAt(w, deg);
      const from = place(w, 'large', 14, 14);
      from.attackMaxSpeed = 0;
      w.balls.push({ kind: 'ball', radius: 0.55, burn: 0.3, x: 7, z: 0, vx: -3.4, vz: 0, heat: 0, from });
      run(w, 3);
      return w.status;
    };
    expect([make(0), make(180)]).toEqual(['playing', 'lost']);
  });
});
