// Instanced collectibles: pooled gold coins, rare harbor-amber crystals and
// lucky star coins (the only pickup that charges the roar), each drawn with a
// single InstancedMesh (one draw call per kind).

import * as THREE from 'three';
import { damp } from '../core/utils.js';

const _dummy = new THREE.Object3D();

function starShape(outer, inner, points = 5) {
  const s = new THREE.Shape();
  const n = points * 2;
  for (let i = 0; i < n; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

export class Collectibles {
  constructor(scene, M, capacity = 150, amberCapacity = 24, luckyCapacity = 12) {
    this.capacity = capacity;
    this.amberCapacity = amberCapacity;
    this.luckyCapacity = luckyCapacity;
    this.caps = { coin: capacity, amber: amberCapacity, lucky: luckyCapacity };
    this.free = [];
    this.active = [];

    // ---------- coins ----------
    const geo = new THREE.CylinderGeometry(0.42, 0.42, 0.085, 24, 1);
    geo.rotateX(Math.PI / 2); // faces toward ±Z so the spin around Y flashes the faces

    const mesh = new THREE.InstancedMesh(geo, M.coin, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = 2;
    this.mesh = mesh;

    // ---------- amber crystals ----------
    const amberGeo = new THREE.OctahedronGeometry(0.46, 0);
    amberGeo.scale(0.92, 1.34, 0.92); // elongated gem, ~1.2m tall

    const amberMesh = new THREE.InstancedMesh(amberGeo, M.amber, amberCapacity);
    amberMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    amberMesh.castShadow = false;
    amberMesh.receiveShadow = false;
    amberMesh.frustumCulled = false;
    amberMesh.count = 0;
    amberMesh.renderOrder = 2;
    this.amberMesh = amberMesh;

    // ---------- lucky star coins ----------
    const luckyGeo = new THREE.ExtrudeGeometry(starShape(0.58, 0.27, 5), {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 2,
      curveSegments: 4,
    });
    luckyGeo.translate(0, 0, -0.06);
    luckyGeo.computeVertexNormals();

    const luckyMesh = new THREE.InstancedMesh(luckyGeo, M.lucky, luckyCapacity);
    luckyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    luckyMesh.castShadow = false;
    luckyMesh.receiveShadow = false;
    luckyMesh.frustumCulled = false;
    luckyMesh.count = 0;
    luckyMesh.renderOrder = 2;
    this.luckyMesh = luckyMesh;

    this.scene = scene;
    scene.add(mesh);
    scene.add(amberMesh);
    scene.add(luckyMesh);
  }

  _countOf(kind) {
    let n = 0;
    for (let i = 0; i < this.active.length; i++) if (this.active[i].kind === kind) n++;
    return n;
  }

  _spawn(x, y, z, kind = 'coin') {
    const cap = this.caps[kind] ?? this.capacity;
    if (this._countOf(kind) >= cap) return null;
    const c = this.free.pop() || {};
    c.kind = kind;
    c.x = x;
    c.y = y;
    c.baseY = y;
    c.z = z;
    c.phase = Math.random() * Math.PI * 2;
    c.angle = Math.random() * Math.PI * 2;
    c.grow = 1;
    c.fresh = true;
    c.magnet = false;
    this.active.push(c);
    return c;
  }

  line(x, zStart, count, y = 0.95, spacing = 2.2) {
    for (let i = 0; i < count; i++) this._spawn(x, y, zStart - i * spacing);
  }

  /** Parabolic arc of coins centered at zCenter (peaks over a barrier). */
  arc(x, zCenter, count = 5, yBase = 0.95, peak = 1.25, spacing = 2.0) {
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? (i / (count - 1)) * 2 - 1 : 0; // -1 .. 1
      const y = yBase + peak * (1 - t * t);
      const z = zCenter - t * ((count - 1) * spacing) * 0.5;
      this._spawn(x, y, z);
    }
  }

  /** Low line of coins meant to be scooped while sliding under a beam. */
  lowLine(x, zCenter, count = 3, y = 0.46, spacing = 1.7) {
    const zStart = zCenter + ((count - 1) * spacing) / 2;
    this.line(x, zStart, count, y, spacing);
  }

  /** Single high-value harbor amber crystal (score only). */
  amber(x, z, y = 1.08) {
    return this._spawn(x, y, z, 'amber');
  }

  /** Lucky star coin — the only pickup that charges the roar. */
  lucky(x, z, y = 1.0) {
    return this._spawn(x, y, z, 'lucky');
  }

  /**
   * Advance collectibles. Returns collected items this frame via onCollect(c).
   * While magnetActive (during the roar) every collectible across all lanes is
   * dragged toward the runner and auto-collected.
   */
  update(dt, travel, time, player, magnetActive, onCollect) {
    const active = this.active;
    const px = player.x;
    const py = player.y + 0.95;
    const pz = 0;
    for (let i = active.length - 1; i >= 0; i--) {
      const c = active[i];
      const isAmber = c.kind === 'amber';
      const isLucky = c.kind === 'lucky';
      const spin = isAmber ? 2.6 : isLucky ? 3.0 : 3.4;
      c.angle += dt * (spin + (magnetActive ? 6 : 0));
      // magnet pull during the roar
      if (magnetActive && c.z > -16 && c.z < 3) {
        c.magnet = true;
        c.x = damp(c.x, px, 12, dt);
        c.y = damp(c.y, py, 12, dt);
        c.z += dt * 16; // pulled toward the runner faster than the road
        c.grow = damp(c.grow, isAmber ? 1.18 : isLucky ? 1.28 : 1.22, 8, dt);
      } else {
        c.z += travel;
      }
      // pickup test
      const dx = Math.abs(c.x - px);
      const dz = Math.abs(c.z - pz);
      const dy = Math.abs(c.y - 0.05 - py);
      let got;
      if (magnetActive) {
        // the roar hoovers every lane: no x gate, generous vertical reach
        got = dz < 1.0 && dy < 2.0;
      } else {
        const rx = isAmber || isLucky ? 1.05 : 0.9;
        got = dx < rx && dz < 0.95 && dy < 1.35;
      }
      if (got) {
        c.baseY = c.y; // report actual height for particles
        onCollect(c);
        this._release(i);
        continue;
      }
      if (c.z > 6) {
        this._release(i);
      }
    }

    // write instance matrices (separate instance buffers per kind)
    const n = active.length;
    let ci = 0;
    let ai = 0;
    let li = 0;
    for (let i = 0; i < n; i++) {
      const c = active[i];
      if (c.kind === 'amber') {
        const bob = Math.sin(time * 2.2 + c.phase) * 0.09;
        _dummy.position.set(c.x, c.y + bob, c.z);
        _dummy.rotation.set(0.22 * Math.sin(time * 1.6 + c.phase), c.angle, 0.14 * Math.cos(time * 1.3 + c.phase));
        const sc = c.grow * (1 + 0.045 * Math.sin(time * 4.2 + c.phase));
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        this.amberMesh.setMatrixAt(ai++, _dummy.matrix);
      } else if (c.kind === 'lucky') {
        const bob = Math.sin(time * 2.8 + c.phase) * 0.075;
        _dummy.position.set(c.x, c.y + bob, c.z);
        _dummy.rotation.set(0.16 * Math.sin(time * 2.1 + c.phase), c.angle, 0);
        const sc = c.grow * (1 + 0.06 * Math.sin(time * 5.6 + c.phase));
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        this.luckyMesh.setMatrixAt(li++, _dummy.matrix);
      } else {
        const bob = Math.sin(time * 2.6 + c.phase) * 0.055;
        _dummy.position.set(c.x, c.y + bob, c.z);
        _dummy.rotation.set(0, c.angle, 0);
        const sc = c.grow * (1 + 0.05 * Math.sin(time * 5.0 + c.phase));
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(ci++, _dummy.matrix);
      }
    }
    this.mesh.count = ci;
    this.amberMesh.count = ai;
    this.luckyMesh.count = li;
    if (ci > 0) this.mesh.instanceMatrix.needsUpdate = true;
    if (ai > 0) this.amberMesh.instanceMatrix.needsUpdate = true;
    if (li > 0) this.luckyMesh.instanceMatrix.needsUpdate = true;
  }

  _release(i) {
    const c = this.active[i];
    const last = this.active.pop();
    if (i < this.active.length) this.active[i] = last;
    // clear matrix slot later (count shrinks anyway)
    c.fresh = false;
    this.free.push(c);
  }

  count() {
    return this.active.length;
  }

  clear() {
    for (const c of this.active) this.free.push(c);
    this.active.length = 0;
    this.mesh.count = 0;
    this.amberMesh.count = 0;
    this.luckyMesh.count = 0;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.scene.remove(this.amberMesh);
    this.amberMesh.geometry.dispose();
    this.amberMesh.dispose();
    this.scene.remove(this.luckyMesh);
    this.luckyMesh.geometry.dispose();
    this.luckyMesh.dispose();
  }
}
