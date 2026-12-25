import * as THREE from 'three';
import type { MonsterKind } from '../config';
import { Beam } from '../render/beamLight';
import { createAstronaut } from '../render/creatures/astronaut';
import { Pose, RigBuilder } from '../render/creatures/rig';
import { type Act, createSpecies, type Species } from '../render/creatures/species';
import { createHats, createThings } from '../render/creatures/species2';
import { HATS, RAYS, SUITS } from '../meta';
import { Crowd } from '../render/figures';
import { createRegolithTexture } from '../render/noise';
import { Pipeline, QUALITY, type QualityName } from '../render/pipeline';
import { createEnvironment } from '../render/sky';
import { clamp, lerp } from '../sim/math';
import { Fx } from './fx';
import { fadeUniforms } from './fade';
import { floraUniforms, PUSH, trimFlora } from './flora';
import { buildGlobe, buildScenery, globeMaterial, groundUniforms, lakeUniforms } from './ground';
import { placeAt, placeOn } from './place';
import { BURROW_DEEP, type Globe, R } from './moon';
import { RULES } from './rules';
import { Space, SUN } from './space';
import { add, anyTangent, bearing, cross, dot, flat, mul, toward, turn, unit, type V, v3, walk } from './vec';
import type { Hero, Monster, Thing, World } from './world';

const SIZE = 1.12;
const HERO = 1.0;
const T = (v: V, out = new THREE.Vector3()) => out.set(v.x, v.y, v.z);

export interface Shot {
  eye: V;
  at: V;
  up: V;
  fov: number;
}
interface Mood {
  stride: number; fear: number; panic: number; near: number; walk: number; seen: number;
}

/** Рисует круглую планету и всех, кто на ней. Правил не знает */
export class View {
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1200);
  readonly fx = new Fx();
  readonly species: Record<MonsterKind, Species[]> = createSpecies();
  onStep: (m: Monster, s: Species) => void = () => {};
  shaking = true;
  /** Поворот и приближение камеры в виде сверху */
  yaw = 0;
  zoom = 1;
  /** Камера заставки: пока задана, игрок ею не управляет */
  shot: Shot | null = null;
  /** Затмение: светят только фонарь и глаза */
  night = false;
  private dark = 0;
  /** 0 - планета издали (меню), 1 - игра */
  flight = 0;
  playing = false;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pipeline: Pipeline;
  private readonly scene = new THREE.Scene();
  private readonly beam: Beam;
  private readonly sun = new THREE.DirectionalLight(0xffe9c4, 3.6);
  /** Голубой свет Земли на ночной стороне */
  private readonly earth = new THREE.DirectionalLight(0x86aef0, 0.85);
  private readonly ambient = new THREE.HemisphereLight(0x9db8ff, 0x3c3f58, 0.5);
  private readonly burst = new THREE.PointLight(0xffe0b0, 0, 34, 1.4);
  private burstPower = 0;
  private readonly space = new Space();
  private readonly ground: THREE.Mesh;
  private scenery: THREE.Group | null = null;
  private readonly crowd: Crowd;
  private readonly pose = new Pose();
  private readonly suits = SUITS.map((q) => createAstronaut(q));
  /** Наряд из гардероба */
  private suit = 0;
  private ray = 0;
  private hat = -1;
  /** Луч второго игрока создаётся, когда впервые понадобился */
  private beam2: Beam | null = null;
  private readonly detail: THREE.Texture;
  /** Что показывать за меню: astronaut - вблизи с фонарём, planet - планета издали */
  scenePlan: 'hero' | 'planet' = 'hero';
  private readonly index = new Map<Species, number>();
  private readonly extra: number;
  private readonly moods = new Map<number, Mood>();
  private globe!: Globe;
  private time = 0;
  private frame = 0;
  private readonly legs = [0, 0];
  private readonly stride = [0, 0];
  private fall = 0;
  private hurt = 0;
  private orbit = 0;
  private readonly basis = new THREE.Matrix4();
  private quality: QualityName = 'high';
  private css = [1, 1];

  constructor(canvas: HTMLCanvasElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    r.autoClear = false;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.15;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    const detail = (this.detail = createRegolithTexture());
    this.beam = new Beam(detail);
    this.pipeline = new Pipeline(r, this.beam);
    const crown = new RigBuilder();
    const c0 = crown.bone(-1, 0, 0, 0);
    const gold = { color: 0xffb020, metal: 0.9, rough: 0.2, glow: 0.35, bump: 0 };
    crown.add(new THREE.TorusGeometry(0.42, 0.08, 10, 32).rotateX(Math.PI / 2), c0, gold);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * 0.42, Math.sin(a) * 0.42];
      crown.spike(c0, [x, 0, z], [x * 1.25, 0.46, z * 1.25], 0.12, gold);
      crown.bead(c0, [x * 1.28, 0.5, z * 1.28], 0.07, 0xff3050, 3);
    }
    const all = (['small', 'medium', 'large'] as const).flatMap((k) => this.species[k]);
    all.forEach((s, i) => this.index.set(s, i));
    this.extra = all.length; // дальше: астронавт, корона, бочка, целый камень, потрескавшийся камень
    const things = createThings();
    this.crowd = new Crowd([...all.map((s) => s.rig), this.suits[0].rig, crown.build(), things[0], ...[0, 1, 2, 3].map(crackedStone), kingBall(), crystal(), things[3], ...this.suits.slice(1).map((q) => q.rig), ...createHats()], detail);

    this.scene.environment = createEnvironment(r);
    this.scene.environmentIntensity = 0.5;
    const s = this.sun.shadow;
    Object.assign(s.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 5, far: 95 });
    s.bias = -0.0006;
    s.normalBias = 0.06;
    s.radius = 2.5;
    this.ground = new THREE.Mesh(new THREE.BufferGeometry(), globeMaterial(detail));
    this.ground.receiveShadow = true;
    this.ground.frustumCulled = false;
    this.scene.add(this.camera, this.ambient, this.sun, this.sun.target, this.earth, this.burst, this.ground, this.space.group, this.crowd.group, this.beam.light, this.beam.light.target, this.beam.motes, this.fx.group);
    this.beam.setHalfAngle((RULES.beam.half * Math.PI) / 180);
    this.setQuality('high');
  }

  /** Новая Луна: рельеф, норы, скалы */
  setMoon(moon: Globe): void {
    this.globe = this.fx.globe = moon;
    this.ground.geometry.dispose();
    this.ground.geometry = buildGlobe(moon);
    if (this.scenery) {
      this.scene.remove(this.scenery);
      this.scenery.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    this.scene.add((this.scenery = buildScenery(moon)));
    const l = moon.info.look;
    this.sun.color.set(l.sun);
    this.ambient.color.set(l.sky);
    this.ambient.groundColor.set(l.ground);
    this.earth.color.set(l.night);
    this.earth.intensity = l.nightPower;
    groundUniforms.uCrack.value.set(...l.glow);
    groundUniforms.uBurrow.value.set(...l.burrow);
    groundUniforms.uRough.value = l.rough;
    lakeUniforms.uSun.value.copy(SUN);
    lakeUniforms.uSky.value.set(...(l.air?.low ?? [0.2, 0.25, 0.35]));
    this.space.set(moon.info);
    this.reset();
  }

  reset(): void {
    this.moods.clear();
    this.fx.clear();
    this.fall = this.hurt = 0;
    this.dark = this.night ? 1 : 0;
  }

  setQuality(q: QualityName): void {
    this.quality = q;
    const s = QUALITY[q];
    this.sun.castShadow = s.moonShadow > 0;
    if (s.moonShadow && this.sun.shadow.mapSize.x !== s.moonShadow) {
      this.sun.shadow.mapSize.set(s.moonShadow, s.moonShadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.pipeline.setQuality(s);
    this.resize(this.css[0], this.css[1]);
  }

  resize(w: number, h: number): void {
    this.css = [w, h];
    const px = Math.min(devicePixelRatio || 1, 2) * QUALITY[this.quality].scale;
    // Больше полного HD рисовать незачем
    const k = Math.min(px, 1920 / w, 1200 / h);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(Math.round(w * k), Math.round(h * k), false);
    this.pipeline.setSize(Math.round(w * k), Math.round(h * k));
    this.beam.setPixelScale(k);
    this.camera.aspect = w / h;
  }

  get qualityName(): QualityName {
    return this.quality;
  }
  /** Название видеокарты */
  get gpu(): string {
    const gl = this.renderer.getContext();
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'неизвестна';
  }
  /** В какой стороне висит главное небесное тело */
  get skyMark(): V {
    const e = this.space.earth.clone().normalize();
    return v3(e.x, e.y, e.z);
  }
  /** Наряд из гардероба */
  dress(suit: string, ray: string, hat: string): void {
    this.suit = Math.max(0, SUITS.findIndex((x) => x.id === suit));
    this.ray = Math.max(0, RAYS.findIndex((x) => x.id === ray));
    this.hat = HATS.findIndex((x) => x.id === hat) - 1;
  }
  /** Второй фонарь: появляется вместе со вторым игроком */
  private twin(w: World): void {
    if (w.mate && !this.beam2) {
      const b = (this.beam2 = new Beam(this.detail));
      b.setHalfAngle((RULES.beam.half * Math.PI) / 180);
      b.tint.setRGB(0.5, 0.85, 1.2);
      this.scene.add(b.light, b.light.target, b.motes);
      this.pipeline.second = b;
      this.setQuality(this.quality);
    }
    if (!this.beam2) return;
    this.beam2.light.visible = !!w.mate && !w.over;
    this.beam2.motes.visible = !!w.mate;
    if (!w.mate) return;
    const at = placeAt(w.mate.n, w.mate.north, R + w.mate.h);
    this.beam2.widen = w.wide * (w.mate.turbo ? RULES.turbo.narrow : 1);
    this.beam2.day = this.beam.day;
    this.beam2.paint(0, w.mate.turbo ? 1 : 0);
    this.beam2.update(at, w.mate.aim, this.time);
  }

  /** Середина между игроками: на неё смотрит камера */
  private focus(w: World): V {
    return w.mate ? unit(add(w.me.n, w.mate.n)) : w.me.n;
  }

  speciesOf(m: Monster): Species {
    return this.species[m.kind][m.species];
  }

  /** Событие «вспышка света»: взрыв, фотовспышка */
  light(at: V, power: number, color = 0xffe0b0): void {
    T(at, this.burst.position);
    this.burst.color.set(color);
    this.burstPower = power;
  }
  ouch(): void {
    this.hurt = 1;
  }

  // ── Камера ──

  /** Где на экране (доли от -1 до 1) точка пространства; null - за спиной или за горизонтом */
  screen(p: V): { x: number; y: number } | null {
    const q = T(p);
    const c = this.camera.position;
    // Не закрывает ли точку сама планета
    const d = q.clone().sub(c);
    const l = d.length();
    d.divideScalar(l);
    const b = c.dot(d);
    const h2 = c.lengthSq() - b * b;
    if (b < 0 && h2 < (R - 1.2) ** 2 && l > -b) return null;
    q.project(this.camera);
    return q.z < 1 ? { x: q.x, y: q.y } : null;
  }

  /** Куда показывает курсор в виде сверху: угол от «севера» астронавта */
  cursorAngle(w: World, x: number, y: number): number {
    const c = this.camera;
    const ray = new THREE.Vector3(x, y, 0.5).unproject(c).sub(c.position).normalize();
    const o = c.position;
    const r = R + w.me.h + 1;
    const b = o.dot(ray);
    const q = b * b - (o.lengthSq() - r * r);
    const hit = o.clone().addScaledVector(ray, -b - Math.sqrt(Math.max(0, q)));
    const n = unit(v3(hit.x, hit.y, hit.z));
    return bearing(w.me.n, w.me.north, toward(w.me.n, n));
  }

  /**
   * Куда светить в меню. Камера там стоит низко за спиной, поэтому: курсор на лунатике - луч на него,
   * курсор на грунте - луч в эту точку (и назад, к зрителю, тоже), курсор в небе - луч вдаль под ним.
   */
  menuAngle(w: World, x: number, y: number): number {
    const c = this.camera;
    const { me } = w;
    let best: Monster | null = null;
    let close = 1e9;
    for (const m of w.monsters) {
      const s = this.speciesOf(m);
      // И там, где стоит, и там, откуда попятился: иначе луч его теряет
      for (const n of [m.n, m.burrow]) {
        const foot = R + this.globe.stand(n) + m.h;
        const low = T(mul(n, foot)).project(c);
        const top = T(mul(n, foot + s.height * s.size * m.radius * SIZE)).project(c);
        const far = c.position.distanceTo(T(mul(n, foot)));
        const wide = (m.radius * 1.3) / (far * Math.tan((c.fov * Math.PI) / 360) * c.aspect);
        if (low.z < 1 && Math.abs(x - low.x) < wide && y > low.y - 0.05 && y < top.y + 0.05 && far < close) [best, close] = [m, far];
      }
    }
    if (best) return bearing(me.n, me.north, toward(me.n, best.n));
    const up = T(me.n);
    const ray = new THREE.Vector3(x, y, 0.5).unproject(c).sub(c.position).normalize();
    const high = c.position.dot(up) - (R + me.h);
    const fall = -ray.dot(up);
    const flatRay = Math.sqrt(Math.max(1e-6, 1 - fall * fall));
    // Не дальше шестнадцати шагов по ровному месту
    const t = Math.min(fall > 1e-4 ? high / fall : 1e9, 16 / flatRay);
    const p = c.position.clone().addScaledVector(ray, t);
    const n = unit(v3(p.x, p.y, p.z));
    return w.dist(n, me.n) < 0.4 ? me.aim : bearing(me.n, me.north, toward(me.n, n));
  }

  private look(w: World, dt: number): void {
    const cam = this.camera;
    const me = w.me;
    if (this.shot) {
      this.flight = 1;
      T(this.shot.eye, cam.position);
      T(this.shot.up, cam.up);
      cam.lookAt(T(this.shot.at));
      if (this.shaking) cam.rotateZ(Math.sin(this.time * 47) * this.fx.shake ** 2 * 0.025);
      cam.fov = this.shot.fov * (cam.aspect < 1 ? 1.35 : 1);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      return;
    }
    const h = R + me.h;
    const kick = this.shaking ? this.fx.shake ** 2 : 0;
    const shake = () => (Math.sin(this.time * 53 + Math.random()) * kick * 0.35);
    if (this.playing) this.flight = Math.min(1, this.flight + dt / 1.5);
    else this.flight = Math.max(0, this.flight - dt / 1.2);
    const f = this.flight * this.flight * (3 - 2 * this.flight);

    this.orbit += dt * 0.05;
    const right = new THREE.Vector3();
    const away = { eye: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), at: new THREE.Vector3(), fov: 42 };
    if (this.scenePlan === 'planet') {
      // Планета целиком медленно поворачивается, сдвинутая вправо от меню
      const wide = clamp(1.25 / cam.aspect, 1, 2.2);
      away.eye.set(Math.cos(this.orbit) * 74 * wide, 26, Math.sin(this.orbit) * 74 * wide);
      right.crossVectors(away.eye, away.up).normalize();
      if (cam.aspect > 1.2) {
        away.at.addScaledVector(right, 17);
        away.eye.addScaledVector(right, 17);
      }
    } else {
      // Вблизи: астронавт справа, перед ним лунатики. Камера чуть дышит
      const f = me.north;
      const side = cross(f, me.n);
      const spot = (x: number, y: number, z: number) => add(add(mul(me.n, h + y), side, x), f, z);
      const tall = cam.aspect < 1;
      T(spot((tall ? -1.2 : -4.6) + Math.sin(this.time * 0.25) * 0.12, 1.75 + Math.sin(this.time * 0.33) * 0.05, tall ? -9.5 : -7.4), away.eye);
      T(spot(tall ? -0.6 : -2.55, tall ? 1.2 : 2.45, 4), away.at);
      T(me.n, away.up);
      away.fov = 40;
    }

    const mid = this.focus(w);
    const up = T(mid);
    const north = unit(flat(me.north, mid));
    const d = turn(mid, north, this.yaw);
    const spread = w.mate ? Math.max(0, w.dist(me.n, w.mate.n) - 6) * 0.9 : 0;
    const far = (23 + spread) * this.zoom * clamp(1.35 / cam.aspect, 1, 1.35);
    const tilt = (57 * Math.PI) / 180;
    const eye = T(add(mul(mid, h + Math.sin(tilt) * far), d, -Math.cos(tilt) * far));
    const at = T(add(mul(mid, h + 0.4), d, 1.6));
    let fov = 45;
    if (f < 1) {
      eye.lerpVectors(away.eye, eye, f);
      // Сквозь планету камера не летит
      const least = R + 2 + (1 - f) * 14;
      if (this.scenePlan === 'planet' && f < 0.9 && eye.length() < least) eye.setLength(least);
      at.lerpVectors(away.at, at, f);
      up.lerpVectors(away.up, up, f).normalize();
      fov = lerp(away.fov, fov, f);
    }
    cam.position.copy(eye);
    cam.up.copy(up);
    cam.lookAt(at);
    cam.rotateX(shake() * 0.12);
    cam.rotateZ(shake() * 0.12 + this.hurt * 0.05);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  // ── Кадр ──

  render(w: World, dt: number): void {
    this.time += dt;
    groundUniforms.uClock.value = floraUniforms.uClock.value = this.time;
    this.frame++;
    this.hurt = Math.max(0, this.hurt - dt * 2);
    this.fall += ((w.over ? 1 : 0) - this.fall) * Math.min(1, dt * 2.5);
    this.look(w, dt);
    this.fx.begin();
    this.crowd.begin();
    const me = w.me;
    placeAt(me.n, me.north, R + me.h, this.basis);
    const want = w.wide * (w.turbo ? RULES.turbo.narrow : 1);
    const ray = RAYS[this.ray];
    if (ray.id === 'rainbow') this.beam.tint.setHSL((this.time * 0.12) % 1, 1, 0.62);
    else this.beam.tint.setRGB(...ray.rgb);
    this.beam.widen += (want - this.beam.widen) * Math.min(1, dt * 10);
    this.beam.paint(0, w.turbo ? 1 : 0);
    this.beam.light.visible = !w.over || Math.sin(this.time * 30) > 0.6;
    this.beam.update(this.basis, w.aim, this.time);
    this.twin(w);

    // Солнце и Земля стоят на месте: на одной стороне Луны тёплый день, на другой голубая ночь
    const far = this.scenePlan === 'planet' && this.flight < 0.5;
    const n = T(me.n);
    // Затмение видно только с поверхности
    this.dark += ((this.night ? 1 : 0) - this.dark) * Math.min(1, dt * 1.5);
    this.space.dark = this.dark;
    lakeUniforms.uDay.value = 1 - this.dark * 0.93;
    const day = clamp((n.dot(SUN) + 0.15) / 0.45, 0, 1) * (1 - this.dark);
    this.ambient.position.copy(far ? this.camera.position : n).normalize();
    const look = this.globe.info.look;
    this.ambient.intensity = look.ambient * (far ? 1 : lerp(look.air ? 0.85 : 1.24, 1, day)) * (1 - this.dark * 0.72);
    this.sun.intensity = look.sunPower * (1 - this.dark * 0.985);
    this.earth.intensity = look.nightPower * (1 - this.dark * 0.6);
    this.scene.environmentIntensity = 0.5 * (1 - this.dark * 0.75);
    // Трава расступается, а то, что заслоняет астронавта, тает
    fadeUniforms.uHero.value.copy(n).multiplyScalar(R + me.h + 1.1);
    fadeUniforms.uSee.value = this.flight > 0.7 && !this.shot ? 1 : 0;
    if (this.frame % 8 === 1) trimFlora(this.scenery!, !far && !this.shot ? n : null, { low: 0.45, medium: 0.75, high: 1 }[this.quality]);
    const near = [...w.heroes.map((o) => ({ n: o.n, r: 1.1 })), ...w.monsters.filter((m) => m.state === 'walk').sort((a, b) => dot(b.n, me.n) - dot(a.n, me.n)).map((m) => ({ n: m.n, r: m.radius * 1.5 }))];
    for (let i = 0; i < PUSH; i++) {
      const o = near[i];
      const u = floraUniforms.uPush.value[i];
      if (o) u.set(o.n.x * (R + this.globe.relief(o.n)), o.n.y * (R + this.globe.relief(o.n)), o.n.z * (R + this.globe.relief(o.n)), o.r);
      else u.set(0, 0, 0, 0);
    }
    if (w.mate && !far) T(this.focus(w), n);
    this.sun.target.position.copy(n).multiplyScalar(far ? 0 : R);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 50);
    this.sun.shadow.intensity = far ? 0 : 1;
    this.earth.position.copy(this.space.earth).normalize().multiplyScalar(50);
    // Днём фонарь светит сильнее, иначе луч потеряется на солнце
    this.beam.day += (day - this.beam.day) * Math.min(1, dt * 3);
    const g = this.space.glare(this.camera);
    this.pipeline.glare(g.x, g.y, g.k * (1 - this.dark * 0.8));

    this.drawHero(w, me, 0, dt);
    if (w.mate) this.drawHero(w, w.mate, 1, dt);
    for (const q of w.drones) {
      this.pose.reset();
      const high = R + this.globe.stand(q) + 2.1 + Math.sin(this.time * 3) * 0.15;
      this.crowd.put(this.extra + 9, this.pose, placeAt(q, anyTangent(q), high).multiply(new THREE.Matrix4().makeRotationY(this.time * 3)), 0.85);
      this.fx.mark(1, q, 1.9, [1.5, 1.2, 0.6], 0.55, 1);
    }
    for (const o of w.things) this.drawThing(w, o, dt);
    for (const m of w.monsters) this.drawMonster(w, m, dt);
    for (const b of w.balls) {
      this.pose.reset();
      const spin = placeAt(b.n, unit(b.v), R + this.globe.stand(b.n) + 0.75).multiply(new THREE.Matrix4().makeRotationZ(-b.age * 9));
      const k = b.burn / RULES.attack.burn;
      this.crowd.put(this.extra + 7, this.pose, spin, 1 + k * 0.35, k);
      this.fx.mark(1, b.n, 1.1, [1.6, 0.4, 0.15], 0.9, 1 - k);
      if (dt > 0) this.fx.sprite(w.place({ n: b.n, h: 0.4 }), 0.5, 0.4, [2.6, 0.8, 0.25], { alpha: 0.7 });
    }
    for (const c of w.crystals) {
      this.pose.reset();
      const grow = Math.min(1, c.age * 2);
      const near = anyTangent(c.n);
      const at = placeAt(c.n, near, R + this.globe.stand(c.n) + 0.25 + Math.sin(this.time * 2 + c.id) * 0.12 + c.lit * 0.8).multiply(new THREE.Matrix4().makeRotationY(this.time * (0.7 + c.lit * 9)));
      this.crowd.put(this.extra + 8, this.pose, at, 1.25 * grow, 0);
      this.fx.mark(1, c.n, 1.7, [0.2, 1.5, 1.9], 1, c.lit > 0.02 ? c.lit : 0.5 + 0.2 * Math.sin(this.time * 4));
      this.fx.mark(0, c.n, 1, [0, 0, 0], 0.5);
      if (c.lit > 0.05 && dt > 0) this.fx.sprite(w.place({ n: c.n, h: 0.8 }), 0.35, 0.5, [0.6, 2, 2.4], { v: mul(c.n, 4), alpha: 0.7 });
    }
    this.drawDangers(w, dt);
    for (const [id, q] of this.moods) if (q.seen !== this.frame) this.moods.delete(id);
    this.fx.lumps = w.chunks.map((c) => ({ p: c.p, size: c.size, c: new THREE.Color(this.speciesOf(c.from).slime) }));
    if (w.held) {
      const hand = add(add(mul(me.n, R + me.h + 1.3), w.aimDir, 0.7), cross(w.aimDir, me.n), -0.35);
      this.fx.tether(hand, w.place(w.held));
    }
    this.crowd.end();
    this.fx.update(dt);
    this.burstPower = Math.max(0, this.burstPower - dt * 2);
    this.burst.intensity = this.burstPower ** 2 * 150;
    this.space.update(this.camera, this.time, this.scenePlan === 'hero' ? 1 : clamp((this.flight - 0.35) / 0.5, 0, 1));
    this.pipeline.flash = clamp(this.hurt * 0.75 + this.fall * 0.5, 0, 1);
    this.pipeline.render(this.scene, this.camera, this.time);
  }

  private drawHero(w: World, me: Hero, who: 0 | 1, dt: number): void {
    const s = Math.sqrt(dot(me.v, me.v));
    this.legs[who] += (clamp(s / 3, 0, 1) - this.legs[who]) * Math.min(1, dt * 10);
    const before = this.stride[who];
    this.stride[who] += dt * s * 1.9;
    if (Math.floor(this.stride[who] / Math.PI) !== Math.floor(before / Math.PI) && s > 2) this.fx.dust(me.n, 0.45, false, mul(me.v, -0.1));
    this.fx.mark(0, me.n, 1.1, [0, 0, 0], 0.75);
    if (w.mate) this.fx.mark(1, me.n, 1, who ? [0.2, 0.9, 1.6] : [1.4, 0.9, 0.3], 1, 1);
    if (w.shields > 0 && who === 0) this.fx.mark(1, me.n, 1.35, [0.3, 0.8, 1.6], 0.8, 1);
    if (s > 1.5 && this.globe.wet(me.n) > 0.2 && dt > 0 && Math.random() < dt * 16) this.fx.splash(me.n, 0.5, this.drops);
    // После удара мигает: сейчас его не тронут
    if (w.safe > 0 && w.safe < 3 && !w.over && !w.won && Math.sin(this.time * 26) > 0.35) return;
    const p = this.pose;
    p.reset();
    // Второй игрок одет иначе, чем первый
    const suit = who ? (this.suit + 4) % this.suits.length : this.suit;
    const joy = w.won && !w.endless ? 1 : 0;
    this.suits[suit].animate(p, this.time, 0, this.stride[who], this.fall, joy);
    const dir = w.dirOf(me);
    this.crowd.put(suit ? this.extra + 9 + suit : this.extra, p, placeOn(this.globe, me.n, dir, 0, this.flight > 0.3 ? 0.75 : 0.25, me.h), HERO);
    if (this.hat < 0 || who) return;
    p.reset();
    // Пропеллер крутится сам, остальные шапки сидят смирно
    if (HATS[this.hat + 1].id === 'heli') p.ry[1] = this.time * 14;
    p.rz[0] = -0.05 + this.fall * 1.4;
    const hop = Math.abs(Math.sin(this.time * 6)) * 0.42 * joy;
    const top = placeOn(this.globe, me.n, dir, 0, this.flight > 0.3 ? 0.75 : 0.25, me.h).multiply(new THREE.Matrix4().makeTranslation(-this.fall * 1.4, 2.17 + hop - this.fall * 0.6, 0));
    this.crowd.put(this.extra + 9 + this.suits.length + this.hat, p, top, HERO);
  }

  /** Цвет брызг: вода или светящаяся слизь */
  private get drops(): [number, number, number] {
    return this.globe.info.land.liquid === 'slime' ? [0.4, 1.8, 1.2] : [0.8, 1.3, 1.6];
  }

  /** Стихии: сначала круг-предупреждение, потом само бедствие */
  private drawDangers(w: World, dt: number): void {
    const { fx } = this;
    const steam = this.globe.info.look.steam;
    const kind = this.globe.info.strike ?? 'meteor';
    for (const d of w.dangers) {
      const pulse = 0.7 + 0.3 * Math.sin(this.time * 14);
      if (d.kind === 'quake') {
        this.fx.shake = Math.max(this.fx.shake, d.warn > 0 ? 0.25 : 0.75);
        if (dt > 0 && Math.random() < 0.6) fx.dust(walk(w.me.n, turn(w.me.n, w.me.north, Math.random() * 6.28), (3 + Math.random() * 10) / R), 1.4);
        continue;
      }
      const r = d.kind === 'strike' ? RULES.hazard.strikeRadius : d.kind === 'geyser' ? RULES.hazard.geyserRadius : 2.3;
      if (d.warn > 0) {
        const c: [number, number, number] = d.kind === 'strike' ? (kind === 'bolt' ? [0.6, 0.9, 2] : kind === 'ice' ? [0.4, 1.2, 1.8] : [1.6, 0.4, 0.1]) : steam;
        fx.mark(1, d.n, r * 1.08, c, pulse, clamp(d.warn / 2.2, 0.05, 1));
        if (dt > 0 && d.kind === 'strike') fx.fall(d.n, d.warn, kind);
        if (dt > 0 && d.kind === 'geyser' && Math.random() < 0.4) fx.sprite(fx.at(d.n, 0.3), 0.3, 0.7, steam, { v: mul(d.n, 3), grow: 1, alpha: 0.5 });
      } else if (dt > 0) {
        if (d.kind === 'geyser') fx.jet(d.n, steam);
        else fx.whirl(d.n, this.time, d.kind === 'blizzard' ? [0.7, 1.4, 2] : steam);
        fx.mark(0, d.n, 2.4, [0, 0, 0], 0.4);
      }
    }
  }

  private drawThing(w: World, o: Thing, dt: number): void {
    const p = this.pose;
    p.reset();
    const s = Math.sqrt(dot(o.v, o.v));
    const d = s > 0.3 ? unit(o.v) : o.held ? w.aimDir : anyTangent(o.n);
    const height = R + this.globe.stand(o.n) + o.h;
    // Катится и кувыркается вокруг своей середины
    const m = placeAt(o.n, d, height + 0.6);
    m.multiply(new THREE.Matrix4().makeRotationZ(-o.spin)).multiply(new THREE.Matrix4().makeTranslation(0, -0.6, 0));
    const look = o.kind === 'barrel' ? this.extra + 2 : this.extra + 3 + clamp(RULES.stone.hp - o.hp, 0, 3);
    this.crowd.put(look, p, m, 1.05);
    if (o.kind === 'stone' && w.target !== o) this.fx.mark(1, o.n, 1.05, [0.2, 0.7, 0.9], 0.4 / (1 + o.h), 0.8);
    this.fx.mark(0, o.n, 0.95, [0, 0, 0], 0.7 / (1 + o.h * 0.4));
    if (w.target === o) this.fx.mark(1, o.n, 1.25, [0.3, 1.3, 1.8], 1, 0.7 + 0.3 * Math.sin(this.time * 6));
    if (o.h > 4) this.fx.mark(1, o.n, 1.6, [1.3, 0.8, 0.2], 1, clamp(o.h / 16, 0, 1));
    if (o.flying && dt > 0) this.fx.sprite(w.place(o), 0.7, 0.4, o.kind === 'barrel' ? [1.6, 0.7, 0.2] : [0.3, 1, 1.3], { alpha: 0.5 });
  }

  private drawMonster(w: World, m: Monster, dt: number): void {
    const sp = this.speciesOf(m);
    const fx = this.fx;
    let q = this.moods.get(m.id);
    if (!q) this.moods.set(m.id, (q = { stride: m.id * 1.7, fear: 0, panic: 0, near: 0, walk: 0, seen: 0 }));
    q.seen = this.frame;
    const ease = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
    const flying = m.state === 'space' || m.state === 'hop';
    const speed = Math.sqrt(dot(m.v, m.v));
    const d = w.dist(m.n, w.me.n);
    q.fear = ease(q.fear, m.lit || flying || m.state === 'held' || m.stun > 0 ? 1 : 0, m.lit ? 14 : 3.5);
    q.panic = ease(q.panic, m.charge > 0.1 || flying ? 1 : 0, 6);
    q.walk = ease(q.walk, m.state === 'held' ? 1 : clamp(speed / 1.2, 0, 1), 10);
    q.near = ease(q.near, m.lit ? 0 : clamp((7.5 - d) / 5, 0, 1), 5);
    const before = q.stride;
    q.stride += (dt * (m.state === 'held' ? 5 : Math.min(speed, 11)) * sp.pace * 1.55) / m.radius;
    const ground = m.state === 'walk' && m.h < 0.4;
    if (ground && Math.floor(q.stride / Math.PI) !== Math.floor(before / Math.PI)) {
      this.onStep(m, sp);
      if (m.kind === 'large' || speed > 3) fx.dust(m.n, m.radius * 0.7, m.lit, mul(m.v, -0.15));
    }
    const size = m.radius * sp.size * SIZE;
    const act: Act = { t: this.time + m.id * 3.7, stride: q.stride, walk: q.walk, fear: q.fear, panic: q.panic, near: q.near, climb: 0, air: m.h };
    const p = this.pose;
    p.reset();
    let place: THREE.Matrix4;
    if (m.state === 'rise') {
      if (m.t < 0) {
        // Гул и пыль: сейчас отсюда кто-то вылезет
        if (dt > 0 && Math.random() < 0.6) fx.puff(m.burrow, 2, m.radius * 0.8, 1.4);
        fx.mark(1, m.burrow, 1.7, [1.3, 0.5, 0.12], 0.9, clamp(-m.t, 0, 1));
        return;
      }
      const k = clamp(m.t / m.riseTime, 0, 1);
      const rise = k * k * (3 - 2 * k) + Math.sin(k * Math.PI * 5) * 0.045 * (1 - k);
      act.climb = 1 - k;
      act.walk = 0.7;
      act.near = 1 - k * 0.6;
      act.stride = this.time * 9;
      place = placeAt(m.n, m.heading, R + this.globe.relief(m.n) - Math.min(BURROW_DEEP, sp.height * size * 1.05) * (1 - rise));
      if (dt > 0 && Math.random() < dt * 18) fx.puff(m.n, 1, m.radius, 1.2);
    } else if (m.state === 'space') {
      // Кувыркается в невесомости, удаляясь по прямой
      const up = unit(m.p);
      const f = unit(flat(m.pv, up));
      place = placeAt(up, f, 0);
      place.setPosition(m.p.x, m.p.y, m.p.z);
      place.multiply(new THREE.Matrix4().makeRotationZ(m.t * 5 + m.id)).multiply(new THREE.Matrix4().makeTranslation(0, -m.radius, 0));
      if (dt > 0) {
        const c = new THREE.Color(sp.slime);
        for (let i = 0; i < 2; i++) fx.sprite(m.p, m.radius * 0.6, 0.55, [c.r * 1.5, c.g * 1.5, c.b * 1.5], { alpha: 0.55 });
      }
    } else {
      const f = unit(flat(m.heading, m.n));
      place = placeOn(this.globe, m.n, f, m.h, m.h > 0.5 ? 0.2 : 0.75, this.globe.stand(m.n));
      if (m.state === 'hop') place.multiply(new THREE.Matrix4().makeRotationZ(-m.t * 7));
      // Почти оторвался: подпрыгивает и наклоняется назад
      if (m.charge > 0.55) p.rz[0] += Math.sin(this.time * 40) * 0.05 * m.charge;
      if (dt > 0 && speed > 5 && Math.random() < dt * 40) {
        const c = new THREE.Color(sp.slime);
        fx.sprite(w.place(m), m.radius * 0.45, 0.4, [c.r * 1.4, c.g * 1.4, c.b * 1.4], { alpha: 0.5 });
      }
      if (w.target === m) fx.mark(1, m.n, m.radius * 1.7, [0.3, 1.3, 1.8], 1, 0.7 + 0.3 * Math.sin(this.time * 6));
      if (m.state === 'hop') fx.mark(1, m.n, 3, [1.4, 0.3, 0.15], 1, clamp(1 - m.t / 2.3, 0, 1));
    }
    sp.animate(p, act);
    if (act.climb > 0) p.rz[0] += Math.sin(this.time * 7 + m.id) * 0.12 * act.climb + 0.35 * act.climb;
    const mad = m.angry > 0 && Math.sin(this.time * 24) > 0.2;
    // Призрак тает в темноте, замороженный покрыт льдом
    const ghost = m.kind === 'small' && m.species === 6 && m.state === 'walk' ? clamp(0.93 - q.fear * 1.2, 0, 0.93) : 0;
    this.crowd.put(this.index.get(sp)!, p, place, size, m.ice > 0 ? -Math.min(1, m.ice) : m.gold ? 1 : mad || m.act === 'rush' ? 0.55 : m.act === 'aim' && Math.sin(this.time * 22) > 0 ? 0.7 : 0, ghost);
    const wet = m.state === 'walk' && this.globe.wet(m.n) > 0.2;
    if (wet && dt > 0 && speed > 1 && Math.random() < dt * 12) fx.splash(m.n, m.radius * 0.6, this.drops);
    if (m.act === 'aim' || m.act === 'rush') {
      // Огоньки на грунте: куда король помчится
      const dir = m.act === 'aim' ? toward(m.n, w.me.n) : unit(m.v);
      for (let i = 1; i < 8; i++) fx.mark(1, walk(m.n, dir, (m.radius + i * 1.2) / R), 0.4, [2, 0.35, 0.15], clamp(Math.sin(this.time * 12 - i) + 0.6, 0, 1), 0.5);
    }
    if (m.king && m.state !== 'space') {
      p.reset();
      const top = place.clone().multiply(new THREE.Matrix4().makeTranslation(m.radius * 0.35, sp.height * size + 0.35 + Math.sin(this.time * 2.5) * 0.12, 0));
      this.crowd.put(this.extra + 1, p, top.multiply(new THREE.Matrix4().makeRotationY(this.time)), 2.1);
    }
    if (m.state !== 'space') fx.mark(0, m.n, m.radius * 1.55, [0, 0, 0], (0.85 * (1 - act.climb)) / (1 + m.h * 0.3));
  }
}

/** Друза: один большой кристалл и пять вокруг */
function crystal() {
  const b = new RigBuilder();
  const r = b.bone(-1, 0, 0, 0);
  const skin = { color: 0x38d8ff, glow: 1.1, rough: 0.12, metal: 0.1, bump: 0 };
  const stick = (x: number, z: number, h: number, w: number) => {
    const g = new THREE.CylinderGeometry(w, w * 0.8, h * 0.7, 6).translate(0, h * 0.35, 0);
    const top = new THREE.ConeGeometry(w, h * 0.3, 6).translate(0, h * 0.85, 0);
    for (const q of [g, top]) b.add(q.rotateZ(-x * 0.9).rotateX(z * 0.9).translate(x * 0.55, 0, z * 0.55), r, skin);
  };
  stick(0, 0, 1.5, 0.27);
  for (let i = 0; i < 5; i++) stick(Math.cos(i * 1.257) * 0.55, Math.sin(i * 1.257) * 0.55, 0.75 + (i % 3) * 0.17, 0.15);
  return b.build();
}

/** Огненный ком короля */
function kingBall() {
  const b = new RigBuilder();
  const r = b.bone(-1, 0, 0, 0);
  b.ball(r, [0, 0, 0], [0.55, 0.55, 0.55], { color: 0xff4a1a, glow: 2.2, rough: 0.6, bump: 1 }, (x, y, z) => 1 + Math.sin(x * 9) * Math.sin(y * 8 + 1) * Math.sin(z * 7) * 0.22);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const y = 1 - (i + 0.5) / 4.5;
    const q = Math.sqrt(1 - y * y);
    b.spike(r, [Math.cos(a) * q * 0.45, y * 0.45, Math.sin(a) * q * 0.45], [Math.cos(a) * q * 0.85, y * 0.85, Math.sin(a) * q * 0.85], 0.14, { color: 0xffb02a, glow: 2.4, bump: 0 });
  }
  return b.build();
}

/** Камень с трещинами: чем больше ударов, тем их больше */
function crackedStone(hits: number) {
  const b = new RigBuilder();
  const r = b.bone(-1, 0, 0, 0);
  // Железный метеорит: тёмный, с вмятинами, такой найдётся на любой планете
  const stone = { color: 0x7c7f8a, rough: 0.42, metal: 0.55, bump: 1 };
  b.ball(r, [0, 0.55, 0], [0.7, 0.6, 0.65], stone, (x, y, z) => 1 + Math.sin(x * 7 + 1) * Math.sin(y * 5) * 0.1 + Math.sin(z * 6) * 0.07 - hits * 0.035 * Math.max(0, Math.sin(x * 5 + z * 4 + hits)));
  const hot = { color: hits > 2 ? 0xff4a1a : 0xffa02a, glow: 1.6 + hits * 0.6, bump: 0 };
  // Светящиеся трещины по поверхности
  for (let i = 0; i < hits * 3; i++) {
    const a = i * 2.4;
    const pts: [number, number, number][] = [];
    for (let j = 0; j < 4; j++) {
      const u = a + j * 0.3 + Math.sin(i * 5 + j * 2) * 0.22;
      const v = -0.5 + j * 0.42 + Math.sin(i * 3 + j) * 0.12;
      const x = Math.cos(u) * Math.cos(v), y = Math.sin(v), z = Math.sin(u) * Math.cos(v);
      const k = 1.0 + Math.sin(x * 7 + 1) * Math.sin(y * 5) * 0.1 + Math.sin(z * 6) * 0.07;
      pts.push([x * 0.7 * k, 0.55 + y * 0.6 * k, z * 0.65 * k]);
    }
    b.tube([r], pts, [0.012, 0.03, 0.03, 0.01], hot, 5, 4);
  }
  return b.build();
}
