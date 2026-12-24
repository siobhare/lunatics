import { CONFIG, type MonsterKind } from '../config';
import type { LevelParams } from '../levels';
import { lerp } from './math';

/** Порядок появления: сначала маленькие, потом средние, потом большие, с перекрытием */
export function buildQueue(counts: Record<MonsterKind, number>): MonsterKind[] {
  const slots: { kind: MonsterKind; at: number }[] = [];
  for (const kind of ['small', 'medium', 'large'] as const) {
    const [from, to] = CONFIG.spawn.order[kind];
    const n = counts[kind];
    for (let i = 0; i < n; i++) slots.push({ kind, at: lerp(from, to, (i + 0.5) / n) });
  }
  return slots.sort((a, b) => a.at - b.at).map((s) => s.kind);
}

/** Кратер у стены: направление на него из центра площадки */
export interface Crater {
  nx: number;
  nz: number;
}

export function createCraters(): Crater[] {
  const n = CONFIG.craters.count;
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    return { nx: Math.cos(a), nz: Math.sin(a) };
  });
}

/** Где окажется монстр данного размера, вылезая из этого кратера */
export function craterExit(c: Crater, radius: number): { x: number; z: number } {
  const d = CONFIG.arena.radius - radius - CONFIG.craters.wallGap;
  return { x: c.nx * d, z: c.nz * d };
}

/** Решает, когда пора выпускать следующего монстра. Где именно - решает World */
export class Spawner {
  readonly total: number;
  private readonly queue: MonsterKind[];
  private next = 0;
  private elapsed = 0;
  private timer = CONFIG.spawn.firstDelay;

  constructor(private readonly level: LevelParams) {
    this.queue = buildQueue(level.counts);
    this.total = this.queue.length;
  }

  get spawned(): number {
    return this.next;
  }

  get done(): boolean {
    return this.next >= this.queue.length;
  }

  /** Пауза перед следующим монстром: к концу уровня темп нарастает */
  get interval(): number {
    const progress = this.next / Math.max(1, this.queue.length - 1);
    const hurry = this.level.amount > 1e6 ? 1 / (1 + this.elapsed / 150) : 1;
    return lerp(this.level.spawnIntervalStart, this.level.spawnIntervalEnd, Math.min(1, progress)) * hurry;
  }

  /** Возвращает класс монстра, если пора его выпускать, иначе null */
  tick(dt: number, onField: number, elapsed = 0): MonsterKind | null {
    // «Продержись» и «собери»: монстры не кончаются, их всё больше
    const endless = this.level.goal !== 'clear' && this.level.goal !== 'boss';
    if (endless && this.next >= this.queue.length - 1) this.next = Math.floor(this.queue.length * 0.4);
    this.elapsed = elapsed;
    if (this.done) return null;
    this.timer -= dt;
    if (onField === 0) this.timer = Math.min(this.timer, CONFIG.spawn.emptyFieldDelay);
    if (this.timer > 0 || onField >= this.level.maxOnField + (this.level.amount > 1e6 ? this.elapsed / 40 : 0)) return null;
    return this.queue[this.next];
  }

  /** World сообщает, что место нашлось и монстр появился */
  confirm(): void {
    this.next++;
    this.timer = this.interval;
  }
}
