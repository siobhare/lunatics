import type { QualityName } from './render/pipeline';

/** Кадр длиннее этого - уже не 60 FPS */
const SLOW = 1 / 52;
const WINDOW = 1.5;

/**
 * Следит за временем кадра. Если кадров мало, пробует самое низкое качество:
 * стало быстрее - подбирает лучшее из тех, что держат 60 FPS; не стало - значит,
 * кадры ограничивает не игра (экономия энергии в браузере или монитор на 30 Гц),
 * и тогда возвращает полную красоту.
 */
export class AutoQuality {
  level: QualityName = 'high';
  /** Внешний предел FPS, если он обнаружен */
  cap = 0;
  private stage: 'watch' | 'probe' | 'middle' | 'done' = 'watch';
  private time = 0;
  private frames = 0;
  private skip = 1.5;
  private slow = 0;

  /** Телефон: начинаем со средней графики и при нехватке кадров опускаем до низкой */
  phone(): QualityName {
    return this.go('middle', 'medium');
  }

  /** Передаёт время кадра; возвращает новое качество, если его пора сменить */
  frame(dt: number): QualityName | null {
    if (this.stage === 'done' || dt > 0.5) return null;
    // После смены качества первые кадры не показательны: собираются шейдеры
    if (this.skip > 0) {
      this.skip -= dt;
      return null;
    }
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW) return null;
    const mean = this.time / this.frames;
    this.time = this.frames = 0;
    if (this.stage === 'watch') {
      if (mean <= SLOW) return null;
      this.slow = mean;
      return this.go('probe', 'low');
    }
    if (this.stage === 'probe') {
      if (mean < this.slow * 0.88) return mean <= SLOW ? this.go('middle', 'medium') : this.go('done', 'low');
      this.cap = Math.round(1 / mean);
      return this.go('done', 'high');
    }
    return mean <= SLOW ? this.go('done', 'medium') : this.go('done', 'low');
  }

  private go(stage: 'probe' | 'middle' | 'done', level: QualityName): QualityName {
    this.stage = stage;
    this.skip = 1;
    return (this.level = level);
  }
}
