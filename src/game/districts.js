// District progression: every 850 m the harbor slides into a new mood —
// Harbor Sunset → Neon Market → Wet Pier → Underpass → back to Harbor.
// Palettes blend over the first 70 m of each district (sky, fog, lights,
// water, rain, neon, windows, street wetness) so the change reads as a
// cinematic colour grade rather than a hard cut.

import * as THREE from 'three';
import { smoothstep } from '../core/utils.js';

export const DISTRICT_LENGTH = 850;
export const DISTRICT_BLEND = 70;

const RAW = [
  {
    id: 'harbor',
    name: 'HARBOR SUNSET',
    sub: 'Golden hour on the waterfront',
    accent: '#ff9a3c',
    fog: 0xa46e52,
    bg: 0x1a1114,
    water: 0x0b1820,
    sun: 0xffa95e,
    sunI: 3.3,
    hemiSky: 0x93a4c9,
    hemiGround: 0x4a3328,
    hemiI: 0.62,
    fill: 0x9ab4e8,
    fillI: 1.18,
    haze: 0xff8a3a,
    hazeOp: 0.2,
    rain: 0xcfe0ef,
    rainOp: 0.2,
    sky: { rayleigh: 2.6, mie: 0.016, g: 0.84, exp: 0.36, cover: 0.46, density: 0.52, elev: 0.42 },
    cloud: [0xffa26a, 0xff9d70, 0xffc08a, 0xd98a8a, 0xc98aa0, 0xb08ab0],
    fogNearMul: 1,
    fogFarMul: 1,
    envMul: 1,
    neon: [1.0, 1.0, 1.0],
    neonI: 2.35,
    pink: [3.2, 0.25, 1.5],
    cyan: [0.2, 2.3, 2.8],
    billboard: 1.35,
    winWarm: [2.25, 1.12, 0.4],
    winCool: [0.68, 1.16, 1.8],
    winShop: [1.42, 0.8, 0.3],
    winDim: [0.6, 0.4, 0.24],
    glowWarm: 0xffb45c,
    glowCool: 0x5fc8ff,
    glowGold: 0xffd67a,
    puff: 0xcdbfae,
    roadRough: 0.36,
    roadEnv: 0.8,
    foliage: 0xffffff,
  },
  {
    id: 'market',
    name: 'NEON MARKET',
    sub: 'Lanterns, neon and midnight bites',
    accent: '#ff5fd2',
    fog: 0x2a1636,
    bg: 0x0d0716,
    water: 0x130b24,
    sun: 0xff78c8,
    sunI: 1.9,
    hemiSky: 0x8b62ff,
    hemiGround: 0x3a1230,
    hemiI: 0.82,
    fill: 0x56dcff,
    fillI: 1.35,
    haze: 0xff4fc4,
    hazeOp: 0.26,
    rain: 0xffc8f0,
    rainOp: 0.22,
    sky: { rayleigh: 3.2, mie: 0.008, g: 0.7, exp: 0.085, cover: 0.55, density: 0.6, elev: 0.5 },
    cloud: [0xff62c8, 0xd96bff, 0xff8ad8, 0x9a6bff, 0x7a5cff, 0xff7ab0],
    fogNearMul: 1,
    fogFarMul: 0.92,
    envMul: 0.9,
    neon: [1.15, 0.86, 1.2],
    neonI: 2.75,
    pink: [3.6, 0.3, 1.9],
    cyan: [0.25, 2.5, 3.1],
    billboard: 1.6,
    winWarm: [2.7, 1.25, 0.45],
    winCool: [0.7, 1.5, 2.2],
    winShop: [1.9, 0.9, 0.35],
    winDim: [0.7, 0.4, 0.6],
    glowWarm: 0xffbf6a,
    glowCool: 0xff6ad8,
    glowGold: 0xffe08a,
    puff: 0xbfa8c8,
    roadRough: 0.32,
    roadEnv: 0.9,
    foliage: 0xd9a8ff,
  },
  {
    id: 'pier',
    name: 'WET PIER',
    sub: 'Cold tide, steel cranes and sea mist',
    accent: '#48e0d0',
    fog: 0x274a58,
    bg: 0x0a1820,
    water: 0x07141c,
    sun: 0x7fd0ff,
    sunI: 2.1,
    hemiSky: 0x6fa8c9,
    hemiGround: 0x1c2e36,
    hemiI: 0.86,
    fill: 0x9ad0ff,
    fillI: 1.15,
    haze: 0x4fc8d8,
    hazeOp: 0.17,
    rain: 0xbfe2ff,
    rainOp: 0.36,
    sky: { rayleigh: 1.5, mie: 0.02, g: 0.8, exp: 0.21, cover: 0.66, density: 0.66, elev: 0.36 },
    cloud: [0x9ab8cc, 0x86a6c0, 0xb2cad8, 0x7d9bb4, 0x94b2c4, 0x6f8ca6],
    fogNearMul: 0.86,
    fogFarMul: 0.82,
    envMul: 0.95,
    neon: [0.75, 1.05, 1.15],
    neonI: 2.3,
    pink: [1.4, 0.5, 2.4],
    cyan: [0.3, 2.6, 3.2],
    billboard: 1.2,
    winWarm: [1.8, 1.2, 0.7],
    winCool: [0.6, 1.4, 2.0],
    winShop: [1.3, 0.95, 0.5],
    winDim: [0.4, 0.55, 0.65],
    glowWarm: 0xffc88a,
    glowCool: 0x5fe0ff,
    glowGold: 0xffe0a0,
    puff: 0x9fb2c0,
    roadRough: 0.24,
    roadEnv: 1.0,
    foliage: 0x9ad0c8,
  },
  {
    id: 'underpass',
    name: 'UNDERPASS',
    sub: 'Sodium lights through the dark',
    accent: '#ffcb5c',
    fog: 0x1a120a,
    bg: 0x050403,
    water: 0x0a0806,
    sun: 0xffb24a,
    sunI: 1.5,
    hemiSky: 0x6a5540,
    hemiGround: 0x140c06,
    hemiI: 0.52,
    fill: 0xffc98a,
    fillI: 0.95,
    haze: 0xff9a2e,
    hazeOp: 0.14,
    rain: 0xd8c0a0,
    rainOp: 0.12,
    sky: { rayleigh: 0.9, mie: 0.03, g: 0.92, exp: 0.07, cover: 0.72, density: 0.7, elev: 0.3 },
    cloud: [0x3a2a1a, 0x46301c, 0x30221a, 0x3e2c1e, 0x352618, 0x2a1e14],
    fogNearMul: 0.76,
    fogFarMul: 0.62,
    envMul: 0.78,
    neon: [1.15, 0.92, 0.62],
    neonI: 2.5,
    pink: [2.6, 0.6, 0.5],
    cyan: [2.4, 1.6, 0.5],
    billboard: 1.3,
    winWarm: [2.6, 1.3, 0.45],
    winCool: [1.3, 0.95, 0.5],
    winShop: [1.8, 1.0, 0.4],
    winDim: [0.6, 0.4, 0.2],
    glowWarm: 0xffb45c,
    glowCool: 0xffb050,
    glowGold: 0xffd67a,
    puff: 0x8a7a68,
    roadRough: 0.3,
    roadEnv: 0.9,
    foliage: 0xbfa070,
  },
];

function buildPalette(def) {
  const C = (h) => new THREE.Color(h);
  return {
    ...def,
    fogC: C(def.fog),
    bgC: C(def.bg),
    waterC: C(def.water),
    sunC: C(def.sun),
    hemiSkyC: C(def.hemiSky),
    hemiGroundC: C(def.hemiGround),
    fillC: C(def.fill),
    hazeC: C(def.haze),
    rainC: C(def.rain),
    cloudC: def.cloud.map(C),
    glowWarmC: C(def.glowWarm),
    glowCoolC: C(def.glowCool),
    glowGoldC: C(def.glowGold),
    puffC: C(def.puff),
    foliageC: C(def.foliage),
  };
}

export const DISTRICTS = RAW.map(buildPalette);

const L = (a, b, t) => a + (b - a) * t;

export class Districts {
  /**
   * @param {import('./environment.js').Environment} environment
   * @param {Object} M shared material library
   */
  constructor(environment, M) {
    this.environment = environment;
    this.M = M;
    this.index = 0;
    this.blend = 0;
    this.shown = DISTRICTS[0];
  }

  /** Jump straight to the first district (menu / new run / boot). */
  reset() {
    this.index = 0;
    this.blend = 0;
    this.shown = DISTRICTS[0];
    this._apply(DISTRICTS[0], DISTRICTS[0], 0);
  }

  _apply(a, b, t) {
    this.environment.setMood(a, b, t);
    const M = this.M;
    const lerp3 = (arrA, arrB) => [L(arrA[0], arrB[0], t), L(arrA[1], arrB[1], t), L(arrA[2], arrB[2], t)];

    const neon = lerp3(a.neon, b.neon);
    const neonI = L(a.neonI, b.neonI, t);
    M.neon.color.setRGB(neon[0] * neonI, neon[1] * neonI, neon[2] * neonI);
    const dimK = 0.49;
    M.neonDim.color.setRGB(neon[0] * neonI * dimK, neon[1] * neonI * dimK, neon[2] * neonI * dimK);

    const bill = L(a.billboard, b.billboard, t);
    M.billboard.color.setRGB(bill, bill, bill);

    const pink = lerp3(a.pink, b.pink);
    M.neonPink.color.setRGB(pink[0], pink[1], pink[2]);
    const cyan = lerp3(a.cyan, b.cyan);
    M.neonCyan.color.setRGB(cyan[0], cyan[1], cyan[2]);

    const ww = lerp3(a.winWarm, b.winWarm);
    M.winWarm.color.setRGB(ww[0], ww[1], ww[2]);
    const wd = lerp3(
      [a.winWarm[0] * 0.69, a.winWarm[1] * 0.59, a.winWarm[2] * 0.55],
      [b.winWarm[0] * 0.69, b.winWarm[1] * 0.59, b.winWarm[2] * 0.55],
      t
    );
    M.winWarmDeep.color.setRGB(wd[0], wd[1], wd[2]);
    const wc = lerp3(a.winCool, b.winCool);
    M.winCool.color.setRGB(wc[0], wc[1], wc[2]);
    const ws = lerp3(a.winShop, b.winShop);
    M.winShop.color.setRGB(ws[0], ws[1], ws[2]);
    const wdm = lerp3(a.winDim, b.winDim);
    M.winDim.color.setRGB(wdm[0], wdm[1], wdm[2]);

    M.glowWarm.color.lerpColors(a.glowWarmC, b.glowWarmC, t);
    M.glowCool.color.lerpColors(a.glowCoolC, b.glowCoolC, t);
    M.glowGold.color.lerpColors(a.glowGoldC, b.glowGoldC, t);
    M.puff.color.lerpColors(a.puffC, b.puffC, t);
    M.foliage.color.lerpColors(a.foliageC, b.foliageC, t);

    M.road.roughness = L(a.roadRough, b.roadRough, t);
    M.road.envMapIntensity = L(a.roadEnv, b.roadEnv, t);
  }

  /**
   * Advance the district cycle for the current run distance.
   * @returns {{ entered: object|null, shown: object, index: number, blend: number, transition: boolean }}
   */
  update(dt, distance) {
    const d = Math.max(0, distance);
    const step = Math.floor(d / DISTRICT_LENGTH);
    const idx = step % DISTRICTS.length;
    const into = d - step * DISTRICT_LENGTH;
    const transition = step > 0 && into < DISTRICT_BLEND;

    let a;
    let b;
    let t;
    let shown;
    if (transition) {
      const prev = (idx - 1 + DISTRICTS.length) % DISTRICTS.length;
      a = DISTRICTS[prev];
      b = DISTRICTS[idx];
      t = smoothstep(0, 1, into / DISTRICT_BLEND);
      shown = t < 0.5 ? a : b;
    } else {
      a = b = DISTRICTS[idx];
      t = 1;
      shown = DISTRICTS[idx];
    }
    this.blend = transition ? t : 0;

    let entered = null;
    if (idx !== this.index) {
      this.index = idx;
      entered = DISTRICTS[idx];
    } else if (step === 0) {
      this.index = 0;
    }
    this._apply(a, b, t);
    this.shown = shown;
    return { entered, shown, index: idx, blend: this.blend, transition };
  }
}
