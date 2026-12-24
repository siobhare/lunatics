import { makeRandom } from '../sim/math';

interface Theme {
  bpm: number;
  /** Нота «до» темы в герцах */
  root: number;
  scale: number[];
  /** Ступени четырёх аккордов */
  chords: number[];
  /** Чем играет мелодия: терменвокс, стеклянные колокольчики, жужжалка, флейта */
  lead: 'theremin' | 'glass' | 'buzz' | 'flute';
  /** Несоразмерность частот звона: чем дальше от целого, тем инопланетнее */
  ring: number;
  drums: number;
  seed: number;
}

const T = (bpm: number, root: number, scale: number[], chords: number[], lead: Theme['lead'], ring: number, drums: number, seed: number): Theme => ({ bpm, root, scale, chords, lead, ring, drums, seed });
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const PHRYGIAN = [0, 1, 4, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const WHOLE = [0, 2, 4, 6, 8, 10];
const HARMONIC = [0, 2, 3, 5, 7, 8, 11];
const PENTA = [0, 2, 4, 7, 9];
const JAPAN = [0, 1, 5, 7, 8];
const MIXO = [0, 2, 4, 5, 7, 9, 10];

/** У каждой планеты своя мелодия, лад и темп */
export const THEMES: Record<string, Theme> = {
  menu: T(92, 110, LYDIAN, [0, 4, 1, 4], 'theremin', 2.76, 0, 3),
  moon: T(118, 110, LYDIAN, [0, 1, 4, 0], 'theremin', 2.76, 1, 21),
  mars: T(126, 98, PHRYGIAN, [0, 1, 0, 6], 'buzz', 1.41, 2, 32),
  venus: T(108, 92.5, HARMONIC, [0, 5, 3, 4], 'theremin', 3.52, 3, 43),
  mercury: T(140, 116.5, MIXO, [0, 6, 3, 0], 'buzz', 2.41, 1, 54),
  io: T(132, 87.3, PHRYGIAN, [0, 0, 1, 5], 'buzz', 1.73, 3, 65),
  europa: T(104, 130.8, DORIAN, [0, 3, 0, 4], 'glass', 3.01, 1, 76),
  iapetus: T(112, 103.8, JAPAN, [0, 2, 3, 1], 'flute', 2.76, 2, 87),
  miranda: T(120, 110, WHOLE, [0, 2, 4, 2], 'glass', 2.24, 1, 98),
  triton: T(100, 123.5, PENTA, [0, 3, 1, 4], 'flute', 3.52, 3, 109),
  pluto: T(96, 98, DORIAN, [0, 5, 3, 6], 'glass', 1.98, 2, 120),
  jungle: T(124, 110, PENTA, [0, 2, 4, 3], 'flute', 1.41, 3, 131),
  abyss: T(136, 82.4, HARMONIC, [0, 1, 5, 4], 'theremin', 2.09, 2, 142),
};

/** Ударные: по 16 долей. x - бочка, s - щелчок, h - тарелочка */
const DRUMS = [
  ['................', '................', '..h...h...h...h.'],
  ['x...x...x...x...', '....s.......s..s', '..h...h...h...h.'],
  ['x..x..x...x..x..', '....s.....s.s...', 'h.h.h.hhh.h.h.hh'],
  ['x.....x.x.......', '....s..s....s...', 'h..hh..hh..hh..h'],
];

/**
 * Музыка, которую игра сочиняет и исполняет сама: пошаговый секвенсор на Web Audio.
 * Слои прибавляются, когда становится опасно.
 */
export class Music {
  private theme = THEMES.menu;
  private tune: number[] = [];
  private step = 0;
  private at = 0;
  /** 0 - меню, 1 - игра, 2 - король */
  level = 0;
  danger = 0;
  /** Азарт: серия лопнутых подряд добавляет хлопки, хор и басовый кач */
  energy = 0;
  private readonly voice: OscillatorNode;
  private readonly voiceGain: GainNode;
  private readonly noise: AudioBuffer;

  constructor(private readonly c: BaseAudioContext, private readonly out: AudioNode, private readonly echo: AudioNode) {
    // Терменвокс: один непрерывный голос, который плавно скользит между нотами
    this.voice = c.createOscillator();
    this.voice.type = 'sine';
    const second = c.createOscillator();
    second.type = 'triangle';
    const vibrato = c.createOscillator();
    vibrato.frequency.value = 5.6;
    const depth = c.createGain();
    depth.gain.value = 7;
    vibrato.connect(depth);
    depth.connect(this.voice.frequency);
    this.voiceGain = c.createGain();
    this.voiceGain.gain.value = 0;
    this.voice.connect(this.voiceGain).connect(out);
    this.voiceGain.connect(echo);
    this.voice.start();
    vibrato.start();
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.set('menu');
  }

  set(name: string): void {
    const next = THEMES[name] ?? THEMES.menu;
    if (next === this.theme && this.tune.length) return;
    this.theme = next;
    this.tune = this.compose();
    this.step = 0;
    this.at = 0;
  }

  /** Мелодия на 8 тактов: мотив, его повтор с другим концом, ответ и снова мотив */
  private compose(): number[] {
    const r = makeRandom(this.theme.seed);
    const motif = (from: number) => {
      const out: number[] = [];
      let n = from;
      for (let i = 0; i < 16; i++) {
        const strong = i % 4 === 0;
        if (r() < (strong ? 0.85 : i % 2 === 0 ? 0.42 : 0.13)) {
          n += Math.round((r() - 0.5) * 5);
          n = Math.max(2, Math.min(11, n));
          out.push(n);
        } else out.push(-1);
      }
      return out;
    };
    const a = motif(7);
    const a2 = [...a.slice(0, 10), ...motif(5).slice(10)];
    const b = motif(9);
    const rest = Array<number>(16).fill(-1);
    return [...a, ...a2, ...a, ...rest, ...b, ...a2, ...a, ...motif(4)];
  }

  private hz(degree: number, octave = 0): number {
    const s = this.theme.scale;
    const o = Math.floor(degree / s.length);
    return this.theme.root * 2 ** (o + octave + s[((degree % s.length) + s.length) % s.length] / 12);
  }

  /** Вызывается каждый кадр: ставит ноты в очередь чуть вперёд */
  update(): void {
    const now = this.c.currentTime;
    if (this.at < now - 0.3) this.at = now + 0.06;
    while (this.at < now + 0.22) {
      this.play(this.at);
      const speed = this.level === 2 ? 1.12 : 1 + this.danger * 0.05;
      this.at += 60 / (this.theme.bpm * speed) / 4;
      this.step = (this.step + 1) % 128;
    }
  }

  private play(t: number): void {
    const { theme, step, level } = this;
    const beat = step % 16;
    const bar = Math.floor(step / 16);
    const chord = theme.chords[bar % 4];
    if (beat === 0) for (const k of [0, 2, 4]) this.pad(this.hz(chord + k, 1), t);
    // Перезвон
    const arp = [0, 4, 2, 7, 4, 9, 7, 4][Math.floor(step / 2) % 8];
    if (step % 2 === 0) this.bell(this.hz(chord + arp, 2), t, 0.035 + (beat % 8 === 0 ? 0.02 : 0));
    if (this.danger > 0.45 && step % 2 === 1) this.bell(this.hz(chord + arp + 2, 3), t, 0.022);
    const n = this.tune[step];
    if (n >= 0 && (level > 0 || bar % 2 === 0)) this.lead(this.hz(n, 2), t);
    if (level === 0) return;
    const [kick, snap, hat] = DRUMS[theme.drums];
    if (kick[beat] === 'x' || (level === 2 && beat % 4 === 0)) this.kick(t);
    if (snap[beat] === 's') this.hit(t, 1700, 1.2, 0.13, 0.11);
    if (hat[beat] === 'h' || this.danger > 0.5) this.hit(t, 8500, 0.8, 0.035, beat % 4 === 2 ? 0.075 : 0.045);
    if (this.energy > 0.2 && beat % 8 === 4) for (const d of [0, 0.012, 0.027]) this.hit(t + d, 1500, 0.9, 0.09, 0.12);
    if (this.energy > 0.35 && '..x..x....x..x..'[beat] === 'x') for (const k of [0, 2, 4]) this.choir(this.hz(chord + k, 2), t);
    // В конце каждого четвёртого такта сбивка
    if (bar % 4 === 3 && beat >= 12) this.tom(t, 190 - (beat - 12) * 28);
    if ('x..x..x.x..x..x.'[beat] === 'x') this.bass(this.hz(chord, beat === 14 ? 1 : 0), t);
  }

  private env(t: number, peak: number, attack: number, dur: number): GainNode {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number): OscillatorNode {
    const o = this.c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.start(t);
    o.stop(t + dur);
    return o;
  }

  private pad(f: number, t: number): void {
    const dur = 240 / this.theme.bpm;
    const low = this.c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(320, t);
    low.frequency.linearRampToValueAtTime(900 + this.danger * 900, t + dur * 0.5);
    low.frequency.linearRampToValueAtTime(320, t + dur);
    const g = this.env(t, 0.03, dur * 0.35, dur * 0.8);
    for (const k of [0.996, 1.004]) this.osc('sawtooth', f * k, t, dur * 1.3).connect(low);
    low.connect(g).connect(this.out);
    g.connect(this.echo);
  }

  /** Частотная модуляция с «неправильным» соотношением даёт инопланетный звон */
  private bell(f: number, t: number, gain: number): void {
    const o = this.osc('sine', f, t, 0.9);
    const m = this.osc('sine', f * this.theme.ring, t, 0.9);
    const d = this.env(t, f * 1.6, 0.002, 0.35);
    m.connect(d).connect(o.frequency);
    const g = this.env(t, gain, 0.004, 0.55);
    o.connect(g).connect(this.out);
    g.connect(this.echo);
  }

  private lead(f: number, t: number): void {
    const kind = this.theme.lead;
    if (kind === 'theremin') {
      this.voice.frequency.setTargetAtTime(f, t, 0.055);
      this.voiceGain.gain.setTargetAtTime(0.085, t, 0.03);
      this.voiceGain.gain.setTargetAtTime(0, t + 0.24, 0.14);
      return;
    }
    if (kind === 'glass') {
      for (const [k, v] of [[1, 0.09], [2.01, 0.035], [3.03, 0.02]] as const) {
        const g = this.env(t, v, 0.004, 0.8);
        this.osc('sine', f * k, t, 1).connect(g).connect(this.out);
        g.connect(this.echo);
      }
      return;
    }
    const buzz = kind === 'buzz';
    const o = this.osc(buzz ? 'square' : 'triangle', f, t, 0.5);
    // Нота «въезжает» снизу
    o.frequency.setValueAtTime(f * (buzz ? 0.84 : 0.94), t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    const low = this.c.createBiquadFilter();
    low.type = 'lowpass';
    low.Q.value = buzz ? 7 : 1;
    low.frequency.setValueAtTime(f * (buzz ? 6 : 4), t);
    low.frequency.exponentialRampToValueAtTime(f * 1.4, t + 0.3);
    const g = this.env(t, buzz ? 0.045 : 0.1, 0.02, 0.34);
    o.connect(low).connect(g).connect(this.out);
    g.connect(this.echo);
  }

  private bass(f: number, t: number): void {
    const low = this.c.createBiquadFilter();
    low.type = 'lowpass';
    low.Q.value = 6;
    low.frequency.setValueAtTime(f * (6 + this.danger * 6), t);
    low.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.18);
    const g = this.env(t, 0.17, 0.006, 0.2);
    this.osc('sawtooth', f, t, 0.3).connect(low);
    this.osc('square', f / 2, t, 0.3).connect(low);
    low.connect(g).connect(this.out);
  }

  /** Лунатики подпевают «ба!»: пила через две форманты */
  private choir(f: number, t: number): void {
    const o = this.osc('sawtooth', f * 0.97, t, 0.3);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    const g = this.env(t, 0.05 + this.energy * 0.04, 0.012, 0.16);
    for (const q of [780, 1250]) {
      const b = this.c.createBiquadFilter();
      b.type = 'bandpass';
      b.Q.value = 5;
      b.frequency.setValueAtTime(q * 0.5, t);
      b.frequency.exponentialRampToValueAtTime(q, t + 0.05);
      o.connect(b).connect(g);
    }
    g.connect(this.out);
    g.connect(this.echo);
  }

  private tom(t: number, f: number): void {
    const o = this.osc('sine', f, t, 0.3);
    o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.18);
    o.connect(this.env(t, 0.2, 0.004, 0.18)).connect(this.out);
  }

  private kick(t: number): void {
    const o = this.osc('sine', 150, t, 0.25);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    o.connect(this.env(t, 0.42, 0.003, 0.18)).connect(this.out);
  }

  private hit(t: number, f: number, q: number, dur: number, gain: number): void {
    const n = this.c.createBufferSource();
    n.buffer = this.noise;
    const b = this.c.createBiquadFilter();
    b.type = f > 5000 ? 'highpass' : 'bandpass';
    b.frequency.value = f;
    b.Q.value = q;
    n.connect(b).connect(this.env(t, gain, 0.002, dur)).connect(this.out);
    n.start(t, Math.random() * 0.8);
    n.stop(t + dur + 0.05);
  }
}
