import { CONFIG, type MonsterKind } from './config';
import { World } from './sim/world';

export interface FpsResult {
  average: number;
  /** FPS в худшем проценте кадров: показывает, есть ли подёргивания */
  low: number;
  /** Сколько миллисекунд процессор тратит на кадр. Для 60 FPS бюджет 16.7 */
  cpuMs: number;
  /** Сколько миллисекунд тратит видеокарта. null - браузер не сообщает */
  gpuMs: number | null;
}

const MIX: MonsterKind[] = ['small', 'small', 'medium', 'medium', 'large'];

/** Держит на площадке полное число монстров и записывает время каждого кадра */
export class FpsTest {
  readonly world = new World(null, { seed: 5, invulnerable: true });
  private elapsed = 0;
  private spawned = 0;
  private readonly frames: number[] = [];
  private cpu = 0;

  constructor() {
    this.refill();
  }

  get progress(): number {
    const { warmupSeconds, measureSeconds } = CONFIG.fpsTest;
    return Math.min(1, this.elapsed / (warmupSeconds + measureSeconds));
  }

  /** Вызывается перед физикой: ведёт луч по кругу и заменяет лопнувших */
  update(): void {
    this.world.targetAim = this.world.time * 0.9;
    this.refill();
  }

  /** Возвращает результат, когда замер окончен */
  record(frameSeconds: number, cpuMs: number, gpuMs: number | null): FpsResult | null {
    const { warmupSeconds, measureSeconds } = CONFIG.fpsTest;
    this.elapsed += frameSeconds;
    if (this.elapsed < warmupSeconds) return null;
    this.frames.push(frameSeconds);
    this.cpu += cpuMs;
    if (this.elapsed < warmupSeconds + measureSeconds) return null;
    const sorted = [...this.frames].sort((a, b) => b - a);
    const worst = sorted.slice(0, Math.max(1, Math.round(sorted.length / 100)));
    const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
    return {
      average: this.frames.length / sum(this.frames),
      low: worst.length / sum(worst),
      cpuMs: this.cpu / this.frames.length,
      gpuMs,
    };
  }

  private refill(): void {
    while (this.world.monsters.length < CONFIG.fpsTest.monsters) {
      const n = this.spawned++;
      const a = n * 2.4; // золотой угол: равномерно по кругу
      const r = 0.55 + 0.35 * ((n * 0.618) % 1);
      this.world.addMonster(
        MIX[n % MIX.length],
        Math.cos(a) * r * this.world.radius * 0.95,
        Math.sin(a) * r * this.world.radius * 0.95,
        true,
      ).species = n % 3;
    }
  }
}

/** Объясняет простыми словами, что ограничивает кадры */
export function explain(r: FpsResult, lowest: boolean): string {
  if (r.average >= 55) return 'Всё в порядке: игра идёт плавно.';
  const work = Math.max(r.cpuMs, r.gpuMs ?? 0);
  if (r.gpuMs !== null && work < (1000 / r.average) * 0.6)
    return `Игра успевает рисовать быстрее, но браузер или монитор не даёт больше ${Math.round(r.average)} кадров. Проверьте в браузере режим экономии энергии и частоту монитора в Windows.`;
  if (r.gpuMs !== null && r.gpuMs > r.cpuMs) return lowest
      ? 'Не успевает видеокарта, а графика уже самая низкая. Проверьте, что в браузере включено аппаратное ускорение.'
      : 'Не успевает видеокарта. Поставьте графику «Средняя» или «Низкая».';
  if (r.cpuMs > 1000 / 60) return 'Не успевает процессор. Закройте тяжёлые программы и вкладки.';
  if (lowest) return 'Похоже, кадры ограничивает браузер или монитор.';
  return 'Попробуйте графику «Низкая»: если FPS не вырастет, кадры ограничивает браузер или монитор.';
}
