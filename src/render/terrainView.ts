import * as THREE from 'three';
import { backdropHeight } from '../sim/backdrop.ts';
import { CELL, HALF, LAKE, MAP, N, RIVER, lakeField, nearest } from '../sim/layout.ts';
import { clamp, smooth } from '../sim/math.ts';
import { F, type Terrain } from '../sim/terrain.ts';
import { dress } from './shared.ts';

const MAX = 1400,
  /** Past this distance the close-up patterns have faded out completely, and the aircraft's shadow never reaches. */ FINE = 420,
  Q = 32,
  SMALL = Q * CELL; // 128 m chunk at full detail
/** Terrain drawn as instanced tiles that read their height from a texture, coarser with distance. */
export class TerrainView {
  group = new THREE.Group();
  heightTex: THREE.DataTexture;
  normalTex: THREE.DataTexture;
  coverTex: THREE.DataTexture;
  /** Tiles close enough to show fine detail, and the rest, which skip the parts of the shader that fade out by then. */
  private mesh: THREE.InstancedMesh;
  private away: THREE.InstancedMesh;
  private bounds: Float32Array;
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();
  private box = new THREE.Box3();
  private tile: THREE.InstancedBufferAttribute;
  private tileAway: THREE.InstancedBufferAttribute;
  private seen: { i: number; j: number; s: number; d: number }[] = [];
  detail = 1;
  tris = 0;
  constructor(T: Terrain) {
    const h = T.h;
    this.heightTex = new THREE.DataTexture(h, N, N, THREE.RedFormat, THREE.FloatType);
    this.heightTex.needsUpdate = true;
    const nd = new Uint8Array(N * N * 4);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i,
          l = i ? k - 1 : k,
          r = i < N - 1 ? k + 1 : k,
          u = j ? k - N : k,
          d = j < N - 1 ? k + N : k,
          gx = (h[l] - h[r]) / (2 * CELL),
          gz = (h[u] - h[d]) / (2 * CELL),
          q = 1 / Math.sqrt(1 + gx * gx + gz * gz);
        const i2 = Math.max(0, i - 4),
          i3 = Math.min(N - 1, i + 4),
          j2 = Math.max(0, j - 4),
          j3 = Math.min(N - 1, j + 4),
          curve = (h[j * N + i2] + h[j * N + i3] + h[j2 * N + i] + h[j3 * N + i]) / 4 - h[k];
        nd[k * 4] = (gx * q * 0.5 + 0.5) * 255;
        nd[k * 4 + 1] = (gz * q * 0.5 + 0.5) * 255;
        nd[k * 4 + 2] = clamp(0.62 - curve * 0.05, 0, 1) * 255;
        nd[k * 4 + 3] = 255;
      }
    this.normalTex = new THREE.DataTexture(nd, N, N);
    this.normalTex.magFilter = THREE.LinearFilter;
    this.normalTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.normalTex.generateMipmaps = true;
    this.normalTex.anisotropy = 4;
    this.normalTex.needsUpdate = true;
    const C = 1024,
      cd = new Uint8Array(C * C * 4),
      wet = nearRiver(C >> 3);
    for (let j = 0; j < C; j++)
      for (let i = 0; i < C; i++) {
        const k = (j * C + i) * 4,
          x = -HALF + (i + 0.5) * 8,
          z = -HALF + (j + 0.5) * 8,
          f = (j >> 1) * F + (i >> 1);
        cd[k] = T.forest[f];
        cd[k + 1] = T.ice[f];
        // Clear where the lake is deep enough to hide its bed
        cd[k + 3] = T.height(x, z) < LAKE.level - 1.2 && lakeField(x, z) < -0.03 ? 0 : 255;
        if (x > -1600 && x < 900 && z > 600 && wet[(j >> 3) * (C >> 3) + (i >> 3)]) {
          const n = nearest(RIVER, x, z);
          cd[k + 2] = 255 * (1 - smooth(n.w, n.w + 26, n.d));
        }
      }
    this.coverTex = new THREE.DataTexture(cd, C, C);
    this.coverTex.magFilter = this.coverTex.minFilter = THREE.LinearFilter;
    this.coverTex.needsUpdate = true;

    // One tile with a skirt that hides gaps between detail levels
    const pos: number[] = [],
      idx: number[] = [],
      P = Q + 3;
    for (let j = -1; j <= Q + 1; j++)
      for (let i = -1; i <= Q + 1; i++) pos.push(clamp(i, 0, Q), i < 0 || j < 0 || i > Q || j > Q ? -1 : 0, clamp(j, 0, Q));
    for (let j = 0; j < P - 1; j++)
      for (let i = 0; i < P - 1; i++) {
        const a = j * P + i,
          b = a + 1,
          c = a + P,
          d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        pos.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    const own = { uH: { value: this.heightTex }, uN: { value: this.normalTex }, uCover: { value: this.coverTex } };
    const make = (far: boolean): [THREE.InstancedMesh, THREE.InstancedBufferAttribute] => {
      const q = new THREE.BufferGeometry(),
        t = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
      t.setUsage(THREE.DynamicDrawUsage);
      q.setAttribute('position', g.attributes.position);
      q.setAttribute('normal', g.attributes.normal);
      q.setIndex(g.index);
      q.setAttribute('aTile', t);
      const mat = dress(
        far ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }),
        (s) => {
          Object.assign(s.uniforms, own);
          s.vertexShader = s.vertexShader
            .replace('#include <common>', `#include <common>\nattribute vec3 aTile; uniform highp sampler2D uH; varying vec3 vW;`)
            .replace(
              '#include <begin_vertex>',
              `vec2 cell = min(aTile.xy + position.xz * aTile.z, vec2(${N - 1}.0)); float hh = texelFetch(uH, ivec2(cell), 0).r; vec3 transformed = vec3(cell.x * ${CELL}.0 - ${HALF}.0, hh + position.y * aTile.z * 9.0, cell.y * ${CELL}.0 - ${HALF}.0); vW = transformed;`,
            );
          s.fragmentShader = s.fragmentShader
            .replace(
              '#include <common>',
              `${far ? '#define AWAY\n' : ''}#include <common>\nvarying vec3 vW; uniform sampler2D uN, uCover, uNoise; uniform float uSnowLine; float tSnow; float tIce;`,
            )
            .replace('#include <map_fragment>', GROUND)
            .replace(
              '#include <normal_fragment_begin>',
              'vec3 normal = normalize((viewMatrix * vec4(tN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;',
            )
            .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.96, 0.7, tSnow), 0.38, tIce);');
        },
        far ? 'groundaway' : 'ground',
      );
      const m = new THREE.InstancedMesh(q, mat, MAX),
        id = new THREE.Matrix4();
      for (let i = 0; i < MAX; i++) m.setMatrixAt(i, id);
      m.frustumCulled = false;
      m.receiveShadow = !far;
      // After everything standing on it, so covered ground is never shaded
      m.renderOrder = far ? 2 : 1;
      this.group.add(m);
      return [m, t];
    };
    [this.mesh, this.tile] = make(false);
    [this.away, this.tileAway] = make(true);

    const n = N / Q;
    this.bounds = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let a = 1e9,
          b = -1e9;
        for (let y = 0; y <= Q; y += 2)
          for (let x = 0; x <= Q; x += 2) {
            const v = h[Math.min(N - 1, j * Q + y) * N + Math.min(N - 1, i * Q + x)];
            a = Math.min(a, v);
            b = Math.max(b, v);
          }
        this.bounds[(j * n + i) * 2] = a;
        this.bounds[(j * n + i) * 2 + 1] = b;
      }
    this.addBackdrop(T);
  }
  private addBackdrop(T: Terrain) {
    const S = 160,
      R = 17000,
      pos: number[] = [],
      nor: number[] = [],
      idx: number[] = [],
      xs: number[] = [];
    for (let i = 0; i <= S; i++) {
      const t = (i / S) * 2 - 1;
      xs.push(Math.sign(t) * (Math.abs(t) < 0.5 ? Math.abs(t) * 2 * HALF : HALF + ((Math.abs(t) - 0.5) * 2) ** 1.5 * (R - HALF)));
    }
    const hAt = (x: number, z: number) =>
      Math.max(Math.abs(x), Math.abs(z)) < HALF - 1
        ? T.height(x, z) - 60
        : backdropHeight(x, z) - (Math.max(Math.abs(x), Math.abs(z)) < HALF + 60 ? 6 : 0);
    for (const z of xs)
      for (const x of xs) {
        pos.push(x, hAt(x, z), z);
        const e = 60;
        const gx = (backdropHeight(x + e, z) - backdropHeight(x - e, z)) / (2 * e),
          gz = (backdropHeight(x, z + e) - backdropHeight(x, z - e)) / (2 * e),
          q = 1 / Math.sqrt(1 + gx * gx + gz * gz);
        nor.push(-gx * q, q, -gz * q);
      }
    const W = S + 1;
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        if (
          Math.abs(xs[i]) < HALF - 1 &&
          Math.abs(xs[i + 1]) < HALF - 1 &&
          Math.abs(xs[j]) < HALF - 1 &&
          Math.abs(xs[j + 1]) < HALF - 1
        )
          continue;
        const a = j * W + i;
        idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    const m = dress(
      new THREE.MeshLambertMaterial(),
      (s) => {
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vN;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vN = normal;');
        s.fragmentShader = s.fragmentShader
          .replace(
            '#include <common>',
            '#include <common>\nvarying vec3 vW; varying vec3 vN; uniform sampler2D uNoise; uniform float uSnowLine;',
          )
          .replace(
            '#include <map_fragment>',
            `float nz = texture2D(uNoise, vW.xz / 1900.0).r; vec3 c = mix(vec3(0.055, 0.085, 0.045), vec3(0.17, 0.155, 0.145), smoothstep(0.75, 0.6, vN.y) + smoothstep(850.0, 980.0, vW.y)); c = mix(c, vec3(0.86, 0.9, 0.96), smoothstep(-60.0, 90.0, vW.y - uSnowLine + (nz - 0.5) * 260.0) * smoothstep(0.42, 0.68, vN.y + nz * 0.15)); diffuseColor.rgb = c;`,
          );
      },
      'far',
    );
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    this.group.add(mesh);
  }
  update(cam: THREE.PerspectiveCamera) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pm);
    const n = N / Q,
      L = this.seen;
    let c = 0;
    const cx = cam.position.x,
      cy = cam.position.y,
      cz = cam.position.z,
      D = this.detail;
    const visit = (i: number, j: number, s: number) => {
      // s = chunk size in small chunks
      if (i >= n || j >= n) return;
      let lo = 1e9,
        hi = -1e9;
      const st = s > 4 ? 2 : 1;
      for (let y = j; y < j + s; y += st)
        for (let x = i; x < i + s; x += st) {
          const k = (y * n + x) * 2;
          lo = Math.min(lo, this.bounds[k]);
          hi = Math.max(hi, this.bounds[k + 1]);
        }
      if (s === 1 && hi < LAKE.level - 1.2 && lakeField((i + 0.5) * SMALL - HALF, (j + 0.5) * SMALL - HALF) < -0.1) return;
      const w = SMALL * s,
        x0 = i * SMALL - HALF,
        z0 = j * SMALL - HALF;
      this.box.min.set(x0, lo - 20, z0);
      this.box.max.set(x0 + w, hi + 5, z0 + w);
      if (!this.frustum.intersectsBox(this.box)) return;
      const dx = Math.max(x0 - cx, 0, cx - x0 - w),
        dz = Math.max(z0 - cz, 0, cz - z0 - w),
        dy = Math.max(lo - cy, 0, cy - hi),
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (s > 1 && d < w * 2.1 * D) {
        const q = s / 2;
        visit(i, j, q);
        visit(i + q, j, q);
        visit(i, j + q, q);
        visit(i + q, j + q, q);
      } else if (c < MAX) {
        const t = (L[c++] ??= { i: 0, j: 0, s: 0, d: 0 });
        t.i = i;
        t.j = j;
        t.s = s;
        t.d = d;
      }
    };
    for (let j = 0; j < n; j += 16) for (let i = 0; i < n; i += 16) visit(i, j, 16);
    // Nearest first: ridges then hide the ground behind them before it is shaded
    L.length = c;
    L.sort((p, q) => p.d - q.d);
    let near = 0;
    while (near < c && L[near].d < FINE) near++;
    const fill = (m: THREE.InstancedMesh, t: THREE.InstancedBufferAttribute, from: number, to: number) => {
      const a = t.array as Float32Array;
      for (let k = from; k < to; k++) {
        const o = (k - from) * 3;
        a[o] = L[k].i * Q;
        a[o + 1] = L[k].j * Q;
        a[o + 2] = L[k].s;
      }
      m.count = to - from;
      m.visible = to > from;
      t.clearUpdateRanges();
      t.addUpdateRange(0, (to - from) * 3);
      t.needsUpdate = true;
    };
    fill(this.mesh, this.tile, 0, near);
    fill(this.away, this.tileAway, near, c);
    this.tris = c * Q * Q * 2;
  }
}
/** Which squares of an n by n grid could hold any river bank, so the exact distance is only worked out there. */
function nearRiver(n: number): Uint8Array {
  const s = MAP / n,
    out = new Uint8Array(n * n),
    wide = Math.max(...RIVER.map((p) => p.w)) + 26 + s * 0.71;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) if (nearest(RIVER, -HALF + (i + 0.5) * s, -HALF + (j + 0.5) * s).d < wide) out[j * n + i] = 1;
  return out;
}
const GROUND = /* glsl */ `
vec2 tUV = (vW.xz + ${HALF}.0 + ${CELL / 2}.0) / ${MAP}.0; vec4 tNm = texture2D(uN, tUV); vec3 tN; tN.xz = tNm.rg * 2.0 - 1.0; tN.y = sqrt(max(0.02, 1.0 - dot(tN.xz, tN.xz)));
float tFlat = tN.y; vec4 cover = texture2D(uCover, tUV);
if (cover.a < 0.01 && vW.y < ${(LAKE.level - 1).toFixed(1)}) { gl_FragColor = vec4(0.0, 0.02, 0.03, 1.0); return; } float camD = length(vW - cameraPosition), close = 1.0 - smoothstep(60.0, 420.0, camD), mid = 1.0 - smoothstep(500.0, 2600.0, camD);
vec4 n1 = texture2D(uNoise, vW.xz / 640.0), n2 = texture2D(uNoise, vW.xz / 97.0), n3 = texture2D(uNoise, vW.xz / 13.0);
#ifdef AWAY
const vec4 n4 = vec4(0.5);
#else
vec4 n4 = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * vW.xz / 4.3);
#endif
// Rock reads its pattern from the side so cliffs do not smear
vec2 side = abs(tN.x) > abs(tN.z) ? vW.zy : vW.xy; vec2 sr = mat2(0.93, 0.37, -0.37, 0.93) * side; float steep = smoothstep(0.83, 0.66, tFlat + (n2.r - 0.5) * 0.22);
float line = vW.y - uSnowLine + (n1.r - 0.5) * 190.0 + (n2.g - 0.5) * 70.0 + (tNm.b - 0.62) * -120.0 - tN.z * 60.0;
// Only where rock, ice or the edge of the snow will show. Slopes are measured outside the branch, where they are well defined.
vec4 r1 = vec4(0.5), r2 = vec4(0.5), r3 = vec4(0.5); vec2 rx = dFdx(sr), ry = dFdy(sr), sy = (mat2(0.97, -0.24, 0.24, 0.97) * side) / vec2(19.0, 31.0), sx1 = dFdx(sy), sy1 = dFdy(sy), by = vec2(vW.y / 21.0, (vW.x + vW.z) / 900.0), bx1 = dFdx(by), by1 = dFdy(by); float bed = 0.5;
if (steep > 0.0 || cover.g > 0.45 || (line > -30.0 && tFlat < 0.9)) {
  r1 = textureGrad(uNoise, sr / vec2(58.0, 88.0), rx / vec2(58.0, 88.0), ry / vec2(58.0, 88.0)); r2 = textureGrad(uNoise, sy, sx1, sy1);
#ifndef AWAY
  r3 = textureGrad(uNoise, sr / 5.5, rx / 5.5, ry / 5.5);
#endif
  if (mid > 0.0 && steep > 0.0) bed = textureGrad(uNoise, by + vec2(r1.r * 0.35, 0.0), bx1, by1).r;
}
vec3 grass = mix(vec3(0.085, 0.125, 0.036), vec3(0.19, 0.185, 0.07), smoothstep(0.35, 0.7, n1.r + (n2.r - 0.5) * 0.5)); grass = mix(grass, vec3(0.16, 0.13, 0.075), smoothstep(640.0, 940.0, vW.y + n1.g * 160.0) * 0.8); grass *= 0.8 + 0.4 * mix(0.5, n3.r, mid) + 0.25 * (n4.r - 0.5) * close;
vec3 wood = vec3(0.034, 0.052, 0.024) * (0.75 + n2.g * 0.6 + (n3.r - 0.5) * 0.5 * close); grass = mix(grass, wood, smoothstep(0.25, 0.7, cover.r));
float strata = sin(vW.y * 0.21 + n1.r * 9.0 + r1.r * 3.0) * 0.5 + 0.5; vec3 rock = mix(vec3(0.115, 0.108, 0.108), vec3(0.265, 0.245, 0.225), r1.g * 0.82 + strata * 0.18); rock *= 0.8 + 0.45 * mix(0.5, r2.r, mid) + 0.34 * (r3.r - 0.5) * close + 0.2 * (n4.r - 0.5) * close; rock *= 1.0 - 0.3 * smoothstep(0.52, 0.72, bed) * mid; rock = mix(rock, rock * vec3(1.12, 0.96, 0.82), smoothstep(0.5, 0.8, n1.g));
vec3 scree = vec3(0.2, 0.187, 0.172) * (0.7 + 0.5 * n3.g + 0.3 * (n4.g - 0.5) * close);
vec3 ground = mix(grass, scree, smoothstep(0.93, 0.8, tFlat) * smoothstep(620.0, 860.0, vW.y + n1.r * 120.0)); ground = mix(ground, rock, steep);
ground = mix(ground, vec3(0.2, 0.19, 0.17) * (0.7 + 0.5 * n3.r), cover.b * 0.75);
tSnow = smoothstep(-30.0, 60.0, line) * smoothstep(0.5, 0.74, tFlat + (r2.r - 0.5) * 0.2 * mid + (n2.r - 0.5) * 0.12);
tSnow = max(tSnow, smoothstep(0.45, 0.75, cover.g) * smoothstep(0.7, 0.86, tFlat + (n2.r - 0.5) * 0.25)); tIce = smoothstep(0.45, 0.7, cover.g) * (1.0 - tSnow * 0.85);
vec3 ice = mix(vec3(0.16, 0.36, 0.5), vec3(0.55, 0.72, 0.82), r1.g) * (0.75 + 0.5 * r2.g); ground = mix(ground, ice, smoothstep(0.45, 0.7, cover.g));
vec3 snow = vec3(0.84, 0.88, 0.94) * (0.93 + 0.1 * n3.r + 0.05 * n4.r * close); ground = mix(ground, snow, tSnow);
ground *= mix(0.62, 1.12, tNm.b);
vec2 bump = ((n3.ba - 0.5) * 0.5 * mid + (n4.ba - 0.5) * 0.7 * close + (n2.ba - 0.5) * 0.45) * mix(1.0, 0.4, tSnow); vec3 rb = vec3(0.0); if (steep > 0.01) { vec2 q = (r2.ba - 0.5) * 1.0 * mid + (r1.ba - 0.5) * 0.8 + (r3.ba - 0.5) * 0.8 * close; rb = abs(tN.x) > abs(tN.z) ? vec3(0.0, q.y, q.x) : vec3(q.x, q.y, 0.0); rb *= steep * (1.0 - tSnow * 0.7); }
tN = normalize(tN + vec3(bump.x, 0.0, bump.y) * (1.0 - steep) * 0.8 + rb);
diffuseColor.rgb = ground;
#ifdef AWAY
// The plain material has no sheen; this puts back what the close one adds
diffuseColor.rgb += 0.011;
#endif`;
