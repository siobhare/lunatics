import { Globe, R } from './moon';
import { add, anyTangent, bearing, cross, dot, mul, toward, turn, unit, type V, walk } from './vec';
import type { Shot } from './view';
import { type Monster, World } from './world';

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => k * k * (3 - 2 * k);

/**
 * Мультик перед первой игрой: лунатики лезут из лунных нор, боятся взрывов и света,
 * и один из них улетает в космос. Это обычный мир игры, которым управляет сценарий.
 */
export class Opening {
  readonly globe = new Globe(5);
  readonly world: World;
  readonly seconds = 14;
  readonly shot: Shot;
  time = 0;
  private readonly todo: [number, () => void][];
  /** Нора, из которой все лезут, и направление от неё к астронавту */
  private readonly hole: V;
  private readonly to: V;
  private runner: Monster | null = null;
  private fly: V;
  private aim = 0;

  constructor(say: (text: string) => void) {
    const g = this.globe;
    this.hole = [...g.burrows].sort((a, b) => dot(b.n, g.start) - dot(a.n, g.start))[0].n;
    this.to = toward(this.hole, g.start);
    const hero = this.spot(11, 0);
    // На сцене чисто: валуны не загораживают камеру
    g.boulders.splice(0, g.boulders.length, ...g.boulders.filter((b) => dot(b.n, this.spot(5, 0)) < Math.cos(15 / R)));
    if (g.wrecks[0]) g.wrecks[0].n = this.spot(1, 14);
    const w = (this.world = new World(g));
    [w.won, w.endless, w.safe, w.things] = [true, true, 1e9, []];
    w.me.n = hero;
    w.me.north = anyTangent(hero);
    this.aim = this.angle(this.hole) + 2.4;
    this.fly = this.hole;
    const out = (kind: 'small' | 'medium' | 'large', species: number, at = this.hole) => {
      const m = w.add(kind, species, false, at);
      m.heading = { ...this.to };
      return m;
    };
    const more = g.burrows.filter((b) => b.n !== this.hole && dot(b.n, this.hole) > Math.cos(16 / R)).slice(0, 3);
    this.todo = [
      [0, () => (say('Из лунных нор вылезают лунатики…'), out('medium', 0), more.forEach((b, i) => out('small', i, b.n)))],
      [1.7, () => out('small', 1)],
      [2.7, () => out('small', 0)],
      [4.4, () => {
        say('Они боятся взрывов…');
        w.monsters = [];
        for (const [f, r, s] of [[1.2, -1.6, 0], [2.4, 1.5, 1], [0.6, 1.2, 1], [3, -0.4, 0]]) this.stand(out('small', s, this.spot(f, r)));
        w.things = [];
        this.drum();
      }],
      [6.3, () => w.things.forEach((o) => w.boom(o))],
      [7.7, () => {
        say('…и света: от него они улетают в космос!');
        [w.monsters, w.things] = [[], []];
        this.runner = this.stand(out('medium', 0, this.spot(6.6, 0)));
        this.stand(out('small', 1, this.spot(4, 4)));
        this.stand(out('small', 0, this.spot(3.4, -4)));
      }],
      [8.6, () => (this.aim = this.angle(this.hole))],
      [11.7, () => {
        w.monsters = [];
        say('Фонарик сегодня у вас!');
      }],
    ];
    this.shot = { eye: hero, at: hero, up: hero, fov: 45 };
  }

  /** Точка сцены: f - от норы к астронавту, r - вправо */
  private spot(f: number, r: number): V {
    const n = walk(this.hole, this.to, f / R);
    return r ? walk(n, mul(cross(toward(n, this.hole), n), Math.sign(r)), Math.abs(r) / R) : n;
  }
  private place(f: number, r: number, h: number): V {
    const n = this.spot(f, r);
    return mul(n, R + this.globe.relief(n) + h);
  }
  private angle(n: V): number {
    const { me } = this.world;
    return bearing(me.n, me.north, toward(me.n, n));
  }
  private stand(m: Monster): Monster {
    [m.state, m.t] = ['walk', 0];
    return m;
  }
  private drum(): void {
    const w = this.world;
    const n = this.spot(1.6, 0);
    w.things.push({ id: 1e6, kind: 'barrel', n, v: { x: 0, y: 0, z: 0 }, h: 7, vh: 0, hp: 4, held: false, flying: false, path: 0, spin: 0, hitAt: new Map() });
  }
  get done(): boolean {
    return this.time >= this.seconds;
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    const w = this.world;
    while (this.todo.length && this.todo[0][0] <= t) this.todo.shift()![1]();
    if (this.runner && t > 8.6 && this.runner.t < 900 && this.runner.state === 'walk') this.aim = this.angle(this.runner.n);
    const turnTo = Math.atan2(Math.sin(this.aim - w.aim), Math.cos(this.aim - w.aim));
    w.step(dt, { mx: 0, my: 0, face: 0, aim: w.aim + turnTo * Math.min(1, dt * 9), turbo: false });

    const s = this.shot;
    s.up = this.spot(5, 0);
    if (t < 4.4) {
      // У самой норы, камера пятится
      const k = smooth(t / 4.4);
      s.eye = this.place(mix(3.6, 7.6, k), mix(2.2, 1.2, k), mix(1.3, 2.4, k));
      s.at = this.place(0, 0, mix(0.7, 1.5, k));
      s.fov = 46;
    } else if (t < 7.7) {
      const k = (t - 4.4) / 3.3;
      s.eye = this.place(mix(7, 8, k), mix(-6, -4.4, k), mix(2.6, 3.4, k));
      s.at = this.place(1.6, 0, mix(1.2, 2.2, k));
      s.fov = 46;
    } else if (t < 11.7) {
      // Из-за плеча астронавта, потом взгляд следом за улетевшим
      const k = (t - 7.7) / 4;
      s.eye = this.place(mix(18, 16.6, k), mix(2.4, 3, k), 3.3);
      const m = this.runner;
      const target = m && m.t < 900 ? (m.state === 'space' ? m.p : w.place(m)) : this.fly;
      this.fly = this.time - dt < 7.7 ? target : add(mul(this.fly, 1 - Math.min(1, dt * 5)), target, Math.min(1, dt * 5));
      s.at = this.fly;
      s.fov = 46;
    } else {
      // Астронавт поворачивается с фонариком к зрителю
      const k = smooth(Math.min(1, (t - 11.7) / 1.9));
      const d = turn(w.me.n, w.me.north, this.angle(this.hole) + mix(2.4, 0.9, k));
      s.up = w.me.n;
      s.eye = add(mul(w.me.n, R + w.me.h + mix(2.2, 1.7, k)), d, mix(7.5, 5, k));
      s.at = mul(w.me.n, R + w.me.h + 1.25);
      s.fov = 42;
      this.aim = this.angle(this.hole) + 0.55 * k;
    }
    // Камера не уходит под грунт
    const n = unit(s.eye);
    const low = R + this.globe.stand(n) + 0.8;
    if (dot(s.eye, n) < low) s.eye = mul(n, low);
  }
}
