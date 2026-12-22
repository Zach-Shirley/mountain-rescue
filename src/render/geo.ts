import * as THREE from 'three';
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
    const q = g.index ? g.toNonIndexed() : g.clone(),
      c = new THREE.Color(color);
    if (m) q.applyMatrix4(m);
    const p = q.attributes.position,
      n = q.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        k = tint ? tint(x, y, z) : 1;
      this.pos.push(x, y, z);
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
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
    return this.add(new THREE.BoxGeometry(w, h, d), color, mat(x, y, z, rx, ry, rz));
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
