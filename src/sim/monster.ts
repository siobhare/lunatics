import { CONFIG, type MonsterKind } from '../config';
import { DEG } from './math';

export type Trait = 'walk' | 'jump' | 'fly' | 'bomb' | 'ghost' | 'roll' | 'dig' | 'split' | 'blink';

/** Повадки по номеру вида */
export const TRAITS: Record<MonsterKind, Trait[]> = {
  small: ['walk', 'walk', 'walk', 'jump', 'fly', 'bomb', 'ghost', 'walk', 'blink'],
  medium: ['walk', 'walk', 'walk', 'roll', 'fly', 'dig', 'split', 'blink'],
  large: ['walk', 'walk', 'walk', 'jump', 'fly', 'walk'],
};

export interface Monster {
  id: number;
  kind: MonsterKind;
  /** Номер вида внутри класса (0..2). Влияет только на внешность и голос */
  species: number;
  /** Индивидуальные параметры: класс плюс небольшой разброс */
  radius: number;
  mass: number;
  attackAccel: number;
  attackMaxSpeed: number;
  fleeAccel: number;
  fleeMaxSpeed: number;
  popSpeed: number;
  turnSpeed: number;
  emergeTime: number;

  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Куда смотрит тело, угол atan2(z, x) */
  heading: number;

  trait: Trait;
  /** Высота над грунтом: прыжок или полёт */
  y: number;
  /** Таймер повадки: отдых перед прыжком, полёт, рытьё */
  clock: number;
  /** В прыжке, под землёй, катится клубком, схвачен игроком */
  airborne: boolean;
  buried: boolean;
  rolling: number;
  held: boolean;
  /** Брошен игроком: столько секунд сбивает других */
  thrown: number;
  /** Подброшен: сколько секунд ещё лететь и как высоко */
  toss: number;
  tossTime: number;
  tossHeight: number;
  /** Заморожен, обожжён, надышался газа: секунды */
  ice: number;
  burn: number;
  sneeze: number;
  /** Личная хитрость 0..1 и фаза виляния */
  cunning: number;
  phase: number;
  /** Король: сколько ударов ещё выдержит (0 - обычный монстр) и сколько секунд в ярости */
  hits: number;
  rage: number;
  /** Прижат к стене или горе лучом; сколько метров на него уже набежали */
  pinned: boolean;
  squeeze: number;
  /** Двойник Главного чёрта: тает в луче */
  fake: boolean;
  /** Приём короля: целится, таранит, взмыл, пикирует; сколько осталось и сколько света получил */
  move: '' | 'aim' | 'rush' | 'up' | 'dive';
  moveLeft: number;
  moveHeat: number;
  /** Золотой: не нападает и не входит в счёт уровня */
  gold: boolean;
  /** Сколько секунд осталось гулять золотому */
  stayLeft: number;
  /** Сколько секунд осталось быть ослеплённым вспышкой */
  dazzle: number;
  /** Обречён: лопнет через столько секунд от соседнего взрыва */
  fuse: number;

  /** Состояние на прошлом шаге: по нему рендер сглаживает движение */
  prevX: number;
  prevZ: number;
  prevHeading: number;

  /** Сколько секунд осталось вылезать из кратера. 0 - монстр в игре */
  emergeLeft: number;
  /** Светит ли на него луч прямо сейчас */
  lit: boolean;
  /** Сколько секунд подряд он под лучом */
  litTime: number;
}

export function createMonster(
  id: number,
  kind: MonsterKind,
  x: number,
  z: number,
  random: () => number,
  mods: { attackScale: number; popScale: number; cunning: number },
): Monster {
  const p = CONFIG.monsters[kind];
  const v = CONFIG.variation;
  const vary = (value: number, spread: number) => value * (1 + (random() * 2 - 1) * spread);

  const radius = vary(p.radius, v.radius);
  const heading = Math.atan2(-z, -x);
  const c = CONFIG.cunning;
  const species = Math.floor(random() * 3);
  const wit = random() < c.simpletons ? 0.15 : 0.75 + random() * 0.4;
  return {
    id,
    kind,
    species,
    trait: TRAITS[kind][species],
    y: 0,
    clock: random(),
    airborne: false,
    buried: false,
    rolling: 0,
    held: false,
    thrown: 0,
    toss: 0,
    tossTime: 1,
    tossHeight: 0,
    ice: 0,
    burn: 0,
    sneeze: 0,
    radius,
    // Крупный экземпляр тяжелее: масса растёт как куб размера
    mass: p.mass * (radius / p.radius) ** 3,
    attackAccel: vary(p.attackAccel, v.motion) * mods.attackScale,
    attackMaxSpeed: vary(p.attackMaxSpeed, v.motion) * mods.attackScale,
    fleeAccel: vary(p.fleeAccel, v.motion),
    fleeMaxSpeed: vary(p.fleeMaxSpeed, v.motion),
    popSpeed: vary(p.popSpeed, v.popSpeed) * mods.popScale,
    turnSpeed: p.turnSpeed * DEG,
    emergeTime: p.emergeTime,
    x,
    z,
    vx: 0,
    vz: 0,
    heading,
    cunning: mods.cunning * c.agility[kind] * wit,
    phase: random() * Math.PI * 2,
    hits: 0,
    rage: 0,
    fake: false,
    pinned: false,
    squeeze: 0,
    move: '',
    moveLeft: 0,
    moveHeat: 0,
    gold: false,
    stayLeft: 0,
    dazzle: 0,
    fuse: Infinity,
    prevX: x,
    prevZ: z,
    prevHeading: heading,
    emergeLeft: p.emergeTime,
    lit: false,
    litTime: 0,
  };
}
