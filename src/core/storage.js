// Persistent progression + settings (localStorage, fail-safe for private mode).

import { DEFAULT_SETTINGS, STORAGE_KEYS } from './config.js';

function readRaw(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw;
  } catch {
    return fallback;
  }
}

function readNumber(key, fallback = 0) {
  const raw = readRaw(key, null);
  if (raw === null) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function write(key, value) {
  try {
    localStorage.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
}

export const storage = {
  getHighscore() {
    return Math.floor(readNumber(STORAGE_KEYS.highscore, 0));
  },
  setHighscore(v) {
    write(STORAGE_KEYS.highscore, Math.max(0, Math.floor(v)));
  },
  getTotalCoins() {
    return Math.floor(readNumber(STORAGE_KEYS.totalCoins, 0));
  },
  setTotalCoins(v) {
    write(STORAGE_KEYS.totalCoins, Math.max(0, Math.floor(v)));
  },
  getBestDistance() {
    return Math.floor(readNumber(STORAGE_KEYS.bestDistance, 0));
  },
  setBestDistance(v) {
    write(STORAGE_KEYS.bestDistance, Math.max(0, Math.floor(v)));
  },
  getRuns() {
    return Math.floor(readNumber(STORAGE_KEYS.runs, 0));
  },
  setRuns(v) {
    write(STORAGE_KEYS.runs, Math.max(0, Math.floor(v)));
  },

  getSettings() {
    const raw = readRaw(STORAGE_KEYS.settings, null);
    const out = { ...DEFAULT_SETTINGS };
    if (!raw) return out;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (['auto', 'low', 'medium', 'high', 'ultra'].includes(parsed.quality)) out.quality = parsed.quality;
        for (const k of ['master', 'music', 'sfx']) {
          if (typeof parsed[k] === 'number' && Number.isFinite(parsed[k])) out[k] = Math.min(1, Math.max(0, parsed[k]));
        }
        if (typeof parsed.muted === 'boolean') out.muted = parsed.muted;
        if (typeof parsed.shake === 'boolean') out.shake = parsed.shake;
        if (['auto', 'on', 'off'].includes(parsed.touchButtons)) out.touchButtons = parsed.touchButtons;
      }
    } catch {
      /* corrupted settings — fall back to defaults */
    }
    return out;
  },
  setSettings(settings) {
    try {
      write(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      /* ignore */
    }
  },

  resetProgress() {
    write(STORAGE_KEYS.highscore, 0);
    write(STORAGE_KEYS.totalCoins, 0);
    write(STORAGE_KEYS.bestDistance, 0);
    write(STORAGE_KEYS.runs, 0);
  },
};
