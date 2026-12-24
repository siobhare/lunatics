import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { STEP } from '../src/sim/world';
import { aimAt, emptyWorld, KINDS, outward, place, run } from './helpers';

const AWAY = 180; // луч в другую сторону
const EPS = 1e-6;

describe.each(KINDS)('монстр класса %s', (kind) => {
  const p = CONFIG.monsters[kind];

  it('без света идёт к человеку и плавно разгоняется до максимума атаки', () => {
    const w = emptyWorld();
    aimAt(w, AWAY);
    const m = place(w, kind, 13, 0);
    let prev = 0;
    let top = 0;
    run(w, 20, () => {
      if (m.x < 3) return true;
      const v = -outward(m);
      expect(v).toBeGreaterThanOrEqual(prev - EPS);
      expect(v - prev).toBeLessThanOrEqual(p.attackAccel * STEP + EPS);
      prev = v;
      top = Math.max(top, v);
      return false;
    });
    expect(top).toBeLessThanOrEqual(p.attackMaxSpeed + EPS);
    // Большой на половине площадки до потолка не разгоняется: v = sqrt(2 * a * s)
    const reachable = Math.min(p.attackMaxSpeed, Math.sqrt(2 * p.attackAccel * 10));
    expect(top).toBeGreaterThan(reachable * 0.97);
  });

  it('под лучом тормозит, останавливается, разворачивается и убегает', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    const m = place(w, kind, 9, 0);
    const v0 = Math.min(p.attackMaxSpeed, 3);
    m.vx = -v0;
    m.heading = Math.PI;
    let stoppedAt = 0;
    let t = 0;
    let prev = -v0;
    run(w, v0 / p.fleeAccel + 0.9, () => {
      t += STEP;
      const v = outward(m);
      expect(v).toBeGreaterThanOrEqual(prev - EPS); // скорость меняется только в одну сторону
      expect(v - prev).toBeLessThanOrEqual(p.fleeAccel * STEP + EPS); // без рывков
      if (prev < 0 && v >= 0) stoppedAt = t;
      prev = v;
    });
    expect(stoppedAt).toBeCloseTo(v0 / p.fleeAccel, 1);
    expect(outward(m)).toBeGreaterThan(p.fleeAccel * 0.7);
    expect(Math.abs(m.heading)).toBeLessThan(0.05); // смотрит от человека
  });

  it('чем дольше светят, тем быстрее бежит, но не быстрее максимума бегства', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    const m = place(w, kind, 3, 0);
    m.popSpeed = Infinity; // интересует только разгон
    const speeds: number[] = [];
    run(w, 6, () => {
      if (m.x > w.radius - m.radius - 0.2) return true;
      speeds.push(outward(m));
      return false;
    });
    for (let i = 1; i < speeds.length; i++) {
      expect(speeds[i]).toBeGreaterThanOrEqual(speeds[i - 1] - EPS);
      expect(speeds[i]).toBeLessThanOrEqual(p.fleeMaxSpeed + EPS);
    }
    const track = w.radius - p.radius - 0.2 - 3;
    const reachable = Math.min(p.fleeMaxSpeed, Math.sqrt(2 * p.fleeAccel * track));
    expect(speeds.at(-1)).toBeGreaterThan(reachable * 0.97);
  });

  it('когда луч убран: гасит бегство, останавливается и снова атакует с разгоном', () => {
    const w = emptyWorld();
    aimAt(w, AWAY);
    const m = place(w, kind, 6, 0);
    const v0 = 2;
    m.vx = v0;
    let prev = v0;
    let far = m.x;
    run(w, v0 / p.attackAccel + 1.5, () => {
      const v = outward(m);
      expect(v).toBeLessThanOrEqual(prev + EPS);
      expect(prev - v).toBeLessThanOrEqual(p.attackAccel * STEP + EPS);
      prev = v;
      far = Math.max(far, m.x);
    });
    // Тормозной путь по формуле v^2 / 2a
    expect(far - 6).toBeCloseTo((v0 * v0) / (2 * p.attackAccel), 0);
    expect(outward(m)).toBeLessThan(-0.5);
    expect(Math.abs(Math.abs(m.heading) - Math.PI)).toBeLessThan(0.1); // снова смотрит на человека
  });

  it('удар о стену выше порога: лопается', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    const m = place(w, kind, 12, 0);
    m.vx = p.popSpeed * 1.05;
    run(w, 3);
    expect(w.monsters).toHaveLength(0);
    expect(w.popped).toBe(1);
    const pop = w.takeEvents().find((e) => e.type === 'pop');
    expect(pop).toMatchObject({ nx: 1, nz: 0 });
  });

  it('удар о стену ниже порога: мягко упирается и потом снова атакует', () => {
    const w = emptyWorld();
    aimAt(w, AWAY);
    const m = place(w, kind, w.radius - p.radius - 0.05, 0);
    m.vx = p.popSpeed * 0.9;
    run(w, 0.2);
    expect(w.monsters).toHaveLength(1);
    expect(m.x).toBeLessThanOrEqual(w.radius - p.radius + EPS);
    expect(outward(m)).toBeLessThanOrEqual(EPS); // в стену больше не движется
    expect(Math.abs(outward(m))).toBeLessThan(1); // и не отскочил
    run(w, 3);
    expect(w.monsters).toHaveLength(1);
    expect(outward(m)).toBeLessThan(-0.5);
    expect(m.x).toBeLessThan(w.radius - p.radius - 0.5);
  });

  it('прижатый лучом к стене с места не лопается', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    const m = place(w, kind, w.radius - p.radius - 0.1, 0);
    run(w, 5);
    expect(w.monsters).toHaveLength(1);
    expect(Math.hypot(m.vx, m.vz)).toBeLessThan(0.2);
  });

  it('пока вылезает из кратера, луч на него не действует', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    const m = w.addMonster(kind, 9, 0);
    run(w, p.emergeTime - 0.05, () => {
      expect(m.lit).toBe(false);
      expect(m.x).toBe(9);
    });
    run(w, 0.5);
    expect(m.lit).toBe(true);
    expect(outward(m)).toBeGreaterThan(0);
  });
});

describe('пороги и сравнение классов', () => {
  it('удар под углом считается по полной скорости, скольжение вдоль стены не убивает', () => {
    const w = emptyWorld();
    aimAt(w, 180);
    const oblique = place(w, 'small', w.radius - 0.7, 0);
    oblique.vx = 3;
    oblique.vz = 4;
    run(w, 0.1);
    expect(w.popped).toBe(1);

    const sliding = place(w, 'small', w.radius - 0.61, 0);
    sliding.vx = 0.4;
    sliding.vz = 5;
    run(w, 0.1);
    expect(w.popped).toBe(1);
  });

  it('поле круглое: во все стороны до стены одинаково', () => {
    for (let deg = 0; deg < 360; deg += 15) {
      const w = emptyWorld();
      aimAt(w, deg);
      const a = (deg * Math.PI) / 180;
      const m = place(w, 'medium', Math.cos(a) * 5, Math.sin(a) * 5);
      m.popSpeed = Infinity;
      run(w, 6);
      expect(Math.hypot(m.x, m.z)).toBeCloseTo(w.radius - m.radius, 2);
    }
  });

  it('большие разгоняются медленнее, но до больших скоростей', () => {
    const { small, medium, large } = CONFIG.monsters;
    // С учётом случайного разброса внутри класса
    const lo = 1 - CONFIG.variation.motion;
    const hi = 1 + CONFIG.variation.motion;
    for (const [light, heavy] of [
      [small, medium],
      [medium, large],
    ]) {
      expect(heavy.attackAccel * hi).toBeLessThan(light.attackAccel * lo);
      expect(heavy.fleeAccel * hi).toBeLessThan(light.fleeAccel * lo);
      expect(heavy.attackMaxSpeed * lo).toBeGreaterThan(light.attackMaxSpeed * hi);
      expect(heavy.fleeMaxSpeed * lo).toBeGreaterThan(light.fleeMaxSpeed * hi);
      expect(heavy.radius * (1 - CONFIG.variation.radius)).toBeGreaterThan(
        light.radius * (1 + CONFIG.variation.radius),
      );
    }
  });
});

describe('луч', () => {
  it('действует на всех в конусе, в том числе стоящих друг за другом', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    const row = [place(w, 'large', 4, 0), place(w, 'small', 8, 0), place(w, 'medium', 13, 0)];
    const aside = place(w, 'small', 0, 9);
    w.step();
    expect(row.map((m) => m.lit)).toEqual([true, true, true]);
    expect(aside.lit).toBe(false);
  });

  it('достаёт до самой стены', () => {
    const w = emptyWorld();
    const m = place(w, 'small', 0, w.radius - 0.7);
    aimAt(w, 90);
    w.step();
    expect(m.lit).toBe(true);
  });

  it('плавно догоняет курсор по короткой дуге', () => {
    const w = emptyWorld();
    aimAt(w, 170);
    w.targetAim = (-170 * Math.PI) / 180;
    const limit = (CONFIG.human.maxTurnSpeed * Math.PI * STEP) / 180;
    let turned = 0;
    run(w, 1, () => {
      let d = w.aim - w.prevAim;
      if (d < -Math.PI) d += Math.PI * 2;
      expect(d).toBeGreaterThanOrEqual(-EPS);
      expect(d).toBeLessThanOrEqual(limit + EPS);
      turned += d;
    });
    expect((turned * 180) / Math.PI).toBeCloseTo(20, 1);
  });
});

describe('столкновения монстров', () => {
  it('сохраняют импульс, лёгкий отлетает сильнее тяжёлого', () => {
    const w = emptyWorld();
    aimAt(w, 90);
    const big = place(w, 'large', 10, 0);
    const small = place(w, 'small', 7.8, 0);
    big.vx = -3;
    const before = big.mass * big.vx + small.mass * small.vx;
    w.step();
    // За один шаг импульс меняется только на работу собственных «двигателей»
    const after = big.mass * big.vx + small.mass * small.vx;
    const engines = (big.mass * big.attackAccel + small.mass * small.attackAccel) * STEP;
    expect(Math.abs(after - before)).toBeLessThanOrEqual(engines + EPS);
    expect(Math.abs(small.vx)).toBeGreaterThan(3);
    expect(Math.abs(big.vx + 3)).toBeLessThan(0.3);
  });

  it('в плотной толпе не проходят друг сквозь друга', () => {
    const w = emptyWorld();
    aimAt(w, 0);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      w.addMonster(KINDS[i % 3], Math.cos(a) * 10 * (1 + (i % 3) * 0.1), Math.sin(a) * 10 * (1 + (i % 3) * 0.1), true);
    }
    let worst = 0;
    run(w, 20, () => {
      w.targetAim += 0.02;
      if (w.time < 2) return;
      for (const a of w.monsters)
        for (const b of w.monsters) {
          if (a.id >= b.id) continue;
          const gap = Math.hypot(a.x - b.x, a.z - b.z);
          worst = Math.max(worst, 1 - gap / (a.radius + b.radius));
          expect(Number.isFinite(gap)).toBe(true);
        }
    });
    expect(worst).toBeLessThan(0.3);
  });

  it('никто не вылетает за стены', () => {
    const w = emptyWorld();
    for (let i = 0; i < 30; i++) w.addMonster(KINDS[i % 3], (i % 6) * 4 - 10, (i % 5) * 4 - 8, true);
    run(w, 30, () => {
      w.targetAim += 0.05;
      for (const m of w.monsters) {
        expect(Math.hypot(m.x, m.z)).toBeLessThanOrEqual(w.radius);
      }
    });
  });
});
