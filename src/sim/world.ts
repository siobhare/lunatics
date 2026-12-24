import { CONFIG, type MonsterKind } from '../config';
import { type Hill, type LevelParams, type Mods, noMods, type Perk, PERKS } from '../levels';
import { clamp, DEG, makeRandom, wrapAngle } from './math';
import { createMonster, type Monster, TRAITS } from './monster';
import { craterExit, createCraters, Spawner } from './spawner';

/** Ближе к середине норы человек не подходит */
const HOLE = 1.75;

/** Ширина зайчика у стены и как он расходится */
export const MIRROR_WIDTH = 0.7;
export const MIRROR_SPREAD = 0.09;

export const STEP = 1 / CONFIG.physics.stepsPerSecond;

export type AllyKind = 'fire' | 'gas' | 'hammer';
export interface Ally {
  id: number;
  kind: AllyKind;
  x: number;
  z: number;
  /** Высота: прилетает и улетает на ранце */
  y: number;
  heading: number;
  left: number;
  clock: number;
  walking: number;
  /** Огонь идёт прямо сейчас */
  active: boolean;
}
export interface Cloud {
  x: number;
  z: number;
  left: number;
}
/** Трещина: прямая с зигзагом на расстоянии off от человека */
export interface Quake {
  angle: number;
  off: number;
  warn: number;
  left: number;
}
export interface Geyser {
  x: number;
  z: number;
  warn: number;
  left: number;
}
export interface Pool {
  x: number;
  z: number;
  left: number;
}
export interface River {
  angle: number;
  left: number;
  reach: number;
}
/** Точка трещины: s - вдоль неё, от -15 до 15 */
export function crackPoint(q: Quake, s: number): { x: number; z: number } {
  const o = q.off + Math.sin(s * 1.9 + q.angle * 7) * 0.45 + Math.sin(s * 0.7) * 0.6;
  const c = Math.cos(q.angle);
  const n = Math.sin(q.angle);
  return { x: c * o - n * s, z: n * o + c * s };
}

export interface Meteor {
  kind?: string;
  x: number;
  z: number;
  /** Сколько секунд до удара */
  left: number;
}

export type BonusKind = 'wide' | 'back' | 'frost' | 'shield' | 'ally';
export interface Bonus {
  kind: BonusKind;
  x: number;
  z: number;
  left: number;
  /** 0..1 - насколько собран лучом */
  hold: number;
}
/** Летящий кусок слизи */
export interface Chunk {
  x: number;
  z: number;
  vx: number;
  vz: number;
  size: number;
  left: number;
  /** Скольких ещё пробьёт */
  pierce: number;
  /** Кусок большого монстра: крупный и заметный */
  heavy: boolean;
  from: Monster;
}
export interface Twister {
  /** Ледяной: не швыряет, а замораживает */
  ice?: boolean;
  x: number;
  z: number;
  angle: number;
  left: number;
}

/** Бочка или камень */
export interface Prop {
  id: number;
  kind: 'barrel' | 'rock';
  x: number;
  z: number;
  vx: number;
  vz: number;
  y: number;
  radius: number;
  spin: number;
  held: boolean;
  /** Нагрев лучом: только с карточкой «Бочки с вареньем» */
  heat?: number;
}
/** Снаряд короля: ком, ударная волна или глыба. Всё это гасится лучом */
export interface Ball {
  kind: 'ball' | 'wave' | 'shard';
  radius: number;
  burn: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heat: number;
  from: Monster;
}
/** Кристалл для заданий «собери» */
export interface Crystal {
  x: number;
  z: number;
  hold: number;
}

/** Тот, кто ходит по полю: место, скорость и куда хочет идти (вектор длиной до 1) */
export interface Walker {
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  walkX: number;
  walkZ: number;
}
const walker = (x: number): Walker => ({ x, z: 0, prevX: x, prevZ: 0, vx: 0, vz: 0, walkX: 0, walkZ: 0 });

/** Второй игрок со своим фонарём */
export interface Lamp extends Walker {
  aim: number;
  prevAim: number;
  targetAim: number;
  turbo: boolean;
  wantTurbo: boolean;
}

export type GameEvent =
  | { type: 'kingMove' | 'kingStop' | 'double' | 'fakeGone' | 'smash' | 'hill' | 'squash'; monster: Monster }
  | { type: 'ally' | 'allyLeave' | 'slam'; ally: Ally }
  | { type: 'sneeze' | 'toss' | 'freeze' | 'fell' | 'shatter'; monster: Monster }
  | { type: 'gas'; cloud: Cloud }
  | { type: 'quake'; quake: Quake }
  | { type: 'geyser'; geyser: Geyser }
  | { type: 'volcano'; river: River }
  | { type: 'jump' | 'land' | 'bounce' | 'dig' | 'undig' | 'split'; monster: Monster }
  | { type: 'blink'; monster: Monster; x: number; z: number }
  | { type: 'ballThrow' | 'ballBurn'; ball: Ball }
  | { type: 'boom'; x: number; z: number; radius: number }
  | { type: 'crystal'; crystal: Crystal }
  | { type: 'grab' | 'throw' }
  | { type: 'cards'; perks: Perk[] }
  | { type: 'king'; monster: Monster }
  | { type: 'crack'; monster: Monster }
  | { type: 'shield'; x: number; z: number }
  | { type: 'laser' }
  | { type: 'splash'; chunk: Chunk }
  | { type: 'twister'; twister: Twister }
  | { type: 'bonusDrop' | 'bonus'; bonus: Bonus }
  | { type: 'emerge'; monster: Monster }
  | { type: 'pop'; monster: Monster; speed: number; nx: number; nz: number; score: number; combo: number }
  | { type: 'bump'; monster: Monster; speed: number }
  | { type: 'scare'; monster: Monster }
  | { type: 'leave'; monster: Monster }
  | { type: 'flash' }
  | { type: 'meteorWarn'; meteor: Meteor }
  | { type: 'meteorHit'; meteor: Meteor }
  | { type: 'win' }
  | { type: 'lose'; monster: Monster };

export interface WorldOptions {
  seed?: number;
  mods?: Mods;
  /** Монстры стоят на месте и только реагируют на свет (сцена в главном меню) */
  frozen?: boolean;
  /** Второй астронавт с фонарём */
  duo?: boolean;
  /** Касание человека не заканчивает игру (проверка FPS и часть тестов) */
  invulnerable?: boolean;
}

/** Правила без поблажек и хитростей: для тестов, меню и проверки FPS */
export const NEUTRAL: LevelParams = {
  name: '',
  planet: 'moon',
  goal: 'clear',
  pool: { small: [0, 1, 2], medium: [0, 1, 2], large: [0, 1, 2] },
  amount: 0,
  twist: '',
  props: 0,
  counts: { small: 0, medium: 0, large: 0 },
  maxOnField: 0,
  spawnIntervalStart: 1,
  spawnIntervalEnd: 1,
  beamHalfAngle: 7.5,
  attackScale: 1,
  popScale: 1,
  cunning: 0,
  meteorInterval: 0,
  hazards: ['meteor'],
  allies: 0,
  kingHits: 0,
  kingSpecies: 0,
};

const ORDER: MonsterKind[] = ['small', 'medium', 'large'];

/**
 * Вся игровая логика и физика. Не знает ни о рендере, ни о браузере,
 * поэтому одинаково работает в игре и в автоматических тестах.
 */
export class World {
  readonly monsters: Monster[] = [];
  readonly meteors: Meteor[] = [];
  readonly bonuses: Bonus[] = [];
  readonly chunks: Chunk[] = [];
  readonly twisters: Twister[] = [];
  king: Monster | null = null;
  readonly props: Prop[] = [];
  readonly crystals: Crystal[] = [];
  readonly balls: Ball[] = [];
  readonly allies: Ally[] = [];
  readonly clouds: Cloud[] = [];
  readonly geysers: Geyser[] = [];
  readonly pools: Pool[] = [];
  quake: Quake | null = null;
  river: River | null = null;
  private alliesLeft = 0;
  private allyTimer = CONFIG.allies.firstDelay;
  private allyKinds: AllyKind[] = [];
  private rescued = false;
  readonly drones: { angle: number; x: number; z: number }[] = [];
  readonly mods: Mods;
  collected = 0;
  /** Звёздная пыль за уровень */
  dust = 0;
  /** Батарейка 0..1, перегрев и нажата ли кнопка турбо */
  battery = 1;
  overheat = false;
  wantTurbo = false;
  turbo = false;
  /** Куда тянет перчатка-магнит и что в ней */
  readonly hand = { x: 0, z: 0 };
  grabbed: Prop | Monster | null = null;
  shields = 0;
  xp = 0;
  cardsTaken = 0;
  hitsTaken = 0;
  private propTimer = 1;
  private ballTimer = 4;
  private kingTimer = 70;
  private kingsSeen = 0;
  /** Сколько чего случилось за уровень: для наград */
  readonly tally = { thrown: 0, boom: 0, laser: 0, flash: 0, burned: 0, gold: 0 };
  private crystalTimer = 2;
  /** Сколько секунд ещё действуют бонусы */
  wideLeft = 0;
  backLeft = 0;
  frostLeft = 0;
  laserLeft = 0;
  private sinceBonus = 0;
  readonly craters = createCraters();
  readonly hills: readonly Hill[];
  readonly radius = CONFIG.arena.radius;
  /** Половина угла луча на этом уровне, радианы */
  readonly beamHalfAngle: number;

  status: 'playing' | 'won' | 'lost' = 'playing';
  time = 0;
  popped = 0;
  score = 0;
  /** Длина текущей серии и сколько секунд она ещё продержится */
  combo = 0;
  comboLeft = 0;
  bestCombo = 0;
  /** Заряд вспышки, от 0 до CONFIG.flash.cost */
  charge = CONFIG.flash.cost;

  /** Куда смотрит человек и куда он хочет смотреть (угол на курсор) */
  aim = -Math.PI / 2;
  prevAim = this.aim;
  targetAim = this.aim;

  private readonly spawner: Spawner | null;
  private readonly random: () => number;
  invulnerable: boolean;
  /** Обучение: новые лунатики пока не вылезают */
  hold = false;
  /** Второй игрок, если играют вдвоём */
  readonly p2: Lamp | null;
  /** Первый игрок */
  readonly me: Walker;
  private sinceComet = 0;
  private doubleTimer = 3;
  private readonly frozen: boolean;
  private readonly rules: LevelParams;
  private events: GameEvent[] = [];
  private nextId = 1;
  private meteorTimer: number;
  private goldTimer = CONFIG.gold.firstDelay;

  constructor(level: LevelParams | null, options: WorldOptions = {}) {
    this.spawner = level ? new Spawner(level) : null;
    this.rules = level ?? NEUTRAL;
    this.hills = this.rules.hills ?? [];
    this.beamHalfAngle = this.rules.beamHalfAngle * DEG;
    this.random = makeRandom(options.seed ?? 1);
    this.invulnerable = options.invulnerable ?? false;
    this.frozen = options.frozen ?? false;
    this.meteorTimer = this.rules.meteorInterval;
    this.mods = options.mods ?? noMods();
    this.p2 = options.duo ? { ...walker(CONFIG.duo.offset), aim: Math.PI / 2, prevAim: Math.PI / 2, targetAim: Math.PI / 2, turbo: false, wantTurbo: false } : null;
    this.me = walker(options.duo ? -CONFIG.duo.offset : 0);
    this.shields = this.mods.shields + (level ? (level.hearts ?? CONFIG.human.hearts) - 1 : 0);
    if (this.rules.goal === 'gold') this.goldTimer = 2;
    this.alliesLeft = this.rules.allies;
    if (this.rules.attackScale < 0.57 && level) this.allyTimer = 15;
    for (let i = 0; i < this.rules.props; i++) this.addProp();
  }

  get total(): number {
    return this.spawner?.total ?? this.monsters.length + this.popped;
  }

  /** Сколько монстров ещё надо уничтожить: и на площадке, и тех, кто не вылез */
  get remaining(): number {
    return this.total - this.popped;
  }

  get flashReady(): boolean {
    return this.charge >= this.flashCost;
  }

  get flashCost(): number {
    return CONFIG.flash.cost * this.mods.flash;
  }

  get goal(): LevelParams['goal'] {
    return this.rules.goal;
  }

  get amount(): number {
    return this.rules.amount;
  }

  get cardCost(): number {
    return CONFIG.cards.first + CONFIG.cards.step * this.cardsTaken;
  }


  /** Половина угла луча с учётом бонуса */
  get halfAngle(): number {
    return this.halfAngleOf(this.turbo);
  }

  halfAngleOf(turbo: boolean): number {
    return this.beamHalfAngle * this.mods.beam * (this.wideLeft > 0 ? CONFIG.bonus.wideScale : 1) * (turbo ? CONFIG.turbo.narrow : 1);
  }

  /** Забрать накопленные события (для эффектов, звуков и экранов) */
  takeEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  addMonster(kind: MonsterKind, x: number, z: number, emerged = false): Monster {
    const m = createMonster(this.nextId++, kind, x, z, this.random, {
      attackScale: this.rules.attackScale * this.mods.slow,
      popScale: this.rules.popScale * this.mods.pop,
      cunning: this.rules.cunning,
    });
    const pool = this.rules.pool[kind];
    m.species = pool[Math.floor(this.random() * pool.length)];
    m.trait = TRAITS[kind][m.species];
    if (emerged) m.emergeLeft = 0;
    this.monsters.push(m);
    return m;
  }

  /** Вспышка: ослепляет всех сразу. Возвращает false, если заряда не хватает */
  flash(): boolean {
    if (this.status !== 'playing' || !this.flashReady) return false;
    this.charge = 0;
    this.tally.flash++;
    for (const m of this.monsters) if (m.emergeLeft === 0) m.dazzle = CONFIG.flash.duration;
    this.events.push({ type: 'flash' });
    return true;
  }

  get players(): Walker[] {
    return this.p2 ? [this.me, this.p2] : [this.me];
  }

  /** Ближайший к точке игрок */
  nearest(x: number, z: number): Walker {
    const q = this.p2;
    return q && Math.hypot(q.x - x, q.z - z) < Math.hypot(this.me.x - x, this.me.z - z) ? q : this.me;
  }

  /** Закрывает ли гора точку от фонаря игрока */
  private shaded(who: Walker, x: number, z: number): boolean {
    const dx = x - who.x;
    const dz = z - who.z;
    const d = Math.hypot(dx, dz) || 1;
    return this.hills.some((h) => {
      const hx = h.x - who.x;
      const hz = h.z - who.z;
      const along = (hx * dx + hz * dz) / d;
      return along > 0 && along < d && Math.abs(hx * dz - hz * dx) / d < h.radius * CONFIG.hills.shade;
    });
  }

  /** Ничего не должно появиться внутри горы */
  private clear<T extends { x: number; z: number }>(o: T, pad: number): T {
    for (const h of this.hills) {
      const d = Math.hypot(o.x - h.x, o.z - h.z) || 0.01;
      const min = h.radius + pad;
      if (d >= min) continue;
      o.x = h.x + ((o.x - h.x) / d) * min;
      o.z = h.z + ((o.z - h.z) / d) * min;
    }
    return o;
  }

  /** Попадает ли круг в конус луча. Другие монстры луч не загораживают, а горы загораживают. y - высота цели */
  isInBeam(x: number, z: number, radius: number, y = 0): boolean {
    return this.litBy(x, z, radius, y) !== null;
  }

  /** Чей фонарь светит на точку */
  private litBy(x: number, z: number, radius: number, y = 0): Walker | null {
    const reach = radius * CONFIG.beam.touchRatio;
    const { me, p2 } = this;
    const high = y > 1.4;
    if (this.inCone(x - me.x, z - me.z, reach, this.aim, this.halfAngle, this.backLeft > 0) && (high || !this.shaded(me, x, z))) return me;
    if (p2 && this.inCone(x - p2.x, z - p2.z, reach, p2.aim, this.halfAngleOf(p2.turbo), false) && (high || !this.shaded(p2, x, z))) return p2;
    const glint =
      this.mods.mirror > 0 &&
      this.mirrors().some((r) => {
        const qx = x - r.x;
        const qz = z - r.z;
        const along = qx * r.dx + qz * r.dz;
        return along > 0 && along < CONFIG.tricks.mirrorReach && Math.abs(qx * r.dz - qz * r.dx) < MIRROR_WIDTH + along * MIRROR_SPREAD + reach;
      });
    return glint ? me : null;
  }

  private inCone(x: number, z: number, reach: number, aim: number, half: number, back: boolean): boolean {
    const dist = Math.hypot(x, z);
    if (dist <= reach) return true;
    const off = Math.abs(wrapAngle(Math.atan2(z, x) - aim));
    const limit = half + Math.asin(reach / dist);
    return off <= limit || (back && Math.PI - off <= limit);
  }

  /** Карточка «Зеркало»: два зайчика от точки, где луч упёрся в стену */
  mirrors(aim = this.aim): { x: number; z: number; dx: number; dz: number }[] {
    // Где луч из точки, где стоит игрок, встречает круглую стену
    const [c, s] = [Math.cos(aim), Math.sin(aim)];
    const b = this.me.x * c + this.me.z * s;
    const t = -b + Math.sqrt(Math.max(0, b * b + this.radius ** 2 - this.me.x ** 2 - this.me.z ** 2));
    const x = this.me.x + c * t;
    const z = this.me.z + s * t;
    if (this.shaded(this.me, x, z)) return []; // луч упёрся в гору
    const inward = Math.atan2(-z, -x);
    return [-1, 1].map((k) => {
      const a = inward + k * CONFIG.tricks.mirrorAngle * DEG;
      return { x, z, dx: Math.cos(a), dz: Math.sin(a) };
    });
  }

  /** Один шаг физики */
  step(dt = STEP): void {
    if (this.status !== 'playing') return;
    this.time += dt;
    this.turnHuman(dt);
    for (const p of this.players) this.walk(p, dt);
    this.spawn(dt);
    this.updateGold(dt);
    this.updateTools(dt);
    this.comboLeft -= dt;
    if (this.comboLeft <= 0) this.combo = 0;
    for (const m of this.monsters) {
      m.pinned = false;
      this.moveMonster(m, dt);
    }
    for (let i = 0; i < CONFIG.physics.collisionIterations; i++) this.collideMonsters();
    this.collideHills();
    this.collideWalls();
    for (const m of this.monsters) if (m.emergeLeft === 0) this.squash(m, dt);
    this.updateMeteors(dt);
    this.updateBonuses(dt);
    this.updateTwisters(dt);
    this.updateChunks(dt);
    this.updateProps(dt);
    this.updateCrystals(dt);
    this.updateBalls(dt);
    this.updateDisasters(dt);
    this.updateAllies(dt);
    this.laserLeft = Math.max(0, this.laserLeft - dt);
    if (this.laserLeft > 0)
      for (const m of this.monsters)
        if (m.lit && m.dazzle <= 0 && m.litTime >= CONFIG.laser.burnSeconds) m.fuse = Math.min(m.fuse, 0);
    this.burnFuses(dt);
    this.checkEnd();
  }

  /** Человек идёт: у стены и у гор скользит вдоль, в норы не проваливается */
  private walk(p: Walker, dt: number): void {
    const { walkSpeed, walkSharpness, radius } = CONFIG.human;
    p.prevX = p.x;
    p.prevZ = p.z;
    const len = Math.max(1, Math.hypot(p.walkX, p.walkZ));
    const k = 1 - Math.exp(-walkSharpness * dt);
    p.vx += ((p.walkX / len) * walkSpeed - p.vx) * k;
    p.vz += ((p.walkZ / len) * walkSpeed - p.vz) * k;
    if (Math.hypot(p.vx, p.vz) < 0.02) {
      p.vx = p.vz = 0;
      return;
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    this.clear(p, radius);
    for (const c of this.craters) {
      const e = craterExit(c, 0.9);
      const d = Math.hypot(p.x - e.x, p.z - e.z) || 0.01;
      if (d >= HOLE) continue;
      p.x = e.x + ((p.x - e.x) / d) * HOLE;
      p.z = e.z + ((p.z - e.z) / d) * HOLE;
    }
    const d = Math.hypot(p.x, p.z);
    const limit = this.radius - radius - 0.3;
    if (d > limit) {
      p.x *= limit / d;
      p.z *= limit / d;
    }
  }

  /** Луч прижал монстра к стене, а человек бежит прямо на него: не выдерживает и лопается */
  private squash(m: Monster, dt: number): void {
    if (!m.lit || !m.pinned || m.gold) {
      m.squeeze = Math.max(0, m.squeeze - dt * 1.5);
      return;
    }
    for (const p of this.players) {
      const dx = m.x - p.x;
      const dz = m.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > CONFIG.squeeze.reach) continue;
      const toward = (p.vx * dx + p.vz * dz) / d;
      if (toward > 1.5) m.squeeze += toward * dt;
    }
    if (m.squeeze < CONFIG.squeeze.run[m.kind] || m.fuse < Infinity) return;
    m.squeeze = 0;
    m.fuse = 0;
    this.events.push({ type: 'squash', monster: m });
  }

  private turnHuman(dt: number): void {
    this.prevAim = this.aim;
    const { turnSharpness, maxTurnSpeed } = CONFIG.human;
    const diff = wrapAngle(this.targetAim - this.aim);
    const limit = maxTurnSpeed * DEG * dt;
    this.aim = wrapAngle(
      this.aim + clamp(diff * (1 - Math.exp(-turnSharpness * dt)), -limit, limit),
    );
    const q = this.p2;
    if (!q) return;
    q.prevAim = q.aim;
    q.aim = wrapAngle(q.aim + clamp(wrapAngle(q.targetAim - q.aim) * (1 - Math.exp(-turnSharpness * dt)), -limit, limit));
  }

  private spawn(dt: number): void {
    if (this.hold) return;
    const onField = this.monsters.reduce((n, m) => n + (m.gold || m.fake ? 0 : 1), 0);
    const kind = this.spawner?.tick(dt, onField, this.time);
    if (!kind) return;
    const monster = this.climbOut(kind);
    if (monster) this.spawner!.confirm();
  }

  /** Выпускает монстра из случайного свободного кратера. null - все заняты */
  private climbOut(kind: MonsterKind, king = false): Monster | null {
    // Берём размер с запасом на разброс, чтобы новичок никого не зажал
    const radius = CONFIG.monsters[kind].radius * (1 + CONFIG.variation.radius);
    const need = radius + CONFIG.craters.clearance;
    const free = this.craters.filter((c) => {
      const p = craterExit(c, radius);
      return this.monsters.every((m) => Math.hypot(m.x - p.x, m.z - p.z) > need + m.radius);
    });
    if (free.length === 0) return null;
    // Под самым носом у человека не вылезают
    const far = free.filter((c) => {
      const p = craterExit(c, radius);
      return this.players.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > radius + 5);
    });
    const from = far.length ? far : free;
    const crater = from[Math.floor(this.random() * from.length)];
    const monster = this.addMonster(kind, 0, 0);
    if (king) {
      const { rageSeconds: _, ...body } = CONFIG.king;
      Object.assign(monster, body, { hits: this.rules.kingHits, species: this.rules.kingSpecies, cunning: this.rules.cunning * 0.3 });
      if (this.rules.amount > 1e6) Object.assign(monster, { hits: 2 + Math.floor(this.kingsSeen / 2), species: this.rules.pool.large[this.kingsSeen % this.rules.pool.large.length] });
      monster.trait = TRAITS.large[monster.species];
      this.kingsSeen++;
    }
    // Встаёт к стене вплотную по своему настоящему размеру
    const p = craterExit(crater, monster.radius);
    monster.x = monster.prevX = p.x;
    monster.z = monster.prevZ = p.z;
    monster.heading = monster.prevHeading = Math.atan2(-p.z, -p.x);
    this.events.push({ type: 'emerge', monster });
    return monster;
  }

  private updateGold(dt: number): void {
    const g = CONFIG.gold;
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      if (!m.gold || m.emergeLeft > 0) continue;
      m.stayLeft -= dt;
      // Прячется, только если за ним сейчас не гонятся
      if (m.stayLeft <= 0 && !m.lit && m.fuse === Infinity) {
        this.monsters.splice(i, 1);
        this.events.push({ type: 'leave', monster: m });
      }
    }
    if (!this.spawner || this.hold) return;
    this.goldTimer -= dt;
    const rush = this.rules.goal === 'gold';
    if (this.goldTimer > 0 || (rush && this.monsters.filter((m) => m.gold).length >= 4)) return;
    const m = this.climbOut('small');
    if (!m) return;
    this.goldTimer = rush ? 2.2 : g.interval;
    m.gold = true;
    m.stayLeft = g.staySeconds;
    m.phase = this.random() < 0.5 ? -1 : 1; // в какую сторону бегает по кругу
  }

  private moveMonster(m: Monster, dt: number): void {
    m.prevX = m.x;
    m.prevZ = m.z;
    m.prevHeading = m.heading;

    if (m.emergeLeft > 0) {
      m.emergeLeft = Math.max(0, m.emergeLeft - dt);
      return;
    }

    const wasLit = m.lit;
    m.dazzle = Math.max(0, m.dazzle - dt);
    m.thrown = Math.max(0, m.thrown - dt);
    m.rage = Math.max(0, m.rage - dt);
    let light: Walker | null = null;
    m.lit = m.rage > 0 || m.buried || m.toss > 0 || m.ice > 0 || m.move === 'up' ? false : m.dazzle > 0 || this.nearDrone(m) || (light = this.litBy(m.x, m.z, m.radius, m.y)) !== null;
    if (m.lit && !wasLit) this.events.push({ type: 'scare', monster: m });
    m.litTime = m.lit ? m.litTime + dt : 0;
    if (this.frozen) return;
    if (m.held) {
      this.pull(m, dt);
      return;
    }
    if (m.fake && m.litTime > CONFIG.kings.double.litSeconds) m.fuse = 0;
    if (this.tossed(m, dt) || this.kingMove(m, dt) || this.special(m, dt)) return;

    // Направление от человека к монстру и вбок от него (против часовой стрелки)
    const foe = light ?? this.nearest(m.x, m.z);
    const dist = Math.hypot(m.x - foe.x, m.z - foe.z) || 1;
    const ox = (m.x - foe.x) / dist;
    const oz = (m.z - foe.z) / dist;
    const side = this.sideStep(m, dist) + (m.lit ? 0 : this.around(m, dist));

    // Желаемая скорость: под лучом прочь от человека, без света к нему.
    // Реальная скорость тянется к ней не быстрее, чем позволяет ускорение,
    // отсюда плавное торможение, остановка, разворот и разгон.
    let wantX = 0;
    let wantZ = 0;
    let accel: number;
    if (m.lit) {
      accel = m.fleeAccel * this.mods.power * (m.dazzle > 0 ? CONFIG.flash.boost : this.turbo || this.p2?.turbo ? CONFIG.turbo.boost : 1);
      if (!this.isPressedToWall(m, ox, oz)) {
        const k = m.fleeMaxSpeed / Math.hypot(1, side);
        wantX = (ox - oz * side) * k;
        wantZ = (oz + ox * side) * k;
      }
    } else if (m.gold) {
      // Золотой бегает по кругу на безопасном расстоянии
      accel = 7;
      const far = Math.hypot(m.x, m.z) || 1;
      const pull = clamp((CONFIG.gold.orbit - far) * 0.8, -1.2, 1.2);
      const k = CONFIG.gold.speed / Math.hypot(1, pull);
      wantX = ((m.x / far) * pull - (m.z / far) * m.phase) * k;
      wantZ = ((m.z / far) * pull + (m.x / far) * m.phase) * k;
    } else {
      const frost = this.frostLeft > 0;
      accel = this.quake && this.quake.warn <= 0 && m.y === 0 ? 0.4 : frost ? Math.max(3, m.attackAccel) : m.attackAccel;
      const k = (m.attackMaxSpeed * (frost ? CONFIG.bonus.frostScale : 1)) / Math.hypot(1, side);
      wantX = (-ox - oz * side) * k;
      wantZ = (-oz + ox * side) * k;
      const jam = this.mods.lure > 0 && dist > 3.4 && m.kind !== 'large' ? this.nearBarrel(m) : null;
      if (jam) {
        const d = Math.hypot(jam.x - m.x, jam.z - m.z) || 1;
        // Подбежал и толчётся вокруг бочки
        const go = d > 1.7 ? 1.25 : 0.05;
        wantX = ((jam.x - m.x) / d) * k * go;
        wantZ = ((jam.z - m.z) / d) * k * go;
      }
    }
    const dvx = wantX - m.vx;
    const dvz = wantZ - m.vz;
    const dv = Math.hypot(dvx, dvz);
    const k = dv > accel * dt ? (accel * dt) / dv : 1;
    m.vx += dvx * k;
    m.vz += dvz * k;
    m.x += m.vx * dt;
    m.z += m.vz * dt;

    // Тело поворачивается по ходу движения, а при почти нулевой скорости - туда, куда собирается
    const speed = Math.hypot(m.vx, m.vz);
    const face =
      speed > 0.25
        ? Math.atan2(m.vz, m.vx)
        : wantX !== 0 || wantZ !== 0
          ? Math.atan2(wantZ, wantX)
          : m.heading;
    const turn = m.turnSpeed * dt;
    m.heading = wrapAngle(m.heading + clamp(wrapAngle(face - m.heading), -turn, turn));
  }

  /**
   * Хитрость: насколько монстр забирает вбок. Плюс - против часовой стрелки.
   * Уворачивается от приближающегося луча, заходит человеку за спину и виляет,
   * а под лучом старается выскользнуть из света через ближний край.
   */
  private sideStep(m: Monster, dist: number): number {
    if (m.cunning <= 0 || m.dazzle > 0) return 0;
    const c = CONFIG.cunning;
    const foe = this.nearest(m.x, m.z);
    const off = wrapAngle(Math.atan2(m.z - foe.z, m.x - foe.x) - (foe === this.p2 ? this.p2.aim : this.aim));
    const away = off >= 0 ? 1 : -1;
    if (m.lit) return away * c.slip * m.cunning;
    const edge = Math.abs(off) - this.beamHalfAngle - Math.asin(Math.min(1, m.radius / dist));
    const alarm = clamp(1 - edge / (c.noticeAngle * DEG), 0, 1);
    // Чем ближе к спине человека, тем меньше смысла кружить
    const behind = Math.abs(off) / Math.PI;
    const commit = clamp((dist - c.commitDistance) / 5, 0, 1);
    const weave = Math.sin(this.time * 1.7 + m.phase) * c.weave;
    return m.cunning * (away * alarm * c.dodge * (0.4 + 0.6 * commit) + (away * c.flank * (1 - behind) + weave) * commit);
  }

  /** Гора на пути к человеку: заранее забирает вбок, чтобы её обойти */
  private around(m: Monster, dist: number): number {
    if (m.trait === 'fly') return 0;
    const foe = this.nearest(m.x, m.z);
    const [ox, oz] = [(m.x - foe.x) / dist, (m.z - foe.z) / dist];
    let side = 0;
    for (const h of this.hills) {
      const hx = h.x - m.x;
      const hz = h.z - m.z;
      const ahead = -(hx * ox + hz * oz);
      const lat = hz * ox - hx * oz;
      const wide = h.radius + m.radius + 0.35;
      const gap = Math.hypot(hx, hz) - h.radius - m.radius;
      if (ahead < 0 || gap > CONFIG.hills.notice || Math.abs(lat) > wide) continue;
      side += (lat > 0 ? -1 : 1) * (1.4 + 3 * (1 - Math.abs(lat) / wide)) * clamp(1.4 - gap / CONFIG.hills.notice, 0.4, 1.4);
    }
    return clamp(side, -1.5, 1.5);
  }

  /** Гора: об неё лопаются с разбега, а кто шёл спокойно, скользит вдоль склона */
  private collideHills(): void {
    if (this.hills.length === 0) return;
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      if (m.emergeLeft > 0 || m.airborne || m.buried || m.held || m.toss > 0 || m.trait === 'fly' || m.y > 1.2) continue;
      for (const h of this.hills) {
        const dx = m.x - h.x;
        const dz = m.z - h.z;
        const d = Math.hypot(dx, dz) || 0.01;
        const min = h.radius + m.radius * 0.85;
        if (d >= min) continue;
        const nx = dx / d;
        const nz = dz / d;
        const into = -(m.vx * nx + m.vz * nz);
        m.x = h.x + nx * min;
        m.z = h.z + nz * min;
        const speed = Math.hypot(m.vx, m.vz);
        const scared = m.lit || m.thrown > 0 || m.rolling > 0.02 || m.move === 'rush';
        if (scared && speed > m.popSpeed && into > speed * CONFIG.physics.grazingRatio) {
          this.events.push({ type: 'hill', monster: m });
          this.pop(i, speed, -nx, -nz);
          break;
        }
        // Упёрся в гору, а луч давит в спину
        const foe = this.nearest(m.x, m.z);
        if (m.lit && (m.x - foe.x) * nx + (m.z - foe.z) * nz < 0) m.pinned = true;
        if (into > 0) {
          m.vx += nx * into;
          m.vz += nz * into;
        }
      }
    }
    for (const p of this.props) {
      if (p.held) continue;
      for (const h of this.hills) {
        const d = Math.hypot(p.x - h.x, p.z - h.z) || 0.01;
        if (d >= h.radius + p.radius) continue;
        const nx = (p.x - h.x) / d;
        const nz = (p.z - h.z) / d;
        const into = -(p.vx * nx + p.vz * nz);
        p.x = h.x + nx * (h.radius + p.radius);
        p.z = h.z + nz * (h.radius + p.radius);
        if (into > 0) {
          p.vx += nx * into * 1.6;
          p.vz += nz * into * 1.6;
        }
      }
    }
    for (const a of this.allies) if (a.y === 0) this.clear(a, 0.6);
  }

  /** Монстр уже стоит вплотную к стене, в которую пытается убежать */
  private isPressedToWall(m: Monster, ox: number, oz: number): boolean {
    const dist = Math.hypot(m.x, m.z) || 1;
    // Убегает почти прямо в стену. Если наискосок, ещё может проскользнуть вдоль
    if (this.radius - m.radius - dist < 0.02 && (m.x * ox + m.z * oz) / dist > 0.9) {
      m.pinned = true;
      return true;
    }
    return false;
  }

  /** Столкновения монстров: импульс с учётом масс плюс плавное расталкивание */
  private collideMonsters(): void {
    const { restitution, overlapCorrection } = CONFIG.physics;
    const list = this.monsters;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.emergeLeft > 0 || a.airborne || a.buried || a.held) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.emergeLeft > 0 || b.airborne || b.buried || b.held || (a.trait === 'fly') !== (b.trait === 'fly')) continue;
        let nx = b.x - a.x;
        let nz = b.z - a.z;
        const min = a.radius + b.radius;
        const d2 = nx * nx + nz * nz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2);
        if (d > 1e-6) {
          nx /= d;
          nz /= d;
        } else {
          nx = 1;
          nz = 0;
        }
        const invA = 1 / a.mass;
        const invB = 1 / b.mass;
        const invSum = invA + invB;

        const push = ((min - d) * overlapCorrection) / invSum;
        a.x -= nx * push * invA;
        a.z -= nz * push * invA;
        b.x += nx * push * invB;
        b.z += nz * push * invB;

        const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (closing <= 0) continue;
        // Замороженный разлетается от удара
        if (closing > 3) for (const q of [a, b]) if (q.ice > 0 && q.kind !== 'large') this.shatter(q);
        // Катящийся клубок сбивает мелких, как кегли
        if (a.rolling > 0.02 && b.kind === 'small') b.fuse = 0;
        if (b.rolling > 0.02 && a.kind === 'small') a.fuse = 0;
        // Брошенный лунатик лопается сам и лопает того, в кого попал
        if ((a.thrown > 0 || b.thrown > 0) && closing > 5) {
          if (a.kind !== 'large') a.fuse = 0;
          if (b.kind !== 'large') b.fuse = 0;
          this.tally.thrown++;
        }
        const impulse = ((1 + restitution) * closing) / invSum;
        a.vx -= nx * impulse * invA;
        a.vz -= nz * impulse * invA;
        b.vx += nx * impulse * invB;
        b.vz += nz * impulse * invB;
      }
    }
  }

  private collideWalls(): void {
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      if (m.emergeLeft > 0) continue;
      const limit = this.radius - m.radius;
      const dist = Math.hypot(m.x, m.z);
      if (dist < limit) continue;
      const nx = m.x / dist;
      const nz = m.z / dist;
      m.x = nx * limit;
      m.z = nz * limit;
      const into = m.vx * nx + m.vz * nz;
      const speed = Math.hypot(m.vx, m.vz);
      if (speed > m.popSpeed && into > speed * CONFIG.physics.grazingRatio && !m.buried) {
        if (m.trait === 'roll' && m.rolling === 0) {
          // Катун первый раз отскакивает, как мячик
          m.rolling = 2.2;
          const back = Math.max(8, speed);
          // В самого человека не целится: проносится мимо
          const a = Math.atan2(-nz, -nx) + (this.random() < 0.5 ? -1 : 1) * (0.32 + this.random() * 0.4);
          m.vx = Math.cos(a) * back;
          m.vz = Math.sin(a) * back;
          this.events.push({ type: 'bounce', monster: m });
          continue;
        }
        this.pop(i, speed, nx, nz);
        continue;
      }
      // Мягкий упор: гасим только движение в стену, без отскока
      if (into > 0.5) this.events.push({ type: 'bump', monster: m, speed });
      if (m.lit && into > -0.05) m.pinned = true;
      if (into > 0) {
        m.vx -= nx * into;
        m.vz -= nz * into;
      }
    }
  }

  /** Монстр лопнул: очки, серия, заряд вспышки и цепная реакция */
  private pop(index: number, speed: number, nx: number, nz: number): void {
    const m = this.monsters[index];
    if (m.fake) {
      this.monsters.splice(index, 1);
      this.events.push({ type: 'fakeGone', monster: m });
      return;
    }
    if (m.hits > 1 || m.rage > 0) {
      // Король выдержал удар: трещина, отскок и короткая ярость
      m.fuse = Infinity;
      if (m.rage > 0) return;
      m.hits--;
      m.rage = CONFIG.king.rageSeconds;
      m.move = '';
      m.airborne = false;
      this.splatter(m, 0.7);
      m.dazzle = 0;
      for (let i = 0; i < CONFIG.minions && this.monsters.length < 16; i++) this.climbOut('small');
      m.vx = -nx * 3;
      m.vz = -nz * 3;
      this.events.push({ type: 'crack', monster: m });
      return;
    }
    this.monsters.splice(index, 1);
    this.combo++;
    this.comboLeft = CONFIG.score.comboSeconds;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (this.combo === Math.max(3, CONFIG.laser.combo - this.mods.laser) && this.laserLeft <= 0) {
      this.laserLeft = CONFIG.laser.seconds;
      this.tally.laser++;
      this.events.push({ type: 'laser' });
    }
    const base = m.hits ? CONFIG.score.king : m.gold ? CONFIG.score.gold : CONFIG.score.kill[m.kind];
    const score = base * Math.min(this.combo, CONFIG.score.comboMax);
    this.score += score;
    const { charge } = CONFIG.flash;
    const cost = this.flashCost;
    const worth = { small: 1, medium: 2, large: 4 }[m.kind];
    this.dust += (m.gold ? (this.rules.goal === 'gold' ? 7 : 25) : m.hits ? 40 : worth) * this.mods.coins;
    if (this.grabbed === m) this.grabbed = null;
    if (m.trait === 'bomb') this.boom(m.x, m.z, CONFIG.moves.bombRadius * this.mods.chain);
    if (m.thrown > 0) this.tally.thrown++;
    if (m.gold) {
      this.charge = cost;
      this.tally.gold++;
      if (this.rules.goal === 'gold') this.collected++;
    } else if (m.hits) {
      if (this.rules.amount > 1e6) this.king = null;
      for (const o of this.monsters) if (o.fake) o.fuse = 0;
    } else {
      this.dropBonus(m);
      if (m.species !== 7 || m.kind !== 'small') this.popped++;
      if (this.spawner) this.gainXp(worth);
      this.charge = Math.min(cost, this.charge + charge[m.kind]);
    }
    this.events.push({ type: 'pop', monster: m, speed, nx, nz, score, combo: this.combo });

    if (m.trait !== 'split') this.splatter(m, 1);
    if (this.mods.chill > 0)
      for (const o of this.monsters)
        if (o.emergeLeft === 0 && !o.gold && Math.hypot(o.x - m.x, o.z - m.z) < CONFIG.tricks.chillRadius + o.radius) this.freeze(o, CONFIG.tricks.chillSeconds);
    if (this.mods.comet > 0 && ++this.sinceComet >= CONFIG.tricks.cometEvery) {
      this.sinceComet = 0;
      const t = this.monsters.find((o) => o.emergeLeft === 0 && !o.gold && Math.hypot(o.x, o.z) > 4.5);
      if (t) {
        const meteor = { x: t.x, z: t.z, left: CONFIG.meteor.warnSeconds * 0.5 };
        this.meteors.push(meteor);
        this.events.push({ type: 'meteorWarn', meteor });
      }
    }

    // На уровне-рое мелкие лопаются друг от друга, как попкорн
    const own = m.kind === 'small' && this.rules.twist === 'swarm' ? 1.5 : CONFIG.chain.radius[m.kind];
    const reach = own * this.mods.chain;
    for (const o of this.monsters) {
      if (o.emergeLeft > 0 || (ORDER.indexOf(o.kind) >= ORDER.indexOf(m.kind) && !(m.kind === 'small' && o.kind === 'small'))) continue;
      const d = Math.hypot(o.x - m.x, o.z - m.z);
      if (d < reach + o.radius) o.fuse = Math.min(o.fuse, CONFIG.chain.delay * (1 + d / reach));
    }
    if (m.trait === 'split') this.splitUp(m, nx, nz);
  }

  /** Куски слизи веером летят от стены внутрь площадки */
  private splatter(m: Monster, k: number): void {
    const c = CONFIG.chunks;
    const n = Math.round(c.count[m.kind] * this.mods.chunks * k);
    const inward = Math.atan2(-m.z, -m.x);
    for (let i = 0; i < n; i++) {
      const a = inward + ((i + 0.5) / n - 0.5) * 2.9 + (this.random() - 0.5) * 0.3;
      const v = c.speed * (0.65 + this.random() * 0.6);
      const size = c.size[m.kind] * (0.8 + this.random() * 0.4);
      this.chunks.push({ x: m.x, z: m.z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, size, left: c.seconds[m.kind], pierce: c.pierce[m.kind], heavy: m.kind === 'large', from: m });
    }
  }

  private nearBarrel(m: Monster): Prop | null {
    let best: Prop | null = null;
    let near = CONFIG.tricks.lureRadius;
    for (const p of this.props) {
      const d = p.kind === 'barrel' && !p.held ? Math.hypot(p.x - m.x, p.z - m.z) : Infinity;
      if (d < near) [near, best] = [d, p];
    }
    return best;
  }

  /** Студень развалился на три капельки: они отлетают от стены внутрь */
  private splitUp(m: Monster, nx: number, nz: number): void {
    if (this.monsters.length >= 40) return;
    for (let i = 0; i < 3; i++) {
      const a = this.random() * 6.28;
      const k = Math.min(1, (this.radius - 1.2) / (Math.hypot(m.x, m.z) || 1));
      const s = this.addMonster('small', m.x * k + Math.cos(a) * 0.4, m.z * k + Math.sin(a) * 0.4, true);
      s.species = 7;
      s.trait = 'walk';
      s.vx = Math.cos(a) * 2.5 - nx * 6.5;
      s.vz = Math.sin(a) * 2.5 - nz * 6.5;
      this.events.push({ type: 'split', monster: s });
    }
  }

  private dropBonus(m: Monster): void {
    const c = CONFIG.bonus;
    if (!this.spawner || this.bonuses.length > 1) return;
    if (++this.sinceBonus < c.sure / this.mods.luck && this.random() > c.chance * this.mods.luck) return;
    this.sinceBonus = 0;
    const d = Math.hypot(m.x, m.z) || 1;
    const k = Math.min(1, 10.5 / d);
    const kinds = ['wide', 'back', 'frost', 'shield', 'ally'] as const;
    const kind = kinds[Math.floor(this.random() * (this.allies.length ? 4 : 5))];
    let [bx, bz] = [m.x * k, m.z * k];
    // За горой луч не достанет: бонус выкатывается сбоку
    for (let i = 0; i < 12 && this.shaded(this.me, bx, bz); i++) [bx, bz] = [bx * 0.989 - bz * 0.149, bz * 0.989 + bx * 0.149];
    const bonus = { kind, x: bx, z: bz, left: c.staySeconds, hold: 0 };
    this.bonuses.push(this.clear(bonus, 0.9));
    this.events.push({ type: 'bonusDrop', bonus });
  }

  private updateBonuses(dt: number): void {
    const c = CONFIG.bonus;
    this.wideLeft = Math.max(0, this.wideLeft - dt);
    this.backLeft = Math.max(0, this.backLeft - dt);
    this.frostLeft = Math.max(0, this.frostLeft - dt);
    for (let i = this.bonuses.length - 1; i >= 0; i--) {
      const b = this.bonuses[i];
      b.left -= dt;
      b.hold = Math.max(0, b.hold + (this.isInBeam(b.x, b.z, 0.7) ? dt : -dt) / c.holdSeconds);
      if (b.hold >= 1) {
        if (b.kind === 'wide') this.wideLeft = c.wideSeconds;
        else if (b.kind === 'back') this.backLeft = c.backSeconds;
        else if (b.kind === 'frost') this.frostLeft = c.frostSeconds;
        else if (b.kind === 'ally') this.callAlly();
        else this.shields++;
        this.events.push({ type: 'bonus', bonus: b });
      }
      if (b.hold >= 1 || b.left <= 0) this.bonuses.splice(i, 1);
    }
  }

  private updateChunks(dt: number): void {
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i];
      c.left -= dt;
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      for (const m of this.monsters) {
        if (m.kind !== 'small' || m.emergeLeft > 0 || m.buried || m.gold || m.fuse < Infinity || Math.hypot(m.x - c.x, m.z - c.z) > m.radius + c.size) continue;
        m.fuse = 0;
        c.pierce--;
        this.events.push({ type: 'smash', monster: m });
        if (c.pierce <= 0) break;
      }
      const d = Math.hypot(c.x, c.z);
      const wall = d > this.radius - c.size;
      if (this.hills.some((h) => Math.hypot(c.x - h.x, c.z - h.z) < h.radius * 0.7)) c.left = 0;
      if (wall && this.mods.bounce > 0 && c.left > 0 && c.pierce > 0) {
        const nx = c.x / d;
        const nz = c.z / d;
        const into = c.vx * nx + c.vz * nz;
        if (into > 0) {
          c.vx -= nx * into * 1.9;
          c.vz -= nz * into * 1.9;
          c.left = Math.min(1.2, c.left + 0.35);
        }
      } else if (c.pierce <= 0 || c.left <= 0 || wall) {
        this.chunks.splice(i, 1);
        this.events.push({ type: 'splash', chunk: c });
      }
    }
  }

  private updateTwisters(dt: number): void {
    const c = CONFIG.twister;
    for (let i = this.twisters.length - 1; i >= 0; i--) {
      const t = this.twisters[i];
      t.left -= dt;
      if (t.left <= 0) {
        this.twisters.splice(i, 1);
        continue;
      }
      t.angle += c.speed * dt;
      const r = c.orbit + Math.sin(t.left * 1.3) * 2;
      t.x = Math.cos(t.angle) * r;
      t.z = Math.sin(t.angle) * r;
      for (const m of this.monsters) {
        if (m.emergeLeft > 0 || Math.hypot(m.x - t.x, m.z - t.z) > c.radius + m.radius) continue;
        if (t.ice) {
          this.freeze(m);
          continue;
        }
        // Подхватывает, закручивает и швыряет к стене
        const d = Math.hypot(m.x, m.z) || 1;
        const k = (c.push * dt) / m.mass ** 0.25 / d;
        m.vx += (m.x - m.z * 0.4) * k;
        m.vz += (m.z + m.x * 0.4) * k;
      }
    }
  }

  // ── Инструменты игрока ──

  private updateTools(dt: number): void {
    const c = CONFIG.turbo;
    const size = this.mods.battery;
    this.turbo = this.wantTurbo && !this.overheat && this.battery > 0;
    if (this.p2) this.p2.turbo = this.p2.wantTurbo && !this.overheat && this.battery > 0;
    const drain = (this.turbo ? c.drain : 0) + (this.p2?.turbo ? c.drain * 0.6 : 0) + (this.grabbed ? c.grabDrain * (this.rules.twist === 'barrels' ? 0.4 : 1) : 0);
    this.battery = clamp(this.battery + (drain > 0 ? -drain / size : c.recharge) * dt, 0, 1);
    if (this.battery === 0) {
      this.overheat = true;
      this.release();
    }
    if (this.battery > 0.3) this.overheat = false;
    while (this.drones.length < this.mods.drones) this.drones.push({ angle: (this.drones.length * Math.PI * 2) / 3, x: 0, z: 0 });
    for (const d of this.drones) {
      d.angle += dt * 1.1;
      d.x = this.me.x + Math.cos(d.angle) * 6;
      d.z = this.me.z + Math.sin(d.angle) * 6;
    }
  }

  private nearDrone(m: Monster): boolean {
    return this.drones.some((d) => Math.hypot(d.x - m.x, d.z - m.z) < 1.7 + m.radius);
  }

  /** Что лежит под курсором: бочка, камень или мелкий монстр */
  findGrab(x: number, z: number): Prop | Monster | null {
    let best: Prop | Monster | null = null;
    let near = CONFIG.props.reach;
    for (const o of [...this.props, ...this.monsters.filter((m) => m.kind === 'small' && m.emergeLeft === 0 && !m.buried)]) {
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < near) [near, best] = [d, o];
    }
    return best;
  }

  grab(): boolean {
    if (this.overheat || this.battery < 0.05) return false;
    const o = this.findGrab(this.hand.x, this.hand.z);
    if (!o) return false;
    this.grabbed = o;
    o.held = true;
    this.events.push({ type: 'grab' });
    return true;
  }

  /** push - бросок вдоль луча для сенсорного экрана, где рукой не размахнуться */
  release(push = 0): void {
    if (!this.grabbed) return;
    this.grabbed.held = false;
    if (push > 0) {
      this.grabbed.vx = Math.cos(this.aim) * push;
      this.grabbed.vz = Math.sin(this.aim) * push;
    }
    if ('dazzle' in this.grabbed) {
      const fast = Math.hypot(this.grabbed.vx, this.grabbed.vz) > 5;
      this.grabbed.dazzle = fast ? 0 : 0.6;
      this.grabbed.thrown = fast ? 0.9 : 0;
    }
    this.grabbed = null;
    this.events.push({ type: 'throw' });
  }

  /** Схваченное летит за курсором, как на резинке: при отпускании сохраняет скорость */
  private pull(o: Prop | Monster, dt: number): void {
    const k = 1 - Math.exp(-14 * dt);
    let vx = (this.hand.x - o.x) * 9;
    let vz = (this.hand.z - o.z) * 9;
    const v = Math.hypot(vx, vz);
    const cap = CONFIG.props.maxSpeed;
    if (v > cap) {
      vx *= cap / v;
      vz *= cap / v;
    }
    o.vx += (vx - o.vx) * k;
    o.vz += (vz - o.vz) * k;
    o.x += o.vx * dt;
    o.z += o.vz * dt;
    o.y += (1.3 - o.y) * k;
  }

  private addProp(): void {
    const a = this.random() * Math.PI * 2;
    const d = 5 + this.random() * 6;
    const kind = this.random() < (this.rules.twist === 'barrels' ? 0.85 : 0.6) ? 'barrel' : 'rock';
    this.props.push(this.clear({ id: this.nextId++, kind, x: Math.cos(a) * d, z: Math.sin(a) * d, vx: 0, vz: 0, y: 6, radius: 0.65, spin: 0, held: false } as Prop, 0.8));
  }

  private updateProps(dt: number): void {
    const c = CONFIG.props;
    if (this.props.length < this.rules.props && (this.propTimer -= dt) <= 0) {
      this.propTimer = this.rules.twist === 'barrels' ? 2.5 : c.respawn;
      this.addProp();
    }
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      if (p.held) this.pull(p, dt);
      else {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y = Math.max(0, p.y - dt * 7);
        const f = Math.exp(-0.9 * dt);
        p.vx *= f;
        p.vz *= f;
      }
      const v = Math.hypot(p.vx, p.vz);
      p.spin += v * dt;
      let hit = false;
      if (this.mods.lure > 0 && p.kind === 'barrel') {
        const ripe = !p.held && this.isInBeam(p.x, p.z, p.radius) && this.monsters.some((m) => m.emergeLeft === 0 && !m.gold && Math.hypot(m.x - p.x, m.z - p.z) < 3);
        p.heat = Math.max(0, (p.heat ?? 0) + (ripe ? dt : -dt));
        hit = p.heat > CONFIG.tricks.lureFuse;
      }
      if (v > c.hitSpeed)
        for (const m of this.monsters) {
          if (m.emergeLeft > 0 || m.buried || Math.hypot(m.x - p.x, m.z - p.z) > m.radius + p.radius) continue;
          hit = true;
          this.tally.thrown++;
          if (m.kind === 'large') {
            m.vx += p.vx * 0.4;
            m.vz += p.vz * 0.4;
            if (m.hits && p.kind === 'rock' && m.move !== 'up') m.fuse = 0;
          } else m.fuse = 0;
          if (p.kind === 'rock') {
            p.vx *= 0.8;
            p.vz *= 0.8;
          }
        }
      const d = Math.hypot(p.x, p.z);
      if (d > this.radius - p.radius) {
        hit ||= v > c.hitSpeed;
        const nx = p.x / d;
        const nz = p.z / d;
        const into = p.vx * nx + p.vz * nz;
        p.x = nx * (this.radius - p.radius);
        p.z = nz * (this.radius - p.radius);
        if (into > 0) {
          p.vx -= nx * into * 1.7;
          p.vz -= nz * into * 1.7;
        }
      }
      if (hit && p.kind === 'barrel') {
        this.props.splice(i, 1);
        if (this.grabbed === p) this.grabbed = null;
        this.boom(p.x, p.z, c.barrelRadius * this.mods.chain);
      }
    }
  }

  /** Взрыв бочки или бомбули: лопает мелких и средних, больших отбрасывает */
  boom(x: number, z: number, radius: number): void {
    this.events.push({ type: 'boom', x, z, radius });
    this.tally.boom++;
    for (const m of this.monsters) {
      const dx = m.x - x;
      const dz = m.z - z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d > radius + m.radius || m.emergeLeft > 0 || m.buried) continue;
      if (m.kind !== 'large' || m.hits) m.fuse = Math.min(m.fuse, 0.05 + d * 0.03);
      else {
        m.vx += (dx / d) * 6;
        m.vz += (dz / d) * 6;
      }
    }
  }

  private updateCrystals(dt: number): void {
    if (this.rules.goal !== 'collect') return;
    if (this.crystals.length < 2 && this.collected + this.crystals.length < this.rules.amount && (this.crystalTimer -= dt) <= 0) {
      this.crystalTimer = 3;
      const a = this.random() * Math.PI * 2;
      const d = 6 + this.random() * 6;
      const crystal = this.clear({ x: Math.cos(a) * d, z: Math.sin(a) * d, hold: 0 }, 0.9);
      // В тени горы луч его не достанет: сдвигаем вбок, пока не станет видно
      for (let i = 0; i < 12 && this.shaded(this.me, crystal.x, crystal.z); i++) {
        const q = Math.atan2(crystal.z, crystal.x) + 0.15;
        const r = Math.hypot(crystal.x, crystal.z);
        crystal.x = Math.cos(q) * r;
        crystal.z = Math.sin(q) * r;
      }
      this.crystals.push(this.clear(crystal, 0.9));
    }
    for (let i = this.crystals.length - 1; i >= 0; i--) {
      const c = this.crystals[i];
      const speed = this.turbo ? 1.1 : 0.5;
      c.hold = clamp(c.hold + (this.isInBeam(c.x, c.z, 0.6) ? speed : -0.12) * dt, 0, 1);
      if (c.hold < 1) continue;
      this.crystals.splice(i, 1);
      this.collected++;
      this.dust += 4 * this.mods.coins;
      this.score += 200;
      this.events.push({ type: 'crystal', crystal: c });
    }
  }

  /** Комья слизи королей: летят в человека, пока их не сожжёт луч */
  /** Король бьёт своим приёмом: у каждого вида он свой */
  private kingAttack(k: Monster, dt: number): void {
    const c = CONFIG.kings;
    if (k.move || k.rage > 0 || k.ice > 0) return;
    if (k.species === 5 && (this.doubleTimer -= dt) <= 0) {
      this.doubleTimer = c.double.interval;
      this.makeDoubles(k);
    }
    if ((this.ballTimer -= dt) > 0) return;
    const wit = this.rules.cunning;
    this.ballTimer = CONFIG.balls.interval * (0.8 + this.random() * 0.5) * (1.3 - Math.min(1, wit) * 0.45);
    if (k.species === 0 || k.species === 4) {
      k.move = k.species === 0 ? 'aim' : 'up';
      k.moveLeft = k.species === 0 ? c.rush.aim : c.dive.up;
      k.moveHeat = 0;
      this.ballTimer += 2.5;
      this.events.push({ type: 'kingMove', monster: k });
      return;
    }
    const kind = k.species === 3 ? 'wave' : k.species === 2 ? 'shard' : 'ball';
    // Комья летят веером с разных сторон, поэтому сжигать приходится по очереди
    const n = kind === 'ball' ? (wit > 0.7 ? 3 : wit > 0.4 ? 2 : 1) : 1;
    const t = this.nearest(k.x, k.z);
    const base = Math.atan2(k.z - t.z, k.x - t.x);
    for (let i = 0; i < n; i++) this.throwBall(k, kind, base + (i - (n - 1) / 2) * 0.7, Math.max(7, Math.hypot(k.x - t.x, k.z - t.z)), i === 0);
  }

  /** Снаряд летит туда, где человек стоит сейчас: от него можно и отойти */
  private throwBall(from: Monster, kind: Ball['kind'], a: number, d: number, loud: boolean): void {
    const p = kind === 'ball' ? CONFIG.balls : CONFIG.kings[kind];
    const t = this.nearest(from.x, from.z);
    const ball: Ball = { kind, radius: p.radius, burn: p.burnSeconds, x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d, vx: -Math.cos(a) * p.speed, vz: -Math.sin(a) * p.speed, heat: 0, from };
    this.balls.push(ball);
    if (loud) this.events.push({ type: 'ballThrow', ball });
  }

  /** Главный чёрт напускает дыму и выскакивает сразу в нескольких местах */
  private makeDoubles(k: Monster): void {
    if (this.monsters.some((m) => m.fake) || this.monsters.length > 26) return;
    const n = this.rules.cunning > 0.45 ? 2 : 1;
    const d = clamp(Math.hypot(k.x, k.z), 7, this.radius - k.radius - 1);
    const from = Math.atan2(k.z, k.x);
    const mine = Math.floor(this.random() * (n + 1));
    this.events.push({ type: 'double', monster: k });
    for (let i = 0; i <= n; i++) {
      const a = from + (i / (n + 1)) * Math.PI * 2;
      const m = i === mine ? k : this.addMonster('large', 0, 0, true);
      if (m !== k) Object.assign(m, { fake: true, species: 5, trait: 'walk', radius: k.radius, attackMaxSpeed: k.attackMaxSpeed, attackAccel: k.attackAccel, cunning: 0.2 });
      m.x = m.prevX = Math.cos(a) * d;
      m.z = m.prevZ = Math.sin(a) * d;
      m.vx = m.vz = 0;
      m.heading = m.prevHeading = a + Math.PI;
    }
  }

  /** Таран и пикирование. true - обычное движение в этом шаге не нужно */
  private kingMove(m: Monster, dt: number): boolean {
    if (!m.move) return false;
    const { rush, dive } = CONFIG.kings;
    const t = this.nearest(m.x, m.z);
    const rx = m.x - t.x;
    const rz = m.z - t.z;
    const d = Math.hypot(rx, rz) || 1;
    m.moveLeft -= dt * (this.frostLeft > 0 ? CONFIG.bonus.frostScale : 1);
    if (m.lit) m.moveHeat += dt * (this.turbo ? 1.6 : 1) * (m.dazzle > 0 ? 3 : 1);
    if (m.moveHeat >= (m.move === 'dive' ? dive.heat : rush.heat)) {
      // Сбит с толку: отлетает к стене, и это засчитывается как удар
      const v = m.move === 'dive' ? 8 : 5;
      m.move = '';
      m.airborne = false;
      m.dazzle = 1;
      m.vx = (rx / d) * v;
      m.vz = (rz / d) * v;
      this.events.push({ type: 'kingStop', monster: m });
      return true;
    }
    if (m.move === 'aim') {
      m.vx = m.vz = 0;
      m.heading = Math.atan2(-rz, -rx);
      if (m.moveLeft <= 0) {
        // Мчится по прямой туда, где человек стоял: отскочи, и он врежется в стену
        m.move = 'rush';
        m.moveLeft = 5;
        m.vx = -rx / d;
        m.vz = -rz / d;
      }
      return true;
    }
    if (m.move === 'rush') {
      const v = rush.speed * (this.frostLeft > 0 ? CONFIG.bonus.frostScale : 1);
      const was = Math.hypot(m.vx, m.vz) || 1;
      m.vx *= v / was;
      m.vz *= v / was;
      m.heading = Math.atan2(m.vz, m.vx);
      m.x += m.vx * dt;
      m.z += m.vz * dt;
      if (m.moveLeft <= 0) m.move = '';
      return true;
    }
    if (m.move === 'up') {
      m.airborne = true;
      m.y += (dive.height - m.y) * Math.min(1, dt * 2.5);
      const a = Math.atan2(m.z, m.x) + dt * 1.5;
      const high = Math.hypot(m.x, m.z);
      const r = high + (dive.from - high) * Math.min(1, dt * 2);
      m.x = Math.cos(a) * r;
      m.z = Math.sin(a) * r;
      m.heading = a + Math.PI / 2;
      if (m.moveLeft <= 0) {
        m.move = 'dive';
        m.moveLeft = dive.down;
        m.moveHeat = 0;
        this.events.push({ type: 'kingMove', monster: m });
      }
      return true;
    }
    const v = Math.max(d / Math.max(0.35, m.moveLeft), 3);
    m.heading = Math.atan2(-rz, -rx);
    m.vx = (-rx / d) * v;
    m.vz = (-rz / d) * v;
    m.x += m.vx * dt;
    m.z += m.vz * dt;
    m.y += (1 - m.y) * Math.min(1, dt * 1.8);
    if (m.moveLeft < -1) {
      m.move = '';
      m.airborne = false;
    }
    return true;
  }

  private updateBalls(dt: number): void {
    const k = this.king;
    if (k && k.hits > 0 && k.emergeLeft === 0 && this.monsters.includes(k)) this.kingAttack(k, dt);
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      const frost = this.frostLeft > 0 ? CONFIG.bonus.frostScale : 1;
      b.x += b.vx * dt * frost;
      b.z += b.vz * dt * frost;
      b.heat = Math.max(0, b.heat + (this.isInBeam(b.x, b.z, b.radius) ? dt : -dt * 0.5));
      if (b.heat >= b.burn || (this.laserLeft > 0 && b.heat > 0)) {
        this.balls.splice(i, 1);
        if (b.kind === 'shard') {
          // Глыба раскололась: два осколка поменьше
          const t = this.nearest(b.x, b.z);
          const a = Math.atan2(b.z - t.z, b.x - t.x);
          for (const s of [-1, 1]) this.throwBall(b.from, 'ball', a + s * 0.45, Math.hypot(b.x - t.x, b.z - t.z) + 1, false);
        }
        this.tally.burned++;
        this.score += 50;
        this.events.push({ type: 'ballBurn', ball: b });
      } else if (Math.hypot(b.x, b.z) > this.radius + 1 && b.x * b.vx + b.z * b.vz > 0) {
        this.balls.splice(i, 1); // пролетел мимо
      } else if (this.players.some((p) => Math.hypot(b.x - p.x, b.z - p.z) < CONFIG.human.radius + (b.kind === 'wave' ? 0.95 : Math.min(b.radius, CONFIG.balls.radius)))) {
        this.balls.splice(i, 1);
        if (!this.invulnerable) {
          this.hurt(b.from);
          return; // волна сдула все остальные комья
        }
      }
    }
  }

  // ── Стихии ──

  /** Полёт подброшенного: true, пока он в воздухе */
  private tossed(m: Monster, dt: number): boolean {
    if (m.ice > 0) {
      m.ice = Math.max(0, m.ice - dt);
      m.vx *= Math.exp(-5 * dt);
      m.vz *= Math.exp(-5 * dt);
      m.x += m.vx * dt;
      m.z += m.vz * dt;
      m.y = Math.max(0, m.y - dt * 9);
      return true;
    }
    if (m.toss <= 0) return false;
    m.toss = Math.max(0, m.toss - dt);
    const k = 1 - m.toss / m.tossTime;
    m.y = Math.sin(k * Math.PI) * m.tossHeight;
    m.x += m.vx * dt;
    m.z += m.vz * dt;
    if (m.toss === 0) {
      m.y = 0;
      m.airborne = false;
      this.events.push({ type: 'land', monster: m });
      if (m.kind === 'large') m.dazzle = 1.2;
      else m.fuse = Math.min(m.fuse, 0);
    }
    return true;
  }

  private toss(m: Monster, height: number, seconds: number, speed: number): void {
    if (m.toss > 0 || m.hits > 0 || m.held) return;
    const d = Math.hypot(m.x, m.z) || 1;
    m.toss = m.tossTime = seconds;
    m.tossHeight = height;
    m.airborne = true;
    m.buried = false;
    m.vx = (m.x / d) * speed;
    m.vz = (m.z / d) * speed;
    this.events.push({ type: 'toss', monster: m });
  }

  private freeze(m: Monster, seconds: number = CONFIG.hazards.freeze): void {
    if (m.ice > 0 || m.hits > 0 || m.held || m.toss > 0) return;
    m.ice = seconds;
    m.vx *= 0.2;
    m.vz *= 0.2;
    m.airborne = m.buried = false;
    this.events.push({ type: 'freeze', monster: m });
  }

  private shatter(m: Monster): void {
    if (m.fuse < Infinity) return;
    m.fuse = 0;
    this.events.push({ type: 'shatter', monster: m });
  }

  private updateDisasters(dt: number): void {
    const c = CONFIG.hazards;
    const q = this.quake;
    if (q) {
      if (q.warn > 0) q.warn -= dt;
      else if ((q.left -= dt) <= 0) this.quake = null;
      else
        for (const m of this.monsters) {
          if (m.emergeLeft > 0 || m.y > 0.3 || m.buried || m.held) continue;
          // Земля ходит ходуном: всех на ногах мотает из стороны в сторону
          m.vx += (this.random() - 0.5) * 34 * dt;
          m.vz += (this.random() - 0.5) * 34 * dt;
          const cos = Math.cos(q.angle);
          const sin = Math.sin(q.angle);
          const s = -sin * m.x + cos * m.z;
          const p = crackPoint(q, s);
          const gap = Math.abs(cos * (m.x - p.x) + sin * (m.z - p.z));
          if (gap > c.quake.width + m.radius * 0.25 || m.fuse < Infinity || m.gold) continue;
          if (m.hits > 0 && m.rage > 0) continue;
          m.fuse = 0;
          this.events.push({ type: 'fell', monster: m });
        }
    }
    for (let i = this.geysers.length - 1; i >= 0; i--) {
      const g = this.geysers[i];
      if (g.warn > 0) {
        g.warn -= dt;
        continue;
      }
      g.left -= dt;
      if (g.left <= 0) this.geysers.splice(i, 1);
      for (const m of this.monsters)
        if (m.emergeLeft === 0 && !m.gold && Math.hypot(m.x - g.x, m.z - g.z) < c.geyser.radius + m.radius * 0.4)
          this.toss(m, c.geyser.height, 1.35, 2.5);
    }
    const burnt = (m: Monster) => m.emergeLeft === 0 && m.y < 0.4 && !m.buried && !m.gold && !m.held && m.rage <= 0 && m.fuse === Infinity;
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i];
      if ((p.left -= dt) <= 0) {
        this.pools.splice(i, 1);
        continue;
      }
      for (const m of this.monsters) if (burnt(m) && Math.hypot(m.x - p.x, m.z - p.z) < c.volcano.poolRadius + m.radius * 0.3) m.fuse = 0;
    }
    const r = this.river;
    if (r) {
      if ((r.left -= dt) <= 0) this.river = null;
      const total = c.volcano.riverSeconds;
      // Две секунды лава стекает с горы, потом прорывается через стену
      r.reach = clamp((total - r.left - 2) / 2.2, 0, 1) * c.volcano.riverReach;
      const cos = Math.cos(r.angle);
      const sin = Math.sin(r.angle);
      for (const m of this.monsters) {
        const along = m.x * cos + m.z * sin;
        const side = Math.abs(-m.x * sin + m.z * cos + Math.sin(along * 0.9) * 0.6);
        if (burnt(m) && along > this.radius - r.reach && side < c.volcano.riverWidth + m.radius * 0.3) m.fuse = 0;
      }
    }
  }

  // ── Союзники ──

  callAlly(): void {
    if (this.allyKinds.length === 0) {
      this.allyKinds = ['fire', 'gas', 'hammer'];
      // На первом уровне порядок всегда один: огонь, потом газ
      if (this.rules.attackScale > 0.57) this.allyKinds.sort(() => this.random() - 0.5);
    }
    const kind = this.allyKinds.shift()!;
    const a = this.aim + (this.random() < 0.5 ? -1 : 1) * (1.2 + this.random());
    const ally: Ally = { id: this.nextId++, kind, x: Math.cos(a) * 4.5, z: Math.sin(a) * 4.5, y: 15, heading: a, left: CONFIG.allies.seconds, clock: 0.4, walking: 0, active: false };
    this.allies.push(ally);
    this.events.push({ type: 'ally', ally });
  }

  private updateAllies(dt: number): void {
    const c = CONFIG.allies;
    if (this.alliesLeft > 0 && (this.allyTimer -= dt) <= 0 && this.monsters.length > 1 && this.allies.length === 0) {
      this.alliesLeft--;
      this.allyTimer = c.interval;
      this.callAlly();
    }
    const king = (m: Monster) => (m.hits > 0 ? 1.4 : 1);
    for (let i = this.clouds.length - 1; i >= 0; i--) if ((this.clouds[i].left -= dt) <= 0) this.clouds.splice(i, 1);
    for (const m of this.monsters) {
      if (m.emergeLeft > 0 || m.gold || m.fuse < Infinity) continue;
      const inside = !m.buried && this.clouds.some((q) => Math.hypot(q.x - m.x, q.z - m.z) < c.gas.radius);
      if (inside || m.sneeze > 0.3) {
        const before = m.sneeze;
        m.sneeze += dt * (inside ? 1 : 0.6);
        m.vx *= Math.exp(-3.5 * dt);
        m.vz *= Math.exp(-3.5 * dt);
        if (Math.floor(m.sneeze / 0.55) !== Math.floor(before / 0.55)) this.events.push({ type: 'sneeze', monster: m });
        if (m.sneeze > c.gas.sneeze[m.kind] * king(m)) {
          m.sneeze = 0;
          m.fuse = 0;
        }
      }
      m.burn = Math.max(0, m.burn - dt * 0.4);
    }
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const a = this.allies[i];
      a.active = false;
      a.left -= dt;
      a.walking = Math.max(0, a.walking - dt * 5);
      if (a.left <= 0) {
        if (a.y === 0) this.events.push({ type: 'allyLeave', ally: a });
        a.y += dt * (4 + a.y * 2);
        if (a.y > 18) this.allies.splice(i, 1);
        continue;
      }
      if (a.y > 0 && a.kind !== 'hammer') {
        a.y = Math.max(0, a.y - dt * Math.max(3, a.y * 1.9));
        continue;
      }
      let target: Monster | null = null;
      let near = Infinity;
      for (const m of this.monsters) {
        if (m.emergeLeft > 0 || m.gold || m.buried || m.fuse < Infinity || (a.kind === 'gas' && m.sneeze > 0.3)) continue;
        const d = Math.hypot(m.x - a.x, m.z - a.z);
        if (d < near) [near, target] = [d, m];
      }
      a.clock -= dt;
      const range = c[a.kind].range;
      if (a.kind === 'hammer' && a.y > 0) {
        // Летит в прыжке и бьёт молотом о землю
        a.y = Math.max(0, a.y - dt * Math.max(8, a.y * 2.5));
        if (a.y === 0) {
          a.clock = c.hammer.rest;
          this.events.push({ type: 'slam', ally: a });
          for (const m of this.monsters) {
            const d = Math.hypot(m.x - a.x, m.z - a.z);
            if (m.emergeLeft > 0 || m.gold || d > c.hammer.radius + m.radius) continue;
            if (m.hits > 0) m.fuse = Math.min(m.fuse, 0);
            else if (m.ice > 0) this.shatter(m);
            else this.toss(m, m.kind === 'large' ? 1.6 : 3.4, m.kind === 'large' ? 0.7 : 0.95, 5);
          }
        }
        continue;
      }
      if (!target) continue;
      const want = Math.atan2(target.z - a.z, target.x - a.x);
      a.heading = wrapAngle(a.heading + clamp(wrapAngle(want - a.heading), -7 * dt, 7 * dt));
      const stop = a.kind === 'fire' ? 3 : a.kind === 'gas' ? 6 : 2;
      if (near > stop) {
        a.walking = 1;
        a.x += Math.cos(want) * c.speed * dt;
        a.z += Math.sin(want) * c.speed * dt;
        // Не мешает астронавту и не лезет в стену
        const d = Math.hypot(a.x, a.z) || 1;
        const k = clamp(d, 2.4, 12) / d;
        a.x *= k;
        a.z *= k;
      }
      if (near > range) continue;
      if (a.kind === 'fire') {
        a.active = true;
        for (const m of this.monsters) {
          const d = Math.hypot(m.x - a.x, m.z - a.z);
          if (m.emergeLeft > 0 || m.gold || m.buried || m.rage > 0 || d > range + m.radius) continue;
          if (Math.abs(wrapAngle(Math.atan2(m.z - a.z, m.x - a.x) - a.heading)) > c.fire.halfAngle * DEG + m.radius / Math.max(1, d)) continue;
          m.ice = 0;
          m.burn += dt * 1.4;
          if (m.burn > c.fire.burn[m.kind] * king(m)) {
            m.burn = 0;
            m.fuse = Math.min(m.fuse, 0);
          }
        }
      } else if (a.kind === 'gas' && a.clock <= 0) {
        a.clock = c.gas.every;
        const cloud = { x: target.x, z: target.z, left: c.gas.seconds };
        this.clouds.push(cloud);
        this.events.push({ type: 'gas', cloud });
      } else if (a.kind === 'hammer' && a.clock <= 0) {
        a.y = 3.2;
        a.x += (target.x - a.x) * 0.75;
        a.z += (target.z - a.z) * 0.75;
      }
    }
  }

  private gainXp(n: number): void {
    this.xp += n;
    if (this.xp < this.cardCost) return;
    this.xp -= this.cardCost;
    this.cardsTaken++;
    const deck = PERKS.filter((p) => (p.trick ? !this.mods[p.id as 'mirror'] : p.id !== 'drone' || this.mods.drones < 3));
    const perks: Perk[] = [];
    // Одна карточка всегда из тех, что меняют игру
    const tricks = deck.filter((p) => p.trick);
    if (tricks.length) perks.push(...deck.splice(deck.indexOf(tricks[Math.floor(this.random() * tricks.length)]), 1));
    while (perks.length < 3) perks.push(deck.splice(Math.floor(this.random() * deck.length), 1)[0]);
    this.events.push({ type: 'cards', perks });
  }

  /** Игрок выбрал карточку */
  take(perk: Perk): void {
    const before = this.mods.shields;
    perk.apply(this.mods);
    this.shields += this.mods.shields - before;
    for (const m of this.monsters) {
      if (perk.id === 'slow') m.attackMaxSpeed *= 0.85;
      if (perk.id === 'pop') m.popSpeed *= 0.8;
    }
  }

  /** Повадки. true - обычное движение в этом шаге не нужно */
  private special(m: Monster, dt: number): boolean {
    const c = CONFIG.moves;
    const foe = this.nearest(m.x, m.z);
    const rx = m.x - foe.x;
    const rz = m.z - foe.z;
    const dist = Math.hypot(rx, rz) || 1;
    /** От середины поля: сколько осталось до стены */
    const far = Math.hypot(m.x, m.z);
    if (m.rolling > 0) {
      m.rolling = Math.max(0.01, m.rolling - dt);
      if (m.rolling > 0.02) {
        m.x += m.vx * dt;
        m.z += m.vz * dt;
        return true;
      }
    }
    if (m.trait === 'blink' && !m.gold) {
      m.clock = Math.max(0, m.clock - dt);
      const b = CONFIG.blink;
      if (m.lit && m.dazzle <= 0 && m.litTime > b.litSeconds && m.clock === 0 && dist > 4 && far < this.radius - m.radius - 1.2) {
        const [lo, hi] = b.angle;
        const a = Math.atan2(m.z, m.x) + (this.random() < 0.5 ? -1 : 1) * (lo + this.random() * (hi - lo));
        const from = { x: m.x, z: m.z };
        // Возникает не ближе, чем был: подло в спину не прыгает
        const d = Math.min(this.radius - m.radius - 1.4, Math.max(far, 7));
        m.x = Math.cos(a) * d;
        m.z = Math.sin(a) * d;
        // Вплотную к человеку не выскакивает
        const near = Math.hypot(m.x - foe.x, m.z - foe.z) || 1;
        if (near < 5) {
          m.x = foe.x + ((m.x - foe.x) / near) * 5;
          m.z = foe.z + ((m.z - foe.z) / near) * 5;
        }
        m.prevX = m.x;
        m.prevZ = m.z;
        m.vx = m.vz = 0;
        m.heading = m.prevHeading = a + Math.PI;
        m.clock = b.rest;
        m.lit = false;
        m.litTime = 0;
        this.events.push({ type: 'blink', monster: m, ...from });
        return true;
      }
    }
    if (m.trait === 'fly') m.y += (c.flyHeight + Math.sin(this.time * 2 + m.phase) * 0.35 - m.y) * Math.min(1, dt * 3);
    if (m.trait === 'bomb' && m.litTime > c.bombFuse) m.fuse = Math.min(m.fuse, 0);
    if (m.trait === 'dig') {
      m.clock -= dt;
      const can = dist > 5.5 && far < this.radius - m.radius - 0.5 && !m.lit;
      if (m.buried ? m.clock <= 0 || dist < 5 : m.clock <= 0 && can) {
        m.buried = !m.buried;
        m.clock = m.buried ? c.digTime : c.walkTime;
        this.events.push({ type: m.buried ? 'dig' : 'undig', monster: m });
      }
      if (m.buried) {
        const v = m.attackMaxSpeed * c.digBoost;
        m.vx += ((-rx / dist) * v - m.vx) * Math.min(1, dt * 4);
        m.vz += ((-rz / dist) * v - m.vz) * Math.min(1, dt * 4);
        m.x += m.vx * dt;
        m.z += m.vz * dt;
        return true;
      }
    }
    if (m.trait !== 'jump') {
      if (m.trait !== 'fly') m.y = Math.max(0, m.y - dt * 8);
      return false;
    }
    // Прыгуны: присел, прыгнул дугой, приземлился. В воздухе луч уже не действует
    m.clock -= dt;
    if (m.airborne) {
      const k = 1 - Math.max(0, m.clock) / c.jumpTime;
      m.y = Math.sin(k * Math.PI) * c.jumpHeight * (m.kind === 'large' ? 1.4 : 1);
      m.x += m.vx * dt;
      m.z += m.vz * dt;
      m.heading = Math.atan2(m.vz, m.vx);
      if (m.clock <= 0) {
        m.airborne = false;
        m.y = 0;
        m.clock = (m.lit ? 0.12 : c.jumpRest) * (m.kind === 'large' ? 1.5 : 1);
        m.vx *= 0.15;
        m.vz *= 0.15;
        this.events.push({ type: 'land', monster: m });
      }
      return true;
    }
    m.y = Math.max(0, m.y - dt * 8);
    if (m.thrown > 0) return false;
    m.vx *= Math.exp(-8 * dt);
    m.vz *= Math.exp(-8 * dt);
    m.x += m.vx * dt;
    m.z += m.vz * dt;
    if (m.lit) m.clock = Math.min(m.clock, 0.18);
    if (m.clock <= 0) {
      const side = this.sideStep(m, dist);
      const out = m.lit ? 1 : -1;
      const k = 1 / Math.hypot(1, side);
      // У самой стены разбежаться негде: прыжок наружу выходит вялый
      const room = clamp((this.radius - m.radius - far + 0.4) / 3.2, 0.3, 1);
      const v = m.lit ? c.jumpSpeed * 1.25 * room * Math.min(1.3, this.mods.power) : Math.min(c.jumpSpeed * 0.75, m.attackMaxSpeed * 2) * (m.kind === 'large' ? 0.75 : 1);
      m.vx = ((rx / dist) * out - (rz / dist) * side) * k * v;
      m.vz = ((rz / dist) * out + (rx / dist) * side) * k * v;
      m.airborne = true;
      m.clock = c.jumpTime;
      this.events.push({ type: 'jump', monster: m });
    }
    return true;
  }

  private burnFuses(dt: number): void {
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      if (m.fuse === Infinity) continue;
      m.fuse -= dt;
      if (m.fuse <= 0) this.pop(i, 0, 0, 0);
    }
  }

  private updateMeteors(dt: number): void {
    const c = CONFIG.meteor;
    if (this.rules.meteorInterval > 0 && this.monsters.length > 0) {
      this.meteorTimer -= dt;
      if (this.meteorTimer <= 0) {
        this.meteorTimer = this.rules.meteorInterval * (0.75 + this.random() * 0.5);
        const hazard = this.rules.hazards[Math.floor(this.random() * this.rules.hazards.length)];
        if (hazard === 'quake') {
          const q = CONFIG.hazards.quake;
          this.quake = { angle: this.random() * Math.PI * 2, off: 4 + this.random() * 4.5, warn: q.warn, left: q.open };
          this.events.push({ type: 'quake', quake: this.quake });
        } else if (hazard === 'geyser') {
          for (let i = 0; i < 4; i++) {
            const a = this.random() * Math.PI * 2;
            const r = 4.5 + this.random() * 7;
            const g = { x: Math.cos(a) * r, z: Math.sin(a) * r, warn: CONFIG.hazards.geyser.warn + i * 0.45, left: CONFIG.hazards.geyser.blow };
            this.clear(g, 1.2);
            this.geysers.push(g);
            if (i === 0) this.events.push({ type: 'geyser', geyser: g });
          }
        } else if (hazard === 'volcano') {
          // Река течёт со стороны горы
          this.river = { angle: CONFIG.hazards.volcano.angle * DEG, left: CONFIG.hazards.volcano.riverSeconds, reach: 0 };
          this.events.push({ type: 'volcano', river: this.river });
          for (let i = 0; i < CONFIG.hazards.volcano.bombs; i++) {
            const a = this.random() * Math.PI * 2;
            const r = c.minDistance + this.random() * (c.maxDistance - c.minDistance);
            this.meteors.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, left: c.warnSeconds + i * 0.55, kind: 'bomb' });
          }
        } else if (hazard === 'twister' || hazard === 'blizzard') {
          const twister = { x: 99, z: 99, angle: this.random() * Math.PI * 2, left: CONFIG.twister.seconds, ice: hazard === 'blizzard' };
          this.twisters.push(twister);
          this.events.push({ type: 'twister', twister });
        } else
          // С колец Сатурна прилетает сразу три глыбы
          for (let i = 0; i < (hazard === 'ice' ? 3 : 1); i++) {
            const a = this.random() * Math.PI * 2;
            const r = c.minDistance + this.random() * (c.maxDistance - c.minDistance);
            const meteor = { x: Math.cos(a) * r, z: Math.sin(a) * r, left: c.warnSeconds + i * 0.35, kind: hazard };
            this.meteors.push(meteor);
            if (i === 0) this.events.push({ type: 'meteorWarn', meteor });
          }
      }
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const s = this.meteors[i];
      s.left -= dt;
      if (s.left > 0) continue;
      this.meteors.splice(i, 1);
      this.events.push({ type: 'meteorHit', meteor: s });
      if (s.kind === 'bomb' || s.kind === 'lava') this.pools.push({ x: s.x, z: s.z, left: CONFIG.hazards.volcano.poolSeconds });
      for (let j = this.monsters.length - 1; j >= 0; j--) {
        const m = this.monsters[j];
        if (m.emergeLeft > 0) continue;
        const dx = m.x - s.x;
        const dz = m.z - s.z;
        const d = Math.hypot(dx, dz) || 0.01;
        if (d < c.killRadius + m.radius * 0.5) m.fuse = Math.min(m.fuse, 0);
        else if (d < c.pushRadius) {
          const k = (c.pushSpeed * (1 - d / c.pushRadius)) / d;
          m.vx += dx * k;
          m.vz += dz * k;
        }
      }
    }
  }

  /** Человека задели: минус сердце и волна, которая всех отбрасывает. Без сердец - проигрыш */
  private hurt(m: Monster, at: Walker = this.nearest(m.x, m.z)): void {
    if (this.status !== 'playing') return;
    if (this.shields <= 0) {
      this.status = 'lost';
      this.events.push({ type: 'lose', monster: m });
      return;
    }
    this.shields--;
    this.hitsTaken++;
    this.balls.length = 0;
    for (const o of this.monsters) {
      const d = Math.hypot(o.x - at.x, o.z - at.z) || 1;
      if (d > 8 || o.emergeLeft > 0) continue;
      const v = o.hits ? 4 : 7;
      o.vx = ((o.x - at.x) / d) * v;
      o.vz = ((o.z - at.z) / d) * v;
      o.dazzle = 0.8;
      o.rage = 0;
      o.buried = o.airborne = false;
      o.move = '';
    }
    this.events.push({ type: 'shield', x: at.x, z: at.z });
    // Осталось последнее сердце: подмога прилетает сама, один раз за уровень
    if (this.shields === 0 && !this.rescued && this.spawner) {
      this.rescued = true;
      this.callAlly();
    }
  }

  private checkEnd(): void {
    const goal = this.rules.goal;
    // Бесконечный режим: каждые полторы минуты приходит король
    if (this.rules.amount > 1e6 && !this.king && (this.kingTimer -= STEP) <= 0) {
      this.king = this.climbOut('large', true);
      if (this.king) {
        this.kingTimer = 90;
        this.events.push({ type: 'king', monster: this.king });
      }
    }
    if (!this.invulnerable) {
      for (const m of this.monsters) {
        if (m.emergeLeft > 0 || m.gold || m.fuse < Infinity || m.buried || m.held || m.toss > 0 || m.ice > 0 || m.move === 'up') continue;
        const foe = this.nearest(m.x, m.z);
        if (Math.hypot(m.x - foe.x, m.z - foe.z) <= m.radius + CONFIG.human.radius) {
          if (m.fake) {
            m.fuse = 0;
            continue;
          }
          this.hurt(m);
          return;
        }
      }
    }
    if (this.spawner && goal === 'survive' ? this.time >= this.rules.amount : (goal === 'collect' || goal === 'gold') && this.collected >= this.rules.amount) {
      this.status = 'won';
      this.events.push({ type: 'win' });
      return;
    }
    if ((goal === 'clear' || goal === 'boss') && this.spawner?.done && this.monsters.every((m) => m.gold || m.fake)) {
      if (this.rules.kingHits > 0 && !this.king) {
        this.king = this.climbOut('large', true);
        if (this.king) this.events.push({ type: 'king', monster: this.king });
        return;
      }
      this.status = 'won';
      this.events.push({ type: 'win' });
    }
  }
}
