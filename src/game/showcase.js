// Menu showcase: dark mirror pedestal, additive gold rings and drag-to-spin
// turntable for Rompi while the main menu is up.

import * as THREE from 'three';
import { clamp } from '../core/utils.js';

const TAU = Math.PI * 2;

export class Showcase {
  /**
   * @param {THREE.Scene} scene
   * @param {{glowTex: THREE.Texture}} fx
   * @param {import('./player.js').Player} player
   * @param {HTMLCanvasElement} canvas
   */
  constructor(scene, fx, player, canvas) {
    this.player = player;
    this.canvas = canvas;
    this.active = false;
    this.angle = 0.3;
    this.velocity = 0;
    this.auto = 0.42;
    this.dragging = false;
    this.pointerId = null;
    this.lastX = 0;
    this._lastT = 0;
    this.spins = 0;

    const group = new THREE.Group();
    group.name = 'ShowcasePedestal';
    group.visible = false;
    scene.add(group);
    this.group = group;

    // ---- pedestal body ----
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x140e0c,
      roughness: 0.34,
      metalness: 0.85,
      envMapIntensity: 1.25,
    });
    const topMat = new THREE.MeshStandardMaterial({
      color: 0x2a1d16,
      roughness: 0.26,
      metalness: 0.72,
      envMapIntensity: 1.05,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.72, 0.12, 56, 1, false), baseMat);
    base.position.y = 0.06;
    group.add(base);

    const top = new THREE.Mesh(new THREE.CircleGeometry(1.58, 56), topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.1215;
    group.add(top);

    // ---- glowing rings (HDR gold, feed bloom) ----
    this.ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(3.3, 2.0, 0.72),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    this.ringMatDim = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(2.2, 1.2, 0.38),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false,
    });
    const ringGeoA = new THREE.TorusGeometry(1.52, 0.018, 6, 72);
    const ringGeoB = new THREE.TorusGeometry(1.76, 0.012, 6, 72);
    const ringGeoC = new THREE.TorusGeometry(1.2, 0.01, 6, 64);
    for (const [geo, mat, y] of [
      [ringGeoA, this.ringMat, 0.135],
      [ringGeoB, this.ringMatDim, 0.02],
      [ringGeoC, this.ringMatDim, 0.132],
    ]) {
      const r = new THREE.Mesh(geo, mat);
      r.rotation.x = Math.PI / 2;
      r.position.y = y;
      r.renderOrder = 4;
      group.add(r);
    }

    // ---- rotating tick ring around the rim ----
    this.ticks = new THREE.Group();
    const tickGeo = new THREE.BoxGeometry(0.05, 0.014, 0.2);
    const tickMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(2.7, 1.6, 0.55),
      toneMapped: true,
      fog: false,
    });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      const t = new THREE.Mesh(tickGeo, tickMat);
      t.position.set(Math.cos(a) * 1.63, 0.132, Math.sin(a) * 1.63);
      t.rotation.y = -a;
      this.ticks.add(t);
    }
    group.add(this.ticks);

    // ---- soft floor glow ----
    this.glowMat = new THREE.MeshBasicMaterial({
      map: fx.glowTex,
      color: new THREE.Color().setRGB(1.8, 1.0, 0.34),
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false,
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.2), this.glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.018;
    glow.renderOrder = 2;
    group.add(glow);

    // ---- pointer orbit ----
    this._onDown = (e) => {
      if (!this.active) return;
      if (e.target !== this.canvas) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.dragging = true;
      this.pointerId = e.pointerId;
      this.lastX = e.clientX;
      this.lastT = performance.now();
      this.velocity = 0;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* pointer capture may fail on synthetic events */
      }
      this.canvas.classList.add('is-dragging');
    };
    this._onMove = (e) => {
      if (!this.dragging || e.pointerId !== this.pointerId) return;
      const now = performance.now();
      const dt = Math.max(0.008, Math.min(0.08, (now - this.lastT) / 1000));
      this.lastT = now;
      const dx = e.clientX - this.lastX;
      this.lastX = e.clientX;
      const delta = dx * 0.0115;
      this.angle += delta;
      this.spins += Math.abs(dx) * 0.0115;
      const inst = clamp(delta / dt, -9, 9);
      this.velocity = this.velocity * 0.55 + inst * 0.45;
    };
    this._onUp = (e) => {
      if (!this.dragging || (e.pointerId !== undefined && e.pointerId !== this.pointerId)) return;
      this.dragging = false;
      this.pointerId = null;
      this.canvas.classList.remove('is-dragging');
      try {
        if (e.pointerId !== undefined) this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };

    canvas.addEventListener('pointerdown', this._onDown);
    window.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);
    window.addEventListener('pointercancel', this._onUp);
  }

  setActive(on) {
    this.active = !!on;
    this.group.visible = this.active;
    this.dragging = false;
    this.pointerId = null;
    this.velocity = 0;
    this.canvas.classList.remove('is-dragging');
    if (this.active) {
      this.angle = 0.3;
      this.player.root.rotation.y = this.angle;
      this.canvas.classList.add('is-showcase');
    } else {
      this.player.root.rotation.y = 0;
      this.canvas.classList.remove('is-showcase');
    }
  }

  update(dt, time) {
    if (!this.active) return;
    if (!this.dragging) {
      this.velocity *= Math.exp(-2.4 * dt);
      if (Math.abs(this.velocity) < 0.002) this.velocity = 0;
      this.angle += (this.auto + this.velocity) * dt;
    }
    this.angle = ((this.angle % TAU) + TAU) % TAU;
    this.player.root.rotation.y = this.angle;

    // pedestal life: ticks counter-rotate, rings breathe
    this.ticks.rotation.y = -time * 0.22 + this.angle * 0.25;
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.7);
    this.ringMat.opacity = 0.74 + 0.22 * pulse;
    this.ringMatDim.opacity = 0.4 + 0.22 * (1 - pulse);
    this.glowMat.opacity = 0.42 + 0.1 * Math.sin(time * 1.3 + 0.6);
  }

  dispose() {
    this.canvas.removeEventListener('pointerdown', this._onDown);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    window.removeEventListener('pointercancel', this._onUp);
    this.group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        if (o.material && o.material !== this.ringMat && o.material !== this.ringMatDim && o.material !== this.glowMat) {
          o.material.dispose();
        }
      }
    });
    this.ringMat.dispose();
    this.ringMatDim.dispose();
    this.glowMat.dispose();
    this.group.removeFromParent();
  }
}
