// DOM / HUD controller: screens, menus, settings, game-over card, toasts,
// boost meter, banner and coin pops. Pure presentation — game logic lives in main.

import {
  QUALITY_NOTES,
  QUALITY_PRESETS,
  BOOST_ITEMS,
  BOOST_DURATION,
  COMBO_TIERS,
} from '../core/config.js';
import { formatInt, clamp01 } from '../core/utils.js';
import { storage } from '../core/storage.js';

const $ = (id) => document.getElementById(id);

export class UI {
  /**
   * @param {Object} handlers event callbacks supplied by main.js
   */
  constructor(handlers = {}) {
    this.h = handlers;
    this.screen = 'loading';
    this.settings = null;
    this.isTouchDevice = false;
    this.settingsReturn = 'menu';
    this._bannerTimer = 0;
    this._toastTimer = 0;
    this._hitTimer = 0;
    this._closeCallTimer = 0;
    this._districtBannerTimer = 0;
    this._resetArmed = false;
    this._resetTimer = 0;
    this._noteDefault = '';
    this._last = { score: -1, dist: -1, coins: -1, charge: -1, active: null, full: null, frac: -1 };
    this._popCount = 0;

    this.el = {
      app: $('app'),
      hud: $('hud'),
      screens: {
        loading: $('screen-loading'),
        menu: $('screen-menu'),
        paused: $('screen-pause'),
        settings: $('screen-settings'),
        gameover: $('screen-gameover'),
      },
      // loading
      loadingFill: $('loading-fill'),
      loadingPct: $('loading-pct'),
      loadingText: $('loading-text'),
      // menu stats
      statHighscore: $('stat-highscore'),
      statBestDist: $('stat-bestdist'),
      statCoins: $('stat-coins'),
      statDistance: $('stat-distance'),
      statRuns: $('stat-runs'),
      btnPlay: $('btn-play'),
      btnSettings: $('btn-settings'),
      btnMute: $('btn-mute'),
      btnMuteText: $('btn-mute-text'),
      // pause
      btnResume: $('btn-resume'),
      btnPauseRestart: $('btn-pause-restart'),
      btnPauseSettings: $('btn-pause-settings'),
      btnPauseQuit: $('btn-pause-quit'),
      // settings
      btnSettingsClose: $('btn-settings-close'),
      segQuality: $('seg-quality'),
      qualityNote: $('quality-note'),
      sliders: {
        master: { input: $('vol-master'), out: $('vol-master-out') },
        music: { input: $('vol-music'), out: $('vol-music-out') },
        sfx: { input: $('vol-sfx'), out: $('vol-sfx-out') },
      },
      tglMute: $('tgl-mute'),
      tglShake: $('tgl-shake'),
      tglTouch: $('tgl-touch'),
      btnReset: $('btn-reset-progress'),
      resetNote: $('reset-note'),
      // game over
      goCard: $('screen-gameover'),
      goTitle: $('go-title'),
      goCap: $('go-cap'),
      goNewBest: $('go-new-best'),
      goScore: $('go-score'),
      goDistance: $('go-distance'),
      goCoins: $('go-coins'),
      goBestCap: $('go-best-cap'),
      goBest: $('go-best'),
      goAgainNote: $('go-again-note'),
      btnRestart: $('btn-restart'),
      btnMenu: $('btn-menu'),
      // hud
      hudScore: $('hud-score'),
      hudDistance: $('hud-distance'),
      hudCoins: $('hud-coins'),
      coinPill: document.querySelector('.coin-pill'),
      boostMeter: $('boost-meter'),
      boostPips: $('boost-pips'),
      boostWord: $('boost-meter-text'),
      boostCount: $('boost-meter-count'),
      boostTimerFill: $('boost-timer-fill'),
      boostBanner: $('boost-banner'),
      combo: $('combo-readout'),
      comboLabel: $('combo-label'),
      comboCount: $('combo-count'),
      coinLayer: $('coin-pop-layer'),
      btnPause: $('btn-pause'),
      districtPill: $('district-pill'),
      districtName: $('district-name'),
      closeCall: $('close-call'),
      closeCallAmount: $('close-call-amount'),
      closeCallSub: $('close-call-sub'),
      districtBanner: $('district-banner'),
      districtBannerName: $('district-banner-name'),
      districtBannerSub: $('district-banner-sub'),
      // fx
      fxFlash: $('fx-flash'),
      fxHit: $('fx-hit'),
      toast: $('toast'),
      rotateHint: $('rotate-hint'),
    };

    this._noteDefault = this.el.resetNote ? this.el.resetNote.textContent : '';
    this._rotateHintShown = false;
    this._rotateHintTimer = null;
    this._rotateHintOut = null;
    this._buildPips();
    this._bind();
  }

  // -------------------------------------------------------------- structure
  _buildPips() {
    const host = this.el.boostPips;
    if (!host) return;
    host.textContent = '';
    for (let i = 0; i < BOOST_ITEMS; i++) host.appendChild(document.createElement('i'));
    this.pips = Array.from(host.children);
  }

  _sfx(kind) {
    if (this.h && typeof this.h.sfx === 'function') this.h.sfx(kind);
  }

  _bind() {
    const click = (el, fn) => {
      if (!el) return;
      el.addEventListener('click', (e) => {
        fn(e);
      });
    };

    click(this.el.btnPlay, () => {
      this._sfx('ui');
      this.h.onPlay && this.h.onPlay();
    });
    click(this.el.btnSettings, () => {
      this._sfx('ui');
      this.openSettings('menu');
    });
    click(this.el.btnMute, () => {
      this.h.onToggleMute && this.h.onToggleMute();
    });
    click(this.el.btnPause, () => {
      this.h.onPause && this.h.onPause();
    });
    click(this.el.btnResume, () => {
      this._sfx('ui');
      this.h.onResume && this.h.onResume();
    });
    click(this.el.btnPauseRestart, () => {
      this._sfx('ui');
      this.h.onRestart && this.h.onRestart();
    });
    click(this.el.btnPauseSettings, () => {
      this._sfx('ui');
      this.openSettings('paused');
    });
    click(this.el.btnPauseQuit, () => {
      this._sfx('back');
      this.h.onQuit && this.h.onQuit();
    });
    click(this.el.btnSettingsClose, () => this.closeSettings());
    click(this.el.btnRestart, () => {
      this._sfx('ui');
      this.h.onRestart && this.h.onRestart();
    });
    click(this.el.btnMenu, () => {
      this._sfx('ui');
      this.h.onMenu && this.h.onMenu();
    });

    // quality segmented control
    if (this.el.segQuality) {
      this.el.segQuality.querySelectorAll('button[data-q]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this._sfx('ui');
          const q = btn.dataset.q;
          if (!this.settings || this.settings.quality === q) return;
          this.settings.quality = q;
          storage.setSettings(this.settings);
          this._paintSettings();
          this.h.onSettingsChange && this.h.onSettingsChange(this.settings, 'quality');
        });
      });
    }

    // volume sliders
    for (const key of ['master', 'music', 'sfx']) {
      const row = this.el.sliders[key];
      if (!row || !row.input) continue;
      row.input.addEventListener('input', () => {
        if (!this.settings) return;
        const v = Math.min(100, Math.max(0, Number(row.input.value) || 0));
        this.settings[key] = v / 100;
        storage.setSettings(this.settings);
        this._paintSlider(key);
        this.h.onSettingsChange && this.h.onSettingsChange(this.settings, key);
      });
      row.input.addEventListener('change', () => {
        this._sfx('ui');
      });
    }

    // switches
    const toggle = (el, fn) => {
      if (!el) return;
      el.addEventListener('click', () => {
        if (!this.settings) return;
        this._sfx('ui');
        fn();
      });
    };
    toggle(this.el.tglMute, () => {
      this.h.onToggleMute && this.h.onToggleMute();
    });
    toggle(this.el.tglShake, () => {
      this.settings.shake = !this.settings.shake;
      storage.setSettings(this.settings);
      this._paintSettings();
      this.h.onSettingsChange && this.h.onSettingsChange(this.settings, 'shake');
    });
    toggle(this.el.tglTouch, () => {
      const on = this.settings.touchButtons === 'on' || (this.settings.touchButtons === 'auto' && this.isTouchDevice);
      this.settings.touchButtons = on ? 'off' : 'on';
      storage.setSettings(this.settings);
      this._paintSettings();
      this.h.onSettingsChange && this.h.onSettingsChange(this.settings, 'touchButtons');
    });

    // reset progress (two-step)
    click(this.el.btnReset, () => {
      if (!this._resetArmed) {
        this._resetArmed = true;
        this.el.btnReset.textContent = 'SURE?';
        this.el.resetNote.textContent = 'Click again to wipe it: best score, coins and runs.';
        clearTimeout(this._resetTimer);
        this._resetTimer = setTimeout(() => this._disarmReset(), 3200);
        this._sfx('ui');
        return;
      }
      this._sfx('back');
      this._disarmReset();
      storage.resetProgress();
      this.el.resetNote.textContent = 'Progress cleared. A fresh start.';
      this.refreshStats();
      this.h.onResetProgress && this.h.onResetProgress();
      clearTimeout(this._resetTimer);
      this._resetTimer = setTimeout(() => {
        if (this.el.resetNote) this.el.resetNote.textContent = this._noteDefault;
      }, 2600);
    });

    // click sounds for pause/settings backdrops (settings only)
    if (this.el.screens.settings) {
      this.el.screens.settings.addEventListener('click', (e) => {
        if (e.target === this.el.screens.settings) this.closeSettings();
      });
    }
  }

  _disarmReset() {
    this._resetArmed = false;
    clearTimeout(this._resetTimer);
    if (this.el.btnReset) this.el.btnReset.textContent = 'RESET PROGRESS';
    if (this.el.resetNote) this.el.resetNote.textContent = this._noteDefault;
  }

  // ---------------------------------------------------------------- loading
  setLoading(frac, text) {
    const pct = Math.round(clamp01(frac) * 100);
    if (this.el.loadingFill) this.el.loadingFill.style.width = pct + '%';
    if (this.el.loadingPct) this.el.loadingPct.textContent = pct + '%';
    if (text && this.el.loadingText) this.el.loadingText.textContent = text;
  }

  // ---------------------------------------------------------------- screens
  setScreen(name) {
    this.screen = name;
    const map = this.el.screens;
    for (const key of Object.keys(map)) {
      const el = map[key];
      if (!el) continue;
      el.classList.toggle('is-hidden', key !== name);
    }
    const showHud = name === 'playing' || name === 'paused';
    if (this.el.hud) {
      this.el.hud.classList.toggle('is-hidden', !showHud);
      this.el.hud.setAttribute('aria-hidden', showHud ? 'false' : 'true');
    }
    if (this.el.app) this.el.app.dataset.screen = name;
    // the rotate nudge belongs to the main menu only — leaving it hides it for good
    if (name !== 'menu') this._hideRotateHint();
  }

  amplitude() {}

  // -------------------------------------------------------------- settings
  syncSettings(settings, isTouchDevice) {
    this.settings = { ...settings };
    this.isTouchDevice = !!isTouchDevice;
    this._paintSettings();
  }

  setResolvedQuality(setting, resolvedKey) {
    if (!this.el.qualityNote) return;
    if (setting === 'auto') {
      const label = QUALITY_PRESETS[resolvedKey]?.label || resolvedKey;
      this.el.qualityNote.textContent = `Auto → ${label}. ${QUALITY_NOTES.auto}`;
    } else {
      this.el.qualityNote.textContent = QUALITY_NOTES[setting] || '';
    }
  }

  _paintSettings() {
    const s = this.settings;
    if (!s) return;
    // quality
    if (this.el.segQuality) {
      this.el.segQuality.querySelectorAll('button[data-q]').forEach((b) => {
        b.setAttribute('aria-checked', String(b.dataset.q === s.quality));
        b.tabIndex = b.dataset.q === s.quality ? 0 : -1;
      });
    }
    // sliders
    for (const key of ['master', 'music', 'sfx']) this._paintSlider(key);
    // switches
    if (this.el.tglMute) this.el.tglMute.setAttribute('aria-checked', String(!!s.muted));
    if (this.el.tglShake) this.el.tglShake.setAttribute('aria-checked', String(!!s.shake));
    const touchOn = s.touchButtons === 'on' || (s.touchButtons === 'auto' && this.isTouchDevice);
    if (this.el.tglTouch) this.el.tglTouch.setAttribute('aria-checked', String(touchOn));
    // mute button
    if (this.el.btnMute) this.el.btnMute.setAttribute('aria-pressed', String(!!s.muted));
    if (this.el.btnMuteText) this.el.btnMuteText.textContent = s.muted ? 'SOUND OFF' : 'SOUND ON';
    // touch controls visibility
    const showTouch = s.touchButtons === 'on' || (s.touchButtons === 'auto' && this.isTouchDevice);
    document.body.classList.toggle('show-touch', showTouch);
    // aria on sliders
    for (const key of ['master', 'music', 'sfx']) {
      const row = this.el.sliders[key];
      if (row?.input) row.input.setAttribute('aria-valuetext', `${Math.round(s[key] * 100)} percent`);
    }
  }

  _paintSlider(key) {
    const s = this.settings;
    const row = this.el.sliders[key];
    if (!s || !row || !row.input) return;
    const v = Math.round(Math.min(1, Math.max(0, s[key])) * 100);
    row.input.value = String(v);
    row.input.style.setProperty('--fill', v + '%');
    if (row.out) row.out.textContent = v + '%';
  }

  openSettings(from) {
    this.settingsReturn = from || 'menu';
    this._disarmReset();
    this.setScreen('settings');
    if (this.el.screens.settings) this.el.screens.settings.scrollTop = 0;
  }

  closeSettings() {
    this._sfx('back');
    this._disarmReset();
    const back = this.settingsReturn;
    this.setScreen(back === 'paused' ? 'paused' : 'menu');
    this.h.onSettingsClose && this.h.onSettingsClose(back);
  }

  // --------------------------------------------------------------- menu stats
  refreshStats() {
    const best = storage.getHighscore();
    const coins = storage.getTotalCoins();
    const dist = storage.getBestDistance();
    const runs = storage.getRuns();
    if (this.el.statHighscore) this.el.statHighscore.textContent = formatInt(best);
    if (this.el.statCoins) this.el.statCoins.textContent = formatInt(coins);
    if (this.el.statDistance) this.el.statDistance.textContent = formatInt(dist);
    if (this.el.statRuns) this.el.statRuns.textContent = formatInt(runs);
    if (this.el.statBestDist) this.el.statBestDist.textContent = `${formatInt(dist)} m best run`;
  }

  // --------------------------------------------------------------------- HUD
  resetHud() {
    this._last = { score: -1, dist: -1, coins: -1, charge: -1, active: null, full: null, frac: -1 };
    if (this.el.hudScore) this.el.hudScore.textContent = '0';
    if (this.el.hudDistance) this.el.hudDistance.textContent = '0';
    if (this.el.hudCoins) this.el.hudCoins.textContent = '0';
    if (this.el.boostMeter) {
      this.el.boostMeter.classList.remove('is-active', 'is-full');
      this.el.boostMeter.setAttribute('aria-valuenow', '0');
    }
    if (this.pips) for (const p of this.pips) p.classList.remove('is-on', 'is-pop');
    if (this.el.boostWord) this.el.boostWord.textContent = 'ROAR';
    if (this.el.boostCount) this.el.boostCount.textContent = `0/${BOOST_ITEMS}`;
    if (this.el.boostTimerFill) this.el.boostTimerFill.style.transform = 'scaleX(0)';
    if (this.el.app) this.el.app.classList.remove('is-boosting');
    this.setFlash(0);
    if (this.el.fxHit) this.el.fxHit.classList.remove('is-on');
    if (this.el.coinLayer) this.el.coinLayer.textContent = '';
    if (this.el.boostBanner) this.el.boostBanner.classList.remove('is-on');
    if (this.el.districtPill) this.el.districtPill.classList.remove('is-pulse');
    this.clearCloseCall();
    this.hideDistrictBanner();
    this.clearCombo();
  }

  /** Throttled-ish HUD refresh; cheap string compares avoid layout churn. */
  updateHud(score, distance, coins) {
    const l = this._last;
    if (score !== l.score) {
      l.score = score;
      if (this.el.hudScore) this.el.hudScore.textContent = formatInt(score);
    }
    if (distance !== l.dist) {
      l.dist = distance;
      if (this.el.hudDistance) this.el.hudDistance.textContent = formatInt(distance);
    }
    if (coins !== l.coins) {
      l.coins = coins;
      if (this.el.hudCoins) this.el.hudCoins.textContent = formatInt(coins);
    }
  }

  bumpCoins() {
    const pill = this.el.coinPill;
    if (!pill) return;
    pill.classList.remove('is-bump');
    void pill.offsetWidth;
    pill.classList.add('is-bump');
    clearTimeout(this._bumpTimer);
    this._bumpTimer = setTimeout(() => pill.classList.remove('is-bump'), 260);
  }

  setBoost(charge, active, frac) {
    const l = this._last;
    const full = !active && charge >= BOOST_ITEMS;
    const meter = this.el.boostMeter;
    const pips = this.pips;

    // pips reflect banked charge (all lit while the boost burns)
    if (charge !== l.charge || active !== l.active) {
      if (pips) {
        for (let i = 0; i < pips.length; i++) {
          const on = active ? true : i < charge;
          const wasOn = pips[i].classList.contains('is-on');
          pips[i].classList.toggle('is-on', on);
          if (on && !wasOn && !active) {
            pips[i].classList.remove('is-pop');
            void pips[i].offsetWidth;
            pips[i].classList.add('is-pop');
          }
        }
      }
      if (this.el.boostCount) {
        this.el.boostCount.textContent = active
          ? `${Math.max(0, frac * BOOST_DURATION).toFixed(1)}s`
          : `${charge}/${BOOST_ITEMS}`;
      }
      if (this.el.boostWord) {
        this.el.boostWord.textContent = active ? 'ROARING' : full ? 'ROAR READY' : 'ROAR';
      }
      if (meter) {
        meter.classList.toggle('is-active', !!active);
        meter.classList.toggle('is-full', full);
        meter.setAttribute('aria-valuenow', String(active ? BOOST_ITEMS : charge));
        meter.setAttribute('aria-valuetext', active ? 'Roar active' : `${charge} / ${BOOST_ITEMS} charged`);
      }
    } else if (active && this.el.boostCount) {
      const s = `${Math.max(0, frac * BOOST_DURATION).toFixed(1)}s`;
      if (this.el.boostCount.textContent !== s) this.el.boostCount.textContent = s;
    }
    if (active && this.el.boostTimerFill) {
      const sx = Math.max(0, Math.min(1, frac));
      if (Math.abs(sx - l.frac) > 0.004) {
        l.frac = sx;
        this.el.boostTimerFill.style.transform = `scaleX(${sx.toFixed(4)})`;
      }
    } else if (!active && l.frac !== 0) {
      l.frac = 0;
      if (this.el.boostTimerFill) this.el.boostTimerFill.style.transform = 'scaleX(0)';
    }
    l.charge = charge;
    l.active = active;
    l.full = full;
  }

  setBoosting(on) {
    if (this.el.app) this.el.app.classList.toggle('is-boosting', !!on);
  }

  showBoostBanner() {
    const b = this.el.boostBanner;
    if (!b) return;
    if (b.classList.contains('is-on')) {
      // retrigger only while already visible: restart the CSS entry animation
      b.classList.remove('is-on');
      void b.offsetWidth;
    }
    b.classList.add('is-on');
    b.setAttribute('aria-hidden', 'false');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      b.classList.remove('is-on');
      b.setAttribute('aria-hidden', 'true');
    }, 2150);
  }

  /**
   * Coin combo readout. Appears from 3 coins, shows the current tier word
   * (COMBO / POMPA / AMONGA / KONGALALA) and the chain count; `tierUp` pops it.
   */
  setCombo(count, tier, tierUp = false) {
    const root = this.el.combo;
    if (!root) return;
    const t = COMBO_TIERS[tier];
    if (!t) {
      this.clearCombo();
      return;
    }
    const label = t.label;
    const lab = this.el.comboLabel;
    const num = this.el.comboCount;
    if (lab && lab.textContent !== label) lab.textContent = label;
    const text = '×' + formatInt(count);
    if (num && num.textContent !== text) num.textContent = text;
    const tierKey = String(Math.max(0, tier));
    if (root.dataset.tier !== tierKey) root.dataset.tier = tierKey;
    if (!root.classList.contains('is-on')) {
      root.classList.add('is-on');
      root.setAttribute('aria-hidden', 'false');
    }
    if (tierUp) {
      root.classList.remove('is-pop');
      void root.offsetWidth;
      root.classList.add('is-pop');
    }
  }

  clearCombo() {
    const root = this.el.combo;
    if (!root) return;
    root.classList.remove('is-on', 'is-pop');
    root.setAttribute('aria-hidden', 'true');
  }

  /**
   * District pill under the HUD distance. `pulse` replays a short pop when the
   * runner crosses into a new district.
   */
  setDistrict(id, name, accent, pulse = false) {
    const pill = this.el.districtPill;
    if (pill) {
      if (id) pill.dataset.district = id;
      if (accent) pill.style.setProperty('--d-accent', accent);
      if (pulse) {
        pill.classList.remove('is-pulse');
        void pill.offsetWidth;
        pill.classList.add('is-pulse');
      }
    }
    if (this.el.districtName && name && this.el.districtName.textContent !== name) {
      this.el.districtName.textContent = name;
    }
  }

  /** Gold "CLOSE CALL" graze pop with the coin bonus badge. */
  closeCallPop(amount, comboCount = 1, tierUp = false) {
    const el = this.el.closeCall;
    if (!el) return;
    if (this.el.closeCallAmount) this.el.closeCallAmount.textContent = `+${formatInt(amount)}`;
    if (this.el.closeCallSub) {
      this.el.closeCallSub.textContent = tierUp
        ? `GRAZE BONUS · COMBO TIER UP ×${formatInt(comboCount)}`
        : `GRAZE BONUS · COMBO +1`;
    }
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
    el.setAttribute('aria-hidden', 'false');
    clearTimeout(this._closeCallTimer);
    this._closeCallTimer = setTimeout(() => this.clearCloseCall(), 1220);
  }

  clearCloseCall() {
    const el = this.el.closeCall;
    clearTimeout(this._closeCallTimer);
    if (!el) return;
    el.classList.remove('is-on');
    el.setAttribute('aria-hidden', 'true');
  }

  /** "NOW ENTERING" banner when a district rolls over. */
  showDistrictBanner(name, sub, accent) {
    const el = this.el.districtBanner;
    if (!el) return;
    if (accent) el.style.setProperty('--d-accent', accent);
    if (this.el.districtBannerName && name) this.el.districtBannerName.textContent = name;
    if (this.el.districtBannerSub && sub !== undefined) this.el.districtBannerSub.textContent = sub;
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
    el.setAttribute('aria-hidden', 'false');
    clearTimeout(this._districtBannerTimer);
    this._districtBannerTimer = setTimeout(() => this.hideDistrictBanner(), 2640);
  }

  hideDistrictBanner() {
    const el = this.el.districtBanner;
    clearTimeout(this._districtBannerTimer);
    if (!el) return;
    el.classList.remove('is-on');
    el.setAttribute('aria-hidden', 'true');
  }

  setFlash(v) {
    if (!this.el.fxFlash) return;
    const a = Math.max(0, Math.min(1, v));
    this.el.fxFlash.style.opacity = a > 0.004 ? a.toFixed(3) : '0';
  }

  hitFlash() {
    const f = this.el.fxHit;
    if (!f) return;
    f.classList.add('is-on');
    clearTimeout(this._hitTimer);
    this._hitTimer = setTimeout(() => f.classList.remove('is-on'), 170);
  }

  coinPop(x, y, text, big = false) {
    const layer = this.el.coinLayer;
    if (!layer) return;
    if (layer.childElementCount > 14) layer.removeChild(layer.firstElementChild);
    const d = document.createElement('div');
    d.className = big ? 'coin-pop is-big' : 'coin-pop';
    d.textContent = text;
    d.style.left = Math.round(x) + 'px';
    d.style.top = Math.round(y) + 'px';
    layer.appendChild(d);
    setTimeout(() => d.remove(), 760);
  }

  toast(text, ms = 1800) {
    const t = this.el.toast;
    if (!t) return;
    t.textContent = text;
    t.classList.add('is-on');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('is-on'), ms);
  }

  /**
   * One-shot "turn your phone sideways" nudge. It fades in on the first main
   * menu of the session, stays for 3 seconds, fades out, and never comes back
   * (not during play, not on later menu visits) until the page is refreshed.
   */
  showRotateHintOnce() {
    if (this._rotateHintShown) return;
    this._rotateHintShown = true;
    const r = this.el.rotateHint;
    if (!r) return;
    const portrait = window.innerHeight > window.innerWidth * 1.05;
    const small = Math.min(window.innerWidth, window.innerHeight) < 820;
    if (!portrait || !small) return;
    clearTimeout(this._rotateHintTimer);
    clearTimeout(this._rotateHintOut);
    r.style.display = 'block';
    r.setAttribute('aria-hidden', 'false');
    void r.offsetWidth; // commit display:block so the opacity transition runs
    r.classList.add('is-on');
    this._rotateHintTimer = setTimeout(() => {
      r.classList.remove('is-on');
      this._rotateHintOut = setTimeout(() => {
        r.style.display = 'none';
        r.setAttribute('aria-hidden', 'true');
      }, 480);
    }, 3000);
  }

  _hideRotateHint() {
    const r = this.el.rotateHint;
    clearTimeout(this._rotateHintTimer);
    clearTimeout(this._rotateHintOut);
    if (!r) return;
    r.classList.remove('is-on');
    r.style.display = 'none';
    r.setAttribute('aria-hidden', 'true');
  }

  // --------------------------------------------------------------- game over
  showGameOver(summary) {
    const e = this.el;
    const card = e.goCard;
    if (card) card.classList.toggle('is-record', !!summary.isRecord);
    if (e.goTitle) e.goTitle.textContent = summary.isRecord ? 'NEW RECORD!' : 'WIPED OUT!';
    if (e.goCap) e.goCap.textContent = summary.isRecord ? 'NEW RECORD' : 'RUN OVER';
    if (e.goScore) e.goScore.textContent = formatInt(summary.score);
    if (e.goDistance) e.goDistance.textContent = formatInt(summary.distance);
    if (e.goCoins) e.goCoins.textContent = formatInt(summary.coins);
    if (e.goBest) e.goBest.textContent = formatInt(summary.best);
    if (e.goBestCap) e.goBestCap.textContent = summary.isRecord ? 'NEW RECORD' : 'BEST SCORE';

    if (e.goAgainNote) {
      let html;
      if (summary.isRecord) {
        if (summary.prevBest > 0) {
          html = `Previous best <b>${formatInt(summary.prevBest)}</b> — you cracked it by <b>${formatInt(summary.score - summary.prevBest)}</b> points.`;
        } else {
          html = `First run done — the harbor remembers your name.`;
        }
      } else {
        const gap = summary.prevBest - summary.score;
        if (gap <= 0) html = `So close. One more run?`;
        else html = `Just <b>${formatInt(gap)}</b> points off your record.`;
      }
      e.goAgainNote.innerHTML = html;
    }
    this.setScreen('gameover');
  }
}
