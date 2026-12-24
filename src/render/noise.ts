import * as THREE from 'three';
import { lerp, makeRandom } from '../sim/math';

const rnd = makeRandom(20260);
const TABLE = new Float32Array(65536);
for (let i = 0; i < TABLE.length; i++) TABLE[i] = rnd();

const fade = (t: number) => t * t * (3 - 2 * t);
const at = (x: number, y: number) =>
  TABLE[(Math.imul(x, 374761393) + Math.imul(y, 668265263)) & 65535];

/** Гладкий шум 0..1 */
export function noise2(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = fade(x - xi);
  const v = fade(y - yi);
  return lerp(
    lerp(at(xi, yi), at(xi + 1, yi), u),
    lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u),
    v,
  );
}

/** Гладкий шум 0..1 в объёме */
export function noise3(x: number, y: number, z: number): number {
  const zi = Math.floor(z);
  const w = fade(z - zi);
  return lerp(noise2(x + zi * 37.3, y + zi * 17.7), noise2(x + (zi + 1) * 37.3, y + (zi + 1) * 17.7), w);
}

/** Сумма нескольких слоёв шума, примерно -1..1 */
export function fbm(x: number, y: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += (noise2(x, y) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    x = x * 2.03 + 11.7;
    y = y * 2.03 + 5.1;
  }
  return sum / norm;
}

/**
 * Бесшовная текстура реголита: в rg - наклон поверхности (для рельефа),
 * в b - пятна яркости, в a - крупная зернистость.
 */
export function createRegolithTexture(size = 512): THREE.DataTexture {
  const h = new Float32Array(size * size);
  const wrapNoise = (x: number, y: number, period: number, seed: number) => {
    const fx = (x / size) * period;
    const fy = (y / size) * period;
    const xi = Math.floor(fx);
    const yi = Math.floor(fy);
    const u = fade(fx - xi);
    const v = fade(fy - yi);
    const g = (a: number, b: number) => at((a % period) + seed * 131, (b % period) + seed * 77);
    return lerp(lerp(g(xi, yi), g(xi + 1, yi), u), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), u), v);
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let v = 0;
      v += wrapNoise(x, y, 8, 1) * 0.5;
      v += wrapNoise(x, y, 24, 2) * 0.28;
      v += wrapNoise(x, y, 70, 3) * 0.16;
      v += wrapNoise(x, y, 180, 4) * 0.09;
      h[y * size + x] = v;
    }
  // Мелкие кратеры и камешки
  const r = makeRandom(99);
  for (let i = 0; i < 420; i++) {
    const big = r() < 0.35;
    const cx = r() * size;
    const cy = r() * size;
    const rad = big ? 5 + r() ** 2 * 20 : 1.5 + r() * 3;
    const depth = big ? -0.012 * rad : 0.05 * rad;
    const ext = Math.ceil(rad * 1.6);
    for (let oy = -ext; oy <= ext; oy++)
      for (let ox = -ext; ox <= ext; ox++) {
        const d = Math.hypot(ox, oy) / rad;
        if (d > 1.6) continue;
        const px = (Math.floor(cx + ox) + size) % size;
        const py = (Math.floor(cy + oy) + size) % size;
        const bowl = d < 1 ? (1 - d * d) * depth : 0;
        const rim = big ? Math.exp(-(((d - 1) / 0.2) ** 2)) * -depth * 0.45 : 0;
        h[py * size + px] += bowl + rim;
      }
  }
  const data = new Uint8Array(size * size * 4);
  const s = 5.5;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = h[y * size + ((x + 1) % size)] - h[y * size + ((x - 1 + size) % size)];
      const dy = h[((y + 1) % size) * size + x] - h[((y - 1 + size) % size) * size + x];
      const k = i * 4;
      data[k] = THREE.MathUtils.clamp(128 - dx * s * 127, 0, 255);
      data[k + 1] = THREE.MathUtils.clamp(128 - dy * s * 127, 0, 255);
      data[k + 2] = THREE.MathUtils.clamp(h[i] * 235, 0, 255);
      data[k + 3] = TABLE[i & 65535] * 255;
    }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
