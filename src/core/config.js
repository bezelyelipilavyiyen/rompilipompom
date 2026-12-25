// Global gameplay + rendering constants for ROMPILIPOMPOM.

export const LANES = [-3.4, 0, 3.4];
export const LANE_HALF = 1.7;

export const ROAD_W = 12.4;
export const ROAD_HALF = ROAD_W / 2;
export const ROAD_TILE_LEN = 15; // meters of road per texture tile (matches lane dash layout)
export const SIDEWALK_INNER = 6.36;
export const SIDEWALK_OUTER = 9.6;
export const SIDEWALK_Y = 0.14;

export const BLOCK_LEN = 36;

export const START_SPEED = 13.5;
export const MAX_SPEED = 34;
export const SPEED_RAMP = 1500; // meters; exponential approach to max speed
export const BOOST_SPEED_MUL = 1.5;
export const BOOST_DURATION = 6.0;
export const BOOST_ITEMS = 10;
export const LUCKY_CHANCE = 0.25; // chance a breather coin run carries lucky star coins
export const LUCKY_CLUSTER = 3; // how many lucky coins can cap a run
export const LUCKY_VALUE = 3; // regular coins credited per lucky coin

// Coin combo: chains consecutive coin pickups (1 per coin, plus the coin value
// of lucky stars and amber crystals). It appears at COMBO_START coins, drops
// after COMBO_WINDOW seconds with no pickup, and levels up at the tiers below.
export const COMBO_START = 3;
export const COMBO_WINDOW = 2.0;
export const COMBO_TIERS = [
  { at: COMBO_START, key: 'combo', label: 'COMBO', voice: null },
  { at: 15, key: 'pompa', label: 'POMPA', voice: 'pompa' },
  { at: 30, key: 'amonga', label: 'AMONGA', voice: 'amonga' },
  { at: 60, key: 'kongalala', label: 'KONGALALA', voice: 'kongalala' },
];

export const GRAVITY = 32;
export const JUMP_V = 12.6;
export const FAST_FALL_V = -24;
export const SLIDE_TIME = 0.85;
export const LANE_SPRING = 15;

export const COIN_VALUE = 25;
export const AMBER_VALUE = 5; // coins credited per amber crystal (score only)
export const DIST_SCORE_PER_M = 10;

export const BOOST_FOV_KICK = 15;

export const STORAGE_PREFIX = 'rpp.';

export const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];

/** Rendering presets. "auto" is resolved to one of these at runtime. */
export const QUALITY_PRESETS = {
  low: {
    label: 'Low',
    pixelRatio: 1.0,
    shadows: 0,
    composer: false,
    bloom: false,
    ssao: false,
    dof: false,
    msaa: 0,
    particles: 0.35,
    rain: 180,
    steam: 0,
    blocks: 9,
    fogNear: 26,
    fogFar: 190,
    envIntensity: 0.7,
    aniso: 2,
    signDensity: 0.65,
    speedLines: false,
  },
  medium: {
    label: 'Medium',
    pixelRatio: 1.25,
    shadows: 1024,
    composer: true,
    bloom: true,
    ssao: false,
    dof: false,
    msaa: 0,
    particles: 0.6,
    rain: 520,
    steam: 1,
    blocks: 11,
    fogNear: 30,
    fogFar: 230,
    envIntensity: 0.85,
    aniso: 4,
    signDensity: 0.9,
    speedLines: true,
  },
  high: {
    label: 'High',
    pixelRatio: 1.75,
    shadows: 2048,
    composer: true,
    bloom: true,
    ssao: true,
    dof: false,
    msaa: 4,
    particles: 0.85,
    rain: 900,
    steam: 2,
    blocks: 12,
    fogNear: 34,
    fogFar: 270,
    envIntensity: 1.0,
    aniso: 8,
    signDensity: 1.0,
    speedLines: true,
  },
  ultra: {
    label: 'Ultra',
    pixelRatio: 2.0,
    shadows: 4096,
    composer: true,
    bloom: true,
    ssao: true,
    dof: true,
    msaa: 4,
    particles: 1.0,
    rain: 1300,
    steam: 2,
    blocks: 12,
    fogNear: 36,
    fogFar: 310,
    envIntensity: 1.15,
    aniso: 16,
    signDensity: 1.0,
    speedLines: true,
  },
};

export const QUALITY_NOTES = {
  auto: 'Auto picks the best preset for this device and adapts live to keep the run smooth.',
  low: 'Low — no shadows or post-processing. Fastest mode for older phones.',
  medium: 'Medium — soft shadows and bloom. A balanced pick for mobile.',
  high: 'High — 2K shadows, MSAA, bloom, SSAO and every effect.',
  ultra: 'Ultra — 4K shadows, depth of field and maximum particle density.',
};

export const DEFAULT_SETTINGS = {
  quality: 'auto',
  master: 0.85,
  music: 0.62,
  sfx: 0.88,
  muted: false,
  shake: true,
  touchButtons: 'auto', // 'auto' | 'on' | 'off'
};

export const STORAGE_KEYS = {
  highscore: STORAGE_PREFIX + 'highscore',
  totalCoins: STORAGE_PREFIX + 'totalCoins',
  bestDistance: STORAGE_PREFIX + 'bestDistance',
  runs: STORAGE_PREFIX + 'runs',
  settings: STORAGE_PREFIX + 'settings',
};

export function speedAtDistance(dist) {
  // asymptotic ramp: 13.5 -> 34 m/s
  return START_SPEED + (MAX_SPEED - START_SPEED) * (1 - Math.exp(-Math.max(0, dist) / SPEED_RAMP));
}

export function difficultyAtDistance(dist) {
  if (dist < 160) return 0;
  if (dist < 480) return 1;
  if (dist < 1000) return 2;
  return 3;
}
