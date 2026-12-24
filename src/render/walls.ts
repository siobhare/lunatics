import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { noise3 } from './noise';
import { STRETCH } from './space';

const { radius: R, wallHeight: H, wallThickness: T } = CONFIG.arena;
/** Сколько секций в кольце */
const SECTIONS = 36;

/** Коробка со скошенными кромками: блики на фасках сразу дают объём */
function bevelBox(w: number, h: number, d: number, b: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const x = w / 2 - b;
  const y = h / 2 - b;
  s.moveTo(-x, -y);
  s.lineTo(x, -y);
  s.lineTo(x, y);
  s.lineTo(-x, y);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: d - 2 * b,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
  });
  g.translate(0, 0, -(d - 2 * b) / 2);
  return g;
}

function paint(g: THREE.BufferGeometry, color: number, wear = 0.25): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const n = 1 - wear * noise3(p.getX(i) * 2.3, p.getY(i) * 2.3, p.getZ(i) * 2.3);
    // Понизу стены припорошены пылью
    const dust = THREE.MathUtils.clamp(0.35 - p.getY(i) * 0.5, 0, 0.35);
    col.set([c.r * n + dust * 0.3, c.g * n + dust * 0.3, c.b * n + dust * 0.31], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}

const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);

/** Секция ограждения длиной len вдоль X; внутренняя сторона смотрит на -Z */
function segment(len: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const metal = 0x7c8696;
  const dark = 0x2b303a;
  parts.push(paint(at(bevelBox(len - 0.06, H * 0.9, T * 0.6, 0.05), 0, H * 0.45, 0), metal));
  parts.push(paint(at(bevelBox(len, 0.2, T, 0.05), 0, H - 0.1, 0), 0x7a8494));
  parts.push(paint(at(bevelBox(len, 0.26, T * 1.05, 0.05), 0, 0.1, 0), dark));
  // Рёбра жёсткости с обеих сторон
  const ribs = Math.round(len / 0.75);
  for (let i = 0; i < ribs; i++) {
    const x = ((i + 0.5) / ribs - 0.5) * len;
    for (const s of [-1, 1])
      parts.push(paint(at(bevelBox(0.16, H * 0.72, 0.14, 0.03), x, H * 0.5, s * T * 0.33), 0x69727f));
  }
  // Утопленная панель с предупреждающей полосой
  for (const s of [-1, 1])
    parts.push(paint(at(bevelBox(len * 0.9, 0.12, 0.05, 0.015), 0, H * 0.7, s * T * 0.42), 0xb98a2c, 0.5));
  return mergeGeometries(parts)!;
}

function post(): THREE.BufferGeometry {
  const parts = [
    paint(at(bevelBox(0.62, H + 0.34, T * 1.3, 0.09), 0, (H + 0.34) / 2, 0), 0x4a525f),
    paint(at(bevelBox(0.8, 0.22, T * 1.6, 0.05), 0, 0.1, 0), 0x2b303a),
    paint(at(bevelBox(0.4, 0.1, T * 0.9, 0.03), 0, H + 0.38, 0), 0x8a94a4),
  ];
  return mergeGeometries(parts)!;
}

export function createWalls(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
  const beacon = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.5, 0.25) });
  const add = (geo: THREE.BufferGeometry, m: THREE.Matrix4[], material: THREE.Material, shadow = true) => {
    const mesh = new THREE.InstancedMesh(geo, material, m.length);
    m.forEach((x, i) => mesh.setMatrixAt(i, x));
    mesh.castShadow = mesh.receiveShadow = shadow;
    mesh.frustumCulled = false;
    g.add(mesh);
  };
  const long = ((2 * Math.PI * (R + T / 2)) / SECTIONS) * 1.02;
  const corner = (i: number) => {
    const a = (i / SECTIONS) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * (R + T / 2), 0, Math.sin(a) * (R + T / 2) * STRETCH);
  };
  const walls: THREE.Matrix4[] = [];
  const posts: THREE.Matrix4[] = [];
  const lights: THREE.Matrix4[] = [];
  for (let i = 0; i < SECTIONS; i++) {
    const a = corner(i);
    const b = corner(i + 1);
    const c = corner(i - 1);
    const d = b.clone().sub(a);
    walls.push(
      new THREE.Matrix4()
        .makeRotationY(Math.atan2(-d.z, d.x))
        .scale(new THREE.Vector3((d.length() * 1.03) / long, 1, 1))
        .setPosition(a.clone().add(b).multiplyScalar(0.5)),
    );
    const t = b.sub(c);
    posts.push(new THREE.Matrix4().makeRotationY(Math.atan2(-t.z, t.x)).setPosition(a));
    if (i % 6 === 3) lights.push(new THREE.Matrix4().setPosition(a.x, H + 0.5, a.z));
  }
  add(segment(long), walls, mat);
  add(post(), posts, mat);
  add(new THREE.SphereGeometry(0.13, 12, 8), lights, beacon, false);
  return g;
}

/** Посадочный модуль за стеной: ориентир на пустом горизонте */
export function createLander(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.6 });
  const parts: THREE.BufferGeometry[] = [];
  const foil = 0xb07a2c;
  const base = new THREE.CylinderGeometry(1.9, 2.1, 1.3, 8).toNonIndexed();
  base.computeVertexNormals();
  parts.push(paint(at(base, 0, 2.1, 0), foil, 0.5));
  const cabin = new THREE.DodecahedronGeometry(1.45, 0);
  parts.push(paint(at(cabin, 0, 3.7, 0), 0x9aa3b0));
  parts.push(paint(at(new THREE.CylinderGeometry(0.5, 0.6, 0.5, 12), 0, 5.1, 0), 0x5b6472));
  parts.push(paint(at(new THREE.CylinderGeometry(0.35, 0.8, 0.8, 16, 1, true), 0, 1.1, 0), 0x3a3f49));
  for (let i = 0; i < 4; i++) {
    const leg = new THREE.CylinderGeometry(0.09, 0.09, 3.3, 8);
    leg.rotateZ(0.75).translate(2.5, 1.5, 0).rotateY((i * Math.PI) / 2 + 0.4);
    parts.push(paint(leg, 0x8a7a4c));
    const foot = new THREE.CylinderGeometry(0.5, 0.55, 0.14, 14);
    foot.translate(3.6, 0.3, 0).rotateY((i * Math.PI) / 2 + 0.4);
    parts.push(paint(foot, foil, 0.4));
  }
  const dish = new THREE.SphereGeometry(0.75, 20, 8, 0, 6.3, 0, 0.9);
  dish.rotateX(2.4).translate(0.9, 5.9, 0.4);
  parts.push(paint(dish, 0xb8c0cc));
  mat.side = THREE.DoubleSide;
  const hull = new THREE.Mesh(mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!, mat);
  hull.castShadow = hull.receiveShadow = true;
  const lamp = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.9, 2.6) }),
  );
  lamp.position.set(0.35, 3.8, 1.36);
  g.add(hull, lamp);
  return g;
}

/** Луноход: стоит справа от площадки с включёнными фарами */
export function createRover(): THREE.Group {
  const g = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, wear = 0.3) =>
    parts.push(paint(at(bevelBox(w, h, d, Math.min(w, h, d) * 0.12), x, y, z), c, wear));
  box(3.4, 0.3, 1.5, 0, 0.95, 0, 0x8a94a4);
  box(1.3, 0.75, 1.3, -0.9, 1.45, 0, 0xb07a2c, 0.5);
  box(0.5, 0.5, 0.5, 0.35, 1.35, -0.4, 0x3a3f49);
  box(0.5, 0.5, 0.5, 0.35, 1.35, 0.4, 0x3a3f49);
  box(0.12, 0.6, 0.5, 0.05, 1.7, -0.4, 0x3a3f49);
  box(0.12, 0.6, 0.5, 0.05, 1.7, 0.4, 0x3a3f49);
  for (const x of [-1.25, 0, 1.25])
    for (const z of [-0.95, 0.95]) {
      const w = new THREE.TorusGeometry(0.42, 0.16, 10, 22).translate(x, 0.55, z);
      parts.push(paint(w, 0x4a4f5a, 0.4));
      parts.push(paint(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 12).rotateX(Math.PI / 2).translate(x, 0.55, z), 0x9aa3b0));
    }
  const mast = new THREE.CylinderGeometry(0.04, 0.05, 1.9, 8).translate(1.2, 2.0, 0);
  parts.push(paint(mast, 0x9aa3b0));
  const dish = new THREE.SphereGeometry(0.6, 20, 8, 0, 6.3, 0, 0.95).rotateX(2.2).translate(1.2, 3.2, 0.2);
  parts.push(paint(dish, 0xc4ccd8));
  // Солнечная панель
  parts.push(paint(bevelBox(1.7, 0.06, 1.9, 0.02).rotateX(0.35).translate(-0.9, 2.25, 0), 0x1c3a78, 0.2));
  const hull = new THREE.Mesh(
    mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide }),
  );
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);
  const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.3, 1.7) });
  for (const z of [-0.5, 0.5]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), glass);
    l.position.set(1.72, 1.0, z);
    g.add(l);
  }
  return g;
}

function assemble(parts: THREE.BufferGeometry[], metalness = 0.4): THREE.Mesh {
  const hull = new THREE.Mesh(
    mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness, side: THREE.DoubleSide }),
  );
  hull.castShadow = hull.receiveShadow = true;
  return hull;
}

/** Спускаемый аппарат в духе советских «Венер»: кольцо-амортизатор, шар, тормозной диск */
export function createVenera(): THREE.Group {
  const g = new THREE.Group();
  const steel = 0xb9a58c;
  const parts = [paint(new THREE.TorusGeometry(1.5, 0.26, 12, 40).rotateX(Math.PI / 2).translate(0, 0.3, 0), 0x7d6a55, 0.5)];
  for (let i = 0; i < 24; i++) parts.push(paint(new THREE.ConeGeometry(0.1, 0.34, 5).translate(1.75, 0.34, 0).rotateY((i / 24) * Math.PI * 2), steel));
  for (let i = 0; i < 8; i++) parts.push(paint(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 6).rotateZ(0.65).translate(1.1, 0.85, 0).rotateY((i / 8) * Math.PI * 2), steel));
  parts.push(paint(new THREE.SphereGeometry(1.0, 28, 20).translate(0, 1.6, 0), 0xd0b894, 0.4));
  parts.push(paint(new THREE.CylinderGeometry(1.75, 1.75, 0.12, 36).translate(0, 2.9, 0), steel));
  parts.push(paint(new THREE.CylinderGeometry(0.75, 0.75, 1.0, 20).translate(0, 3.1, 0), 0x8f7c66));
  const coil = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.8) * 0.45, 3.7 + i * 0.03, Math.sin(i * 0.8) * 0.45)));
  parts.push(paint(new THREE.TubeGeometry(coil, 120, 0.05, 6), 0xe0c9a0));
  g.add(assemble(parts, 0.55));
  return g;
}

/** Марсианская теплица: под стеклом свет и зелень */
export function createDome(): THREE.Group {
  const g = new THREE.Group();
  const parts = [paint(new THREE.CylinderGeometry(2.5, 2.7, 0.5, 32).translate(0, 0.25, 0), 0xc9c2ba)];
  for (let i = 0; i < 6; i++) parts.push(paint(new THREE.TorusGeometry(2.4, 0.06, 6, 30, Math.PI).rotateY((i / 6) * Math.PI).translate(0, 0.5, 0), 0xe6e0d8));
  parts.push(paint(bevelBox(1.4, 1.1, 1.2, 0.12).translate(0, 0.65, 2.7), 0xd8d0c6));
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4;
    const r = Math.sqrt(i / 22) * 1.9;
    parts.push(paint(new THREE.IcosahedronGeometry(0.28 + (i % 4) * 0.09, 1).scale(1, 1.3, 1).translate(Math.cos(a) * r, 0.8, Math.sin(a) * r), i % 3 ? 0x3f8a35 : 0x7db04a, 0.6));
  }
  g.add(assemble(parts, 0.1));
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(2.38, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.2, roughness: 0.05, emissive: 0xffc070, emissiveIntensity: 0.45, depthWrite: false }),
  );
  g.add(glass);
  return g;
}

/** Друза ледяных кристаллов, светится изнутри */
export function createIce(): THREE.Group {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4;
    const r = Math.sqrt(i) * 0.42;
    const h = 3.6 - i * 0.19;
    const w = 0.42 - i * 0.016;
    for (const q of [
      new THREE.CylinderGeometry(w * 0.8, w, h, 6).toNonIndexed().translate(0, h / 2, 0),
      new THREE.ConeGeometry(w * 0.8, w * 1.6, 6).toNonIndexed().translate(0, h + w * 0.8, 0),
    ]) {
      q.rotateZ(-0.13 * r - 0.05).rotateY(a).translate(Math.cos(a) * r, -0.3, -Math.sin(a) * r);
      q.computeVertexNormals();
      parts.push(paint(q, 0x9fd4ff, 0.15));
    }
  }
  const g = new THREE.Group();
  const m = assemble(parts, 0);
  const mat = m.material as THREE.MeshStandardMaterial;
  mat.roughness = 0.08;
  mat.emissive.set(0x1f6fd0);
  mat.emissiveIntensity = 0.55;
  g.add(m);
  return g;
}
