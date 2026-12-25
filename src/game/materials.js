// Texture loading + shared PBR material library.

import * as THREE from 'three';

const BASE = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/');

export function assetUrl(rel) {
  return BASE + rel.replace(/^\/+/, '');
}

export function texUrl(name) {
  return assetUrl('assets/textures/' + name);
}

// name -> [file, colorSpace, repeatWrap, anisotropy]
const TEX_DEFS = {
  roadMap: ['road_albedo.png', 'srgb', true],
  roadNormal: ['road_normal.png', 'linear', true],
  roadRough: ['road_rough.png', 'linear', true],
  sidewalkMap: ['sidewalk_albedo.png', 'srgb', true],
  sidewalkNormal: ['sidewalk_normal.png', 'linear', true],
  sidewalkRough: ['sidewalk_rough.png', 'linear', true],
  brickMap: ['brick_albedo.png', 'srgb', true],
  brickNormal: ['brick_normal.png', 'linear', true],
  brickRough: ['brick_rough.png', 'linear', true],
  concreteMap: ['concrete_albedo.png', 'srgb', true],
  concreteNormal: ['concrete_normal.png', 'linear', true],
  concreteRough: ['concrete_rough.png', 'linear', true],
  corrugatedMap: ['corrugated_albedo.png', 'srgb', true],
  corrugatedNormal: ['corrugated_normal.png', 'linear', true],
  corrugatedRough: ['corrugated_rough.png', 'linear', true],
  paintedMap: ['painted_albedo.png', 'srgb', true],
  paintedNormal: ['painted_normal.png', 'linear', true],
  paintedRough: ['painted_rough.png', 'linear', true],
  rustMap: ['rust_albedo.png', 'srgb', true],
  rustNormal: ['rust_normal.png', 'linear', true],
  rustRough: ['rust_rough.png', 'linear', true],
  roofMap: ['roof_albedo.png', 'srgb', true],
  roofNormal: ['roof_normal.png', 'linear', true],
  roofRough: ['roof_rough.png', 'linear', true],
  barkMap: ['bark_albedo.png', 'srgb', true],
  barkNormal: ['bark_normal.png', 'linear', true],
  barkRough: ['bark_rough.png', 'linear', true],
  hazardMap: ['hazard_albedo.png', 'srgb', true],
  hazardRough: ['hazard_rough.png', 'linear', true],
  tarpMap: ['tarp_albedo.png', 'srgb', true],
  waterNormal: ['water_normal.png', 'linear', true],
  signsAtlas: ['signs_atlas.png', 'srgb', false],
  billboardMap: ['billboard.png', 'srgb', false],
  emblemMap: ['emblem.png', 'srgb', false],
  coinMap: ['coin_albedo.png', 'srgb', false],
  coinNormal: ['coin_normal.png', 'linear', false],
  coinRough: ['coin_rough.png', 'linear', false],
  foliageAutumn: ['foliage_autumn.png', 'srgb', false],
  foliageGreen: ['foliage_green.png', 'srgb', false],
  glowMap: ['glow.png', 'srgb', false],
  puffMap: ['puff.png', 'srgb', false],
  sparkMap: ['spark.png', 'srgb', false],
};

export const TEX_NAMES = Object.keys(TEX_DEFS);

export async function loadTextures(manager, maxAniso = 4) {
  const loader = new THREE.TextureLoader(manager);
  const tex = {};
  const jobs = TEX_NAMES.map(async (key) => {
    const [file, space, repeat] = TEX_DEFS[key];
    const t = await loader.loadAsync(texUrl(file));
    t.name = key;
    t.colorSpace = space === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.anisotropy = repeat ? Math.min(maxAniso, 16) : 1;
    if (key === 'signsAtlas' || key === 'billboardMap') t.generateMipmaps = true;
    tex[key] = t;
    return t;
  });
  await Promise.all(jobs);
  return tex;
}

function std(params) {
  const m = new THREE.MeshStandardMaterial(params);
  return m;
}

function hdrBasic(r, g, b, extra = {}) {
  const c = new THREE.Color();
  c.setRGB(r, g, b);
  return new THREE.MeshBasicMaterial({ color: c, ...extra });
}

/** Build the shared material library used by world geometry, obstacles and FX. */
export function buildMaterials(tex) {
  const M = {};

  // ---------- road / ground ----------
  M.road = std({
    map: tex.roadMap,
    normalMap: tex.roadNormal,
    normalScale: new THREE.Vector2(0.12, 0.12),
    roughness: 0.36,
    metalness: 0.0,
    envMapIntensity: 0.8,
  });
  M.sidewalk = std({
    map: tex.sidewalkMap,
    normalMap: tex.sidewalkNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: tex.sidewalkRough,
    roughness: 1.0,
    metalness: 0.04,
    envMapIntensity: 0.75,
  });
  M.curb = std({
    map: tex.concreteMap,
    normalMap: tex.concreteNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: tex.concreteRough,
    roughness: 0.95,
    color: 0x9a958c,
    envMapIntensity: 0.5,
  });

  // ---------- building shells ----------
  M.brick = std({
    map: tex.brickMap,
    normalMap: tex.brickNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: tex.brickRough,
    roughness: 1.0,
    envMapIntensity: 0.55,
  });
  M.concrete = std({
    map: tex.concreteMap,
    normalMap: tex.concreteNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: tex.concreteRough,
    roughness: 1.0,
    envMapIntensity: 0.5,
  });
  M.concreteDark = std({
    map: tex.concreteMap,
    normalMap: tex.concreteNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: tex.concreteRough,
    roughness: 1.0,
    color: 0x777069,
    envMapIntensity: 0.5,
  });
  M.corrugated = std({
    map: tex.corrugatedMap,
    normalMap: tex.corrugatedNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: tex.corrugatedRough,
    roughness: 1.0,
    metalness: 0.35,
    envMapIntensity: 0.85,
  });
  const paintedBase = {
    map: tex.paintedMap,
    normalMap: tex.paintedNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: tex.paintedRough,
    roughness: 1.0,
    envMapIntensity: 0.55,
  };
  M.paintedOchre = std({ ...paintedBase, color: 0xd9b26a });
  M.paintedTeal = std({ ...paintedBase, color: 0x6fa5a0 });
  M.paintedMaroon = std({ ...paintedBase, color: 0x9a5348 });
  M.paintedCream = std({ ...paintedBase, color: 0xd8cdb6 });
  M.paintedSlate = std({ ...paintedBase, color: 0x7f8894 });
  M.rust = std({
    map: tex.rustMap,
    normalMap: tex.rustNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: tex.rustRough,
    roughness: 1.0,
    metalness: 0.3,
    envMapIntensity: 0.75,
  });
  M.roof = std({
    map: tex.roofMap,
    normalMap: tex.roofNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: tex.roofRough,
    roughness: 1.0,
    metalness: 0.15,
    envMapIntensity: 0.7,
  });
  M.wood = std({
    map: tex.barkMap,
    normalMap: tex.barkNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: tex.barkRough,
    roughness: 1.0,
    color: 0xc59a6a,
    envMapIntensity: 0.4,
  });
  M.woodDark = std({
    map: tex.barkMap,
    normalMap: tex.barkNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.85,
    color: 0x6a4c32,
    envMapIntensity: 0.35,
  });
  M.tarp = std({
    map: tex.tarpMap,
    roughness: 0.78,
    metalness: 0.02,
    side: THREE.DoubleSide,
    envMapIntensity: 0.4,
  });
  M.bark = std({
    map: tex.barkMap,
    normalMap: tex.barkNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: tex.barkRough,
    roughness: 1.0,
    color: 0xa08a76,
    envMapIntensity: 0.35,
  });

  // ---------- metals / glass ----------
  M.metalDark = std({ color: 0x181b20, roughness: 0.52, metalness: 0.82, envMapIntensity: 0.9 });
  M.metalMid = std({ color: 0x4b5158, roughness: 0.42, metalness: 0.88, envMapIntensity: 1.0 });
  M.steel = std({ color: 0x8a9199, roughness: 0.3, metalness: 0.95, envMapIntensity: 1.1 });
  M.glass = std({
    color: 0x0a1119,
    roughness: 0.07,
    metalness: 0.92,
    envMapIntensity: 1.9,
  });
  M.glassDim = std({
    color: 0x131a20,
    roughness: 0.16,
    metalness: 0.85,
    envMapIntensity: 1.25,
  });
  M.rubber = std({ color: 0x0c0c0e, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.25 });
  M.hazard = std({
    map: tex.hazardMap,
    roughnessMap: tex.hazardRough,
    roughness: 1.0,
    metalness: 0.15,
    envMapIntensity: 0.7,
  });

  // ---------- emissive / HDR basic materials (feed bloom) ----------
  M.winWarm = hdrBasic(2.25, 1.12, 0.4);
  M.winWarmDeep = hdrBasic(1.55, 0.66, 0.22);
  M.winCool = hdrBasic(0.68, 1.16, 1.8);
  M.winDim = hdrBasic(0.6, 0.4, 0.24);
  M.winShop = hdrBasic(1.42, 0.8, 0.3);
  // room interiors: lamp glow, curtains and furniture silhouettes
  const c = document.createElement('canvas');
  c.width = 64; c.height = 96;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 30, 4, 32, 40, 72);
  grad.addColorStop(0, '#fff'); grad.addColorStop(1, '#4a4a4a');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 96);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, 0, 11, 96); g.fillRect(53, 0, 11, 96); g.fillRect(16, 72, 26, 24); g.fillRect(0, 0, 64, 12);
  const room = new THREE.CanvasTexture(c);
  room.colorSpace = THREE.SRGBColorSpace;
  for (const n of ['winWarm', 'winWarmDeep', 'winCool', 'winDim']) M[n].map = room;
  // street-art posters
  ['ROMPI!', 'POMPA', 'ROAR'].forEach((word, i) => {
    const p = document.createElement('canvas'); p.width = 128; p.height = 160;
    const q = p.getContext('2d');
    q.fillStyle = ['#d93a6a', '#1c8fa8', '#d98a1c'][i]; q.fillRect(0, 0, 128, 160);
    for (let n = 0; n < 500; n++) { q.fillStyle = `rgba(${n % 2 ? '0,0,0' : '255,255,255'},0.12)`; q.fillRect(Math.random() * 128, Math.random() * 160, 3, 3); }
    q.fillStyle = '#fff4dc'; q.textAlign = 'center'; q.font = '700 34px sans-serif'; q.fillText(word, 64, 90, 112);
    q.strokeStyle = '#fff4dc'; q.lineWidth = 5; q.strokeRect(9, 9, 110, 142);
    const t = new THREE.CanvasTexture(p); t.colorSpace = THREE.SRGBColorSpace;
    M['poster' + i] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 });
  });
  M.neonPink = hdrBasic(3.2, 0.25, 1.5);
  M.neonCyan = hdrBasic(0.2, 2.3, 2.8);
  M.lampHead = hdrBasic(4.4, 2.55, 1.0);
  M.tailLight = hdrBasic(3.6, 0.28, 0.14);
  M.headLight = hdrBasic(3.4, 2.6, 1.55);
  M.neon = new THREE.MeshBasicMaterial({
    map: tex.signsAtlas,
    color: new THREE.Color().setRGB(2.35, 2.35, 2.35),
  });
  M.neonDim = new THREE.MeshBasicMaterial({
    map: tex.signsAtlas,
    color: new THREE.Color().setRGB(1.15, 1.15, 1.15),
  });
  M.billboard = new THREE.MeshBasicMaterial({
    map: tex.billboardMap,
    color: new THREE.Color().setRGB(1.35, 1.35, 1.35),
  });
  M.beacon = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(4.2, 1.5, 0.25) });
  M.beaconCyan = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.4, 2.6, 3.2) });

  // ---------- decals / foliage ----------
  M.emblemDecal = std({
    map: tex.emblemMap,
    transparent: true,
    alphaTest: 0.08,
    roughness: 0.6,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  M.foliage = std({
    map: tex.foliageAutumn,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });
  M.foliageGreen = std({
    map: tex.foliageGreen,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.0,
    color: 0xc9b98a,
    envMapIntensity: 0.3,
  });

  // ---------- coins ----------
  M.coin = std({
    map: tex.coinMap,
    normalMap: tex.coinNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: tex.coinRough,
    roughness: 0.4,
    metalness: 1.0,
    color: 0xffdf9c,
    emissive: new THREE.Color(0xff9a2a),
    emissiveMap: tex.coinMap,
    emissiveIntensity: 0.9,
    envMapIntensity: 1.8,
  });

  // Harbor amber: faceted, self-lit crystal worth several coins.
  // Emissive stays moderate so the flat-shaded facets keep their contrast.
  M.amber = std({
    color: 0xffb236,
    roughness: 0.16,
    metalness: 0.08,
    emissive: new THREE.Color(0xff6a0a),
    emissiveIntensity: 1.0,
    flatShading: true,
    envMapIntensity: 2.4,
  });

  // Lucky star coin: self-lit violet/magenta so it reads instantly against gold.
  M.lucky = std({
    color: 0xff62e6,
    roughness: 0.24,
    metalness: 0.55,
    emissive: new THREE.Color(0xc21bff),
    emissiveIntensity: 1.35,
    envMapIntensity: 2.2,
  });

  // ---------- sprites (shared) ----------
  M.glowWarm = new THREE.SpriteMaterial({
    map: tex.glowMap,
    color: 0xffb45c,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.9,
    fog: true,
  });
  M.glowGold = new THREE.SpriteMaterial({
    map: tex.glowMap,
    color: 0xffd67a,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.95,
  });
  M.glowCool = new THREE.SpriteMaterial({
    map: tex.glowMap,
    color: 0x5fc8ff,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.8,
  });
  M.glowRed = new THREE.SpriteMaterial({
    map: tex.glowMap,
    color: 0xff3524,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.85,
  });
  M.puff = new THREE.SpriteMaterial({
    map: tex.puffMap,
    color: 0xcdbfae,
    transparent: true,
    depthWrite: false,
    opacity: 0.34,
  });

  return M;
}

/** Lightweight materials used by particles / auras / rings. */
export function buildFxMaterials(tex) {
  return {
    glowTex: tex.glowMap,
    puffTex: tex.puffMap,
    sparkTex: tex.sparkMap,
    ring: new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(3.2, 1.9, 0.7),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    }),
  };
}

/** Animated beacon pulse: call every frame. */
export function updateBeaconMaterials(M, time, boost = 0) {
  const pulse = 0.72 + 0.28 * Math.sin(time * 6.4);
  const pulse2 = 0.65 + 0.35 * Math.sin(time * 6.4 + 1.7);
  M.beacon.color.setRGB(4.4 * pulse + boost, 1.5 * pulse + boost * 0.4, 0.24 * pulse);
  M.beaconCyan.color.setRGB(0.4 * pulse2, 2.6 * pulse2, 3.2 * pulse2);
}

export function disposeMaterials(M) {
  for (const m of Object.values(M)) {
    if (m && typeof m.dispose === 'function') m.dispose();
  }
}
