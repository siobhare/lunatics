import * as THREE from 'three';
import { Pose, type Rig } from './creatures/rig';

const ROWS = 96;
const TEXELS = Pose.MAX * 3 + 1;

const SKINNING = /* glsl */ `
  attribute vec4 aMat;
  attribute vec3 aSkin;
  attribute float aRow;
  uniform sampler2D uBones;
  vec4 boneRow(float b, int r) { return texelFetch(uBones, ivec2(int(b) * 3 + r, int(aRow)), 0); }
  mat4 boneMatrix(float b) {
    vec4 x = boneRow(b, 0), y = boneRow(b, 1), z = boneRow(b, 2);
    return mat4(x.x, y.x, z.x, 0.0, x.y, y.y, z.y, 0.0, x.z, y.z, z.z, 0.0, x.w, y.w, z.w, 1.0);
  }
  mat4 skinMatrix() {
    mat4 m = boneMatrix(aSkin.x);
    if (aSkin.z > 0.001) m = m * (1.0 - aSkin.z) + boneMatrix(aSkin.y) * aSkin.z;
    return m;
  }`;

/**
 * Рисует всех существ. Каждый вид - одна отрисовка, сколько бы его ни было на площадке:
 * матрицы костей лежат в общей текстуре, позу считает видеокарта.
 */
export class Crowd {
  readonly group = new THREE.Group();
  private readonly data = new Float32Array(ROWS * TEXELS * 4);
  private readonly texture: THREE.DataTexture;
  private readonly meshes: { geo: THREE.InstancedBufferGeometry; rows: THREE.InstancedBufferAttribute; n: number }[] = [];
  private used = 0;

  constructor(private readonly rigs: Rig[], detail: THREE.Texture) {
    this.texture = new THREE.DataTexture(this.data, TEXELS, ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.texture.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
    const depth = new THREE.MeshDepthMaterial();
    const bones = { value: this.texture };

    mat.onBeforeCompile = (s) => {
      s.uniforms.uBones = bones;
      s.uniforms.uDetail = { value: detail };
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\n${SKINNING}\nvarying vec4 vMat; varying vec3 vRest, vRestN; varying vec3 vGold;`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          mat4 skinM = skinMatrix();
          vec3 objectNormal = normalize(mat3(skinM) * normal);
          vMat = aMat; vRest = position; vRestN = normal;
          vGold = texelFetch(uBones, ivec2(${TEXELS - 1}, int(aRow)), 0).xyz;`,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = (skinM * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec4 vMat; varying vec3 vRest, vRestN; varying vec3 vGold; uniform sampler2D uDetail;`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vMat.x, 0.16, vGold.x);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(vMat.y, 0.75, vGold.x);')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          vec2 skinUv = abs(vRestN.y) > 0.6 ? vRest.xz : (abs(vRestN.x) > 0.6 ? vRest.zy : vRest.xy);
          vec3 skinTex = texture2D(uDetail, skinUv * 0.55).rgb;
          vec2 skinSlope = (skinTex.rg - 0.5) * vMat.w * 1.6;
          normal = normalize(normal + vec3(skinSlope, 0.0));
          diffuseColor.rgb *= 1.0 + (skinTex.b - 0.5) * vMat.w * 0.7;
          float lum = dot(diffuseColor.rgb, vec3(0.35, 0.5, 0.15));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.62, 0.12) * (0.45 + lum * 1.2), vGold.x);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.85, 1.0) * (0.55 + lum), vGold.z * 0.85);
          // Призрак тает в темноте: остаются только ярко светящиеся глаза
          if (vGold.y > 0.01 && vMat.z < 3.0) {
            vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
            float order = fract((cell.x * 5.0 + cell.y * 7.0 + cell.x * cell.y * 3.0) / 16.0 + 0.03);
            if (order < vGold.y) discard;
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
          totalEmissiveRadiance += vColor.rgb * vMat.z + vec3(0.55, 0.30, 0.04) * vGold.x + vec3(0.04, 0.22, 0.42) * vGold.z;
          // Тонкий холодный контур, чтобы силуэт читался на тёмном грунте
          float rimK = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
          totalEmissiveRadiance += (vColor.rgb * 0.5 + vec3(0.05, 0.08, 0.14)) * rimK * (vMat.x > 0.93 ? 0.25 : 1.1); // у шерсти краёв слишком много, контур выбелил бы её`,
        );
    };
    depth.onBeforeCompile = (s) => {
      s.uniforms.uBones = bones;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${SKINNING}`)
        .replace('#include <begin_vertex>', 'vec3 transformed = (skinMatrix() * vec4(position, 1.0)).xyz;');
    };

    for (const rig of rigs) {
      const geo = new THREE.InstancedBufferGeometry();
      for (const name of ['position', 'normal', 'color', 'aMat', 'aSkin'])
        geo.setAttribute(name, rig.geometry.getAttribute(name));
      geo.setIndex(rig.geometry.getIndex());
      const rows = new THREE.InstancedBufferAttribute(new Float32Array(ROWS), 1);
      rows.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aRow', rows);
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.meshes.push({ geo, rows, n: 0 });
    }
  }

  begin(): void {
    this.used = 0;
    for (const m of this.meshes) m.n = 0;
  }

  /** place: X - куда смотрит, Y - вверх, начало - точка под ногами */
  put(species: number, pose: Pose, place: THREE.Matrix4, size: number, gold = 0, fade = 0): void {
    if (this.used >= ROWS) return;
    const row = this.used++;
    const at = row * TEXELS * 4;
    const bones = this.rigs[species].bones;
    pose.solve(bones, 0, 0, 0, 0, size, this.data, at);
    const e = place.elements;
    for (let i = 0; i < bones.length; i++) {
      const o = at + i * 12;
      for (let c = 0; c < 4; c++) {
        const [a, b, d] = [this.data[o + c], this.data[o + 4 + c], this.data[o + 8 + c]];
        const w = c === 3 ? 1 : 0;
        for (let r = 0; r < 3; r++) this.data[o + r * 4 + c] = e[r] * a + e[4 + r] * b + e[8 + r] * d + e[12 + r] * w;
      }
    }
    this.data[at + (TEXELS - 1) * 4] = Math.max(0, gold);
    this.data[at + (TEXELS - 1) * 4 + 2] = Math.max(0, -gold);
    this.data[at + (TEXELS - 1) * 4 + 1] = fade;
    const m = this.meshes[species];
    m.rows.setX(m.n++, row);
  }

  end(): void {
    for (const m of this.meshes) {
      m.geo.instanceCount = m.n;
      m.rows.needsUpdate = true;
    }
    (this.group.children as THREE.Mesh[]).forEach((c, i) => (c.visible = this.meshes[i].n > 0));
    this.texture.needsUpdate = true;
  }
}
