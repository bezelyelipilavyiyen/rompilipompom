// Encounter director: picks pattern templates by difficulty tier, spawns
// obstacles + coin trails ahead of the runner and keeps the rhythm varied.

import { LANES, LUCKY_CHANCE, LUCKY_CLUSTER } from '../core/config.js';

const SPAWN_Z = 230; // meters ahead at which new content is materialized
const DEPTH = { barrier: 0.8, beam: 0.8, crates: 1.85, dumpster: 2.1, truck: 6.0 };
const DODGE_TYPES = ['crates', 'dumpster'];

const ri = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rand = (a, b) => a + Math.random() * (b - a);

function otherLane(exclude) {
  const opts = [0, 1, 2].filter((l) => !exclude.includes(l));
  return opts.length ? pick(opts) : 1;
}

function shuffledLanes() {
  const a = [0, 1, 2];
  for (let i = 2; i > 0; i--) {
    const j = ri(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function dAct(speed) {
  return Math.max(14, speed * 1.05);
}
function dWeave(speed) {
  return Math.max(10, speed * 0.6);
}

// ---------------------------------------------------------------------------
// Pattern library. build(ctx) returns the pattern length in meters.
// ---------------------------------------------------------------------------
const PATTERNS = [
  {
    name: 'jumpSingle',
    minTier: 0,
    weight: 1.0,
    build(c) {
      const lane = ri(3);
      c.spawn('barrier', lane, 0);
      c.arc(lane, 0, 5, 0.95, 1.2, 2.0);
      return DEPTH.barrier;
    },
  },
  {
    name: 'arcJump',
    minTier: 0,
    weight: 1.0,
    build(c) {
      const lane = ri(3);
      c.spawn('barrier', lane, 0);
      c.arc(lane, 0, 5, 0.95, 1.3, 1.9);
      const free = otherLane([lane]);
      c.line(free, -3, 2, 0.95, 2.0);
      return DEPTH.barrier;
    },
  },
  {
    name: 'slideSingle',
    minTier: 0,
    weight: 1.0,
    build(c) {
      const lane = ri(3);
      c.spawn('beam', lane, 0);
      c.lowLine(lane, 0, 4, 0.48, 1.75);
      return DEPTH.beam;
    },
  },
  {
    name: 'dodgeSingle',
    minTier: 0,
    weight: 1.1,
    build(c) {
      const lane = ri(3);
      const type = pick(DODGE_TYPES);
      c.spawn(type, lane, 0);
      const free = otherLane([lane]);
      c.line(free, 4, 3, 0.95, 2.0);
      return DEPTH[type];
    },
  },
  {
    name: 'duo',
    minTier: 0,
    weight: 1.0,
    build(c) {
      const free = ri(3);
      const blocked = [0, 1, 2].filter((l) => l !== free);
      let maxD = 1;
      for (const lane of blocked) {
        const r = Math.random();
        let type;
        if (r < 0.34) type = 'barrier';
        else if (r < 0.62) type = 'beam';
        else type = pick(DODGE_TYPES);
        c.spawn(type, lane, 0);
        if (type === 'barrier') c.arc(lane, 0, 3, 1.0, 1.0, 1.6);
        else if (type === 'beam') c.lowLine(lane, 0, 2, 0.48, 1.6);
        maxD = Math.max(maxD, DEPTH[type]);
      }
      c.line(free, 4, 4, 0.95, 2.0);
      return maxD;
    },
  },
  {
    name: 'mixedPair',
    minTier: 1,
    weight: 1.0,
    build(c) {
      const [la, lb, lc] = shuffledLanes();
      c.spawn('barrier', la, 0);
      c.arc(la, 0, 5, 0.95, 1.2, 2.0);
      c.spawn('beam', lb, 0);
      c.lowLine(lb, 0, 3, 0.48, 1.7);
      c.line(lc, 4, 4, 0.95, 2.0);
      return 1.0;
    },
  },
  {
    name: 'jumpRun',
    minTier: 1,
    weight: 0.8,
    build(c) {
      const lane = ri(3);
      const d = dAct(c.speed);
      c.spawn('barrier', lane, 0);
      c.arc(lane, 0, 5, 0.95, 1.2, 2.0);
      c.spawn('barrier', lane, d);
      c.arc(lane, d, 5, 0.95, 1.2, 2.0);
      return d + DEPTH.barrier;
    },
  },
  {
    name: 'slideRun',
    minTier: 1,
    weight: 0.8,
    build(c) {
      const lane = ri(3);
      const d = Math.max(12, c.speed * 0.95);
      c.spawn('beam', lane, 0);
      c.lowLine(lane, 0, 4, 0.48, 1.75);
      c.spawn('beam', lane, d);
      c.lowLine(lane, d, 4, 0.48, 1.75);
      return d + DEPTH.beam;
    },
  },
  {
    name: 'slalom',
    minTier: 1,
    weight: 1.05,
    build(c) {
      const d = dWeave(c.speed);
      let lane = ri(3);
      let maxD = 1;
      for (let row = 0; row < 3; row++) {
        const off = row * d;
        const type = pick(['crates', 'dumpster', 'barrier', 'beam', 'crates']);
        c.spawn(type, lane, off);
        if (type === 'barrier') c.arc(lane, off, 3, 1.0, 1.0, 1.6);
        if (type === 'beam') c.lowLine(lane, off, 2, 0.48, 1.6);
        const nextLane = otherLane([lane]);
        c.line(nextLane, off + d * 0.5 + 1.0, 2, 0.95, 1.8);
        lane = nextLane;
        maxD = Math.max(maxD, DEPTH[type]);
      }
      return 2 * d + maxD;
    },
  },
  {
    name: 'tripleChoice',
    minTier: 2,
    weight: 1.1,
    build(c) {
      const [la, lb, lc] = shuffledLanes();
      c.spawn('barrier', la, 0);
      c.arc(la, 0, 5, 0.95, 1.2, 2.0);
      c.spawn('beam', lb, 0);
      c.lowLine(lb, 0, 3, 0.48, 1.7);
      const dodge = pick(DODGE_TYPES);
      c.spawn(dodge, lc, 0);
      c.line(lc, 5, 2, 0.95, 1.8);
      return Math.max(DEPTH.barrier, DEPTH[dodge]);
    },
  },
  {
    name: 'corridor',
    minTier: 2,
    weight: 0.85,
    build(c) {
      const d = Math.max(12, c.speed * 0.85);
      c.spawn('barrier', 0, 0);
      c.spawn('barrier', 2, 0);
      c.spawn('beam', 0, d);
      c.spawn('beam', 2, d);
      c.line(1, 3, 7, 0.95, 2.2);
      return d + DEPTH.beam;
    },
  },
  {
    name: 'gauntlet',
    minTier: 2,
    weight: 1.0,
    build(c) {
      const lane = ri(3);
      const d = dAct(c.speed);
      c.spawn('barrier', lane, 0);
      c.arc(lane, 0, 5, 0.95, 1.2, 2.0);
      c.spawn('beam', lane, d);
      c.lowLine(lane, d, 3, 0.48, 1.75);
      c.spawn('barrier', lane, 2 * d);
      c.arc(lane, 2 * d, 5, 0.95, 1.2, 2.0);
      return 2 * d + DEPTH.barrier;
    },
  },
  {
    name: 'truckLane',
    minTier: 2,
    weight: 0.8,
    build(c) {
      const lane = ri(3);
      c.spawn('truck', lane, 0);
      const free = otherLane([lane]);
      c.line(free, 7, 5, 0.95, 2.0);
      // a little reward arc across the second free lane
      const free2 = otherLane([lane, free]);
      c.line(free2, 1, 3, 0.95, 2.0);
      return DEPTH.truck;
    },
  },
  {
    name: 'truckWall',
    minTier: 3,
    weight: 1.0,
    build(c) {
      const free = ri(3);
      for (const lane of [0, 1, 2]) {
        if (lane !== free) c.spawn('truck', lane, 0);
      }
      c.line(free, 4, 7, 0.95, 2.0);
      let len = DEPTH.truck;
      if (Math.random() < 0.55) {
        const off = len + Math.max(10, c.speed * 0.55);
        c.spawn('beam', free, off);
        c.lowLine(free, off, 4, 0.48, 1.75);
        len = off + DEPTH.beam;
      }
      return len;
    },
  },
  {
    name: 'gauntletRev',
    minTier: 3,
    weight: 0.95,
    build(c) {
      const lane = ri(3);
      const d = dAct(c.speed);
      c.spawn('beam', lane, 0);
      c.lowLine(lane, 0, 4, 0.48, 1.75);
      c.spawn('barrier', lane, d);
      c.arc(lane, d, 5, 0.95, 1.2, 2.0);
      c.spawn('beam', lane, 2 * d);
      c.lowLine(lane, 2 * d, 4, 0.48, 1.75);
      return 2 * d + DEPTH.beam;
    },
  },
  {
    name: 'slalomFast',
    minTier: 3,
    weight: 1.0,
    build(c) {
      const d = Math.max(11, c.speed * 0.64);
      let lane = ri(3);
      let maxD = 1;
      for (let row = 0; row < 4; row++) {
        const off = row * d;
        const type = pick(['dumpster', 'crates', 'beam', 'barrier', 'dumpster']);
        c.spawn(type, lane, off);
        if (type === 'barrier') c.arc(lane, off, 3, 1.0, 1.0, 1.6);
        if (type === 'beam') c.lowLine(lane, off, 2, 0.48, 1.6);
        const nextLane = otherLane([lane]);
        c.line(nextLane, off + d * 0.5 + 1.0, 2, 0.95, 1.8);
        lane = nextLane;
        maxD = Math.max(maxD, DEPTH[type]);
      }
      return 3 * d + maxD;
    },
  },
];

export class Director {
  constructor(obstacles, coins) {
    this.obstacles = obstacles;
    this.coins = coins;
    this.reset();
  }

  reset() {
    this.nextEncounter = 50;
    this.nextCoinRun = 0; // handled inline in reset intro + gaps
    this.script = ['jumpSingle', 'slideSingle', 'dodgeSingle', 'arcJump'];
    this.lastName = '';
    this.spawnedCount = 0;
  }

  /** Seed the opening coin line in the middle lane (call after world reset). */
  seedIntroCoins() {
    this.coins.line(LANES[1], -13, 6, 0.95, 2.0);
    this.coins.amber(LANES[1], -26.5, 1.05);
  }

  _makeCtx(curDist, encDist, speed, tier) {
    const coins = this.coins;
    const obstacles = this.obstacles;
    const zAt = (offset) => -(encDist + offset - curDist);
    return {
      dist: encDist,
      curDist,
      speed,
      tier,
      zAt,
      spawn(type, lane, offset) {
        return obstacles.spawn(type, LANES[lane] + (Math.random() - 0.5) * 0.0, zAt(offset));
      },
      arc(lane, offset, count = 5, yBase = 0.95, peak = 1.25, spacing = 2.0) {
        coins.arc(LANES[lane], zAt(offset), count, yBase, peak, spacing);
      },
      line(lane, offset, count = 4, y = 0.95, spacing = 2.0) {
        coins.line(LANES[lane], zAt(offset), count, y, spacing);
      },
      lowLine(lane, offset, count = 3, y = 0.48, spacing = 1.7) {
        coins.lowLine(LANES[lane], zAt(offset), count, y, spacing);
      },
      lineAbs(lane, absDist, count = 4, y = 0.95, spacing = 2.0) {
        coins.line(LANES[lane], -(absDist - curDist), count, y, spacing);
      },
      amber(lane, absDist, y = 1.08) {
        coins.amber(LANES[lane], -(absDist - curDist), y);
      },
      lucky(lane, absDist, y = 1.0) {
        coins.lucky(LANES[lane], -(absDist - curDist), y);
      },
    };
  }

  _choosePattern(tier) {
    if (this.script.length) {
      const name = this.script.shift();
      return PATTERNS.find((p) => p.name === name);
    }
    let total = 0;
    const pool = [];
    for (const p of PATTERNS) {
      if (p.minTier > tier) continue;
      const w = p.weight * (p.minTier === tier ? 1.35 : 1.0);
      pool.push([p, w]);
      total += w;
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      let r = Math.random() * total;
      for (const [p, w] of pool) {
        r -= w;
        if (r <= 0) {
          if (p.name === this.lastName && attempt < 3) break;
          return p;
        }
      }
    }
    return pool[ri(pool.length)][0];
  }

  update(curDist, speed, tier) {
    let guard = 0;
    while (this.nextEncounter - curDist < SPAWN_Z && guard < 5) {
      guard++;
      const encDist = this.nextEncounter;
      const pat = this._choosePattern(tier);
      const ctx = this._makeCtx(curDist, encDist, speed, tier);
      const len = pat.build(ctx);
      this.lastName = pat.name;
      this.spawnedCount++;

      const gap =
        Math.min(36, Math.max(14, speed * (0.72 + tier * 0.05))) + rand(2, 9);
      // breather coin run in the quiet stretch after the pattern, sometimes
      // capped with a high-value amber crystal or a cluster of lucky star coins
      if (gap >= 11) {
        const lane = ri(3);
        const start = encDist + len + 4.5;
        const count = Math.min(6, Math.max(2, Math.floor((gap - 6) / 2.2)));
        if (count >= 2) {
          const amberChance = 0.34 + Math.min(0.18, tier * 0.04);
          const hasAmber = Math.random() < amberChance;
          const coinCount = hasAmber ? count - 1 : count;
          const hasLucky = Math.random() < LUCKY_CHANCE;
          const luckyCount = hasLucky ? Math.min(LUCKY_CLUSTER, coinCount) : 0;
          const normalCount = coinCount - luckyCount;
          if (normalCount > 0) ctx.lineAbs(lane, start, normalCount, 0.95, 2.1);
          // the last coins of the run turn into lucky stars
          for (let i = normalCount; i < coinCount; i++) {
            ctx.lucky(lane, start + i * 2.1, 1.0);
          }
          if (hasAmber) {
            const amberLane = Math.random() < 0.55 ? lane : ri(3);
            ctx.amber(amberLane, start + (count - 1) * 2.1, 1.06);
          }
        }
      }
      this.nextEncounter = encDist + len + gap;
    }
  }
}
