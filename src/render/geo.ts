import * as THREE from 'three';
const nm = new THREE.Matrix3(),
  cube = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
  CUBE_P = cube.attributes.position.array,
  CUBE_N = cube.attributes.normal.array,
  euler = new THREE.Euler(),
  turned = new THREE.Matrix4(),
  paints = new Map<THREE.ColorRepresentation, THREE.Color>();
const turn = (rx: number, ry: number, rz: number) => turned.makeRotationFromEuler(euler.set(rx, ry, rz, 'YXZ'));
function paint(c: THREE.ColorRepresentation): THREE.Color {
  if (typeof c === 'object') return c;
  let q = paints.get(c);
  if (!q) paints.set(c, (q = new THREE.Color(c)));
  return q;
}
/** Collects coloured triangles from simple shapes into one mesh. */
export class Builder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  /** What the surface is made of; shaders read it as `aKind`. */ kind = 0;
  kinds: number[] = [];
  add(
    g: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    m?: THREE.Matrix4,
    tint?: (x: number, y: number, z: number) => number,
  ): this {
    const p = g.attributes.position.array,
      n = g.attributes.normal.array,
      ix = g.index?.array,
      N = ix ? ix.length : p.length / 3,
      c = paint(color),
      e = m?.elements;
    if (m) nm.getNormalMatrix(m);
    const f = nm.elements;
    for (let i = 0; i < N; i++) {
      const o = (ix ? ix[i] : i) * 3;
      let x = p[o],
        y = p[o + 1],
        z = p[o + 2],
        a = n[o],
        b = n[o + 1],
        d = n[o + 2];
      if (e) {
        const x0 = x,
          y0 = y,
          a0 = a,
          b0 = b;
        x = e[0] * x0 + e[4] * y0 + e[8] * z + e[12];
        y = e[1] * x0 + e[5] * y0 + e[9] * z + e[13];
        z = e[2] * x0 + e[6] * y0 + e[10] * z + e[14];
        a = f[0] * a0 + f[3] * b0 + f[6] * d;
        b = f[1] * a0 + f[4] * b0 + f[7] * d;
        d = f[2] * a0 + f[5] * b0 + f[8] * d;
        const l = 1 / (Math.sqrt(a * a + b * b + d * d) || 1);
        a *= l;
        b *= l;
        d *= l;
      }
      const k = tint ? tint(x, y, z) : 1;
      this.pos.push(x, y, z);
      this.nor.push(a, b, d);
      this.col.push(c.r * k, c.g * k, c.b * k);
      this.kinds.push(this.kind);
    }
    return this;
  }
  box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: THREE.ColorRepresentation,
    ry = 0,
    rx = 0,
    rz = 0,
  ) {
    return this.slab(w, h, d, 0, 0, 0, turn(rx, ry, rz).setPosition(x, y, z), color);
  }
  /**
   * A w by h by d box centred on (x, y, z), then moved by `m`, which may only turn and shift. Every box is the same cube,
   * stretched: far quicker than making a new shape for each plank.
   */
  slab(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Matrix4, color: THREE.ColorRepresentation) {
    const e = m.elements,
      c = paint(color);
    for (let i = 0; i < CUBE_P.length; i += 3) {
      const px = CUBE_P[i] * w + x,
        py = CUBE_P[i + 1] * h + y,
        pz = CUBE_P[i + 2] * d + z,
        nx = CUBE_N[i],
        ny = CUBE_N[i + 1],
        nz = CUBE_N[i + 2];
      this.pos.push(
        e[0] * px + e[4] * py + e[8] * pz + e[12],
        e[1] * px + e[5] * py + e[9] * pz + e[13],
        e[2] * px + e[6] * py + e[10] * pz + e[14],
      );
      this.nor.push(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz);
      this.col.push(c.r, c.g, c.b);
      this.kinds.push(this.kind);
    }
    return this;
  }
  rod(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    r: number,
    color: THREE.ColorRepresentation,
    r2 = r,
    seg = 8,
  ) {
    const a = new THREE.Vector3(ax, ay, az),
      b = new THREE.Vector3(bx, by, bz),
      d = b.clone().sub(a),
      L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return this.add(
      new THREE.CylinderGeometry(r2, r, L, seg),
      color,
      new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)),
    );
  }
  ball(r: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, sx = 1, sy = 1, sz = 1, seg = 12) {
    return this.add(
      new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7)),
      color,
      new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)),
    );
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.kinds.some((k) => k)) g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kinds, 1));
    return g;
  }
}
export const mat = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(s, s, s),
  );
