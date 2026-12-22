import * as THREE from 'three';
import { LAKE, RIVER, lakeField } from '../sim/layout.ts';
import type { Terrain } from '../sim/terrain.ts';
import { AIR, U } from './shared.ts';

export function makeSky(): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    uniforms: U,
    vertexShader: `varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; gl_Position.z = p.w * 0.99999; }`,
    fragmentShader: `varying vec3 vD; uniform vec3 uZenith, uSunCol; uniform float uTime, uOvercast; uniform sampler2D uNoise; uniform vec2 uWind; ${AIR}
    float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    void main() {
      vec3 d = normalize(vD); float up = max(d.y, 0.0); vec3 c = mix(skyTint(d), uZenith, 1.0 - exp(-up * 3.4)); float s = max(dot(d, uSun), 0.0); float clear = 1.0 - uOvercast;
      if (uNight > 0.01) { vec3 q = d * 190.0, i = floor(q); float h = hash(i); vec3 o = fract(q) - 0.5; float st = step(0.9965, h) * smoothstep(0.42, 0.05, length(o)) * (0.6 + 0.4 * sin(uTime * (1.0 + h * 3.0) + h * 90.0)); c += vec3(0.8, 0.88, 1.0) * st * uNight * clear * smoothstep(0.02, 0.2, d.y) * 1.3; float mb = texture2D(uNoise, d.xz / (d.y + 0.6) * 0.3).r; c += vec3(0.02, 0.026, 0.045) * uNight * clear * smoothstep(0.45, 0.85, mb) * smoothstep(0.0, 0.5, d.y); }
      float disc = mix(smoothstep(0.99985, 0.99993, s) * 26.0, smoothstep(0.99975, 0.99985, s) * 2.4, uNight); c += uSunCol * disc * clear * clear; c += uSunCol * pow(s, 260.0) * 0.6 * clear;
      // Cloud deck
      float base = uCloud - cameraPosition.y;
      if (d.y > 0.012 && base > 0.0) {
        float t = base / d.y; vec2 p = (cameraPosition.xz + d.xz * t) / 9000.0 + uWind * uTime * 0.00004; float n = texture2D(uNoise, p).r * 0.62 + texture2D(uNoise, p * 3.1 + 0.3).r * 0.26 + texture2D(uNoise, p * 9.7).r * 0.12;
        float cov = mix(0.56, 0.12, smoothstep(0.0, 0.75, uOvercast)); float a = smoothstep(cov, cov + 0.2, n); vec2 l = uSun.xz * 0.012; float n2 = texture2D(uNoise, p + l).r * 0.62 + texture2D(uNoise, (p + l) * 3.1 + 0.3).r * 0.26 + 0.06; float lit = clamp(0.62 + (n - n2) * 4.0, 0.15, 1.25);
        vec3 cc = mix(uHorizon * 0.62, uHorizon * 0.95 + uSunCol * 0.55 * (1.0 - uNight * 0.9), lit * clear + 0.25 * uOvercast) + uGlow * pow(s, 5.0) * 0.7; float far = exp(-t * uHaze * 0.55 - max(0.0, t - 9000.0) / 9000.0); c = mix(c, cc, a * far * 0.94);
      }
      if (base <= 0.0) c = mix(c, uHorizon * 1.05, smoothstep(0.0, -60.0, base) * smoothstep(-460.0, -340.0, base));
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const s = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 4), m);
  s.frustumCulled = false;
  s.renderOrder = 5;
  return s;
}

export function makeWater(T: Terrain, heightTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group(),
    pos: number[] = [],
    flow: number[] = [],
    S = 16;
  const quad = (a: number[][], f: number[]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...a[k]);
      flow.push(...f);
    }
  };
  for (let z = LAKE.z - 900; z < LAKE.z + 900; z += S)
    for (let x = LAKE.x - 900; x < LAKE.x + 900; x += S) {
      let any = false;
      for (const [a, b] of [
        [0, 0],
        [S, 0],
        [0, S],
        [S, S],
      ])
        if (lakeField(x + a, z + b) < 0.03) any = true;
      if (any) {
        const y = LAKE.level;
        quad(
          [
            [x, y, z],
            [x, y, z + S],
            [x + S, y, z + S],
            [x + S, y, z],
          ],
          [0, 0],
        );
      }
    }
  for (let i = 2; i < RIVER.length - 1; i++) {
    const a = RIVER[i],
      b = RIVER[i + 1];
    if (lakeField(a.x, a.z) < -0.02) continue;
    const q = (k: number) => {
      const p = RIVER[Math.max(0, k - 1)],
        n = RIVER[Math.min(RIVER.length - 1, k + 1)],
        l = Math.hypot(n.x - p.x, n.z - p.z),
        c = RIVER[k],
        w = c.w + 7;
      return [
        [c.x + ((n.z - p.z) / l) * w, c.y - 0.55, c.z - ((n.x - p.x) / l) * w],
        [c.x - ((n.z - p.z) / l) * w, c.y - 0.55, c.z + ((n.x - p.x) / l) * w],
      ];
    };
    const [a0, a1] = q(i),
      [b0, b1] = q(i + 1),
      l = Math.hypot(b.x - a.x, b.z - a.z);
    quad([a0, b0, b1, a1], [(b.x - a.x) / l, (b.z - a.z) / l]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  void T;
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    uniforms: { ...U, uH: { value: heightTex } },
    vertexShader: `attribute vec2 aFlow; varying vec3 vW; varying vec2 vF; void main() { vW = position; vF = aFlow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vW; varying vec2 vF; uniform highp sampler2D uH; uniform sampler2D uNoise, uShade; uniform float uTime, uLampOn, uOvercast; uniform vec3 uZenith, uSunCol, uLampPos, uLampDir; uniform vec4 uHeli; uniform vec2 uWind; ${AIR}
    float bed(vec2 p) { vec2 q = (p + 4096.0) / 4.0; ivec2 i = ivec2(q); vec2 f = fract(q); return mix(mix(texelFetch(uH, i, 0).r, texelFetch(uH, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uH, i + ivec2(0, 1), 0).r, texelFetch(uH, i + ivec2(1, 1), 0).r, f.x), f.y); }
    void main() {
      vec3 rel = vW - cameraPosition; float dist = length(rel); vec3 V = rel / dist; float depth = vW.y - bed(vW.xz); if (depth < -0.15) discard;
      vec2 fl = vF * uTime; float wind = clamp(length(uWind) / 14.0, 0.08, 1.0); vec2 a = (texture2D(uNoise, (vW.xz - fl * 3.0) / 41.0 + uTime * vec2(0.008, 0.005)).ba + texture2D(uNoise, (vW.zx - fl.yx * 2.0) / 17.0 - uTime * vec2(0.012, 0.009)).ba - 1.0);
      vec2 b = texture2D(uNoise, (vW.xz - fl * 3.4) / 5.3 + uTime * vec2(0.03, -0.02)).ba - 0.5; vec2 n = a * (0.12 + 0.3 * wind) + b * (0.1 + 0.3 * wind) * (1.0 - smoothstep(60.0, 500.0, dist)); n *= 1.0 - 0.7 * smoothstep(300.0, 2500.0, dist);
      vec2 hd = vW.xz - uHeli.xz; float hr = length(hd), wash = uHeli.w * smoothstep(40.0, 9.0, hr); vec2 od = hd / max(hr, 1.0); float spray = 0.0, broken = 0.0;
      n += texture2D(uNoise, vW.xz / 1.45 + uTime * vec2(-0.05, 0.07)).ba * (0.1 + 0.16 * wind) * (1.0 - smoothstep(15.0, 70.0, dist)) - (0.05 + 0.08 * wind) * (1.0 - smoothstep(15.0, 70.0, dist));
      if (wash > 0.01) { // Two copies of the pattern spread outward in turn, so it flows without ever stretching
        float wob = (texture2D(uNoise, vW.xz / 19.0 + uTime * 0.05).r - 0.5) * 3.2; float ring = sin((hr + wob) * 2.3 - uTime * 15.0), ring2 = sin((hr - wob * 1.3) * 5.1 - uTime * 21.0); n += od * (ring * 0.3 + ring2 * 0.22) * wash;
        for (int k = 0; k < 2; k++) { float ph = uTime * 0.85 + float(k) * 0.5, f = fract(ph), wt = 1.0 - abs(2.0 * f - 1.0), sd = floor(ph) * 0.37 + float(k) * 0.61; vec2 q = hd * exp(-0.62 * f) + sd * 31.0; vec4 a0 = texture2D(uNoise, q / 9.0), a1 = texture2D(uNoise, q / 3.1 + 0.37); vec4 a2 = texture2D(uNoise, q / 1.15 + 0.7); float lace = 1.0 - smoothstep(0.0, 0.24, abs(a0.r - 0.5)); lace = lace * 0.45 + 0.55 * (1.0 - smoothstep(0.0, 0.2, abs(a1.r - 0.5))); lace *= 0.35 + 1.0 * smoothstep(0.3, 0.7, a2.r); spray += wt * lace * smoothstep(0.36, 0.7, a1.g * 0.5 + a0.g * 0.5 + 0.12 * wash); broken += wt * a1.r; n += wt * (a1.ba - 0.5) * wash * 0.7; }
        float band = smoothstep(2.5, 8.0, hr) * smoothstep(30.0, 11.0, hr); spray = clamp(spray * (0.35 + 0.65 * (0.5 + 0.5 * ring)) * band * wash * 1.15 + band * wash * 0.2 * broken, 0.0, 0.85); }
      vec3 N = normalize(vec3(n.x, 1.0, n.y)); vec3 R = reflect(V, N); R.y = abs(R.y); vec3 sky = mix(skyTint(R), uZenith, 1.0 - exp(-R.y * 3.4)); float ridge = smoothstep(0.34, 0.12, R.y + (texture2D(uNoise, R.xz * 0.35).r - 0.5) * 0.2); sky = mix(sky, skyTint(R) * vec3(0.32, 0.37, 0.38), ridge * 0.75);
      float F = 0.03 + 0.97 * pow(1.0 - max(dot(-V, N), 0.0), 5.0); float shade = smoothstep(-7.0, 9.0, vW.y - texture2D(uShade, (vW.xz + 4096.0) / 8192.0).r); float light = mix(0.3 + 0.75 * shade * (1.0 - uOvercast * 0.5), 0.07, uNight);
      vec3 body = mix(vec3(0.16, 0.28, 0.24), vec3(0.012, 0.075, 0.095), smoothstep(0.0, 7.0, depth)) * light; body += vec3(0.02, 0.085, 0.08) * light * clamp(dot(n, -V.xz) * 1.6 + 0.12, 0.0, 1.0) * (1.0 - smoothstep(40.0, 260.0, dist)); vec3 c = mix(body, sky, F); vec3 H = normalize(uSun - V); c += uSunCol * pow(max(dot(N, H), 0.0), 420.0) * 9.0 * shade * (1.0 - uOvercast) * mix(1.0, 0.12, uNight);
      float foam = smoothstep(0.55, 0.05, depth) * smoothstep(0.35, 0.75, texture2D(uNoise, vW.xz / 7.0 + uTime * 0.02).r) + length(vF) * smoothstep(0.55, 0.95, texture2D(uNoise, (vW.xz - fl * 3.5) / 23.0).r * 0.6 + texture2D(uNoise, (vW.xz - fl * 3.1) / 6.0).r * 0.4) * 0.45; c = mix(c, vec3(0.8, 0.86, 0.88) * light, clamp(foam * 0.6 + spray, 0.0, 0.9));
      vec3 ld = vW - uLampPos; float ll = length(ld); c += vec3(1.0, 0.95, 0.84) * uLampOn * smoothstep(0.952, 0.982, dot(ld / ll, uLampDir)) * 90.0 / (ll * ll * 0.55 + 500.0) * (0.4 + 3.0 * abs(n.x));
      c = applyAir(c, rel, cameraPosition); gl_FragColor = vec4(c, smoothstep(-0.15, 0.5, depth));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  g.add(mesh);
  return g;
}
