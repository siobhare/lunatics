import type { World } from './sim/world';

/** Чем показать действие: анимированная мышь (или палец на телефоне) */
export type Gesture = 'move' | 'light' | 'click' | 'hold' | 'grab' | 'orbit' | 'walk';

interface Step {
  icon: Gesture;
  mouse: string;
  touch: string;
  /** Лунатики вылезают только там, где они нужны */
  wave?: boolean;
  done(t: Tutor, w: World): boolean;
}

const STEPS: Step[] = [
  { icon: 'move', mouse: 'Поведите мышкой по кругу', touch: 'Крутите правый джойстик: это фонарь', done: (t) => t.turned > 3 },
  { icon: 'walk', mouse: 'Ходите клавишами W A S D', touch: 'Ходите левым джойстиком', done: (t) => t.walked > 4 },
  { icon: 'light', mouse: 'Светите на лунатика, пока он не лопнет о стену', touch: 'Светите на лунатика, пока он не лопнет о стену', wave: true, done: (_, w) => w.popped > 0 },
  { icon: 'click', mouse: 'Щёлкните левой кнопкой: вспышка', touch: 'Нажмите «Вспышка»', done: (t, w) => w.tally.flash > t.flashes },
  { icon: 'hold', mouse: 'Держите левую кнопку: турболуч', touch: 'Держите «Турбо»', done: (t) => t.turbo > 0.7 },
  { icon: 'grab', mouse: 'Правой кнопкой схватите бочку или камень, взмахните и отпустите', touch: 'Держите «Схватить», поверните правый джойстик и отпустите', done: (t) => t.throws > 0 },
  { icon: 'orbit', mouse: 'Нажмите Q или E: камера повернётся', touch: 'Проведите двумя пальцами: камера повернётся', done: (t) => t.orbited > 0.35 },
];

/** Обучение действием: ждёт, пока игрок сам повторит показанное. Проиграть в это время нельзя */
export class Tutor {
  private index = 0;
  private since = 0;
  turned = 0;
  turbo = 0;
  flashes = 0;
  throws = 0;
  orbited = 0;
  walked = 0;
  private aim: number;
  private yaw: number;

  constructor(private readonly world: World, yaw: number) {
    this.aim = world.aim;
    this.yaw = yaw;
    world.hold = world.invulnerable = true;
  }

  get step(): Step | null {
    return STEPS[this.index] ?? null;
  }
  get progress(): [number, number] {
    return [this.index, STEPS.length];
  }

  threw(): void {
    if (this.step?.icon === 'grab') this.throws++;
  }

  /** Возвращает true, когда шаг только что выполнен */
  update(dt: number, yaw: number): boolean {
    const w = this.world;
    const s = this.step;
    if (!s) return false;
    const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    this.turned += turn(w.aim, this.aim);
    this.aim = w.aim;
    if (s.icon === 'orbit') this.orbited += turn(yaw, this.yaw);
    this.yaw = yaw;
    if (s.icon === 'walk') this.walked += Math.hypot(w.me.vx, w.me.vz) * dt;
    if (w.turbo && s.icon === 'hold') this.turbo += dt;
    this.since += dt;
    // Один лунатик вышел - остальные ждут
    w.hold = !s.wave || w.monsters.length > 0;
    if (s.icon === 'click') w.charge = w.flashCost;
    if (this.since < 0.8 || !s.done(this, w)) return false;
    this.index++;
    this.since = 0;
    this.flashes = w.tally.flash;
    if (!this.step) this.finish();
    return true;
  }

  finish(): void {
    this.index = STEPS.length;
    this.world.hold = this.world.invulnerable = false;
  }
}
