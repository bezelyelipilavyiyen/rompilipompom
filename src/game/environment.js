// Sky, sun, image-based lighting, fog, rain and atmospheric haze.

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { QUALITY_PRESETS } from '../core/config.js';
import { rand } from '../core/utils.js';

const SUN_DIR = new THREE.Vector3(-0.44, 0.105, -1.0).normalize();
const FOG_COLOR = 0xa46e52;
// low golden-hour sun: strong haze near the sun, rich blue-violet overhead
const SKY = {
  rayleigh: 2.6,
  mieCoefficient: 0.016,
  mieDirectionalG: 0.84,
  exposure: 0.36,
};

export class Environment {
  constructor(scene, renderer, qualityKey, tex) {
    this.scene = scene;
    this.renderer = renderer;
    this.tex = tex;
    this.qualityKey = qualityKey;
    this.q = QUALITY_PRESETS[qualityKey];

    scene.fog = new THREE.Fog(FOG_COLOR, this.q.fogNear, this.q.fogFar);
    scene.background = new THREE.Color(0x1a1114);

    // ---------------- Sky dome ----------------
    const sky = new Sky();
    sky.scale.setScalar(400000);
    this.sky = sky;
    const u = sky.material.uniforms;
    u.rayleigh.value = SKY.rayleigh;
    u.mieCoefficient.value = SKY.mieCoefficient;
    u.mieDirectionalG.value = SKY.mieDirectionalG;
    u.sunPosition.value.copy(SUN_DIR);
    u.cloudCoverage.value = 0.46;
    u.cloudDensity.value = 0.52;
    u.cloudElevation.value = 0.42;
    u.cloudScale.value = 0.00022;
    u.cloudSpeed.value = 0.00004;
    sky.material.fog = false;
    // Pull the analytic sky into a filmic range; raw Sky values near the sun
    // are 20-100x white and would blow out the bloom pass.
    sky.material.uniforms.uSkyExposure = { value: SKY.exposure };
    sky.material.fragmentShader = sky.material.fragmentShader
      .replace('uniform float time;', 'uniform float time;\nuniform float uSkyExposure;')
      .replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * uSkyExposure, 1.0 );');
    sky.material.needsUpdate = true;
    scene.add(sky);

    // ---------------- PMREM environment ----------------
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const skyEnv = new Sky();
    skyEnv.scale.setScalar(900);
    const eu = skyEnv.material.uniforms;
    eu.rayleigh.value = SKY.rayleigh;
    eu.mieCoefficient.value = SKY.mieCoefficient;
    eu.mieDirectionalG.value = SKY.mieDirectionalG;
    eu.sunPosition.value.copy(SUN_DIR);
    eu.cloudCoverage.value = 0.46;
    eu.cloudDensity.value = 0.52;
    eu.cloudElevation.value = 0.42;
    eu.cloudScale.value = 0.00022;
    skyEnv.material.fragmentShader = skyEnv.material.fragmentShader
      .replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * 0.4, 1.0 );');
    skyEnv.material.needsUpdate = true;
    envScene.add(skyEnv);
    const envRT = pmrem.fromScene(envScene, 0.035, 0.1, 2000);
    scene.environment = envRT.texture;
    scene.environmentIntensity = this.q.envIntensity;
    skyEnv.geometry.dispose();
    skyEnv.material.dispose();
    pmrem.dispose();
    this.envRT = envRT;

    // ---------------- Lights ----------------
    const hemi = new THREE.HemisphereLight(0x93a4c9, 0x4a3328, 0.62);
    scene.add(hemi);
    this.hemi = hemi;

    const sun = new THREE.DirectionalLight(0xffa95e, 3.3);
    const target = new THREE.Object3D();
    target.position.set(0, 0, -22);
    scene.add(target);
    sun.target = target;
    sun.position.copy(SUN_DIR).multiplyScalar(150).add(target.position);
    sun.shadow.camera.left = -34;
    sun.shadow.camera.right = 34;
    sun.shadow.camera.top = 42;
    sun.shadow.camera.bottom = -26;
    sun.shadow.camera.near = 25;
    sun.shadow.camera.far = 300;
    sun.shadow.bias = -0.00045;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 3;
    scene.add(sun);
    this.sun = sun;

    // cool camera-side key so the runner reads against the sunset
    const fill = new THREE.DirectionalLight(0x9ab4e8, 1.18);
    fill.position.set(7, 16, 28);
    fill.target.position.set(0, 1.2, -3);
    scene.add(fill);
    scene.add(fill.target);
    this.fill = fill;

    // ---------------- Water (harbor, right-hand side) ----------------
    const waterGeo = new THREE.PlaneGeometry(560, 620, 1, 1);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0b1820,
      normalMap: tex.waterNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.16,
      metalness: 0.55,
      envMapIntensity: 1.5,
      transparent: false,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(250, -1.6, -220);
    tex.waterNormal.repeat.set(16, 18);
    scene.add(water);
    this.water = water;

    // ---------------- Sun haze + high cloud bands ----------------
    const hazeMat = new THREE.SpriteMaterial({
      map: tex.glowMap,
      color: 0xff8a3a,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.2,
      fog: false,
    });
    const haze = new THREE.Sprite(hazeMat);
    haze.position.set(-128, 22, -340);
    haze.scale.set(230, 150, 1);
    scene.add(haze);
    this.haze = haze;

    this.clouds = [];
    this._cloudBaseOp = [];
    this.mood = null;
    this.boost = 0;
    this._hazeOp = 0.2;
    this._rainOp = 0.2;
    const cloudDefs = [
      [-190, 64, -420, 300, 44, 0.28, 0xffa26a],
      [90, 82, -460, 360, 52, 0.24, 0xff9d70],
      [-40, 46, -400, 220, 30, 0.2, 0xffc08a],
      [230, 58, -430, 280, 40, 0.22, 0xd98a8a],
      [-290, 96, -470, 320, 54, 0.2, 0xc98aa0],
      [170, 120, -500, 420, 60, 0.16, 0xb08ab0],
    ];
    for (const [x, y, z, sx, sy, op, col] of cloudDefs) {
      const m = new THREE.SpriteMaterial({
        map: tex.puffMap,
        color: col,
        transparent: true,
        opacity: op,
        depthWrite: false,
        fog: false,
        blending: THREE.NormalBlending,
      });
      const s = new THREE.Sprite(m);
      s.position.set(x, y, z);
      s.scale.set(sx, sy, 1);
      s.userData.baseX = x;
      scene.add(s);
      this.clouds.push(s);
      this._cloudBaseOp.push(op);
    }

    // ---------------- Rain streaks ----------------
    this.rain = null;
    this.rainCount = 0;
    this._buildRain(this.q.rain);
    this._applyQualityToLights();
  }

  _buildRain(count) {
    if (this.rain) {
      this.scene.remove(this.rain);
      this.rain.geometry.dispose();
      this.rain.material.dispose();
      this.rain = null;
    }
    this.rainCount = count;
    if (!count) return;
    const positions = new Float32Array(count * 2 * 3);
    const drops = new Float32Array(count * 4); // x, y, z, speed
    const BOX = { x: 26, y: 18, zNear: 12, zBack: -46 };
    for (let i = 0; i < count; i++) {
      const x = rand(-BOX.x, BOX.x);
      const y = rand(0, BOX.y);
      const z = rand(BOX.zBack, BOX.zNear);
      const sp = rand(15, 24);
      drops[i * 4] = x;
      drops[i * 4 + 1] = y;
      drops[i * 4 + 2] = z;
      drops[i * 4 + 3] = sp;
      this._writeDrop(positions, i, x, y, z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.LineBasicMaterial({
      color: 0xcfe0ef,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: true,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.renderOrder = 5;
    lines.userData.drops = drops;
    this.rain = lines;
    this.rainBounds = BOX;
    this.scene.add(lines);
  }

  _writeDrop(arr, i, x, y, z) {
    const o = i * 6;
    const len = 0.35 + (i % 7) * 0.06;
    arr[o] = x;
    arr[o + 1] = y;
    arr[o + 2] = z;
    arr[o + 3] = x - 0.09 * len;
    arr[o + 4] = y - len;
    arr[o + 5] = z + 0.12 * len;
  }

  /**
   * Blend the whole atmosphere between two district palettes (see districts.js).
   * @param {object} a palette for t=0
   * @param {object} b palette for t=1
   * @param {number} t 0..1
   */
  setMood(a, b, t) {
    this.mood = { a, b, t };
    const q = this.q;
    const fog = this.scene.fog;
    const L = (x, y) => x + (y - x) * t;
    fog.color.lerpColors(a.fogC, b.fogC, t);
    fog.near = q.fogNear * L(a.fogNearMul, b.fogNearMul);
    fog.far = q.fogFar * L(a.fogFarMul, b.fogFarMul);
    this.scene.background.lerpColors(a.bgC, b.bgC, t);
    this.scene.environmentIntensity = q.envIntensity * L(a.envMul, b.envMul);
    const u = this.sky.material.uniforms;
    u.rayleigh.value = L(a.sky.rayleigh, b.sky.rayleigh);
    u.mieCoefficient.value = L(a.sky.mie, b.sky.mie);
    u.mieDirectionalG.value = L(a.sky.g, b.sky.g);
    u.uSkyExposure.value = L(a.sky.exp, b.sky.exp);
    u.cloudCoverage.value = L(a.sky.cover, b.sky.cover);
    u.cloudDensity.value = L(a.sky.density, b.sky.density);
    u.cloudElevation.value = L(a.sky.elev, b.sky.elev);
    this.sun.color.lerpColors(a.sunC, b.sunC, t);
    this.sun.intensity = L(a.sunI, b.sunI);
    this.hemi.color.lerpColors(a.hemiSkyC, b.hemiSkyC, t);
    this.hemi.groundColor.lerpColors(a.hemiGroundC, b.hemiGroundC, t);
    this.hemi.intensity = L(a.hemiI, b.hemiI);
    this.fill.color.lerpColors(a.fillC, b.fillC, t);
    this.fill.intensity = L(a.fillI, b.fillI);
    this.haze.material.color.lerpColors(a.hazeC, b.hazeC, t);
    this._hazeOp = L(a.hazeOp, b.hazeOp);
    const covK = L(a.sky.cover, b.sky.cover) / 0.46;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.material.color.lerpColors(a.cloudC[i], b.cloudC[i], t);
      c.material.opacity = this._cloudBaseOp[i] * covK;
    }
    this.water.material.color.lerpColors(a.waterC, b.waterC, t);
    this._rainOp = L(a.rainOp, b.rainOp);
    if (this.rain) this.rain.material.color.lerpColors(a.rainC, b.rainC, t);
  }

  /** Boost envelope 0..1 — brightens and thickens the rain streaks. */
  setBoost(k) {
    this.boost = Math.max(0, Math.min(1, k || 0));
  }

  _applyQualityToLights() {
    const q = this.q;
    const sun = this.sun;
    const shadows = q.shadows > 0;
    sun.castShadow = shadows;
    if (shadows) {
      const size = q.shadows;
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        if (sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
      }
      sun.shadow.radius = size >= 4096 ? 2.2 : 3;
    }
    this.scene.environmentIntensity = q.envIntensity;
    this.scene.fog.near = q.fogNear;
    this.scene.fog.far = q.fogFar;
    if (this.mood) this.setMood(this.mood.a, this.mood.b, this.mood.t);
  }

  applyQuality(qualityKey) {
    this.qualityKey = qualityKey;
    this.q = QUALITY_PRESETS[qualityKey];
    this._applyQualityToLights();
    if (this.q.rain !== this.rainCount) {
      this._buildRain(this.q.rain);
      if (this.mood) this.setMood(this.mood.a, this.mood.b, this.mood.t);
    }
  }

  update(dt, travel, time, speed) {
    // water drift
    if (this.tex.waterNormal) {
      this.tex.waterNormal.offset.x += dt * 0.012;
      this.tex.waterNormal.offset.y -= dt * 0.026;
    }
    // clouds drift slowly
    for (const c of this.clouds) {
      c.userData.baseX += dt * (0.6 + (c.userData.baseX % 3) * 0.1);
      if (c.userData.baseX > 420) c.userData.baseX = -420;
      c.position.x = c.userData.baseX;
    }
    // sun haze shimmer (district-controlled base opacity)
    if (this.haze) {
      const k = this._hazeOp + 0.035 * Math.sin(time * 0.7);
      this.haze.material.opacity = k + this.boost * 0.08;
    }
    this.sky.material.uniforms.time.value = time;
    // rain
    const rain = this.rain;
    if (rain) {
      const arr = rain.geometry.attributes.position.array;
      const drops = rain.userData.drops;
      const B = this.rainBounds;
      const n = this.rainCount;
      const move = travel + speed * dt * 0.25;
      const wind = dt * 2.2;
      // boost thickens the streaks and speeds up the fall
      const fallK = 1 + this.boost * 0.85;
      rain.material.opacity = Math.min(0.82, this._rainOp + this.boost * 0.34);
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        drops[o] -= wind;
        drops[o + 1] -= drops[o + 3] * dt * fallK;
        drops[o + 2] += move * 0.92;
        if (drops[o + 1] < 0) {
          drops[o + 1] += B.y;
          drops[o] = rand(-B.x, B.x);
          drops[o + 2] = rand(B.zBack, B.zNear);
        }
        if (drops[o + 2] > B.zNear) {
          drops[o + 2] -= B.zNear - B.zBack;
          drops[o] = rand(-B.x, B.x);
        }
        if (drops[o] < -B.x) drops[o] += B.x * 2;
        this._writeDrop(arr, i, drops[o], drops[o + 1], drops[o + 2]);
      }
      rain.geometry.attributes.position.needsUpdate = true;
    }
  }

  dispose() {
    if (this.rain) {
      this.scene.remove(this.rain);
      this.rain.geometry.dispose();
      this.rain.material.dispose();
    }
    this.envRT?.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.water.geometry.dispose();
    this.water.material.dispose();
  }
}
