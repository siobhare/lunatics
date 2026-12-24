import * as THREE from 'three';
import { RX, RZ, STRETCH } from './space';

const MAX = 260;

/**
 * Невидимая «карта» площадки сверху, которую грунт накладывает на себя: в rgb светящаяся
 * слизь, в альфе мягкие тени под ногами. Ложится точно по рельефу и стоит почти ничего.
 */
export class GroundLayer {
  readonly size = new THREE.Vector2(RX * 2 + 3, RZ * 2 + 3);
  readonly target: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1, 1);
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly place = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private count = 0;

  constructor() {
    this.target = new THREE.WebGLRenderTarget(1024, 1152, { depthBuffer: false });
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setIndex(quad.getIndex());
    this.geo.setAttribute('aPlace', this.place);
    this.geo.setAttribute('aTint', this.tint);
    this.place.setUsage(THREE.DynamicDrawUsage);
    this.tint.setUsage(THREE.DynamicDrawUsage);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: { uSize: { value: this.size } },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace, aTint;
        uniform vec2 uSize;
        varying vec2 vP; varying vec4 vTint; varying float vSeed;
        void main() {
          vP = position.xy * 1.25; vTint = aTint; vSeed = aPlace.w;
          // Предупреждение о метеорите на экране должно быть кругом
          vec2 k = aTint.a < 0.0 ? vec2(1.0, ${STRETCH.toFixed(4)}) : vec2(1.0);
          vec2 p = (aPlace.xy + position.xy * k * 1.25 * aPlace.z) / uSize * 2.0;
          gl_Position = vec4(p, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec4 vTint; varying float vSeed;
        float h(float n) { return fract(sin(n) * 43758.5453); }
        void main() {
          float d = length(vP);
          if (vTint.a > 0.0) { // тень
            float s = 1.0 - smoothstep(0.15, 1.0, d);
            gl_FragColor = vec4(0.0, 0.0, 0.0, s * s * vTint.a);
            return;
          }
          if (vTint.a < 0.0) { // кольцо-предупреждение
            float w = 0.05;
            float ring = smoothstep(w, 0.0, abs(d - 0.92)) + smoothstep(w * 1.6, 0.0, abs(d - 0.92 * vSeed));
            float dash = step(0.35, fract(atan(vP.y, vP.x) * 1.9099 + vSeed * 2.0));
            gl_FragColor = vec4(vTint.rgb * (ring * dash + (1.0 - smoothstep(0.8, 0.92, d)) * 0.10), 0.0);
            return;
          }
          // Клякса: слившиеся капли (метаболы) и отдельные брызги вокруг
          float field = 0.20 / max(dot(vP, vP), 0.01);
          for (int i = 0; i < 11; i++) {
            float n = float(i) + vSeed * 91.0;
            float ang = h(n) * 6.2832, r = 0.22 + h(n + 3.1) * 0.72, s = 0.07 + h(n + 7.7) * 0.15 * (1.15 - r);
            vec2 q = vP - vec2(cos(ang), sin(ang)) * r;
            field += s * s / max(dot(q, q), 0.0008);
          }
          float body = smoothstep(1.0, 1.35, field) * (1.0 - smoothstep(1.05, 1.22, d));
          body *= 0.6 + 0.4 * (1.0 - smoothstep(1.35, 3.2, field)); // края ярче, как у натёкшей слизи
          gl_FragColor = vec4(vTint.rgb * body, 0.0);
        }`,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  begin(): void {
    this.count = 0;
  }

  shadow(x: number, z: number, radius: number, strength: number): void {
    this.add(x, z, radius, 0, 0, 0, 0, strength);
  }

  /** Круг, куда упадёт метеорит; k сжимается от 1 до 0 */
  warning(x: number, z: number, radius: number, k: number, r: number, g: number, b: number): void {
    this.add(x, z, radius, k, r, g, b, -1);
  }

  slime(x: number, z: number, radius: number, seed: number, r: number, g: number, b: number): void {
    this.add(x, z, radius, seed, r, g, b, 0);
  }

  private add(x: number, z: number, s: number, seed: number, r: number, g: number, b: number, a: number): void {
    if (this.count >= MAX) return;
    const i = this.count++;
    this.place.setXYZW(i, x, z, s, seed);
    this.tint.setXYZW(i, r, g, b, a);
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.geo.instanceCount = this.count;
    this.place.needsUpdate = this.tint.needsUpdate = true;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }
}
