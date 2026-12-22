import * as THREE from 'three';
import type { PersonDef } from '../sim/game.ts';
import { Builder } from './geo.ts';
import { boat } from './scenery.ts';
import { AIR, U, dress } from './shared.ts';

const LOOK: Record<PersonDef['look'], [string, string, string]> = {
  hiker: ['#d98a1f', '#33414f', '#2f6f8a'],
  climber: ['#2f8fb0', '#3a3a3a', '#e0b52c'],
  swimmer: ['#e8641e', '#26333d', '#7a5a3e'],
  skier: ['#3c57b8', '#1f2430', '#c22f3a'],
  crew: ['#b3202c', '#23262b', '#eceae4'],
  team: ['#b3202c', '#23262b', '#eceae4'],
  worker: ['#c8b82c', '#3b4148', '#e4e2dc'],
};
const cloth = dress(new THREE.MeshLambertMaterial({ vertexColors: true }), undefined, 'cloth');
export class Figure {
  group = new THREE.Group();
  private arms: THREE.Mesh[] = [];
  private legs: THREE.Mesh[] = [];
  dog: THREE.Mesh | null = null;
  constructor(look: PersonDef['look'], hanging = false) {
    const [coat, trousers, hat] = LOOK[look],
      b = new Builder();
    b.ball(0.24, 0, 1.18, 0, coat, 1, 1.35, 0.72)
      .ball(0.21, 0, 0.92, 0, coat, 1, 0.9, 0.75)
      .ball(0.13, 0, 1.63, 0, '#c99b7c')
      .ball(0.155, 0, 1.68, 0.015, hat, 1, 0.85, 1.05);
    if (look === 'crew' || look === 'team' || hanging)
      b.box(0.3, 0.08, 0.32, 0, 1.12, 0, '#eceae4').box(0.34, 0.42, 0.16, 0, 1.2, 0.2, '#3a3e44');
    else b.box(0.32, 0.42, 0.18, 0, 1.2, 0.2, trousers);
    const add = (m: THREE.Mesh) => {
      m.castShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    add(new THREE.Mesh(b.build(), cloth));
    for (const s of [-1, 1]) {
      const a = new Builder().rod(0, 0, 0, 0, -0.52, 0, 0.075, coat, 0.06, 7).ball(0.07, 0, -0.58, 0, '#c99b7c'),
        l = new Builder().rod(0, 0, 0, 0, -0.78, 0, 0.1, trousers, 0.075, 7).box(0.13, 0.1, 0.26, 0, -0.8, -0.05, '#22242a');
      const am = add(new THREE.Mesh(a.build(), cloth)),
        lm = add(new THREE.Mesh(l.build(), cloth));
      am.position.set(s * 0.25, 1.4, 0);
      lm.position.set(s * 0.11, 0.85, 0);
      this.arms.push(am);
      this.legs.push(lm);
    }
    if (look === 'team') {
      const d = new Builder()
        .ball(0.17, 0, 0.42, 0, '#5a4230', 0.8, 0.85, 1.9)
        .ball(0.13, 0, 0.62, -0.4, '#5a4230', 0.85, 0.9, 1.2)
        .box(0.26, 0.2, 0.34, 0, 0.45, 0, '#b3202c');
      for (const x of [-0.08, 0.08]) for (const z of [-0.2, 0.2]) d.rod(x, 0.35, z, x, 0, z, 0.03, '#5a4230');
      this.dog = add(new THREE.Mesh(d.build(), cloth));
      this.dog.position.set(0.8, 0, 0.3);
    }
  }
  pose(t: number, mode: 'wave' | 'walk' | 'hang' | 'sit' | 'still') {
    const [a, b] = this.arms,
      [l, r] = this.legs;
    a.rotation.set(0, 0, 0);
    b.rotation.set(0, 0, 0);
    l.rotation.set(0, 0, 0);
    r.rotation.set(0, 0, 0);
    this.group.children[0].position.y = 0;
    if (mode === 'wave') {
      a.rotation.z = -2.6 + Math.sin(t * 6) * 0.35;
      b.rotation.z = 2.6 - Math.sin(t * 6 + 0.6) * 0.35;
    } else if (mode === 'walk') {
      const s = Math.sin(t * 9) * 0.7;
      l.rotation.x = s;
      r.rotation.x = -s;
      a.rotation.x = -s * 0.8;
      b.rotation.x = s * 0.8;
    } else if (mode === 'hang') {
      a.rotation.x = -2.7;
      b.rotation.x = -2.7;
      l.rotation.x = -0.5 + Math.sin(t * 2) * 0.12;
      r.rotation.x = -0.3 - Math.sin(t * 2) * 0.12;
    } else if (mode === 'sit') {
      l.rotation.x = r.rotation.x = -1.45;
      a.rotation.z = -2.5 + Math.sin(t * 5) * 0.4;
    }
  }
}
export function makeRaft() {
  const b = new Builder();
  boat(b, 0, 0.1, 0, 0, '#c8551f');
  const m = new THREE.Mesh(b.build(), cloth);
  m.castShadow = true;
  return m;
}
export function makeCargo() {
  const b = new Builder()
    .box(1.5, 1.3, 1.5, 0, 0.75, 0, '#6b5138')
    .box(1.56, 0.12, 1.56, 0, 1.36, 0, '#8a6b4a')
    .box(1.56, 0.12, 1.56, 0, 0.14, 0, '#8a6b4a')
    .box(0.1, 1.34, 1.56, 0.4, 0.75, 0, '#c9a13a')
    .box(0.1, 1.34, 1.56, -0.4, 0.75, 0, '#c9a13a');
  for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) b.rod(x, 1.4, z, 0, 2.5, 0, 0.025, '#1c1d20');
  const m = new THREE.Mesh(b.build(), cloth);
  m.castShadow = true;
  m.frustumCulled = false;
  return m;
}
export function makeBucket() {
  const b = new Builder()
    .rod(0, 0, 0, 0, 1.2, 0, 0.62, '#d8631f', 0.78, 16)
    .rod(0, 1.15, 0, 0, 1.25, 0, 0.82, '#23262b', 0.82, 16);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57;
    b.rod(Math.cos(a) * 0.75, 1.2, Math.sin(a) * 0.75, 0, 2.4, 0, 0.02, '#1c1d20');
  }
  const m = new THREE.Mesh(b.build(), cloth);
  m.castShadow = true;
  m.frustumCulled = false;
  return m;
}
export function makeTent() {
  const b = new Builder(),
    s = new THREE.Shape();
  s.moveTo(-1.5, 0);
  s.lineTo(0, 1.7);
  s.lineTo(1.5, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 2.8, bevelEnabled: false });
  g.translate(0, 0, -1.4);
  b.add(g, '#b8762a');
  b.box(0.05, 1.2, 0.7, 0.02, 0.6, -1.42, '#5a3a18');
  const m = new THREE.Mesh(b.build(), cloth);
  m.castShadow = true;
  return m;
}

/** The winch line, drawn as a ribbon that always faces the camera and never gets thinner than a pixel or two. */
export class CableView {
  mesh: THREE.Mesh;
  private a: Float32Array;
  private b: Float32Array;
  private K = 44;
  private p: THREE.BufferAttribute;
  private q: THREE.BufferAttribute;
  constructor() {
    const n = this.K,
      g = new THREE.BufferGeometry();
    this.a = new Float32Array(n * 6);
    this.b = new Float32Array(n * 6);
    this.p = new THREE.BufferAttribute(this.a, 3);
    this.q = new THREE.BufferAttribute(this.b, 3);
    const s = new Float32Array(n * 2),
      ix: number[] = [];
    for (let i = 0; i < n; i++) {
      s[i * 2] = -1;
      s[i * 2 + 1] = 1;
      if (i < n - 1) {
        const k = i * 2;
        ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    g.setAttribute('position', this.p);
    g.setAttribute('aNext', this.q);
    g.setAttribute('aSide', new THREE.BufferAttribute(s, 1));
    g.setIndex(ix);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { ...U, uPx: { value: 1 / 900 } },
        vertexShader: `attribute vec3 aNext; attribute float aSide; uniform float uPx; varying vec3 vR; void main() { vec4 a = modelViewMatrix * vec4(position, 1.0), b = modelViewMatrix * vec4(aNext, 1.0); vec2 d = normalize(b.xy / -b.z - a.xy / -a.z + 1e-6); float w = max(0.03, -a.z * uPx * 1.1); a.xy += vec2(-d.y, d.x) * aSide * w; vR = position - cameraPosition; gl_Position = projectionMatrix * a; }`,
        fragmentShader: `varying vec3 vR; ${AIR} void main() { vec3 c = mix(vec3(0.02, 0.021, 0.024), vec3(0.4, 0.36, 0.28), uNight); gl_FragColor = vec4(applyAir(c, vR, cameraPosition), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
      }),
    );
    this.mesh.frustumCulled = false;
  }
  update(P: number[], height: number, fov: number) {
    const n = P.length / 3,
      K = this.K;
    const at = (i: number, c: number) => P[Math.min(n - 1, Math.max(0, i)) * 3 + c];
    const pt = (k: number, c: number) => {
      const f = (k / (K - 1)) * (n - 1),
        i = Math.min(n - 2, Math.floor(f)),
        t = f - i,
        p0 = at(i - 1, c),
        p1 = at(i, c),
        p2 = at(i + 1, c),
        p3 = at(i + 2, c);
      return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    };
    for (let k = 0; k < K; k++)
      for (let c = 0; c < 3; c++) {
        const v = pt(k, c),
          w = k < K - 1 ? pt(k + 1, c) : 2 * v - pt(k - 1, c);
        this.a[k * 6 + c] = this.a[k * 6 + 3 + c] = v;
        this.b[k * 6 + c] = this.b[k * 6 + 3 + c] = w;
      }
    this.p.needsUpdate = this.q.needsUpdate = true;
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uPx.value = Math.tan((fov * Math.PI) / 360) / (height / 2);
  }
}
