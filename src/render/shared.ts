// Lighting, fog and shader pieces shared by every material.
import * as THREE from 'three';
import { HALF, MAP, N } from '../sim/layout.ts';
import { clamp, lerp, smooth } from '../sim/math.ts';
import type { Terrain } from '../sim/terrain.ts';
import type { Weather } from '../sim/weather.ts';

export const U = {
  uTime: { value: 0 },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uHorizon: { value: new THREE.Color() },
  uZenith: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() },
  uHaze: { value: 1 / 6000 },
  uCloud: { value: 2600 },
  uCloudD: { value: 0.016 },
  uLowFog: { value: 0 },
  uShade: { value: null as THREE.Texture | null },
  uNight: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
  uSnowLine: { value: 1010 },
  uHeli: { value: new THREE.Vector4(0, 0, 0, 0) },
  uWind: { value: new THREE.Vector2() },
  uSunCol: { value: new THREE.Color() },
  uOvercast: { value: 0 },
  uLampPos: { value: new THREE.Vector3() },
  uLampDir: { value: new THREE.Vector3(0, -1, 0) },
  uLampOn: { value: 0 },
};

const FOG_PARS = /* glsl */ `
uniform vec3 uSun, uHorizon, uGlow; uniform float uHaze, uCloud, uCloudD, uLowFog, uNight;
vec3 skyTint(vec3 dir) { float s = max(dot(dir, uSun), 0.0); return uHorizon + uGlow * (pow(s, 6.0) * 0.55 + pow(s, 40.0) * 0.5); }
vec3 applyAir(vec3 col, vec3 rel, vec3 cam) {
  float d = length(rel); vec3 dir = rel / max(d, 0.001); float y0 = cam.y, y1 = cam.y + rel.y;
  float haze = d * uHaze * mix(1.0, exp(-max(0.0, (y0 + y1) * 0.5 - 420.0) / 900.0), 0.55);
  float lowA = max(0.0, 1.0 - (min(y0, y1) - 400.0) / 130.0); haze += uLowFog * lowA * min(d, 2500.0) * 0.0016;
  float lo = min(y0, y1), hi = max(y0, y1), inside = clamp((hi - uCloud) / max(hi - lo, 0.5), 0.0, 1.0) * step(uCloud, hi);
  float cloud = d * inside * uCloudD * smoothstep(0.0, 40.0, hi - uCloud);
  float k = 1.0 - exp(-haze - haze * haze * 0.35 - cloud);
  return mix(col, skyTint(dir), clamp(k, 0.0, 1.0));
}`;
export const AIR = FOG_PARS;
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vAir;\n#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vAir = mvPosition.xyz;\n#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vAir;\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG\n gl_FragColor.rgb = applyAir(gl_FragColor.rgb, vAir * mat3(viewMatrix), cameraPosition);\n#endif`;
// Fog is applied before tone mapping so it matches the sky exactly.
for (const k of ['physical', 'standard', 'lambert', 'basic', 'points', 'sprite'] as const) {
  const l = THREE.ShaderLib[k];
  l.fragmentShader = l.fragmentShader
    .replace('#include <fog_fragment>', '')
    .replace('#include <tonemapping_fragment>', '#include <fog_fragment>\n#include <tonemapping_fragment>');
}

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
/** Gives a built-in material our air, mountain shadows and searchlight. */
export function dress<T extends THREE.Material>(mat: T, extra?: (s: Shader) => void, key = ''): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <common>',
      `#include <common>\n${FOG_PARS}\nuniform sampler2D uShade; uniform vec3 uLampPos, uLampDir; uniform float uLampOn;
      float sunShade(vec3 p) { vec2 q = (p.xz + ${HALF}.0) / ${MAP}.0; return smoothstep(-7.0, 9.0, p.y - texture2D(uShade, q).r); }
      vec3 lampAt(vec3 p) { vec3 d = p - uLampPos; float l = length(d); float c = dot(d / l, uLampDir); return vec3(1.0, 0.95, 0.84) * uLampOn * smoothstep(0.952, 0.982, c) * 15000.0 / (l * l * 0.6 + 1500.0); }`,
    );
    extra?.(s);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replaceAll(
          'getDirectionalLightInfo( directionalLight, directLight );',
          'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= wShade;',
        ),
      )
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\nvec3 wPos = cameraPosition + (-vViewPosition) * mat3(viewMatrix); float wShade = sunShade(wPos);',
      )
      .replace(
        '#include <lights_lambert_fragment>',
        '#include <lights_lambert_fragment>\nvec3 wPos = cameraPosition + (-vViewPosition) * mat3(viewMatrix); float wShade = sunShade(wPos);',
      )
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nreflectedLight.directDiffuse += diffuseColor.rgb * lampAt(wPos);',
      );
  };
  mat.customProgramCacheKey = () => 'mr' + key;
  return mat;
}

/** Repeating noise: soft clouds, ridges, and a bump map. */
export function noiseTexture(size = 512): THREE.DataTexture {
  const H = (o: number) => {
    // periodic gradient noise, which shows no grid up close
    const out = new Float32Array(size * size);
    let amp = 1,
      sum = 0;
    for (let p = 4; p <= 128; p *= 2) {
      const g = new Float32Array(p * p),
        cs = new Float32Array(p * p),
        sn = new Float32Array(p * p);
      let s = (p * 7919 + o * 104729) >>> 0;
      for (let i = 0; i < g.length; i++) {
        s = (Math.imul(s ^ (s >>> 15), 2246822519) + 374761393) >>> 0;
        g[i] = ((s >>> 8) / 16777216) * 6.2832;
        cs[i] = Math.cos(g[i]);
        sn[i] = Math.sin(g[i]);
      }
      const c = size / p;
      for (let y = 0; y < size; y++) {
        const fy = y / c,
          j = fy | 0,
          v0 = fy - j,
          v = v0 * v0 * v0 * (v0 * (v0 * 6 - 15) + 10),
          a = j * p,
          b = ((j + 1) % p) * p;
        for (let x = 0; x < size; x++) {
          const fx = x / c,
            i = fx | 0,
            u0 = fx - i,
            u = u0 * u0 * u0 * (u0 * (u0 * 6 - 15) + 10),
            k = (i + 1) % p;
          const n =
            ((cs[a + i] * u0 + sn[a + i] * v0) * (1 - u) + (cs[a + k] * (u0 - 1) + sn[a + k] * v0) * u) * (1 - v) +
            ((cs[b + i] * u0 + sn[b + i] * (v0 - 1)) * (1 - u) + (cs[b + k] * (u0 - 1) + sn[b + k] * (v0 - 1)) * u) * v;
          out[y * size + x] += amp * (o === 2 ? 1 - Math.min(1, Math.abs(n) * 2.6) : 0.5 + n * 0.85);
        }
      }
      sum += amp;
      amp *= 0.55;
    }
    for (let i = 0; i < out.length; i++) out[i] /= sum;
    return out;
  };
  const a = H(1),
    b = H(2),
    d = new Uint8Array(size * size * 4),
    m = size - 1;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = y * size + x;
      d[k * 4] = clamp((a[k] - 0.5) * 1.7 + 0.5, 0, 1) * 255;
      d[k * 4 + 1] = clamp((b[k] - 0.5) * 1.5 + 0.5, 0, 1) * 255;
      d[k * 4 + 2] = clamp(0.5 + (a[y * size + ((x + 1) & m)] - a[y * size + ((x - 1) & m)]) * 7, 0, 1) * 255;
      d[k * 4 + 3] = clamp(0.5 + (a[((y + 1) & m) * size + x] - a[((y - 1) & m) * size + x]) * 7, 0, 1) * 255;
    }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** For each spot on the map: the height you must be above to see the sun over the ridges. */
export function castMountainShadows(T: Terrain, sun: THREE.Vector3, tex: THREE.DataTexture) {
  const S = 1024,
    k = N / S,
    out = tex.image.data as unknown as Uint16Array,
    h = T.h,
    f = new Float32Array(S * S),
    cell = MAP / S;
  const ax = Math.abs(sun.x),
    az = Math.abs(sun.z),
    alongX = ax > az,
    flat = Math.hypot(sun.x, sun.z),
    tan = sun.y / Math.max(flat, 0.001);
  const major = alongX ? Math.sign(sun.x) : Math.sign(sun.z),
    shift = alongX ? sun.z / ax : sun.x / az,
    drop = cell * Math.sqrt(1 + shift * shift) * tan;
  for (let q = 0; q < S; q++) {
    const m = major > 0 ? S - 1 - q : q;
    for (let l = 0; l < S; l++) {
      const i = alongX ? m : l,
        j = alongX ? l : m;
      let v = -1000;
      if (q > 0) {
        const pl = clamp(l + shift, 0, S - 1.001),
          a = pl | 0,
          u = pl - a,
          pm = m + major;
        const o = alongX ? a * S + pm : pm * S + a,
          s = alongX ? S : 1,
          t = alongX ? a * k * N + pm * k : pm * k * N + a * k,
          e = s === 1 ? k : k * N,
          g0 = Math.max(f[o], h[t]),
          g1 = Math.max(f[o + s], h[t + e]);
        v = g0 + (g1 - g0) * u - drop;
      }
      f[j * S + i] = v;
    }
  }
  for (let i = 0; i < S * S; i++) out[i] = THREE.DataUtils.toHalfFloat(clamp(f[i], -1000, 6000));
  tex.needsUpdate = true;
}
export function shadeTexture() {
  const t = new THREE.DataTexture(new Uint16Array(1024 * 1024), 1024, 1024, THREE.RedFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  return t;
}

const C = (h: string) => new THREE.Color(h);
const KEYS: [number, string, string, string, string, number, number][] = [
  // hour, horizon, zenith, glow, sunlight, sun strength, sky-light strength
  [0, '#1b2b49', '#0a1428', '#24344f', '#9db6e6', 0.95, 0.62],
  [5.2, '#26334f', '#111b33', '#3a2a30', '#9db6e6', 0.7, 0.6],
  [6.6, '#c98a6c', '#3c5a86', '#ff9a55', '#ffb27a', 2.1, 0.75],
  [8.5, '#c5d0dc', '#4a7fbd', '#ffd9a8', '#ffe2bd', 3.5, 1.0],
  [12, '#c3d6e8', '#3f78bd', '#fff2dc', '#fff5e6', 4.0, 1.1],
  [16, '#cfd2d6', '#4a7cb5', '#ffdfae', '#ffe3ba', 3.6, 1.0],
  [18, '#dfa679', '#4c6590', '#ff9c50', '#ffb679', 2.6, 0.8],
  [19.2, '#a8606a', '#2a3a62', '#ff6f45', '#ff9468', 1.3, 0.55],
  [20.5, '#22314f', '#0e182f', '#40303c', '#9db6e6', 0.85, 0.6],
  [24, '#1b2b49', '#0a1428', '#24344f', '#9db6e6', 0.95, 0.62],
];
export interface Mood {
  sun: number;
  sky: number;
  night: number;
}
/** Sets sun, sky and air from the hour and the weather. */
export function setMood(w: Weather): Mood {
  const h = w.hour;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++;
  const a = KEYS[i],
    b = KEYS[i + 1],
    t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
  const mix = (k: 1 | 2 | 3 | 4) => C(a[k]).lerp(C(b[k]), t);
  const night = h < 6 ? 1 - smooth(5, 6, h) : smooth(19.4, 20.4, h);
  const az = ((h - 12) / 12) * Math.PI * 1.05 + Math.PI,
    el = night > 0.5 ? 0.72 : 0.07 + 0.78 * Math.max(0, Math.sin(((h - 5.8) / 13.8) * Math.PI));
  const az2 = night > 0.5 ? 2.3 : az;
  // The sun is in the south at noon; south is +z here
  U.uSun.value.set(Math.sin(az2) * Math.cos(el), Math.sin(el), -Math.cos(az2) * Math.cos(el)).normalize();
  const over = clamp(Math.max(1 - (w.cloud - 900) / 1100, w.snow * 0.9, w.rain * 0.9), 0, 1),
    g = C(night > 0.5 ? '#1c2740' : '#aeb7c1').multiplyScalar(night > 0.5 ? 1 : lerp(0.5, 1, b[5] / 4));
  U.uOvercast.value = over;
  U.uHorizon.value.copy(mix(1).lerp(g, over * 0.8));
  U.uZenith.value.copy(mix(2).lerp(g.clone().multiplyScalar(0.75), over * 0.85));
  U.uGlow.value.copy(mix(3)).multiplyScalar((1 - over * 0.85) * (night > 0.5 ? 0.3 : 0.7));
  U.uSunCol.value.copy(mix(4)).lerp(C('#dfe6ee'), over * 0.6);
  U.uHaze.value = 1.15 / w.haze;
  U.uCloud.value = w.cloud;
  U.uNight.value = night;
  U.uLowFog.value = h > 5 && h < 9 ? 0.2 : 0.05;
  U.uSnowLine.value = 1010 - w.snow * 330;
  U.uWind.value.set(w.wx, w.wz);
  return { sun: lerp(a[5], b[5], t) * (1 - over * 0.72), sky: lerp(a[6], b[6], t) * (1 + over * 0.35), night };
}
