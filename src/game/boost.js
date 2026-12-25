// The ROMPILIPOMPOM boost: charge meter, timed surge (speed ×1.5 + magnet
// that hoovers every lane) and the energy aura that wraps the runner.
// Only lucky star coins charge it; amber is score only.

import * as THREE from 'three';
import { BOOST_DURATION, BOOST_ITEMS, BOOST_SPEED_MUL } from '../core/config.js';
import { clamp01, damp } from '../core/utils.js';

export class BoostSystem {
  constructor(scene) {
    this.scene = scene;
    this.charge = 0;
    this.active = false;
    this.timer = 0;
    this.duration = BOOST_DURATION;
    this.env = 0; // smoothed 0..1 multiplier envelope
    this.boostsTriggered = 0;

    // ---------------- aura group (follows the runner) ----------------
    const aura = new THREE.Group();
    aura.visible = false;
    scene.add(aura);
    this.aura = aura;

    const goldMat = (r, g, b) =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color().setRGB(r, g, b),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
        fog: false,
      });

    this.ringMats = [goldMat(3.4, 2.0, 0.65), goldMat(3.0, 1.3, 0.4), goldMat(2.6, 2.1, 1.1)];
    const ringGeo = new THREE.TorusGeometry(1.12, 0.05, 6, 44);
    const ringGeo2 = new THREE.TorusGeometry(1.34, 0.03, 5, 40);
    this.rings = [
      new THREE.Mesh(ringGeo, this.ringMats[0]),
      new THREE.Mesh(ringGeo2, this.ringMats[1]),
      new THREE.Mesh(ringGeo, this.ringMats[2]),
    ];
    for (const r of this.rings) {
      r.renderOrder = 4;
      aura.add(r);
    }

    // halo glow behind/around the runner
    this.haloMat = new THREE.SpriteMaterial({
      map: null,
      color: new THREE.Color().setRGB(2.4, 1.45, 0.55),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.halo = new THREE.Sprite(this.haloMat);
    this.halo.scale.set(4.8, 5.4, 1);
    this.halo.position.y = 1.15;
    aura.add(this.halo);

    // trailing flame sprites (stretched glows behind the character)
    this.trailMats = [];
    this.trails = [];
    for (let i = 0; i < 2; i++) {
      const m = new THREE.SpriteMaterial({
        map: null,
        color: new THREE.Color().setRGB(3.0, 1.5, 0.45),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const sp = new THREE.Sprite(m);
      sp.position.set(i === 0 ? -0.45 : 0.45, 1.0, 1.15);
      sp.scale.set(1.9, 3.6, 1);
      aura.add(sp);
      this.trailMats.push(m);
      this.trails.push(sp);
    }

    // warm dynamic light spilling from the runner. Kept directly in the scene
    // and always visible (intensity 0 when idle): Three.js rebuilds every lit
    // shader when the point-light count changes, so hiding it inside the aura
    // group made the first roar stall on a full scene recompile.
    this.light = new THREE.PointLight(0xffa040, 0, 13, 1.8);
    this.light.position.set(0, 1.4, 0.8);
    scene.add(this.light);
  }

  /** Call after textures are available so sprites share the glow map. */
  setGlowTexture(map) {
    this.haloMat.map = map;
    this.haloMat.needsUpdate = true;
    for (const m of this.trailMats) {
      m.map = map;
      m.needsUpdate = true;
    }
  }

  reset() {
    this.charge = 0;
    this.active = false;
    this.timer = 0;
    this.env = 0;
    this.boostsTriggered = 0;
    this.aura.visible = false;
    this.light.intensity = 0;
  }

  get speedMul() {
    return 1 + (BOOST_SPEED_MUL - 1) * this.env;
  }

  get timeFrac() {
    return this.active ? clamp01(this.timer / this.duration) : 0;
  }

  get full() {
    return !this.active && this.charge >= BOOST_ITEMS;
  }

  _ignite() {
    this.active = true;
    this.timer = this.duration;
    this.boostsTriggered++;
  }

  /**
   * Register collected lucky coins.
   * Returns: 'start' (boost just ignited), 'charge' (meter moved) or null
   * (already active — nothing banks during a surge).
   */
  addCharge(n = 1) {
    if (this.active) return null;
    this.charge = Math.min(BOOST_ITEMS, this.charge + n);
    if (this.charge >= BOOST_ITEMS) {
      this.charge = 0;
      this._ignite();
      return 'start';
    }
    return 'charge';
  }

  /**
   * Advance timers & aura. Returns 'end' when the surge runs out, else null.
   */
  update(dt, time, player, particles) {
    let event = null;
    if (this.active) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.active = false;
        this.timer = 0;
        event = 'end';
      }
    }
    const target = this.active ? 1 : 0;
    this.env = damp(this.env, target, this.active ? 9 : 4.5, dt);
    if (this.env < 0.002 && !this.active) this.env = 0;

    const env = this.env;
    const aura = this.aura;
    if (env <= 0.01) {
      if (aura.visible) aura.visible = false;
      this.light.intensity = 0;
      return event;
    }
    aura.visible = true;
    aura.position.set(player.x, 0, 0);
    const pulse = 0.5 + 0.5 * Math.sin(time * 9.0);

    // glow halo
    this.haloMat.opacity = env * (0.34 + 0.1 * pulse);
    this.halo.scale.set(4.4 + 0.5 * pulse, 5.0 + 0.6 * pulse, 1);

    // orbiting energy rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const dir = i % 2 === 0 ? 1 : -1;
      r.rotation.set(0.42 + i * 0.3, time * (2.2 + i * 0.7) * dir, time * 0.6 + i * 1.1);
      r.position.y = 0.55 + i * 0.42 + Math.sin(time * 3.1 + i * 1.7) * 0.09 + player.y;
      const s = 0.72 + env * (0.34 + 0.05 * pulse) + 0.05 * Math.sin(time * 6 + i);
      r.scale.set(s, s * (0.82 + 0.1 * (i % 2)), s);
      r.visible = true;
    }
    for (const m of this.ringMats) m.opacity = 0.45 + 0.5 * env;

    // trailing flames
    for (let i = 0; i < this.trails.length; i++) {
      const m = this.trailMats[i];
      const side = i === 0 ? -1 : 1;
      m.opacity = env * (0.36 + 0.12 * Math.sin(time * 13 + i * 2));
      const sp = this.trails[i];
      sp.position.set(side * (0.42 + 0.06 * Math.sin(time * 8 + i)), 0.95 + player.y + 0.06 * Math.sin(time * 10 + i), 1.05);
      const len = 3.1 + 0.7 * Math.sin(time * 11 + i * 1.3) + env * 0.9;
      sp.scale.set(1.75 + 0.25 * pulse, len, 1);
    }

    this.light.intensity = env * (9 + 3 * pulse);
    this.light.position.set(player.x, player.y + 1.4, 0.8);

    if (particles) particles.boostAura(player.x, player.y, 0.1, dt, 0.6 + 0.6 * env);
    return event;
  }

  dispose() {
    this.aura.removeFromParent();
    this.light.removeFromParent();
    for (const r of this.rings) r.geometry.dispose();
    for (const m of this.ringMats) m.dispose();
    this.haloMat.dispose();
    for (const m of this.trailMats) m.dispose();
  }
}
