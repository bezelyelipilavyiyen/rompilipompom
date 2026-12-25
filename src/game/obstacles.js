// Pooled road obstacles: construction barriers (jump), low gantries (slide),
// crate stacks, dumpsters and box trucks (dodge).

import * as THREE from 'three';
import { GeoBucket, mat4, signTileRect } from './build.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

const OUV = {
  metalDark: 0.85,
  metalMid: 0.85,
  steel: 0.9,
  hazard: 0.62,
  wood: 0.72,
  woodDark: 0.72,
  paintedTeal: 0.5,
  paintedCream: 0.5,
  paintedMaroon: 0.5,
  rust: 0.6,
  concreteDark: 0.5,
  corrugated: 0.75,
  glass: 0.5,
  glassDim: 0.5,
  rubber: 0.4,
  tarp: 0.6,
};

/**
 * Collision boxes are lane-local (x relative to lane center):
 *  halfW, halfD — footprint half extents, y0..y1 — vertical span.
 */
export const OBSTACLE_DEFS = {
  barrier: { kind: 'jump', halfW: 1.04, halfD: 0.3, y0: 0, y1: 1.06 },
  beam: { kind: 'slide', halfW: 1.1, halfD: 0.28, y0: 1.18, y1: 1.7 },
  crates: { kind: 'dodge', halfW: 1.02, halfD: 0.74, y0: 0, y1: 2.4 },
  dumpster: { kind: 'dodge', halfW: 1.1, halfD: 0.95, y0: 0, y1: 1.75 },
  truck: { kind: 'dodge', halfW: 1.18, halfD: 2.9, y0: 0, y1: 3.0 },
};

function mk(b, M) {
  const uvOf = (mat, o) => {
    const out = { ...o };
    if (out.uv === undefined && !out.uvRect && !out.keepUV) out.uv = OUV[mat] ?? 0.7;
    delete out.keepUV;
    return out;
  };
  return {
    box(mat, w, h, d, x, y, z, o = {}) {
      b.add(UNIT_BOX, M[mat], mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, w, h, d), uvOf(mat, o));
    },
    plane(mat, w, h, x, y, z, o = {}) {
      const g = new THREE.PlaneGeometry(1, 1);
      const keep = o.uvRect || o.keepUV;
      b.add(g, M[mat], mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, w, h, 1), uvOf(mat, { ...o, uv: keep ? undefined : o.uv }));
      g.dispose();
    },
    cyl(mat, rT, rB, h, x, y, z, o = {}) {
      const g = new THREE.CylinderGeometry(rT, rB, h, o.seg || 10, 1, !!o.open);
      b.add(g, M[mat], mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, 1, 1, 1), uvOf(mat, o));
      g.dispose();
    },
    torus(mat, R, r, x, y, z, o = {}) {
      const g = new THREE.TorusGeometry(R, r, o.rseg || 6, o.tseg || 14, o.arc || Math.PI * 2);
      b.add(g, M[mat], mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, 1, 1, 1), { ...o, uv: undefined, keepUV: true });
      g.dispose();
    },
  };
}

function sprite(group, M, mat, x, y, z, sx, sy = sx) {
  const sp = new THREE.Sprite(M[mat]);
  sp.position.set(x, y, z);
  sp.scale.set(sx, sy, 1);
  group.add(sp);
  return sp;
}

// ---------------------------------------------------------------------------
// Barrier — striped road-works barricade with amber lamps (JUMP)
// ---------------------------------------------------------------------------
function buildBarrier(M) {
  const b = new GeoBucket();
  const k = mk(b, M);

  // A-frame legs (front & back pairs) in dark steel
  for (const sx of [-0.9, 0.9]) {
    for (const sz of [-1, 1]) {
      k.box('metalMid', 0.07, 1.22, 0.07, sx, 0.58, sz * 0.19, { rx: sz * 0.36 });
    }
    // ground runner foot
    k.box('rubber', 0.16, 0.07, 0.82, sx, 0.04, 0);
    k.box('metalDark', 0.12, 0.12, 0.3, sx, 0.13, 0, { rx: 0.0 });
  }
  // top rail (steel scaffold tube)
  k.cyl('steel', 0.045, 0.045, 2.2, 0, 1.06, 0, { rz: Math.PI / 2, seg: 8 });

  // striped boards
  k.box('hazard', 2.06, 0.3, 0.06, 0, 0.92, 0.045, { uv: 0.7 });
  k.box('hazard', 1.98, 0.26, 0.06, 0, 0.6, -0.045, { uv: 0.7, ry: Math.PI });
  k.box('metalDark', 2.1, 0.05, 0.1, 0, 1.1, 0.045);
  k.box('metalDark', 1.98, 0.05, 0.1, 0, 0.75, 0.045);

  // reflective center plate
  k.box('metalDark', 0.92, 0.34, 0.05, 0, 0.9, 0.085, { uv: 0.8 });
  k.box('paintedCream', 0.84, 0.26, 0.02, 0, 0.9, 0.115, { uv: 0.5 });

  // amber warning lamps
  for (const sx of [-0.86, 0.86]) {
    k.cyl('metalDark', 0.085, 0.1, 0.07, sx, 1.13, 0.045, { seg: 10 });
    k.cyl('beacon', 0.07, 0.08, 0.12, sx, 1.22, 0.045, { seg: 10, cast: false, receive: false, keepUV: true });
    k.box('metalDark', 0.03, 0.05, 0.03, sx, 1.3, 0.045);
  }

  const g = b.build();
  sprite(g, M, 'glowWarm', -0.86, 1.27, 0.08, 1.9, 1.9);
  sprite(g, M, 'glowWarm', 0.86, 1.27, 0.08, 1.9, 1.9);
  return g;
}

// ---------------------------------------------------------------------------
// Beam — low gantry / scaffold frame with hazard-wrapped crossbar (SLIDE)
// ---------------------------------------------------------------------------
function buildBeam(M) {
  const b = new GeoBucket();
  const k = mk(b, M);

  // posts, slightly outside the lane so the slide gap reads clearly
  for (const sx of [-1.56, 1.56]) {
    k.box('metalMid', 0.16, 2.9, 0.16, sx, 1.45, 0);
    k.box('metalDark', 0.5, 0.1, 0.62, sx, 0.05, 0);
    k.box('metalDark', 0.28, 0.24, 0.24, sx, 2.92, 0);
    k.box('hazard', 0.18, 0.5, 0.18, sx, 0.85, 0, { uv: 0.65 });
    // gusset braces
    k.box('metalMid', 0.08, 0.95, 0.08, sx - Math.sign(sx) * 0.3, 2.42, 0, { rz: Math.sign(sx) * 0.72 });
  }
  // top beam
  k.box('metalMid', 3.5, 0.18, 0.2, 0, 2.74, 0);
  k.box('metalDark', 3.3, 0.06, 0.24, 0, 2.64, 0);
  // hanging chains / rods
  for (const sx of [-1.1, 1.1]) {
    k.cyl('steel', 0.03, 0.03, 0.42, sx, 2.45, 0, { seg: 6 });
  }

  // main hazard beam (visual spans y 1.27 .. 1.61)
  k.box('hazard', 3.2, 0.34, 0.18, 0, 1.44, 0, { uv: 0.62 });
  k.box('metalDark', 3.24, 0.05, 0.22, 0, 1.63, 0);
  k.box('metalDark', 3.24, 0.05, 0.22, 0, 1.25, 0);

  // warning sign hanging on the beam, facing the runner
  k.box('metalDark', 0.82, 0.52, 0.06, 0, 2.2, 0.02, { ry: 0 });
  k.plane('neonDim', 0.76, 0.38, 0, 2.2, 0.056, { uvRect: signTileRect(3), cast: false, receive: false });
  // small caution lamps
  for (const sx of [-1.56, 1.56]) {
    k.box('beacon', 0.1, 0.12, 0.1, sx, 3.08, 0, { cast: false, receive: false, keepUV: true });
  }
  // dangling hazard pennants
  for (const sx of [-0.6, 0, 0.6]) {
    k.box('paintedCream', 0.06, 0.26, 0.03, sx, 1.06, 0.02, { rz: sx * 0.25 });
  }

  const g = b.build();
  sprite(g, M, 'glowWarm', -1.56, 3.08, 0.1, 1.8, 1.8);
  sprite(g, M, 'glowWarm', 1.56, 3.08, 0.1, 1.8, 1.8);
  sprite(g, M, 'glowGold', 0, 2.2, 0.4, 1.6, 1.2);
  return g;
}

function crate(k, cx, cy, cz, w, h, d, ry = 0, braces = true) {
  k.box('wood', w, h, d, cx, cy, cz, { ry, uv: 0.7 });
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  // local (lx, lz) on the crate → world x/z after Y rotation
  const P = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  for (const sz of [-1, 1]) {
    const fz = sz * (d / 2 + 0.014);
    for (const sy of [-1, 1]) {
      const [px, pz] = P(0, fz);
      k.box('woodDark', w * 0.99, h * 0.115, 0.032, px, cy + sy * h * 0.435, pz, { ry, uv: 0.75 });
    }
    for (const sx of [-1, 1]) {
      const [px, pz] = P(sx * (w / 2 - w * 0.07), fz);
      k.box('woodDark', w * 0.1, h * 0.94, 0.032, px, cy, pz, { ry, uv: 0.75 });
    }
    if (braces) {
      const [px, pz] = P(0, sz * (d / 2 + 0.032));
      k.box('woodDark', Math.hypot(w, h) * 0.8, h * 0.085, 0.03, px, cy, pz, {
        ry,
        rz: Math.atan2(h, w) * 0.88,
        uv: 0.75,
      });
    }
  }
  for (const sx of [-1, 1]) {
    const [px, pz] = P(sx * (w / 2 + 0.014), 0);
    for (const sy of [-1, 1]) {
      k.box('woodDark', 0.032, h * 0.115, d * 0.96, px, cy + sy * h * 0.435, pz, { ry, uv: 0.75 });
    }
  }
}

// ---------------------------------------------------------------------------
// Crates — stacked shipping crates with hazard tape (DODGE)
// ---------------------------------------------------------------------------
function buildCrates(M) {
  const b = new GeoBucket();
  const k = mk(b, M);

  // bottom row: two crates
  crate(k, -0.5, 0.5, 0, 0.96, 1.0, 1.28, 0.0);
  crate(k, 0.5, 0.48, 0.02, 0.98, 0.96, 1.26, 0.02, false);
  // middle crate, slightly rotated
  crate(k, 0.02, 1.46, -0.02, 1.08, 0.96, 1.22, -0.14);
  // top small crate
  crate(k, 0.14, 2.15, -0.05, 0.78, 0.5, 0.8, 0.22, false);

  // hazard tape across the middle crate
  k.box('hazard', 1.1, 0.16, 0.03, 0.02, 1.5, 0.6, { ry: -0.14, uv: 0.7 });
  k.box('hazard', 0.96, 0.14, 0.03, -0.5, 0.58, 0.66, { uv: 0.7 });
  // tarp corner draped over the top
  k.box('tarp', 0.62, 0.06, 0.92, -0.28, 2.42, -0.12, { rz: 0.06, uv: 0.6 });

  // amber clip lamps
  k.box('metalDark', 0.12, 0.08, 0.1, 0.5, 2.44, 0.14);
  k.box('beacon', 0.09, 0.09, 0.09, 0.5, 2.52, 0.14, { cast: false, receive: false, keepUV: true });

  const g = b.build();
  sprite(g, M, 'glowWarm', 0.5, 2.55, 0.2, 1.7, 1.7);
  return g;
}

// ---------------------------------------------------------------------------
// Dumpster — battered steel skip with lids (DODGE)
// ---------------------------------------------------------------------------
function buildDumpster(M) {
  const b = new GeoBucket();
  const k = mk(b, M);

  // main body
  k.box('paintedTeal', 2.08, 1.16, 1.66, 0, 0.76, 0, { uv: 0.5 });
  // tapered hopper bottom
  k.box('metalDark', 1.9, 0.24, 1.5, 0, 0.2, 0);
  // top rim
  k.box('metalDark', 2.2, 0.1, 1.78, 0, 1.38, 0);
  // vertical ribs on front / back
  for (const sz of [-1, 1]) {
    for (const sx of [-0.78, -0.26, 0.26, 0.78]) {
      k.box('paintedTeal', 0.14, 1.02, 0.07, sx, 0.8, sz * 0.86, { uv: 0.5 });
    }
    k.box('rust', 2.06, 0.2, 0.05, 0, 0.3, sz * 0.86, { uv: 0.6 });
    // hazard band
    k.box('hazard', 1.1, 0.16, 0.03, 0, 1.16, sz * 0.885, { uv: 0.65 });
  }
  // slanted lids (two panels, right one cracked open)
  k.box('metalDark', 1.02, 0.09, 1.62, -0.53, 1.5, 0, { rz: 0.05 });
  k.box('metalMid', 1.02, 0.09, 1.62, 0.53, 1.56, 0, { rz: -0.17, rx: 0.03 });
  k.box('rust', 1.0, 0.03, 1.2, -0.53, 1.56, 0, { rz: 0.05, uv: 0.6 });
  // lift pockets
  for (const sx of [-1.12, 1.12]) {
    k.box('metalDark', 0.14, 0.22, 0.5, sx, 0.86, 0.3);
    k.box('metalDark', 0.14, 0.22, 0.5, sx, 0.86, -0.3);
  }
  // casters
  for (const sx of [-0.82, 0.82]) {
    for (const sz of [-0.6, 0.6]) {
      k.cyl('rubber', 0.13, 0.13, 0.1, sx, 0.13, sz, { rz: Math.PI / 2, seg: 10 });
    }
  }
  // hazard placard
  k.box('metalDark', 0.56, 0.44, 0.04, 0.35, 0.82, 0.9);
  k.box('paintedCream', 0.46, 0.34, 0.02, 0.35, 0.82, 0.925, { uv: 0.6 });
  // reflectors
  k.box('tailLight', 0.22, 0.07, 0.03, -0.75, 1.2, 0.905, { cast: false, receive: false, keepUV: true });
  k.box('tailLight', 0.22, 0.07, 0.03, 0.75, 1.2, 0.905, { cast: false, receive: false, keepUV: true });

  const g = b.build();
  sprite(g, M, 'glowRed', -0.75, 1.2, 0.96, 1.1, 0.9);
  sprite(g, M, 'glowRed', 0.75, 1.2, 0.96, 1.1, 0.9);
  return g;
}

// ---------------------------------------------------------------------------
// Box truck — parked delivery truck, front facing the runner (DODGE)
// ---------------------------------------------------------------------------
function buildTruck(M) {
  const b = new GeoBucket();
  const k = mk(b, M);

  // ---- chassis ----
  k.box('metalDark', 1.85, 0.34, 5.5, 0, 0.58, 0);
  k.box('metalDark', 1.95, 0.12, 0.5, 0, 0.5, 2.72);

  // ---- cargo box ----
  // z from -2.88 to 0.52 (length 3.4), bottom 0.78, top 3.0
  const cargoLen = 3.4;
  const cargoZ = -1.18;
  k.box('paintedCream', 2.32, 2.2, cargoLen, 0, 1.9, cargoZ, { uv: 0.42 });
  // side rails & ribs
  for (const sz of [-1, 1]) {
    const sx = sz * 1.17;
    for (const sy of [0.9, 1.55, 2.25, 2.92]) {
      k.box('metalMid', 0.05, 0.11, cargoLen + 0.04, sx, sy, cargoZ, { uv: 0.9 });
    }
    for (const rz of [-2.75, -1.9, -1.05, -0.2]) {
      k.box('metalMid', 0.04, 2.05, 0.08, sx, 1.9, rz, { uv: 0.9 });
    }
  }
  // roof
  k.box('roof', 2.36, 0.09, cargoLen + 0.06, 0, 3.02, cargoZ, { cast: false });
  // rear frame
  k.box('metalDark', 2.34, 2.24, 0.1, 0, 1.9, -2.9);
  k.box('metalDark', 2.34, 0.12, cargoLen + 0.05, 0, 0.8, cargoZ);
  // front wall framing + hazard band
  k.box('metalDark', 2.34, 0.16, 0.08, 0, 2.92, 0.54);
  k.box('hazard', 2.3, 0.18, 0.04, 0, 0.92, 0.53, { uv: 0.65 });
  // logo panel on the front wall above the cab
  k.box('metalDark', 1.86, 0.92, 0.06, 0, 2.42, 0.54);
  k.plane('neon', 1.74, 0.8, 0, 2.42, 0.576, { uvRect: signTileRect(3), cast: false, receive: false });

  // ---- cab (front z 0.5 .. 2.86) ----
  const cabZ = 1.78;
  // lower cab
  k.box('paintedMaroon', 2.16, 0.78, 2.16, 0, 1.16, cabZ, { uv: 0.45 });
  // hood / nose
  k.box('paintedMaroon', 2.08, 0.3, 0.5, 0, 1.36, 2.6, { uv: 0.45 });
  k.box('metalDark', 1.5, 0.04, 0.06, 0, 1.22, 2.86);
  // grille
  k.box('metalDark', 1.3, 0.48, 0.08, 0, 1.0, 2.86, { uv: 0.9 });
  for (let i = 0; i < 4; i++) {
    k.box('steel', 1.2, 0.035, 0.04, 0, 0.82 + i * 0.12, 2.905);
  }
  // bumper
  k.box('steel', 2.18, 0.24, 0.16, 0, 0.58, 2.9, { uv: 0.8 });
  k.box('rubber', 2.0, 0.07, 0.06, 0, 0.58, 2.99);
  // headlights
  for (const sx of [-0.83, 0.83]) {
    k.box('metalDark', 0.36, 0.24, 0.08, sx, 1.02, 2.85);
    k.box('headLight', 0.28, 0.16, 0.06, sx, 1.02, 2.895, { cast: false, receive: false, keepUV: true });
  }
  // windshield (slanted) + frame
  k.box('glass', 2.0, 0.78, 0.08, 0, 2.0, 2.5, { rx: -0.2, uv: 0.5 });
  k.box('metalDark', 2.12, 0.1, 0.14, 0, 2.41, 2.42);
  k.box('paintedMaroon', 2.14, 0.1, 0.9, 0, 2.42, 1.98);
  // cab roof
  k.box('paintedMaroon', 2.16, 0.14, 1.75, 0, 2.47, 1.62, { uv: 0.45 });
  // side windows
  for (const s of [-1, 1]) {
    k.box('glassDim', 0.05, 0.68, 1.0, s * 1.085, 2.02, 1.86, { uv: 0.5 });
    // door line + handle
    k.box('metalDark', 0.03, 0.9, 0.04, s * 1.09, 1.42, 1.0);
    k.box('metalDark', 0.06, 0.06, 0.22, s * 1.1, 1.52, 1.3);
    // mirrors
    k.box('metalDark', 0.03, 0.03, 0.34, s * 1.19, 2.16, 2.28);
    k.box('metalDark', 0.1, 0.42, 0.2, s * 1.34, 2.04, 2.44);
    k.box('glass', 0.02, 0.34, 0.14, s * 1.395, 2.04, 2.44);
    // side steps
    k.box('metalDark', 0.3, 0.06, 0.6, s * 1.14, 0.5, 1.4);
  }
  // wipers
  k.box('metalDark', 0.04, 0.5, 0.03, -0.35, 1.92, 2.6, { rz: 0.5, rx: -0.2 });
  k.box('metalDark', 0.04, 0.5, 0.03, 0.25, 1.92, 2.6, { rz: 0.5, rx: -0.2 });
  // roof marker lights
  for (const sx of [-0.7, 0, 0.7]) {
    k.box('beacon', 0.12, 0.07, 0.1, sx, 2.58, 2.36, { cast: false, receive: false, keepUV: true });
  }

  // ---- wheels ----
  const wheel = (sx, wz) => {
    k.cyl('rubber', 0.47, 0.47, 0.34, sx, 0.47, wz, { rz: Math.PI / 2, seg: 16 });
    k.cyl('steel', 0.24, 0.26, 0.36, sx, 0.47, wz, { rz: Math.PI / 2, seg: 12 });
    k.box('metalDark', 0.14, 0.24, 1.06, sx - Math.sign(sx) * 0.14, 0.78, wz); // wheel arch
  };
  wheel(-1.02, 1.85);
  wheel(1.02, 1.85);
  wheel(-1.02, -1.7);
  wheel(1.02, -1.7);
  // rear mud flaps
  for (const sx of [-0.98, 0.98]) {
    k.box('rubber', 0.42, 0.5, 0.05, sx, 0.42, -2.22);
  }
  // fuel tank
  k.cyl('steel', 0.26, 0.26, 1.0, -1.02, 0.52, -0.3, { rx: Math.PI / 2, seg: 12 });

  const g = b.build();
  sprite(g, M, 'glowGold', -0.83, 1.02, 3.08, 2.3, 1.9);
  sprite(g, M, 'glowGold', 0.83, 1.02, 3.08, 2.3, 1.9);
  sprite(g, M, 'glowWarm', 0, 2.42, 0.78, 3.0, 1.9);
  sprite(g, M, 'glowWarm', 0, 2.56, 2.5, 1.4, 1.0);
  return g;
}

const BUILDERS = {
  barrier: buildBarrier,
  beam: buildBeam,
  crates: buildCrates,
  dumpster: buildDumpster,
  truck: buildTruck,
};

// ---------------------------------------------------------------------------
// Pool manager
// ---------------------------------------------------------------------------
export class Obstacles {
  constructor(scene, M) {
    this.scene = scene;
    this.M = M;
    this.templates = {};
    for (const type of Object.keys(BUILDERS)) {
      const g = BUILDERS[type](M);
      g.visible = false;
      this.templates[type] = g;
    }
    this.pools = {};
    for (const type of Object.keys(BUILDERS)) this.pools[type] = [];
    this.active = [];
    this._nextId = 1;
  }

  obtain(type) {
    const def = OBSTACLE_DEFS[type];
    let obj = this.pools[type].pop();
    if (!obj) {
      obj = this.templates[type].clone(true);
      obj.visible = true;
      this.scene.add(obj);
    }
    obj.visible = true;
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);
    const inst = {
      id: this._nextId++,
      type,
      def,
      kind: def.kind,
      obj,
      x: 0,
      z: 0,
      state: 'live', // 'live' | 'smashed'
      smashT: 0,
      vy: 0,
      vz: 0,
      vx: 0,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      hit: false,
    };
    this.active.push(inst);
    return inst;
  }

  spawn(type, x, z) {
    const inst = this.obtain(type);
    inst.x = x;
    inst.z = z;
    inst.obj.position.set(x, 0, z);
    return inst;
  }

  /** Boost smash: knock the obstacle up & away instead of recycling instantly. */
  smash(inst) {
    if (inst.state !== 'live') return false;
    inst.state = 'smashed';
    inst.smashT = 0;
    inst.vy = 7.5 + Math.random() * 3.5;
    inst.vz = -6.5 - Math.random() * 3.0;
    inst.vx = (Math.random() - 0.5) * 4.5;
    inst.spinX = (Math.random() - 0.5) * 9;
    inst.spinY = (Math.random() - 0.5) * 7;
    inst.spinZ = (Math.random() - 0.5) * 9;
    return true;
  }

  recycle(inst) {
    inst.state = 'dead';
    inst.obj.visible = false;
    this.pools[inst.type].push(inst.obj);
  }

  update(dt, travel, onLand = null) {
    const active = this.active;
    for (let i = active.length - 1; i >= 0; i--) {
      const inst = active[i];
      const obj = inst.obj;
      if (inst.state === 'live') {
        inst.z += travel;
        obj.position.z = inst.z;
        // subtle beacon flicker on the amber lamps for life
        if (inst.z > 12) {
          this.recycle(inst);
          active.splice(i, 1);
        }
      } else if (inst.state === 'smashed') {
        inst.smashT += dt;
        const sm = inst.smashT;
        inst.vy -= 22 * dt;
        inst.x += inst.vx * dt;
        const zPrev = obj.position.z;
        inst.z += travel * 0.35 + inst.vz * dt;
        obj.position.set(inst.x, Math.max(0, obj.position.y + inst.vy * dt), inst.z);
        obj.rotation.x += inst.spinX * dt;
        obj.rotation.y += inst.spinY * dt;
        obj.rotation.z += inst.spinZ * dt;
        const sc = Math.max(0.05, 1 - sm * 1.25);
        obj.scale.setScalar(sm < 0.25 ? 1.04 : sc);
        if (sm > 0.7 || inst.z > 14) {
          this.recycle(inst);
          active.splice(i, 1);
        }
        void zPrev;
        if (onLand && Math.random() < dt * 8 && obj.position.y < 1.5) {
          // optional debris callback (unused by default)
        }
      }
    }
  }

  clear() {
    for (const inst of this.active) this.recycle(inst);
    this.active.length = 0;
  }

  dispose() {
    this.clear();
    for (const type of Object.keys(this.pools)) {
      for (const obj of this.pools[type]) {
        obj.traverse((o) => {
          if (o.isMesh && o.geometry) o.geometry.dispose();
        });
        obj.removeFromParent();
      }
      this.pools[type].length = 0;
    }
  }
}
