// Coin combo chain. Consecutive coin pickups build a count that starts showing
// at COMBO_START (3), levels up at COMBO_TIERS (15 / 30 / 60) and breaks after
// COMBO_WINDOW (2 s) with no pickup. Pure logic — UI and audio live elsewhere.

import { COMBO_WINDOW, COMBO_TIERS } from '../core/config.js';

export class ComboSystem {
  constructor() {
    this.reset();
  }

  reset() {
    this.count = 0;
    this.timer = 0;
    this.tier = -1; // index into COMBO_TIERS once active, -1 when no chain
    this.active = false;
  }

  /** Highest tier index reached by `count`, or -1 below COMBO_START. */
  tierFor(count) {
    for (let i = COMBO_TIERS.length - 1; i >= 0; i--) {
      if (count >= COMBO_TIERS[i].at) return i;
    }
    return -1;
  }

  /**
   * Register one pickup worth `units` coins. Returns what changed:
   * { count, tier, active, started, tierUp, voice }.
   * `voice` is the callout key when the pickup crosses into a voiced tier.
   */
  add(units = 1) {
    this.count += units;
    this.timer = COMBO_WINDOW;
    const idx = this.tierFor(this.count);
    const wasActive = this.active;
    const prevTier = this.tier;
    this.tier = idx;
    this.active = idx >= 0;
    const started = this.active && !wasActive;
    const tierUp = this.active && (!wasActive || idx > prevTier);
    return {
      count: this.count,
      tier: idx,
      active: this.active,
      started,
      tierUp,
      voice: tierUp && COMBO_TIERS[idx].voice ? COMBO_TIERS[idx].voice : null,
    };
  }

  /** Advance the expiry timer; returns true on the frame the chain drops. */
  update(dt) {
    if (!this.active) return false;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.reset();
      return true;
    }
    return false;
  }
}
