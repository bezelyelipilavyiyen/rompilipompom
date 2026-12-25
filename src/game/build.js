// Geometry batching helpers: collect primitives per material and merge them
// into a handful of draw calls per object / city block.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export function mat4(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

/** Re-project UVs from object-space positions so tiling textures stay in scale. */
export function boxProjectUV(geo, scale, offU = 0, offV = 0) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    let u;
    let v;
    if (nx >= ny && nx >= nz) {
      u = pos.getZ(i);
      v = pos.getY(i);
    } else if (ny >= nx && ny >= nz) {
      u = pos.getX(i);
      v = pos.getZ(i);
    } else {
      u = pos.getX(i);
      v = pos.getY(i);
    }
    uv.setXY(i, u * scale + offU, v * scale + offV);
  }
  uv.needsUpdate = true;
}

/** Remap 0..1 UVs into a sub-rectangle of an atlas. */
export function setUVRect(geo, u0, v0, u1, v1) {
  const uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  uv.needsUpdate = true;
}

/** Neon sign atlas tile (2 columns x 4 rows in signs_atlas.png). */
export function signTileRect(index) {
  const col = index % 2;
  const row = Math.floor(index / 2) % 4;
  const u0 = col * 0.5;
  const u1 = u0 + 0.5;
  const vTop = 1 - row * 0.25;
  const vBot = vTop - 0.25;
  return [u0 + 0.004, vBot + 0.008, u1 - 0.004, vTop - 0.008];
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);

export class GeoBucket {
  constructor() {
    this.buckets = new Map();
  }

  /**
   * Add a geometry transformed by matrix. Options:
   *  uv: number → box-project UVs at this scale (repeats per meter)
   *  uvRect: [u0,v0,u1,v1] → remap original 0..1 UVs
   *  cast / receive: shadow flags for this material bucket
   */
  add(geo, mat, matrix = null, opts = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (opts.uvRect) {
      setUVRect(g, opts.uvRect[0], opts.uvRect[1], opts.uvRect[2], opts.uvRect[3]);
    } else if (typeof opts.uv === 'number') {
      boxProjectUV(g, opts.uv, opts.uvOffU || 0, opts.uvOffV || 0);
    }
    // keep only position/normal/uv so merges never fail
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    let bucket = this.buckets.get(mat);
    if (!bucket) {
      bucket = { geos: [], cast: opts.cast !== false, receive: opts.receive !== false };
      this.buckets.set(mat, bucket);
    }
    bucket.geos.push(g);
    return this;
  }

  box(mat, w, h, d, x, y, z, o = {}) {
    return this.add(UNIT_BOX, mat, mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, w, h, d), o);
  }

  plane(mat, w, h, x, y, z, o = {}) {
    return this.add(UNIT_PLANE, mat, mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, w, h, 1), o);
  }

  /** Cylinder with vertical axis before rotation; base sits at y=0 of its local frame. */
  cyl(mat, rTop, rBot, h, x, y, z, o = {}) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, o.seg || 10, 1, !!o.open);
    return this.add(g, mat, mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, 1, 1, 1), o);
  }

  sphere(mat, r, x, y, z, o = {}) {
    const g = new THREE.SphereGeometry(r, o.seg || 10, o.rings || 8);
    return this.add(g, mat, mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, o.sx || 1, o.sy || 1, o.sz || 1), o);
  }

  /** Merge everything and return a Group of meshes (one per material). */
  build(opts = {}) {
    const group = new THREE.Group();
    for (const [mat, bucket] of this.buckets) {
      if (!bucket.geos.length) continue;
      let merged;
      if (bucket.geos.length === 1) {
        merged = bucket.geos[0];
      } else {
        merged = mergeGeometries(bucket.geos, false);
        for (const g of bucket.geos) g.dispose();
        if (!merged) {
          console.warn('GeoBucket: merge failed for material', mat.name);
          continue;
        }
      }
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = bucket.cast && !opts.noShadow;
      mesh.receiveShadow = bucket.receive;
      if (mat.transparent || mat.alphaTest > 0) mesh.castShadow = false;
      group.add(mesh);
    }
    this.buckets.clear();
    return group;
  }
}

export function disposeObject(root) {
  root.traverse((o) => {
    if (o.isMesh) {
      if (o.geometry) o.geometry.dispose();
    }
  });
}
