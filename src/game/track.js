// The city: pre-built 36 m blocks of buildings, neon storefronts, street lamps,
// autumn trees, harbor cranes and billboards, recycled along the track.

import * as THREE from 'three';
import { GeoBucket, mat4, signTileRect } from './build.js';
import { BLOCK_LEN, QUALITY_PRESETS, SIDEWALK_OUTER, ROAD_HALF } from '../core/config.js';
import { makeRng, clamp, shuffleInPlace } from '../core/utils.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

// texture repeats per meter for box-projected UVs
const UV = {
  brick: 0.46,
  concrete: 0.33,
  concreteDark: 0.33,
  corrugated: 0.55,
  paintedOchre: 0.33,
  paintedTeal: 0.33,
  paintedMaroon: 0.33,
  paintedCream: 0.33,
  paintedSlate: 0.33,
  rust: 0.45,
  roof: 0.42,
  wood: 0.7,
  woodDark: 0.7,
  bark: 1.25,
  hazard: 0.75,
  tarp: 0.5,
  metalDark: 0.55,
  metalMid: 0.55,
  steel: 0.8,
  glass: 0.5,
  glassDim: 0.5,
  curb: 0.4,
};

const STYLES = [
  { mat: 'brick', trim: 'concreteDark', floors: [3, 7], kind: 'resi' },
  { mat: 'paintedOchre', trim: 'paintedCream', floors: [3, 5], kind: 'resi' },
  { mat: 'paintedTeal', trim: 'concrete', floors: [3, 6], kind: 'resi' },
  { mat: 'paintedMaroon', trim: 'paintedCream', floors: [3, 6], kind: 'resi' },
  { mat: 'paintedSlate', trim: 'concrete', floors: [4, 7], kind: 'resi' },
  { mat: 'concrete', trim: 'concreteDark', floors: [4, 8], kind: 'resi' },
  { mat: 'brick', trim: 'concrete', floors: [2, 4], kind: 'resi' },
  { mat: 'corrugated', trim: 'metalDark', floors: [2, 3], kind: 'industrial' },
  { mat: 'rust', trim: 'metalDark', floors: [2, 3], kind: 'industrial' },
  { mat: 'paintedOchre', trim: 'concrete', floors: [2, 4], kind: 'resi' },
];

const VARIANT_DEFS = [
  { billboard: false, bridge: false, cranes: 1, ship: false, kiosk: 0, props: 2, trees: [2, 1], steam: 1 },
  { billboard: true, bridge: false, cranes: 0, ship: false, kiosk: 1, props: 2, trees: [1, 2], steam: 1 },
  { billboard: false, bridge: true, cranes: 1, ship: true, kiosk: 0, props: 1, trees: [2, 1], steam: 1 },
  { billboard: false, bridge: false, cranes: 2, ship: true, kiosk: 0, props: 2, trees: [2, 2], steam: 2 },
  { billboard: true, bridge: false, cranes: 1, ship: false, kiosk: 1, props: 2, trees: [1, 1], steam: 1 },
  { billboard: false, bridge: false, cranes: 0, ship: false, kiosk: 0, props: 3, trees: [2, 2], steam: 1 },
  { billboard: false, bridge: true, cranes: 2, ship: false, kiosk: 0, props: 1, trees: [1, 2], steam: 1 },
  { billboard: false, bridge: false, cranes: 1, ship: true, kiosk: 1, props: 2, trees: [2, 1], steam: 2 },
  { billboard: true, bridge: false, cranes: 0, ship: true, kiosk: 0, props: 2, trees: [2, 2], steam: 1 },
  { billboard: false, bridge: false, cranes: 1, ship: false, kiosk: 0, props: 3, trees: [1, 2], steam: 1 },
  { billboard: false, bridge: true, cranes: 1, ship: true, kiosk: 1, props: 1, trees: [2, 1], steam: 1 },
  { billboard: false, bridge: false, cranes: 2, ship: false, kiosk: 0, props: 2, trees: [2, 2], steam: 1 },
];

// ---------------------------------------------------------------------------
// Local helpers bound to a bucket
// ---------------------------------------------------------------------------
function makeKit(b, M) {
  const opt = (mat, o, keepUvDefault) => {
    const out = { ...o };
    if (out.uv === undefined && !out.uvRect && !out.keepUV && !keepUvDefault) out.uv = UV[mat] ?? 0.5;
    delete out.keepUV;
    return out;
  };
  return {
    b,
    box(mat, w, h, d, x, y, z, o = {}) {
      b.add(UNIT_BOX, M[mat], mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, w, h, d), opt(mat, o));
    },
    plane(mat, w, h, x, y, z, o = {}) {
      const g = new THREE.PlaneGeometry(1, 1);
      const keep = o.uvRect || o.keepUV;
      b.add(g, M[mat], mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, w, h, 1), opt(mat, o, keep));
      g.dispose();
    },
    cyl(mat, rT, rB, h, x, y, z, o = {}) {
      const g = new THREE.CylinderGeometry(rT, rB, h, o.seg || 9, 1, !!o.open);
      b.add(g, M[mat], mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, 1, 1, 1), opt(mat, o));
      g.dispose();
    },
    cone(mat, r, h, x, y, z, o = {}) {
      const g = new THREE.ConeGeometry(r, h, o.seg || 9);
      b.add(g, M[mat], mat4(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, 1, 1, 1), opt(mat, o));
      g.dispose();
    },
  };
}

function addGlow(group, mat, x, y, z, sx, sy = sx) {
  const sp = new THREE.Sprite(mat);
  sp.position.set(x, y, z);
  sp.scale.set(sx, sy, 1);
  group.add(sp);
  return sp;
}

// ---------------------------------------------------------------------------
// Building generator
// ---------------------------------------------------------------------------
function addBuilding(k, group, M, rng, side, baseX, zHi, w, style, extra) {
  const s = side;
  const floors = rng.int(style.floors[0], style.floors[1]);
  const groundH = 3.5;
  const floorH = 3.05;
  const h = groundH + (floors - 1) * floorH + 0.5;
  const dep = rng.pick(style.kind === 'industrial' ? [10, 12, 14] : [9, 11, 12, 13]);
  const zc = zHi - w / 2;
  const xC = s * (baseX + dep / 2);
  const xFace = s * baseX;

  // body
  k.box(style.mat, dep, h, w, xC, h / 2, zc);
  // roof slab + parapet
  k.box('roof', dep + 0.36, 0.32, w + 0.36, xC, h + 0.16, zc, { cast: false });
  k.box(style.trim, 0.34, 0.46, w + 0.3, s * (baseX - 0.05), h + 0.22, zc, { cast: false });
  k.box(style.trim, dep + 0.3, 0.46, 0.3, xC, h + 0.22, zHi + 0.02, { cast: false });
  k.box(style.trim, dep + 0.3, 0.46, 0.3, xC, h + 0.22, zHi - w - 0.02, { cast: false });

  // ---------------- ground floor storefront ----------------
  const shopW = Math.max(2.2, w - 2.6);
  const shopX = xFace - s * 0.045;
  const industrial = style.kind === 'industrial';
  const shopRoller = industrial && rng.chance(0.6);

  if (shopRoller) {
    // corrugated roller shutter
    k.box('metalMid', 0.1, 2.5, Math.min(shopW, 4.2), xFace - s * 0.05, 1.32, zc + (shopW > 4.2 ? 0.9 : 0), {
      uv: 0.9,
    });
    k.box('hazard', 0.14, 0.28, Math.min(shopW, 4.4) + 0.2, xFace - s * 0.08, 2.7, zc, { uv: 0.7 });
    // a small lit side window + door light
    k.plane(rng.pick(['winWarm', 'winDim', 'winCool']), 1.1, 1.25, xFace - s * 0.04, 1.85, zHi - 0.95, {
      ry: -s * Math.PI / 2,
      keepUV: true,
      cast: false,
      receive: false,
    });
    k.box('winDim', 0.12, 2.2, 1.0, xFace - s * 0.05, 1.24, zHi - 0.95, { cast: false });
  } else {
    const litMat = rng.chance(0.78) ? rng.pick(['winShop', 'winWarm', 'winWarm', 'winCool', 'winDim']) : 'glassDim';
    const bankW = shopW;
    // glass band
    k.plane(litMat, bankW, 1.82, shopX - s * 0.012, 1.48, zc, {
      ry: -s * Math.PI / 2,
      keepUV: true,
      cast: false,
      receive: false,
    });
    // mullions + sill
    const nMul = Math.max(2, Math.round(bankW / 1.35));
    for (let i = 0; i <= nMul; i++) {
      const mz = zc - bankW / 2 + (bankW * i) / nMul;
      k.box('metalDark', 0.12, 1.96, 0.09, xFace - s * 0.07, 1.48, mz, { cast: false });
    }
    k.box('metalDark', 0.14, 0.1, bankW + 0.12, xFace - s * 0.07, 2.42, zc, { cast: false });
    k.box('metalDark', 0.14, 0.1, bankW + 0.12, xFace - s * 0.07, 0.54, zc, { cast: false });
    // door + stoop
    const dz = zc + bankW / 2 - 0.8;
    k.box('woodDark', 0.12, 2.15, 0.95, xFace - s * 0.06, 1.22, dz, { cast: false });
    k.box('metalMid', 0.16, 0.06, 1.05, xFace - s * 0.1, 2.3, dz, { cast: false });
    // striped awning on half the shops
    if (rng.chance(0.62)) {
      const awW = bankW * rng.range(0.62, 0.86);
      k.box(rng.pick(['tarp', 'paintedMaroon', 'paintedTeal', 'paintedCream']), 1.15, 0.07, awW,
        xFace - s * 0.52, 2.82, zc, { rz: s * 0.24, uv: 0.45, cast: false });
      k.box('metalDark', 0.05, 0.05, awW + 0.1, xFace - s * 0.06, 2.66, zc, { cast: false });
    }
    // light spill from the shop
    addGlow(group, rng.chance(0.7) ? M.glowWarm : M.glowCool, xFace - s * 1.3, 2.0, zc, rng.range(4.2, 6), 3.2);
  }

  // fascia neon sign
  const signTile = rng.chance(0.1) ? 0 : rng.int(1, 7);
  const signW = Math.min(w - 1.4, signTile === 0 ? 5.6 : 3.1);
  const signH = signW * (signTile === 0 ? 0.36 : 0.5);
  k.box('metalDark', 0.12, signH + 0.22, signW + 0.22, xFace - s * 0.06, 3.24, zc, { cast: false });
  k.plane(rng.chance(0.25) ? 'neonDim' : 'neon', signW, signH, xFace - s * 0.13, 3.24, zc, {
    ry: -s * Math.PI / 2,
    uvRect: signTileRect(signTile),
    cast: false,
    receive: false,
  });

  if (rng() < 0.6) {
    k.plane('poster' + Math.floor(rng() * 3), 1.3, 1.65, xFace - s * 0.12, 1.75, zHi - 1 - rng() * Math.max(0, w - 2), {
      ry: -s * Math.PI / 2, keepUV: true, cast: false,
    });
  }

  // ---------------- neon blade sign ----------------
  if (rng() < 0.7) {
    const neon = rng() < 0.5 ? 'neonPink' : 'neonCyan';
    const nz = zHi - 0.5 - rng() * Math.max(0, w - 1);
    const ny = groundH + 1.4;
    k.box('metalDark', 0.7, 2.7, 0.14, xFace - s * 0.45, ny, nz, { cast: false });
    for (let n = 0; n < 4; n++) k.box(neon, 0.46, 0.34, 0.2, xFace - s * 0.45, ny - 0.9 + n * 0.6, nz, { cast: false });
    k.box(neon, 0.08, 0.08, Math.max(1, w * 0.7), xFace - s * 0.1, groundH - 0.12, zHi - w / 2, { cast: false });
  }

  // ---------------- upper floor windows ----------------
  const winCols = Math.max(1, Math.floor((w - 1.5) / 2.3));
  const colSpacing = 2.3;
  const margin = (w - winCols * colSpacing) / 2 + colSpacing / 2;
  const useSills = style.mat !== 'corrugated' && style.mat !== 'rust';
  for (let f = 1; f < floors; f++) {
    const y = groundH + (f - 0.5) * floorH + 0.12;
    for (let c = 0; c < winCols; c++) {
      const z = zHi - margin - c * colSpacing;
      // reveal / frame
      k.plane(useSills ? style.trim : 'metalDark', 1.42, 1.84, xFace - s * 0.02, y, z, {
        ry: -s * Math.PI / 2,
        keepUV: true,
        cast: false,
      });
      const r = rng();
      let mat = 'glass';
      if (r < 0.24) mat = 'winWarm';
      else if (r < 0.34) mat = 'winWarmDeep';
      else if (r < 0.42) mat = 'winCool';
      else if (r < 0.5) mat = 'winDim';
      k.plane(mat, 1.16, 1.6, xFace - s * 0.036, y, z, {
        ry: -s * Math.PI / 2,
        keepUV: true,
        cast: false,
        receive: false,
      });
      // muntin bar
      k.plane('metalDark', 0.05, 1.6, xFace - s * 0.05, y, z, {
        ry: -s * Math.PI / 2,
        keepUV: true,
        cast: false,
      });
      if (useSills) {
        k.box(style.trim, 0.2, 0.1, 1.5, xFace - s * 0.08, y - 0.92, z, { cast: false });
      }
    }
  }

  // ---------------- rooftop clutter ----------------
  const roofY = h + 0.32;
  const nItems = rng.int(2, 4);
  for (let i = 0; i < nItems; i++) {
    const rx = s * (baseX + rng.range(1.2, dep - 1.2));
    const rz = zHi - rng.range(1.2, w - 1.2);
    const kind = rng.int(0, 4);
    if (kind === 0) {
      // AC unit
      k.box('metalMid', 1.5, 0.85, 1.15, rx, roofY + 0.42, rz, { uv: 0.9, cast: false });
      k.cyl('metalDark', 0.36, 0.36, 0.1, rx, roofY + 0.9, rz, { seg: 10, cast: false });
    } else if (kind === 1) {
      // water tank on legs
      for (const lx of [-0.55, 0.55]) for (const lz of [-0.55, 0.55]) {
        k.box('metalDark', 0.1, 1.0, 0.1, rx + lx, roofY + 0.5, rz + lz, { cast: false });
      }
      k.cyl('woodDark', 0.95, 1.0, 2.0, rx, roofY + 2.0, rz, { seg: 12, cast: false });
      k.cone('metalDark', 1.05, 0.55, rx, roofY + 3.28, rz, { seg: 12, cast: false });
    } else if (kind === 2) {
      // antenna mast
      k.cyl('metalDark', 0.035, 0.06, 3.4, rx, roofY + 1.7, rz, { seg: 6, cast: false });
      k.box('metalDark', 1.1, 0.04, 0.04, rx, roofY + 2.8, rz, { cast: false });
      k.box('metalDark', 0.7, 0.04, 0.04, rx, roofY + 2.3, rz, { cast: false });
    } else if (kind === 3) {
      // vent pipes
      for (let v = 0; v < 3; v++) {
        k.cyl('metalMid', 0.11, 0.11, rng.range(0.8, 1.6), rx + v * 0.45, roofY + 0.5, rz + (v % 2) * 0.4, { seg: 8, cast: false });
      }
    } else if (floors >= 4 || industrial) {
      // brick chimney
      k.box('brick', 0.85, 2.1, 0.85, rx, roofY + 1.05, rz, { cast: false });
      k.box('concreteDark', 1.0, 0.16, 1.0, rx, roofY + 2.18, rz, { cast: false });
    }
  }

  return { h, zc, dep, baseX, w, side: s, roofY };
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
function addLamp(k, group, M, s, z) {
  const px = s * (ROAD_HALF + 0.42);
  k.cyl('metalDark', 0.075, 0.125, 7.7, px, 3.85, z, { seg: 8 });
  k.cyl('metalDark', 0.19, 0.24, 0.55, px, 0.275, z, { seg: 8 });
  // curved arm over the road
  k.box('metalDark', 2.35, 0.1, 0.1, px - s * 1.12, 7.74, z, { rz: s * 0.08, cast: false });
  k.box('metalDark', 0.7, 0.24, 0.34, px - s * 2.2, 7.62, z, { cast: false });
  k.box('lampHead', 0.5, 0.06, 0.24, px - s * 2.2, 7.48, z, { cast: false, receive: false });
  addGlow(group, M.glowWarm, px - s * 2.2, 7.32, z, 5.4, 3.8);
}

function addTree(k, M, rng, x, z, scale = 1) {
  const h = rng.range(2.7, 3.4) * scale;
  k.cyl('bark', 0.11 * scale, 0.19 * scale, h, x, h / 2, z, { seg: 7 });
  k.cyl('bark', 0.05, 0.08, 1.4 * scale, x + 0.35 * scale, h - 0.1, z, { rz: -0.55, seg: 6 });
  k.cyl('bark', 0.05, 0.08, 1.3 * scale, x - 0.3 * scale, h - 0.15, z + 0.15, { rz: 0.5, rx: 0.2, seg: 6 });
  const cards = 6;
  const foliageMat = rng.chance(0.62) ? 'foliage' : 'foliageGreen';
  for (let i = 0; i < cards; i++) {
    const ang = (i / cards) * Math.PI + rng.range(-0.25, 0.25);
    const size = rng.range(2.5, 3.5) * scale;
    k.plane(foliageMat, size, size * 0.94, x + rng.range(-0.45, 0.45) * scale, h + rng.range(0.75, 1.65) * scale,
      z + rng.range(-0.45, 0.45) * scale, { ry: ang, rx: rng.range(-0.22, 0.22), keepUV: true, cast: false });
  }
}

function addKiosk(k, group, M, rng, s, z) {
  const kx = s * (SIDEWALK_OUTER - 1.15);
  const d = 1.95;
  const w = 3.1;
  const h = 2.75;
  const bodyMat = rng.pick(['paintedTeal', 'paintedMaroon', 'paintedOchre', 'paintedSlate']);
  k.box(bodyMat, d, h, w, kx, h / 2 + 0.12, z);
  k.box('metalDark', d + 0.5, 0.16, w + 0.5, kx, h + 0.26, z);
  k.box('concreteDark', d, 0.14, w, kx, 0.07, z);
  const front = kx - s * (d / 2 + 0.02);
  k.plane('winShop', 1.9, 1.15, front, 1.68, z, { ry: -s * Math.PI / 2, keepUV: true, cast: false, receive: false });
  k.box('metalDark', 0.09, 1.3, 0.07, front - s * 0.05, 1.68, z, { cast: false });
  k.box('metalDark', 0.09, 1.3, 0.07, front - s * 0.05, 1.68, z - 0.64, { cast: false });
  k.box('metalDark', 0.09, 1.3, 0.07, front - s * 0.05, 1.68, z + 0.64, { cast: false });
  k.box('woodDark', 0.34, 0.08, w - 0.3, front - s * 0.16, 0.98, z);
  // sign
  const tile = rng.pick([1, 4, 6]);
  k.plane('neon', 2.2, 1.1, front - s * 0.06, 2.42, z, { ry: -s * Math.PI / 2, uvRect: signTileRect(tile), cast: false, receive: false });
  addGlow(group, M.glowWarm, front - s * 0.7, 2.1, z, 4.0, 3.0);
}

function addSideProps(k, M, rng, s, zA, zB, count, opts = {}) {
  for (let i = 0; i < count; i++) {
    const z = rng.range(zB + 1.2, zA - 1.2);
    const x = s * rng.range(7.7, 8.9);
    const kind = rng.int(0, 3);
    if (kind === 0) {
      const n = rng.int(1, 3);
      let y = 0.14;
      for (let c = 0; c < n; c++) {
        const sz = rng.range(0.75, 1.0);
        k.box(rng.chance(0.75) ? 'wood' : 'woodDark', sz * 1.15, sz, sz * 1.15, x + rng.range(-0.12, 0.12), y + sz / 2, z + rng.range(-0.15, 0.15), {
          ry: rng.range(-0.4, 0.4),
        });
        y += sz;
      }
    } else if (kind === 1) {
      // tarp-covered pallet
      k.box('woodDark', 1.25, 0.16, 1.3, x, 0.22, z);
      k.box('tarp', 1.1, 0.95, 1.15, x, 0.8, z, { uv: 0.6 });
      k.box('hazard', 1.14, 0.06, 1.19, x, 0.34, z, { uv: 0.8 });
    } else if (kind === 2) {
      // oil drums
      const n = rng.int(1, 2);
      for (let c = 0; c < n; c++) {
        const dx = x + c * 0.62;
        k.cyl(rng.chance(0.5) ? 'rust' : 'paintedTeal', 0.29, 0.29, 0.9, dx, 0.59, z + c * 0.25, { seg: 12 });
        k.cyl('metalDark', 0.3, 0.3, 0.05, dx, 0.65, z + c * 0.25, { seg: 12, cast: false });
      }
    } else if (opts.planter) {
      k.box('concreteDark', 1.4, 0.55, 1.4, x, 0.42, z);
      k.cyl('bark', 0.07, 0.09, 1.0, x, 1.15, z, { seg: 6 });
      k.plane('foliage', 1.5, 1.5, x, 1.95, z, { keepUV: true, cast: false });
      k.plane('foliage', 1.5, 1.5, x, 1.95, z, { ry: Math.PI / 2, keepUV: true, cast: false });
    }
  }
}

function addAlley(k, group, M, rng, s, zHi, w) {
  const zc = zHi - w / 2;
  const fx = s * (SIDEWALK_OUTER + 0.35);
  // corrugated fence
  k.box('corrugated', 0.14, 2.5, w - 0.25, fx, 1.4, zc, { uv: 0.6 });
  k.box('metalDark', 0.2, 0.1, w - 0.1, fx, 2.68, zc, { cast: false });
  for (const pz of [zHi - 0.2, zc, zHi - w + 0.2]) {
    k.box('metalDark', 0.22, 2.8, 0.22, fx, 1.4, pz);
  }
  // stacked shipping containers behind the fence
  const n = rng.int(1, 2);
  for (let i = 0; i < n; i++) {
    const L = Math.min(w - 0.7, 6.0);
    const cx = s * (SIDEWALK_OUTER + 2.6 + i * 2.66);
    const mat = rng.pick(['paintedMaroon', 'paintedTeal', 'paintedOchre', 'rust', 'paintedSlate']);
    k.box(mat, 2.44, 2.6, L, cx, 1.3 + (i === 1 ? 2.6 : 0), zc + rng.range(-0.2, 0.2), { uv: 0.5, ry: rng.range(-0.04, 0.04) });
  }
}

function addBillboard(k, group, M, rng, bld) {
  const s = bld.side;
  const w = 9.4;
  const h = 4.7;
  const y0 = bld.h + 1.0;
  const yc = y0 + h / 2;
  const z = bld.zc;
  const x = s * (bld.baseX + Math.min(bld.dep * 0.42, 4.6));
  // frame + backing
  k.box('metalDark', w + 0.4, h + 0.4, 0.38, x, yc, z - 0.05);
  // face
  k.plane('billboard', w, h, x, yc, z + 0.16, { keepUV: true, cast: false, receive: false });
  // supports
  for (const dx of [-w * 0.3, w * 0.3]) {
    k.cyl('steel', 0.13, 0.16, 1.35, x + dx, bld.h + 0.55, z - 0.15, { seg: 8 });
  }
  // top lights
  for (const dx of [-w * 0.36, 0, w * 0.36]) {
    k.box('lampHead', 0.55, 0.1, 0.3, x + dx, y0 + h + 0.42, z + 0.48, { cast: false, receive: false });
    k.box('metalDark', 0.08, 0.42, 0.08, x + dx, y0 + h + 0.2, z + 0.25, { cast: false });
    addGlow(group, M.glowGold, x + dx, y0 + h + 0.3, z + 0.7, 3.6, 2.6);
  }
}

function addBridge(k, group, M, rng, z) {
  const deckY = 8.75;
  const wallH = 1.95;
  const depth = 3.3;
  // columns at sidewalk edges
  for (const s of [-1, 1]) {
    k.box('concrete', 0.7, deckY, 1.0, s * 8.7, deckY / 2, z);
    k.box('concreteDark', 1.0, 0.5, 1.3, s * 8.7, 0.25, z);
  }
  // deck + walls + roof
  k.box('concrete', 20.4, 0.44, depth, 0, deckY + 0.22, z);
  k.box('paintedSlate', 20.4, wallH, 0.3, 0, deckY + 0.44 + wallH / 2, z + depth / 2 - 0.15);
  k.box('paintedSlate', 20.4, wallH, 0.3, 0, deckY + 0.44 + wallH / 2, z - depth / 2 + 0.15);
  k.box('corrugated', 20.7, 0.24, depth + 0.35, 0, deckY + 0.44 + wallH + 0.12, z, { uv: 0.5 });
  // windows on the near wall (facing the player, +Z)
  const zNear = z + depth / 2 + 0.02;
  for (let i = 0; i < 10; i++) {
    const x = -9.0 + i * 2.0;
    if (Math.abs(x) < 4.0) continue;
    const r = rng();
    const mat = r < 0.45 ? 'winWarm' : r < 0.6 ? 'winCool' : 'glass';
    k.plane(mat, 1.4, 1.05, x, deckY + 0.44 + wallH * 0.54, zNear, { keepUV: true, cast: false, receive: false });
    k.plane('metalDark', 1.52, 1.17, x, deckY + 0.44 + wallH * 0.54, zNear - 0.02, { keepUV: true, cast: false });
  }
  // glowing landmark sign on the bridge
  k.box('metalDark', 8.3, 1.8, 0.16, 0, deckY + 0.44 + wallH * 0.54, zNear + 0.06, { cast: false });
  k.plane('neon', 8.0, 1.6, 0, deckY + 0.44 + wallH * 0.54, zNear + 0.16, {
    uvRect: signTileRect(0),
    cast: false,
    receive: false,
  });
  // underside strip lights + glow
  for (let i = 0; i < 5; i++) {
    const x = -7.2 + i * 3.6;
    k.box('lampHead', 0.5, 0.06, 0.28, x, deckY - 0.04, z, { cast: false, receive: false });
    addGlow(group, M.glowWarm, x, deckY - 0.18, z, 4.6, 3.2);
  }
}

function addCrane(k, group, M, x, z, height, boomLen, rng) {
  const col = rng.chance(0.5) ? 'rust' : 'metalDark';
  const gx = 3.6;
  // portal legs
  for (const sx of [-gx, gx]) for (const sz of [-2.4, 2.4]) {
    k.box(col, 0.55, height, 0.55, x + sx, height / 2 - 1, z + sz);
  }
  // portal beams
  for (const sz of [-2.4, 2.4]) {
    k.box(col, gx * 2 + 0.6, 0.45, 0.45, x, 8.5, z + sz);
    k.box(col, gx * 2 + 0.6, 0.45, 0.45, x, height - 1.4, z + sz);
  }
  for (const sx of [-gx, gx]) {
    k.box(col, 0.45, 0.45, 5.2, x + sx, height / 2, z);
  }
  // A-frame apex
  const apexY = height + 9.5;
  k.box(col, 0.5, 11.5, 0.5, x - 2.4, height + 4.2, z, { rz: 0.52 });
  k.box(col, 0.5, 11.5, 0.5, x + 2.4, height + 4.2, z, { rz: -0.52 });
  // boom
  k.box(col, boomLen, 0.7, 0.7, x + boomLen * 0.18, height + 0.4, z);
  k.box(col, 0.4, 0.4, 0.4, x + boomLen * 0.67, height + 1.1, z);
  // stay cables
  k.box('metalDark', 0.09, 16.5, 0.09, x - boomLen * 0.24, height + 5.4, z, { rz: 1.05 });
  k.box('metalDark', 0.09, 17.5, 0.09, x + boomLen * 0.62, height + 5.2, z, { rz: -1.02 });
  // cabin
  k.box('paintedOchre', 2.6, 2.2, 2.4, x + 1.2, height - 1.6, z + 0.2);
  // warning lights
  addGlow(group, M.glowRed, x, apexY + 0.2, z, 3.4, 3.4);
  addGlow(group, M.glowRed, x + boomLen * 0.68, height + 0.9, z, 2.8, 2.8);
}

function addShip(k, group, M, rng, z) {
  const x = 84;
  // hull
  k.box('metalDark', 22, 7, 86, x, 1.5, z);
  k.box('paintedMaroon', 22.1, 2.2, 86.2, x, -0.2, z);
  // bow taper hint
  k.box('metalDark', 8, 5.4, 9, x, 1.9, z - 47);
  // container stacks
  const cols = ['paintedMaroon', 'paintedTeal', 'paintedOchre', 'rust', 'paintedSlate', 'paintedCream'];
  for (let layer = 0; layer < 3; layer++) {
    const n = 7 - layer;
    for (let i = 0; i < n; i++) {
      const cz = z - 30 + i * 12.2 + rng.range(-0.4, 0.4);
      const mat = rng.pick(cols);
      k.box(mat, 2.44, 2.6, 11.6, x - 5.5 + layer * 5.6, 6.3 + layer * 2.62, cz, { uv: 0.45 });
    }
  }
  // superstructure
  k.box('paintedCream', 9, 11, 10, x - 2, 10.8, z + 36);
  k.box('metalDark', 10, 2.2, 11, x - 2, 17.2, z + 36);
  for (let i = 0; i < 4; i++) {
    k.plane('winWarm', 1.6, 0.9, x - 6.55, 8.4 + i * 2.2, z + 34.4, { ry: -Math.PI / 2, keepUV: true, cast: false });
    k.plane('winWarm', 1.6, 0.9, x - 6.55, 8.4 + i * 2.2, z + 37.2, { ry: -Math.PI / 2, keepUV: true, cast: false });
  }
  addGlow(group, M.glowWarm, x - 7.2, 15, z + 36, 14, 10);
  addGlow(group, M.glowRed, x, 19.5, z + 36, 3.2, 3.2);
}

function addSkylineTower(k, group, M, rng, s, z) {
  // distant silo / chimney cluster behind left-side buildings
  const x = s * rng.range(34, 46);
  const kind = rng.int(0, 1);
  if (kind === 0) {
    // gasometer-like drum
    k.cyl('rust', 8, 8, 26, x, 13, z, { seg: 16 });
    k.cyl('metalDark', 8.15, 8.15, 0.6, x, 26.2, z, { seg: 16 });
    k.cone('rust', 8, 3.2, x, 28, z, { seg: 16 });
    addGlow(group, M.glowRed, x, 31, z, 3.6, 3.6);
  } else {
    // twin smokestacks
    for (const dz of [-5, 5]) {
      k.cyl('brick', 1.5, 2.2, rng.range(26, 36), x, 15, z + dz, { seg: 12 });
      k.cyl('concreteDark', 1.65, 1.65, 1.0, x, 30, z + dz, { seg: 12 });
      addGlow(group, M.glowRed, x, 33.5, z + dz, 3.0, 3.0);
    }
  }
}

// ---------------------------------------------------------------------------
// Build one city block variant
// ---------------------------------------------------------------------------
function buildVariant(index, def, M) {
  const rng = makeRng(9173 + index * 1777);
  const b = new GeoBucket();
  const k = makeKit(b, M);
  const group = new THREE.Group();
  group.name = 'CityBlock' + index;
  group.userData.steam = [];

  const PLANS = [
    [['b', 17], ['b', 19]],
    [['b', 10], ['b', 12], ['b', 14]],
    [['b', 15], ['alley', 4], ['b', 17]],
    [['b', 21], ['alley', 3], ['b', 12]],
    [['b', 12], ['b', 8], ['b', 16]],
    [['b', 9], ['b', 11], ['alley', 3], ['b', 13]],
  ];

  let billboardBld = null;

  for (const s of [-1, 1]) {
    const plan = PLANS[rng.int(0, PLANS.length - 1)];
    let zHi = 18;
    for (const [kind, wSeg] of plan) {
      if (kind === 'alley') {
        addAlley(k, group, M, rng, s, zHi, wSeg);
      } else {
        // pick a style (bias industrial when next to alleys)
        let style = STYLES[rng.int(0, STYLES.length - 1)];
        const baseX = SIDEWALK_OUTER + rng.range(0.35, 1.3);
        const bld = addBuilding(k, group, M, rng, s, baseX, zHi, wSeg, style, def);
        if (!billboardBld || bld.h > billboardBld.h) billboardBld = bld;
      }
      zHi -= wSeg;
    }

    // far skyline accent on left side
    if (s === -1 && rng.chance(0.55)) {
      addSkylineTower(k, group, M, rng, s, rng.range(-12, 8));
    }

    // kiosk on the sidewalk
    if (def.kiosk && (s === 1 || rng.chance(0.5))) {
      addKiosk(k, group, M, rng, s, s === 1 ? -13.5 : 13.0);
    }

    // lamps: one per side, staggered
    const lampZ = (index % 2 === 0) === (s === 1) ? 7.5 : -10.5;
    addLamp(k, group, M, s, lampZ);

    // trees
    const treeCount = s === -1 ? def.trees[0] : def.trees[1];
    const slots = [];
    for (let t = 0; t < treeCount; t++) {
      let z = 0;
      for (let tries = 0; tries < 6; tries++) {
        z = rng.range(-15, 15);
        if (Math.abs(z - lampZ) > 2.4 && slots.every((v) => Math.abs(v - z) > 5.5)) break;
      }
      slots.push(z);
      addTree(k, M, rng, s * rng.range(7.9, 8.55), z, rng.range(0.86, 1.08));
    }

    // sidewalk clutter
    addSideProps(k, M, rng, s, 16, -16, Math.round(def.props / 2), { planter: rng.chance(0.4) });
  }

  // billboard
  if (def.billboard && billboardBld) {
    addBillboard(k, group, M, rng, billboardBld);
  }

  // footbridge
  if (def.bridge) {
    addBridge(k, group, M, rng, -3.5);
  }

  // harbor cranes + ship (right side, beyond the buildings)
  for (let c = 0; c < def.cranes; c++) {
    const cx = rng.range(44, 62) + c * 14;
    const cz = rng.range(-9, 9);
    addCrane(k, group, M, cx, cz, rng.range(24, 32), rng.range(28, 36), rng);
  }
  if (def.ship) {
    addShip(k, group, M, rng, rng.range(-10, 10));
  }

  // assemble merged meshes
  const meshes = b.build();
  group.add(meshes);

  // steam vents (sprite animation written into group.userData)
  for (let i = 0; i < def.steam; i++) {
    const s = i === 0 ? 1 : -1;
    const z = rng.range(-13, 13);
    const mat = M.puff.clone();
    mat.opacity = 0;
    const sp = new THREE.Sprite(mat);
    sp.position.set(s * 7.05, 0.3, z);
    sp.scale.set(2.0, 2.4, 1);
    sp.userData.baseX = s * 7.05;
    sp.userData.baseZ = z;
    group.add(sp);
    group.userData.steam.push({ sprite: sp, mat, phase: rng.range(0, 1), rate: rng.range(0.2, 0.3), rise: rng.range(2.8, 4.0), sway: rng.range(0.3, 0.7) });
  }

  return group;
}

// ---------------------------------------------------------------------------
// Track manager
// ---------------------------------------------------------------------------
export class Track {
  constructor(scene, M, qualityKey) {
    this.scene = scene;
    this.M = M;
    this.qualityKey = qualityKey;
    this.variants = VARIANT_DEFS.map((def, i) => buildVariant(i, def, M));
    const n = this.variants.length;
    // permutation: variant 0 starts around the player, rest shuffled
    const order = [0, ...shuffleInPlace(Array.from({ length: n - 1 }, (_, i) => i + 1), makeRng(77123))];
    this.slots = [];
    for (let i = 0; i < n; i++) {
      const g = this.variants[order[i]];
      g.position.set(0, 0, -i * BLOCK_LEN);
      scene.add(g);
      this.slots.push(g);
    }
    this.steamVisible = true;
    this.applyQuality(qualityKey);
  }

  applyQuality(qualityKey) {
    this.qualityKey = qualityKey;
    const q = QUALITY_PRESETS[qualityKey];
    this.steamVisible = q.steam > 0;
    // only the nearest N blocks are drawn; the rest stay parked behind the fog
    this.maxBlocks = Math.min(q.blocks || this.slots.length, this.slots.length);
    for (let i = 0; i < this.slots.length; i++) {
      this.slots[i].visible = i < this.maxBlocks;
    }
    for (const v of this.variants) {
      for (const st of v.userData.steam) st.sprite.visible = this.steamVisible;
    }
  }

  update(dt, travel, time) {
    const wrap = this.slots.length * BLOCK_LEN;
    for (const g of this.slots) {
      g.position.z += travel;
      if (g.position.z - BLOCK_LEN / 2 > 15) g.position.z -= wrap;
      // animate steam
      if (this.steamVisible) {
        for (const st of g.userData.steam) {
          st.phase += dt * st.rate;
          if (st.phase > 1) st.phase -= 1;
          const f = st.phase;
          const sp = st.sprite;
          sp.position.y = 0.25 + f * st.rise;
          sp.position.x = sp.userData.baseX + Math.sin(f * 4.0 + time * 0.6) * st.sway * (0.3 + f);
          sp.position.z = sp.userData.baseZ + f * 0.8;
          const sc = 1.5 + f * 3.2;
          sp.scale.set(sc, sc * 1.15, 1);
          st.mat.opacity = Math.sin(Math.PI * f) * 0.3;
        }
      }
    }
  }

  dispose() {
    for (const g of this.variants) {
      g.removeFromParent();
      g.traverse((o) => {
        if (o.isMesh && o.geometry) o.geometry.dispose();
        if (o.isSprite && o.material && o.userData.baseX !== undefined) o.material.dispose();
      });
    }
    this.variants.length = 0;
    this.slots.length = 0;
  }
}
