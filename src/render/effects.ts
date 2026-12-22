import * as THREE from 'three';
import { AIR, U } from './shared.ts';

const MAX = 1500;
/** Soft puffs: blown snow, dust, spray, smoke, flames and falling water. */
export class Puffs {
  points: THREE.Points;
  private p = new Float32Array(MAX * 3);
  private c = new Float32Array(MAX * 4);
  private s = new Float32Array(MAX * 2);
  private v = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private full = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private size = new Float32Array(MAX);
  private alpha = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private fall = new Float32Array(MAX);
  private n = 0;
  private geo = new THREE.BufferGeometry();
  constructor() {
    const g = this.geo;
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.c, 4));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.s, 2));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { ...U, uScale: { value: 900 } },
        vertexShader: `attribute vec4 aCol; attribute vec2 aSize; uniform float uScale; varying vec4 vC; varying float vG, vN; varying vec3 vR; void main() { vC = aCol; vG = aSize.y; vN = fract(position.x * 0.37 + aSize.y); vec4 m = modelViewMatrix * vec4(position, 1.0); vR = position - cameraPosition; gl_PointSize = min(700.0, aSize.x * uScale / max(0.5, -m.z)); vC.a *= smoothstep(1.0, 7.0, -m.z); gl_Position = projectionMatrix * m; }`,
        fragmentShader: `varying vec4 vC; varying float vG, vN; varying vec3 vR; uniform sampler2D uNoise; uniform vec3 uSunCol, uZenith; uniform float uOvercast; ${AIR} void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q); if (r > 1.0) discard; float n = texture2D(uNoise, gl_PointCoord * 0.33 + vN).r; float a = vC.a * smoothstep(1.0, 0.1, r + (n - 0.5) * 0.9); float hot = step(1.5, vG); vec3 lit = vC.rgb * (uHorizon * 0.7 + uSunCol * mix(0.45, 0.05, uNight) * (1.0 - uOvercast * 0.5)); vec3 c = mix(lit, vC.rgb * (0.7 + 1.1 * (1.0 - r)), hot); c = applyAir(c, vR, cameraPosition); gl_FragColor = vec4(c, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\ngl_FragColor = vec4(gl_FragColor.rgb * a, a * mix(1.0, 0.25, hot)); }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 12;
  }
  add(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    grow: number,
    r: number,
    g: number,
    b: number,
    a: number,
    o: { hot?: boolean; drag?: number; fall?: number } = {},
  ) {
    const i = this.n;
    this.n = (this.n + 1) % MAX;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.life[i] = this.full[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
    this.c.set([r, g, b, 0], i * 4);
    this.alpha[i] = a;
    this.s[i * 2 + 1] = (o.hot ? 2 : 0) + Math.random();
    this.drag[i] = o.drag ?? 0.8;
    this.fall[i] = o.fall ?? 0;
  }
  update(dt: number, scale: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.s[i * 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = i * 3,
        t = 1 - this.life[i] / this.full[i],
        q = Math.exp(-this.drag[i] * dt);
      this.v[k] *= q;
      this.v[k + 1] = this.v[k + 1] * q - this.fall[i] * dt;
      this.v[k + 2] *= q;
      this.p[k] += this.v[k] * dt;
      this.p[k + 1] += this.v[k + 1] * dt;
      this.p[k + 2] += this.v[k + 2] * dt;
      this.s[i * 2] = this.size[i] + this.grow[i] * t;
      this.c[i * 4 + 3] = this.alpha[i] * Math.min(1, t * 7) * (1 - t);
    }
    for (const n of ['position', 'aCol', 'aSize']) this.geo.attributes[n].needsUpdate = true;
    (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = scale;
  }
  clear() {
    this.life.fill(0);
  }
}
/** Falling snow that fills the air around the camera and drifts with the wind. */
export class Snowfall {
  points: THREE.Points;
  private u = { uAmount: { value: 0 }, uOff: { value: new THREE.Vector3() }, uScale: { value: 900 } };
  constructor(n = 5200) {
    const p = new Float32Array(n * 3),
      k = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      p[i * 3] = Math.random() * 70;
      p[i * 3 + 1] = Math.random() * 70;
      p[i * 3 + 2] = Math.random() * 70;
      k[i] = i / n;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...U, ...this.u },
        vertexShader: `attribute float aK; uniform float uAmount, uScale, uTime; uniform vec3 uOff, uLampPos, uLampDir; uniform float uLampOn; varying float vA, vL; void main() { vec3 q = position + uOff * (0.8 + 0.4 * fract(aK * 91.0)); q.x += sin(uTime * 1.3 + aK * 60.0) * 0.5; vec3 w = mod(q - cameraPosition, 70.0) - 35.0 + cameraPosition; vec4 m = modelViewMatrix * vec4(w, 1.0); float d = -m.z; vA = step(aK, uAmount) * smoothstep(35.0, 18.0, length(m.xyz)) * smoothstep(0.6, 2.5, d); vec3 l = w - uLampPos; vL = uLampOn * smoothstep(0.94, 0.98, dot(normalize(l), uLampDir)); gl_PointSize = clamp((0.055 + 0.05 * fract(aK * 37.0)) * uScale / max(d, 0.5), 1.0, 14.0); gl_Position = projectionMatrix * m; }`,
        fragmentShader: `varying float vA, vL; ${AIR} void main() { float r = length(gl_PointCoord - 0.5); float a = vA * smoothstep(0.5, 0.15, r); if (a < 0.01) discard; vec3 c = mix(uHorizon * 1.25 + 0.05, vec3(1.0), vL * 0.8); gl_FragColor = vec4(c, a * 0.85);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 13;
  }
  update(dt: number, amount: number, wx: number, wz: number, scale: number) {
    this.points.visible = amount > 0.02;
    this.u.uAmount.value = amount;
    this.u.uScale.value = scale;
    const o = this.u.uOff.value;
    o.x += wx * 0.75 * dt;
    o.z += wz * 0.75 * dt;
    o.y -= 2.3 * dt;
  }
}
export function makeBeam() {
  const g = new THREE.CylinderGeometry(0.15, 1, 1, 28, 1, true);
  g.translate(0, -0.5, 0);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uK: { value: 0 } },
      vertexShader:
        'varying float vY; varying vec3 vN, vV; void main() { vY = -position.y; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * vec3(position.x, 0.0, position.z)); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
      fragmentShader:
        'varying float vY; varying vec3 vN, vV; uniform float uK; void main() { float e = pow(abs(dot(vN, vV)), 1.6); gl_FragColor = vec4(vec3(1.0, 0.94, 0.8) * uK * e * (1.0 - vY) * (0.25 + 0.75 * exp(-vY * 3.0)) * 0.22, 1.0); }',
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 11;
  return m;
}
/** Column of light over the current goal. */
export function makeBeacon() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true);
  g.translate(0, 0.5, 0);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color('#ff5a4a') }, uK: { value: 1 }, uTime: U.uTime },
      vertexShader:
        'varying float vY; varying vec2 vU; void main() { vY = position.y; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'varying float vY; varying vec2 vU; uniform vec3 uC; uniform float uK, uTime; void main() { float a = pow(1.0 - vY, 2.4) * 0.34 + smoothstep(0.035, 0.0, vY) * 0.8; a *= 0.85 + 0.15 * sin(uTime * 3.0); gl_FragColor = vec4(uC * a * uK, 1.0); }',
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 8;
  return m;
}
