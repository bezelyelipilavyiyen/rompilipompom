// ROMPILIPOMPOM — entry point.
// Boots the renderer, loads assets, builds the harbor world, wires every
// subsystem together and drives the main loop + screen state machine.

import '@fontsource/oswald/500.css';
import '@fontsource/oswald/600.css';
import '@fontsource/oswald/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/russo-one/400.css';
import './ui/styles.css';
import './ui/hud.css';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

import {
  START_SPEED,
  MAX_SPEED,
  COIN_VALUE,
  AMBER_VALUE,
  LUCKY_VALUE,
  QUALITY_ORDER,
  QUALITY_PRESETS,
  speedAtDistance,
  difficultyAtDistance,
} from './core/config.js';
import { clamp, clamp01 } from './core/utils.js';
import { storage } from './core/storage.js';
import { Input } from './core/input.js';

import {
  assetUrl,
  loadTextures,
  buildMaterials,
  buildFxMaterials,
  updateBeaconMaterials,
} from './game/materials.js';
import { Environment } from './game/environment.js';
import { Ground } from './game/ground.js';
import { Track } from './game/track.js';
import { Obstacles } from './game/obstacles.js';
import { Collectibles } from './game/collectibles.js';
import { Particles } from './game/particles.js';
import { Player } from './game/player.js';
import { BoostSystem } from './game/boost.js';
import { checkObstacleHits } from './game/collisions.js';
import { ScoreSystem } from './game/score.js';
import { Extras } from './game/extras.js';
import { ComboSystem } from './game/combo.js';
import { Director } from './game/director.js';
import { CameraRig } from './game/cameraRig.js';
import { Showcase } from './game/showcase.js';
import { Districts } from './game/districts.js';

import {
  createRenderer,
  computePixelRatio,
  applyRendererQuality,
  detectGPUTier,
} from './engine/renderer.js';
import { PostPipeline } from './engine/post.js';
import { AudioEngine } from './engine/audio.js';
import { UI } from './ui/ui.js';

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const NOOP = () => {};

const DEATH_DURATION = 1.35; // dying slow-mo beat before the game-over card
const MENU_DRIFT = 5.4; // m/s the city scrolls behind the main menu

const _v = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _focus = new THREE.Vector3();

// ---------------------------------------------------------------------------
// Small environment probes
// ---------------------------------------------------------------------------
function detectTouchDevice() {
  try {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const ua = navigator.userAgent || '';
    const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    // iPadOS 13+ reports a desktop Mac UA but exposes touch points
    const iPad = (navigator.maxTouchPoints || 0) > 1 && /Macintosh/i.test(ua);
    return !!(coarse || mobileUA || iPad);
  } catch {
    return false;
  }
}

function autoDetectQuality(isTouchDevice) {
  let gpu = '';
  try {
    gpu = String(detectGPUTier() || '');
  } catch {
    gpu = '';
  }
  if (/swiftshader|llvmpipe|software|basic render/.test(gpu)) return 'low';
  if (isTouchDevice) {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : 0;
    return cores >= 6 && (mem === 0 || mem >= 6) ? 'medium' : 'low';
  }
  if (/intel|mali|adreno|powervr/.test(gpu)) return 'medium';
  return 'high';
}

function volumesOf(s) {
  return { master: s.master, music: s.music, sfx: s.sfx, muted: !!s.muted };
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  let settings = storage.getSettings();
  const isTouchDevice = detectTouchDevice();
  document.body.classList.toggle('is-touch', isTouchDevice);

  // Session-only adaptive floor for "auto" quality.
  let autoFloor = null;
  const perf = { time: 0, frames: 0, strikes: 0 };

  // ----- UI first so the loading bar is live --------------------------------
  let ui;
  const handlers = {
    sfx: (kind) => {
      unlockAudio();
      if (kind === 'back') audio.uiBack();
      else audio.ui();
    },
    onPlay: () => startRun(),
    onToggleMute: () => toggleMute(),
    onPause: () => pauseGame(),
    onResume: () => resumeGame(),
    onRestart: () => startRun(),
    onQuit: () => goMenu(),
    onMenu: () => goMenu(),
    onSettingsChange: (s, key) => onSettingsChange(s, key),
    onSettingsClose: (back) => onSettingsClose(back),
    onResetProgress: () => ui.refreshStats(),
  };
  ui = new UI(handlers);
  ui.syncSettings(settings, isTouchDevice);
  settings = ui.settings;
  ui.refreshStats();
  ui.setLoading(0.02, 'Warming up the neon…');

  // ----- Renderer / scene / camera -----------------------------------------
  const canvas = $('game-canvas');
  const renderer = createRenderer(canvas);
  const scene = new THREE.Scene();
  const cssW = () => Math.max(1, window.innerWidth);
  const cssH = () => Math.max(1, window.innerHeight);
  const camera = new THREE.PerspectiveCamera(42, cssW() / cssH(), 0.1, 900);

  // ----- Quality resolution before textures load (anisotropy hint) ---------
  const resolveQuality = (setting) => {
    if (setting && setting !== 'auto') return QUALITY_PRESETS[setting] ? setting : 'medium';
    const detected = autoDetectQuality(isTouchDevice);
    if (autoFloor && QUALITY_ORDER.indexOf(autoFloor) < QUALITY_ORDER.indexOf(detected)) return autoFloor;
    return detected;
  };
  let currentQuality = resolveQuality(settings.quality);

  // ----- Asset loading ------------------------------------------------------
  const manager = new THREE.LoadingManager();
  manager.onProgress = (url, loaded, total) => {
    const frac = total > 0 ? loaded / total : 0;
    const label = /models\//.test(url)
      ? 'Waking the runner…'
      : /textures\//.test(url)
      ? 'Painting the harbor…'
      : 'Loading…';
    ui.setLoading(0.04 + frac * 0.82, label);
  };
  manager.onError = (url) => console.warn('Asset failed to load:', url);

  const maxAniso = Math.min(
    renderer.capabilities.getMaxAnisotropy(),
    QUALITY_PRESETS[currentQuality].aniso
  );
  const texPromise = loadTextures(manager, maxAniso);
  const dracoLoader = new DRACOLoader(manager);
  dracoLoader.setDecoderPath(assetUrl('assets/draco/'));
  const gltfLoader = new GLTFLoader(manager);
  gltfLoader.setDRACOLoader(dracoLoader);
  const gltfPromise = new Promise((resolve, reject) => {
    gltfLoader.load(assetUrl('assets/models/character.glb'), resolve, undefined, reject);
  });
  const [tex, gltf] = await Promise.all([texPromise, gltfPromise]);

  ui.setLoading(0.9, 'Raising the harbor…');
  await nextFrame(); // let the progress text paint before the synchronous build

  // ----- World & systems ----------------------------------------------------
  const M = buildMaterials(tex);
  const fx = buildFxMaterials(tex);

  const environment = new Environment(scene, renderer, currentQuality, tex);
  const ground = new Ground(scene, M, tex);
  const track = new Track(scene, M, currentQuality);
  const obstacles = new Obstacles(scene, M);
  const collectibles = new Collectibles(scene, M, 150);
  const player = new Player(scene, gltf, tex);
  const boost = new BoostSystem(scene);
  boost.setGlowTexture(fx.glowTex);

  // Soft camera-side bounce on the runner: keeps the hero readable against
  // the sunset without flattening the street.
  const heroLight = new THREE.SpotLight(0xffd9b8, 46, 24, 0.5, 0.95, 2);
  heroLight.position.set(1.4, 5.2, 6.5);
  heroLight.target.position.set(0, 1.0, 0);
  scene.add(heroLight);
  scene.add(heroLight.target);

  const cameraRig = new CameraRig(camera);
  cameraRig.setAspect(camera.aspect);
  cameraRig.setShake(!!settings.shake);

  const post = new PostPipeline(renderer, scene, camera);
  const audio = new AudioEngine();
  audio.setVolumes(volumesOf(settings));

  const score = new ScoreSystem();
  const combo = new ComboSystem();
  const extras = new Extras({ scene, audio, storage });
  const director = new Director(obstacles, collectibles);
  const showcase = new Showcase(scene, fx, player, canvas);
  const districts = new Districts(environment, M);

  const q0 = QUALITY_PRESETS[currentQuality];
  const pr0 = computePixelRatio(currentQuality, cssW(), cssH());
  const particles = new Particles(scene, fx, currentQuality, q0.particles, pr0);

  // ----- Game state ----------------------------------------------------------
  const state = {
    phase: 'loading', // loading | menu | playing | paused | dying | gameover
    ready: false,
    deathT: 0,
    flash: 0,
    hit: 0,
    speed: 0,
    time: 0,
  };

  // ----- Quality application --------------------------------------------------
  function applyQualityKey(key) {
    currentQuality = key;
    const q = QUALITY_PRESETS[key];
    const w = cssW();
    const h = cssH();
    const pr = computePixelRatio(key, w, h);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    applyRendererQuality(renderer, key);
    environment.applyQuality(key);
    track.applyQuality(key);
    particles.setQuality(q.particles, pr);
    post.applyQuality(key, w, h, pr);
    // applyQuality resets fog/light baselines — re-stamp the active district palette
    districts.update(0, score.distance);
  }

  function setQualitySetting(setting) {
    autoFloor = null;
    const key = resolveQuality(setting);
    applyQualityKey(key);
    ui.setResolvedQuality(setting, key);
    perf.time = 0;
    perf.frames = 0;
    perf.strikes = 0;
  }

  applyQualityKey(currentQuality);
  ui.setResolvedQuality(settings.quality, currentQuality);

  function adaptQuality(dt) {
    if (settings.quality !== 'auto') return;
    perf.time += dt;
    perf.frames++;
    if (perf.time < 2.2) return;
    const fps = perf.frames / perf.time;
    perf.time = 0;
    perf.frames = 0;
    if (currentQuality === 'low') return;
    if (fps < 40) {
      perf.strikes++;
      if (perf.strikes >= 2) {
        perf.strikes = 0;
        const idx = QUALITY_ORDER.indexOf(currentQuality);
        if (idx > 0) {
          autoFloor = QUALITY_ORDER[idx - 1];
          applyQualityKey(autoFloor);
          ui.setResolvedQuality('auto', autoFloor);
          ui.toast(`AUTO QUALITY → ${QUALITY_PRESETS[autoFloor].label.toUpperCase()}`, 1700);
        }
      }
    } else if (fps > 55) {
      perf.strikes = Math.max(0, perf.strikes - 1);
    }
  }

  // ----- Audio unlock / modes --------------------------------------------------
  let audioBoot = null;

  function audioModeForPhase() {
    if (state.phase === 'playing') return 'playing';
    if (state.phase === 'dying') return 'dying';
    if (state.phase === 'gameover') return 'gameover';
    return 'menu';
  }

  function unlockAudio() {
    if (audioBoot) {
      if (audio.ready && audio.ctx && audio.ctx.state === 'suspended' && state.phase !== 'paused') {
        audio.resume();
      }
      return audioBoot;
    }
    audioBoot = audio.init().then((ok) => {
      if (!ok) {
        audioBoot = null;
        return false;
      }
      audio.setVolumes(volumesOf(settings));
      audio.setMode(audioModeForPhase());
      if (state.phase !== 'paused' && !document.hidden) audio.resume();
      return true;
    });
    return audioBoot;
  }

  const firstGesture = () => {
    unlockAudio();
  };
  window.addEventListener('pointerdown', firstGesture, { passive: true });
  window.addEventListener('keydown', firstGesture);
  window.addEventListener('touchstart', firstGesture, { passive: true });

  // ----- UI callbacks -----------------------------------------------------------
  function onSettingsChange(s, key) {
    settings = s;
    storage.setSettings(settings);
    if (key === 'quality') {
      setQualitySetting(settings.quality);
    } else if (key === 'master' || key === 'music' || key === 'sfx' || key === 'muted') {
      audio.setVolumes(volumesOf(settings));
    } else if (key === 'shake') {
      cameraRig.setShake(!!settings.shake);
    }
  }

  function onSettingsClose(back) {
    if (back === 'paused' && state.phase === 'paused') {
      // audio stays suspended until the player resumes
    }
    if (back !== 'paused' && state.phase === 'menu' && audio.ready) audio.resume();
  }

  function toggleMute() {
    settings.muted = !settings.muted;
    storage.setSettings(settings);
    ui.syncSettings(settings, isTouchDevice);
    settings = ui.settings;
    audio.setVolumes(volumesOf(settings));
    if (audio.ready) audio.resume();
    ui.toast(settings.muted ? 'SOUND OFF' : 'SOUND ON', 1300);
  }

  // ----- Player / world events -----------------------------------------------------
  function onPlayerEvent(type, data) {
    switch (type) {
      case 'step':
        audio.step(data | 0);
        particles.footsteps(player.x, 0.25, data ? 1 : 0);
        break;
      case 'lane':
        audio.lane(typeof data === 'number' ? data : 0);
        cameraRig.addShake(0.035);
        break;
      case 'jump':
        audio.jump();
        extras.track('jump');
        particles.jumpPuff(player.x, 0.05);
        break;
      case 'slide': {
        audio.slide();
        extras.track('slide');
        particles.landDust(player.x, 0.02, 0.05, 0.55);
        const skid = typeof data === 'number' ? data : 0;
        if (skid > 0) {
          particles.skidSpray(player.x, 0.2, clamp(0.35 + skid * 0.08, 0.35, 1.2));
          cameraRig.addShake(0.07);
        }
        break;
      }
      case 'slideTick': {
        const sp = state.speed || START_SPEED;
        particles.slideSpray(player.x, 0.25, data || 0, clamp(sp / 26, 0.55, 1.7));
        break;
      }
      case 'land': {
        const impact = typeof data === 'number' ? data : 0;
        audio.land();
        particles.landDust(player.x, 0, 0, 1);
        if (impact > 7) particles.skidSpray(player.x, 0.14, clamp(impact / 20, 0.35, 1.5));
        cameraRig.addShake(impact > 13 ? 0.15 : 0.09);
        break;
      }
      case 'skid': {
        // hard fast-fall touchdown: wet asphalt sprays out to both sides
        const impact = typeof data === 'number' ? data : 16;
        particles.skidSpray(player.x, 0.14, clamp(impact / 20, 0.5, 1.8));
        const sp = state.speed || START_SPEED;
        particles.slideSpray(player.x, 0.25, 0.05, clamp(sp / 24, 0.6, 1.5));
        cameraRig.addShake(0.12);
        break;
      }
      default:
        break;
    }
  }

  function onCollect(c) {
    const isAmber = c.kind === 'amber';
    const isLucky = c.kind === 'lucky';
    const mult = 1 + 0.5 * boost.env;
    const units = isLucky ? LUCKY_VALUE : isAmber ? AMBER_VALUE : 1;
    for (let k = 0; k < units; k++) score.addCoin(mult);
    ui.bumpCoins();

    // coin combo: every pickup feeds the chain (lucky / amber by coin value)
    const chain = combo.add(units);
    extras.track('coin');
    extras.track('combo', chain.count);
    if (chain.tierUp && chain.active) extras.fireworks();
    ui.setCombo(chain.count, chain.tier, chain.tierUp);
    if (chain.tierUp && chain.active) {
      state.flash = Math.max(state.flash, 0.14);
      cameraRig.addShake(0.14);
    }
    if (chain.tierUp && chain.active) audio.comboTier(chain.tier);
    if (chain.voice) audio.playComboVoice(chain.voice);

    const py = Math.max(0.35, c.y);
    const pz = clamp(c.z, -1.6, 0.4);
    particles.coinBurst(c.x, py, pz, true);
    if (isLucky) {
      // triple burst, violet flash and a sparkling chime for the lucky star
      particles.coinBurst(c.x, py + 0.2, pz, true);
      particles.coinBurst(c.x, py - 0.12, pz + 0.18, true);
      audio.lucky();
      state.flash = Math.max(state.flash, 0.15);
      cameraRig.addShake(0.15);
    } else if (isAmber) {
      // double burst, screen flash and a richer chime for the crystal
      particles.coinBurst(c.x, py + 0.15, pz, true);
      particles.coinBurst(c.x, py - 0.1, pz + 0.15, true);
      audio.amber();
      state.flash = Math.max(state.flash, 0.09);
      cameraRig.addShake(0.12);
    } else {
      audio.coin();
    }

    _v.set(c.x, c.y + 0.25, 0.15).project(camera);
    if (_v.z < 1.2) {
      const sx = (_v.x * 0.5 + 0.5) * cssW();
      const sy = (-_v.y * 0.5 + 0.5) * cssH();
      ui.coinPop(sx, sy, '+' + Math.round(units * COIN_VALUE * mult), isAmber || isLucky);
    }

    // only lucky star coins charge the roar
    if (isLucky && boost.addCharge(1) === 'start') {
      player.setBoosting(true, onPlayerEvent);
      igniteBoostFx();
    }
  }

  function igniteBoostFx() {
    score.boosts++;
    state.flash = Math.max(state.flash, 0.72);
    ui.setBoosting(true);
    ui.showBoostBanner();
    audio.playVoice();
    audio.boostStart();
    cameraRig.addShake(0.6);
    particles.boostBurst(player.x, player.y + 0.1, -0.1);
  }

  function triggerDeath(inst) {
    if (state.phase !== 'playing') return;
    state.phase = 'dying';
    state.deathT = 0;
    state.hit = 1;
    state.flash = Math.max(state.flash, 0.3);

    if (boost.active) {
      boost.active = false;
      boost.timer = 0;
    }
    ui.setBoosting(false);
    combo.reset();
    ui.clearCombo();

    input.setCapture(false);
    cameraRig.beginDeath();
    cameraRig.addShake(0.9);
    player.die(onPlayerEvent);

    particles.deathBurst(player.x, player.y + 0.8, 0.2);
    if (inst) particles.landDust(player.x, 0, 0.2, 1.2);
    ui.hitFlash();
    audio.death();
    audio.setMode('dying');
  }

  function finishRun() {
    if (state.phase !== 'dying') return;
    state.phase = 'gameover';

    const prevBest = storage.getHighscore();
    const summary = score.finalize(prevBest);
    if (summary.isRecord) storage.setHighscore(summary.best);
    storage.setTotalCoins(storage.getTotalCoins() + summary.coins);
    if (summary.distance > storage.getBestDistance()) storage.setBestDistance(summary.distance);
    storage.setRuns(storage.getRuns() + 1);

    ui.refreshStats();
    ui.showGameOver(summary);
    input.setCapture(false);
    audio.setMode('gameover');
    if (summary.isRecord) {
      audio.record();
      state.flash = Math.max(state.flash, 0.5);
    }
  }

  // ----- Screen transitions ---------------------------------------------------
  function blurFocus() {
    const el = document.activeElement;
    if (el && typeof el.blur === 'function') el.blur();
  }

  function startRun() {
    if (!state.ready) return;
    blurFocus();

    obstacles.clear();
    collectibles.clear();
    particles.clear();
    boost.reset();
    score.reset();
    combo.reset();
    director.reset();

    showcase.setActive(false);
    districts.reset();
    environment.setBoost(0);
    const d0 = districts.shown;
    ui.setDistrict(d0.id, d0.name, d0.accent, false);

    player.reset();
    cameraRig.setMode('chase', true);

    state.phase = 'playing';
    state.deathT = 0;
    state.flash = 0;
    state.hit = 0;
    state.speed = START_SPEED;
    perf.time = 0;
    perf.frames = 0;
    perf.strikes = 0;

    director.seedIntroCoins();

    ui.resetHud();
    ui.setScreen('playing');
    ui.setBoost(0, false, 0);
    input.setCapture(true);

    audio.setMode('playing');
    unlockAudio().then(async (ok) => {
      if (!ok || state.phase !== 'playing') return;
      if (document.hidden) return;
      audio.setVolumes(volumesOf(settings));
      audio.setMode('playing');
      await audio.resume();
      if (state.phase === 'playing' && audio.ctx && audio.ctx.state === 'running') audio.startRun();
    });
  }

  function goMenu() {
    obstacles.clear();
    collectibles.clear();
    particles.clear();
    boost.reset();
    score.reset();
    combo.reset();
    director.reset();

    player.setAttract();
    showcase.setActive(true);
    districts.reset();
    environment.setBoost(0);
    const d0 = districts.shown;
    ui.setDistrict(d0.id, d0.name, d0.accent, false);
    cameraRig.setMode('attract', true);

    state.phase = 'menu';
    state.deathT = 0;
    state.flash = 0;
    state.hit = 0;
    state.speed = 0;

    ui.resetHud();
    ui.setBoosting(false);
    ui.setScreen('menu');
    ui.showRotateHintOnce();
    ui.refreshStats();
    input.setCapture(false);

    audio.setMode('menu');
    if (audio.ready) audio.resume();
  }

  function pauseGame() {
    if (state.phase !== 'playing' || ui.screen !== 'playing') return;
    blurFocus();
    state.phase = 'paused';
    perf.time = 0;
    perf.frames = 0;
    input.setCapture(false);
    ui.setScreen('paused');
    audio.suspend();
  }

  function resumeGame() {
    if (state.phase !== 'paused') return;
    blurFocus();
    state.phase = 'playing';
    lastTime = performance.now();
    input.setCapture(true);
    ui.setScreen('playing');
    perf.time = 0;
    perf.frames = 0;
    unlockAudio();
    audio.resume();
  }

  // ----- Input -------------------------------------------------------------------
  function onInput(action, data) {
    unlockAudio();

    if (action === 'mute') {
      toggleMute();
      return;
    }

    if (action === 'escape' || action === 'pauseKey') {
      if (ui.screen === 'settings') {
        ui.closeSettings();
        return;
      }
      if (state.phase === 'playing' && ui.screen === 'playing') {
        pauseGame();
        return;
      }
      if (state.phase === 'paused' && ui.screen === 'paused') {
        resumeGame();
        return;
      }
      return;
    }

    if (action === 'confirm') {
      if (ui.screen === 'menu' && state.phase === 'menu') startRun();
      else if (ui.screen === 'gameover' && state.phase === 'gameover') startRun();
      else if (ui.screen === 'paused' && state.phase === 'paused') resumeGame();
      return;
    }

    if (state.phase !== 'playing' || ui.screen !== 'playing') return;
    void data;

    switch (action) {
      case 'left':
        player.move(-1, onPlayerEvent);
        break;
      case 'right':
        player.move(1, onPlayerEvent);
        break;
      case 'jump':
        player.jump(onPlayerEvent);
        break;
      case 'slide':
        player.slide(onPlayerEvent);
        break;
      default:
        break;
    }
  }

  const input = new Input({ canvas, touchRoot: $('touch-controls'), handler: onInput });

  // ----- Resize / visibility ---------------------------------------------------------
  function onResize() {
    const w = cssW();
    const h = cssH();
    const pr = computePixelRatio(currentQuality, w, h);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    cameraRig.setAspect(camera.aspect);
    post.setSize(w, h, pr);
    particles.setQuality(QUALITY_PRESETS[currentQuality].particles, pr);
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 150));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (state.phase === 'playing') pauseGame();
      else audio.suspend();
    } else if (state.phase === 'playing') {
      audio.resume();
    }
  });

  // ----- Main loop ---------------------------------------------------------------------
  let lastTime = performance.now();
  let lastDomFlash = -1;

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - lastTime) / 1000;
    lastTime = now;
    if (!(dt > 0)) dt = 0.0001;
    if (dt > 0.05) dt = 0.05;

    const phase = state.phase;
    extras.show(phase);
    if (phase === 'paused' || phase === 'loading') return;

    // keep the hero light locked to the runner
    heroLight.target.position.set(player.x, 1.0 + player.y * 0.6, 0);
    heroLight.position.set(player.x * 0.4 + 1.2, 5.4, 6.2);

    state.time += dt;
    const time = state.time;

    // screen effect decay (flash, hit vignette)
    state.flash = Math.max(0, state.flash - dt * 2.6);
    if (state.flash < 0.002) state.flash = 0;
    state.hit = Math.max(0, state.hit - dt * (phase === 'dying' ? 1.1 : 2.2));
    if (state.hit < 0.002) state.hit = 0;

    let speed = 0;

    if (phase === 'menu') {
      const travel = MENU_DRIFT * dt;
      speed = MENU_DRIFT;
      player.update(dt, START_SPEED, false, null);
      showcase.update(dt, time);
      boost.update(dt, time, player, null);
      ground.update(dt, travel);
      track.update(dt, travel, time);
      environment.setBoost(0);
      environment.update(dt, travel, time, MENU_DRIFT);
      particles.update(dt, travel, 0.35);
      cameraRig.update(dt, time, { player, speed: MENU_DRIFT, boostEnv: 0, deathT: 0 });
      updateBeaconMaterials(M, time, 0);
    } else if (phase === 'playing') {
      const baseSpeed = speedAtDistance(score.distance);
      speed = baseSpeed * boost.speedMul;
      state.speed = speed;
      const travel = speed * dt;

      score.addDistance(travel, 1 + 0.35 * boost.env);
      director.update(score.distance, baseSpeed, difficultyAtDistance(score.distance));

      // district progression: palette/mood blend every 850 m
      const dInfo = districts.update(dt, score.distance);
      if (dInfo.entered) {
        const d = dInfo.entered;
        ui.setDistrict(d.id, d.name, d.accent, true);
        ui.showDistrictBanner(d.name, d.sub, d.accent);
        state.flash = Math.max(state.flash, 0.1);
      }

      ground.update(dt, travel);
      track.update(dt, travel, time);
      environment.update(dt, travel, time, speed);
      obstacles.update(dt, travel);
      player.update(dt, speed, boost.active, onPlayerEvent);
      collectibles.update(dt, travel, time, { x: player.x, y: player.y }, boost.active, onCollect);

      // obstacles always end the run — the roar gives speed and the coin magnet, not armor
      extras.update(dt, travel, player);
      const hits = checkObstacleHits(player.getBox(), obstacles.active);
      if (hits.length) triggerDeath(hits[0]);

      if (state.phase === 'playing') {
        // clean near-edge passes reward the run: +2 coins and +1 combo (only while alive)
        const graze = extras.nearMiss(obstacles.active, player);
        if (graze) {
          const mult = 1 + 0.5 * boost.env;
          for (let k = 0; k < graze.coins; k++) score.addCoin(mult);
          const chain = combo.add(1);
          extras.track('combo', chain.count);
          ui.setCombo(chain.count, chain.tier, chain.tierUp);
          if (chain.tierUp && chain.active) {
            extras.fireworks();
            state.flash = Math.max(state.flash, 0.14);
            cameraRig.addShake(0.14);
            audio.comboTier(chain.tier);
          }
          if (chain.voice) audio.playComboVoice(chain.voice);
          ui.closeCallPop(Math.round(graze.coins * COIN_VALUE * mult), chain.count, chain.tierUp && chain.active);
          ui.bumpCoins();
          cameraRig.addShake(0.2);
          state.flash = Math.max(state.flash, 0.12);
        }

        const ev = boost.update(dt, time, player, particles);
        if (ev === 'end') {
          player.setBoosting(false);
          ui.setBoosting(false);
          audio.boostEnd();
        }
        // roar envelope drives the wet-street boost fx (rain streaks + shoulder steam)
        environment.setBoost(boost.env);
        if (boost.env > 0.05) particles.steamPuff(player.x, player.y, 0.18, dt, boost.env);

        if (QUALITY_PRESETS[currentQuality].speedLines) {
          const streak =
            clamp01((speed - 17) / (MAX_SPEED - 17)) * 0.55 + boost.env * 0.75;
          particles.speedStreaks(dt, Math.min(1.25, streak), camera.position.x);
        }
        particles.update(dt, travel, 0.25 + 0.55 * boost.env);

        cameraRig.update(dt, time, { player, speed, boostEnv: boost.env, deathT: 0 });
        updateBeaconMaterials(M, time, boost.env * 0.9);

        ui.updateHud(score.getScore(), score.getDistance(), score.coins);
        ui.setBoost(boost.charge, boost.active, boost.timeFrac);

        // combo chain breaks after 2 s without a coin pickup
        if (combo.update(dt)) ui.clearCombo();

        adaptQuality(dt);
      }
    } else if (phase === 'dying') {
      extras.update(dt, 0, null);
      state.deathT += dt;
      const baseSpeed = speedAtDistance(score.distance);
      const k = clamp01(1 - state.deathT / 1.05);
      const slowMo = 0.1 + 0.9 * k * k;
      speed = baseSpeed * slowMo;
      state.speed = speed;
      const travel = speed * dt;

      obstacles.update(dt, travel);
      collectibles.update(dt, travel, time, { x: 9999, y: 9999 }, false, NOOP);
      player.update(dt, speed, false, null);
      boost.update(dt, time, player, null);

      ground.update(dt, travel);
      track.update(dt, travel, time);
      environment.setBoost(0);
      environment.update(dt, travel, time, speed);
      particles.update(dt, travel, 0.3);
      cameraRig.update(dt, time, { player, speed, boostEnv: boost.env, deathT: state.deathT });
      updateBeaconMaterials(M, time, boost.env * 0.5);

      ui.updateHud(score.getScore(), score.getDistance(), score.coins);

      if (state.deathT >= DEATH_DURATION) finishRun();
    } else if (phase === 'gameover') {
      state.deathT += dt;
      // world holds still behind the card; later NPC animation settles, camera orbits, rain falls
      obstacles.update(dt, 0);
      collectibles.update(dt, 0, time, { x: 9999, y: 9999 }, false, NOOP);
      player.update(dt, 0, false, null);
      boost.update(dt, time, player, null);
      particles.update(dt, 0, 0.2);
      environment.setBoost(0);
      environment.update(dt, 0, time, 0);
      cameraRig.update(dt, time, { player, speed: 0, boostEnv: 0, deathT: state.deathT });
      updateBeaconMaterials(M, time, 0.15);
    }

    // depth-of-field focus on the runner
    _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _focus.set(player.x, player.y + 1.1, 0).sub(camera.position);
    post.setFocus(Math.max(2.5, _focus.dot(_fwd)));

    const speedU =
      phase === 'playing' || phase === 'dying'
        ? clamp01(clamp01((speed - 18) / (MAX_SPEED - 18)) * 0.5 + boost.env * 0.85)
        : 0;

    const domFlash = state.flash * 0.6;
    if (Math.abs(domFlash - lastDomFlash) > 0.004) {
      lastDomFlash = domFlash;
      ui.setFlash(domFlash);
    }

    post.render(dt, time, {
      boost: boost.env,
      speed: speedU,
      flash: state.flash,
      hit: state.hit,
    });
  }

  // ----- Go live ---------------------------------------------------------------------------
  // Warm up the ROAR path while the loading screen still covers the canvas.
  // 1) The boost point light lives in the scene from boot (intensity 0 when
  //    idle), so the lit-shader variant never changes mid-run.
  // 2) renderer.compile() links the shaders; then one off-screen frame with
  //    the aura + boost post state draws every aura mesh once, so the GPU
  //    driver has its first-use pipelines ready before the player can roar.
  // Without this the first ignition frame paid the full pipeline build and
  // hitched the run.
  try {
    boost.aura.position.set(player.x, 0, 0);
    boost.aura.visible = true;
    boost.light.intensity = 4;
    renderer.compile(scene, camera);
    post.render(1 / 60, 0, { boost: 0.8, speed: 0.7, flash: 0.25, hit: 0 });
    boost.aura.visible = false;
    boost.light.intensity = 0;
    post.render(0, 0, { boost: 0, speed: 0, flash: 0, hit: 0 });
  } catch (err) {
    console.warn('Shader warm-up skipped:', err);
  }
  state.ready = true;
  ui.setLoading(1, 'Ready');
  lastTime = performance.now();
  requestAnimationFrame(frame);
  goMenu();

  // Dev-only introspection hook for automated testing (stripped from builds).
  if (import.meta.env.DEV) {
    window.__RPP = {
      state,
      score,
      combo,
      boost,
      player,
      director,
      obstacles,
      collectibles,
      particles,
      cameraRig,
      audio,
      ui,
      post,
      ground,
      track,
      environment,
      showcase,
      districts,
      extras,
      startRun,
      goMenu,
      pauseGame,
      resumeGame,
      toggleMute,
      applyQualityKey,
      setQualitySetting,
      triggerDeath,
      finishRun,
      get settings() {
        return settings;
      },
    };
  }
}

boot().catch((err) => {
  console.error('ROMPILIPOMPOM failed to start:', err);
  const txt = $('loading-text');
  if (txt) txt.textContent = 'Could not start — WebGL required. Check the console for details.';
  const bar = $('loading-fill');
  if (bar) bar.style.background = '#ff5540';
});
