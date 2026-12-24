import type { MonsterKind } from '../config';
import { clamp } from '../sim/math';
import recorded from '../voices.data.json';
import { Music } from './music';

/** Звуки и музыка синтезируются на лету через Web Audio. Готовые записи только у реплик: их делает tools/voices.py */
export class Sound {
  private ctx: BaseAudioContext | null = null;
  private master!: GainNode;
  private effects!: GainNode;
  private music!: GainNode;
  private echo!: AudioNode;
  private noise!: AudioBuffer;
  private volume = 0.8;
  private musicVolume = 0.6;
  private tension = 0;
  private tune: Music | null = null;
  private theme = 'menu';
  private flameAt = 0;
  private nextBeat = 0;
  private stepsAt: number[] = [];
  private lastScare = -1;
  private talkUntil = 0;
  private readonly phrases = new Map<string, AudioBuffer>();
  /** Эхо музыки глушится вместе с музыкой */
  private musicEcho!: GainNode;
  /** Музыка выключена, остальные звуки играют */
  muteMusic = false;
  /** Болтают ли лунатики */
  voices = true;

  /** Браузер разрешает звук только после действия игрока, поэтому вызывается по клику */
  start(ctx?: BaseAudioContext): void {
    if (this.ctx) {
      if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      this.ctx = ctx ?? new AudioContext();
    } catch {
      return; // звукового устройства нет
    }
    const c = this.ctx;
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -14;
    limit.ratio.value = 8;
    limit.attack.value = 0.003;
    limit.release.value = 0.2;
    this.master = c.createGain();
    // Мягкий ограничитель: десяток взрывов сразу не должен хрипеть
    const soft = c.createWaveShaper();
    soft.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(((i / 512 - 1) * 4) / 1.05) * 0.92);
    const pre = c.createGain();
    pre.gain.value = 0.25;
    this.master.connect(limit).connect(pre).connect(soft).connect(c.destination);
    this.effects = c.createGain();
    this.effects.connect(this.master);
    this.music = c.createGain();
    this.music.connect(this.master);

    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Гулкое эхо пустого скафандра
    const conv = c.createConvolver();
    const len = Math.floor(c.sampleRate * 1.8);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const q = ir.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < len; i++) {
        low += (Math.random() * 2 - 1 - low) * 0.35;
        q[i] = low * (1 - i / len) ** 3;
      }
    }
    conv.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.5;
    conv.connect(wet).connect(this.master);
    this.echo = conv;
    this.master.gain.value = this.masterGain;
    this.music.gain.value = this.musicGain;
    this.musicEcho = c.createGain();
    this.musicEcho.gain.value = this.musicGain;
    this.musicEcho.connect(conv);
    this.effects.gain.value = 1.7;
    this.tune = new Music(c, this.music, this.musicEcho);
    this.tune.set(this.theme);
    void this.unpack();
  }

  setVolume(volume: number, music: number): void {
    this.volume = volume;
    this.musicVolume = music;
    if (this.ctx) this.applyVolume();
  }

  /** Мелодия планеты; level: 0 - меню, 1 - игра, 2 - король */
  setTheme(name: string, level: number): void {
    this.theme = name;
    if (!this.tune) return;
    this.tune.set(name);
    this.tune.level = level;
  }

  /** Насколько всё плохо, 0..1: от этого зависят гул и сердцебиение */
  setTension(t: number): void {
    this.tension = t;
  }

  /** Серия растёт - музыка веселеет, 0..1 */
  energy = 0;

  private applyVolume(): void {
    const t = this.ctx!.currentTime;
    this.master.gain.setTargetAtTime(this.masterGain, t, 0.05);
    this.music.gain.setTargetAtTime(this.musicGain, t, 0.05);
    this.musicEcho.gain.setTargetAtTime(this.musicGain, t, 0.05);
  }

  // Квадрат: так ползунок ощущается равномерным
  private get masterGain(): number {
    return this.volume ** 2 * 1.1;
  }
  private get musicGain(): number {
    return this.muteMusic ? 0 : this.musicVolume ** 2 * 0.9;
  }

  /** Вызывается каждый кадр: ведёт фоновую музыку */
  update(playing: boolean): void {
    const c = this.ctx;
    if (!c) return;
    const now = c.currentTime;
    const k = playing ? this.tension : 0;
    if (this.tune) {
      this.tune.danger += (k - this.tune.danger) * 0.05;
      this.tune.energy += ((playing ? this.energy : 0) - this.tune.energy) * 0.04;
      this.tune.update();
    }
    if (playing && k > 0.25 && now >= this.nextBeat) {
      this.heartbeat(k);
      this.nextBeat = now + 1.15 - k * 0.6;
    }
  }

  // ── Игровые события ──

  /** x - положение на площадке от -1 до 1, для стереопанорамы */
  step(kind: MonsterKind, voice: number, x: number, speed: number): void {
    const c = this.ctx;
    if (!c) return;
    // В толпе не больше 14 шагов в секунду, иначе получается каша
    const now = c.currentTime;
    this.stepsAt = this.stepsAt.filter((t) => now - t < 1);
    if (kind !== 'large' && this.stepsAt.length >= 14) return;
    this.stepsAt.push(now);
    const out = this.out(x, kind === 'large' ? 0.25 : 0.05);
    const run = clamp(speed / 6, 0.4, 1.2);
    if (kind === 'large') {
      this.tone(out, 'sine', 78 * (0.8 + voice * 0.3), 34, 0.24, 0.95 * run);
      this.hiss(out, 'lowpass', 260, 0.16, 0.8 * run);
    } else if (kind === 'medium') {
      this.tone(out, 'sine', 130, 62, 0.09, 0.42 * run);
      this.hiss(out, 'lowpass', 700, 0.07, 0.4 * run);
    } else {
      this.hiss(out, 'bandpass', 1500 + voice * 900, 0.04, 0.6 * run);
    }
  }

  /** Испуг: монстр попал под луч */
  scare(kind: MonsterKind, species: number, voice: number, x: number): void {
    const c = this.ctx;
    if (!c || c.currentTime - this.lastScare < 0.07) return;
    this.lastScare = c.currentTime;
    const out = this.out(x, 0.3);
    const f = 420 * voice * (0.92 + Math.random() * 0.16);
    if (kind === 'large') {
      // Глухой рёв
      this.growl(out, 95 + species * 16, 0.75, 1.1);
    } else if (kind === 'small' && species === 8) {
      // Чертёнок хихикает
      for (let i = 0; i < 5; i++) this.tone(out, 'sawtooth', f * (2.3 - i * 0.18), f * (1.7 - i * 0.14), 0.07, 0.13, i * 0.085);
    } else if (kind === 'medium' && species === 7) {
      // Чёрт блеет по-козлиному
      this.wobble(out, f * 0.95, f * 0.7, 0.5, 0.4, 19);
    } else if (species === 3) {
      this.tone(out, 'sine', f * 0.9, f * 2.6, 0.16, 0.35);
      this.tone(out, 'sine', f * 2.4, f * 1.1, 0.14, 0.25, 0.14);
    } else if (species === 4) {
      for (let i = 0; i < 3; i++) this.tone(out, 'triangle', f * 4.5, f * 3.2, 0.05, 0.16, i * 0.07);
    } else if (species === 6) {
      this.wobble(out, f * 0.9, f * 1.8, 0.55, 0.3, 6);
    } else if (species === 5) {
      this.tone(out, 'square', f * 0.6, f * 0.5, 0.09, 0.16);
      this.tone(out, 'square', f * 0.8, f * 0.66, 0.12, 0.16, 0.11);
    } else if (species === 0) {
      // Стрёкот
      for (let i = 0; i < 5; i++) this.tone(out, 'square', f * 2.4, f * 2.9, 0.03, 0.14, i * 0.042);
    } else if (species === 1) {
      // Писк с дрожью
      this.wobble(out, f * 1.5, f * 2.6, 0.3, 0.32, 26);
    } else {
      this.wobble(out, f * 1.9, f * 0.9, 0.26, 0.3, 17);
    }
  }

  /** Реплика вслух: key и номер из voiceLines.json. Возвращает длительность, 0 - сейчас говорит другой */
  speak(key: string, index: number, x: number): number {
    const c = this.ctx;
    const phrase = this.phrases.get(`${key}/${index}`);
    if (!c || !this.voices || !phrase || c.currentTime < this.talkUntil) return 0;
    const n = c.createBufferSource();
    n.buffer = phrase;
    // Чуть разная высота, чтобы повтор не звучал записью
    n.playbackRate.value = 0.96 + Math.random() * 0.08;
    const g = c.createGain();
    g.gain.value = 1.25;
    n.connect(g).connect(this.out(x, 0.12));
    n.start();
    this.talkUntil = c.currentTime + phrase.duration + 0.1;
    return phrase.duration;
  }

  /** Распаковывает реплики заранее, в фоне */
  private async unpack(): Promise<void> {
    const all = Object.entries(recorded).flatMap(([key, list]) => (list as string[]).map((text, i) => [`${key}/${i}`, text] as const));
    // Если браузер не умеет Opus, останутся надписи без голоса
    await Promise.allSettled(
      all.map(async ([id, text]) => {
        const bytes = Uint8Array.from(atob(text), (q) => q.charCodeAt(0));
        this.phrases.set(id, await this.ctx!.decodeAudioData(bytes.buffer));
      }),
    );
  }

  pop(kind: MonsterKind, voice: number, x: number): void {
    if (!this.ctx) return;
    const big = kind === 'large' ? 1 : kind === 'medium' ? 0.55 : 0.2;
    const out = this.out(x, 0.35 + big * 0.4);
    this.tone(out, 'sine', 330 * (0.6 + voice * 0.4), 46, 0.13 + big * 0.35, 0.5 + big * 0.5);
    this.hiss(out, 'lowpass', 2600 - big * 1200, 0.12 + big * 0.35, 0.45 + big * 0.35);
    // Шлепки разлетевшейся слизи
    const n = 4 + Math.round(big * 9);
    for (let i = 0; i < n; i++) {
      const f = 240 + Math.random() * 620;
      this.tone(out, 'sine', f, f * 2.1, 0.05, 0.1, 0.06 + Math.random() * (0.25 + big * 0.5));
    }
    if (big > 0.9) this.tone(out, 'sine', 60, 24, 0.9, 0.9);
  }

  bump(x: number, weight: number): void {
    if (!this.ctx) return;
    this.tone(this.out(x, 0.2), 'triangle', 120 - weight * 40, 50, 0.14, 0.5 + weight * 0.4);
  }

  emerge(kind: MonsterKind, x: number): void {
    if (!this.ctx) return;
    const long = kind === 'large' ? 1.9 : kind === 'medium' ? 1.3 : 0.8;
    const out = this.out(x, 0.2);
    this.hiss(out, 'lowpass', kind === 'large' ? 210 : 420, long, kind === 'large' ? 1.1 : 0.55, 0.3);
    if (kind === 'large') this.growl(out, 62, long, 0.45);
  }

  /** Вспышка: сухой разряд и долгий звон */
  flash(): void {
    if (!this.ctx) return;
    const out = this.out(0, 0.8);
    this.hiss(out, 'highpass', 1800, 0.5, 0.8);
    this.tone(out, 'sine', 1900, 130, 0.42, 0.55);
    this.tone(out, 'sine', 95, 30, 0.7, 0.9);
    this.pluck(1568, 0.04, 0.12, 1.6);
    this.pluck(2349, 0.09, 0.07, 1.8);
  }

  /** Заряд вспышки полон */
  ready(): void {
    if (!this.ctx) return;
    this.pluck(659.3, 0, 0.12, 0.5);
    this.pluck(987.8, 0.09, 0.14, 0.8);
  }

  /** Серия растёт - нота выше */
  combo(n: number): void {
    if (!this.ctx) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    this.pluck(523.3 * 2 ** (scale[Math.min(n, 9) - 2] / 12), 0.05, 0.16, 0.6);
  }

  meteorWarn(x: number, seconds: number): void {
    if (!this.ctx) return;
    const out = this.out(x, 0.3);
    for (let i = 0; i < 4; i++) this.tone(out, 'square', 880, 870, 0.07, 0.09, i * 0.42);
    // Нарастающий свист перед ударом
    const t = Math.max(0, seconds - 1.1);
    this.tone(out, 'sine', 2600, 380, 1.1, 0.16, t);
  }

  meteorHit(x: number, k = 1): void {
    if (!this.ctx) return;
    const out = this.out(x, 0.8);
    this.tone(out, 'sine', 110, 22, 1.1, 1.3 * k);
    this.hiss(out, 'lowpass', 1500 * k, 0.8, 1.1 * k);
    this.hiss(out, 'lowpass', 220, 1.6, 0.8 * k);
  }

  /** Золотой лунатик */
  gold(): void {
    if (!this.ctx) return;
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => this.pluck(f, i * 0.07, 0.09, 0.7));
  }

  /** Прочие звуки игры: x - стереопанорама, k - размер */
  play(name: string, x = 0, k = 0.5): void {
    const c = this.ctx;
    if (!c) return;
    const out = this.out(x, 0.3);
    const T = (type: OscillatorType, a: number, b: number, d: number, g: number, at = 0) => this.tone(out, type, a, b, d, g, at);
    const H = (type: BiquadFilterType, f: number, d: number, g: number, at = 0.003) => this.hiss(out, type, f, d, g, at);
    const notes = (list: number[], gap: number, g: number, d = 0.6) => list.forEach((f, i) => this.pluck(f, i * gap, g, d));
    switch (name) {
      case 'jump': return T('sine', 190 - k * 60, 520 - k * 230, 0.22, 0.28);
      case 'land': T('sine', 120 - k * 50, 40, 0.2, 0.35 + k * 0.6); return H('lowpass', 500, 0.12, 0.3 + k * 0.4);
      case 'bounce': T('sine', 220, 620, 0.16, 0.6); return T('sine', 600, 240, 0.2, 0.35, 0.12);
      case 'dig': return H('lowpass', 380, 0.7, 0.9, 0.2);
      case 'split': for (let i = 0; i < 3; i++) T('sine', 420 + i * 160, 900 + i * 240, 0.09, 0.3, i * 0.06); return;
      case 'plop': T('sine', 170, 520, 0.09, 0.5); T('sine', 420, 90, 0.16, 0.5, 0.05); return H('lowpass', 900, 0.12, 0.7);
      case 'boom': T('sine', 130, 24, 0.9, 1.4); H('lowpass', 1900, 0.6, 1.2); return H('lowpass', 300, 1.3, 0.9);
      case 'crystal': return notes([1318.5, 1568, 1975.5, 2637], 0.06, 0.13, 0.9);
      case 'grab': T('sawtooth', 160, 480, 0.18, 0.12); return T('sine', 700, 1250, 0.14, 0.14, 0.06);
      case 'throw': H('bandpass', 1300, 0.25, 0.9, 0.06); return T('sine', 700, 180, 0.22, 0.25);
      case 'blink': H('bandpass', 700, 0.5, 0.9); T('sawtooth', 900, 120, 0.25, 0.14); return T('sawtooth', 160, 700, 0.18, 0.1, 0.28);
      case 'sneeze': H('highpass', 2400, 0.09, 0.2); T('triangle', 380 + k * 260, 820 + k * 420, 0.1, 0.16); return void setTimeout(() => this.ctx && (this.hiss(this.out(x, 0.3), 'bandpass', 2100, 0.2, 1.3), this.tone(this.out(x, 0.2), 'sawtooth', 700, 210, 0.13, 0.16)), 110);
      case 'ally': H('lowpass', 900, 1.1, 0.9, 0.3); return notes([523.3, 659.3, 784, 1046.5, 1318.5], 0.08, 0.17);
      case 'allyLeave': H('lowpass', 1100, 0.9, 0.7, 0.2); return notes([1046.5, 784, 659.3], 0.09, 0.1);
      case 'gas': return H('bandpass', 3100, 0.8, 0.5, 0.05);
      case 'slam': T('sine', 95, 20, 0.8, 1.5); H('lowpass', 700, 0.35, 1.2); return T('triangle', 1450, 1380, 0.35, 0.12);
      case 'quake': H('lowpass', 130, 4.2, 2.2, 0.7); this.growl(out, 34, 3.6, 0.9); return;
      case 'geyser': return H('highpass', 1400, 1.7, 0.5, 0.25);
      case 'volcano': H('lowpass', 170, 5.5, 2, 1); T('sine', 62, 24, 2.4, 1.3); this.growl(out, 41, 3.4, 0.8); return;
      case 'freeze': T('sine', 3200, 1900, 0.25, 0.12); return notes([2093, 2637, 3136], 0.04, 0.07, 0.4);
      case 'shatter': H('highpass', 4200, 0.25, 0.8); for (let i = 0; i < 6; i++) T('sine', 2400 + Math.random() * 2600, 1800, 0.12, 0.08, i * 0.03); return;
      case 'fell': return T('sine', 900, 110, 0.65, 0.35);
      case 'toss': return T('sine', 260, 1100, 0.4, 0.3);
      case 'ball': T('sawtooth', 210, 90, 0.4, 0.3); return H('bandpass', 520, 0.45, 0.9, 0.05);
      case 'burn': H('highpass', 2600, 0.3, 0.6); return this.pluck(1318.5, 0, 0.1, 0.4);
      case 'hurt': T('sawtooth', 320, 70, 0.4, 0.45); H('lowpass', 1200, 0.3, 0.9); return T('sine', 90, 30, 0.6, 1);
      case 'card': return notes([659.3, 880, 1174.7, 1568], 0.07, 0.14);
      case 'pick': return notes([784, 1174.7, 1568], 0.05, 0.16, 0.5);
      case 'star': return notes([880 * (1 + k * 0.5), 1318.5 * (1 + k * 0.5)], 0.06, 0.18, 0.9);
      case 'buy': return notes([1046.5, 1396.9, 1760, 2093], 0.045, 0.12, 0.4);
      case 'deny': T('square', 180, 150, 0.12, 0.14); return T('square', 140, 110, 0.16, 0.14, 0.12);
      case 'award': return notes([523.3, 784, 1046.5, 1568, 2093], 0.09, 0.17, 1.1);
      case 'word': return T('triangle', 500 + k * 500, 900 + k * 600, 0.07, 0.14);
      case 'flame':
        if (c.currentTime < this.flameAt) return;
        this.flameAt = c.currentTime + 0.14;
        return H('lowpass', 850 + Math.random() * 500, 0.26, 0.5, 0.05);
    }
  }

  click(): void {
    if (!this.ctx) return;
    this.tone(this.effects, 'triangle', 620, 420, 0.06, 0.25);
  }

  win(): void {
    if (!this.ctx) return;
    [261.6, 329.6, 392, 523.3, 659.3, 784].forEach((f, i) => {
      this.pluck(f, i * 0.12, 0.2);
      this.pluck(f * 1.005, i * 0.12, 0.12);
    });
    [261.6, 392, 523.3, 659.3].forEach((f) => this.pluck(f, 0.85, 0.18, 2.6));
  }

  lose(): void {
    if (!this.ctx) return;
    [311.1, 293.7, 277.2, 207.7].forEach((f, i) => this.pluck(f, i * 0.26, 0.24, 1.2));
    this.growl(this.effects, 70, 1.7, 0.35);
    this.tone(this.effects, 'sine', 90, 28, 1.6, 0.7, 0.1);
  }

  // ── Кирпичики ──

  private out(x: number, wet: number): AudioNode {
    const c = this.ctx!;
    const pan = c.createStereoPanner();
    pan.pan.value = clamp(x, -1, 1) * 0.75;
    pan.connect(this.effects);
    const send = c.createGain();
    send.gain.value = wet;
    pan.connect(send).connect(this.echo);
    return pan;
  }

  private env(gain: number, at: number, attack: number, dur: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + dur);
    return g;
  }

  private tone(out: AudioNode, type: OscillatorType, from: number, to: number, dur: number, gain: number, delay = 0): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.connect(this.env(gain, t, 0.004, dur)).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private wobble(out: AudioNode, from: number, to: number, dur: number, gain: number, rate: number): void {
    const c = this.ctx!;
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const lfo = c.createOscillator();
    lfo.frequency.value = rate;
    const depth = c.createGain();
    depth.gain.value = from * 0.16;
    lfo.connect(depth).connect(o.frequency);
    o.connect(this.env(gain, t, 0.01, dur)).connect(out);
    for (const n of [o, lfo]) {
      n.start(t);
      n.stop(t + dur + 0.05);
    }
  }

  private growl(out: AudioNode, freq: number, dur: number, gain: number): void {
    const c = this.ctx!;
    const t = c.currentTime;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2.2;
    f.frequency.setValueAtTime(freq * 3, t);
    f.frequency.linearRampToValueAtTime(freq * 8, t + dur * 0.35);
    f.frequency.linearRampToValueAtTime(freq * 2.5, t + dur);
    f.connect(this.env(gain, t, 0.06, dur)).connect(out);
    for (const k of [1, 1.013, 0.502]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq * k * 1.15, t);
      o.frequency.exponentialRampToValueAtTime(freq * k * 0.75, t + dur);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
  }

  private hiss(out: AudioNode, type: BiquadFilterType, freq: number, dur: number, gain: number, attack = 0.003): void {
    const c = this.ctx!;
    const t = c.currentTime;
    const n = c.createBufferSource();
    n.buffer = this.noise;
    n.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = type === 'bandpass' ? 3 : 0.7;
    n.connect(f).connect(this.env(gain, t, Math.min(attack, dur * 0.5), dur)).connect(out);
    n.start(t, Math.random());
    n.stop(t + dur + attack + 0.05);
  }

  private pluck(f: number, delay: number, gain: number, dur = 0.9): void {
    const t = this.ctx!.currentTime + delay;
    const o = this.ctx!.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = this.env(gain, t, 0.008, dur);
    o.connect(g);
    g.connect(this.effects);
    g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.1);
  }

  private heartbeat(k: number): void {
    // Сердце стучит и без музыки
    this.tone(this.effects, 'sine', 66, 40, 0.13, 0.12 + k * 0.16);
    this.tone(this.effects, 'sine', 58, 36, 0.15, 0.08 + k * 0.12, 0.2);
  }
}
