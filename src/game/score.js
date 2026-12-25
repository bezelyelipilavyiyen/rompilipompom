// Run scoring: distance, coins, boost multiplier and run summary.

import { COIN_VALUE, DIST_SCORE_PER_M } from '../core/config.js';

export class ScoreSystem {
  constructor() {
    this.reset();
  }

  reset() {
    this.distance = 0;
    this.score = 0;
    this.coins = 0;
    this.smashes = 0;
    this.boosts = 0;
  }

  addDistance(meters, mult = 1) {
    this.distance += meters;
    this.score += meters * DIST_SCORE_PER_M * mult;
  }

  addCoin(mult = 1) {
    this.coins++;
    this.score += COIN_VALUE * mult;
  }

  getScore() {
    return Math.floor(this.score);
  }

  getDistance() {
    return Math.floor(this.distance);
  }

  /** Compare with the stored highscore and build the summary payload. */
  finalize(prevBest) {
    const score = this.getScore();
    const isRecord = score > prevBest;
    return {
      score,
      distance: this.getDistance(),
      coins: this.coins,
      smashes: this.smashes,
      boosts: this.boosts,
      isRecord,
      prevBest,
      best: isRecord ? score : prevBest,
    };
  }
}
