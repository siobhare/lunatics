import * as THREE from 'three';
import { CONFIG, type MonsterKind } from '../config';
import { clamp, lerp, lerpAngle, wrapAngle } from '../sim/math';
import type { Monster } from '../sim/monster';
import { type AllyKind, type BonusKind, crackPoint, type GameEvent, type World } from '../sim/world';
import { Beam } from './beamLight';
import { createAstronaut } from './creatures/astronaut';
import { Crowd } from './figures';
import { Pose, RigBuilder } from './creatures/rig';
import { type Act, createSpecies, type Species } from './creatures/species';
import { Effects } from './burst';
import { GroundLayer } from './groundLayer';
import { createRegolithTexture } from './noise';
import { Pipeline, QUALITY, type QualityName } from './pipeline';
import { LOOKS, type PlanetId } from './planets';
import { createEnvironment, Sky, SUN } from './sky';
import {
  BURROW_DEPTH, BURROWS, createRocks, createTerrain, groundHeight, groundOf, nearestBurrow, placeOnGround, planetUniforms, useGround,
} from './terrain';
import { createHats, createThings } from './creatures/species2';
import { HATS, RAYS, SUITS } from '../meta';
import { Air, Barrier, CAPS, createDecor, createPeak, eruption, VOLCANO } from './decor';
import { STRETCH, worldAngle } from './space';
import { createDome, createIce, createLander, createRover, createVenera, createWalls } from './walls';

/** Высота, на которой лежит точка под курсором: примерно середина монстра */
const AIM_PLANE = 0.7;
/** Больше точек, чем в Full HD, не рисуем: на 4K-экранах это сберегает кадры */
const MAX_PIXELS = 1920 * 1080;
const ASTRONAUT_SIZE = 1.28;
const BONUS_COLOR: Record<BonusKind, number> = { wide: 0xffd23a, back: 0xff6a2a, frost: 0x4ab8ff, shield: 0x4affa0, ally: 0xffffff };
const ALLIES: AllyKind[] = ['fire', 'gas', 'hammer'];
const ORBS = Object.keys(BONUS_COLOR).length;
export interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}
const KINDS: MonsterKind[] = ['small', 'medium', 'large'];

/** То, что нужно помнить о монстре между кадрами ради плавной анимации */
interface Mood {
  seen: number;
  stride: number;
  fear: number;
  panic: number;
  near: number;
  walk: number;
  dust: number;
  ghost: number;
}

export interface Footstep {
  monster: Monster;
  species: Species;
}

/** Рисует мир. Ничего в нём не меняет */
export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly species = createSpecies();
  /** Кто и когда топнул: слушает звук */
  onStep: (s: Footstep) => void = () => {};
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(22, 16 / 9, 0.3, 1200);
  private readonly beam: Beam;
  private readonly layer = new GroundLayer();
  private readonly effects = new Effects(this.layer);
  private readonly terrain: THREE.Mesh;
  private readonly crowd: Crowd;
  private readonly pipeline: Pipeline;
  private readonly moon = new THREE.DirectionalLight(0xc4d4ff, 0.85);
  readonly sky = new Sky();
  private readonly ambient = new THREE.HemisphereLight(0xaec2ee, 0x30323c, 0.27);
  private readonly scenery = new Map<PlanetId, THREE.Group>();
  private planet: PlanetId | null = null;
  private flightDelay = 0;
  private readonly suits = SUITS.map((q) => createAstronaut(q));
  private suit = 0;
  private readonly helpers = [
    createAstronaut({ cloth: 0xff7a2a, trim: 0x2a2a34, visor: 0xffe04a }, 'fire'),
    createAstronaut({ cloth: 0x4ad03a, trim: 0xffe04a, visor: 0xb8ff4a }, 'gas'),
    createAstronaut({ cloth: 0x3a7aff, trim: 0xffd23a, visor: 0x8ae8ff }, 'hammer'),
  ];
  private hat = -1;
  private ray = 0;
  /** Победа: камера облетает танцующего астронавта */
  party = false;
  /** Затмение: почти нет света, кроме фонаря */
  night = false;
  /** Танец победы, 0..1 */
  private joy = 0;
  private readonly barrier = new Barrier();
  private readonly pose = new Pose();
  private readonly moods = new Map<number, Mood>();
  /** Игровая камера ходит вокруг астронавта: yaw - куда смотрит, zoom 0 - у плеча, 1 - с высоты */
  yaw = -Math.PI / 2;
  zoom = 0.6;
  /** Живая камера: сама слегка поворачивается за лучом и следит за опасностью */
  lively = true;
  private zoomNow = 0.6;
  private yawNow = -Math.PI / 2;
  private sway = 0;
  private closeUp = 0;
  private punch = 0;
  private busy = 0;
  private readonly gameShot: Shot = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 45 };
  private readonly air = new Air();
  private indexOf!: Map<Species, number>;
  private extra = 0;
  private turbo = 0;
  /** Сколько секунд ещё трясётся земля */
  private rumble = 0;
  private peek = 0;
  private readonly steam = new THREE.Color();
  /** Свет от вспышки, в остальное время погашен */
  private readonly burstLight = new THREE.PointLight(0xffe6bc, 0, 60, 1.1);
  private burstPower = 0;
  /** Низкая камера главного меню: астронавт, горизонт и Земля */
  private readonly menuShot: Shot = {
    pos: new THREE.Vector3(-4.6, 1.55, 7.4),
    look: new THREE.Vector3(-2.55, 2.75, -4),
    fov: 40,
  };
  private flight = 0; // 0 - меню, 1 - игра
  private flightTarget = 0;
  private world: World | null = null;
  private time = 0;
  private frame = 0;
  private readonly legs = [{ yaw: 0, step: 0 }, { yaw: 0, step: 0 }];
  /** Где сейчас нарисован первый игрок: от него считаются прицел и камера */
  private readonly here = { x: 0, z: 0 };
  private readonly anchor = { x: 0, z: 0 };
  /** Луч второго игрока создаётся, когда впервые понадобился */
  private beam2: Beam | null = null;
  private detail!: THREE.Texture;
  private threat = 0;
  /** Горы на поле боя: лепятся заново для каждой планеты */
  private readonly hills = new THREE.Group();
  private hillKey = '';
  /** Заставка: чужая камера вместо игровой */
  cine: Shot | null = null;
  private fall = 0;
  private quality: QualityName = 'high';
  private cssWidth = 1;
  private cssHeight = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const detail = (this.detail = createRegolithTexture());
    this.beam = new Beam(detail);
    this.pipeline = new Pipeline(this.renderer, this.beam);
    const orb = (color: number) => {
      const b = new RigBuilder();
      const root = b.bone(-1, 0, 0, 0);
      b.ball(root, [0, 0, 0], [0.4, 0.4, 0.4], { color, glow: 1.4, rough: 0.1, bump: 0 });
      for (const r of [0, Math.PI / 2]) b.add(new THREE.TorusGeometry(0.58, 0.07, 8, 28).rotateY(r), root, { color: 0xdfe6f2, metal: 0.8, rough: 0.2, bump: 0 });
      return b.build();
    };
    const crown = new RigBuilder();
    const c0 = crown.bone(-1, 0, 0, 0);
    crown.add(new THREE.TorusGeometry(0.42, 0.08, 10, 32).rotateX(Math.PI / 2), c0, { color: 0xffb020, metal: 0.9, rough: 0.2, glow: 0.35, bump: 0 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * 0.42, Math.sin(a) * 0.42];
      crown.spike(c0, [x, 0, z], [x * 1.25, 0.46, z * 1.25], 0.12, { color: 0xffb020, metal: 0.9, rough: 0.2, glow: 0.35, bump: 0 });
      crown.bead(c0, [x * 1.28, 0.5, z * 1.28], 0.07, 0xff3050, 3);
    }
    const all = KINDS.flatMap((k) => this.species[k]);
    this.indexOf = new Map(all.map((s, i) => [s, i]));
    // Дальше по порядку: астронавт, корона, четыре бонуса, бочка, камень, кристалл, спутник
    this.extra = all.length;
    this.crowd = new Crowd(
      [...all.map((s) => s.rig), this.suits[0].rig, crown.build(), ...Object.values(BONUS_COLOR).map(orb), ...createThings(), ...this.suits.slice(1).map((q) => q.rig), ...createHats(), ...this.helpers.map((q) => q.rig)],
      detail,
    );

    this.scene.environment = createEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.5;
    this.scene.add(this.ambient);
    this.moon.position.copy(SUN).multiplyScalar(60);
    const s = this.moon.shadow;
    s.camera.left = -30;
    s.camera.right = 30;
    s.camera.top = 25;
    s.camera.bottom = -25;
    s.camera.near = 10;
    s.camera.far = 110;
    s.bias = -0.0006;
    s.normalBias = 0.06;
    s.radius = 2.5;
    this.scene.add(this.moon);

    this.burstLight.position.set(0, 4.5, 0);
    this.scene.add(this.burstLight);
    this.terrain = createTerrain(detail, this.layer.target.texture, this.layer.size);
    this.scene.add(
      this.terrain,
      createWalls(),
      this.sky.group,
      this.crowd.group,
      this.beam.light,
      this.beam.light.target,
      this.beam.motes,
      this.effects.group,
      this.air.points,
      this.barrier.mesh,
      this.hills,
    );
    this.setPlanet('moon');
    this.setQuality('high');
  }

  /** Переносит площадку на другую планету: грунт, камни, свет, небо и декорации */
  setPlanet(id: PlanetId): void {
    if (id === this.planet) return;
    if (this.planet) this.scenery.get(this.planet)!.visible = false;
    this.planet = id;
    this.raiseHills();
    this.terrain.geometry = useGround(id).mesh();
    let g = this.scenery.get(id);
    if (!g) {
      g = createRocks(id);
      const add = (o: THREE.Group, x: number, z: number, yaw: number, size: number) => {
        placeOnGround(o, x, z, yaw, size);
        g!.add(o);
      };
      const ours: Partial<Record<PlanetId, (() => THREE.Group)[]>> = {
        moon: [createLander, createRover], venus: [createVenera], mars: [createRover, createDome], iapetus: [createIce, createLander], pluto: [createLander, createIce], europa: [createDome], miranda: [createRover],
      };
      ours[id]?.forEach((make, i) => add(make(), i ? 19.6 : -19.6, i ? 4.5 : 1.5, i ? 2.6 : 0.5, 0.78));
      g.add(createDecor(id));
      this.scenery.set(id, g);
      this.scene.add(g);
    }
    g.visible = true;
    const l = LOOKS[id];
    this.moon.color.set(l.sun);
    this.moon.intensity = l.sunPower;
    this.ambient.color.set(l.skyLight);
    this.ambient.groundColor.set(l.groundLight);
    this.ambient.intensity = l.ambient;
    planetUniforms.uHaze.value.set(...l.haze, l.hazePower);
    this.sky.set(id);
    this.air.set(id);
    this.steam.setRGB(...((id === 'io' ? [1.5, 1.2, 0.35] : id === 'jungle' ? [0.5, 1.5, 0.9] : [0.9, 1.25, 1.6]) as [number, number, number]));
    eruption.uLavaColor.value.set(...((id === 'jungle' ? [0.2, 2.2, 1.2] : id === 'abyss' ? [2.2, 0.35, 2.4] : [2.6, 0.62, 0.06]) as [number, number, number]));
    const c = LOOKS[id].burrow;
    (this.barrier.mesh.material.uniforms.uColor.value as THREE.Color).setRGB(0.25 + c[0] * 0.5, 0.35 + c[1] * 0.6, 0.5 + c[2] * 0.7);
    const lava = ({ europa: [0.1, 0.5, 0.9], jungle: [0.15, 1.3, 0.8], abyss: [1.3, 0.25, 1.4], io: [1.5, 0.6, 0.06] } as Partial<Record<PlanetId, number[]>>)[id] ?? [1.5, 0.34, 0.04];
    planetUniforms.uLava.value.set(lava[0], lava[1], lava[2], ['iapetus', 'europa', 'triton'].includes(id) ? 0.35 : 0.96);
  }

  /** Готовит остальные планеты понемногу, пока игрок в меню */
  prepare(ms: number): void {
    const end = performance.now() + ms;
    for (const id of Object.keys(LOOKS) as PlanetId[]) {
      if (groundOf(id).ready) continue;
      const job = (this.job?.id === id ? this.job : (this.job = { id, steps: groundOf(id).build() })).steps;
      while (performance.now() < end) if (job.next().done) return;
      return;
    }
  }
  private job: { id: PlanetId; steps: Generator<void, void> } | null = null;

  /** Полёт камеры: в игру или обратно в меню. instant - без перелёта */
  lookAtGame(game: boolean, instant = false, delay = 0): void {
    this.flightDelay = delay;
    this.flightTarget = game ? 1 : 0;
    if (instant) this.flight = this.flightTarget;
  }

  /** Куда сейчас смотрит камера: от этого угла отсчитывается джойстик */
  get facing(): number {
    return this.yawNow + this.sway;
  }

  get flying(): boolean {
    return this.flight !== this.flightTarget;
  }

  setWorld(world: World): void {
    this.world = world;
    this.moods.clear();
    this.hillsOf = world.hills;
    this.raiseHills();
    this.effects.clear();
    this.joy = 0;
    this.rumble = 0;
    this.party = false;
    this.fall = 0;
    this.legs[0].yaw = worldAngle(world.aim);
    this.beam.setHalfAngle(world.beamHalfAngle);
    if (world.p2 && !this.beam2) {
      const b = (this.beam2 = new Beam(this.detail));
      this.pipeline.second = b;
      this.pipeline.setQuality(QUALITY[this.quality]);
      this.scene.add(b.light, b.light.target);
    }
    if (this.beam2) this.beam2.light.visible = world.p2 !== null;
    if (world.p2) {
      this.legs[1].yaw = worldAngle(world.p2.aim);
      this.beam2!.setHalfAngle(world.beamHalfAngle);
    }
  }

  private hillsOf: World['hills'] = [];

  private raiseHills(): void {
    const key = `${this.planet} ${this.hillsOf.map((h) => `${h.x} ${h.z}`)}`;
    if (key === this.hillKey) return;
    this.hillKey = key;
    for (const m of this.hills.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.hills.clear();
    const id = this.planet!;
    this.hillsOf.forEach((h, i) => {
      // Лепится большой и уменьшается: так скалы сохраняют мелкие гребни
      const m = createPeak(LOOKS[id].rock, CAPS[id], 17, 11, Object.keys(LOOKS).indexOf(id) * 2 + i + 40);
      const k = (h.radius * 1.32) / 11;
      m.scale.set(k, (CONFIG.hills.height / 17) * 1.45, k);
      m.position.set(h.x, groundHeight(h.x, h.z) - 0.12, h.z);
      this.hills.add(m);
    });
  }

  setQuality(name: QualityName): void {
    this.quality = name;
    const q = QUALITY[name];
    this.pipeline.setQuality(q);
    this.moon.castShadow = q.moonShadow > 0;
    // На низком качестве рельеф не отбрасывает тени: это половина всех треугольников
    this.terrain.castShadow = q.moonShadow > 0;
    if (q.moonShadow > 0 && this.moon.shadow.mapSize.x !== q.moonShadow) {
      this.moon.shadow.mapSize.set(q.moonShadow, q.moonShadow);
      this.moon.shadow.map?.dispose();
      this.moon.shadow.map = null;
    }
    this.resize(this.cssWidth, this.cssHeight);
  }

  get qualityName(): QualityName {
    return this.quality;
  }

  /** Размер картинки в CSS-пикселях */
  resize(width: number, height: number): void {
    this.cssWidth = width;
    this.cssHeight = height;
    const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (width * height)));
    this.renderer.setPixelRatio(1);
    const w = Math.max(2, Math.round(width * dpr * QUALITY[this.quality].scale));
    const h = Math.max(2, Math.round(height * dpr * QUALITY[this.quality].scale));
    this.renderer.setSize(w, h, false);
    this.pipeline.setSize(w, h);
    this.beam.setPixelScale(h / 1080);
    this.beam2?.setPixelScale(h / 1080);
    this.air.points.material.uniforms.uPx.value = h;
  }

  get resolution(): string {
    const c = this.renderer.domElement;
    return `${c.width}x${c.height}`;
  }

  get gpuName(): string {
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }

  /** Угол от человека к точке под курсором. null - курсор на самом человеке */
  aimAngle(ndcX: number, ndcY: number): number | null {
    const cam = this.camera.position;
    const p = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(this.camera).sub(cam);
    // В меню курсор может смотреть выше горизонта: тогда берём дальнюю точку
    const t = p.y < -1e-4 ? Math.min((AIM_PLANE - cam.y) / p.y, 60 / Math.hypot(p.x, p.z)) : 60 / Math.hypot(p.x, p.z);
    const x = cam.x + p.x * t;
    const z = (cam.z + p.z * t) / STRETCH;
    const [dx, dz] = [x - this.here.x, z - this.here.z];
    return Math.hypot(dx, dz) < 0.4 ? null : Math.atan2(dz, dx);
  }

  /** Точка грунта под курсором */
  groundPoint(ndcX: number, ndcY: number): { x: number; z: number } {
    const cam = this.camera.position;
    const p = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(this.camera).sub(cam);
    const t = p.y < -1e-4 ? (AIM_PLANE - cam.y) / p.y : 1e3;
    const x = cam.x + p.x * t;
    const z = cam.z + p.z * t;
    const k = Math.min(1, (CONFIG.arena.radius + 1.5) / Math.hypot(x, z));
    return { x: x * k, z: z * k };
  }

  /** Игрок сам крутит камеру: автоматика на время отступает */
  orbit(turn: number, zoom: number): void {
    this.yaw = wrapAngle(this.yaw + turn);
    this.zoom = clamp(this.zoom + zoom, 0, 1);
    if (turn) this.busy = 1.5;
  }

  /** Новый уровень начинается с парадного ракурса: планета и гора на своих местах */
  resetYaw(): void {
    this.yaw = this.yawNow = -Math.PI / 2;
  }

  /** Короткий рывок объектива на сильных событиях */
  kick(k: number): void {
    this.punch = Math.min(1.5, this.punch + k);
  }

  /** Наряд из гардероба */
  dress(suit: string, ray: string, hat: string): void {
    this.suit = Math.max(0, SUITS.findIndex((x) => x.id === suit));
    this.ray = Math.max(0, RAYS.findIndex((x) => x.id === ray));
    this.hat = HATS.findIndex((x) => x.id === hat) - 1;
  }

  /** Салют победы */
  celebrate(): void {
    for (let i = 0; i < 6; i++) this.effects.confetti(this.here.x + Math.cos(i * 1.05) * 6, 1, this.here.z + Math.sin(i * 1.05) * 6, 45, 6);
    this.effects.confetti(this.here.x, 2, this.here.z, 90, 10);
  }

  /** Где на экране точка площадки, в координатах от -1 до 1 */
  project(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z * STRETCH).project(this.camera);
  }

  speciesOf(m: Monster): Species {
    // На Марсе король - огромный серпорук
    if (m.hits && this.planet === 'mars' && m.species === 0) return this.species.medium[2];
    return this.species[m.kind][m.species];
  }

  /** Насколько на поле тесно, 0..1 */
  get crowding(): number {
    return this.effects.crowd;
  }

  handle(e: GameEvent): void {
    if (e.type === 'pop') {
      const m = e.monster;
      const power = m.kind === 'large' ? 1 : m.kind === 'medium' ? 0.5 : m.gold ? 0.6 : 0.16;
      const color = m.gold ? 0xffc02e : this.speciesOf(m).slime;
      this.effects.pop(m.x, m.z * STRETCH, m.radius, color, e.nx, e.nz, power);
      this.effects.confetti(m.x, 1 + m.y, m.z, m.kind === 'large' ? 60 : m.kind === 'medium' ? 24 : 10, 3 + power * 6);
      this.kick(0.12 + power * 0.7);
      if (Math.hypot(m.x, m.z) > CONFIG.arena.radius - m.radius - 0.4) this.barrier.hit(m.x, m.z, m.y + m.radius, 0.5 + power);
    } else if (e.type === 'blink') {
      this.effects.smoke(e.x, e.z, e.monster.radius);
      this.effects.smoke(e.monster.x, e.monster.z, e.monster.radius);
    } else if (e.type === 'ballBurn') {
      this.effects.shards(e.ball.x, e.ball.z, 0.8);
    } else if (e.type === 'freeze' || e.type === 'shatter') {
      this.effects.shards(e.monster.x, e.monster.z, e.monster.radius);
    } else if (e.type === 'fell') {
      this.effects.smoke(e.monster.x, e.monster.z, e.monster.radius);
    } else if (e.type === 'slam') {
      this.effects.land(e.ally.x, e.ally.z, 1.6);
      this.effects.land(e.ally.x, e.ally.z, 0.9);
      this.kick(0.6);
    } else if (e.type === 'ally') {
      this.kick(0.4);
    } else if (e.type === 'quake' || e.type === 'volcano') {
      this.rumble = e.type === 'quake' ? 5 : 8;
    } else if (e.type === 'boom') {
      this.effects.boom(e.x, e.z, e.radius);
      this.kick(0.8);
    } else if (e.type === 'crystal') {
      this.effects.confetti(e.crystal.x, 1.2, e.crystal.z, 40, 5);
    } else if (e.type === 'land') {
      this.effects.land(e.monster.x, e.monster.z, e.monster.radius);
    } else if (e.type === 'dig' || e.type === 'undig' || e.type === 'bounce') {
      this.effects.land(e.monster.x, e.monster.z, e.monster.radius);
      for (let i = 0; i < 8; i++) this.effects.dig(e.monster.x, e.monster.z, e.monster.radius);
    } else if (e.type === 'bump') {
      this.effects.thud(e.monster.x, e.monster.z * STRETCH, e.monster.radius);
    } else if (e.type === 'leave') {
      for (let i = 0; i < 3; i++) this.effects.thud(e.monster.x, e.monster.z * STRETCH, e.monster.radius);
    } else if (e.type === 'flash') {
      this.effects.flash(this.here.x, this.here.z);
      this.burstPower = 1;
    } else if (e.type === 'meteorHit') {
      this.effects.meteorHit(e.meteor.x, e.meteor.z * STRETCH, e.meteor.kind === 'bomb' ? 'lava' : e.meteor.kind);
    } else if (e.type === 'crack') {
      const m = e.monster;
      this.effects.pop(m.x, m.z * STRETCH, m.radius * 0.6, this.speciesOf(m).slime, 0, 0, 0.8);
    } else if (e.type === 'splash' && e.chunk.heavy) {
      this.effects.plop(e.chunk.x, e.chunk.z, e.chunk.size, this.speciesOf(e.chunk.from).slime);
    } else if (e.type === 'hill') {
      this.effects.land(e.monster.x, e.monster.z, e.monster.radius);
    } else if (e.type === 'smash') {
      this.effects.land(e.monster.x, e.monster.z, 0.7);
    } else if (e.type === 'fakeGone' || e.type === 'double') {
      this.effects.smoke(e.monster.x, e.monster.z, e.monster.radius);
    } else if (e.type === 'kingStop') {
      this.effects.shards(e.monster.x, e.monster.z, e.monster.radius);
      this.kick(0.6);
    } else if (e.type === 'splash') {
      this.effects.splash(e.chunk.x, e.chunk.z * STRETCH, e.chunk.size, this.speciesOf(e.chunk.from).slime);
    } else if (e.type === 'squash') {
      this.effects.land(e.monster.x, e.monster.z, e.monster.radius * 1.5);
      this.kick(0.7);
    } else if (e.type === 'shield') {
      this.effects.flash(e.x, e.z);
      this.burstPower = 0.6;
    }
  }

  /** alpha - доля шага физики, прошедшая с последнего расчёта (0..1) */
  render(alpha: number, dt: number): void {
    this.time += dt;
    this.frame++;
    this.layer.begin();
    this.crowd.begin();
    const world = this.world;
    if (world) {
      const aim = lerpAngle(world.prevAim, world.aim, alpha);
      const widen = world.halfAngle / world.beamHalfAngle;
      this.beam.widen += (widen - this.beam.widen) * Math.min(1, dt * 8);
      const { me, p2 } = world;
      this.here.x = lerp(me.prevX, me.x, alpha);
      this.here.z = lerp(me.prevZ, me.z, alpha);
      planetUniforms.uMe.value.set(this.here.x, this.here.z);
      this.burstLight.position.set(this.here.x, 4.5, this.here.z);
      const second = p2 ? { x: lerp(p2.prevX, p2.x, alpha), z: lerp(p2.prevZ, p2.z, alpha) } : null;
      this.beam.update(aim, this.time, this.here.x, this.here.z);
      const crowd = world.monsters.reduce((n, m) => n + (m.emergeLeft === 0 ? 1 : 0), 0);
      this.effects.crowd += (clamp((crowd - 7) / 11, 0, 1) - this.effects.crowd) * Math.min(1, dt * 2);
      // Перед концом лазер мерцает
      const on = world.laserLeft > 1 || Math.sin(world.laserLeft * 40) > 0.2;
      const ray = RAYS[this.ray];
      if (ray.id === 'rainbow') this.beam.tint.setHSL((this.time * 0.12) % 1, 0.75, 0.62);
      else this.beam.tint.setRGB(...ray.rgb);
      this.turbo += ((world.turbo ? 1 : 0) - this.turbo) * Math.min(1, dt * 12);
      this.beam.paint(world.laserLeft > 0 && on ? 0.88 + 0.12 * Math.sin(this.time * 50) : 0, this.turbo);
      if (world.p2 && this.beam2) {
        const b = this.beam2;
        b.widen += (world.halfAngleOf(world.p2.turbo) / world.beamHalfAngle - b.widen) * Math.min(1, dt * 8);
        b.tint.setRGB(0.5, 0.95, 1.2);
        b.paint(world.laserLeft > 0 && on ? 0.9 : 0, world.p2.turbo ? 1 : 0);
        b.update(lerpAngle(world.p2.prevAim, world.p2.aim, alpha), this.time, second!.x, second!.z);
      }
      const mirror = world.mods.mirror > 0;
      if (mirror) {
        const [m0, m1] = world.mirrors(aim);
        if (!m0) planetUniforms.uMirB.value.w = 0;
        else {
        planetUniforms.uMirA.value.set(m0.x, m0.z, m0.dx, m0.dz);
        planetUniforms.uMirB.value.set(m1.dx, m1.dz, 0, 1.7);
        if (dt > 0) this.effects.bonus(m0.x * 0.97, m0.z * 0.97, new THREE.Color(0xffe2a0), 0, this.time);
        }
      } else planetUniforms.uMirB.value.w = 0;
      const back = worldAngle(aim + Math.PI);
      planetUniforms.uBack.value.set(Math.cos(back), Math.sin(back), world.halfAngle, world.backLeft > 0 ? 1.6 : 0);
      this.effects.lumps.length = 0;
      for (const c of world.chunks) {
        const k = 1 - c.left / CONFIG.chunks.seconds[c.from.kind];
        const z = c.z * STRETCH;
        // Большой кусок скачет, как мяч, и сплющивает тех, на кого упал
        const y = groundHeight(c.x, z) + c.size * 0.7 + Math.abs(Math.sin(clamp(k, 0, 1) * Math.PI * (c.heavy ? 2 : 1))) * (c.heavy ? 1.3 : 1.5);
        if (c.heavy) this.layer.warning(c.x, z, c.size * 1.5, 1, 0.5, 1.2, 0.4);
        this.effects.lumps.push({ x: c.x, y, z, size: c.size, color: new THREE.Color(this.speciesOf(c.from).slime) });
        this.layer.shadow(c.x, z, c.size * 1.4, 0.6);
      }
      for (const t of world.twisters) if (dt > 0 && t.x < 50) this.effects.twister(t.x, t.z * STRETCH, this.time, t.ice);
      for (const b of world.bonuses) {
        // Перед исчезновением мигает
        if (b.left < 2.5 && Math.sin(b.left * 18) > 0.4) continue;
        const z = b.z * STRETCH;
        if (dt > 0) this.effects.bonus(b.x, z, new THREE.Color(BONUS_COLOR[b.kind]), b.hold, this.time);
        this.pose.reset();
        this.pose.rx[0] = 0.5;
        this.crowd.put(this.extra + 2 + Object.keys(BONUS_COLOR).indexOf(b.kind), this.pose, b.x, groundHeight(b.x, z) + 1.1 + Math.sin(this.time * 3) * 0.15, z, this.time * 2, 1.35);
      }
      this.drawThings(world, dt);
      this.drawAstronaut(world, aim, dt, 0, this.here.x, this.here.z);
      if (world.p2) this.drawAstronaut(world, lerpAngle(world.p2.prevAim, world.p2.aim, alpha), dt, 1, second!.x, second!.z);
      this.drawThreat(world);
      for (const m of world.monsters) this.drawMonster(m, alpha, dt);
      const c = CONFIG.meteor;
      for (const r of world.meteors) this.effects.meteor(r.x, r.z * STRETCH, r.left, c.warnSeconds, c.killRadius, r.kind);
      for (const [id, mood] of this.moods) if (mood.seen !== this.frame) this.moods.delete(id);
    }
    this.burstPower = Math.max(0, this.burstPower - dt * 1.5);
    this.burstLight.intensity = this.burstPower ** 2 * 420;
    this.crowd.end();
    this.effects.update(dt);
    this.layer.render(this.renderer);
    this.moveCamera(dt);
    this.air.points.material.uniforms.uTime.value = this.time;
    this.barrier.mesh.material.uniforms.uTime.value = this.time;
    planetUniforms.uClock.value = this.time;
    const cold = (this.world?.frostLeft ?? 0) > 0;
    this.ambient.color.set(cold ? 0x3f8dff : LOOKS[this.planet!].skyLight);
    const night = this.night ? 0.14 : 1;
    this.moon.intensity = LOOKS[this.planet!].sunPower * night;
    this.scene.environmentIntensity = 0.5 * night;
    this.ambient.intensity = night * (cold ? 2.2 : 1) * LOOKS[this.planet!].ambient * (1 + this.sky.bolt * 1.6);
    this.sky.update(this.camera, this.time, dt);
    if (dt > 0) this.blinkInBurrows();
    this.pipeline.flash = this.fall * 0.55;
    this.pipeline.render(this.scene, this.camera, this.time);
  }

  /** В норах то и дело моргают чьи-то глаза */
  private blinkInBurrows(): void {
    const c = LOOKS[this.planet!].burrow;
    BURROWS.forEach((b, i) => {
      const t = this.time * 0.45 + i * 2.7;
      if (Math.sin(t) < 0.45 || Math.sin(t * 9) > 0.96) return;
      this.effects.eyes(b.x + Math.sin(t * 2) * 0.15, b.z, 0.55, c);
    });
  }

  private drawThings(world: World, dt: number): void {
    const p = this.pose;
    const at = this.extra + 2 + ORBS;
    for (const o of world.props) {
      p.reset();
      p.rz[0] = -o.spin * 0.8;
      this.crowd.put(at + (o.kind === 'barrel' ? 0 : 1), p, o.x, groundHeight(o.x, o.z) + o.y, o.z, Math.atan2(o.vz, o.vx), 1);
      this.layer.shadow(o.x, o.z, 0.9, 0.7);
      if (!o.held && o.y === 0) this.layer.warning(o.x, o.z, 0.95, 1, 0.15, 0.7, 1);
      if (dt > 0 && Math.hypot(o.vx, o.vz) > 5) this.effects.trail(o.x, 0.7 + o.y, o.z, 0.4, new THREE.Color(o.kind === 'barrel' ? 0xff7a2a : 0x6ae8ff));
    }
    for (const c of world.crystals) {
      p.reset();
      this.crowd.put(at + 2, p, c.x, groundHeight(c.x, c.z) + 1.3 + Math.sin(this.time * 2.5 + c.x) * 0.2, c.z, this.time * (1.2 + c.hold * 8), 1.15 + c.hold * 0.4);
      if (dt > 0) this.effects.bonus(c.x, c.z, new THREE.Color(0x3ad8ff), c.hold, this.time);
    }
    for (const d of world.drones) {
      p.reset();
      p.rx[0] = 0.2;
      this.crowd.put(at + 3, p, d.x, groundHeight(d.x, d.z) + 2.5 + Math.sin(this.time * 3 + d.angle) * 0.15, d.z, d.angle + Math.PI / 2, 1);
      this.layer.warning(d.x, d.z, 1.9, 1, 1.3, 1, 0.4);
    }
    const lava = planetUniforms.uLava.value.toArray();
    for (const b of world.balls) {
      const y = groundHeight(b.x, b.z);
      if (b.kind === 'shard') {
        this.effects.lumps.push({ x: b.x, y: y + 1.3 + Math.sin(this.time * 7) * 0.15, z: b.z, size: b.radius * (1 + b.heat * 0.4), color: new THREE.Color(b.heat > 0 ? 0xe8ffff : 0x3ab8ff) });
        this.layer.shadow(b.x, b.z, b.radius * 1.3, 0.8);
      } else if (dt > 0 && b.kind === 'wave') this.effects.wave(b.x, b.z, b.vx, b.vz, b.heat);
      else if (dt > 0) this.effects.ball(b.x, y + 1.5, b.z, b.heat);
    }
    for (const o of world.pools) this.effects.lava(o.x, o.z, CONFIG.hazards.volcano.poolRadius * 1.25, Math.min(1, o.left), lava, 0.3);
    const river = world.river;
    eruption.uErupt.value += ((river ? 1 : 0) - eruption.uErupt.value) * Math.min(1, dt * 1.2);
    if (river) {
      const [c, n] = [Math.cos(river.angle), Math.sin(river.angle)];
      if (dt > 0) this.effects.fountain(c * VOLCANO.distance, VOLCANO.height - 1, n * VOLCANO.distance, lava);
      for (let d = 14.6, i = 0; d > CONFIG.arena.radius - river.reach; d -= 0.75, i++) {
        const w = Math.sin(d * 0.9) * -0.6;
        this.effects.lava(c * d - n * w, n * d + c * w, CONFIG.hazards.volcano.riverWidth * (1.2 + 0.12 * Math.sin(this.time * 3 + d)), Math.min(1, river.left), lava, (i * 0.37) % 1);
      }
    }
    const crack = world.quake;
    if (crack) {
      const open = crack.warn > 0 ? 0.25 : Math.min(1, crack.left * 2, (CONFIG.hazards.quake.open - crack.left) * 3 + 0.25);
      for (let q = -14; q <= 14; q += 0.62) {
        const c = crackPoint(crack, q);
        if (Math.hypot(c.x, c.z) > CONFIG.arena.radius - 0.3) continue;
        const w = CONFIG.hazards.quake.width * open * (1 - Math.abs(q) / 26);
        this.layer.shadow(c.x, c.z, w * 1.9, 1);
        this.layer.slime(c.x, c.z, w * 0.9, (q * 0.37 + 20) % 1, lava[0] * open, lava[1] * open, lava[2] * open);
        if (dt > 0 && Math.random() < 0.06) this.effects.dust(c.x, c.z, 0.9, true);
      }
    }
    for (const q of world.geysers) {
      if (q.warn > 0) this.layer.warning(q.x, q.z, CONFIG.hazards.geyser.radius, q.warn / CONFIG.hazards.geyser.warn, 0.4, 1, 1.6);
      else if (dt > 0) this.effects.geyser(q.x, q.z, this.steam);
    }
    for (const c of world.clouds) if (dt > 0) for (let i = 0; i < 2; i++) this.effects.gas(c.x, c.z, CONFIG.allies.gas.radius, Math.min(1, c.left));
    for (const a of world.allies) {
      const i = ALLIES.indexOf(a.kind);
      const y = groundHeight(a.x, a.z) + a.y;
      p.reset();
      const swing = a.kind === 'hammer' ? Math.min(1, a.y / 2.5) : 0;
      this.helpers[i].animate(p, this.time + i, 0, a.walking > 0.1 ? this.time * 11 : 0, 0);
      p.rz[0] = -a.walking * 0.08 + swing * 0.35;
      this.crowd.put(this.extra + 6 + ORBS + this.suits.length - 1 + HATS.length - 1 + i, p, a.x, y, a.z, a.heading, ASTRONAUT_SIZE);
      this.layer.shadow(a.x, a.z, 0.95, 0.8 / (1 + a.y * 0.3));
      this.layer.warning(a.x, a.z, 1.25, clamp(a.left / CONFIG.allies.seconds, 0, 1), 0.2, 1.1, 0.5);
      if (dt > 0 && a.y > 0.2) this.effects.flame(a.x - Math.cos(-1.57) * 0, y + 0.6, a.z, a.heading + Math.PI);
      if (dt > 0 && a.active) this.effects.flame(a.x, y + 1.7, a.z, a.heading);
    }
    const g = world.grabbed;
    if (g && dt > 0) this.effects.tether(g.x, groundHeight(g.x, g.z) + g.y + 0.6, g.z, this.here.x, this.here.z);
  }

  /** Самый опасный подсвечен красным кольцом: в толпе сразу видно, на кого светить */
  private drawThreat(world: World): void {
    if (!world.goal || world.invulnerable) return;
    let best: Monster | null = null;
    let near = 6.5;
    for (const m of world.monsters) {
      if (m.emergeLeft > 0 || m.gold || m.lit || m.ice > 0 || m.buried || m.fuse < Infinity) continue;
      const foe = world.nearest(m.x, m.z);
      const d = Math.hypot(m.x - foe.x, m.z - foe.z) - m.radius;
      if (d < near) [near, best] = [d, m];
    }
    this.threat = best ? clamp((6.5 - near) / 4, 0, 1) : 0;
    // Прижатый к стене: кольцо сжимается, пока на него бегут
    for (const m of world.monsters)
      if (m.pinned && m.lit) this.layer.warning(m.x, m.z, m.radius * 1.5 + 0.4, 1 - clamp(m.squeeze / CONFIG.squeeze.run[m.kind], 0, 1), 1.8, 1.4, 0.2);
    if (!best) return;
    const k = this.threat * (0.75 + 0.25 * Math.sin(this.time * 12));
    this.layer.warning(best.x, best.z, best.radius * 1.5 + 0.35, 1, 2 * k, 0.25 * k, 0.15 * k);
  }

  private drawAstronaut(world: World, aim: number, dt: number, who = 0, ox = 0, oz = 0): void {
    const leg = this.legs[who];
    const suit = who ? (this.suit + 4) % this.suits.length : this.suit;
    if (world.status === 'lost' && who === 0) this.fall = Math.min(1, this.fall + dt * 2.2);
    aim = worldAngle(aim);
    // Ноги переступают, только когда корпус повернулся достаточно далеко
    const body = who ? world.p2! : world.me;
    const pace = Math.hypot(body.vx, body.vz);
    if (pace > 0.4 && dt > 0) {
      // Ноги идут по ходу движения, а назад он пятится, не отворачиваясь от луча
      const go = worldAngle(Math.atan2(body.vz, body.vx));
      const back = Math.abs(wrapAngle(go - aim)) > 1.9;
      leg.yaw = lerpAngle(leg.yaw, back ? wrapAngle(go + Math.PI) : go, 1 - Math.exp(-12 * dt));
      const was = leg.step;
      leg.step += dt * pace * 3.1 * (back ? -1 : 1);
      if (Math.floor(leg.step / Math.PI) !== Math.floor(was / Math.PI)) this.effects.dust(ox, oz, 0.55, false, -body.vx * 0.2, -body.vz * 0.2);
    }
    const lag = wrapAngle(leg.yaw - aim);
    const moving = pace <= 0.4 && (Math.abs(lag) > 0.5 || (leg.step % Math.PI > 0.3 && Math.abs(lag) > 0.06));
    if (moving && dt > 0) {
      leg.yaw = wrapAngle(leg.yaw - lag * Math.min(1, dt * 9));
      leg.step += dt * 13;
    } else if (pace <= 0.4) leg.step = Math.round(leg.step / Math.PI) * Math.PI;
    const p = this.pose;
    p.reset();
    // Поворот вокруг Y в модели противоположен углу на площадке
    this.suits[suit].animate(p, this.time, -wrapAngle(leg.yaw - aim), leg.step, this.fall ** 2, this.joy);
    this.crowd.put(suit ? this.extra + 6 + ORBS + suit - 1 : this.extra, p, ox, groundHeight(ox, oz), oz, aim, ASTRONAUT_SIZE);
    if (this.hat >= 0 && who === 0) {
      const hop = Math.abs(Math.sin(this.time * 6)) * 0.42 * this.joy;
      const down = this.fall ** 2;
      p.reset();
      // Пропеллер крутится сам, остальные шапки сидят смирно
      if (HATS[this.hat + 1].id === 'heli') p.ry[1] = this.time * 14;
      p.rz[0] = -0.05 + down * 1.4;
      const y = groundHeight(ox, oz) + (2.17 + hop - down * 0.6) * ASTRONAUT_SIZE;
      this.crowd.put(this.extra + 6 + ORBS + this.suits.length - 1 + this.hat, p, ox - Math.cos(aim) * down * 1.4, y, oz - Math.sin(aim) * down * 1.4, aim, ASTRONAUT_SIZE);
    }
    this.layer.shadow(ox, oz, 0.95, 0.8);
    // Кто есть кто: цветной круг под ногами
    if (world.p2) this.layer.warning(ox, oz, 0.8, 1, who ? 0.2 : 1.4, 0.9, who ? 1.6 : 0.3);
  }

  private drawMonster(m: Monster, alpha: number, dt: number): void {
    const sp = this.speciesOf(m);
    let mood = this.moods.get(m.id);
    if (!mood) {
      mood = { seen: 0, stride: m.id * 1.7, fear: 0, panic: 0, near: 0, walk: 0, dust: 0, ghost: 1 };
      this.moods.set(m.id, mood);
    }
    mood.seen = this.frame;
    const x = lerp(m.prevX, m.x, alpha);
    const flatZ = lerp(m.prevZ, m.z, alpha);
    const z = flatZ * STRETCH;
    const foe = this.world!.nearest(x, flatZ);
    const dist = Math.hypot(x - foe.x, flatZ - foe.z);
    const speed = Math.hypot(m.vx, m.vz);
    const away = (m.vx * (x - foe.x) + m.vz * (flatZ - foe.z)) / (dist || 1);
    const ease = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

    mood.fear = ease(mood.fear, m.lit ? 1 : 0, m.lit ? 14 : 3.5);
    mood.panic = ease(mood.panic, away > 0.8 || m.gold ? 1 : 0, 6);
    mood.walk = ease(mood.walk, clamp(speed / (m.kind === 'large' ? 1.4 : 1.1), 0, 1), 10);
    mood.near = ease(mood.near, m.lit || m.gold ? 0 : clamp((7.5 - dist) / 5, 0, 1), 5);

    const before = mood.stride;
    mood.stride += (dt * speed * sp.pace * 1.55) / m.radius;
    const climb = m.emergeLeft / m.emergeTime;
    if (Math.floor(mood.stride / Math.PI) !== Math.floor(before / Math.PI) && climb === 0) {
      this.onStep({ monster: m, species: sp });
      if (m.kind === 'large' || (speed > 3 && Math.random() < 0.7)) {
        const back = m.radius * 0.6;
        this.effects.dust(x - (m.vx / speed) * back, z - (m.vz / speed) * back, m.radius * 0.7, m.lit, -m.vx * 0.15, -m.vz * 0.15);
      }
    }
    const act: Act = {
      t: this.time + m.id * 3.7,
      stride: mood.stride,
      walk: mood.walk,
      fear: mood.fear,
      panic: mood.panic * clamp(mood.fear + 0.35, 0, 1),
      near: m.move === 'aim' ? 1 : mood.near,
      climb,
      air: m.y,
      roll: m.rolling > 0.02 ? 1 : 0,
      fuse: m.trait === 'bomb' ? clamp(m.litTime / CONFIG.moves.bombFuse, 0, 1) : 0,
    };
    if (m.ice > 0) act.t = m.id;
    if (m.sneeze > 0 && Math.floor(m.sneeze / 0.12) % 5 === 0) act.fear = 1;
    let y = groundHeight(x, z) + m.y;
    if (m.buried) {
      // Под землёй видно только бегущий холмик
      if (dt > 0) for (let i = 0; i < 2; i++) this.effects.dig(x, z, m.radius * 0.9);
      this.layer.warning(x, z, m.radius, 1, 0.5, 0.3, 0.1);
      return;
    }
    if (dt > 0 && (m.y > 0.3 || speed > 6.5) && Math.random() < dt * 34) this.effects.trail(x, y + m.radius * 0.7, z, m.radius * 0.45, new THREE.Color(sp.slime));
    let px = x;
    let pz = z;
    if (climb > 0) {
      // Вылезает рывками, раскачиваясь и загребая лапами
      const k = 1 - climb;
      const rise = k * k * (3 - 2 * k) + Math.sin(k * Math.PI * 5) * 0.045 * climb;
      // Поднимается со дна норы и только потом перелезает через край
      const hole = nearestBurrow(x, z);
      const over = clamp((k - 0.55) / 0.45, 0, 1);
      px = lerp(hole.x, x, over);
      pz = lerp(hole.z, z, over);
      y -= Math.min(BURROW_DEPTH, sp.height * sp.size * m.radius * 1.15) * (1 - rise);
      if (k < 0.5) this.effects.eyes(hole.x, hole.z, 1.1, [2.4, 1.5, 0.3]);
      act.near = 1 - k * 0.6;
      act.walk = 0.7;
      act.stride = this.time * 9;
      mood.dust += dt;
      if (mood.dust > 0.045 && dt > 0) {
        mood.dust = 0;
        this.effects.dig(x, z, m.radius);
      }
    }
    const p = this.pose;
    p.reset();
    sp.animate(p, act);
    if (climb > 0) {
      p.rz[0] += Math.sin(this.time * 7 + m.id) * 0.12 * climb + 0.35 * climb;
      p.rx[0] += Math.sin(this.time * 9) * 0.12 * climb;
    }
    if (m.toss > 0) p.rz[0] += (1 - m.toss / m.tossTime) * 12;
    const heading = worldAngle(lerpAngle(m.prevHeading, m.heading, alpha));
    if (m.ice > 0 && dt > 0 && Math.random() < dt * 14) this.effects.trail(x, y + m.radius * 1.4, z, 0.12, new THREE.Color(0x9ae8ff));
    if (m.gold && dt > 0 && Math.random() < dt * 40) this.effects.glitter(x, z, m.radius);
    const size = m.radius * sp.size;
    const hidden = m.trait === 'ghost' && !m.lit && !m.held ? 0.93 : 0;
    mood.ghost += (hidden - mood.ghost) * Math.min(1, dt * 6);
    const mad = m.rage > 0 && Math.sin(this.time * 30) > 0;
    this.crowd.put(this.indexOf.get(sp)!, p, px, y, pz, heading, size * 1.12, m.ice > 0 ? -Math.min(1, m.ice) : m.gold || mad ? 1 : 0, m.trait === 'ghost' ? mood.ghost : 0);
    if (m.move && dt > 0) {
      if (m.move === 'aim') this.effects.arrow(x, z, foe.x, foe.z, this.time, 6, 0.8, 0.4);
      if (m.move === 'rush') this.effects.arrow(x, z, x + m.vx * 0.9, z + m.vz * 0.9, this.time, 6, 0.8, 0.4);
      if (m.move === 'up') this.layer.warning(x, z, 1.6 + 0.3 * Math.sin(this.time * 8), 1, 0.3, 0.9, 1.8);
      if (m.move === 'dive') this.effects.arrow(x, z, foe.x, foe.z, this.time, 0.6, 2.4, 6);
    }
    if (m.hits || m.fake) {
      // Корона парит над головой
      p.reset();
      const top = y + sp.height * sp.size * m.radius * 1.12 + 0.35 + Math.sin(this.time * 2.5) * 0.12;
      this.crowd.put(this.extra + 1, p, px + Math.cos(heading) * m.radius * 0.35, top, pz + Math.sin(heading) * m.radius * 0.35, this.time, 2.1);
    }
    this.layer.shadow(x, z, m.radius * 1.55, (m.fake ? 0 : 1) * (0.85 * (1 - climb) * (1 - mood.ghost * (m.trait === 'ghost' ? 1 : 0))) / (1 + m.y * 0.25));
  }

  /** Считает игровую камеру: вращение и приближение игрока плюс живая автоматика */
  private follow(dt: number): void {
    const w = this.world;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.busy = Math.max(0, this.busy - dt);
    this.punch *= Math.exp(-6 * dt);
    let threat = 0;
    let sway = 0;
    if (w && this.lively) {
      for (const m of w.monsters) if (m.emergeLeft === 0 && !m.gold) threat = Math.max(threat, 1 - (Math.hypot(m.x - w.me.x, m.z - w.me.z) - m.radius) / 6);
      const rel = wrapAngle(w.aim - this.yaw);
      sway = Math.sin(rel) * 0.16;
      // У плеча камера идёт за лучом, иначе за спину не заглянуть
      if (this.zoom < 0.3 && this.busy === 0 && Math.abs(rel) > 0.12) this.yaw = wrapAngle(this.yaw + rel * dt * 2.2 * (1 - this.zoom / 0.3));
    }
    this.sway += (sway - this.sway) * ease(1.6);
    this.closeUp += (clamp(threat, 0, 1) - this.closeUp) * ease(1.5);
    if (!this.party) {
      this.zoomNow += (this.zoom - this.zoomNow) * ease(7);
      this.yawNow = lerpAngle(this.yawNow, this.yaw, ease(9));
    }
    this.joy += ((this.party ? 1 : 0) - this.joy) * ease(4);
    if (this.party) {
      this.zoomNow += (0.16 - this.zoomNow) * ease(2.2);
      const front = wrapAngle((w?.aim ?? 0) + Math.PI + Math.sin(this.time * 0.5) * 0.5);
      this.yawNow = lerpAngle(this.yawNow, front, ease(2));
      this.yaw = this.yawNow;
    }
    // Извержение: камера ненадолго опускается, чтобы показать гору
    this.peek += ((w?.river && w.river.left > 4.6 && this.lively && this.busy === 0 ? 1 : 0) - this.peek) * ease(1.8);
    const z = this.zoomNow * (1 - 0.45 * this.peek);
    const yaw = this.yawNow + this.sway;
    const low = Math.min(1, z / 0.6);
    const high = Math.max(0, (z - 0.6) / 0.4);
    const pitch = (lerp(lerp(17, 50, low ** 0.8), 82, high) * Math.PI) / 180;
    const dist = lerp(lerp(8.5, 36.5, low), 43, high) * (1 - this.closeUp * 0.09);
    const s = this.gameShot;
    const ahead = this.party ? 0 : lerp(4.5, -2.6, low) * (1 - high);
    const aim = w && this.lively ? w.aim : yaw;
    s.look.set(Math.cos(yaw) * ahead + Math.cos(aim) * 0.7, lerp(1.6, 0.3, low), Math.sin(yaw) * ahead + Math.sin(aim) * 0.7);
    // На экране победы астронавт танцует справа, слева место для звёзд
    s.look.x += Math.sin(yaw) * 2.6 * this.joy;
    s.look.z -= Math.cos(yaw) * 2.6 * this.joy;
    s.pos.set(-Math.cos(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist + 0.4, -Math.sin(yaw) * Math.cos(pitch) * dist);
    // Камера идёт за человеком: из-за плеча вплотную, сверху лишь слегка
    const f = this.lively || low < 1 ? lerp(lerp(1, 0.62, low), 0.2, high) : lerp(0.35, 0.2, high);
    const to = w ? this.here : { x: 0, z: 0 };
    this.anchor.x += (to.x * f - this.anchor.x) * ease(9);
    this.anchor.z += (to.z * f - this.anchor.z) * ease(9);
    s.pos.x += this.anchor.x;
    s.pos.z += this.anchor.z;
    s.look.x += this.anchor.x;
    s.look.z += this.anchor.z;
    s.fov = lerp(58, 45, low) - this.punch * 1.6;
  }

  private moveCamera(dt: number): void {
    this.follow(dt);
    if (this.flightDelay > 0) this.flightDelay -= dt;
    else if (this.flight < this.flightTarget) this.flight = Math.min(this.flightTarget, this.flight + dt / 1.7);
    else if (this.flight > this.flightTarget) this.flight = Math.max(this.flightTarget, this.flight - dt / 1.2);
    const k = this.flight ** 3 * (this.flight * (this.flight * 6 - 15) + 10);
    const a = this.menuShot;
    const b = this.gameShot;
    const cam = this.camera;
    cam.position.lerpVectors(a.pos, b.pos, k);
    // Перспектива меняется вместе с расстоянием, иначе посреди перелёта площадка «уезжает»
    cam.fov = lerp(a.fov, b.fov, k ** 0.35);
    const look = new THREE.Vector3().lerpVectors(a.look, b.look, Math.min(1, k * 1.8));
    if (k < 1) {
      cam.position.x += Math.sin(this.time * 0.25) * 0.12 * (1 - k);
      cam.position.y += Math.sin(this.time * 0.33) * 0.05 * (1 - k);
    }
    if (this.rumble > 0 && dt > 0) {
      this.rumble -= dt;
      this.effects.shake = Math.max(this.effects.shake, 0.42 * Math.min(1, this.rumble));
    }
    const s = this.effects.shake ** 1.5;
    if (s > 0) {
      const d = cam.position.distanceTo(look) * 0.0065 * s;
      look.x += Math.sin(this.time * 71) * d;
      look.z += Math.sin(this.time * 89 + 1) * d;
      cam.position.y += Math.sin(this.time * 63 + 2) * d;
    }
    if (this.cine) {
      cam.position.copy(this.cine.pos);
      look.copy(this.cine.look);
      cam.fov = this.cine.fov;
    }
    cam.lookAt(look);
    // Далёкой игровой камере ближняя плоскость в упор ни к чему: так точнее глубина
    cam.near = this.cine ? 0.2 : lerp(0.25, Math.max(0.5, cam.position.length() * 0.3 - 2), k ** 2);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
