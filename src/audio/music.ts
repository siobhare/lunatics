import { clamp, makeRandom } from '../sim/math';

interface Theme {
  bpm: number;
  /** Нота «до» темы в герцах */
  root: number;
  scale: number[];
  /** Ступени четырёх аккордов */
  chords: number[];
  /** Дрожание руки у антенны: сколько раз в секунду и насколько широко (доля тона) */
  vibrato: [number, number];
  /** Как долго рука скользит от ноты к ноте, секунды */
  glide: number;
  /** Окраска: 0 - чистый свист, 1 - густой, почти виолончель */
  body: number;
  /** Рисунок низких «бум» */
  beat: number;
  seed: number;
}

const T = (bpm: number, root: number, scale: number[], chords: number[], vibrato: [number, number], glide: number, body: number, beat: number, seed: number): Theme => ({ bpm, root, scale, chords, vibrato, glide, body, beat, seed });
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const PHRYGIAN = [0, 1, 4, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const WHOLE = [0, 2, 4, 6, 8, 10];
const HARMONIC = [0, 2, 3, 5, 7, 8, 11];
const PENTA = [0, 2, 4, 7, 9];
const JAPAN = [0, 1, 5, 7, 8];
const MIXO = [0, 2, 4, 5, 7, 9, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/** У каждой планеты своя мелодия, лад, темп и своя манера игры на терменвоксе */
export const THEMES: Record<string, Theme> = {
  menu: T(88, 110, LYDIAN, [0, 4, 1, 4], [5.4, 0.35], 0.09, 0.35, 0, 3),
  moon: T(116, 110, LYDIAN, [0, 1, 4, 0], [5.6, 0.3], 0.06, 0.3, 1, 21),
  // Земля: светлый мажор, медленные широкие качания, как волны
  earth: T(104, 98, MAJOR, [0, 5, 3, 4], [4.6, 0.42], 0.1, 0.55, 4, 211),
  mars: T(124, 98, PHRYGIAN, [0, 1, 0, 6], [6.6, 0.22], 0.035, 0.75, 2, 32),
  venus: T(100, 92.5, HARMONIC, [0, 5, 3, 4], [4.2, 0.6], 0.14, 0.9, 3, 43),
  mercury: T(140, 116.5, MIXO, [0, 6, 3, 0], [7.2, 0.18], 0.025, 0.2, 1, 54),
  io: T(130, 87.3, PHRYGIAN, [0, 0, 1, 5], [7.8, 0.5], 0.04, 1, 3, 65),
  europa: T(96, 130.8, DORIAN, [0, 3, 0, 4], [5, 0.16], 0.12, 0, 1, 76),
  iapetus: T(108, 103.8, JAPAN, [0, 2, 3, 1], [4.4, 0.5], 0.16, 0.25, 4, 87),
  miranda: T(118, 110, WHOLE, [0, 2, 4, 2], [6.2, 0.7], 0.08, 0.15, 2, 98),
  triton: T(94, 123.5, PENTA, [0, 3, 1, 4], [3.6, 0.3], 0.2, 0.1, 4, 109),
  pluto: T(90, 98, DORIAN, [0, 5, 3, 6], [4.8, 0.25], 0.18, 0.45, 0, 120),
  jungle: T(122, 110, PENTA, [0, 2, 4, 3], [8.4, 0.35], 0.03, 0.4, 3, 131),
  abyss: T(134, 82.4, HARMONIC, [0, 1, 5, 4], [5.8, 0.85], 0.07, 0.85, 2, 142),
};

/** Низкие «бум» по 16 долей */
const BEATS = ['................', 'x...x...x...x...', 'x..x..x...x..x..', 'x.....x.x.......', 'x......x..x.....'];

/** Один терменвокс: звучит непрерывно, рука скользит между нотами и дрожит */
class Theremin {
  private readonly osc: OscillatorNode;
  private readonly shake: OscillatorNode;
  private readonly depth: GainNode;
  private readonly amp: GainNode;

  constructor(private readonly c: BaseAudioContext, out: AudioNode, echo: AudioNode, wet: number, pan: number) {
    this.osc = c.createOscillator();
    this.shake = c.createOscillator();
    this.depth = c.createGain();
    this.amp = c.createGain();
    this.amp.gain.value = 0;
    const side = c.createStereoPanner();
    side.pan.value = pan;
    this.shake.connect(this.depth).connect(this.osc.detune);
    this.osc.connect(this.amp).connect(side).connect(out);
    const send = c.createGain();
    send.gain.value = wet;
    side.connect(send).connect(echo);
    this.osc.start();
    this.shake.start();
  }

  /** Окраска звука: сколько обертонов слышно над чистым тоном */
  tune(body: number, rate: number, width: number): void {
    const parts = [0, 1, 0.16 + body * 0.42, 0.05 + body * 0.3, body * 0.17, body * 0.1, body * 0.06];
    this.osc.setPeriodicWave(this.c.createPeriodicWave(new Float32Array(parts.length), Float32Array.from(parts)));
    this.shake.frequency.value = rate;
    this.depth.gain.value = width * 100;
  }

  /** Ведёт к ноте f, звучит gain громкости dur секунд */
  play(f: number, t: number, dur: number, gain: number, glide: number, attack = 0.05, release = 0.16): void {
    this.osc.frequency.setTargetAtTime(f, t, glide);
    this.amp.gain.setTargetAtTime(gain, t, attack);
    this.amp.gain.setTargetAtTime(0, t + dur, release);
  }

  hush(t: number): void {
    this.amp.gain.cancelScheduledValues(t);
    this.amp.gain.setTargetAtTime(0, t, 0.08);
  }
}

/**
 * Музыка, которую игра сочиняет и исполняет сама. Весь оркестр из одних терменвоксов:
 * мелодия, подголосок, три голоса хора, бас и низкие «бум» вместо барабанов.
 */
export class Music {
  private theme = THEMES.menu;
  private tune: number[] = [];
  private step = 0;
  private at = 0;
  /** 0 - меню, 1 - игра, 2 - король */
  level = 0;
  danger = 0;
  /** Азарт: серия улетевших подряд будит подголосок и хор */
  energy = 0;
  private readonly lead: Theremin;
  private readonly second: Theremin;
  private readonly choir: Theremin[];
  private readonly bass: Theremin;

  constructor(private readonly c: BaseAudioContext, private readonly out: AudioNode, private readonly echo: AudioNode) {
    this.lead = new Theremin(c, out, echo, 0.9, 0);
    this.second = new Theremin(c, out, echo, 1.1, 0.45);
    this.choir = [-0.6, 0.1, 0.6].map((p) => new Theremin(c, out, echo, 0.9, p));
    this.bass = new Theremin(c, out, echo, 0.15, 0);
    this.set('menu');
  }

  set(name: string): void {
    const next = THEMES[name] ?? THEMES.menu;
    if (next === this.theme && this.tune.length) return;
    this.theme = next;
    this.tune = this.compose();
    this.step = 0;
    this.at = 0;
    const [rate, width] = next.vibrato;
    this.lead.tune(next.body, rate, width);
    this.second.tune(next.body * 0.5, rate * 1.13, width * 0.8);
    this.choir.forEach((v, i) => v.tune(next.body * 0.4, rate * (0.8 + i * 0.07), width * 0.45));
    this.bass.tune(0.55 + next.body * 0.45, rate * 0.7, width * 0.2);
    for (const v of [this.lead, this.second, this.bass, ...this.choir]) v.hush(this.c.currentTime);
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
      const speed = this.level === 2 ? 1.12 : 1 + this.danger * 0.05;
      const beat = 60 / (this.theme.bpm * speed) / 4;
      this.play(this.at, beat);
      this.at += beat;
      this.step = (this.step + 1) % 128;
    }
  }

  private play(t: number, tick: number): void {
    const { theme, step, level } = this;
    const beat = step % 16;
    const bar = Math.floor(step / 16);
    const chord = theme.chords[bar % 4];
    const loud = level === 0 ? 0.8 : 1;
    // Хор медленно перетекает из аккорда в аккорд
    if (beat === 0) this.choir.forEach((v, i) => v.play(this.hz(chord + [0, 2, 4][i], 1), t, tick * 14, (0.028 + this.energy * 0.02) * loud, theme.glide * 2.2, tick * 3, tick * 2));
    // Мелодия: нота тянется до следующей
    const n = this.tune[step];
    if (n >= 0 && (level > 0 || bar % 2 === 0)) {
      let len = 1;
      while (len < 7 && this.tune[(step + len) % 128] < 0) len++;
      this.lead.play(this.hz(n, 2), t, tick * (len - 0.35), 0.1 * loud, theme.glide, 0.035, 0.11);
    }
    // Подголосок отвечает мелодии переливами, в опасности чаще
    const every = this.danger > 0.45 || this.energy > 0.3 ? 2 : 4;
    if (step % every === (level === 0 ? 0 : 2) % every) {
      const k = [0, 4, 2, 7, 4, 9, 7, 4][Math.floor(step / 2) % 8];
      this.second.play(this.hz(chord + k, 2 + (this.danger > 0.7 ? 1 : 0)), t, tick * every * 0.45, 0.026 + this.energy * 0.02 + this.danger * 0.012, theme.glide * 0.5, 0.02, 0.09);
    }
    if (level === 0) return;
    if ('x..x..x.x..x..x.'[beat] === 'x') this.bass.play(this.hz(chord, beat === 14 ? 1 : 0), t, tick * 1.1, 0.13, 0.022, 0.012, 0.07);
    if (BEATS[theme.beat][beat] === 'x' || (level === 2 && beat % 4 === 0)) this.thump(t, 150, 44, 0.36, 0.13);
    // Вместо щелчка на слабую долю - короткий «вжик» вверх
    if (beat % 8 === 4) this.thump(t, 330, 760, 0.028 + this.danger * 0.03, 0.05);
    // В конце каждого четвёртого такта рука съезжает вниз
    if (bar % 4 === 3 && beat === 12) this.thump(t, 620, 90, 0.07, tick * 3.2);
  }

  /** Взмах руки у антенны: быстрый съезд с частоты на частоту */
  private thump(t: number, from: number, to: number, gain: number, dur: number): void {
    const o = this.c.createOscillator();
    const g = this.c.createGain();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03 + clamp(dur * 1.4, 0.05, 1.2));
    o.connect(g).connect(this.out);
    g.connect(this.echo);
    o.start(t);
    o.stop(t + dur * 1.6 + 0.1);
  }
}
