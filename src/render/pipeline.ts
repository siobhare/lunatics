import * as THREE from 'three';
import type { Beam } from './beamLight';

export interface Quality {
  /** Доля от полного разрешения */
  scale: number;
  /** Сглаживание: сколько проб на пиксель */
  msaa: number;
  moonShadow: number;
  /** Шагов расчёта света в пыли, 0 - выключить */
  volumeSteps: number;
}

export type QualityName = 'low' | 'medium' | 'high';

export const QUALITY: Record<QualityName, Quality> = {
  low: { scale: 0.7, msaa: 0, moonShadow: 0, volumeSteps: 6 },
  medium: { scale: 0.85, msaa: 2, moonShadow: 1024, volumeSteps: 10 },
  high: { scale: 1, msaa: 4, moonShadow: 2048, volumeSteps: 16 },
};

const MIPS = 6;
const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Сцена в HDR, свет в пыли, свечение ярких мест и финальная цветокоррекция */
export class Pipeline {
  private hdr: THREE.WebGLRenderTarget;
  private readonly volume: THREE.WebGLRenderTarget;
  private readonly mips: THREE.WebGLRenderTarget[] = [];
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  /** Луч второго игрока */
  second: Beam | null = null;
  private readonly final: THREE.ShaderMaterial;
  private quality = QUALITY.high;
  private width = 1;
  private height = 1;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly beam: Beam) {
    this.hdr = this.createHdr();
    const small = () =>
      new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.volume = small();
    for (let i = 0; i < MIPS; i++) this.mips.push(small());

    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, add = false) =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: add ? THREE.AdditiveBlending : THREE.NoBlending,
      });
    this.down = pass(
      /* glsl */ `
      varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uFirst;
      vec3 s(vec2 o) {
        vec3 c = min(texture2D(uTex, vUv + o * uTexel).rgb, vec3(24.0));
        if (uFirst > 0.5) {
          float l = max(c.r, max(c.g, c.b));
          c *= smoothstep(0.75, 1.9, l) / (1.0 + l * 0.12); // светится только по-настоящему яркое
        }
        return c;
      }
      void main() {
        vec3 c = s(vec2(0.0)) * 0.25;
        c += (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))) * 0.125;
        c += (s(vec2(-2.0, 0.0)) + s(vec2(2.0, 0.0)) + s(vec2(0.0, -2.0)) + s(vec2(0.0, 2.0))) * 0.0625;
        gl_FragColor = vec4(c, 1.0);
      }`,
      { uTex: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
    );
    this.up = pass(
      /* glsl */ `
      varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uGain;
      void main() {
        vec3 c = texture2D(uTex, vUv).rgb * 4.0;
        for (int i = 0; i < 4; i++) {
          vec2 o = vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0);
          c += texture2D(uTex, vUv + o * uTexel).rgb;
          c += texture2D(uTex, vUv + (i < 2 ? vec2(o.y, 0.0) : vec2(0.0, o.y)) * uTexel).rgb * 2.0;
        }
        gl_FragColor = vec4(c / 16.0 * uGain, 1.0);
      }`,
      { uTex: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } },
      true,
    );
    this.final = pass(
      /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uScene, uVolume, uBloom;
      uniform float uTime, uFlash, uAspect; uniform vec3 uGlare;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 c = texture2D(uScene, vUv).rgb + texture2D(uVolume, vUv).rgb;
        c += texture2D(uBloom, vUv).rgb * 0.5;
        vec2 q = (vUv - 0.5) * vec2(uAspect * 0.62, 1.0);
        c *= 1.0 - 0.42 * smoothstep(0.30, 0.95, length(q));
        // Солнце в кадре: тёплая дымка вокруг него, лучи и блики в стекле шлема
        if (uGlare.z > 0.001) {
          vec2 s = (vUv - uGlare.xy) * vec2(uAspect, 1.0); float d = length(s), a = atan(s.y, s.x);
          float ray = 0.75 + 0.25 * sin(a * 7.0 + 0.6) * sin(a * 11.0 + uTime * 0.15);
          vec3 v = vec3(1.0, 0.80, 0.52) * (0.5 * exp(-d * 6.5) * ray + 0.075 * exp(-d * 1.6));
          vec2 back = (0.5 - uGlare.xy) * vec2(uAspect, 1.0);
          for (int i = 0; i < 4; i++) {
            float f = float(i); float r = 0.022 + 0.02 * mod(f * 2.0, 3.0);
            v += mix(vec3(0.4, 0.75, 1.0), vec3(1.0, 0.6, 0.35), f / 3.0) * 0.035 * smoothstep(r, r * 0.8, length(s - back * (0.55 + f * 0.42)));
          }
          c += v * uGlare.z;
        }
        c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(1.15, 0.55, 0.5), uFlash);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (h(vUv * 917.0 + fract(uTime)) - 0.5) / 160.0; // скрывает ступеньки в тёмных градиентах
      }`,
      {
        uScene: { value: null },
        uVolume: { value: this.volume.texture },
        uBloom: { value: this.mips[0].texture },
        uTime: { value: 0 },
        uFlash: { value: 0 },
        uAspect: { value: 16 / 9 },
        uGlare: { value: new THREE.Vector3() },
      },
    );
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(tri, this.final);
    this.quad.frustumCulled = false;
  }

  /** Солнце в кадре: место (0..1) и сила ослепления */
  glare(x: number, y: number, k: number): void {
    this.final.uniforms.uGlare.value.set(x, y, k);
    this.final.uniforms.uAspect.value = this.width / this.height;
  }

  /** Красноватое обесцвечивание при поражении, 0..1 */
  set flash(v: number) {
    this.final.uniforms.uFlash.value = v;
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.hdr.dispose();
    this.hdr.depthTexture?.dispose();
    this.hdr = this.createHdr();
    for (const b of this.second ? [this.beam, this.second] : [this.beam]) {
      b.volumeMaterial.defines.STEPS = Math.max(1, q.volumeSteps);
      b.volumeMaterial.needsUpdate = true;
    }
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.hdr.setSize(width, height);
    let w = Math.ceil(width / 2);
    let h = Math.ceil(height / 2);
    this.volume.setSize(w, h);
    for (const m of this.mips) {
      m.setSize(w, h);
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
    }
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number): void {
    const r = this.renderer;
    r.setRenderTarget(this.hdr);
    r.setClearColor(0x010204, 1);
    r.clear();
    r.render(scene, camera);

    // Свет в пыли, в половинном разрешении
    r.setRenderTarget(this.volume);
    r.setClearColor(0x000000, 1);
    r.clear();
    for (const b of [this.beam, this.second]) {
      const shadow = b?.light.shadow.map?.depthTexture;
      if (!b || !b.light.visible || !shadow || this.quality.volumeSteps === 0) continue;
      const u = b.volumeMaterial.uniforms;
      u.uDepth.value = this.hdr.depthTexture;
      u.uShadow.value = shadow;
      u.uCam.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(b.unframe);
      u.uInvViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert().premultiply(b.unframe);
      u.uShadowMatrix.value.multiplyMatrices(b.light.shadow.matrix, b.frame);
      u.uResolution.value.set(this.volume.width, this.volume.height);
      r.render(b.volume, camera);
    }

    // Свечение: уменьшаем картинку по цепочке и складываем обратно
    this.quad.material = this.down;
    let src: THREE.WebGLRenderTarget = this.hdr;
    for (const [i, m] of this.mips.entries()) {
      this.down.uniforms.uTex.value = src.texture;
      this.down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.draw(m);
      src = m;
    }
    this.quad.material = this.up;
    for (let i = MIPS - 1; i > 0; i--) {
      this.up.uniforms.uTex.value = this.mips[i].texture;
      this.up.uniforms.uTexel.value.set(1 / this.mips[i].width, 1 / this.mips[i].height);
      this.up.uniforms.uGain.value = 0.85;
      this.draw(this.mips[i - 1]);
    }

    this.quad.material = this.final;
    this.final.uniforms.uScene.value = this.hdr.texture;
    this.final.uniforms.uTime.value = time;
    this.draw(null);
  }

  private draw(target: THREE.WebGLRenderTarget | null): void {
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.cam);
  }

  private createHdr(): THREE.WebGLRenderTarget {
    const depth = new THREE.DepthTexture(this.width, this.height, THREE.UnsignedIntType);
    return new THREE.WebGLRenderTarget(this.width, this.height, {
      type: THREE.HalfFloatType,
      samples: this.quality?.msaa ?? 4,
      depthTexture: depth,
    });
  }
}
