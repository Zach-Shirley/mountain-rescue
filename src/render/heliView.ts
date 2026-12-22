import * as THREE from 'three';
import type { AircraftId } from '../sim/aircraft.ts';
import { Builder, mat } from './geo.ts';
import { U, dress } from './shared.ts';

type Sec = [number, number, number, number, number, number?]; // z, centre y, half width, up, down, squareness
function loft(b: Builder, secs: Sec[], seg = 36, rings = 7) {
  const S: number[][] = [];
  const cr = (a: number, c: number, d: number, e: number, t: number) =>
    0.5 * (2 * c + (d - a) * t + (2 * a - 5 * c + 4 * d - e) * t * t + (3 * c - a - 3 * d + e) * t * t * t);
  for (let i = 0; i < secs.length - 1; i++)
    for (let k = 0; k < rings; k++) {
      const g = (n: number, q: number) => secs[Math.min(secs.length - 1, Math.max(0, n))][q] ?? 2.4,
        t = k / rings;
      S.push([0, 1, 2, 3, 4, 5].map((q) => cr(g(i - 1, q), g(i, q), g(i + 1, q), g(i + 2, q), t)));
    }
  S.push([0, 1, 2, 3, 4, 5].map((q) => secs[secs.length - 1][q] ?? 2.4));
  const pos: number[] = [],
    idx: number[] = [];
  for (const [z, y, w, u, d, e] of S)
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a),
        p = 2 / e;
      pos.push(
        Math.sign(c) * Math.abs(c) ** p * Math.max(0.01, w),
        y + Math.sign(s) * Math.abs(s) ** p * Math.max(0.01, s > 0 ? u : d),
        z,
      );
    }
  const W = seg + 1;
  for (let j = 0; j < S.length - 1; j++)
    for (let i = 0; i < seg; i++) {
      const a = j * W + i;
      idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let j = 0; j < S.length; j++) {
    const a = j * W,
      c = a + seg,
      x = n.getX(a) + n.getX(c),
      y = n.getY(a) + n.getY(c),
      z = n.getZ(a) + n.getZ(c),
      l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(c, x / l, y / l, z / l);
  }
  b.add(g, '#ffffff');
}
const PAINT: Record<AircraftId, string> = {
  finch: `glass = max(step(p.z, -0.86) * step(-0.34 - (p.z + 2.6) * 0.05, p.y) * step(p.y, 0.84 + (p.z + 0.9) * 0.1) * step(0.035, abs(p.x)) * step(0.045, abs(p.z + 1.62 + p.y * 0.35)), rb(vec2(p.z + 0.3, p.y - 0.3), vec2(0.42, 0.4), 0.14) * side);
    glass = max(glass, rb(vec2(p.z - 0.68, p.y - 0.32), vec2(0.4, 0.38), 0.14) * side); glass = max(glass, step(p.z, -1.9) * rb(vec2(abs(p.x) - 0.33, p.y + 0.66), vec2(0.17, 0.12), 0.06)); line = max(sb(vec2(p.z + 0.3, p.y + 0.08), vec2(0.55, 0.86), 0.2), sb(vec2(p.z - 0.72, p.y + 0.08), vec2(0.46, 0.86), 0.2)) * side; line = max(line, sb(vec2(p.z + 1.42, p.y + 0.1), vec2(0.52, 0.8), 0.24) * side * step(p.y, 0.8)); line = max(line, sb(vec2(p.z - 1.7, p.y - 0.1), vec2(0.36, 0.3), 0.06) * side); for (int i = 0; i < 4; i++) line = max(line, seam(p.z - 3.1 - float(i) * 0.95)); metalK = max(rb(vec2(p.z - 0.06, p.y + 0.22), vec2(0.09, 0.025), 0.02), rb(vec2(p.z - 0.42, p.y + 0.22), vec2(0.09, 0.025), 0.02)) * side; soot = smoothstep(1.9, 2.6, p.z) * smoothstep(5.2, 2.6, p.z) * smoothstep(0.35, 0.95, p.y);
    float w = -0.42 + 0.12 * p.z + 0.02 * p.z * p.z; white = band(p.y, w - 0.16, w) + step(p.y, w - 0.3) * step(p.z, 2.4); white = max(white, step(4.9, p.z) * step(p.z, 5.5)); text = tx(vec2(p.z - 3.9, p.y - 0.6), vec2(0.9, 0.17), s);`,
  heron: `glass = max(step(p.z, -2.35) * step(-0.5 - (p.z + 4.0) * 0.03, p.y) * step(p.y, 0.8 + (p.z + 2.4) * 0.12) * step(0.045, abs(p.x)) * step(0.05, abs(p.z + 3.05 + p.y * 0.4)), 0.0);
    for (int i = 0; i < 4; i++) glass = max(glass, rb(vec2(p.z + 1.75 - float(i) * 1.05, p.y - 0.3), vec2(0.4, 0.36), 0.12) * side); line = max(sb(vec2(p.z + 1.2, p.y + 0.14), vec2(1.08, 0.98), 0.14), sb(vec2(p.z + 2.75, p.y + 0.12), vec2(0.42, 0.9), 0.2) * step(p.y, 0.72)) * side; line = max(line, sb(vec2(p.z - 2.5, p.y - 0.1), vec2(0.5, 0.36), 0.06) * side); for (int i = 0; i < 5; i++) line = max(line, seam(p.z - 4.2 - float(i) * 0.9)); metalK = max(rb(vec2(p.z + 0.3, p.y + 0.25), vec2(0.11, 0.03), 0.02), rb(vec2(p.z + 2.45, p.y + 0.25), vec2(0.1, 0.028), 0.02)) * side; soot = smoothstep(2.6, 3.2, p.z) * smoothstep(6.4, 3.2, p.z) * smoothstep(0.35, 1.05, p.y);
    float w = -0.5 + 0.06 * p.z + 0.03 * p.z * p.z; white = band(p.y, w - 0.2, w) + step(p.y, w - 0.36) * step(p.z, 3.4); white = max(white, step(6.6, p.z) * step(p.z, 7.3)); text = tx(vec2(p.z - 5.0, p.y - 0.62), vec2(1.15, 0.22), s);`,
  bison: `glass = step(p.z, -5.5) * step(-0.75, p.y) * step(p.y, 0.95 + (p.z + 5.5) * 0.25) * step(0.05, abs(p.x)) * step(0.06, abs(p.z + 6.3)) * step(0.05, abs(p.y + 0.02 - 0.2 * step(-6.0, p.z)));
    for (int i = 0; i < 6; i++) glass = max(glass, step(length(vec2(p.z + 3.6 - float(i) * 1.5, p.y - 0.45)), 0.3) * side); for (int i = 0; i < 6; i++) metalK = max(metalK, (1.0 - smoothstep(0.02, 0.035, abs(length(vec2(p.z + 3.6 - float(i) * 1.5, p.y - 0.45)) - 0.34))) * side); line = max(sb(vec2(p.z + 4.7, p.y + 0.1), vec2(0.46, 1.0), 0.12), sb(vec2(p.z - 5.1, p.y - 0.1), vec2(0.5, 0.6), 0.1)) * side; for (int i = 0; i < 9; i++) line = max(line, 0.7 * seam(p.z + 5.3 - float(i) * 1.45)); soot = smoothstep(4.2, 5.4, p.z) * smoothstep(0.7, 1.4, p.y) * 0.7;
    float w = -0.55 + 0.012 * p.z * p.z; white = band(p.y, w - 0.26, w) + step(p.y, w - 0.45); text = tx(vec2(p.z - 0.2, p.y + 1.02 - 0.0), vec2(2.1, 0.36), s); if (text > 0.5) white = 0.0; text *= step(p.y, w);`,
};
let textTex: THREE.CanvasTexture | null = null;
function lettering() {
  if (textTex) return textTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000';
  x.fillRect(0, 0, 512, 96);
  x.fillStyle = '#fff';
  x.font = '800 92px "Arial Narrow", Arial, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.letterSpacing = '10px';
  x.fillText('RESCUE', 262, 52, 500);
  textTex = new THREE.CanvasTexture(c);
  textTex.anisotropy = 4;
  return textTex;
}
/** The painted shell, or just its windows: the shell leaves the glass out so the cabin shows through. */
function hullMaterial(id: AircraftId, pane: boolean) {
  return dress(
    new THREE.MeshStandardMaterial({
      roughness: 0.38,
      metalness: 0.1,
      side: pane ? THREE.FrontSide : THREE.DoubleSide,
      transparent: pane,
      depthWrite: !pane,
    }),
    (s) => {
      s.uniforms.uText = { value: lettering() };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vL;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vL; uniform sampler2D uText, uNoise; uniform vec3 uZenith; float gGlass, gRough; float seam(float d) { return 1.0 - smoothstep(0.008, 0.02, abs(d)); }
      float sb(vec2 q, vec2 b, float r) { vec2 d = abs(q) - b + r; return seam(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r); }
      float rb(vec2 q, vec2 b, float r) { vec2 d = abs(q) - b + r; float k = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; return 1.0 - smoothstep(-0.006, 0.012, k); }
      float band(float y, float a, float b) { return smoothstep(a - 0.01, a + 0.01, y) * (1.0 - smoothstep(b - 0.01, b + 0.01, y)); }
      float tx(vec2 q, vec2 b, float s) { if (abs(q.x) > b.x || abs(q.y) > b.y) return 0.0; return texture2D(uText, vec2(0.5 - s * q.x / b.x * 0.5, 0.5 + q.y / b.y * 0.5)).r; }`,
        )
        .replace(
          '#include <map_fragment>',
          `vec3 p = vL; float glass = 0.0, white = 0.0, text = 0.0, line = 0.0, metalK = 0.0, soot = 0.0, side = step(0.45, abs(p.x)), s = sign(p.x); ${PAINT[id]} white = clamp(white, 0.0, 1.0);
        vec3 paint = mix(vec3(0.36, 0.018, 0.03), vec3(0.78, 0.77, 0.74), white); paint = mix(paint, mix(vec3(0.86), vec3(0.36, 0.018, 0.03), white), text); gGlass = step(0.5, clamp(glass, 0.0, 1.0)); ${
          pane
            ? 'if (gGlass < 0.5) discard; diffuseColor = vec4(0.02, 0.03, 0.035, 0.3);'
            : `if (gGlass > 0.5) discard;
        float g1 = texture2D(uNoise, p.zy * vec2(0.13, 0.3)).r, g2 = texture2D(uNoise, p.zy * 0.9 + p.x).r; paint *= 0.93 + 0.12 * g1; paint = mix(paint, vec3(0.42, 0.4, 0.37) * (0.4 + 0.6 * white), 0.22 * smoothstep(-0.35, -1.1, p.y) * smoothstep(0.35, 0.75, g2)); paint = mix(paint, vec3(0.03), soot * 0.6 * smoothstep(0.2, 0.75, g1)); float rim = 1.0 - smoothstep(0.02, 0.5, glass + step(0.001, glass) * 0.0); rim = step(0.02, glass) * (1.0 - gGlass); paint = mix(paint, vec3(0.03), rim); paint *= 1.0 - 0.62 * line; paint = mix(paint, vec3(0.5, 0.52, 0.54), metalK); gRough = 0.32 + 0.3 * g2 * (1.0 - metalK) + 0.3 * line; diffuseColor.rgb = gl_FrontFacing ? paint : vec3(0.05, 0.052, 0.058);`
        }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          pane ? 'float roughnessFactor = 0.06;' : 'float roughnessFactor = gl_FrontFacing ? gRough : 0.95;',
        )
        .replace(
          '#include <opaque_fragment>',
          `vec3 vd = normalize(-vViewPosition) * mat3(viewMatrix), nw = normal * mat3(viewMatrix), rf = reflect(vd, nw); float fr = pow(1.0 - abs(dot(vd, nw)), 4.0); vec3 env = rf.y > 0.0 ? mix(skyTint(rf), uZenith, 1.0 - exp(-rf.y * 3.0)) : uHorizon * vec3(0.3, 0.32, 0.3); outgoingLight += env * ${pane ? '(0.1 + 0.8 * fr); diffuseColor.a = clamp(0.24 + 0.7 * fr, 0.0, 0.95)' : '(0.03 + 0.25 * fr) * (gl_FrontFacing ? 1.0 : 0.0)'};\n#include <opaque_fragment>`,
        );
    },
    (pane ? 'pane' : 'hull') + id,
  );
}
interface Rotor {
  hub: THREE.Group;
  disc: THREE.Mesh;
  blades: THREE.Group;
  dir: number;
  tail: boolean;
}
export class HeliView {
  group = new THREE.Group();
  id: AircraftId;
  winchY = 0.35;
  private rotors: Rotor[] = [];
  private lights: { s: THREE.Sprite; kind: number }[] = [];
  private spin = 0;
  private cabin: THREE.MeshStandardMaterial | null = null;
  hook = new THREE.Group();
  constructor(id: AircraftId) {
    this.id = id;
    const hull = new Builder(),
      b = new Builder(),
      R = (x: number, y: number, z: number, r: number, n: number, dir: number, chord: number) =>
        this.rotor(x, y, z, r, n, dir, chord, false);
    const dark = '#23262b',
      metal = '#7e848b',
      red = '#7f1620';
    if (id === 'finch') {
      loft(hull, [
        [-2.78, -0.5, 0.04, 0.04, 0.04],
        [-2.62, -0.48, 0.42, 0.32, 0.28],
        [-2.2, -0.4, 0.74, 0.72, 0.42],
        [-1.6, -0.3, 0.94, 1.05, 0.58],
        [-0.8, -0.2, 1.03, 1.26, 0.72],
        [0.4, -0.15, 1.04, 1.28, 0.78],
        [1.3, -0.02, 0.95, 1.16, 0.74],
        [2.0, 0.2, 0.68, 0.86, 0.58],
        [2.7, 0.42, 0.36, 0.46, 0.38],
        [3.5, 0.55, 0.22, 0.23, 0.23],
        [7.1, 0.74, 0.12, 0.13, 0.13],
      ]);
      loft(
        b,
        [
          [-0.75, 1.12, 0.2, 0.1, 0.2],
          [-0.4, 1.15, 0.5, 0.36, 0.3],
          [0.5, 1.15, 0.58, 0.46, 0.3],
          [1.6, 1.05, 0.46, 0.4, 0.3],
          [2.3, 0.95, 0.22, 0.2, 0.2],
        ],
        20,
        4,
      );
      this.tint(b, red);
      b.rod(0.24, 1.2, 1.9, 0.42, 1.38, 2.55, 0.15, dark)
        .rod(-0.24, 1.2, 1.9, -0.42, 1.38, 2.55, 0.15, dark)
        .rod(0, 1.4, 0.15, 0, 2.02, 0.15, 0.1, metal);
      for (const s of [-1, 1]) {
        b.rod(s * 1.12, -1.63, -2.0, s * 1.12, -1.63, 1.7, 0.06, dark).rod(
          s * 1.12,
          -1.63,
          -2.0,
          s * 1.12,
          -1.4,
          -2.45,
          0.055,
          dark,
        );
        for (const z of [-1.1, 0.95]) b.rod(s * 1.12, -1.6, z, s * 0.6, -0.8, z, 0.05, dark);
        b.box(0.95, 0.06, 0.42, s * 0.6, 0.62, 5.6, red);
      }
      this.fin(b, 6.5, 0.7, 1.35, red);
      this.tailRotor(0.2, 0.95, 6.95, 0.95);
      R(0, 2.05, 0.15, 5.4, 3, 1, 0.3);
      this.arm(b, 1.45, 0.62, 0.1);
      b.ball(0.2, 0.55, -0.92, -1.7, dark);
      this.navs(1.05, 0.7, 7.2, -0.95);
    } else if (id === 'heron') {
      loft(hull, [
        [-4.4, -0.62, 0.05, 0.05, 0.05],
        [-4.2, -0.6, 0.48, 0.3, 0.3],
        [-3.6, -0.5, 0.86, 0.76, 0.5],
        [-2.7, -0.35, 1.14, 1.2, 0.78],
        [-1.6, -0.25, 1.26, 1.42, 0.98, 2.8],
        [0.6, -0.22, 1.28, 1.46, 1.02, 2.9],
        [2.1, -0.1, 1.2, 1.36, 0.94, 2.7],
        [3.1, 0.2, 0.86, 1.0, 0.72],
        [4.0, 0.48, 0.42, 0.5, 0.42],
        [5.0, 0.62, 0.27, 0.29, 0.29],
        [8.6, 0.86, 0.15, 0.17, 0.17],
      ]);
      loft(
        b,
        [
          [-1.9, 1.15, 0.3, 0.1, 0.2],
          [-1.4, 1.2, 0.74, 0.44, 0.3],
          [0.2, 1.22, 0.86, 0.6, 0.3],
          [1.9, 1.15, 0.76, 0.52, 0.3],
          [3.2, 1.0, 0.32, 0.26, 0.2],
        ],
        22,
        4,
      );
      this.tint(b, red);
      for (const s of [-1, 1]) {
        b.rod(s * 0.52, 1.35, 2.1, s * 0.86, 1.5, 2.85, 0.2, dark)
          .ball(0.42, s * 1.32, -0.98, 1.2, red, 0.8, 0.75, 2.2)
          .rod(s * 1.45, -1.72, 1.3, s * 1.45, -1.05, 1.2, 0.07, metal);
        b.rod(s * 1.3, -1.82, 1.3, s * 1.62, -1.82, 1.3, 0.3, dark, 0.3, 14)
          .box(1.35, 0.08, 0.55, s * 0.8, 0.76, 7.0, red)
          .box(0.07, 0.7, 0.6, s * 1.45, 0.86, 7.05, '#d5d2cb');
      }
      b.rod(-0.12, -1.9, -3.0, 0.12, -1.9, -3.0, 0.22, dark, 0.22, 12)
        .rod(0, -1.9, -3.0, 0, -0.9, -2.9, 0.07, metal)
        .rod(0, 1.7, 0.1, 0, 2.42, 0.1, 0.14, metal);
      this.fin(b, 7.9, 0.82, 1.6, red);
      this.tailRotor(0.26, 1.35, 8.55, 1.15);
      R(0, 2.48, 0.1, 6.8, 5, 1, 0.32);
      this.arm(b, 1.82, 0.95, 0.1);
      b.ball(0.24, 0.6, -1.35, -2.6, dark);
      this.navs(1.3, 0.8, 8.7, -1.3);
    } else {
      loft(hull, [
        [-7.6, -0.75, 0.05, 0.05, 0.05, 2.6],
        [-7.35, -0.7, 0.7, 0.5, 0.45, 2.6],
        [-6.6, -0.5, 1.2, 1.15, 0.85, 2.8],
        [-5.4, -0.35, 1.45, 1.6, 1.2, 3.4],
        [-3.5, -0.3, 1.5, 1.65, 1.3, 4],
        [3.6, -0.3, 1.5, 1.65, 1.3, 4],
        [5.6, 0.0, 1.45, 1.6, 1.15, 3.6],
        [7.0, 0.5, 1.1, 1.2, 0.6, 3],
        [7.7, 0.8, 0.5, 0.6, 0.2, 2.6],
      ]);
      loft(
        b,
        [
          [-6.4, 1.3, 0.3, 0.2, 0.3],
          [-5.7, 1.4, 0.75, 0.95, 0.4],
          [-4.7, 1.4, 0.8, 1.1, 0.4],
          [-3.4, 1.3, 0.4, 0.2, 0.3],
        ],
        20,
        4,
      );
      loft(
        b,
        [
          [3.0, 1.3, 0.3, 0.1, 0.3],
          [4.4, 1.4, 0.7, 1.7, 0.4],
          [5.6, 1.5, 0.85, 2.7, 0.5],
          [6.8, 1.5, 0.75, 2.6, 0.5],
          [7.9, 1.4, 0.3, 1.5, 0.4],
        ],
        20,
        4,
      );
      this.tint(b, red);
      for (const s of [-1, 1]) {
        b.rod(s * 1.35, 1.75, 4.6, s * 1.35, 1.75, 6.9, 0.48, dark, 0.4, 14)
          .rod(s * 1.35, 1.75, 4.45, s * 1.35, 1.75, 4.6, 0.36, metal, 0.48, 14)
          .box(0.75, 0.75, 7.6, s * 1.75, -1.15, 0, '#8d2430');
        for (const z of [-3.4, 3.8])
          b.rod(s * 1.4, -2.5, z, s * 1.95, -2.5, z, 0.45, dark, 0.45, 16).rod(s * 1.6, -2.5, z, s * 1.6, -1.4, z, 0.1, metal);
      }
      b.rod(0, 2.3, -5.1, 0, 3.0, -5.1, 0.2, metal).rod(0, 4.0, 6.2, 0, 4.7, 6.2, 0.2, metal);
      R(0, 3.05, -5.1, 8.2, 3, 1, 0.55);
      R(0, 4.75, 6.2, 8.2, 3, -1, 0.55);
      this.arm(b, 2.5, 1.5, 0);
      b.ball(0.32, 0.9, -1.75, -5.2, dark);
      this.navs(1.9, -1.1, 7.9, -1.7);
    }
    const hg = hull.build(),
      pane = new THREE.Mesh(hg, hullMaterial(id, true));
    pane.renderOrder = 7;
    pane.frustumCulled = false;
    this.group.add(pane);
    this.detail(b, id);
    const inner = new Builder();
    this.interior(inner, id);
    this.cabin = dress(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: '#ff9a4a', emissiveIntensity: 0 }),
      undefined,
      'cabin',
    );
    const cm = new THREE.Mesh(inner.build(), this.cabin);
    cm.frustumCulled = false;
    cm.receiveShadow = true;
    this.group.add(cm);
    const h = new THREE.Mesh(hg, hullMaterial(id, false)),
      k = new THREE.Mesh(
        b.build(),
        dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }), undefined, 'parts'),
      );
    for (const m of [h, k]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.group.rotation.order = 'YXZ';
  }
  /** Seats, crew and instruments, seen through the windows. */
  private interior(b: Builder, id: AircraftId) {
    const [zc, w, fl, rows, zr, top] =
      id === 'finch'
        ? [-1.35, 0.42, -0.82, 1, 0.55, 0.55]
        : id === 'heron'
          ? [-3.0, 0.5, -0.98, 2, -0.6, 0.6]
          : [-5.9, 0.62, -1.1, 0, 0, 0.75];
    b.box(
      w * 3.6,
      0.05,
      id === 'finch' ? 3.2 : id === 'heron' ? 5 : 3,
      0,
      fl,
      zc + (id === 'finch' ? 0.9 : id === 'heron' ? 1.7 : 0.6),
      '#2c2e33',
    );
    const seat = (x: number, z: number, c: string) =>
      b
        .box(0.46, 0.13, 0.48, x, fl + 0.36, z, c)
        .box(0.46, 0.68, 0.12, x, fl + 0.74, z + 0.26, c, 0, 0.12)
        .box(0.28, 0.2, 0.1, x, fl + 1.16, z + 0.32, c, 0, 0.12);
    for (const s of [-1, 1]) {
      const x = s * w;
      seat(x, zc, '#3b3f47');
      const y = fl + 0.42;
      b.ball(0.23, x, y + 0.42, zc + 0.05, '#c4551f', 0.95, 1.35, 0.7)
        .ball(0.145, x, y + 0.93, zc - 0.02, '#f0eee8', 1, 1.05, 1.1)
        .box(0.22, 0.09, 0.1, x, y + 0.92, zc - 0.13, '#14161a')
        .rod(x - 0.24, y + 0.6, zc, x - 0.16, y + 0.22, zc - 0.42, 0.055, '#c4551f')
        .rod(x + 0.24, y + 0.6, zc, x + 0.18, y + 0.22, zc - 0.38, 0.055, '#c4551f')
        .rod(x - 0.1, y + 0.08, zc - 0.1, x - 0.1, y - 0.1, zc - 0.62, 0.075, '#33373f')
        .rod(x + 0.1, y + 0.08, zc - 0.1, x + 0.1, y - 0.1, zc - 0.62, 0.075, '#33373f')
        .rod(x, fl, zc - 0.5, x, y + 0.18, zc - 0.42, 0.018, '#17181b');
    }
    b.box(w * 1.9, 0.26, 0.18, 0, fl + 0.6, zc - 0.72, '#1b1d21', 0, -0.25);
    for (const s of [-1, 0, 1]) b.box(0.2, 0.15, 0.02, s * w * 0.6, fl + 0.62, zc - 0.62, '#4f8f9c', 0, -0.25);
    b.box(0.22, 0.44, 0.44, 0, fl + 0.24, zc - 0.42, '#1b1d21');
    for (let r = 0; r < rows; r++)
      for (const s of rows > 1 ? [-1.5, -0.5, 0.5, 1.5] : [-1, 0, 1]) seat(s * 0.52, zr + r * 1.35, '#8c3a22');
    b.box(w * 1.1, 0.08, 0.36, 0, top - 0.02, zc - 0.1, '#1b1d21');
  }
  /** The small hardware that makes it look like a working machine. */
  private detail(b: Builder, id: AircraftId) {
    const dark = '#23262b',
      metal = '#8b9198',
      black = '#121316',
      white = '#dcd9d2';
    const aerial = (x: number, y: number, z: number, h: number) => {
      const s = new THREE.Shape();
      s.moveTo(-0.13, 0);
      s.lineTo(0.06, h);
      s.lineTo(0.15, h);
      s.lineTo(0.13, 0);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: false });
      g.rotateY(-Math.PI / 2);
      b.add(g, white, mat(x, y, z));
    };
    const grille = (x: number, y: number, z: number, w: number, h: number) => {
      b.box(0.05, h, w, x, y, z, black);
      for (let i = 0; i < 6; i++)
        b.box(0.08, 0.016, w, x, y - h / 2 + ((i + 0.5) * h) / 6, z, '#4b4f55', 0, 0, x > 0 ? 0.5 : -0.5);
      b.box(0.07, 0.03, w + 0.05, x, y + h / 2, z, dark).box(0.07, 0.03, w + 0.05, x, y - h / 2, z, dark);
    };
    if (id === 'finch') {
      for (const s of [-1, 1]) {
        grille(s * 0.56, 1.24, 0.35, 0.62, 0.22);
        b.rod(s * 1.12, -1.46, -0.72, s * 1.12, -1.46, 0.6, 0.035, metal);
        for (const z of [-0.6, 0.45]) b.rod(s * 1.12, -1.6, z, s * 1.12, -1.46, z, 0.022, metal);
        for (const z of [-1.1, 0.95]) b.ball(0.075, s * 1.12, -1.6, z, metal);
        b.box(0.06, 0.55, 0.5, s * 1.08, 0.68, 5.66, '#d5d2cb');
        b.rod(s * 0.42, 1.38, 2.5, s * 0.435, 1.39, 2.585, 0.125, black, 0.11, 12);
        b.rod(s * 0.3, -0.62, -2.68, s * 0.3, -0.62, -2.98, 0.018, metal);
      }
      b.rod(-0.56, -0.84, -1.1, 0.56, -0.84, -1.1, 0.045, dark).rod(-0.56, -0.84, 0.95, 0.56, -0.84, 0.95, 0.045, dark);
      aerial(0, 0.72, 3.1, 0.34);
      aerial(0, -0.7, 1.4, -0.3);
      b.rod(0, 0.76, 4.4, 0.02, 1.5, 4.7, 0.009, black);
      b.rod(0, 0.05, 7.1, 0, -0.75, 7.0, 0.03, metal);
      b.rod(0, 0.99, -1.18, 0, 1.36, -1.02, 0.028, dark).box(0.02, 0.2, 0.26, 0, 1.2, -1.05, metal);
      b.rod(0, 1.75, 0.15, 0, 1.83, 0.15, 0.25, metal, 0.25, 16).rod(0, 1.46, 0.15, 0, 1.62, 0.15, 0.17, dark, 0.13, 12);
      b.ball(0.13, 0.55, -0.98, -1.86, '#f4efe0', 1, 1, 0.5).rod(0.04, -0.13, -2.65, 0.3, 0.26, -2.31, 0.018, black);
      b.rod(0.09, 0.86, 2.7, 0.13, 0.95, 6.8, 0.028, metal);
    } else if (id === 'heron') {
      for (const s of [-1, 1]) {
        grille(s * 0.8, 1.3, -0.35, 0.8, 0.3);
        grille(s * 0.78, 1.3, 1.1, 0.5, 0.26);
        b.rod(s * 0.86, 1.5, 2.8, s * 0.885, 1.51, 2.9, 0.165, black, 0.15, 14).box(0.34, 0.05, 1.5, s * 1.42, -1.12, -1.2, dark);
        for (const z of [-1.8, -0.6]) b.rod(s * 1.2, -0.95, z, s * 1.42, -1.1, z, 0.03, metal);
        b.rod(s * 0.35, -0.85, -4.25, s * 0.35, -0.85, -4.6, 0.018, metal);
        b.rod(s * 1.2, 1.02, -1.9, s * 1.28, 1.02, 0.4, 0.03, dark);
      }
      aerial(0, 0.98, 4.4, 0.42);
      aerial(0.3, 1.1, -2.3, 0.26);
      aerial(0, -0.98, 2.2, -0.34);
      b.rod(0.05, 0.9, 5.4, 0.05, 1.12, 7.7, 0.012, black);
      b.rod(0, 2.1, 0.1, 0, 2.2, 0.1, 0.34, metal, 0.34, 18).rod(0, 1.72, 0.1, 0, 1.95, 0.1, 0.24, dark, 0.18, 14);
      b.ball(0.16, 0.6, -1.42, -2.8, '#f4efe0', 1, 1, 0.5)
        .rod(0.12, -0.28, -4.23, 0.46, 0.18, -3.72, 0.02, black)
        .rod(-0.46, -0.28, -4.15, -0.12, 0.24, -3.68, 0.02, black);
      b.ball(0.3, 0, -0.95, -4.05, dark, 0.8, 0.8, 0.8);
      b.rod(0.1, 1.0, 3.7, 0.16, 1.1, 8.3, 0.032, metal);
    } else {
      for (const s of [-1, 1]) {
        b.rod(s * 1.35, 1.75, 6.85, s * 1.35, 1.75, 6.98, 0.38, black, 0.36, 16);
        for (let i = 0; i < 4; i++) b.rod(s * 1.35, 1.75, 4.9 + i * 0.5, s * 1.35, 1.75, 4.94 + i * 0.5, 0.495, metal, 0.495, 16);
        grille(s * 0.82, 2.6, 5.4, 0.9, 0.7);
        grille(s * 0.76, 1.85, -4.8, 0.7, 0.4);
        b.rod(s * 0.6, -0.95, -7.3, s * 0.6, -0.95, -7.75, 0.022, metal);
        b.box(0.05, 0.05, 7.4, s * 2.13, -0.78, 0, metal);
      }
      b.box(0.7, 0.36, 8.2, 0, 1.5, -0.1, '#8d2430');
      for (let i = 0; i < 9; i++) b.box(0.74, 0.04, 0.05, 0, 1.69, -3.7 + i * 0.9, dark);
      aerial(0, 1.68, -1.6, 0.46);
      aerial(0.35, 1.45, 1.4, 0.32);
      aerial(0, -1.55, -2, -0.35);
      b.rod(0, 2.75, -5.1, 0, 2.86, -5.1, 0.45, metal, 0.45, 18).rod(0, 4.45, 6.2, 0, 4.56, 6.2, 0.45, metal, 0.45, 18);
      b.ball(0.2, 0.9, -1.85, -5.45, '#f4efe0', 1, 1, 0.5);
      b.ball(0.34, 0, -1.25, -6.9, dark);
      for (const s of [-1, 1]) b.rod(s * 0.18, -0.18, -7.38, s * 0.6, 0.52, -6.74, 0.025, black);
    }
  }
  private tint(b: Builder, c: string) {
    const k = new THREE.Color(c);
    for (let i = 0; i < b.col.length; i += 3)
      if (b.col[i] === 1) {
        b.col[i] = k.r;
        b.col[i + 1] = k.g;
        b.col[i + 2] = k.b;
      }
  }
  private fin(b: Builder, z: number, y: number, h: number, c: string) {
    const s = new THREE.Shape();
    s.moveTo(-0.55, 0);
    s.lineTo(0.35, h);
    s.lineTo(0.85, h);
    s.lineTo(0.6, 0);
    s.lineTo(0.75, -h * 0.55);
    s.lineTo(0.4, -h * 0.55);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.09,
      bevelEnabled: true,
      bevelSize: 0.03,
      bevelThickness: 0.03,
      bevelSegments: 1,
    });
    g.translate(0, 0, -0.045);
    g.rotateY(-Math.PI / 2);
    b.add(g, c, mat(0, y, z));
  }
  private arm(b: Builder, x: number, y: number, z: number) {
    b.rod(0.5, y + 0.05, z, x, y, z, 0.06, '#3a3e44')
      .rod(0.6, y - 0.32, z, x - 0.15, y - 0.05, z, 0.035, '#3a3e44')
      .rod(x - 0.24, y - 0.08, z, x + 0.08, y - 0.08, z, 0.13, '#b98f2c', 0.13, 16);
    for (const e of [-0.26, 0.1]) b.rod(x + e, y - 0.08, z, x + e + 0.035, y - 0.08, z, 0.175, '#5d6268', 0.175, 16);
    b.rod(x + 0.13, y - 0.08, z, x + 0.3, y - 0.08, z, 0.1, '#33373c', 0.09, 12).box(0.1, 0.16, 0.12, x, y - 0.24, z, '#33373c');
    this.winchY = y - 0.25;
  }
  private blade: THREE.Material = dress(new THREE.MeshStandardMaterial({ color: '#1d1f23', roughness: 0.6 }), undefined, 'blade');
  private rotor(x: number, y: number, z: number, r: number, n: number, dir: number, chord: number, tail: boolean) {
    const hub = new THREE.Group(),
      blades = new THREE.Group(),
      b = new Builder(),
      head = new Builder();
    head.rod(0, -0.12, 0, 0, 0.12, 0, tail ? 0.09 : 0.2, '#6b7178', undefined, 14);
    if (!tail) {
      head.ball(0.17, 0, 0.13, 0, '#8b9198', 1, 0.7, 1);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2,
          c = Math.cos(a),
          s = -Math.sin(a),
          k = chord / 0.3;
        head
          .box(0.62 * k, 0.07, 0.11 * k, c * 0.42 * k, 0, s * 0.42 * k, '#474c53', a)
          .box(0.13 * k, 0.09, 0.15 * k, c * 0.7 * k, 0.01, s * 0.7 * k, '#7e848b', a);
        const px = c * 0.36 * k + s * 0.14,
          pz = s * 0.36 * k - c * 0.14;
        head.rod(c * 0.21, -0.3, s * 0.21, px, 0, pz, 0.018, '#b9bec3');
      }
    }
    for (let i = 0; i < n; i++) {
      const g = new THREE.BoxGeometry(r - 0.3, tail ? 0.02 : 0.045, chord, 8, 1, 1),
        p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const q = (p.getX(k) + (r - 0.3) / 2) / r;
        if (!tail) p.setY(k, p.getY(k) + q * q * 0.18);
      }
      g.translate((r - 0.3) / 2 + 0.3, 0, 0);
      b.add(g, '#1d1f23', mat(0, 0, 0, 0, (i / n) * Math.PI * 2, 0));
      b.box(0.12, tail ? 0.025 : 0.05, chord * 1.02, 0, 0, 0, '#d8b23c');
    }
    const bm = new THREE.Mesh(b.build(), this.blade);
    bm.castShadow = !tail;
    blades.add(bm);
    const hm = new THREE.Mesh(
      head.build(),
      dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.4 }), undefined, 'head'),
    );
    hm.castShadow = !tail;
    const spin = new THREE.Group();
    spin.add(hm);
    hub.add(blades, spin);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(r, 48),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { ...U, uA: { value: 0 }, uR: { value: 0 }, uB: { value: n }, uT: { value: tail ? 1 : 0 } },
        vertexShader:
          'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          `varying vec2 vP; uniform float uA, uR, uB, uT, uNight; uniform vec3 uHorizon; void main() { float r = length(vP), a = atan(vP.y, vP.x); float st = pow(0.5 + 0.5 * cos(a * uB + uR), 7.0); float k = smoothstep(0.05, 0.16, r) * smoothstep(1.0, 0.985, r); float tip = smoothstep(0.93, 0.95, r) * smoothstep(0.985, 0.97, r); vec3 c = mix(vec3(0.03), vec3(0.65, 0.5, 0.12), tip) + uHorizon * 0.12; gl_FragColor = vec4(c, k * uA * (0.13 + 0.42 * st + tip * 0.12)); #include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`.replace(
            '); #include',
            ');\n#include',
          ),
      }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = tail ? 0 : 0.08;
    disc.renderOrder = 9;
    hub.add(disc);
    hub.position.set(x, y, z);
    if (tail) hub.rotation.z = Math.PI / 2;
    this.group.add(hub);
    this.rotors.push({ hub, disc, blades, dir, tail });
  }
  private tailRotor(x: number, y: number, z: number, r: number) {
    this.rotor(x, y, z, r, 4, 1, 0.14, true);
  }
  private navs(x: number, y: number, tail: number, belly: number) {
    const mk = (c: string, px: number, py: number, pz: number, kind: number, s: number) => {
      const q = glowSprite(c, s);
      q.position.set(px, py, pz);
      this.group.add(q);
      this.lights.push({ s: q, kind });
    };
    mk('#ff2a22', -x - 0.1, y, 0.6, 0, 0.7);
    mk('#2cff5c', x + 0.1, y, 0.6, 0, 0.7);
    mk('#ffffff', 0, y + 0.3, tail, 1, 1);
    mk('#ff3a28', 0, belly - 0.25, 0.8, 2, 1.5);
  }
  update(dt: number, t: number, rotor: number, night: number) {
    if (this.cabin) this.cabin.emissiveIntensity = night * 0.05;
    this.spin += rotor * 34 * dt;
    const vis = Math.min(1, Math.max(0, (rotor - 0.35) * 2.2));
    for (const r of this.rotors) {
      r.blades.rotation.y = r.blades.parent!.children[1].rotation.y = this.spin * r.dir * (r.tail ? 2.3 : 1);
      const u = (r.disc.material as THREE.ShaderMaterial).uniforms;
      u.uA.value = vis;
      u.uR.value = this.spin * r.dir * 0.37;
      r.blades.visible = vis < 0.93;
    }
    for (const l of this.lights) {
      const on = l.kind === 0 ? 0.55 : l.kind === 1 ? (t % 1.4 < 0.08 ? 1 : 0.08) : t % 1.1 < 0.1 ? 1 : 0.02;
      (l.s.material as THREE.SpriteMaterial).opacity = on * (0.35 + 0.65 * night);
    }
  }
}
let gt: THREE.CanvasTexture | null = null;
export function glowTexture() {
  if (gt) return gt;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!,
    g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.16, 'rgba(255,255,255,.72)');
  g.addColorStop(0.45, 'rgba(255,255,255,.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return (gt = new THREE.CanvasTexture(c));
}
export function glowSprite(color: string, size: number) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      color,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    }),
  );
  s.scale.setScalar(size);
  s.renderOrder = 10;
  return s;
}
