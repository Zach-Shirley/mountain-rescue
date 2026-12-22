import * as THREE from 'three';
import { HALF, LAKE, SITES } from '../sim/layout.ts';
import { hypot2, rng } from '../sim/math.ts';
import type { World } from '../sim/world.ts';
import { Builder, mat } from './geo.ts';
import { dress } from './shared.ts';

/** `tiny` is for trees past `TINY` metres, about a dozen pixels tall. */
const TINY = 1000;
function conifer(near: boolean, tiny = false): THREE.BufferGeometry {
  const b = new Builder(),
    layers = near ? 8 : tiny ? 2 : 3,
    seg = near ? 10 : tiny ? 5 : 6;
  if (near) b.rod(0, 0, 0, 0, 0.3, 0, 0.026, '#3b2c20', 0.018, 5);
  for (let i = 0; i < layers; i++) {
    const t = i / layers,
      y0 = near ? 0.08 + t * 0.78 : 0.07 + t * (tiny ? 0.64 : 0.72),
      hgt = near ? 0.24 * (1 - t * 0.35) : (tiny ? 0.56 : 0.42) - t * 0.03,
      r = near ? 0.17 * (1 - t * 0.85) + 0.01 : 0.155 * (1 - t * 0.8);
    const g = new THREE.ConeGeometry(r, hgt, seg, 1, true);
    g.rotateY(i * 1.1);
    const p = g.attributes.position;
    if (near)
      for (let k = 0; k < p.count; k++)
        if (p.getY(k) < 0) {
          const o = k % 2 ? 1.16 : 0.8;
          p.setXYZ(k, p.getX(k) * o, p.getY(k) - (k % 2 ? 0.03 : 0), p.getZ(k) * o);
        }
    g.computeVertexNormals();
    b.add(g, '#ffffff', mat(0, y0 + hgt / 2, 0), (x, y, z) => {
      const e = Math.hypot(x, z) / Math.max(0.02, r);
      return 0.45 + 0.55 * Math.min(1, e) * (0.7 + (0.3 * (y - y0)) / hgt) + t * 0.12;
    });
  }
  return b.build();
}
/** A close-up spruce: whorls of drooping branches cut out of a painted needle pattern. */
function spruce(): THREE.BufferGeometry {
  const pos: number[] = [],
    nor: number[] = [],
    col: number[] = [],
    uv: number[] = [],
    r = rng(77);
  const v = (p: THREE.Vector3, n: THREE.Vector3, k: number, a: number, b: number) => {
    pos.push(p.x, p.y, p.z);
    nor.push(n.x, n.y, n.z);
    col.push(k, k, k);
    uv.push(a, b);
  };
  const trunk = new THREE.CylinderGeometry(0.003, 0.021, 0.98, 6, 1, true).toNonIndexed();
  trunk.translate(0, 0.49, 0);
  {
    const p = trunk.attributes.position,
      n = trunk.attributes.normal;
    for (let i = 0; i < p.count; i++)
      v(new THREE.Vector3().fromBufferAttribute(p, i), new THREE.Vector3().fromBufferAttribute(n, i), 0.6, -1, -1);
  }
  const W = 23;
  for (let w = 0; w < W; w++) {
    const t = w / (W - 1),
      y = 0.09 + 0.87 * t ** 0.93,
      n = Math.round(7 - 3 * t),
      L0 = 0.19 * (1 - t) ** 0.85 + 0.022;
    for (let k = 0; k < n; k++) {
      const a = ((k + r() * 0.5) / n) * 6.283 + w * 1.9,
        L = L0 * (0.82 + r() * 0.34),
        drop = 0.28 + 0.36 * (1 - t) + r() * 0.2,
        wd = L * 0.44 + 0.008,
        c = Math.cos(a),
        q = Math.sin(a),
        yy = y + (r() - 0.5) * 0.034,
        k0 = 0.5 + 0.28 * t;
      const at = (u: number, side: number) => {
        const x = L * u;
        return new THREE.Vector3(
          c * x - q * wd * side,
          yy + 0.02 * u - drop * L * u ** 1.6 * 1.25 + (u > 0.6 ? (u - 0.6) * L * 0.25 : 0) - Math.abs(side) * wd * 0.55,
          q * x + c * wd * side,
        );
      };
      const nn = (u: number, side: number) =>
        new THREE.Vector3(c * (0.35 + u * 0.6) - q * side * 0.55, 0.75, q * (0.35 + u * 0.6) + c * side * 0.55).normalize();
      for (const sd of [-1, 1])
        for (const [u0, u1] of [
          [0, 0.52],
          [0.52, 1],
        ]) {
          const P: [number, number][] =
            sd > 0
              ? [
                  [u0, 0],
                  [u1, 0],
                  [u1, 1],
                  [u0, 0],
                  [u1, 1],
                  [u0, 1],
                ]
              : [
                  [u0, 0],
                  [u1, -1],
                  [u1, 0],
                  [u0, 0],
                  [u0, -1],
                  [u1, -1],
                ];
          for (const [u, d] of P) v(at(u, d), nn(u, d), k0 + 0.42 * u, 0.5 + d * 0.5, u);
        }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function needles(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const x = c.getContext('2d')!,
    r = rng(12);
  x.fillStyle = '#000';
  x.fillRect(0, 0, 128, 256);
  x.lineCap = 'round';
  const twig = (ax: number, ay: number, bx: number, by: number, w: number) => {
    const L = Math.hypot(bx - ax, by - ay),
      dx = (bx - ax) / L,
      dy = (by - ay) / L;
    x.strokeStyle = '#999';
    x.lineWidth = w;
    x.beginPath();
    x.moveTo(ax, ay);
    x.lineTo(bx, by);
    x.stroke();
    for (let q = 2; q < L; q += 2.2)
      for (const s of [-1, 1]) {
        const px = ax + dx * q,
          py = ay + dy * q,
          l = (4.6 + r() * 3) * Math.min(1, (L - q) / 14 + 0.45),
          g = 150 + Math.floor(r() * 105);
        x.strokeStyle = `rgb(${g},${g},${g})`;
        x.lineWidth = 1.7;
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(px + (dx * 0.75 - dy * s * 0.75) * l, py + (dy * 0.75 + dx * s * 0.75) * l);
        x.stroke();
      }
  };
  for (let y = 236; y > 22; y -= 21)
    for (const s of [-1, 1]) {
      const f = 1 - (256 - y) / 256,
        l = 58 * Math.min(1, 0.32 + f * 0.95) * (0.8 + r() * 0.25);
      twig(64, y + (s > 0 ? 7 : 0), 64 + s * l * 0.84, y - l * 0.62 + (s > 0 ? 7 : 0), 2.4);
    }
  twig(64, 254, 64, 8, 4);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}
const TREE_CHUNK = 256,
  HERO_MAX = 1000;
export class Forest {
  group = new THREE.Group();
  far = 2300;
  nearD = 300;
  /** Trees closer than this are drawn branch by branch. */ heroR = 150;
  private hero!: THREE.Mesh;
  private uHero = { value: new THREE.Vector4(0, 0, 0, 0) };
  private at = new THREE.Vector3(1e9, 0, 0);
  /** Every tree near enough for branches; only those in view are drawn. */ private close: number[] = [];
  private view = new THREE.Frustum();
  private viewM = new THREE.Matrix4();
  private ball = new THREE.Sphere();
  private lastR = -1;
  private vari!: Float32Array;
  private w: World;
  private chunks: { x: number; y: number; z: number; near: THREE.Mesh; far: THREE.Mesh; tiny: THREE.Mesh }[] = [];
  constructor(w: World) {
    this.w = w;
    this.vari = new Float32Array(w.treeCount * 2);
    const tex = needles(),
      uHero = this.uHero;
    const lists = new Map<number, number[]>();
    for (let i = 0; i < w.treeCount; i++) {
      const k = Math.floor((w.treeZ[i] + HALF) / TREE_CHUNK) * 64 + Math.floor((w.treeX[i] + HALF) / TREE_CHUNK);
      let l = lists.get(k);
      if (!l) lists.set(k, (l = []));
      l.push(i);
    }
    const mk = (key: string) =>
      dress(
        new THREE.MeshLambertMaterial({ vertexColors: true, side: key === 'far' ? THREE.FrontSide : THREE.DoubleSide }),
        (s) => {
          s.uniforms.uHero = uHero;
          s.uniforms.uNeedle = { value: tex };
          s.vertexShader = s.vertexShader
            .replace(
              '#include <common>',
              '#include <common>\nattribute vec4 aTree; attribute vec2 aVar; uniform float uTime; uniform vec4 uHeli, uHero; varying vec2 vLeaf; uniform vec2 uWind; varying vec3 vTree; varying float vUp;',
            )
            .replace(
              '#include <beginnormal_vertex>',
              'float cr = cos(aVar.x), sr = sin(aVar.x); vec3 objectNormal = vec3(normal.x * cr - normal.z * sr, normal.y, normal.x * sr + normal.z * cr);',
            )
            .replace(
              '#include <begin_vertex>',
              `vec3 tp = vec3(position.x * cr - position.z * sr, position.y, position.x * sr + position.z * cr); vec3 transformed = tp * aTree.w * vec3(aVar.y, 1.0, aVar.y) + aTree.xyz;
          float bend = position.y * position.y; vec2 away = aTree.xz - uHeli.xz; float hd = length(away), wash = uHeli.w * smoothstep(34.0, 6.0, hd); transformed.xz += bend * (uWind * 0.05 * (1.0 + 0.5 * sin(uTime * 1.7 + aTree.x * 0.13)) + (away / max(hd, 1.0)) * wash * (1.6 + 0.7 * sin(uTime * 14.0 + aTree.z)));
          vTree = vec3(aTree.y, aVar.x, position.y); vUp = normal.y; ${key === 'hero' ? 'vLeaf = uv;' : `vLeaf = vec2(atan(position.x, position.z) * 0.32 + aVar.x, position.y * 1.4 + aVar.x); ${key === 'near' ? 'if (distance(aTree.xz, uHero.xy) < uHero.z) transformed = vec3(0.0, -9999.0, 0.0);' : ''}`}`,
            );
          if (key === 'hero')
            s.fragmentShader = s.fragmentShader.replace(
              '#include <normal_fragment_begin>',
              'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;',
            );
          s.fragmentShader = s.fragmentShader
            .replace(
              '#include <common>',
              '#include <common>\nvarying vec3 vTree; varying vec2 vLeaf; varying float vUp; uniform float uSnowLine; uniform sampler2D uNeedle, uNoise;',
            )
            .replace(
              '#include <color_fragment>',
              `float v = fract(vTree.y * 7.31); vec3 leaf = mix(vec3(0.026, 0.06, 0.03), vec3(0.075, 0.105, 0.036), v); leaf = mix(leaf, vec3(0.16, 0.1, 0.03), step(0.955, fract(vTree.y * 3.77)) * 0.55); diffuseColor.rgb = leaf * vColor.rgb * 1.25; ${key === 'hero' ? 'float bark = step(vLeaf.x, -0.5), nd = texture2D(uNeedle, vLeaf).r; if (bark < 0.5) { float md = length(fwidth(vLeaf)) * 90.0; if (nd * (1.0 + md * 0.3) < 0.36) discard; diffuseColor.rgb *= 0.62 + 0.62 * nd; } else diffuseColor.rgb = vec3(0.05, 0.034, 0.024);' : 'diffuseColor.rgb *= 0.5 + 1.0 * texture2D(uNoise, vLeaf * 1.6).r;'}
          float sn = smoothstep(-260.0, 60.0, vTree.x - uSnowLine + v * 120.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.85, 0.92) * (0.45 + 0.55 * vColor.rgb), sn * ${key === 'hero' ? '(1.0 - bark) * 0.88 * smoothstep(0.62, 0.92, vColor.r + (fract(vTree.y * 5.1 + vTree.z * 23.0) - 0.5) * 0.25) * smoothstep(0.45, 0.8, nd)' : '0.62 * smoothstep(0.55, 0.9, vColor.r)'});`,
            );
        },
        'tree' + key,
      );
    const gN = conifer(true),
      gF = conifer(false),
      gT = conifer(false, true),
      mN = mk('near'),
      mF = mk('far'),
      r = rng(5);
    for (const [k, l] of lists) {
      const cx = ((k % 64) + 0.5) * TREE_CHUNK - HALF,
        cz = (Math.floor(k / 64) + 0.5) * TREE_CHUNK - HALF;
      let cy = 0;
      const a = new Float32Array(l.length * 4),
        v = new Float32Array(l.length * 2);
      l.forEach((i, n) => {
        a.set([w.treeX[i], w.treeY[i], w.treeZ[i], w.treeH[i]], n * 4);
        v.set([r() * 6.28, 0.85 + r() * 0.45], n * 2);
        this.vari.set(v.subarray(n * 2, n * 2 + 2), i * 2);
        cy += w.treeY[i];
      });
      cy /= l.length;
      const aT = new THREE.InstancedBufferAttribute(a, 4),
        aV = new THREE.InstancedBufferAttribute(v, 2);
      const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
        const q = new THREE.InstancedBufferGeometry();
        for (const n of ['position', 'normal', 'color']) q.setAttribute(n, g.attributes[n]);
        q.setAttribute('aTree', aT);
        q.setAttribute('aVar', aV);
        q.instanceCount = l.length;
        q.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy + 8, cz), 260);
        const o = new THREE.Mesh(q, m);
        o.visible = false;
        o.matrixAutoUpdate = false;
        this.group.add(o);
        return o;
      };
      const n = mesh(gN, mN),
        f = mesh(gF, mF),
        t = mesh(gT, mF);
      this.chunks.push({ x: cx, y: cy, z: cz, near: n, far: f, tiny: t });
    }
    const hq = new THREE.InstancedBufferGeometry(),
      hg = spruce();
    for (const n of ['position', 'normal', 'color', 'uv']) hq.setAttribute(n, hg.attributes[n]);
    for (const [n, k] of [
      ['aTree', 4],
      ['aVar', 2],
    ] as const) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(HERO_MAX * k), k);
      a.setUsage(THREE.DynamicDrawUsage);
      hq.setAttribute(n, a);
    }
    hq.instanceCount = 0;
    this.hero = new THREE.Mesh(hq, mk('hero'));
    this.hero.frustumCulled = false;
    this.hero.matrixAutoUpdate = false;
    this.group.add(this.hero);
  }
  /** Refills the close-up trees when the camera has moved. */
  private near(p: THREE.Vector3) {
    if (Math.hypot(p.x - this.at.x, p.z - this.at.z) < 8 && this.lastR === this.heroR) return;
    this.at.copy(p);
    this.lastR = this.heroR;
    const w = this.w,
      L = this.close;
    let R = p.y - w.terrain.height(p.x, p.z) > this.heroR * 1.6 ? 0 : this.heroR,
      n = 0;
    for (let tries = 0; tries < 6 && R > 0; tries++) {
      n = 0;
      w.forTrees(p.x, p.z, R, (i) => {
        L[n++] = i;
      });
      if (n <= HERO_MAX) break;
      R *= 0.82;
    }
    L.length = R > 0 ? Math.min(n, HERO_MAX) : 0;
    this.uHero.value.set(p.x, p.z, R, 0);
  }
  private pick(cam: THREE.Camera) {
    const w = this.w,
      g = this.hero.geometry as THREE.InstancedBufferGeometry,
      a = g.attributes.aTree as THREE.InstancedBufferAttribute,
      v = g.attributes.aVar as THREE.InstancedBufferAttribute,
      b = this.ball;
    this.view.setFromProjectionMatrix(this.viewM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let n = 0;
    for (const i of this.close) {
      const h = w.treeH[i];
      b.center.set(w.treeX[i], w.treeY[i] + h * 0.5, w.treeZ[i]);
      b.radius = h * 0.62 + 1;
      if (!this.view.intersectsSphere(b)) continue;
      a.setXYZW(n, w.treeX[i], w.treeY[i], w.treeZ[i], h);
      v.setXY(n++, this.vari[i * 2], this.vari[i * 2 + 1]);
    }
    g.instanceCount = n;
    this.hero.visible = n > 0;
    for (const q of [a, v]) {
      q.clearUpdateRanges();
      q.addUpdateRange(0, n * q.itemSize);
      q.needsUpdate = n > 0;
    }
  }
  update(cam: THREE.Camera) {
    const p = cam.position;
    this.near(p);
    this.pick(cam);
    for (const c of this.chunks) {
      const h = TREE_CHUNK / 2,
        d = Math.hypot(
          Math.max(0, Math.abs(c.x - p.x) - h),
          Math.max(0, Math.abs(c.y - p.y) - 40),
          Math.max(0, Math.abs(c.z - p.z) - h),
        ),
        near = d < this.nearD * 0.7;
      c.near.visible = near;
      c.far.visible = !near && d < Math.min(this.far, TINY);
      c.tiny.visible = d >= TINY && d < this.far;
    }
  }
}

/** Triangles smaller than this many square metres are trim: frames, sills, posts. They are left out past `TRIM_FAR` metres, where they cover less than a pixel or so. */
const TRIM = 0.4,
  TRIM_FAR = 420,
  AREA = 256;
/** Cuts one big mesh into pieces by area, so only the pieces in view are drawn. `big` keeps only the larger triangles. */
function byArea(g: THREE.BufferGeometry, big = false, size = AREA): Map<number, THREE.BufferGeometry> {
  const P = g.attributes.position.array,
    cells = new Map<number, number[]>();
  for (let t = 0; t < P.length; t += 9) {
    if (big) {
      const ax = P[t + 3] - P[t],
        ay = P[t + 4] - P[t + 1],
        az = P[t + 5] - P[t + 2],
        bx = P[t + 6] - P[t],
        by = P[t + 7] - P[t + 1],
        bz = P[t + 8] - P[t + 2];
      if (Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) < TRIM * 2) continue;
    }
    const x = Math.floor((P[t] + P[t + 3] + P[t + 6]) / 3 / size),
      z = Math.floor((P[t + 2] + P[t + 5] + P[t + 8]) / 3 / size),
      k = x * 4096 + z;
    let l = cells.get(k);
    if (!l) cells.set(k, (l = []));
    l.push(t / 3);
  }
  const out = new Map<number, THREE.BufferGeometry>();
  for (const [k, l] of cells) {
    const o = new THREE.BufferGeometry();
    for (const [n, q] of Object.entries(g.attributes)) {
      const s = q.itemSize,
        src = q.array,
        a = new Float32Array(l.length * 3 * s);
      l.forEach((v, i) => {
        for (let j = 0; j < 3 * s; j++) a[i * 3 * s + j] = src[v * s + j];
      });
      o.setAttribute(n, new THREE.BufferAttribute(a, s));
    }
    o.computeBoundingSphere();
    out.set(k, o);
  }
  return out;
}

export function makeBuildings(w: World): { group: THREE.Group; cabins: THREE.Group[]; update: (p: THREE.Vector3) => void } {
  const group = new THREE.Group(),
    b = new Builder(),
    glow = new Builder();
  const T = w.terrain;
  const gable = (hx: number, hy: number, hz: number, rise: number, over: number) => {
    const s = new THREE.Shape();
    s.moveTo(-hx - over, 0);
    s.lineTo(0, rise);
    s.lineTo(hx + over, 0);
    s.lineTo(hx + over, -0.25);
    s.lineTo(0, rise - 0.32);
    s.lineTo(-hx - over, -0.25);
    const g = new THREE.ExtrudeGeometry(s, { depth: hz * 2 + over * 2, bevelEnabled: false });
    g.translate(0, hy, -hz - over);
    return g;
  };
  const prism = (hx: number, hy: number, hz: number, rise: number) => {
    const s = new THREE.Shape();
    s.moveTo(-hx, 0);
    s.lineTo(0, rise);
    s.lineTo(hx, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: hz * 2, bevelEnabled: false });
    g.translate(0, hy, -hz);
    return g;
  };
  const walls = ['#d9d0c0', '#c9b79c', '#b9a58a', '#e2dccf', '#8d6f55', '#a58d74'],
    roofs = ['#5a3029', '#49403c', '#6b3b30', '#3e4247'];
  for (const q of w.boxes) {
    const M = mat(q.x, q.y, q.z, 0, q.yaw),
      at = (g: THREE.BufferGeometry, c: string) => b.add(g, c, M),
      bx = (hx: number, hy: number, hz: number, x: number, y: number, z: number, c: string) => {
        const g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
        g.translate(x, y, z);
        at(g, c);
      },
      win = (hx: number, hy: number, hz: number, x: number, y: number, z: number) => {
        const g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
        g.translate(x, y, z);
        glow.add(g, '#ffffff', M);
      };
    const k = q.kind,
      { hx, hy, hz } = q;
    // A window: frame, sill, crossbar and, on homes, shutters. `ax` is the wall's outward axis.
    const pane = (
      ax: 0 | 2,
      s: number,
      wall: number,
      y: number,
      along: number,
      w: number,
      h: number,
      frame = '#e9e4d8',
      shut = '',
    ) => {
      const e = (d: number, o: number, hw: number, yy: number, hh: number, al: number, c: string, kd = 0) => {
        b.kind = kd;
        ax === 0 ? bx(d, hh, hw, s * (wall + o), yy, al, c) : bx(hw, hh, d, al, yy, s * (wall + o), c);
        b.kind = 0;
      };
      ax === 0 ? win(0.04, h, w, s * (wall + 0.02), y, along) : win(w, h, 0.04, along, y, s * (wall + 0.02));
      e(0.05, 0.05, w + 0.1, y + h + 0.05, 0.06, along, frame);
      e(0.1, 0.07, w + 0.16, y - h - 0.06, 0.06, along, frame);
      for (const q of [-1, 1]) e(0.05, 0.05, 0.06, y, h, along + q * (w + 0.04), frame);
      e(0.035, 0.05, 0.03, y, h, along, frame);
      e(0.035, 0.05, w, y + h * 0.25, 0.025, along, frame);
      if (shut) for (const q of [-1, 1]) e(0.04, 0.05, w * 0.48, y, h + 0.05, along + q * (w * 1.5 + 0.16), shut, 1);
    };
    if (k === 'house' || k === 'barn' || k === 'hut') {
      const hut = k === 'hut',
        barn = k === 'barn',
        wall = barn ? '#6e4a34' : hut ? '#7a5238' : walls[Math.floor(q.tint * 5.99)],
        roof = roofs[Math.floor(q.tint * 37) % 4],
        wood = ['#7d5637', '#6a4730', '#8a6544', '#5d4232'][Math.floor(q.tint * 91) % 4],
        shut = ['#3f5a45', '#6d2a2c', '#3c4f63', '#5b4634'][Math.floor(q.tint * 53) % 4],
        split = barn || hut ? -hy : -hy * 0.02,
        front = q.tint > 0.5 ? 1 : -1;
      b.kind = 4;
      bx(hx + 0.12, hut ? 1 : 0.7, hz + 0.12, 0, -hy - 0.4, 0, '#7a746c');
      if (!barn && !hut) {
        b.kind = 3;
        bx(hx, (split + hy) / 2 + 0.3, hz, 0, (split - hy) / 2 - 0.3, 0, wall);
      }
      b.kind = 1;
      const top = hy - 0.6;
      bx(
        hx + (barn || hut ? 0 : 0.09),
        (top - split) / 2,
        hz + (barn || hut ? 0 : 0.09),
        0,
        (top + split) / 2,
        0,
        barn || hut ? wall : wood,
      );
      at(prism(hx, hy - 0.62, hz - 0.02 + (barn || hut ? 0 : 0.09), hx * 0.82), barn || hut ? wall : wood);
      b.kind = 2;
      at(gable(hx, hy - 0.5, hz, hx * 0.85, 0.95), roof);
      b.kind = 0;
      const rise = hx * 0.85,
        pitch = Math.atan2(rise, hx + 0.95),
        run = Math.hypot(rise, hx + 0.95);
      for (const e of [-1, 1]) {
        for (const s of [-1, 1]) {
          const g = new THREE.BoxGeometry(run, 0.3, 0.09);
          g.rotateZ(-s * pitch);
          g.translate((s * (hx + 0.95)) / 2, hy - 0.5 + rise / 2 - 0.08, e * (hz + 0.99));
          at(g, barn ? '#4a3324' : '#e4ddd0');
        }
      }
      bx(0.16, 0.09, hz + 1, 0, hy - 0.5 + rise + 0.03, 0, '#39302c');
      for (const s of [-1, 1]) {
        const g = new THREE.CylinderGeometry(0.09, 0.09, hz * 2 + 1.8, 6);
        g.rotateX(Math.PI / 2);
        g.translate(s * (hx + 1), hy - 0.62, 0);
        at(g, '#5d6165');
        const d = new THREE.CylinderGeometry(0.06, 0.06, hy * 2, 5);
        d.translate(s * (hx + 0.12), -0.6, hz - 0.3);
        at(d, '#5d6165');
      }
      if (barn) {
        for (const s of [-1, 1]) {
          b.kind = 1;
          bx(hx * 0.42, hy * 0.62, 0.06, 0, -hy * 0.38, s * (hz + 0.05), '#4a3022');
          b.kind = 0;
          bx(hx * 0.46, 0.09, 0.09, 0, hy * 0.28, s * (hz + 0.08), '#d9cfbc');
          bx(0.06, hy * 0.62, 0.09, 0, -hy * 0.38, s * (hz + 0.08), '#d9cfbc');
          pane(2, s, hz, hy * 0.62, 0, 0.5, 0.45, '#d9cfbc');
        }
      } else {
        const c = hx * 0.45,
          ct = hy + hx * 0.62;
        b.kind = 4;
        bx(0.42, 1.35, 0.42, c, ct, hz * 0.4, '#8b7a70');
        b.kind = 0;
        bx(0.54, 0.1, 0.54, c, ct + 1.35, hz * 0.4, '#5a5049');
        for (const p of [-1, 1]) bx(0.12, 0.2, 0.12, c + p * 0.18, ct + 1.6, hz * 0.4, '#8a4a36');
        const n = hz > 6 ? 2 : 1,
          lo = (split - hy) / 2 - 0.1,
          hi = (top + split) / 2 + 0.1;
        for (const s of [-1, 1])
          for (let i = -n; i <= n; i++) {
            const z = i * hz * (n > 1 ? 0.38 : 0.58);
            if (hut) pane(0, s, hx, 0.3, z, 0.5, 0.6, '#e9e4d8', shut);
            else {
              pane(0, s, hx, lo, z, 0.42, 0.52, '#e9e4d8', shut);
              pane(0, s, hx + 0.09, hi, z, 0.4, 0.46, '#e9e4d8');
            }
          }
        for (const s of [-1, 1])
          for (const i of [-1, 1]) {
            if (!hut || i > 0) pane(2, s, hz, hut ? 0.3 : lo, i * hx * 0.5, 0.42, 0.52, '#e9e4d8', shut);
            if (!hut) pane(2, s, hz + 0.09, hi, i * hx * 0.5, 0.42, 0.5);
          }
        pane(2, 1, hz + (hut ? 0 : 0.09), top + rise * 0.3, 0, 0.4, 0.42);
        pane(2, -1, hz + (hut ? 0 : 0.09), top + rise * 0.3, 0, 0.4, 0.42);
        const f = front,
          dz = f * (hz + 0.06);
        b.kind = 1;
        bx(0.5, 1.02, 0.07, 0, -hy + 1.05, dz, '#4d3425');
        b.kind = 0;
        bx(0.62, 0.08, 0.12, 0, -hy + 2.12, dz, '#e9e4d8');
        for (const p of [-1, 1]) bx(0.07, 1.05, 0.1, p * 0.57, -hy + 1.05, dz, '#e9e4d8');
        b.kind = 4;
        bx(1, 0.12, 0.6, 0, -hy + 0.02, f * (hz + 0.6), '#8a847b');
        b.kind = 0;
        if (!hut) {
          const by = split - 0.05,
            bz = f * (hz + 0.75);
          b.kind = 1;
          bx(hx * 0.92, 0.09, 0.72, 0, by, bz, wood);
          b.kind = 0;
          bx(hx * 0.92, 0.06, 0.05, 0, by + 0.98, f * (hz + 1.42), '#5a3d29');
          for (let i = -8; i <= 8; i++) bx(0.05, 0.46, 0.035, i * hx * 0.114, by + 0.5, f * (hz + 1.42), '#6f4c33');
          for (const p of [-1, 1]) {
            bx(0.05, 0.06, 0.7, p * hx * 0.92, by + 0.98, bz, '#5a3d29');
            bx(0.07, 1.25, 0.07, p * hx * 0.88, by - 1.2, f * (hz + 1.36), '#5a3d29');
          }
          if ((q.tint * 7) % 1 > 0.35)
            for (const p of [-0.55, 0, 0.55]) {
              bx(hx * 0.2, 0.11, 0.13, p * hx, by + 0.86, f * (hz + 1.55), '#5a3d29');
              for (let m = -3; m <= 3; m++)
                b.add(
                  new THREE.IcosahedronGeometry(0.15, 0),
                  ['#b5323a', '#c95f6e', '#4b6b35'][(m + 3) % 3],
                  new THREE.Matrix4().multiplyMatrices(M, mat(p * hx + m * hx * 0.058, by + 1.03, f * (hz + 1.55))),
                );
            }
        }
      }
      if (hut) {
        b.kind = 1;
        bx(3.4, 0.15, hz, hx + 3, -hy + 0.4, 0, '#8a6a4a');
        b.kind = 0;
        for (let i = -5; i <= 5; i++) bx(0.05, 0.5, 0.05, hx + 6.3, -hy + 1, i * hz * 0.195, '#6f4c33');
        bx(0.06, 0.06, hz, hx + 6.3, -hy + 1.5, 0, '#5a3d29');
        for (const p of [-1, 1]) {
          bx(0.9, 0.05, 0.35, hx + 3, -hy + 1.2, p * hz * 0.45, '#a98155');
          for (const d of [-1, 1]) bx(0.9, 0.04, 0.14, hx + 3, -hy + 0.95, p * hz * 0.45 + d * 0.62, '#a98155');
        }
        bx(0.05, 3, 0.05, hx + 5.9, -hy + 3, hz * 0.9, '#d5d2cb');
        bx(0.02, 0.4, 0.7, hx + 5.9, -hy + 5.5, hz * 0.9 - 0.72, '#b3202c');
      }
    } else if (k === 'church') {
      b.kind = 3;
      bx(hx, hy, hz, 0, -0.5, 0, '#ddd8cc');
      b.kind = 4;
      bx(hx + 0.15, 0.7, hz + 0.15, 0, -hy - 0.2, 0, '#7a746c');
      b.kind = 0;
      {
        b.kind = 1;
        bx(0.9, 1.5, 0.08, 0, -hy + 1.1, hz + 0.06, '#4d3425');
        b.kind = 0;
        const g = new THREE.TorusGeometry(0.9, 0.13, 6, 16, Math.PI);
        g.translate(0, -hy + 2.6, hz + 0.08);
        at(g, '#8b7a70');
        for (const s of [-1, 1]) {
          const c = new THREE.CylinderGeometry(0.95, 0.95, 0.12, 20);
          c.rotateZ(Math.PI / 2);
          c.translate(s * 2.42, 9.6, -hz - 1.6);
          at(c, '#2e2f33');
          bx(0.05, 0.62, 0.05, s * 2.52, 10, -hz - 1.6, '#e0c06a');
          bx(0.05, 0.05, 0.4, s * 2.52, 9.6, -hz - 1.3, '#e0c06a');
          bx(0.06, 0.8, 0.7, s * 2.4, 12, -hz - 1.6, '#2a2724');
        }
        bx(0.05, 0.9, 0.05, 0, 22.4, -hz - 1.6, '#e0c06a');
        bx(0.4, 0.05, 0.05, 0, 22.7, -hz - 1.6, '#e0c06a');
      }
      b.kind = 3;
      at(prism(hx, hy - 0.5, hz - 0.02, hx), '#ddd8cc');
      b.kind = 2;
      at(gable(hx, hy - 0.4, hz, hx * 1.05, 0.6), '#3e4247');
      b.kind = 3;
      bx(2.4, 9, 2.4, 0, 4, -hz - 1.6, '#d2ccbe');
      b.kind = 0;
      bx(2.6, 0.18, 2.6, 0, 7.8, -hz - 1.6, '#b7b0a2');
      b.kind = 2;
      const g = new THREE.ConeGeometry(3.4, 9, 4);
      g.rotateY(Math.PI / 4);
      g.translate(0, 17.4, -hz - 1.6);
      at(g, '#3b4a44');
      b.kind = 0;
      for (const s of [-1, 1])
        for (let i = -1; i <= 1; i++) {
          win(0.05, 1.6, 0.6, s * (hx + 0.03), 0, i * 5.5);
          for (const d of [-1, 1]) bx(0.07, 1.7, 0.08, s * (hx + 0.06), 0, i * 5.5 + d * 0.66, '#8b857a');
          bx(0.07, 0.08, 0.7, s * (hx + 0.06), 1.68, i * 5.5, '#8b857a');
          bx(0.12, 0.08, 0.76, s * (hx + 0.08), -1.68, i * 5.5, '#8b857a');
          bx(0.06, 1.6, 0.03, s * (hx + 0.06), 0, i * 5.5, '#4a4640');
          for (const e of [-1, 1]) bx(0.45, 2.2, 0.3, s * (hx + 0.3), -2.2, i * 5.5 + e * 2.7, '#cdc7b9');
        }
    } else if (k === 'hospital') {
      b.kind = 3;
      bx(hx, hy, hz, 0, -0.5, 0, '#e4e2dc');
      b.kind = 0;
      for (let f = 0; f < 4; f++) bx(hx + 0.09, 0.09, hz + 0.09, 0, -hy + 1.1 + f * 3.1, 0, '#a9adb0');
      bx(1.6, 0.14, 3.2, hx + 1.6, -hy + 2.9, -2, '#b3202c');
      for (const p of [-1, 1]) bx(0.09, 1.5, 0.09, hx + 3, -hy + 1.4, -2 + p * 2.9, '#8d9296');
      win(0.06, 1.2, 1.9, hx + 0.05, -hy + 1.4, -2);
      for (const [x, z] of [
        [4, -12],
        [7, 10],
        [-6, -14],
      ]) {
        b.kind = 5;
        bx(1.3, 0.8, 1.7, x, hy + 1.0, z, '#9aa0a4');
        b.kind = 0;
        const g = new THREE.CylinderGeometry(0.75, 0.75, 0.16, 14);
        g.translate(x, hy + 1.88, z);
        at(g, '#4b5054');
      }
      bx(hx + 0.4, 0.35, 0.12, 0, hy + 0.6, hz + 0.35, '#c9c8c4');
      bx(hx + 0.4, 0.35, 0.12, 0, hy + 0.6, -hz - 0.35, '#c9c8c4');
      for (const p of [-1, 1]) bx(0.12, 0.35, hz + 0.4, p * (hx + 0.35), hy + 0.6, 0, '#c9c8c4');
      bx(hx + 0.5, 0.5, hz + 0.5, 0, hy - 0.2, 0, '#8d9296');
      bx(5, 2, 7, -3, hy + 1.8, 3, '#c9c8c4');
      for (const s of [-1, 1])
        for (let f = 0; f < 4; f++)
          for (let i = -5; i <= 5; i++) win(0.06, 0.62, 1.15, s * (hx + 0.03), -hy + 2 + f * 3.1, i * 3.6);
      for (const e of [-1, 1])
        for (let f = 0; f < 4; f++)
          for (let i = -3; i <= 3; i++) win(1.05, 0.62, 0.06, i * 3.5, -hy + 2 + f * 3.1, e * (hz + 0.03));
      bx(0.15, 1.9, 0.6, hx + 0.12, hy - 2.6, hz - 3.4, '#b3202c');
      bx(0.15, 0.6, 1.9, hx + 0.13, hy - 2.6, hz - 3.4, '#b3202c');
    } else if (k === 'hangar') {
      const s = new THREE.Shape();
      s.moveTo(-hx, -hy - 0.4);
      s.lineTo(-hx, 0);
      s.absellipse(0, 0, hx, hy, Math.PI, 0, true, 0);
      s.lineTo(hx, -hy - 0.4);
      s.lineTo(-hx, -hy - 0.4);
      const g = new THREE.ExtrudeGeometry(s, { depth: hz * 2, bevelEnabled: false, curveSegments: 20 });
      g.translate(0, 0, -hz);
      b.kind = 5;
      at(g, '#7d2a2e');
      for (const e of [-1, 1])
        for (let i = -2; i < 2; i++)
          bx(hx * 0.198, hy * 0.8, 0.08, (i + 0.5) * hx * 0.4, -1.2, e * (hz + (i % 2 ? 0.05 : 0.14)), '#cfc9c0');
      b.kind = 0;
      bx(hx * 0.84, 0.12, 0.2, 0, hy * 0.8 - 1.15, hz + 0.1, '#5b6066');
      for (const s of [-1, 1]) for (const z of [-0.6, -0.2, 0.2, 0.6]) win(0.05, 0.4, 1, s * (hx + 0.02), -1.6, z * hz);
      for (let i = 0; i < 5; i++)
        b.add(
          new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12),
          i % 2 ? '#3c5a74' : '#a33434',
          new THREE.Matrix4().multiplyMatrices(M, mat(-hx - 1, -hy + 0.45, hz - 2 - i * 0.75)),
        );
      win(hx * 0.7, 0.4, 0.06, 0, 2.2, hz + 0.16);
    } else if (k === 'tower') {
      b.kind = 3;
      bx(hx * 0.7, hy, hx * 0.7, 0, -0.5, 0, '#cfc9c0');
      b.kind = 0;
      bx(hx, 1.5, hx, 0, hy, 0, '#7d2a2e');
      for (const p of [-1, 1]) for (const e of [-1, 1]) bx(0.12, 1, 0.12, p * hx, hy + 0.3, e * hx, '#e9e4d8');
      for (const [px, h] of [
        [-1.5, 2.4],
        [1.2, 1.6],
      ])
        bx(0.04, h, 0.04, px, hy + 1.8 + h, 0.6, '#c5c8ca');
      {
        const g = new THREE.SphereGeometry(0.7, 12, 8);
        g.translate(0.4, hy + 2.3, -1.2);
        at(g, '#e4e2dc');
      }
      pane(0, 1, hx * 0.7, 0, 0, 0.4, 0.6);
      pane(2, 1, hx * 0.7, 0, 0, 0.4, 0.6);
      win(hx + 0.05, 0.8, hx + 0.05, 0, hy + 0.2, 0);
      bx(hx * 1.15, 0.2, hx * 1.15, 0, hy + 1.6, 0, '#49403c');
    } else if (k === 'station') {
      b.kind = 4;
      bx(hx, hy, hz, 0, -0.5, 0, '#9a948a');
      b.kind = 5;
      bx(hx * 0.6, 0.9, hz * 0.6, 0, hy + 0.9, 0, '#6b7278');
      b.kind = 0;
      for (const p of [-1, 1]) (pane(2, p, hz, 0.6, -hx * 0.5, 1.4, 1), pane(2, p, hz, 0.6, hx * 0.5, 1.4, 1));
      bx(hx + 0.8, 0.4, hz + 0.8, 0, hy - 0.2, 0, '#4a4d52');
      for (const s of [-1, 1]) win(0.06, 1, hz * 0.7, s * (hx + 0.03), 1, 0);
    } else {
      bx(0.9, hy + 2, 0.9, 0, -2, 0, '#6d7277');
      bx(3.2, 0.3, 0.5, 0, hy - 0.3, 0, '#6d7277');
    }
  }
  // Pads, roads, fences and the lift
  const flat = (x: number, z: number, r: number, c: string, up: number) => {
      const g = new THREE.CircleGeometry(r, 36);
      g.rotateX(-Math.PI / 2);
      b.add(g, c, mat(x, T.height(x, z) + up, z));
    },
    bar = (x: number, z: number, w2: number, d: number) => {
      const g = new THREE.BoxGeometry(w2, 0.05, d);
      b.add(g, '#eceae4', mat(x, T.height(x, z) + 0.17, z));
    };
  for (const id of ['base', 'hospital', 'hut', 'liftTop'] as const) {
    const s = SITES[id];
    flat(s.x, s.z, 13.5, '#4c4d50', 0.08);
    const ring = new THREE.RingGeometry(10.6, 11.3, 48);
    ring.rotateX(-Math.PI / 2);
    b.add(ring, id === 'hospital' ? '#c23a42' : '#eceae4', mat(s.x, T.height(s.x, s.z) + 0.14, s.z));
    bar(s.x - 2.3, s.z, 1.1, 7.6);
    bar(s.x + 2.3, s.z, 1.1, 7.6);
    bar(s.x, s.z, 4, 1.1);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283;
      glow.add(
        new THREE.BoxGeometry(0.35, 0.25, 0.35),
        '#ffb35a',
        mat(s.x + Math.cos(a) * 12.8, T.height(s.x, s.z) + 0.25, s.z + Math.sin(a) * 12.8),
      );
    }
  }
  const road = (p: [number, number][], wd: number) => {
    for (let i = 0; i < p.length - 1; i++) {
      const [x0, z0] = p[i],
        [x1, z1] = p[i + 1],
        L = hypot2(x1 - x0, z1 - z0),
        n = Math.ceil(L / 7),
        nx = (-(z1 - z0) / L) * wd,
        nz = ((x1 - x0) / L) * wd,
        pos: number[] = [];
      for (let k = 0; k < n; k++) {
        const f = (t: number, s: number) => {
          const x = x0 + (x1 - x0) * t + nx * s,
            z = z0 + (z1 - z0) * t + nz * s;
          return [x, Math.max(T.height(x, z), T.height(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) + 0.3, z];
        };
        const a = f(k / n, -1),
          c = f(k / n, 1),
          d = f((k + 1) / n, -1),
          e = f((k + 1) / n, 1);
        pos.push(...a, ...c, ...d, ...c, ...e, ...d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const nn = g.attributes.normal;
      if (nn.getY(0) < 0) {
        for (let q = 0; q < pos.length; q += 9)
          for (let c = 0; c < 3; c++) {
            const t = pos[q + 3 + c];
            pos[q + 3 + c] = pos[q + 6 + c];
            pos[q + 6 + c] = t;
          }
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
      }
      b.add(g, '#57544f');
    }
  };
  road(
    [
      [-250, 4000],
      [-60, 3420],
      [-20, 3040],
      [-20, 2760],
      [70, 2560],
      [60, 2340],
      [20, 2130],
      [-90, 2050],
    ],
    3.2,
  );
  road(
    [
      [20, 2130],
      [250, 2120],
      [330, 2330],
      [170, 2470],
    ],
    2.6,
  );
  road(
    [
      [-90, 2050],
      [-300, 2150],
      [-300, 2135],
      [-560, 1755],
    ],
    2.4,
  );
  road(
    [
      [250, 2120],
      [60, 1900],
      [760, 1720],
      [1330, 1050],
    ],
    2.4,
  );
  road(
    [
      [-120, 2620],
      [260, 2740],
    ],
    2.2,
  );
  const r = rng(9);
  for (let i = 0; i < 260; i++) {
    const x = -1000 + r() * 2300,
      z = 500 + r() * 3200,
      n = T.normal(x, z);
    if (w.isLake(x, z) || n.y < 0.9) continue;
    b.add(
      new THREE.IcosahedronGeometry(0.6 + r() * r() * 2.6, 0),
      '#77726b',
      mat(x, T.height(x, z), z, r() * 3, r() * 3, r() * 3),
    );
  }
  for (let i = 0; i < 14; i++) {
    const a = r() * 6.28,
      x = LAKE.x + 560 + r() * 160,
      z = LAKE.z + 60 + r() * 160;
    if (w.isLake(x, z)) boat(b, x, LAKE.level + 0.1, z, a, ['#8c2f33', '#e4e2dc', '#3b5a6e'][i % 3]);
  }
  const m = new THREE.Mesh(
    b.build(),
    dress(
      new THREE.MeshLambertMaterial({ vertexColors: true }),
      (s) => {
        s.vertexShader = s.vertexShader
          .replace(
            '#include <common>',
            '#include <common>\nattribute float aKind; varying float vKind; varying vec3 vW2; varying vec3 vN2;',
          )
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW2 = position; vN2 = normal; vKind = aKind;');
        s.fragmentShader = s.fragmentShader
          .replace(
            '#include <common>',
            '#include <common>\nvarying float vKind; varying vec3 vW2; varying vec3 vN2; uniform float uSnowLine; uniform sampler2D uNoise;',
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
      vec3 gN = normalize(vN2); vec2 tg = normalize(vec2(-gN.z, gN.x) + 1e-5); float al = dot(vW2.xz, tg), kd = vKind, px = length(fwidth(vW2)), near = 1.0 - smoothstep(0.04, 0.22, px), gn = texture2D(uNoise, vec2(al, vW2.y) / 9.0).r, fine = texture2D(uNoise, vec2(al, vW2.y) / 1.7).r; diffuseColor.rgb *= 0.82 + 0.36 * gn;
      if (kd > 0.5 && kd < 1.5) { float r = vW2.y / 0.21, id = floor(r), f = fract(r); float grain = texture2D(uNoise, vec2(al / 2.6 + id * 0.37, vW2.y / 0.35)).r; diffuseColor.rgb *= (0.8 + 0.34 * fract(id * 0.618 + 0.2)) * (0.72 + 0.56 * grain); diffuseColor.rgb *= mix(1.0, mix(0.42, 1.0, smoothstep(0.0, 0.14, f)), near); }
      else if (kd > 1.5 && kd < 2.5) { float sl = max(0.3, length(gN.xz)), r = vW2.y / sl / 0.36, id = floor(r), f = fract(r), c = al / 0.3 + 0.5 * mod(id, 2.0), g = fract(c); float h = fract(sin(id * 12.99 + floor(c) * 78.2) * 437.5); diffuseColor.rgb *= mix(0.95, (0.72 + 0.5 * h) * mix(0.45, 1.0, smoothstep(0.0, 0.2, f)) * mix(0.7, 1.0, smoothstep(0.0, 0.1, min(g, 1.0 - g))), near); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.12, 0.05), smoothstep(0.56, 0.8, gn) * 0.45); }
      else if (kd > 2.5 && kd < 3.5) { diffuseColor.rgb *= 0.9 + 0.2 * fine; diffuseColor.rgb *= 1.0 - 0.22 * smoothstep(0.5, 0.75, texture2D(uNoise, vec2(al / 1.3, vW2.y / 14.0)).r); }
      else if (kd > 3.5 && kd < 4.5) { float r = vW2.y / 0.32 + (fine - 0.5) * 0.5, id = floor(r), f = fract(r), c = al / (0.42 + 0.2 * fract(id * 0.71)) + id * 0.41, g = fract(c), h = fract(sin(id * 3.7 + floor(c) * 17.2) * 91.7); diffuseColor.rgb *= mix(1.0, (0.66 + 0.6 * h) * mix(0.5, 1.0, smoothstep(0.0, 0.16, min(min(f, 1.0 - f), min(g, 1.0 - g) * 1.4))), near); }
      else if (kd > 4.5) diffuseColor.rgb *= mix(1.0, 0.74 + 0.3 * abs(sin(al * 9.0)), near);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.95), smoothstep(-90.0, 20.0, vW2.y - uSnowLine + gn * 60.0) * smoothstep(0.35, 0.6, vN2.y) * step(0.3, abs(vW2.y)));`,
          );
      },
      'build',
    ),
  );
  const pieces: { s: THREE.Sphere; near: THREE.Mesh; far?: THREE.Mesh }[] = [],
    plain = byArea(m.geometry, true);
  for (const [k, g] of byArea(m.geometry)) {
    const piece = (h?: THREE.BufferGeometry) => {
      if (!h) return;
      const q = new THREE.Mesh(h, m.material);
      q.castShadow = q.receiveShadow = true;
      q.matrixAutoUpdate = false;
      group.add(q);
      return q;
    };
    pieces.push({ s: g.boundingSphere!, near: piece(g)!, far: piece(plain.get(k)) });
  }
  const gm = new THREE.Mesh(
    glow.build(),
    dress(
      new THREE.MeshBasicMaterial({ vertexColors: true }),
      (s) => {
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uZenith;')
          .replace(
            '#include <color_fragment>',
            'diffuseColor.rgb = mix(uZenith * 0.12 + uHorizon * 0.1 + 0.01, vec3(1.0, 0.7, 0.36) * vColor.rgb * 1.9, uNight * 0.98 + 0.02);',
          );
      },
      'glow',
    ),
  );
  for (const g of byArea(gm.geometry, false, AREA * 4).values()) {
    const q = new THREE.Mesh(g, gm.material);
    q.matrixAutoUpdate = false;
    group.add(q);
  }
  // Lift cable and cabins
  const cable = new Builder();
  for (const q of w.wires) cable.rod(q.a.x, q.a.y, q.a.z, q.b.x, q.b.y, q.b.z, 0.09, '#1c1d20', 0.09, 5);
  const cm = new THREE.Mesh(cable.build(), dress(new THREE.MeshLambertMaterial({ vertexColors: true })));
  cm.frustumCulled = false;
  group.add(cm);
  const cabins = w.cabins.map((c) => {
    const cb = new Builder();
    cb.box(2.6, 2.3, 3.4, 0, -3.9, 0, '#b3202c')
      .box(2.66, 1, 2.9, 0, -3.5, 0, '#23272c')
      .box(2.2, 1, 3.44, 0, -3.5, 0, '#23272c')
      .box(2.8, 0.16, 3.6, 0, -2.7, 0, '#e4e2dc')
      .rod(0, -2.7, 0, 0, 0, 0, 0.1, '#3c3f44')
      .box(0.3, 0.4, 1.4, 0, 0.1, 0, '#3c3f44');
    const o = new THREE.Group();
    const k = new THREE.Mesh(cb.build(), dress(new THREE.MeshLambertMaterial({ vertexColors: true })));
    k.castShadow = true;
    o.add(k);
    o.position.set(c.x, c.y, c.z);
    o.rotation.y = -0.9;
    group.add(o);
    return o;
  });
  const update = (p: THREE.Vector3) => {
    for (const q of pieces) {
      const near = q.s.center.distanceTo(p) - q.s.radius < TRIM_FAR;
      q.near.visible = near;
      if (q.far) q.far.visible = !near;
    }
  };
  return { group, cabins, update };
}
export function boat(b: Builder, x: number, y: number, z: number, a: number, c: string) {
  const s = new THREE.Shape();
  s.moveTo(-0.9, -2);
  s.lineTo(-1, 0.6);
  s.quadraticCurveTo(-0.7, 2, 0, 2.7);
  s.quadraticCurveTo(0.7, 2, 1, 0.6);
  s.lineTo(0.9, -2);
  const h = new THREE.Path();
  h.moveTo(-0.7, -1.75);
  h.lineTo(0.7, -1.75);
  h.lineTo(0.78, 0.6);
  h.quadraticCurveTo(0.5, 1.7, 0, 2.2);
  h.quadraticCurveTo(-0.5, 1.7, -0.78, 0.6);
  s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  b.add(g, c, mat(x, y - 0.25, z, 0, a));
  b.add(new THREE.BoxGeometry(1.5, 0.1, 3.4), '#7a5a3e', mat(x, y - 0.12, z, 0, a));
  b.add(new THREE.BoxGeometry(1.5, 0.08, 0.35), '#9a7a58', mat(x, y + 0.2, z, 0, a));
}
