import { len } from './globe/vec';
import type { World } from './globe/world';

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
  { icon: 'light', mouse: 'Светите на лунатика и не отпускайте, пока он не улетит в космос', touch: 'Светите на лунатика и не отпускайте, пока он не улетит в космос', wave: true, done: (_, w) => w.kills > 0 },
  { icon: 'click', mouse: 'Щёлкните левой кнопкой: вспышка', touch: 'Нажмите «Вспышка»', done: (t, w) => w.tally.flash > t.flashes },
  { icon: 'hold', mouse: 'Держите левую кнопку: турболуч', touch: 'Держите «Турбо»', done: (t) => t.turbo > 0.7 },
  { icon: 'grab', mouse: 'Подойдите к бочке или камню, правой кнопкой схватите и ещё раз бросьте', touch: 'Подойдите к бочке или камню, нажмите 🧲 и ещё раз, чтобы бросить', done: (t) => t.throws > 0 },
  { icon: 'orbit', mouse: 'Нажмите Q или E: камера повернётся', touch: '', done: (t) => t.orbited > 0.35 },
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

  private readonly steps: Step[];

  constructor(private readonly world: World, yaw: number, touch: boolean) {
    // Без надписи для телефона шаг пропускаем: камеру там не вращают
    this.steps = STEPS.filter((s) => !touch || s.touch);
    this.aim = world.aim;
    this.yaw = yaw;
    world.hold = true;
  }

  get step(): Step | null {
    return this.steps[this.index] ?? null;
  }
  get progress(): [number, number] {
    return [this.index, this.steps.length];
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
    if (s.icon === 'walk') this.walked += len(w.me.v) * dt;
    if (w.turbo && s.icon === 'hold') this.turbo += dt;
    this.since += dt;
    // Один лунатик вышел - остальные ждут
    w.hold = !s.wave || w.monsters.length > 0;
    if (s.icon === 'click') w.power = w.flashCost;
    if (this.since < 0.8 || !s.done(this, w)) return false;
    this.index++;
    this.since = 0;
    this.flashes = w.tally.flash;
    if (!this.step) this.finish();
    return true;
  }

  finish(): void {
    this.index = this.steps.length;
    this.world.hold = false;
  }
}
