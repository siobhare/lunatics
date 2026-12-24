import type { Monster } from '../src/sim/monster';
import type { World } from '../src/sim/world';
import { type Mods, noMods, UPGRADES, upgradeCost } from '../src/levels';
import { makeRandom } from '../src/sim/math';

/** Кто-то подобрался почти вплотную: пора слепить вспышкой */
function closeCall(w: World, gap: number): boolean {
  return w.monsters.some((m) => !m.gold && m.emergeLeft === 0 && !m.lit && Math.hypot(m.x, m.z) - m.radius < gap);
}

/**
 * Простой «игрок»: светит на самого опасного монстра, пока тот не наберёт скорость,
 * которой хватит до стены, и переключается на следующего. Реакция и точность
 * ограничены, чтобы было похоже на человека.
 */
export class Expert {
  private target: Monster | null = null;
  private thinkLeft = 0;
  private error = 0;
  private readonly random: () => number;

  constructor(
    private readonly world: World,
    seed: number,
    private readonly reaction = 0.25,
    private readonly aimErrorDeg = 3,
  ) {
    this.random = makeRandom(seed * 7919);
  }

  update(dt: number): void {
    this.thinkLeft -= dt;
    if (this.thinkLeft <= 0) {
      this.thinkLeft = this.reaction;
      if (closeCall(this.world, 3.4)) this.world.flash();
      const best = this.pick();
      if (best !== this.target) {
        this.target = best;
        this.error = ((this.random() * 2 - 1) * this.aimErrorDeg * Math.PI) / 180;
      }
    }
    if (this.target) {
      this.world.targetAim = Math.atan2(this.target.z, this.target.x) + this.error;
    } else {
      // Светить пока не на кого: отводим луч, чтобы не прижимать монстров к стене зря
      const lit = this.world.monsters.find((m) => m.lit);
      if (lit) this.world.targetAim = Math.atan2(lit.z, lit.x) + Math.PI / 2;
    }
  }

  private pick(): Monster | null {
    let best: Monster | null = null;
    let bestScore = Infinity;
    for (const m of this.world.monsters) {
      if (m.emergeLeft > 0 || m.gold) continue;
      const d = Math.hypot(m.x, m.z);
      const v = (m.vx * m.x + m.vz * m.z) / d; // плюс - убегает
      // Долетит ли до стены по инерции с запасом над порогом
      const toWall = this.world.radius - d - m.radius;
      if (v > 0 && v * v > m.popSpeed ** 2 * 1.2 + 2 * m.attackAccel * toWall) continue;
      const inward = -v;
      // Хватит ли разбега до порога, если светить с этого момента? Если нет, подпускаем ближе
      if (v * v + 2 * m.fleeAccel * toWall < m.popSpeed ** 2 * 1.3) continue;
      // Время до касания с учётом разгона; тяжёлых надо начинать тормозить раньше
      const a = m.attackAccel;
      const s = Math.max(0, d - m.radius - 0.6);
      const eta = (-inward + Math.sqrt(inward * inward + 2 * a * s)) / a;
      const brake = Math.max(0, inward) / m.fleeAccel;
      const score = eta - brake * 1.5 - (m === this.target ? 3 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }
}

/**
 * «Новичок»: светит на ближайшего монстра, пока тот не лопнет, целится неточно,
 * и медленно соображает. Про то, что монстра надо сначала выпустить из кратера, знает,
 * но нужное расстояние оценивает на глаз.
 */
export class Novice {
  private target: Monster | null = null;
  private thinkLeft = 0;
  private stuck = 0;
  private error = 0;
  private hand: number;
  private readonly random: () => number;

  constructor(
    private readonly world: World,
    seed: number,
    private readonly reaction = 0.4,
    private readonly aimErrorDeg = 6,
  ) {
    this.random = makeRandom(seed * 104729);
    this.hand = world.aim;
  }

  update(dt: number): void {
    const t = this.target;
    if (t) this.stuck = t.lit && Math.hypot(t.vx, t.vz) < 0.3 ? this.stuck + dt : 0;
    this.thinkLeft -= dt;
    if (this.thinkLeft <= 0) {
      this.thinkLeft = this.reaction * (0.7 + this.random() * 0.6);
      if (closeCall(this.world, 2.2)) this.world.flash();
      const next = this.pick();
      if (next !== this.target) {
        this.target = next;
        this.stuck = 0;
      }
      this.error = ((this.random() * 2 - 1) * this.aimErrorDeg * Math.PI) / 180;
    }
    if (!this.target) {
      // Отводит луч, чтобы монстр у стены мог выйти
      if (this.world.monsters.some((m) => m.lit)) this.world.targetAim = this.hand += dt * 3;
      return;
    }
    // Рука доводит мышь не мгновенно
    const want = Math.atan2(this.target.z, this.target.x) + this.error;
    const diff = Math.atan2(Math.sin(want - this.hand), Math.cos(want - this.hand));
    this.hand += diff * (1 - Math.exp(-dt / 0.14));
    this.world.targetAim = this.hand;
  }

  private farEnough(m: Monster): boolean {
    const gap = this.world.radius - Math.hypot(m.x, m.z) - m.radius;
    return gap > (0.8 + this.random() * 0.9) * (1 + m.radius);
  }

  private pick(): Monster | null {
    const seen = this.world.monsters.filter((m) => m.emergeLeft <= 0 && !m.gold && (m === this.target || this.farEnough(m)));
    if (seen.length === 0) return null;
    const dist = (m: Monster) => Math.hypot(m.x, m.z) - m.radius;
    const nearest = seen.reduce((a, b) => (dist(a) < dist(b) ? a : b));
    const t = this.target;
    if (!t || !seen.includes(t)) return nearest;
    // Застрял у стены: через секунду надоедает, переключается на другого
    if (this.stuck > 0.6) return seen.find((m) => m !== t) ?? null;
    // Бросает цель, только если кто-то подобрался совсем близко
    return dist(nearest) < 4 && dist(t) > 6 ? nearest : t;
  }
}

/**
 * Игрок для всех типов уровней: дерётся как новичок, а ещё жжёт комья короля,
 * собирает кристаллы, ловит золотых и берёт случайные карточки.
 */
export class Gamer {
  private readonly novice: Novice;
  private readonly random: () => number;
  private hand: number;
  private hold = 0;

  constructor(private readonly world: World, seed: number, reaction = 0.4, error = 6) {
    this.novice = new Novice(world, seed, reaction, error);
    this.random = makeRandom(seed * 31);
    this.hand = world.aim;
  }

  update(dt: number): void {
    const w = this.world;
    for (const e of w.takeEvents()) if (e.type === 'cards') w.take(e.perks[Math.floor(this.random() * 3)]);
    this.novice.update(dt);
    const gap = (m: { x: number; z: number }) => Math.hypot(m.x, m.z);
    const danger = Math.min(99, ...w.monsters.filter((m) => !m.gold && m.emergeLeft === 0 && m.ice === 0).map((m) => gap(m) - m.radius));
    const ball = w.balls.filter((b) => gap(b) < 6.5).sort((a, b) => gap(a) - gap(b))[0];
    const prize = w.goal === 'collect' ? w.crystals[0] : w.goal === 'gold' ? w.monsters.find((m) => m.gold && m.emergeLeft === 0 && w.radius - gap(m) > 2.5) : undefined;
    // Решение держится хотя бы треть секунды: человек не дёргается каждый кадр
    this.hold -= dt;
    const want = ball && danger > 1.6 ? ball : prize && danger > (w.goal === 'gold' ? 3.5 : 4.5) ? prize : null;
    if (!want) {
      this.hand = w.targetAim;
      return;
    }
    const a = Math.atan2(want.z, want.x);
    this.hand += Math.atan2(Math.sin(a - this.hand), Math.cos(a - this.hand)) * (1 - Math.exp(-dt / 0.14));
    w.targetAim = this.hand;
  }
}

/** Сколько пыли игрок успевает потратить к этому уровню: примерно поровну на всё */
export function boughtBy(level: number): Mods {
  const m = noMods();
  let purse = level * 85;
  const have: Record<string, number> = {};
  for (;;) {
    const next = UPGRADES.filter((u) => (have[u.id] ?? 0) < u.max).sort((a, b) => upgradeCost(a, have[a.id] ?? 0) - upgradeCost(b, have[b.id] ?? 0))[0];
    if (!next || upgradeCost(next, have[next.id] ?? 0) > purse) break;
    purse -= upgradeCost(next, have[next.id] ?? 0);
    have[next.id] = (have[next.id] ?? 0) + 1;
  }
  for (const u of UPGRADES) if (have[u.id]) u.apply(m, have[u.id]);
  return m;
}
