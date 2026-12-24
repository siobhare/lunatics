export type PlanetId = 'moon' | 'venus' | 'mars' | 'mercury' | 'io' | 'europa' | 'iapetus' | 'miranda' | 'triton' | 'pluto' | 'jungle' | 'abyss';
type RGB = [number, number, number];

/** Как выглядит планета: свет, цвета и дымка у горизонта */
export interface PlanetLook {
  sun: number;
  sunPower: number;
  skyLight: number;
  groundLight: number;
  ambient: number;
  /** Летает в воздухе: искры, снег, пепел, светлячки */
  air: { color: RGB; rise: number; size: number };
  /** Цвет камней */
  rock: RGB;
  /** Дымка на краю планеты и её сила: на безвоздушных нет */
  haze: RGB;
  hazePower: number;
  /** Свет из глубины нор */
  burrow: RGB;
}

export const LOOKS: Record<PlanetId, PlanetLook> = {
  moon: {
    sun: 0xd6e2ff, sunPower: 1.5, skyLight: 0x9db8ff, groundLight: 0x3c3f58, ambient: 0.5, air: { color: [0.5,0.8,1.6], rise: 0.1, size: 0.05 },
    rock: [1, 1, 1], haze: [0, 0, 0], hazePower: 0, burrow: [0.1, 0.5, 0.35],
  },
  venus: {
    sun: 0xffc27a, sunPower: 1.1, skyLight: 0xffb765, groundLight: 0x5a2410, ambient: 0.65, air: { color: [2.6,0.8,0.15], rise: 0.9, size: 0.07 },
    rock: [1.05, 0.62, 0.4], haze: [0.42, 0.21, 0.06], hazePower: 1, burrow: [1.4, 0.32, 0.03],
  },
  mars: {
    sun: 0xffe0c0, sunPower: 1.5, skyLight: 0xf0a888, groundLight: 0x4c2820, ambient: 0.55, air: { color: [0.9,0.5,0.3], rise: 0.05, size: 0.05 },
    rock: [1.35, 0.68, 0.46], haze: [0.36, 0.17, 0.1], hazePower: 0.85, burrow: [0.65, 0.16, 0.05],
  },
  iapetus: {
    sun: 0xf0f2ff, sunPower: 1.35, skyLight: 0xc8d2ff, groundLight: 0x4a4440, ambient: 0.42, air: { color: [0.7,1.1,1.8], rise: -0.25, size: 0.05 },
    rock: [1.2, 1.25, 1.35], haze: [0, 0, 0], hazePower: 0, burrow: [0.08, 0.4, 0.9],
  },
  mercury: {
    sun: 0xfff0c8, sunPower: 2.2, skyLight: 0xffd8a0, groundLight: 0x4a3c30, ambient: 0.45, air: { color: [1.6,1.1,0.4], rise: 0.5, size: 0.05 },
    rock: [1.15,1,0.8], haze: [0,0,0], hazePower: 0, burrow: [1.2,0.6,0.1],
  },
  io: {
    sun: 0xfff2c0, sunPower: 1.4, skyLight: 0xffe07a, groundLight: 0x5a3a18, ambient: 0.55, air: { color: [2.4,1.5,0.2], rise: 0.8, size: 0.06 },
    rock: [1.5,1.25,0.45], haze: [0.2,0.16,0.02], hazePower: 0.35, burrow: [1.6,0.5,0.05],
  },
  europa: {
    sun: 0xe8f4ff, sunPower: 1.4, skyLight: 0xa8d4ff, groundLight: 0x3a5a78, ambient: 0.6, air: { color: [0.8,1.3,2], rise: -0.5, size: 0.06 },
    rock: [1.4,1.7,2], haze: [0,0,0], hazePower: 0, burrow: [0.1,0.7,1.3],
  },
  miranda: {
    sun: 0xe0fff8, sunPower: 1.3, skyLight: 0x9cf0e8, groundLight: 0x2c4450, ambient: 0.5, air: { color: [0.4,1.4,1.2], rise: 0.15, size: 0.05 },
    rock: [0.95,1.25,1.25], haze: [0,0,0], hazePower: 0, burrow: [0.1,0.9,0.7],
  },
  triton: {
    sun: 0xf4e4ff, sunPower: 1.25, skyLight: 0xc0b8ff, groundLight: 0x4a3450, ambient: 0.55, air: { color: [1.4,0.9,1.6], rise: -0.4, size: 0.06 },
    rock: [1.5,1.2,1.35], haze: [0.03,0.04,0.1], hazePower: 0.4, burrow: [0.7,0.2,1.1],
  },
  pluto: {
    sun: 0xffeedc, sunPower: 1.2, skyLight: 0xd8c4ff, groundLight: 0x4a3830, ambient: 0.5, air: { color: [1.1,1,1.4], rise: -0.3, size: 0.05 },
    rock: [1.35,1.05,0.85], haze: [0.04,0.05,0.12], hazePower: 0.5, burrow: [0.9,0.4,0.2],
  },
  jungle: {
    sun: 0xffc8f0, sunPower: 1.0, skyLight: 0x7affd0, groundLight: 0x3a1a5a, ambient: 0.7, air: { color: [0.5,2.4,1.2], rise: 0.35, size: 0.09 },
    rock: [0.7,0.6,1.3], haze: [0.05,0.12,0.16], hazePower: 0.7, burrow: [0.2,1.6,0.8],
  },
  abyss: {
    sun: 0xffc890, sunPower: 1.5, skyLight: 0xff9a5a, groundLight: 0x2a1050, ambient: 0.5, air: { color: [2.2,0.9,2.4], rise: 0.6, size: 0.07 },
    rock: [0.8,0.6,1.1], haze: [0,0,0], hazePower: 0, burrow: [1.5,0.3,1.6],
  },
};
