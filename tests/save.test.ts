import { describe, expect, it } from 'vitest';
import { AutoQuality } from '../src/autoQuality';
import { parseSave, recordWin } from '../src/save';

describe('сохранение', () => {
  it('победа открывает следующий уровень и запоминает лучшее время', () => {
    const d = parseSave(null);
    expect(d.unlocked).toBe(1);
    recordWin(d, 0, 50);
    expect(d.unlocked).toBe(2);
    recordWin(d, 0, 70);
    expect(d.best[0]).toBe(50);
    recordWin(d, 0, 40);
    expect(d.best[0]).toBe(40);
    recordWin(d, 3, 300);
    expect(d.unlocked).toBe(5);
    expect(recordWin(d, 0, 40, 500, 3)).toBe(2);
    expect(d.stars[0]).toBe(3);
  });

  it('переживает запись и чтение', () => {
    const d = parseSave(null);
    recordWin(d, 1, 80);
    d.volume = 0.3;
    d.quality = 'low';
    expect(parseSave(JSON.stringify(d))).toEqual(d);
  });

  it('испорченные данные не ломают игру', () => {
    for (const bad of ['', '{', 'null', '[]', '{"unlocked":99,"best":"x","volume":"громко","quality":"ultra"}']) {
      const d = parseSave(bad);
      expect(d.unlocked).toBeGreaterThanOrEqual(1);
      expect(d.unlocked).toBeLessThanOrEqual(96);
      expect(d.best).toHaveLength(96);
      expect(d.volume).toBe(0.8);
      expect(d.quality).toBe('auto');
    }
  });
});

describe('автоматическое качество', () => {
  /** cost - сколько секунд рисуется кадр при каждом качестве, cap - предел экрана */
  const play = (cost: Record<string, number>, cap = 1 / 60) => {
    const a = new AutoQuality();
    for (let t = 0; t < 30; ) {
      const dt = Math.max(cost[a.level], cap);
      a.frame(dt);
      t += dt;
    }
    return a;
  };
  it('быстрая видеокарта остаётся на высоком', () => {
    expect(play({ low: 0.003, medium: 0.006, high: 0.01 }).level).toBe('high');
  });
  it('слабой видеокарте подбирает подходящее', () => {
    expect(play({ low: 0.008, medium: 0.015, high: 0.03 }).level).toBe('medium');
    expect(play({ low: 0.012, medium: 0.024, high: 0.045 }).level).toBe('low');
  });
  it('если 30 FPS ограничивает браузер, качество зря не портит', () => {
    const a = play({ low: 0.003, medium: 0.006, high: 0.01 }, 1 / 30);
    expect(a.level).toBe('high');
    expect(a.cap).toBe(30);
  });
});
