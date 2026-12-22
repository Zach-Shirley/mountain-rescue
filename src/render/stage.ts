// Draws a Game. Reads its state, never changes it.
import * as THREE from 'three';
import { AIRCRAFT, type AircraftId } from '../sim/aircraft.ts';
import { aglOf, goalOf, washFloor, type Game, type GameEvent, type Goal } from '../sim/game.ts';
import { standHeight } from '../sim/heli.ts';
import { approach, clamp, dist2, hypot2, lerp, smooth, wrapAngle, type V3 } from '../sim/math.ts';
import { hookPos } from '../sim/winch.ts';
import type { World } from '../sim/world.ts';
import { CableView, Figure, makeBucket, makeCargo, makeRaft, makeTent } from './actors.ts';
import { Puffs, Snowfall, makeBeacon, makeBeam } from './effects.ts';
import { HeliView, glowSprite } from './heliView.ts';
import { Forest, makeBuildings } from './scenery.ts';
import { U, castMountainShadows, noiseTexture, setMood, shadeTexture, type Mood } from './shared.ts';
import { makeSky, makeWater } from './sky.ts';
import { TerrainView } from './terrainView.ts';

export type Quality = 'low' | 'medium' | 'high';
export type CamMode = 'auto' | 'chase' | 'winch' | 'nose';
export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, 1, 0.5, 26000);
  world: World;
  private terrain: TerrainView;
  private forest: Forest;
  private cabins: THREE.Group[] = [];
  private village: (p: THREE.Vector3) => void = () => {};
  private sun = new THREE.DirectionalLight('#fff', 3);
  private hemi = new THREE.HemisphereLight('#fff', '#444', 1);
  private shade = shadeTexture();
  private craft = new Map<AircraftId, HeliView>();
  heli: HeliView | null = null;
  private cable = new CableView();
  private medic = new Figure('crew', true);
  private people = new Map<string, { f: Figure; raft: THREE.Mesh | null; flare: THREE.Sprite }>();
  private cargo = new Map<string, THREE.Mesh>();
  private bucket = makeBucket();
  private tents: THREE.Mesh[] = [];
  private puffs = new Puffs();
  private snow = new Snowfall();
  private beam = makeBeam();
  private beacon = makeBeacon();
  private ring: THREE.Mesh;
  private mood: Mood = { sun: 3, sky: 1, night: 0 };
  private baseHaze = 1 / 6000;
  private t = 0;
  private emit = 0;
  private camP = new THREE.Vector3();
  private camL = new THREE.Vector3();
  private camYaw = 0;
  private blend = 0;
  private snapCam = true;
  orbit = { x: 0, y: 0, hold: 0 };
  private shakeT = 0;
  private gone = false;
  private quality: Quality = 'high';
  /** Auto: starts from the graphics chip's name, then `pace` moves the picture size to hold the frame rate. */ private auto = false;
  private px = 2.6e6;
  private top = 2.6e6;
  private roof = 1e9;
  private lap: number[] = [];
  private skip = 60;
  private good = 0;
  private frame: THREE.WebGLRenderTarget | null = null;
  private samples = 4;
  private copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private copy = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { t: { value: null } },
      vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'varying vec2 u; uniform sampler2D t; void main() { gl_FragColor = vec4(texture2D(t, u).rgb, 1.0); }',
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  private wreck = 0;
  private rise = 0.45;
  reducedMotion = false;
  dpr = 1;
  /** Set while the menus are up: a low, slow look at the parked aircraft. */ hero: number | null = null;
  private hourSet = -1;
  private moodAt = -9;
  constructor(canvas: HTMLCanvasElement, world: World) {
    this.world = world;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.92;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    if (!U.uNoise.value) U.uNoise.value = noiseTexture();
    U.uShade.value = this.shade;
    this.scene.fog = new THREE.FogExp2('#fff', 0.0001);
    this.terrain = new TerrainView(world.terrain);
    this.forest = new Forest(world);
    this.scene.add(this.terrain.group, this.forest.group, makeWater(world.terrain, this.terrain.heightTex), makeSky());
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    s.shadow.bias = -0.0006;
    s.shadow.normalBias = 0.12;
    s.shadow.camera.near = 1;
    s.shadow.camera.far = 900;
    this.scene.add(
      s,
      s.target,
      this.hemi,
      this.cable.mesh,
      this.medic.group,
      this.bucket,
      this.puffs.points,
      this.snow.points,
      this.beam,
      this.beacon,
    );
    const rg = new THREE.RingGeometry(0.93, 1, 56);
    rg.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(
      rg,
      new THREE.MeshBasicMaterial({
        color: '#ff6a55',
        transparent: true,
        opacity: 0.9,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    this.ring.renderOrder = 8;
    this.ring.visible = false;
    this.scene.add(this.ring);
  }
  /** What the graphics chip's name says about its speed. */
  private chip(): 'small' | 'big' | 'none' | 'unknown' {
    const gl = this.renderer.getContext(),
      e = gl.getExtension('WEBGL_debug_renderer_info'),
      n = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    if (/swiftshader|llvmpipe|basic render/i.test(n)) return 'none';
    if (/nvidia|geforce|rtx|radeon rx|\barc\b/i.test(n)) return 'big';
    return /intel|uhd|iris|radeon(\(tm\))? (vega \d+ )?graphics|mali|adreno/i.test(n) ? 'small' : 'unknown';
  }
  /** Starts building every shader at once, in the background, for the exact way `draw` uses them. */
  prepare(): Promise<unknown> {
    const r = this.renderer;
    r.setRenderTarget(this.frame);
    const p = r.compileAsync(this.scene, this.camera);
    r.setRenderTarget(null);
    return p;
  }
  /** The village takes the longest to build, so it comes after the first shaders have been sent off. */
  addVillage() {
    const b = makeBuildings(this.world);
    this.cabins = b.cabins;
    this.village = b.update;
    this.scene.add(b.group);
  }
  setQuality(set: Quality | 'auto') {
    const chip = set === 'auto' ? this.chip() : 'unknown',
      weak = chip === 'none' || (set === 'auto' && matchMedia('(pointer: coarse)').matches),
      q: Quality = set === 'auto' ? (weak ? 'low' : 'high') : set;
    this.auto = set === 'auto';
    this.quality = q;
    this.top = q === 'high' ? 2.6e6 : q === 'medium' ? 1.5e6 : 0.8e6;
    this.px = chip === 'small' && !weak ? 1.25e6 : this.top;
    this.roof = 1e9;
    this.good = 0;
    this.skip = 60;
    this.lap.length = 0;
    this.samples = chip === 'small' || q === 'low' ? 2 : 4;
    this.dpr = q === 'high' ? 1.5 : q === 'medium' ? 1 : 0.75;
    this.terrain.detail = q === 'high' ? (chip === 'small' ? 1 : 1.25) : q === 'medium' ? 0.95 : 0.7;
    this.forest.far = q === 'high' ? 2700 : q === 'medium' ? 1800 : 1000;
    this.forest.nearD = q === 'high' ? 340 : q === 'medium' ? 200 : 90;
    this.forest.heroR = q === 'high' ? 150 : q === 'medium' ? 95 : 45;
    this.sun.castShadow = q !== 'low';
    const m = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== m) {
      this.sun.shadow.mapSize.set(m, m);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.resize();
  }
  resize() {
    const w = innerWidth,
      h = innerHeight,
      cap = this.px;
    let d = Math.min(this.dpr * (w * h < 5e5 ? 1.35 : 1), devicePixelRatio || 1);
    if (w * h * d * d > cap) d = Math.sqrt(cap / (w * h));
    this.renderer.setPixelRatio(d);
    this.renderer.setSize(w, h, false);
    const c = this.renderer.domElement;
    if (this.frame && this.frame.samples !== this.samples) {
      this.frame.dispose();
      this.frame = null;
    }
    if (this.frame) this.frame.setSize(c.width, c.height);
    else {
      const f = new THREE.WebGLRenderTarget(c.width, c.height, {
        samples: this.samples,
        colorSpace: THREE.SRGBColorSpace,
        internalFormat: 'RGBA8',
        resolveDepthBuffer: false,
      });
      // three.js then finishes colours in each material, exactly as when drawing straight to the screen
      (f as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
      this.frame = f;
      this.copy.material.uniforms.t.value = f.texture;
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Called with the real time of every frame. Holds about 40 frames a second or better by changing the picture size a little
   * at a time. Only Auto makes it larger again, and never back to a size that was too slow.
   */
  pace(ms: number) {
    if (!this.auto || ms > 250) return;
    if (this.skip > 0) {
      this.skip--;
      return;
    }
    const L = this.lap;
    L.push(ms);
    if (L.length < 48) return;
    L.sort((a, b) => a - b);
    let m = 0;
    for (let i = 0; i < 43; i++) m += L[i] / 43; // the slowest few are hitches, not the pace
    L.length = 0;
    const full = innerWidth * innerHeight * Math.min(this.dpr, devicePixelRatio || 1) ** 2,
      top = Math.min(this.top, full),
      now = Math.min(this.px, full),
      low = Math.min(top, Math.max(4e5, Math.min(full, 2.1e6) * 0.36)),
      set = (px: number) => {
        this.px = px;
        this.skip = 12;
        this.good = 0;
        this.resize();
      };
    if (m > 22 && now > low * 1.02) {
      this.roof = now * 0.97;
      set(Math.max(low, now * Math.max(0.74, 20.5 / m)));
    } else if (m < 17.6 && now < Math.min(top, this.roof) * 0.98) {
      if (++this.good > 7) set(Math.min(now * 1.15, top, this.roof));
    } else this.good = 0;
  }

  load(g: Game) {
    for (const p of this.people.values()) {
      this.scene.remove(p.f.group, p.flare);
      if (p.raft) this.scene.remove(p.raft);
    }
    for (const c of this.cargo.values()) this.scene.remove(c);
    for (const t of this.tents) this.scene.remove(t);
    this.people.clear();
    this.cargo.clear();
    this.tents = [];
    if (this.heli) this.scene.remove(this.heli.group);
    let v = this.craft.get(g.heli.type);
    if (!v) this.craft.set(g.heli.type, (v = new HeliView(g.heli.type)));
    this.heli = v;
    this.scene.add(v.group);
    for (const p of g.people) this.addPerson(p.id, p.look, p.raft);
    for (const c of g.cargo) {
      const m = makeCargo();
      this.cargo.set(c.id, m);
      this.scene.add(m);
    }
    const tent = (x: number, z: number, a: number) => {
      const t = makeTent();
      t.position.set(x, this.world.terrain.height(x, z), z);
      t.rotation.y = a;
      this.tents.push(t);
      this.scene.add(t);
    };
    if (g.fires.length) {
      tent(-508, 1000, 0.6);
      tent(-532, 1004, 2);
    }
    if (g.mission === 'whiteout') {
      tent(1282, -1302, 0.4);
      tent(1297, -1304, 1.7);
    }
    this.puffs.clear();
    this.snapCam = true;
    this.gone = false;
    this.wreck = 0;
    this.hourSet = -1;
    this.moodAt = -9;
    this.orbit.x = this.orbit.y = 0;
  }
  addPerson(id: string, look: Game['people'][0]['look'], raft: boolean) {
    const f = new Figure(look),
      flare = glowSprite('#ff5a3c', 5),
      r = raft ? makeRaft() : null;
    this.people.set(id, { f, raft: r, flare });
    this.scene.add(f.group, flare);
    if (r) this.scene.add(r);
  }

  event(e: GameEvent, g: Game) {
    const p = e.p;
    if (e.type === 'water' && p) {
      const h = hookPos(g.winch);
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * 6.28,
          r = Math.random() * 2.2;
        this.puffs.add(
          h.x + Math.cos(a) * r,
          h.y - Math.random() * 3,
          h.z + Math.sin(a) * r,
          g.winch.hookV.x * 0.8 + Math.cos(a) * r,
          -2 - Math.random() * 5,
          g.winch.hookV.z * 0.8 + Math.sin(a) * r,
          2.4,
          1.4,
          5,
          0.75,
          0.85,
          0.92,
          0.5,
          { fall: 8, drag: 0.15 },
        );
      }
    }
    if (e.type === 'fireout' && p === undefined) {
      const f = g.fires.find((q) => q.id === e.id);
      if (f)
        for (let i = 0; i < 40; i++)
          this.puffs.add(
            f.p.x + (Math.random() - 0.5) * 9,
            f.p.y + 1,
            f.p.z + (Math.random() - 0.5) * 9,
            0,
            3 + Math.random() * 4,
            0,
            5,
            3,
            12,
            0.8,
            0.8,
            0.82,
            0.4,
          );
    }
    if (e.type === 'crash') {
      const h = g.heli.p;
      this.wreck = 6;
      for (let i = 0; i < 70; i++) {
        const a = Math.random() * 6.28,
          r = Math.random() * 9;
        this.puffs.add(h.x, h.y, h.z, Math.cos(a) * r, Math.random() * 7, Math.sin(a) * r, 1.6, 2, 7, 1, 0.45, 0.12, 0.8, {
          hot: true,
        });
        this.puffs.add(
          h.x,
          h.y,
          h.z,
          Math.cos(a) * r * 0.7,
          2 + Math.random() * 6,
          Math.sin(a) * r * 0.7,
          6,
          3,
          16,
          0.1,
          0.1,
          0.11,
          0.7,
        );
      }
    }
  }

  draw(g: Game, dt: number, cam: CamMode, showGoal = true): { goal: Goal } {
    if (this.gone) return { goal: goalOf(g, this.world) };
    this.t += dt;
    const h = g.heli,
      A = AIRCRAFT[h.type],
      wx = g.weather,
      v = this.heli!;
    U.uTime.value = this.t;
    if (this.hourSet !== wx.hour || Math.abs(this.t - this.moodAt) > 1.5) {
      this.mood = setMood(wx);
      this.baseHaze = U.uHaze.value;
      this.moodAt = this.t;
      if (this.hourSet !== wx.hour) {
        castMountainShadows(this.world.terrain, U.uSun.value, this.shade);
        this.hourSet = wx.hour;
      }
      this.sun.color.copy(U.uSunCol.value);
      this.sun.intensity = this.mood.sun;
      this.hemi.color.copy(U.uZenith.value).lerp(U.uHorizon.value, 0.55);
      const m = Math.max(this.hemi.color.r, this.hemi.color.g, this.hemi.color.b, 0.02);
      this.hemi.color.multiplyScalar(1 / m);
      this.hemi.groundColor.set(this.mood.night > 0.5 ? '#1c2230' : '#6b6a62');
      this.hemi.intensity = this.mood.sky * (this.mood.night > 0.5 ? 0.75 : 1.15);
    }
    U.uHaze.value = this.baseHaze + g.dust * g.dust * 0.03;
    const agl = aglOf(g, this.world),
      goal = goalOf(g, this.world),
      hk = hookPos(g.winch);
    U.uHeli.value.set(h.p.x, h.p.y, h.p.z, clamp(1 - agl / (26 * A.wash), 0, 1) * h.power * 1.4);

    // Aircraft
    v.group.position.set(h.p.x, h.p.y, h.p.z);
    const sh = h.shake * 0.02;
    v.group.rotation.set(-h.tf + Math.sin(this.t * 47) * sh, -h.yaw, -h.tr + Math.sin(this.t * 53) * sh);
    v.update(dt, this.t, h.dead ? 0 : h.rotor, Math.max(this.mood.night, U.uOvercast.value * 0.6));
    v.group.visible = cam !== 'nose';
    // Line and hook
    const out = g.winch.len > 1.6,
      held = g.people.find((p) => p.state === 'onhook'),
      slung = g.cargo.find((c) => c.state === 'hook');
    this.cable.mesh.visible = out;
    if (out) this.cable.update(g.winch.pos, this.renderer.domElement.height, this.camera.fov);
    this.bucket.visible = !!g.bucket && g.fires.some((f) => f.hp > 0);
    this.bucket.position.set(hk.x, hk.y - 1.9, hk.z);
    this.medic.group.visible = (out && !g.bucket?.on) || (out && !this.bucket.visible);
    if (slung) this.medic.group.visible = false;
    this.medic.group.position.set(hk.x + (held ? 0.35 : 0), hk.y - 1.75 + (g.winch.touching ? 0.1 : 0), hk.z);
    this.medic.group.rotation.y = Math.sin(this.t * 0.5) * 0.7;
    this.medic.pose(this.t, g.winch.touching && !held ? 'walk' : 'hang');
    for (const p of g.people) {
      const q = this.people.get(p.id);
      if (!q) continue;
      const on =
        p.state === 'waiting' ||
        p.state === 'walking' ||
        p.state === 'onhook' ||
        p.state === 'dead' ||
        (p.state === 'hidden' && dist2(p.p, h.p) < 300);
      q.f.group.visible = on && p.state !== 'dead';
      if (q.raft) {
        q.raft.visible = p.state !== 'aboard' && p.state !== 'safe' ? true : q.raft.visible;
        if (p.state !== 'onhook' && p.state !== 'aboard' && p.state !== 'safe') {
          q.raft.position.set(p.p.x, p.p.y, p.p.z);
          q.raft.rotation.y = Math.atan2(p.v.x, p.v.z) * 0.3 + p.home.x;
          q.raft.rotation.z = Math.sin(this.t * 1.3) * 0.06;
        }
      }
      q.f.group.position.set(
        p.p.x - (p.state === 'onhook' ? 0.3 : 0),
        p.p.y - (p.raft && p.state === 'waiting' ? 0.55 : 0),
        p.p.z,
      );
      const to = Math.atan2(h.p.x - p.p.x, h.p.z - p.p.z) + Math.PI;
      q.f.group.rotation.y = to;
      q.f.pose(this.t + p.home.x, p.state === 'onhook' ? 'hang' : p.state === 'walking' ? 'walk' : p.raft ? 'sit' : 'wave');
      q.flare.visible = p.state === 'waiting' && (this.mood.night > 0.3 || wx.haze < 3000 || dist2(p.p, h.p) > 90) && showGoal;
      q.flare.position.set(p.p.x + 1.2, p.p.y + 1, p.p.z);
      q.flare.scale.setScalar(clamp(dist2(p.p, h.p) / 60, 1.6, 9) * (0.85 + 0.15 * Math.sin(this.t * 17)));
      if (q.flare.visible && Math.random() < dt * 5 && dist2(p.p, h.p) < 900)
        this.puffs.add(p.p.x + 1.2, p.p.y + 1, p.p.z, g.wind.x * 0.3, 1.6, g.wind.z * 0.3, 7, 1, 9, 0.85, 0.24, 0.12, 0.35, {
          drag: 0.02,
        });
    }
    for (const c of g.cargo) {
      const m = this.cargo.get(c.id);
      if (!m) continue;
      m.visible = c.state !== 'later' && c.state !== 'broken';
      m.position.set(c.p.x, c.p.y - (c.state === 'hook' ? 1.6 : 0), c.p.z);
      if (c.state === 'hook') m.rotation.y += dt * 0.25;
    }
    g.people.forEach((p) => {
      if (p.cabin) {
        const k = this.cabins.reduce((a, c) =>
          hypot2(c.position.x - p.home.x, c.position.z - p.home.z) < hypot2(a.position.x - p.home.x, a.position.z - p.home.z)
            ? c
            : a,
        );
        const s = 0.9 + wx.wind * 0.11;
        k.rotation.z = (Math.sin(g.t * 0.85) * s) / 7;
        k.rotation.x = (Math.sin(g.t * 0.62 + 1) * s * 0.6) / 7;
      }
    });
    this.particles(g, dt, agl);

    // Lamp
    const night = this.mood.night,
      big = h.kit.includes('light'),
      lampOn = (night > 0.25 || wx.haze < 2000) && !h.dead ? (big ? 1 : 0.4) : 0;
    U.uLampOn.value = lampOn;
    const fx = Math.sin(h.yaw),
      fz = -Math.cos(h.yaw),
      L = U.uLampPos.value.set(h.p.x + fx * 1.6, h.p.y - 1, h.p.z + fz * 1.6);
    let aim = new THREE.Vector3(h.p.x + fx * (14 + agl * 0.35), h.p.y - agl - 2, h.p.z + fz * (14 + agl * 0.35));
    if (big && dist2(goal.p, h.p) < 170 && goal.kind !== 'search') aim.set(goal.p.x, goal.p.y, goal.p.z);
    aim = aim.sub(L).normalize();
    U.uLampDir.value.lerp(aim, 1 - Math.exp(-5 * dt)).normalize();
    this.beam.visible = lampOn > 0;
    if (lampOn) {
      const len = Math.min(170, (h.p.y - (h.p.y - agl - standHeight(h))) / Math.max(0.15, -U.uLampDir.value.y));
      this.beam.position.copy(L);
      this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), U.uLampDir.value);
      this.beam.scale.set(len * 0.2, len, len * 0.2);
      (this.beam.material as THREE.ShaderMaterial).uniforms.uK.value =
        lampOn * (0.35 + Math.min(1.4, 900 / wx.haze) + wx.snow * 0.5);
    }

    // Goal markers
    const gd = dist2(goal.p, h.p),
      landing = goal.kind === 'land' || goal.kind === 'deliver' || goal.kind === 'home' || goal.kind === 'place';
    this.beacon.visible = showGoal && (goal.kind !== 'home' || g.endless) && gd > 25 && goal.kind !== 'search';
    this.beacon.position.set(goal.p.x, goal.p.y - 1, goal.p.z);
    const br = Math.max(1.4, gd / 160);
    this.beacon.scale.set(br, 60 + gd * 0.16, br);
    const bm = (this.beacon.material as THREE.ShaderMaterial).uniforms;
    bm.uK.value = smooth(25, 90, gd) * lerp(0.75, 0.5, night);
    (bm.uC.value as THREE.Color).set(landing && goal.kind !== 'land' ? '#5ad1ff' : '#ff5a4a');
    this.ring.visible =
      showGoal &&
      (goal.kind === 'winch' ||
        goal.kind === 'sling' ||
        goal.kind === 'fire' ||
        goal.kind === 'place' ||
        goal.kind === 'search') &&
      gd < (goal.kind === 'search' ? 1600 : 220) &&
      !held;
    const rr = goal.kind === 'search' ? goal.r : goal.kind === 'winch' ? 3.2 : goal.kind === 'sling' ? 3.6 : goal.r;
    this.ring.scale.setScalar(rr * (1 + Math.sin(this.t * 3) * 0.03));
    this.ring.position.set(goal.p.x, goal.kind === 'search' ? h.p.y - 25 : goal.p.y + 0.4, goal.p.z);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = goal.kind === 'search' ? 0.25 : 0.8;

    this.moveCamera(g, dt, cam, agl, goal);
    this.camera.updateMatrixWorld();
    this.terrain.update(this.camera);
    this.forest.update(this.camera);
    this.village(this.camera.position);
    const size = clamp(38 + agl * 0.9, 42, 190),
      sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - size) > 3) {
      sc.left = sc.bottom = -size;
      sc.right = sc.top = size;
      sc.updateProjectionMatrix();
    }
    const texel = (size * 2) / this.sun.shadow.mapSize.x,
      S = U.uSun.value;
    const low = Math.max(0.2, S.y),
      gx = h.p.x - (S.x / low) * Math.min(agl, 90) * 0.5,
      gz = h.p.z - (S.z / low) * Math.min(agl, 90) * 0.5;
    this.sun.target.position.set(Math.round(gx / texel) * texel, h.p.y - Math.min(agl, 90) * 0.5, Math.round(gz / texel) * texel);
    this.sun.position.copy(this.sun.target.position).addScaledVector(S, 420);
    const r = this.renderer;
    r.info.reset();
    r.setRenderTarget(this.frame);
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    r.render(this.copy, this.copyCam);
    return { goal };
  }

  private particles(g: Game, dt: number, agl: number) {
    const h = g.heli,
      A = AIRCRAFT[h.type],
      w = this.world,
      P = this.puffs,
      reach = 13 * A.wash,
      k = clamp(1 - agl / reach, 0, 1) * h.power * (h.dead ? 0 : 1);
    this.emit += dt * k * (this.quality === 'low' ? 26 : 60);
    const water = w.isLake(h.p.x, h.p.z),
      snow = !water && w.snowAt(h.p.x, h.p.z, g.weather.snow > 0.3 ? 0.5 : 0),
      gy = w.surface(h.p.x, h.p.z);
    while (this.emit > 1) {
      this.emit--;
      const a = Math.random() * 6.283,
        r = A.rotor * (0.5 + Math.random() * 0.7),
        sp = 5 + Math.random() * 7,
        x = h.p.x + Math.cos(a) * r,
        z = h.p.z + Math.sin(a) * r,
        y = w.surface(x, z) + 0.3;
      if (Math.abs(y - gy) > 8) continue;
      if (snow)
        P.add(x, y, z, Math.cos(a) * sp, 0.8 + Math.random() * 2.4, Math.sin(a) * sp, 1.9, 1.6, 6.5, 0.95, 0.97, 1, 0.42 * k);
      else if (water)
        P.add(
          x,
          y,
          z,
          Math.cos(a) * sp,
          0.5 + Math.random() * 1.4,
          Math.sin(a) * sp,
          0.8,
          0.35,
          2.3,
          0.85,
          0.92,
          0.95,
          0.17 * k,
          { fall: 2 },
        );
      else if (Math.random() < 0.35)
        P.add(
          x,
          y,
          z,
          Math.cos(a) * sp * 0.8,
          0.4 + Math.random(),
          Math.sin(a) * sp * 0.8,
          1.5,
          0.8,
          4,
          0.5,
          0.44,
          0.34,
          0.15 * k,
        );
    }
    for (const f of g.fires)
      if (f.hp > 0 && hypot2(f.p.x - h.p.x, f.p.z - h.p.z) < 1500) {
        const n = dt * (12 + 30 * f.hp);
        for (let i = 0; i < n || Math.random() < n - i; i++) {
          const a = Math.random() * 6.28,
            r = Math.random() * 7 * Math.sqrt(f.hp),
            x = f.p.x + Math.cos(a) * r,
            z = f.p.z + Math.sin(a) * r,
            y = w.terrain.height(x, z) + 0.3;
          if (Math.random() < 0.72)
            P.add(
              x,
              y,
              z,
              g.wind.x * 0.25,
              3 + Math.random() * 4.5,
              g.wind.z * 0.25,
              0.75 + Math.random() * 0.5,
              1.8 + f.hp * 1.6,
              0.4,
              1,
              0.2 + Math.random() * 0.17,
              0.02,
              0.6,
              { hot: true, drag: 0.1 },
            );
          else
            P.add(x, y + 4, z, g.wind.x * 0.5, 4 + Math.random() * 3, g.wind.z * 0.5, 6, 3, 17, 0.2, 0.19, 0.18, 0.4 * f.hp, {
              drag: 0.04,
            });
        }
      }
    if (h.dead && this.wreck > 0) {
      this.wreck -= dt;
      P.add(h.p.x, h.p.y, h.p.z, g.wind.x * 0.4, 4, g.wind.z * 0.4, 5, 2, 12, 0.08, 0.08, 0.09, 0.6, { drag: 0.05 });
    } else if (h.hull < 40 && !h.dead && Math.random() < dt * 14)
      P.add(h.p.x, h.p.y + 1, h.p.z, h.v.x * 0.4, 0.5, h.v.z * 0.4, 2, 0.8, 4, 0.25, 0.25, 0.27, 0.35);
    const pxs = this.renderer.domElement.height / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    P.update(dt, pxs);
    this.snow.update(dt, g.weather.snow, g.wind.x, g.wind.z, pxs);
  }

  private moveCamera(g: Game, dt: number, mode: CamMode, agl: number, goal: Goal) {
    const h = g.heli,
      s = AIRCRAFT[h.type].size,
      sp = hypot2(h.v.x, h.v.z),
      out = g.winch.len > 3.5,
      C = this.camera;
    if (this.hero !== null) {
      const a = this.hero,
        wide = C.aspect > 1,
        d = (wide ? 15.5 : 19) * s,
        px = h.p.x + Math.sin(a) * d,
        pz = h.p.z + Math.cos(a) * d,
        side = wide ? 3.6 * s : 0;
      C.position.set(px, Math.max(h.p.y + 0.6, this.world.surface(px, pz) + 1.5), pz);
      C.lookAt(h.p.x - Math.cos(a) * side, h.p.y + (wide ? 2.5 : -1.5) * s, h.p.z + Math.sin(a) * side);
      this.fov(50);
      this.snapCam = true;
      return;
    }
    const lift = goal.kind === 'winch' || goal.kind === 'sling' || goal.kind === 'fire' || goal.kind === 'place',
      near = lift && dist2(goal.p, h.p) < (this.blend > 0.5 ? 45 : 30) && sp < 9 && agl > 6;
    const want = mode === 'winch' || (mode === 'auto' && sp < 16 && (out || near)) ? 1 : 0;
    this.blend = approach(this.blend, want, 2.4, dt);
    this.orbit.hold -= dt;
    if (this.orbit.hold < 0 && !(want && mode !== 'chase')) {
      this.orbit.x = approach(this.orbit.x, 0, 2.5, dt);
      this.orbit.y = approach(this.orbit.y, 0, 2.5, dt);
    }
    this.camYaw += wrapAngle(h.yaw - this.camYaw) * (1 - Math.exp(-(want ? 1.5 : 3.2) * dt));
    if (this.snapCam) this.camYaw = h.yaw;
    if (mode === 'nose') {
      const fx = Math.sin(h.yaw),
        fz = -Math.cos(h.yaw),
        y = this.orbit;
      C.position.set(h.p.x + fx * 2.2 * s, h.p.y + 0.35, h.p.z + fz * 2.2 * s);
      C.rotation.set(-h.tf * 0.8 - 0.08 - y.y, -h.yaw - y.x, -h.tr * 0.8, 'YXZ');
      this.fov(66 + sp * 0.1);
      this.snapCam = true;
      return;
    }
    // Look from higher up when a wall or a lip hides the person
    if (want && lift) {
      const back = 26 * s,
        bx = h.p.x - Math.sin(this.camYaw) * back,
        bz = h.p.z + Math.cos(this.camYaw) * back;
      let r = 0.45;
      for (const q of [0.45, 0.8, 1.3, 2.2]) {
        r = q;
        const by = h.p.y + back * q;
        let clear = true;
        for (let i = 3; i < 19 && clear; i++) {
          const t = i / 20;
          if (this.world.terrain.height(bx + (goal.p.x - bx) * t, bz + (goal.p.z - bz) * t) > by + (goal.p.y + 1.5 - by) * t)
            clear = false;
        }
        if (clear) break;
      }
      this.rise = approach(this.rise, r, 1.6, dt);
    } else this.rise = approach(this.rise, 0.45, 1.6, dt);
    const a = this.camYaw + this.orbit.x,
      B = this.blend,
      speed = clamp(sp / 50, 0, 1),
      drop = Math.min(Math.max(h.p.y - (lift && dist2(goal.p, h.p) < 45 ? goal.p.y : h.p.y - agl), 4), 60),
      small = innerHeight < 480 ? 1.3 : C.aspect < 1 ? 1.35 : 1,
      wd = clamp(drop / 1.2, 14 * s, 42) * small,
      wu = wd * this.rise,
      dist = lerp(lerp(15.5, 21, speed) * s, wd, B),
      up = lerp(4.6 * s, wu, B),
      pitch = this.orbit.y;
    const sx = -Math.sin(a),
      sz = Math.cos(a),
      rx = Math.cos(this.camYaw),
      rz = Math.sin(this.camYaw);
    const cd = dist * Math.cos(pitch),
      cu = up + dist * Math.sin(pitch),
      px = h.p.x + sx * cd + rx * 3.5 * s * B,
      pz = h.p.z + sz * cd + rz * 3.5 * s * B;
    let py = h.p.y + cu;
    py = Math.max(py, this.floor(px, pz) + 2.2);
    // Winch view: aircraft in the upper part of the picture, the ground below it in the lower part
    const hk = hookPos(g.winch),
      mid = (Math.atan2(wu, wd) + Math.atan2(wu + drop, wd)) / 2 + (innerHeight < 480 ? 0.07 : 0.03),
      wy = h.p.y + wu - wd * Math.tan(mid);
    const lx = lerp(h.p.x + Math.sin(this.camYaw) * 7 * s + h.v.x * 0.12, lerp(h.p.x, hk.x, 0.35), B),
      lz = lerp(h.p.z - Math.cos(this.camYaw) * 7 * s + h.v.z * 0.12, lerp(h.p.z, hk.z, 0.35), B),
      ly = lerp(h.p.y + 1.4 * s + h.v.y * 0.1, wy, B);
    if (this.snapCam) {
      this.camP.set(px, py, pz);
      this.camL.set(lx, ly, lz);
      this.snapCam = false;
    }
    const k = 1 - Math.exp(-7 * dt),
      kl = 1 - Math.exp(-9 * dt);
    // Follow with the aircraft's own motion so speed never drags the camera behind
    this.camP.x += h.v.x * dt;
    this.camP.y += h.v.y * dt;
    this.camP.z += h.v.z * dt;
    this.camL.x += h.v.x * dt;
    this.camL.y += h.v.y * dt;
    this.camL.z += h.v.z * dt;
    this.camP.x += (px - this.camP.x) * k;
    this.camP.y += (py - this.camP.y) * k;
    this.camP.z += (pz - this.camP.z) * k;
    this.camL.x += (lx - this.camL.x) * kl;
    this.camL.y += (ly - this.camL.y) * kl;
    this.camL.z += (lz - this.camL.z) * kl;
    C.position.copy(this.camP);
    const m = this.floor(C.position.x, C.position.z) + 1.6;
    if (C.position.y < m) C.position.y = m;
    if (!this.reducedMotion) {
      this.shakeT += dt * 30;
      const q = h.shake * 0.16 + speed * 0.012;
      C.position.x += Math.sin(this.shakeT * 1.3) * q;
      C.position.y += Math.sin(this.shakeT * 1.7 + 2) * q;
    }
    C.lookAt(this.camL);
    if (!this.reducedMotion) C.rotateZ(-h.tr * 0.16 * (1 - B));
    this.fov(lerp(57 + speed * 9, 62, B));
  }
  /** Ground or roof under the camera, so it never ends up inside a building. */
  private floor(x: number, z: number) {
    let m = this.world.surface(x, z);
    for (const b of this.world.boxesNear(x, z)) {
      const dx = x - b.x,
        dz = z - b.z,
        s = Math.sin(b.yaw),
        k = Math.cos(b.yaw);
      if (Math.abs(dx * k - dz * s) < b.hx + 1.5 && Math.abs(dx * s + dz * k) < b.hz + 1.5) m = Math.max(m, b.y + b.hy + 3);
    }
    return m;
  }
  private fov(f: number) {
    const v = this.camera.aspect < 1 ? Math.min(82, f * 1.25) : f;
    if (Math.abs(this.camera.fov - v) > 0.05) {
      this.camera.fov = v;
      this.camera.updateProjectionMatrix();
    }
  }
  /** Slow fly-around used behind the menus. */
  tour(g: Game, dt: number) {
    this.draw(g, dt, 'chase', false);
  }
  project(p: V3): { x: number; y: number; behind: boolean } {
    const v = new THREE.Vector3(p.x, p.y, p.z).project(this.camera),
      c = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(this.camera.matrixWorldInverse);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, behind: c.z > 0 };
  }
  setLost(v: boolean) {
    this.gone = v;
  }
}
export { washFloor };
