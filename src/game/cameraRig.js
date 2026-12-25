// Camera direction: attract-mode hero framing, chase camera with boost FOV
// kick, shake, slide dip and a slow orbit for the death / game-over beat.

import * as THREE from 'three';
import { BOOST_FOV_KICK, START_SPEED, MAX_SPEED } from '../core/config.js';
import { clamp, damp, smoothstep } from '../core/utils.js';

const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'attract';
    this.pos = new THREE.Vector3(-1.6, 1.5, 5);
    this.look = new THREE.Vector3(0, 1.02, 0);
    this.fov = 42;
    this.roll = 0;
    this.trauma = 0;
    this.shakeEnabled = true;
    this.aspect = 16 / 9;
    this._snap = true;
    this._deathAngle = 0.45;
    this._lastMode = '';
  }

  setAspect(aspect) {
    this.aspect = aspect;
  }

  setShake(enabled) {
    this.shakeEnabled = enabled;
    if (!enabled) this.trauma = 0;
  }

  addShake(amount) {
    if (!this.shakeEnabled) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  setMode(mode, snap = false) {
    this.mode = mode;
    this._snap = snap;
    if (mode === 'chase') {
      this.trauma = 0;
    }
  }

  beginDeath() {
    this.mode = 'death';
    this._deathAngle = 0.42;
    this._snap = false;
  }

  update(dt, time, ctx) {
    const cam = this.camera;
    let targetFov = 60;
    let roll = 0;

    if (this.mode === 'attract') {
      this._updateAttract(dt, time);
      targetFov = this.aspect < 0.85 ? 46 : 40.5;
    } else if (this.mode === 'chase') {
      targetFov = this._updateChase(dt, ctx);
    } else {
      targetFov = this._updateDeath(dt, time, ctx);
    }

    // snap on first frame / mode cuts
    if (this._snap) {
      this._snap = false;
      this.fov = targetFov;
    }

    // ---- shake ----
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const sh = this.trauma * this.trauma;
    let ox = 0;
    let oy = 0;
    let oz = 0;
    if (sh > 0.0005) {
      const t = time * 43.0;
      ox = (Math.sin(t * 1.13 + 0.4) + Math.sin(t * 2.71 + 1.3) * 0.5) * sh * 0.36;
      oy = (Math.sin(t * 1.37 + 2.1) + Math.sin(t * 3.11 + 0.2) * 0.5) * sh * 0.3;
      oz = Math.sin(t * 0.91 + 1.0) * sh * 0.16;
      roll = Math.sin(t * 0.83 + 0.5) * sh * 0.05;
    }

    cam.position.set(this.pos.x + ox, this.pos.y + oy, this.pos.z + oz);
    _look.set(this.look.x + ox * 0.35, this.look.y + oy * 0.35, this.look.z);
    cam.lookAt(_look);
    if (Math.abs(roll) > 0.0002) cam.rotateZ(roll);
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ modes
  _updateAttract(dt, time) {
    const portrait = this.aspect < 0.85;
    const baseX = portrait ? -0.68 : -1.62;
    const baseY = portrait ? 1.74 : 1.5;
    const baseZ = portrait ? 7.7 : 4.95;
    const drift = portrait ? 0.55 : 1.0;
    const tx = baseX + Math.sin(time * 0.21) * 0.24 * drift;
    const ty = baseY + Math.sin(time * 0.33 + 0.6) * 0.05;
    const tz = baseZ + Math.cos(time * 0.17) * 0.16 * drift;
    const ly = portrait ? 0.62 : 1.02;

    if (this._snap) {
      this.pos.set(tx, ty, tz);
      this.look.set(tx + 0.01, ly, 0);
      return;
    }
    const k = 1 - Math.exp(-3.2 * dt);
    this.pos.x += (tx - this.pos.x) * k;
    this.pos.y += (ty - this.pos.y) * k;
    this.pos.z += (tz - this.pos.z) * k;
    // camera looks straight down the avenue while drifting; the runner stays
    // framed on the right third
    this.look.x = this.pos.x + 0.01;
    this.look.y += (ly - this.look.y) * k;
    this.look.z += (0 - this.look.z) * k;
  }

  _updateChase(dt, ctx) {
    const p = ctx.player;
    const be = ctx.boostEnv;
    const slide = p.sliding ? 1 : 0;
    const speedK = clamp((ctx.speed - START_SPEED) / (MAX_SPEED - START_SPEED), 0, 1.15);

    const tx = p.x * 0.6;
    const ty = 3.42 - slide * 0.42 - be * 0.1 + p.y * 0.09;
    const tz = 6.55 + be * 0.75 + speedK * 0.3;

    const lx = p.x * 0.82;
    const ly = 1.22 + p.y * 0.34 - slide * 0.28;
    const lz = -9.0 - be * 3.5;

    if (this._snap) {
      this.pos.set(tx, ty, tz);
      this.look.set(lx, ly, lz);
    } else {
      this.pos.x = damp(this.pos.x, tx, 7.5, dt);
      this.pos.y = damp(this.pos.y, ty, 5.5, dt);
      this.pos.z = damp(this.pos.z, tz, 5, dt);
      this.look.x = damp(this.look.x, lx, 10, dt);
      this.look.y = damp(this.look.y, ly, 8, dt);
      this.look.z = damp(this.look.z, lz, 5, dt);
    }
    const fovTarget = 57 + be * BOOST_FOV_KICK + speedK * 4.5;
    this.fov = this._snap ? fovTarget : damp(this.fov, fovTarget, 5, dt);
    return fovTarget;
  }

  _updateDeath(dt, time, ctx) {
    const p = ctx.player;
    const t = ctx.deathT || 0;
    // swing out to a slow orbit around the fallen runner
    const swing = smoothstep(0, 2.2, t);
    const angle = 0.42 + swing * 0.85 + Math.max(0, t - 1.5) * 0.09;
    const r = 7.6 + swing * 0.9;
    const tx = p.x + Math.sin(angle) * r;
    const ty = 4.0 + swing * 0.35 + Math.sin(time * 0.4) * 0.1;
    const tz = Math.cos(angle) * r;

    const lx = p.x;
    const ly = 0.9;
    const lz = -0.3;

    this.pos.x = damp(this.pos.x, tx, 2.2, dt);
    this.pos.y = damp(this.pos.y, ty, 2.2, dt);
    this.pos.z = damp(this.pos.z, tz, 2.2, dt);
    this.look.x = damp(this.look.x, lx, 5, dt);
    this.look.y = damp(this.look.y, ly, 5, dt);
    this.look.z = damp(this.look.z, lz, 5, dt);
    const fovTarget = 50 - swing * 3;
    this.fov = damp(this.fov, fovTarget, 3, dt);
    return fovTarget;
  }
}
