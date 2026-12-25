import type { MonsterKind } from '../config';
import { type Boulder, type Globe, R, type Spot } from './moon';
import { CAMPAIGN, type Mods, noMods, type Stage, strength } from './levels';
import { type Hazard, PLANETS, poolOf } from './planets';
import { RULES } from './rules';
import { add, angle, anyTangent, bearing, cross, dot, flat, len, mul, toward, turn, unit, type V, v3, walk } from './vec';

export interface Input {
  /** Куда идти: x - вправо, y - вперёд относительно взгляда камеры, длина до 1 */
  mx: number;
  my: number;
  /** Поворот камеры и луча относительно «севера» астронавта */
  face: number;
  aim: number;
  turbo: boolean;
}

/** Астронавт: место, поворот фонаря, батарейка */
export interface Hero {
  n: V;
  north: V;
  v: V;
  h: number;
  aim: number;
  battery: number;
  turbo: boolean;
}
const newHero = (): Hero => ({ n: v3(), north: v3(), v: v3(), h: 0, aim: 0, battery: 1, turbo: false });

/** Чем этот мир отличается от обычного: мастерская, испытание дня, игра вдвоём, меню */
export interface Extra {
  mods: Mods;
  duo: boolean;
  /** Каких лунатиков звать вместо здешних */
  pool: Record<MonsterKind, number[]>;
  beam: number;
  speed: number;
  /** Во сколько раз чаще стихии */
  hazards: number;
  noFlash: boolean;
  /** Проиграть нельзя */
  immortal: boolean;
  /** Сцена меню: все стоят, только щурятся от света */
  frozen: boolean;
}

export interface Monster {
  id: number;
  kind: MonsterKind;
  species: number;
  king: boolean;
  /** Золотой: убегает и не кусается */
  gold: boolean;
  hits: number;
  n: V;
  v: V;
  heading: V;
  radius: number;
  mass: number;
  /** rise - лезет из норы, walk - на планете, space - улетает, hop - король летит обратно, held - схвачен */
  state: 'rise' | 'walk' | 'space' | 'hop' | 'held' | 'thrown';
  t: number;
  riseTime: number;
  burrow: V;
  lit: boolean;
  /** 0..1 - сколько набрано до отрыва от планеты */
  charge: number;
  angry: number;
  stun: number;
  h: number;
  phase: number;
  /** Полёт в пустоте: место и скорость */
  p: V;
  pv: V;
  spoke: boolean;
  /** Сколько секунд топчется на месте и сколько ещё обходит камень стороной way */
  jam: number;
  detour: number;
  way: number;
  /** Приём короля: aim - целится, rush - мчится, leap - прыгает на астронавта */
  act: '' | 'aim' | 'rush' | 'leap';
  actIn: number;
  /** Заморожен вихрем */
  ice: number;
  litFor: number;
}

/** Ком, который бросает король: сжигается лучом */
export interface Ball {
  id: number;
  n: V;
  v: V;
  burn: number;
  age: number;
}
/** Кристалл уровня «Кристаллы»: забирается лучом */
export interface Crystal {
  id: number;
  n: V;
  /** 0..1 - сколько набрано */
  lit: number;
  age: number;
}
export interface Danger {
  kind: Hazard;
  n: V;
  v: V;
  /** Сколько ещё предупреждает и сколько действует */
  warn: number;
  left: number;
}

export interface Thing {
  id: number;
  kind: 'barrel' | 'stone';
  n: V;
  v: V;
  h: number;
  vh: number;
  hp: number;
  held: boolean;
  /** Брошен и ещё летит */
  flying: boolean;
  path: number;
  spin: number;
  hitAt: Map<number, number>;
}

export interface Chunk {
  p: V;
  v: V;
  size: number;
  from: Monster;
}

export type Event =
  | { t: 'rumble' | 'emerge' | 'launch' | 'angry' | 'slam' | 'throw' | 'grab' | 'escape'; m: Monster }
  | { t: 'pop'; m: Monster; at: V; why: 'space' | 'rock' | 'stone' | 'barrel' | 'chunk' | 'lava' | 'bomb'; score: number; combo: number }
  | { t: 'warn' | 'strike' | 'geyser' | 'quake' | 'twister'; d: Danger }
  | { t: 'ball' | 'fizz' | 'smack' | 'crystal'; n: V }
  | { t: 'aim' | 'rush' | 'crash' | 'blink' | 'bomb' | 'freeze'; m: Monster }
  | { t: 'splat'; at: V; size: number; m: Monster }
  | { t: 'boom' | 'crack' | 'break' | 'drop' | 'orbit' | 'grabThing' | 'throwThing' | 'land'; o: Thing }
  | { t: 'flash' | 'hurt' | 'shield' | 'over' | 'heart' | 'win' }
  | { t: 'wave'; n: number; king: boolean };

const DEG = Math.PI / 180;

/** Правила игры на круглой планете. Ничего не рисует, о случившемся сообщает событиями */
export class World {
  time = 0;
  me = newHero();
  /** Второй игрок */
  mate: Hero | null = null;
  /** Спутники-фонарики */
  drones: V[] = [];
  shields = 0;
  /** Звёздная пыль за этот уровень */
  dust = 0;
  /** Обучение придерживает лунатиков */
  hold = false;
  /** Что случилось за уровень: для наград */
  readonly tally = { gold: 0, kings: 0, boom: 0, thrown: 0, flash: 0, burned: 0 };
  private readonly extra: Extra;
  readonly maxHearts: number;
  hearts: number;
  /** Сколько раз задели: за уровень без потерь дают звезду */
  hurts = 0;
  safe = 0;
  power = RULES.flash.cost;
  monsters: Monster[] = [];
  things: Thing[] = [];
  chunks: Chunk[] = [];
  balls: Ball[] = [];
  crystals: Crystal[] = [];
  /** Собрано кристаллов или золотых */
  got = 0;
  /** Сколько нужно собрать или сколько секунд продержаться */
  readonly need: number;
  private readonly grade: ReturnType<typeof strength>;
  dangers: Danger[] = [];
  private hazardIn = 16;
  private hazardNo = 0;
  private readonly pool: Record<MonsterKind, number[]>;
  readonly kingHits: number;
  score = 0;
  kills = 0;
  launched = 0;
  combo = 0;
  comboLeft = 0;
  bestCombo = 0;
  wave = 0;
  queue: { kind: MonsterKind; king: boolean; gold?: boolean }[] = [];
  over = false;
  won = false;
  /** Кого можно схватить прямо сейчас */
  target: Thing | Monster | null = null;
  held: Thing | Monster | null = null;
  heldFor = 0;
  private events: Event[] = [];
  private nextId = 1;
  private spawnIn = 1;
  private pause = 0;
  private readonly back: { kind: Thing['kind']; in: number }[] = [];

  /** level - номер планеты от нуля: от него зависят трудность и состав */
  constructor(readonly globe: Globe, private readonly rnd: () => number = Math.random, readonly level = PLANETS.indexOf(globe.info), readonly stage: Stage = CAMPAIGN, digit = 5, extra: Partial<Extra> = {}) {
    this.extra = { mods: noMods(), duo: false, pool: poolOf(this.level), beam: 1, speed: 1, hazards: 1, noFlash: false, immortal: false, frozen: false, ...extra };
    const q = (this.grade = strength(digit));
    this.hearts = this.maxHearts = RULES.hearts + q.hearts;
    const amount = stage.goal === 'collect' ? RULES.crystal : stage.goal === 'gold' ? RULES.gold : null;
    this.need = stage.goal === 'survive' ? Math.round((RULES.siege.seconds + this.level * RULES.siege.more) * 1.03 ** (digit - 5)) : amount ? Math.round((amount.amount + this.level * amount.more) * q.many) : 0;
    this.pool = this.extra.pool;
    this.power = this.flashCost;
    this.shields = this.extra.mods.shields;
    this.kingHits = Math.max(2, Math.round((RULES.king.hits + Math.floor(this.level / 4)) * q.king));
    this.me.n = { ...globe.start };
    this.me.north = anyTangent(this.me.n);
    if (this.extra.duo) {
      this.mate = newHero();
      this.mate.n = walk(this.me.n, cross(this.me.north, this.me.n), 2.4 / R);
      this.mate.north = unit(flat(this.me.north, this.mate.n));
    }
    if (this.extra.frozen) return;
    for (const kind of ['stone', 'barrel', 'stone', 'barrel', 'stone', 'barrel'] as const) this.addThing(kind, this.things.length < 2 ? 4 : 9, this.things.length < 2 ? 7 : 26, 0);
    for (let i = 0; i < (stage.barrels ?? 0); i++) this.addThing('barrel', 4, 14, 0);
  }

  takeEvents(): Event[] {
    const e = this.events;
    this.events = [];
    return e;
  }
  /** Всё твёрдое, обо что можно лопнуть. h - высота, у скал её не хватает только спутникам */
  private get hard(): Pick<Boulder, 'n' | 'r' | 'h'>[] {
    return (this.solid ??= [...this.globe.rocks.map((o) => ({ ...o, h: 5 })), ...this.globe.boulders]);
  }
  /** Озёра лавы: не войти, а с разгона лунатик в них лопается */
  private get pits(): Spot[] {
    return this.globe.info.land.liquid === 'lava' ? this.globe.lakes : [];
  }
  private solid: Pick<Boulder, 'n' | 'r' | 'h'>[] | null = null;
  /** Во сколько раз луч шире обычного */
  get wide(): number {
    return this.grade.beam * this.extra.beam * this.extra.mods.beam;
  }
  private half(who: Hero): number {
    return RULES.beam.half * DEG * this.wide * (who.turbo ? RULES.turbo.narrow : 1);
  }
  get aim(): number {
    return this.me.aim;
  }
  get turbo(): boolean {
    return this.me.turbo;
  }
  get battery(): number {
    return this.me.battery;
  }
  get flashCost(): number {
    return RULES.flash.cost * this.extra.mods.flash;
  }
  get heroes(): Hero[] {
    return this.mate ? [this.me, this.mate] : [this.me];
  }
  /** Кто ближе к этой точке */
  nearest(n: V): Hero {
    return this.mate && dot(n, this.mate.n) > dot(n, this.me.n) ? this.mate : this.me;
  }
  /** Сила волны: от неё зависят состав и скорость */
  get might(): number {
    return this.wave + this.stage.from;
  }
  get left(): number {
    return this.queue.length + this.monsters.filter((m) => m.state !== 'space').length;
  }
  /** Расстояние по поверхности */
  dist(a: V, b: V): number {
    return angle(a, b) * R;
  }
  /** Направление луча: касательный вектор */
  get aimDir(): V {
    return this.dirOf(this.me);
  }
  dirOf(who: Hero): V {
    return turn(who.n, who.north, who.aim);
  }

  step(dt: number, input: Input, second?: Input): void {
    this.time += dt;
    this.me.aim = input.aim;
    if (this.extra.frozen) return this.pretend(dt);
    if (!this.over) this.walkMe(this.me, dt, input);
    if (this.mate && second) {
      this.mate.aim = second.aim;
      if (!this.over) this.walkMe(this.mate, dt, second);
      this.leash(this.mate);
    }
    this.safe = Math.max(0, this.safe - dt);
    if (this.comboLeft > 0 && (this.comboLeft -= dt) <= 0) this.combo = 0;
    for (const [h, i] of [[this.me, input], [this.mate, second]] as const) {
      if (!h || !i) continue;
      h.turbo = i.turbo && !this.over && h.battery > (h.turbo ? 0 : 0.15);
      h.battery = Math.min(1, Math.max(0, h.battery + dt * (h.turbo ? -RULES.turbo.drain / this.extra.mods.battery : RULES.turbo.recharge)));
    }
    this.drones = Array.from({ length: this.extra.mods.drones }, (_, i) => walk(this.me.n, turn(this.me.n, this.me.north, this.time * 1.6 + i * Math.PI), 3.6 / R));
    this.spawn(dt);
    for (const m of this.monsters) this.stepMonster(m, dt);
    this.collide();
    this.stepThings(dt);
    this.stepChunks(dt);
    this.stepBalls(dt);
    this.stepCrystals(dt);
    this.stepDangers(dt);
    this.findTarget();
    this.monsters = this.monsters.filter((m) => m.t < 900);
  }

  // ── Астронавт ──

  /** Меню: лунатики стоят, поворачиваются к астронавту и щурятся от луча */
  private pretend(dt: number): void {
    for (const m of this.monsters) {
      m.lit = this.lights(m.n, m.radius, RULES.beam.reach);
      m.h = this.hover(m);
      // Под лучом паникует и пятится, в темноте возвращается на своё место
      const was = m.jam;
      m.jam += ((m.lit ? RULES.shy : 0) - m.jam) * Math.min(1, dt * (m.lit ? 4 : 1.1));
      m.charge = m.lit ? 0.3 : 0;
      const back = mul(toward(m.burrow, this.me.n), -1);
      m.n = walk(m.burrow, back, m.jam / R);
      m.v = mul(back, dt > 0 ? (m.jam - was) / dt : 0);
      if (!m.lit) m.heading = unit(flat(add(m.heading, toward(m.n, this.me.n), Math.min(1, dt * 1.5)), m.n));
    }
  }
  /** Второй игрок не отстаёт: камера одна на двоих */
  private leash(who: Hero): void {
    const d = this.dist(who.n, this.me.n);
    if (d > RULES.duo.leash) who.n = walk(who.n, toward(who.n, this.me.n), (d - RULES.duo.leash) / R, [who.v]);
    who.north = unit(flat(this.me.north, who.n));
    who.h = this.globe.stand(who.n);
  }

  private walkMe(me: Hero, dt: number, i: Input): void {
    const l = Math.max(1, Math.hypot(i.mx, i.my));
    const f = turn(me.n, me.north, i.face);
    const pace = RULES.walk * (this.globe.wet(me.n) > 0.25 ? RULES.water.me : 1);
    const want = add(mul(f, (i.my / l) * pace), cross(f, me.n), (i.mx / l) * pace);
    me.v = add(me.v, add(want, me.v, -1), 1 - Math.exp(-11 * dt));
    const s = len(me.v);
    if (s > 0.01) me.n = walk(me.n, unit(me.v), (s * dt) / R, [me.v, me.north]);
    for (const o of this.hard) this.pushOut(me, o, o.r + RULES.bodyRadius);
    for (const o of this.globe.burrows) this.pushOut(me, o, o.r + 0.15);
    for (const o of [...this.globe.wrecks, ...this.globe.trees]) this.pushOut(me, o, o.r + RULES.bodyRadius);
    this.shore(me);
    me.north = unit(flat(me.north, me.n));
    me.h = this.globe.stand(me.n);
  }

  /** Не пускает внутрь круга. Возвращает скорость удара */
  private pushOut(e: { n: V; v: V }, o: Spot, r: number): number {
    if (dot(e.n, o.n) < 0.9) return 0;
    const d = this.dist(e.n, o.n);
    if (d >= r) return 0;
    const out = mul(toward(e.n, o.n), -1);
    const hit = -dot(e.v, out);
    if (hit > 0) e.v = add(e.v, out, hit);
    e.n = walk(e.n, out, (r - d) / R, [e.v]);
    return Math.max(0, hit);
  }

  /** Не пускает в лаву: толкает вверх по берегу. Возвращает скорость, с которой туда влетели */
  private shore(e: { n: V; v: V }): number {
    if (this.globe.info.land.liquid !== 'lava') return 0;
    let hit = 0;
    for (let i = 0; i < 6 && this.globe.wet(e.n) > 0.04; i++) {
      const out = unit(this.globe.slope(e.n));
      const s = -dot(e.v, out);
      if (s > 0) {
        hit = Math.max(hit, s);
        e.v = add(e.v, out, s);
      }
      e.n = walk(e.n, out, 0.09 / R, [e.v]);
    }
    return hit;
  }

  flash(): boolean {
    if (this.power < this.flashCost || this.over || this.extra.noFlash) return false;
    this.power = 0;
    this.tally.flash++;
    for (const who of this.heroes) this.shove(who, RULES.flash.radius, RULES.flash.push, RULES.flash.stun);
    this.events.push({ t: 'flash' });
    return true;
  }

  private shove(who: Hero, radius: number, speed: number, stun: number): void {
    for (const m of this.monsters) {
      if (m.state !== 'walk' || this.dist(m.n, who.n) > radius) continue;
      m.v = mul(toward(m.n, who.n), -speed * (m.king ? 0.6 : 1));
      m.stun = stun;
    }
  }

  // ── Луч ──

  /** Освещена ли точка: тот же угол, что рисует фонарь */
  lights(n: V, radius: number, reach: number, who = this.me): boolean {
    const d = this.dist(who.n, n);
    if (d > reach || d < 0.3) return false;
    const dir = toward(who.n, n);
    const a = Math.abs(bearing(who.n, this.dirOf(who), dir));
    if (a > this.half(who) + Math.atan((radius * RULES.beam.touch) / d)) return false;
    // Камень прячет только того, кто ниже него
    const tall = radius < 0.8 ? 1.8 : radius < 1.3 ? 2.9 : 4.2;
    for (const o of this.hard) {
      if (o.h < tall) continue;
      const q = this.dist(who.n, o.n);
      if (q < d - o.r && Math.abs(bearing(who.n, dir, toward(who.n, o.n))) < Math.atan((o.r * 0.8) / q)) return false;
    }
    return true;
  }

  /** Светит ли на точку хоть кто-то */
  private anyLight(n: V, radius: number, reach: number): Hero | null {
    return this.heroes.find((h) => this.lights(n, radius, reach, h)) ?? null;
  }

  // ── Лунатики ──

  /** Состав волны: сначала мелочь, потом крупнее, в последней выходит король */
  private plan(n: number): typeof this.queue {
    const total = Math.round((5 + n * 3 + this.level * RULES.harder.more) * this.stage.many * this.grade.many);
    const ease = n + this.level * 0.45;
    const list: typeof this.queue = [];
    for (let i = 0; i < total; i++) {
      const k = i / total;
      const { crowd, goal } = this.stage;
      if (crowd || goal === 'gold') {
        // Рой - одна мелочь, великаны - без мелочи, а каждый второй в лихорадке золотой
        const gold = goal === 'gold' && i % 2 === 0;
        list.push({ king: false, gold, kind: crowd === 'giants' ? (i % 5 < 3 ? 'large' : 'medium') : !gold && goal === 'gold' && this.rnd() < 0.3 ? 'medium' : 'small' });
        continue;
      }
      const roll = this.rnd() * (0.55 + k * 0.45);
      list.push({ king: false, kind: ease >= 2.8 && roll > 0.93 - Math.min(0.27, ease * 0.04) ? 'large' : ease >= 1.8 && roll > 0.72 - Math.min(0.3, ease * 0.05) ? 'medium' : 'small' });
    }
    if (n % RULES.lastWave === 0) list.push({ kind: 'large', king: true });
    return list;
  }

  private spawn(dt: number): void {
    if (this.over || this.won || this.hold) return;
    if (this.wave > 0 && this.stage.goal !== 'clear' && !this.endless) {
      if (this.stage.goal === 'survive') this.got += dt;
      if (this.got >= this.need) return this.triumph();
      // Пока цель не достигнута, лунатики не кончаются
      if (this.queue.length === 0) this.queue = this.plan(Math.min(3, this.might + Math.floor(this.time / 40)));
    }
    if (this.queue.length === 0 && this.monsters.every((m) => m.state === 'space')) {
      if (this.wave >= this.stage.waves && !this.endless) {
        this.won = true;
        this.events.push({ t: 'win' });
        return;
      }
      if (this.pause <= 0) this.pause = this.wave === 0 ? 0.6 : 3;
      if ((this.pause -= dt) > 0) return;
      this.pause = 0;
      this.wave++;
      this.queue = this.plan(this.might);
      this.spawnIn = 0.5;
      if (this.wave > 1 && this.hearts < this.maxHearts) {
        this.hearts++;
        this.events.push({ t: 'heart' });
      }
      this.events.push({ t: 'wave', n: this.wave, king: this.might % RULES.lastWave === 0 });
      return;
    }
    const field = this.monsters.filter((m) => m.state !== 'space').length;
    if (this.queue.length === 0 || field >= Math.min(18, Math.max(2, Math.round((4 + this.might + Math.floor(this.level / 3)) * this.stage.field * this.grade.field)))) return;
    if (field === 0) this.spawnIn = Math.min(this.spawnIn, 0.4);
    if ((this.spawnIn -= dt) > 0) return;
    this.spawnIn = Math.max(0.75, 2.9 - this.might * 0.25 - this.level * 0.06) * this.stage.pace * this.grade.pace * (0.7 + this.rnd() * 0.6);
    const next = this.queue.shift()!;
    const m = this.add(next.kind, undefined, next.king);
    // Золотой иногда выходит и на обычном уровне
    m.gold = next.gold ?? (next.kind === 'small' && this.might > 1 && this.rnd() < RULES.gold.chance * this.extra.mods.luck);
  }
  /** Цель достигнута: все, кто остался, разом улетают */
  private triumph(): void {
    this.won = true;
    this.queue = [];
    this.crystals = [];
    this.safe = 9;
    this.drop();
    for (const m of [...this.monsters]) {
      if (m.state === 'rise') m.t = 999;
      else if (m.state === 'walk') {
        m.v = mul(toward(m.n, this.me.n), -9);
        this.launch(m);
      }
    }
    this.events.push({ t: 'win' });
  }

  /** Кристаллы лежат поодаль: луч забирает их за пару секунд */
  private stepCrystals(dt: number): void {
    if (this.stage.goal !== 'collect' || this.over || this.won || this.endless || this.wave === 0) return;
    const c = RULES.crystal;
    while (this.crystals.length < Math.min(c.field, this.need - this.got)) this.crystals.push({ id: this.nextId++, n: this.globe.near(this.me.n, c.from, c.to, this.rnd), lit: 0, age: 0 });
    for (const q of this.crystals) {
      let who: Hero | null = null;
      q.age += dt;
      q.lit = Math.max(0, q.lit + ((who = this.anyLight(q.n, 0.9, RULES.beam.reach)) ? (dt / c.hold) * (who.turbo ? 1.6 : 1) : -dt * 0.4));
      if (q.lit < 1) continue;
      this.got++;
      this.score += 300;
      this.dust += 4 * this.extra.mods.coins;
      this.events.push({ t: 'crystal', n: q.n });
    }
    this.crystals = this.crystals.filter((q) => q.lit < 1);
  }
  /** После победы можно играть дальше, пока хватит сил */
  endless = false;

  /** Нора: случайная, но не под ногами и не на другом конце планеты */
  private burrow(): V {
    const free = this.globe.burrows.filter((b) => {
      const d = this.dist(b.n, this.me.n);
      return d > 7.5 && d < 27 && this.monsters.every((m) => m.state !== 'rise' || this.dist(m.burrow, b.n) > 1);
    });
    const list = free.length ? free : this.globe.burrows;
    return list[Math.floor(this.rnd() * list.length)].n;
  }

  add(kind: MonsterKind, species?: number, king = false, at?: V): Monster {
    const q = RULES.monsters[kind];
    const n = { ...(at ?? this.burrow()) };
    const pool = this.pool[kind];
    const m: Monster = {
      id: this.nextId++, kind, king, gold: false, hits: king ? this.kingHits : 1,
      species: species ?? (king ? this.globe.info.king : pool[Math.floor(this.rnd() * pool.length)]),
      n, v: v3(), heading: toward(n, this.me.n), burrow: { ...n },
      radius: (king ? RULES.king.radius : q.radius) * (0.92 + this.rnd() * 0.16), mass: q.mass * (king ? 3 : 1),
      state: 'rise', t: -0.9, riseTime: q.rise, lit: false, charge: 0, angry: 0, stun: 0, h: 0, phase: this.rnd() * 6.28, p: v3(), pv: v3(), spoke: false, jam: 0, detour: 0, way: 1, act: '', actIn: 4, ice: 0, litFor: 0,
    };
    // Аммонит-великан выше всех, даже короля, зато медленный
    if (this.huge(m)) [m.radius, m.mass, m.riseTime] = [m.radius * RULES.huge.size, m.mass * 2.5, m.riseTime * 1.3];
    this.monsters.push(m);
    this.events.push({ t: 'rumble', m });
    return m;
  }

  private huge(m: Monster): boolean {
    return m.kind === 'large' && m.species === 8 && !m.king;
  }

  private stepMonster(m: Monster, dt: number): void {
    const before = m.t;
    m.t += dt;
    m.lit = false;
    const q = RULES.monsters[m.kind];
    if (m.state === 'rise') {
      if (before < 0 && m.t >= 0) this.events.push({ t: 'emerge', m });
      if (m.t >= m.riseTime) [m.state, m.t] = ['walk', 0];
      return;
    }
    if (m.state === 'space') {
      m.pv = add(m.pv, unit(m.pv), RULES.space.gain * dt);
      m.p = add(m.p, m.pv, dt);
      if (m.t >= RULES.space.seconds) this.burst(m, m.p, 'space');
      return;
    }
    if (m.state === 'held') return;
    if (m.state === 'hop') {
      // Королю не хватило: он описывает дугу и падает обратно
      const s = len(m.v);
      m.n = walk(m.n, unit(m.v), (s * dt) / R, [m.v, m.heading]);
      const k = m.t / 2.3;
      m.h = Math.sin(Math.min(1, k) * Math.PI) * 9;
      if (k >= 1) {
        const leap = m.act === 'leap';
        [m.state, m.t, m.h, m.v, m.act, m.actIn] = ['walk', 0, 0, v3(), '', RULES.attack.every];
        m.angry = leap ? 0 : RULES.angry.seconds;
        this.events.push({ t: 'slam', m });
        if (!leap) for (let i = 0; i < 2; i++) this.add('small');
        else if (this.safe === 0 && !this.over && this.dist(m.n, this.nearest(m.n).n) < RULES.attack.leapRadius) this.hurt(this.nearest(m.n), m);
      }
      return;
    }
    if (m.state === 'thrown') {
      this.launch(m);
      return;
    }
    const reach = RULES.beam.reach + RULES.beam.chase * m.charge;
    const lamp = this.over ? null : this.anyLight(m.n, m.radius, reach);
    const foe = lamp ?? this.nearest(m.n);
    const d = this.dist(m.n, foe.n);
    const to = toward(m.n, foe.n);
    const side = cross(to, m.n);
    m.angry = Math.max(0, m.angry - dt);
    m.stun = Math.max(0, m.stun - dt);
    m.lit = !!lamp || (!this.over && this.drones.some((q) => this.dist(q, m.n) < 1.9 + m.radius));
    const away = -dot(m.v, to);
    const height = this.globe.relief(m.n);
    const need = this.escapeSpeed(m, height);
    const was = m.charge;
    m.charge = Math.min(1, Math.max(0, away / need));

    m.litFor = m.lit ? m.litFor + dt : 0;
    m.ice = Math.max(0, m.ice - dt);
    const wet = this.globe.wet(m.n) > 0.25;
    if (this.tricks(m, foe, d, to, dt)) return;
    if (m.act === 'rush') {
      m.v = mul(unit(m.v), RULES.attack.rush);
    } else if (m.lit) {
      const push = this.extra.mods.power * (wet ? RULES.water.flee : 1) * q.flee * (this.huge(m) ? RULES.huge.flee : 1) * (foe.turbo ? RULES.turbo.boost : 1) * (m.king ? 1.15 : 1);
      // Пытается выскользнуть вбок: луч надо держать на нём
      const slip = Math.sin(m.phase + this.time * 1.7) * q.agility * 2.4;
      const across = dot(m.v, side);
      m.v = add(add(m.v, to, -push * dt), side, (slip - across * 2.2) * dt);
      if (m.charge >= 1) {
        this.launch(m);
        return;
      }
    } else {
      if (was > RULES.angry.from && m.charge < was && m.angry === 0 && m.stun === 0) {
        m.angry = RULES.angry.seconds;
        this.events.push({ t: 'angry', m });
      }
      if (m.stun > 0) m.v = mul(m.v, Math.exp(-0.9 * dt));
      else {
        const mad = m.angry > 0 ? RULES.angry.boost : 1;
        const slow = (wet ? RULES.water.them : 1) * (this.globe.thickets.some((o) => dot(o.n, m.n) > 0.99 && this.dist(o.n, m.n) < o.r) ? RULES.thicket : 1);
        const top = (m.act === 'aim' ? 0.1 : 1) * slow * q.speed * (this.huge(m) ? RULES.huge.speed : 1) * mad * (1 + Math.min(0.35, this.might * 0.03) + this.level * RULES.harder.speed) * this.grade.speed * this.extra.speed * (m.gold ? RULES.gold.speed : 1) * (this.over ? 0.3 : 1);
        // Издали заходит сбоку, вблизи бросается прямо
        const curve = d > 4.5 ? Math.sin(m.phase * 3 + this.time * 0.5) * 0.65 * q.agility : 0;
        // Золотой держится поодаль: близко - удирает, далеко - возвращается
        let dir = add(m.gold && d < 11 ? mul(to, -1) : to, side, m.gold ? Math.sin(m.phase * 3 + this.time * 0.6) * 1.2 : curve);
        const b = bearing(foe.n, this.dirOf(foe), toward(foe.n, m.n));
        if (Math.abs(b) < 32 * DEG && d < 13) dir = add(dir, side, (b > 0 ? -1 : 1) * 0.75 * q.agility * (m.angry > 0 ? 0.3 : 1));
        for (const o of [...this.hard, ...this.globe.wrecks, ...this.pits]) {
          const g = this.dist(m.n, o.n) - o.r - m.radius;
          if (g > 3) continue;
          const t = toward(m.n, o.n);
          if (dot(t, dir) > 0) dir = add(dir, cross(t, m.n), (dot(cross(t, m.n), to) > 0 ? 1 : -1) * (1.6 - g * 0.45));
        }
        // Упёрся в камни: идёт вбок, потом снова к астронавту. Каждый раз пробует другую сторону
        m.jam = d > 3 && len(m.v) < top * 0.3 ? m.jam + dt : Math.max(0, m.jam - dt * 2);
        if (m.jam > 0.8) [m.jam, m.detour, m.way] = [0, 1.3 + this.rnd() * 0.9, -m.way];
        if (m.detour > 0) {
          m.detour -= dt;
          dir = add(mul(side, m.way), to, -0.45);
        }
        const want = mul(unit(dir), top);
        const dv = add(want, m.v, -1);
        const l = len(dv);
        const can = (away > 1.5 ? 6 : q.attack * 2 * mad) * dt;
        m.v = l <= can ? want : add(m.v, dv, can / l);
      }
    }
    // Склон: вниз разгоняет, вверх тормозит
    m.v = add(m.v, this.globe.slope(m.n), -3.2 * dt);
    m.v = flat(m.v, m.n);
    const s = len(m.v);
    if (s > 0.02) m.n = walk(m.n, unit(m.v), (s * dt) / R, [m.v, m.heading]);
    if (s > 0.3) {
      const f = unit(m.v);
      m.heading = unit(flat(add(m.heading, f, Math.min(1, dt * 8)), m.n));
    }
    m.h = this.hover(m);
    for (const o of this.hard) {
      if (m.h > o.h) continue; // летуны проносятся над низкими
      const hit = this.pushOut(m, o, o.r + m.radius * 0.8);
      if (hit > 5.5 && !m.king) {
        this.burst(m, this.place(m), 'rock');
        return;
      }
      if (hit > 5.5 && m.act === 'rush') {
        // Таран врезался в скалу: король оглушён
        [m.act, m.actIn, m.stun] = ['', RULES.attack.every, 2.6];
        this.events.push({ t: 'crash', m });
      }
    }
    if (m.h < 1 && this.shore(m) > 3.2 && !m.king) {
      this.burst(m, this.place(m), 'lava');
      return;
    }
    for (const o of this.globe.trees) this.pushOut(m, o, o.r + m.radius * 0.5);
    for (const o of this.globe.wrecks) this.pushOut(m, o, o.r + m.radius * 0.8);
    if (!m.gold && !this.over && this.safe === 0 && d < m.radius * 0.85 + RULES.bodyRadius) this.hurt(foe, m);
  }

  /** Повадки и приёмы. Возвращает true, если шаг на этом закончен */
  private tricks(m: Monster, foe: Hero, d: number, to: V, dt: number): boolean {
    const devil = (m.kind === 'small' && m.species === 8) || (m.kind === 'medium' && m.species === 7);
    // Черти под лучом исчезают в дыму и появляются сбоку, но только раз
    if (devil && !m.king && m.litFor > 0.45 && m.ice === 0 && !m.spoke && this.rnd() < dt * 2.5) {
      m.spoke = true;
      this.events.push({ t: 'blink', m });
      const away = turn(foe.n, toward(foe.n, m.n), (this.rnd() < 0.5 ? -1 : 1) * (0.6 + this.rnd() * 0.6));
      m.n = walk(foe.n, away, Math.max(4, d) / R);
      m.v = v3();
      m.heading = toward(m.n, foe.n);
      this.events.push({ t: 'blink', m });
      return true;
    }
    // Бомбуля от долгого света взрывается и подбрасывает соседей
    if (m.kind === 'small' && m.species === 5 && m.litFor > 1.7) {
      this.burst(m, this.place(m), 'bomb');
      return true;
    }
    if (!m.king || this.over) return false;
    const a = RULES.attack;
    if (m.act === 'rush') {
      if ((m.actIn -= dt) <= 0) [m.act, m.actIn] = ['', a.every];
      return false;
    }
    if (m.charge > 0.45 || m.stun > 0) {
      // Яркий луч сбивает прицел
      if (m.act === 'aim') [m.act, m.actIn] = ['', a.every * 0.6];
      return false;
    }
    if ((m.actIn -= dt) > 0 || d > 17) return false;
    if (m.act === '') {
      [m.act, m.actIn] = ['aim', a.aim];
      this.events.push({ t: 'aim', m });
      return false;
    }
    const kind = [0, 6].includes(m.species) ? 'rush' : [3, 4].includes(m.species) ? 'leap' : 'balls';
    if (kind === 'rush') {
      [m.act, m.actIn, m.v] = ['rush', a.rushSeconds, mul(to, a.rush)];
      this.events.push({ t: 'rush', m });
    } else if (kind === 'leap') {
      [m.state, m.t, m.charge, m.act] = ['hop', 0, 0, 'leap'];
      m.v = mul(to, Math.max(0.5, d / 2.3));
      this.events.push({ t: 'rush', m });
      return true;
    } else {
      [m.act, m.actIn] = ['', a.every];
      const n = m.species === 5 || this.level > 6 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const dir = turn(m.n, to, (i - (n - 1) / 2) * 0.42);
        this.balls.push({ id: this.nextId++, n: walk(m.n, dir, m.radius / R), v: mul(dir, a.ball), burn: 0, age: 0 });
      }
      this.events.push({ t: 'ball', n: m.n });
    }
    return false;
  }

  /** Летуны парят, прыгуны скачут */
  private hover(m: Monster): number {
    if (m.kind === 'small' && m.species === 4) return 1.2 + Math.sin(this.time * 3 + m.phase) * 0.25;
    if (m.kind === 'medium' && m.species === 4) return 0.8 + Math.sin(this.time * 2 + m.phase) * 0.2;
    if (m.kind === 'large' && m.species === 4) return 1.3 + Math.sin(this.time * 1.6 + m.phase) * 0.2;
    if (m.kind === 'small' && m.species === 3) return Math.abs(Math.sin(this.time * 4.2 + m.phase)) * 1.1;
    return 0;
  }

  escapeSpeed(m: Monster, height = this.globe.relief(m.n)): number {
    return RULES.escape[m.kind] * (1 - RULES.hillHelp * height);
  }

  /** Место в пространстве: центр тела */
  place(e: { n: V; h: number; radius?: number }): V {
    return mul(e.n, R + this.globe.stand(e.n) + e.h + (e.radius ?? 0.5));
  }

  /** Лунатик оторвался от планеты и летит по прямой */
  private launch(m: Monster): void {
    if (m.king && m.hits > 1) {
      m.hits--;
      [m.state, m.t, m.charge] = ['hop', 0, 0];
      m.v = mul(unit(m.v), 7);
      this.events.push({ t: 'escape', m });
      return;
    }
    m.p = this.place(m);
    m.pv = add(m.v, m.n, 1.6);
    [m.state, m.t, m.charge] = ['space', 0, 1];
    this.launched++;
    // Студень, улетая, оставляет две капельки
    if (m.kind === 'medium' && m.species === 6)
      for (const k of [-1, 1]) {
        const c = this.add('small', 7, false, walk(m.n, cross(m.heading, m.n), (k * 0.8) / R));
        [c.state, c.t, c.stun] = ['walk', 0, 0.6];
      }
    this.events.push({ t: 'launch', m });
  }

  /** Лопается в точке at; крупные разлетаются слизью, которая падает обратно на планету */
  private burst(m: Monster, at: V, why: Extract<Event, { t: 'pop' }>['why']): void {
    if (m.t >= 900) return;
    m.t = 999;
    if (this.held === m) this.held = null;
    this.kills++;
    this.combo++;
    this.comboLeft = RULES.comboSeconds;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    const q = RULES.monsters[m.kind];
    const score = (m.king ? RULES.king.score : q.score) * (m.gold ? RULES.gold.score : 1) * (why === 'space' ? 2 : 1) * Math.min(this.combo, RULES.comboMax);
    this.score += score;
    if (m.gold && this.stage.goal === 'gold') this.got++;
    this.dust += (m.gold ? (this.stage.goal === 'gold' ? 7 : 25) : m.king ? 40 : { small: 1, medium: 2, large: 4 }[m.kind]) * this.extra.mods.coins;
    if (m.gold) this.tally.gold++;
    if (m.king) this.tally.kings++;
    if (why === 'stone' || why === 'barrel') this.tally.thrown++;
    this.power = Math.min(this.flashCost, this.power + q.charge);
    this.events.push({ t: 'pop', m, at, why, score, combo: this.combo });
    if (m.kind === 'small' && m.species === 5 && why !== 'space') {
      this.events.push({ t: 'bomb', m });
      this.blast(m.n, 3.6 * this.extra.mods.chain, m);
    }
    for (let i = 0; i < RULES.chunks[m.kind] * (m.king ? 2 : 1); i++) {
      const r = () => this.rnd() * 2 - 1;
      const v = v3(r() * 7, r() * 7, r() * 7);
      this.chunks.push({ p: { ...at }, v: why === 'space' ? add(v, m.pv, 0.12) : add(v, unit(at), 7), size: 0.32 + this.rnd() * (m.kind === 'large' ? 0.45 : 0.2), from: m });
    }
  }

  /** Удар камнем, взрывом: король теряет корону не сразу */
  private strike(m: Monster, why: 'stone' | 'barrel'): void {
    if (m.king && m.hits > 1) {
      m.hits--;
      [m.state, m.t, m.charge] = ['hop', 0, 0];
      m.v = mul(toward(m.n, this.me.n), -6);
      this.events.push({ t: 'escape', m });
    } else this.burst(m, this.place(m), why);
  }

  private hurt(who: Hero, m?: Monster): void {
    this.safe = 2.4;
    this.shove(who, 8, 7.5, 1.1);
    if (m) m.stun = 1.4;
    if (who === this.me) this.drop();
    if (this.extra.immortal) return;
    if (this.shields > 0) {
      this.shields--;
      this.events.push({ t: 'shield' });
      return;
    }
    this.hearts--;
    this.hurts++;
    this.combo = 0;
    this.events.push({ t: 'hurt' });
    if (this.hearts <= 0) {
      this.over = true;
      this.events.push({ t: 'over' });
    }
  }

  private collide(): void {
    const list = this.monsters.filter((m) => m.state === 'walk');
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        const r = a.radius + b.radius;
        if (dot(a.n, b.n) < 0.96) continue;
        const d = this.dist(a.n, b.n);
        if (d >= r) continue;
        const t = toward(a.n, b.n);
        const k = b.mass / (a.mass + b.mass);
        const rel = dot(add(a.v, b.v, -1), t);
        if (rel > 0) {
          a.v = add(a.v, t, -rel * k * 1.2);
          b.v = add(b.v, t, rel * (1 - k) * 1.2);
        }
        const fix = ((r - d) * 0.4) / R;
        a.n = walk(a.n, mul(t, -1), fix * k, [a.v, a.heading]);
        b.n = walk(b.n, toward(b.n, a.n), -fix * (1 - k), [b.v, b.heading]);
      }
  }

  // ── Камни и бочки ──

  private addThing(kind: Thing['kind'], from: number, to: number, h: number): void {
    this.things.push({ id: this.nextId++, kind, n: this.globe.near(this.me.n, from, to, this.rnd), v: v3(), h, vh: 0, hp: RULES.stone.hp, held: false, flying: false, path: 0, spin: 0, hitAt: new Map() });
  }

  private findTarget(): void {
    this.target = null;
    if (this.held || this.over) return;
    let best = 99;
    const dir = this.aimDir;
    const test = (o: Thing | Monster, r: number) => {
      const d = this.dist(o.n, this.me.n) - r;
      const a = Math.abs(bearing(this.me.n, dir, toward(this.me.n, o.n)));
      if (d > RULES.grab.reach || (a > RULES.grab.cone * DEG && d > 0.9)) return;
      if (d + a < best) [best, this.target] = [d + a, o];
    };
    for (const o of this.things) if (o.h < 2) test(o, 0.6);
    for (const m of this.monsters) if (m.kind === 'small' && m.state === 'walk') test(m, m.radius);
  }

  /** Правая кнопка: первый раз хватает, второй бросает */
  grab(): boolean {
    if (this.over) return false;
    if (this.held) return this.toss();
    const o = this.target;
    if (!o) return false;
    this.held = o;
    this.heldFor = 0;
    if ('hp' in o) {
      Object.assign(o, { held: true, flying: false, v: v3(), path: 0 });
      this.events.push({ t: 'grabThing', o });
    } else {
      o.state = 'held';
      this.events.push({ t: 'grab', m: o });
    }
    return true;
  }

  private toss(): boolean {
    const o = this.held!;
    this.held = null;
    const v = add(mul(flat(this.aimDir, o.n), RULES.grab.throwSpeed), this.me.v, 0.5);
    if ('hp' in o) {
      Object.assign(o, { held: false, flying: true, v, h: 1.1, vh: 1.5, path: 0 });
      o.hitAt.clear();
      this.events.push({ t: 'throwThing', o });
    } else {
      o.v = mul(v, 0.62);
      o.h = 1.2;
      o.state = 'thrown';
      this.events.push({ t: 'throw', m: o });
    }
    return true;
  }

  /** Роняет то, что в руках */
  private drop(): void {
    const o = this.held;
    this.held = null;
    if (!o) return;
    if ('hp' in o) o.held = false;
    else [o.state, o.h, o.stun, o.t] = ['walk', 0, 0.3, 0];
  }

  private stepThings(dt: number): void {
    if (this.held) {
      const o = this.held;
      const dir = this.aimDir;
      o.n = walk(this.me.n, dir, RULES.grab.hold / R);
      o.h = 0.2;
      o.v = v3();
      this.heldFor += dt;
      if (!('hp' in o)) {
        o.heading = mul(toward(o.n, this.me.n), 1);
        // Мелкий лунатик вырывается
        if (this.heldFor > RULES.grab.smallSeconds) this.drop();
      }
    }
    for (const o of this.things) {
      if (o.held) continue;
      const s = len(o.v);
      if (s > 0.05) {
        o.n = walk(o.n, unit(o.v), (s * dt) / R, [o.v]);
        o.path += s * dt;
        o.spin += s * dt * 1.4;
        o.v = mul(o.v, Math.exp(-(o.flying ? RULES.stone.drag : 2.4) * dt));
      } else o.v = v3();
      // Быстрый камень планета удержать у земли не успевает: он летит вокруг неё
      const aloft = o.flying && s > 8;
      o.vh -= (aloft ? Math.max(-2, (o.h - 1.1) * 6 + o.vh * 3) : 16) * dt;
      o.h += o.vh * dt;
      if (o.h <= 0) {
        if (o.vh < -4) this.events.push({ t: 'land', o });
        o.h = 0;
        o.vh = 0;
        if (o.flying && o.kind === 'barrel') {
          this.boom(o);
          continue;
        }
        o.flying = false;
      }
      for (const r of this.hard) {
        if (o.h > r.h) continue;
        const v = { ...o.v };
        const hit = this.pushOut(o, r, r.r + 0.6);
        if (hit > 5 && o.kind === 'barrel') {
          this.boom(o);
          break;
        }
        if (hit > 5) {
          o.v = add(o.v, toward(o.n, r.n), -Math.min(hit, len(v)) * 0.6);
          this.crack(o, 1);
          break;
        }
      }
      if (o.hp <= 0) continue;
      if (s > RULES.stone.hit && o.h < 3)
        for (const m of this.monsters) {
          if (m.state !== 'walk' || (o.hitAt.get(m.id) ?? -9) > this.time - 1) continue;
          if (this.dist(o.n, m.n) > m.radius + 0.6) continue;
          o.hitAt.set(m.id, this.time);
          if (o.kind === 'barrel') {
            this.boom(o);
            break;
          }
          this.strike(m, 'stone');
          this.crack(o, m.kind === 'large' ? RULES.stone.big : 1);
          if (o.hp <= 0) break;
        }
      // Облетел всю планету и вернулся прямо в руки
      if (o.hp > 0 && o.flying && o.path > 95 && !this.held && this.dist(o.n, this.me.n) < 2.4) {
        Object.assign(o, { held: true, flying: false, v: v3(), path: 0 });
        this.held = o;
        this.heldFor = 0;
        this.score += 1500;
        this.events.push({ t: 'orbit', o });
      }
    }
    this.things = this.things.filter((o) => o.hp > 0);
    for (const b of this.back)
      if ((b.in -= dt) <= 0) {
        this.addThing(b.kind, 6, 15, 16);
        this.events.push({ t: 'drop', o: this.things[this.things.length - 1] });
      }
    this.back.splice(0, this.back.length, ...this.back.filter((b) => b.in > 0));
  }

  /** Камень теряет прочность, трескается и наконец разваливается */
  private crack(o: Thing, cost: number): void {
    o.hp -= cost;
    o.v = mul(o.v, RULES.stone.slow);
    this.events.push({ t: o.hp > 0 ? 'crack' : 'break', o });
    if (o.hp <= 0) this.back.push({ kind: o.kind, in: RULES.stone.respawn });
  }

  boom(o: Thing): void {
    if (o.hp <= 0) return;
    o.hp = 0;
    this.tally.boom++;
    const reach = RULES.barrel.radius * this.extra.mods.chain;
    this.back.push({ kind: 'barrel', in: RULES.stone.respawn });
    this.events.push({ t: 'boom', o });
    this.blast(o.n, reach);
    for (const q of this.things) if (q !== o && q.kind === 'barrel' && !q.held && this.dist(q.n, o.n) < reach) this.boom(q);
  }

  /** Взрыв подбрасывает: все, кто рядом, улетают с планеты */
  private blast(n: V, radius: number, but?: Monster): void {
    for (const m of [...this.monsters]) {
      if (m === but || m.state !== 'walk' || this.dist(m.n, n) > radius + m.radius * 0.5) continue;
      if (m.king) this.strike(m, 'barrel');
      else {
        m.v = add(mul(toward(m.n, n), -9), m.n, 9);
        this.launch(m);
      }
    }
  }

  // ── Комья королей ──

  private stepBalls(dt: number): void {
    const a = RULES.attack;
    for (const b of this.balls) {
      b.age += dt;
      const who = this.nearest(b.n);
      const lamp = this.anyLight(b.n, 0.6, RULES.beam.reach);
      // Чуть доворачивает за астронавтом
      const s = a.ball;
      b.v = mul(unit(add(b.v, toward(b.n, who.n), dt * 3.2)), s);
      b.n = walk(b.n, unit(b.v), (s * dt) / R, [b.v]);
      b.burn = lamp ? b.burn + dt * (lamp.turbo ? 2 : 1) : Math.max(0, b.burn - dt);
      const wall = this.hard.some((o) => o.h > 1.4 && dot(o.n, b.n) > 0.97 && this.dist(o.n, b.n) < o.r);
      if (b.burn > a.burn || b.age > a.ballSeconds || wall) {
        if (b.burn > a.burn) this.tally.burned++;
        b.age = 99;
        this.events.push({ t: 'fizz', n: b.n });
      } else if (this.dist(b.n, who.n) < 1.1 && this.safe === 0 && !this.over) {
        b.age = 99;
        this.events.push({ t: 'smack', n: b.n });
        this.hurt(who);
      }
    }
    this.balls = this.balls.filter((b) => b.age < 90);
  }

  // ── Стихии ──

  private stepDangers(dt: number): void {
    const h = RULES.hazard;
    if ((this.wave > 1 || (this.wave > 0 && this.stage.goal !== 'clear')) && !this.over && !this.won && (this.hazardIn -= dt * this.extra.hazards) <= 0) {
      this.hazardIn = h.every[0] + this.rnd() * (h.every[1] - h.every[0]);
      const list = this.globe.info.hazards;
      this.rouse(list[this.hazardNo++ % list.length]);
    }
    for (const d of this.dangers) {
      if (d.warn > 0) {
        if ((d.warn -= dt) > 0) continue;
        if (d.kind === 'strike') {
          d.left = 0;
          this.events.push({ t: 'strike', d });
          this.blast(d.n, h.strikeRadius);
        } else this.events.push({ t: d.kind === 'geyser' ? 'geyser' : d.kind === 'quake' ? 'quake' : 'twister', d });
        if (d.kind === 'quake')
          for (const m of this.monsters) if (m.state === 'walk') [m.stun, m.v] = [m.king ? 0.8 : 1.9, mul(m.v, 0.2)];
        continue;
      }
      d.left -= dt;
      if (d.kind === 'geyser') {
        for (const m of this.monsters) if (m.state === 'walk' && !m.king && this.dist(m.n, d.n) < h.geyserRadius) {
          m.v = add(mul(m.v, 0.4), m.n, 9);
          this.launch(m);
        }
      } else if (d.kind === 'twister' || d.kind === 'blizzard') {
        const s = len(d.v);
        const c = turn(d.n, unit(d.v), Math.sin(this.time * 1.3) * dt * 1.6);
        d.v = mul(c, s);
        d.n = walk(d.n, c, (s * dt) / R, [d.v]);
        for (const m of this.monsters) {
          if (m.state !== 'walk' || this.dist(m.n, d.n) > 2.4 + m.radius * 0.4 || m.ice > 0) continue;
          if (d.kind === 'blizzard') {
            [m.ice, m.stun, m.v] = [h.freeze, m.king ? 1 : h.freeze, v3()];
            this.events.push({ t: 'freeze', m });
          } else if (!m.king) {
            m.v = add(mul(d.v, 0.6), m.n, 9);
            this.launch(m);
          }
        }
      }
    }
    this.dangers = this.dangers.filter((d) => d.warn > 0 || d.left > 0);
  }

  /** Начинает стихию. Место - рядом с лунатиками, но не на астронавте */
  rouse(kind: Hazard): void {
    const h = RULES.hazard;
    const foes = this.monsters.filter((m) => m.state === 'walk' && this.dist(m.n, this.me.n) < 18);
    const spot = () => (foes.length && this.rnd() < 0.7 ? foes[Math.floor(this.rnd() * foes.length)].n : this.globe.near(this.me.n, 5, 13, this.rnd));
    const put = (n: V, warn: number, left: number, v = v3()) => this.dangers.push({ kind, n: { ...n }, v, warn, left });
    if (kind === 'strike') for (let i = 0; i < h.strikes; i++) put(spot(), h.strikeWarn + i * 0.55, 0.1);
    else if (kind === 'geyser') for (let i = 0; i < 3; i++) put(this.globe.near(this.me.n, 4.5, 12, this.rnd), h.geyserWarn + i * 0.4, h.geyserBlow);
    else if (kind === 'quake') put(this.me.n, 1.4, 1.6);
    else {
      const n = this.globe.near(this.me.n, 9, 13, this.rnd);
      put(n, 0.8, h.twister, mul(turn(n, toward(n, this.me.n), 0.5), 4.2));
    }
    this.events.push({ t: 'warn', d: this.dangers[this.dangers.length - 1] });
  }

  // ── Слизевый дождь ──

  private stepChunks(dt: number): void {
    for (const c of this.chunks) {
      c.v = add(c.v, unit(c.p), -RULES.chunks.gravity * dt);
      c.p = add(c.p, c.v, dt);
      const n = unit(c.p);
      if (len(c.p) > R + this.globe.stand(n)) continue;
      this.events.push({ t: 'splat', at: n, size: c.size, m: c.from });
      for (const m of this.monsters)
        if (m.kind === 'small' && m.state === 'walk' && m !== c.from && this.dist(m.n, n) < m.radius + c.size + 0.5) this.burst(m, this.place(m), 'chunk');
      c.size = 0;
    }
    this.chunks = this.chunks.filter((c) => c.size > 0);
  }
}
