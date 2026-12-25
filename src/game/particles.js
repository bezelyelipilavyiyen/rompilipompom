// Pooled GPU point particles: additive HDR sparks/embers and soft smoke puffs.

import * as THREE from 'three';

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float ps = aSize * uPixelRatio * (340.0 / max(0.2, -mv.z));
    gl_PointSize = clamp(ps, 1.0, 230.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 t = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

class ParticleSystem {
  constructor(scene, map, capacity, additive, pixelRatio) {
    this.capacity = capacity;
    this.limit = capacity;
    this.active = [];
    this.pool = [];
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.alphas = new Float32Array(capacity);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -40), 400);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: map },
        uPixelRatio: { value: pixelRatio },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: true,
    });

    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
    this.geo = geo;
    scene.add(this.points);
  }

  setPixelRatio(pr) {
    this.material.uniforms.uPixelRatio.value = pr;
  }

  spawn(p) {
    if (this.active.length >= this.limit) return;
    const o = this.pool.pop() || {};
    o.x = p.x;
    o.y = p.y;
    o.z = p.z;
    o.vx = p.vx || 0;
    o.vy = p.vy || 0;
    o.vz = p.vz || 0;
    o.life = 0;
    o.maxLife = p.life || 0.6;
    o.s0 = p.size0 ?? 0.3;
    o.s1 = p.size1 ?? p.size0 ?? 0.3;
    o.r = p.r ?? 2.5;
    o.g = p.g ?? 1.5;
    o.b = p.b ?? 0.5;
    o.a = p.a ?? 1;
    o.grav = p.gravity ?? 9;
    o.drag = p.drag ?? 1.4;
    o.scroll = p.scroll ?? 1;
    o.fadePow = p.fadePow ?? 1.2;
    o.fadeIn = p.fadeIn ?? 0.08;
    this.active.push(o);
  }

  update(dt, travel, wind = 0) {
    const act = this.active;
    const pos = this.positions;
    const col = this.colors;
    const siz = this.sizes;
    const alp = this.alphas;
    let n = 0;
    for (let i = 0; i < act.length; i++) {
      const o = act[i];
      o.life += dt;
      if (o.life >= o.maxLife) {
        this.pool.push(o);
        continue;
      }
      const k = Math.exp(-o.drag * dt);
      o.vx *= k;
      o.vy -= o.grav * dt;
      o.vz *= k;
      o.x += (o.vx + wind) * dt;
      o.y += o.vy * dt;
      o.z += o.vz * dt + travel * o.scroll;
      if (o.y < 0.02 && o.grav > 0) {
        o.y = 0.02;
        o.vy *= -0.32;
        o.vx *= 0.6;
      }
      // compact in place
      act[n] = o;
      const t = o.life / o.maxLife;
      const sz = o.s0 + (o.s1 - o.s0) * t;
      const fade = Math.min(1, o.life / o.fadeIn) * Math.pow(1 - t, o.fadePow);
      pos[n * 3] = o.x;
      pos[n * 3 + 1] = o.y;
      pos[n * 3 + 2] = o.z;
      col[n * 3] = o.r;
      col[n * 3 + 1] = o.g;
      col[n * 3 + 2] = o.b;
      siz[n] = sz;
      alp[n] = o.a * fade;
      n++;
    }
    act.length = n;

    const g = this.geo;
    g.setDrawRange(0, n);
    if (n > 0) {
      g.attributes.position.needsUpdate = true;
      g.attributes.aColor.needsUpdate = true;
      g.attributes.aSize.needsUpdate = true;
      g.attributes.aAlpha.needsUpdate = true;
    }
  }

  clear() {
    while (this.active.length) this.pool.push(this.active.pop());
    this.geo.setDrawRange(0, 0);
  }

  dispose() {
    this.points.removeFromParent();
    this.geo.dispose();
    this.material.dispose();
  }
}

const rand = (a, b) => a + Math.random() * (b - a);

export class Particles {
  constructor(scene, fx, qualityKey, particlesFactor, pixelRatio) {
    this.sparks = new ParticleSystem(scene, fx.sparkTex, 900, true, pixelRatio);
    this.smoke = new ParticleSystem(scene, fx.puffTex, 220, false, pixelRatio);
    this.factor = particlesFactor;
    this._auraAcc = 0;
    this._trailAcc = 0;
    this._speedAcc = 0;
  }

  setQuality(factor, pixelRatio) {
    this.factor = factor;
    const f = Math.max(0.25, factor);
    this.sparks.limit = Math.floor(900 * f);
    this.smoke.limit = Math.floor(220 * f);
    if (pixelRatio) {
      this.sparks.setPixelRatio(pixelRatio);
      this.smoke.setPixelRatio(pixelRatio);
    }
  }

  update(dt, travel, wind = 0) {
    this.sparks.update(dt, travel, wind);
    this.smoke.update(dt, travel, wind);
  }

  // ---------------------------------------------------------------- effects
  coinBurst(x, y, z, gold = true) {
    const n = Math.round(9 * Math.max(0.4, this.factor));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(1.5, 4.8);
      this.sparks.spawn({
        x, y, z,
        vx: Math.cos(a) * sp,
        vy: rand(1.0, 4.2),
        vz: Math.sin(a) * sp * 0.7,
        life: rand(0.28, 0.55),
        size0: rand(0.22, 0.42),
        size1: 0.04,
        r: gold ? 3.4 : 1.2,
        g: gold ? 2.2 : 2.4,
        b: gold ? 0.7 : 3.2,
        a: 1.2,
        gravity: 3.5,
        drag: 2.2,
        scroll: 0.9,
      });
    }
  }

  landDust(x, y, z, intensity = 1) {
    const n = Math.round(7 * intensity * Math.max(0.4, this.factor));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.smoke.spawn({
        x: x + Math.cos(a) * 0.25,
        y: 0.12 + Math.random() * 0.1,
        z: z + Math.sin(a) * 0.25,
        vx: Math.cos(a) * rand(1.2, 3.0) * intensity,
        vy: rand(0.4, 1.4),
        vz: Math.sin(a) * rand(0.8, 2.0) + 1.5,
        life: rand(0.45, 0.8),
        size0: rand(0.5, 0.8),
        size1: rand(1.3, 2.1),
        r: 0.5, g: 0.44, b: 0.38,
        a: 0.26,
        gravity: -0.6,
        drag: 2.4,
        scroll: 1.0,
      });
    }
  }

  slideSpray(x, z, dt, speedFactor = 1) {
    this._sprayAcc = (this._sprayAcc || 0) + dt * 70 * speedFactor * Math.max(0.35, this.factor);
    while (this._sprayAcc >= 1) {
      this._sprayAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      this.sparks.spawn({
        x: x + side * rand(0.15, 0.45),
        y: 0.06,
        z: z + rand(-0.3, 0.35),
        vx: side * rand(1.2, 4.0),
        vy: rand(1.2, 3.8),
        vz: rand(2.0, 5.5),
        life: rand(0.22, 0.42),
        size0: rand(0.14, 0.28),
        size1: 0.03,
        r: 3.2, g: 1.6, b: 0.5,
        a: 1.0,
        gravity: 11,
        drag: 1.0,
        scroll: 1.0,
      });
    }
    this._spraySmoke = (this._spraySmoke || 0) + dt * 14 * this.factor;
    while (this._spraySmoke >= 1) {
      this._spraySmoke -= 1;
      this.smoke.spawn({
        x: x + rand(-0.3, 0.3),
        y: 0.1,
        z: z + rand(-0.2, 0.3),
        vx: rand(-1, 1),
        vy: rand(0.2, 0.7),
        vz: rand(1.0, 2.4),
        life: rand(0.35, 0.6),
        size0: 0.4, size1: 1.2,
        r: 0.48, g: 0.42, b: 0.36,
        a: 0.2,
        gravity: -0.4,
        drag: 2.2,
      });
    }
  }

  footsteps(x, z, alternate = 1) {
    // Wet-street stomp: low puddle splash ring (cool droplets + warm mist + a
    // soft reflection glint) kicked up under each sneaker.
    const f = Math.max(0.35, this.factor);
    const side = alternate ? 0.16 : -0.16;
    const fx = x + side;
    for (let i = 0; i < Math.ceil(3 * f); i++) {
      this.smoke.spawn({
        x: fx + rand(-0.14, 0.14),
        y: 0.04,
        z: z + rand(-0.2, 0.2),
        vx: rand(-0.9, 0.9),
        vy: rand(0.35, 1.0),
        vz: rand(0.8, 2.0),
        life: rand(0.2, 0.36),
        size0: 0.16, size1: 0.58,
        r: 0.46, g: 0.42, b: 0.4,
        a: 0.2,
        gravity: 1.2,
        drag: 3,
      });
    }
    const drops = Math.ceil(5 * f);
    for (let i = 0; i < drops; i++) {
      const a = rand(-0.6, 0.6) * Math.PI + (alternate ? -0.2 : 0.2);
      const sp = rand(1.4, 3.2);
      this.sparks.spawn({
        x: fx + rand(-0.1, 0.1),
        y: 0.05,
        z: z + rand(-0.12, 0.12),
        vx: Math.cos(a) * sp,
        vy: rand(1.0, 2.6),
        vz: Math.sin(a) * sp * 0.5 + rand(1.0, 2.4),
        life: rand(0.2, 0.36),
        size0: rand(0.07, 0.15),
        size1: 0.02,
        r: 0.9, g: 1.5, b: 2.0,
        a: 0.85,
        gravity: 11,
        drag: 0.8,
        scroll: 1.0,
      });
    }
    // flat splash glint skimming the wet asphalt
    this.sparks.spawn({
      x: fx,
      y: 0.03,
      z: z - 0.05,
      vx: 0,
      vy: 0.15,
      vz: 0.6,
      life: 0.2,
      size0: 0.42, size1: 0.9,
      r: 0.5, g: 0.7, b: 0.9,
      a: 0.32,
      gravity: 0,
      drag: 2,
      fadePow: 2,
      scroll: 1,
    });
  }

  /** Soft steam venting off the runner's shoulders during the roar. */
  steamPuff(x, y, z, dt, strength = 1) {
    this._steamAcc = (this._steamAcc || 0) + dt * 24 * strength * Math.max(0.35, this.factor);
    while (this._steamAcc >= 1) {
      this._steamAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      this.smoke.spawn({
        x: x + side * rand(0.25, 0.62),
        y: y + rand(0.55, 1.35),
        z: z + rand(-0.25, 0.25),
        vx: side * rand(0.3, 1.0),
        vy: rand(0.9, 2.1),
        vz: rand(0.4, 1.4),
        life: rand(0.55, 1.05),
        size0: rand(0.22, 0.4),
        size1: rand(0.9, 1.7),
        r: 0.86, g: 0.78, b: 0.7,
        a: 0.2,
        gravity: -0.9,
        drag: 1.4,
        fadePow: 1.4,
        fadeIn: 0.18,
      });
    }
  }

  /** Hard-landing skid: asphalt chunks + wet sheen fanning out to both sides. */
  skidSpray(x, z, intensity = 1) {
    const f = Math.max(0.35, this.factor);
    const k = Math.min(2.2, Math.max(0, intensity));
    const ns = Math.round(12 * k * f);
    for (let i = 0; i < ns; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.sparks.spawn({
        x: x + side * rand(0.1, 0.3),
        y: 0.06,
        z: z + rand(-0.3, 0.3),
        vx: side * rand(2.5, 7.5) * k,
        vy: rand(0.8, 3.0) * k,
        vz: rand(1.5, 5.5),
        life: rand(0.25, 0.5),
        size0: rand(0.14, 0.3),
        size1: 0.03,
        r: 2.8, g: 1.55, b: 0.55,
        a: 1.0,
        gravity: 12,
        drag: 1.0,
        scroll: 1.0,
      });
    }
    for (let i = 0; i < Math.round(8 * k * f); i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.smoke.spawn({
        x: x + side * rand(0.2, 0.5),
        y: 0.12 + rand(0, 0.15),
        z: z + rand(-0.25, 0.25),
        vx: side * rand(1.4, 3.8) * k,
        vy: rand(0.35, 1.3),
        vz: rand(0.8, 2.6),
        life: rand(0.4, 0.75),
        size0: rand(0.4, 0.7),
        size1: rand(1.2, 2.2),
        r: 0.42, g: 0.4, b: 0.42,
        a: 0.24,
        gravity: 0.4,
        drag: 2.2,
        scroll: 1.0,
      });
    }
  }

  jumpPuff(x, z) {
    for (let i = 0; i < Math.ceil(6 * Math.max(0.35, this.factor)); i++) {
      const a = Math.random() * Math.PI * 2;
      this.smoke.spawn({
        x: x + Math.cos(a) * 0.2,
        y: 0.08,
        z: z + Math.sin(a) * 0.2,
        vx: Math.cos(a) * rand(1.2, 2.8),
        vy: rand(0.3, 1.1),
        vz: Math.sin(a) * rand(0.5, 1.5) + 1.2,
        life: rand(0.35, 0.55),
        size0: 0.35, size1: 1.1,
        r: 0.52, g: 0.45, b: 0.38,
        a: 0.24,
        gravity: 0.2,
        drag: 2.6,
      });
    }
  }

  smash(x, y, z, tint = 'warm') {
    const f = Math.max(0.35, this.factor);
    const warm = tint === 'warm';
    const n = Math.round(30 * f);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const el = rand(0.1, 1.3);
      const sp = rand(4, 15);
      this.sparks.spawn({
        x: x + rand(-0.6, 0.6),
        y: y + rand(0, 1.4),
        z: z + rand(-0.7, 0.9),
        vx: Math.cos(a) * sp,
        vy: Math.abs(Math.sin(el)) * sp * rand(0.5, 1.0) + 1.5,
        vz: Math.sin(a) * sp * 0.9 + 4,
        life: rand(0.4, 0.95),
        size0: rand(0.25, 0.6),
        size1: 0.05,
        r: warm ? 3.8 : 0.9,
        g: warm ? 1.9 : 2.4,
        b: warm ? 0.55 : 3.2,
        a: 1.3,
        gravity: 13,
        drag: 0.9,
        scroll: 0.95,
      });
    }
    const ns = Math.round(9 * f);
    for (let i = 0; i < ns; i++) {
      const a = Math.random() * Math.PI * 2;
      this.smoke.spawn({
        x: x + rand(-0.5, 0.5),
        y: y + rand(0.2, 1.3),
        z: z + rand(-0.6, 0.6),
        vx: Math.cos(a) * rand(1, 4),
        vy: rand(0.6, 2.6),
        vz: Math.sin(a) * rand(0.5, 2) + rand(1, 3),
        life: rand(0.6, 1.1),
        size0: rand(0.6, 1.0),
        size1: rand(1.8, 3.0),
        r: 0.42, g: 0.36, b: 0.31,
        a: 0.36,
        gravity: -0.8,
        drag: 1.9,
        scroll: 0.9,
      });
    }
  }

  boostBurst(x, y, z) {
    const f = Math.max(0.35, this.factor);
    const n = Math.round(46 * f);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(3.5, 10.5);
      this.sparks.spawn({
        x, y: y + rand(0.2, 1.6), z: z + rand(-0.4, 0.4),
        vx: Math.cos(a) * sp,
        vy: rand(-1.0, 5.5),
        vz: Math.sin(a) * sp * 0.8 + rand(1, 6),
        life: rand(0.45, 1.0),
        size0: rand(0.25, 0.6),
        size1: 0.05,
        r: 4.0, g: 2.3, b: 0.7,
        a: 1.4,
        gravity: 2.2,
        drag: 1.6,
        scroll: 0.75,
      });
    }
    for (let i = 0; i < Math.round(14 * f); i++) {
      const a = Math.random() * Math.PI * 2;
      this.smoke.spawn({
        x, y: y + rand(0.1, 0.5), z,
        vx: Math.cos(a) * rand(2, 6),
        vy: rand(0.1, 0.9),
        vz: Math.sin(a) * rand(1, 3) + 2,
        life: rand(0.5, 0.9),
        size0: 0.5, size1: rand(2.0, 3.2),
        r: 0.65, g: 0.5, b: 0.36,
        a: 0.25,
        gravity: -0.4,
        drag: 2.2,
      });
    }
  }

  /** Continuous ember aura around the boosting runner. */
  boostAura(x, y, z, dt, speedFactor = 1) {
    this._auraAcc += dt * 95 * speedFactor * Math.max(0.3, this.factor);
    while (this._auraAcc >= 1) {
      this._auraAcc -= 1;
      const a = Math.random() * Math.PI * 2;
      const r = rand(0.25, 0.85);
      this.sparks.spawn({
        x: x + Math.cos(a) * r,
        y: y + rand(0.05, 1.9),
        z: z + Math.sin(a) * r * 1.1 + rand(-0.3, 0.4),
        vx: Math.cos(a) * rand(0.3, 1.6) - Math.cos(a) * 1.0,
        vy: rand(1.0, 3.6),
        vz: rand(1.5, 5.5),
        life: rand(0.3, 0.65),
        size0: rand(0.18, 0.45),
        size1: 0.03,
        r: 4.2, g: rand(1.6, 2.4), b: 0.5,
        a: 1.25,
        gravity: -1.5,
        drag: 1.2,
        scroll: 0.25,
      });
    }
  }

  /** Faint wind streaks / mist rushing past the camera at high speed. */
  speedStreaks(dt, speedFrac, cameraX = 0) {
    if (speedFrac <= 0.01) return;
    this._speedAcc += dt * 26 * speedFrac * Math.max(0.3, this.factor);
    while (this._speedAcc >= 1) {
      this._speedAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      this.sparks.spawn({
        x: cameraX + side * rand(2.0, 6.5),
        y: rand(0.4, 6.5),
        z: rand(-26, -4),
        vx: 0,
        vy: rand(-0.3, 0.3),
        vz: 18 + speedFrac * 26,
        life: rand(0.35, 0.7),
        size0: rand(0.12, 0.24),
        size1: rand(0.5, 0.9),
        r: 1.6 * speedFrac, g: 1.05 * speedFrac, b: 0.55 * speedFrac,
        a: 0.42,
        gravity: 0,
        drag: 0,
        scroll: 1.0,
        fadeIn: 0.2,
      });
    }
  }

  deathBurst(x, y, z) {
    const f = Math.max(0.35, this.factor);
    for (let i = 0; i < Math.round(22 * f); i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(2.5, 9.5);
      this.sparks.spawn({
        x, y: y + rand(0.2, 1.2), z,
        vx: Math.cos(a) * sp,
        vy: rand(0.6, 5.0),
        vz: Math.sin(a) * sp + 3,
        life: rand(0.4, 0.85),
        size0: rand(0.25, 0.55),
        size1: 0.04,
        r: 3.8, g: 0.8, b: 0.35,
        a: 1.2,
        gravity: 12,
        drag: 1.1,
      });
    }
    for (let i = 0; i < Math.round(10 * f); i++) {
      this.smoke.spawn({
        x: x + rand(-0.5, 0.5),
        y: 0.25 + rand(0, 0.8),
        z: z + rand(-0.4, 0.4),
        vx: rand(-2.5, 2.5),
        vy: rand(0.4, 1.8),
        vz: rand(0.5, 2.5),
        life: rand(0.7, 1.2),
        size0: 0.7, size1: rand(2.2, 3.4),
        r: 0.36, g: 0.32, b: 0.3,
        a: 0.4,
        gravity: -0.5,
        drag: 2.0,
      });
    }
  }

  clear() {
    this.sparks.clear();
    this.smoke.clear();
  }

  dispose() {
    this.sparks.dispose();
    this.smoke.dispose();
  }
}
