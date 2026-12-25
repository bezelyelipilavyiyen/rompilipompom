// The runner: GLB character, skeletal animation state machine, lane physics and
// jump / slide / boost / death handling.

import { rim } from './extras.js';
import * as THREE from 'three';
import {
  LANES,
  GRAVITY,
  JUMP_V,
  FAST_FALL_V,
  SLIDE_TIME,
  START_SPEED,
} from '../core/config.js';
import { clamp, damp } from '../core/utils.js';

const PLAYER_HALF_W = 0.38;
const PLAYER_HALF_D = 0.34;
const STAND_H = 1.92;
const SLIDE_H = 0.95;

export const PLAYER_BOX = { halfW: PLAYER_HALF_W, halfD: PLAYER_HALF_D, standH: STAND_H, slideH: SLIDE_H };

const ONESHOT = {
  Jump: { dur: 0.8, ts: 1.0 },
  Land: { dur: 0.3, ts: 1.3 },
  Slide: { dur: 0.95, ts: 0.95 / SLIDE_TIME },
  Boost: { dur: 1.4, ts: 1.0 },
  Death: { dur: 1.45, ts: 1.0 },
};

export class Player {
  constructor(scene, gltf, tex) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'PlayerRoot';
    this.tilt = new THREE.Group();
    this.root.add(this.tilt);
    scene.add(this.root);

    this.model = gltf.scene;
    this.model.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          if ('envMapIntensity' in m) m.envMapIntensity = 1.25;
          if (m.isMeshStandardMaterial) {
            // rim light: separates the runner from the dark street
            m.onBeforeCompile = (shader) => {
              shader.uniforms.uCool = rim.cool;
              shader.uniforms.uWarm = rim.warm;
              shader.fragmentShader = 'uniform vec3 uCool;\nuniform vec3 uWarm;\n' + shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
                float side = smoothstep(-0.3, 0.3, normal.x);
                outgoingLight += rim * mix(uCool, uWarm, side) * 0.9;
                #include <opaque_fragment>`
              );
            };
            m.customProgramCacheKey = () => 'rpp-rim';
            m.shadowSide = THREE.FrontSide;
            if (m.roughness !== undefined) m.roughness = Math.min(1, Math.max(0.2, m.roughness));
          }
        }
      }
    });
    this.tilt.add(this.model);

    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const clip of gltf.animations) {
      const a = this.mixer.clipAction(clip);
      if (ONESHOT[clip.name]) {
        const cfg = ONESHOT[clip.name];
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
        a.userData = { baseTs: cfg.ts };
      } else {
        a.setLoop(THREE.LoopRepeat, Infinity);
        a.userData = { baseTs: 1 };
      }
      this.actions[clip.name] = a;
    }

    // soft contact blob under the runner (grounds him even without shadow maps)
    const blobGeo = new THREE.PlaneGeometry(2.3, 2.5);
    const blobMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      map: tex.glowMap,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      fog: false,
    });
    this.blob = new THREE.Mesh(blobGeo, blobMat);
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.set(0, 0.02, 0.05);
    this.blob.renderOrder = 1;
    scene.add(this.blob);

    this.current = null;
    this.currentName = '';
    this._lastSpeed = START_SPEED;
    this._prevPhase = -1;
    this.reset();
  }

  // ------------------------------------------------------------------ anim
  _play(name, fade = 0.14, ts = undefined, restart = false) {
    const next = this.actions[name];
    if (!next) return;
    const useTs = ts ?? next.userData.baseTs ?? 1;
    if (this.current === next && !restart) {
      next.setEffectiveTimeScale(useTs);
      return;
    }
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.setEffectiveTimeScale(useTs);
    next.reset();
    next.play();
    if (this.current && this.current !== next) {
      this.current.crossFadeTo(next, fade, false);
    }
    this.current = next;
    this.currentName = name;
  }

  _runSpeedScale(speed) {
    const base = clamp(0.95 + (speed - START_SPEED) * 0.03, 0.92, 1.8);
    return base * (this.boosting ? 1.16 : 1);
  }

  reset() {
    this.lane = 1;
    this.x = LANES[1];
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.sliding = false;
    this.slideTimer = 0;
    this.slideQueued = false;
    this.landTimer = 0;
    this.dead = false;
    this.boosting = false;
    this.mode = 'run';
    this.boostRoarT = 0;
    this._prevPhase = -1;
    this._lastSpeed = START_SPEED;
    this._stepSide = 0;
    this.root.position.set(this.x, 0, 0);
    this.tilt.rotation.set(0, 0, 0);
    this.blob.visible = true;
    this.blob.material.opacity = 0.5;
    this.mixer.stopAllAction();
    this.current = null;
    this.currentName = '';
    this._play('Run', 0, this._runSpeedScale(START_SPEED));
    this.mixer.update(0);
  }

  /** Menu attract mode: relaxed standing pose on the showcase pedestal. */
  setAttract() {
    this.reset();
    this.mode = 'attract';
    if (this.actions.Idle) {
      this.mixer.stopAllAction();
      this.current = null;
      this.currentName = '';
      this._play('Idle', 0.2, 1);
    } else {
      this._play('Run', 0, 0.62);
    }
  }

  // ---------------------------------------------------------------- inputs
  move(dir, cb) {
    if (this.dead) return false;
    const next = clamp(this.lane + dir, 0, 2);
    if (next === this.lane) return false;
    this.lane = next;
    cb && cb('lane', dir);
    return true;
  }

  jump(cb) {
    if (this.dead) return false;
    if (!this.grounded) return false;
    this.sliding = false;
    this.slideQueued = false;
    this.landTimer = 0;
    this.grounded = false;
    this.vy = JUMP_V;
    this.mode = 'jump';
    this._prevPhase = -1;
    this._play('Jump', 0.07, 1.0);
    cb && cb('jump');
    return true;
  }

  slide(cb) {
    if (this.dead) return false;
    if (!this.grounded) {
      // fast-fall and slide on touchdown
      this.vy = Math.min(this.vy, FAST_FALL_V);
      this.slideQueued = true;
      return true;
    }
    if (this.sliding) {
      this.slideTimer = SLIDE_TIME;
      return true;
    }
    this._startSlide(cb);
    return true;
  }

  _startSlide(cb, skid = 0) {
    this.sliding = true;
    this.slideTimer = SLIDE_TIME;
    this.slideQueued = false;
    this.landTimer = 0;
    this.mode = 'slide';
    this._prevPhase = -1;
    this._play('Slide', 0.07, ONESHOT.Slide.ts);
    cb && cb('slide', skid);
  }

  _land(cb, impact = 0) {
    this.landTimer = 0.25;
    this.mode = 'land';
    this._prevPhase = -1;
    this._play('Land', 0.06, ONESHOT.Land.ts);
    cb && cb('land', impact);
  }

  // ----------------------------------------------------------------- boost
  setBoosting(on, cb) {
    if (on) {
      if (this.boosting || this.dead) return;
      this.boosting = true;
      this.sliding = false;
      this.slideQueued = false;
      this.landTimer = 0;
      this.mode = 'boost';
      this.boostRoarT = ONESHOT.Boost.dur;
      this._prevPhase = -1;
      this._play('Boost', 0.05, 1.0, true);
      cb && cb('boostAnim');
    } else {
      if (!this.boosting) return;
      this.boosting = false;
      if (this.dead) return;
      if (this.sliding) {
        // let the slide run out, then update() hands back to Run
      } else if (this.grounded) {
        this.mode = 'run';
        this._play('Run', 0.2, this._runSpeedScale(this._lastSpeed));
      } else {
        this.mode = 'jump';
        this._play('Jump', 0.14, 1.0);
      }
    }
  }

  die(cb) {
    if (this.dead) return;
    this.dead = true;
    this.boosting = false;
    this.sliding = false;
    this.slideQueued = false;
    this.landTimer = 0;
    this.mode = 'dead';
    this._prevPhase = -1;
    this._play('Death', 0.05, 1.0, true);
    cb && cb('death');
  }

  // ---------------------------------------------------------------- update
  update(dt, speed, boosting, cb) {
    this._lastSpeed = speed;

    // vertical physics
    if (!this.grounded) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        const impact = -this.vy;
        this.vy = 0;
        this.grounded = true;
        if (this.dead) {
          // ragdoll clip keeps playing on the ground
        } else if (this.slideQueued) {
          // fast-fall lands straight into the slide (also allowed during the roar)
          if (impact > 15) cb && cb('skid', impact);
          this._startSlide(cb);
        } else if (boosting) {
          // boost continues; animation state is owned by the boost block
          if (this.mode !== 'boost' && this.mode !== 'run') {
            this.mode = 'boost';
            this.boostRoarT = 0;
            this._play('Run', 0.18, this._runSpeedScale(speed));
          }
        } else {
          this._land(cb, impact);
        }
      }
    }

    // horizontal lane smoothing
    const targetX = LANES[this.lane];
    if (!this.dead) {
      this.x = damp(this.x, targetX, 17, dt);
    }

    // slide duration
    if (this.sliding) {
      this.slideTimer -= dt;
      if (cb) cb('slideTick', dt);
      if (this.slideTimer <= 0) {
        this.sliding = false;
        if (!this.dead && this.grounded) {
          this.mode = this.boosting ? 'boost' : 'run';
          this.boostRoarT = 0;
          this._play('Run', 0.14, this._runSpeedScale(speed));
        }
      }
    }

    // landing recovery window
    if (this.landTimer > 0) {
      this.landTimer -= dt;
      if (this.landTimer <= 0 && this.grounded && !this.sliding && !this.dead && !this.boosting) {
        this.mode = 'run';
        this._play('Run', 0.16, this._runSpeedScale(speed));
      }
    }

    // boost roar -> boosted run cycle
    if (this.boosting && this.mode === 'boost') {
      if (this.boostRoarT > 0) {
        this.boostRoarT -= dt;
        if (this.boostRoarT <= 0 && this.currentName === 'Boost') {
          this._play('Run', 0.22, this._runSpeedScale(speed));
        }
      }
    }

    // keep run cadence synced with speed
    if (this.currentName === 'Run' && this.current) {
      const ts = this.mode === 'attract' ? 0.62 : this._runSpeedScale(speed);
      this.current.setEffectiveTimeScale(ts);
    }

    this.mixer.update(dt);

    // body lean into lane changes (frozen once dead)
    if (!this.dead) {
      const dx = targetX - this.x;
      const targetRoll = -clamp(dx * 0.115, -0.3, 0.3);
      const targetYaw = -clamp(dx * 0.06, -0.16, 0.16);
      this.tilt.rotation.z = damp(this.tilt.rotation.z, targetRoll, 13, dt);
      this.tilt.rotation.y = damp(this.tilt.rotation.y, targetYaw, 13, dt);
    } else {
      this.tilt.rotation.z = damp(this.tilt.rotation.z, 0, 6, dt);
      this.tilt.rotation.y = damp(this.tilt.rotation.y, 0, 6, dt);
    }
    this.root.position.set(this.x, this.y, 0);

    // contact blob
    const blobK = clamp(1 - this.y / 3.4, 0.25, 1);
    this.blob.position.set(this.x, 0.022, 0.04);
    this.blob.scale.setScalar(0.82 + 0.18 * blobK);
    this.blob.material.opacity = this.dead ? 0.42 : 0.52 * blobK;

    // footsteps from run cycle
    const run = this.actions.Run;
    if (
      cb &&
      this.currentName === 'Run' &&
      this.grounded &&
      !this.sliding &&
      !this.dead &&
      this.mode !== 'attract' &&
      this.mode !== 'boost'
    ) {
      const dur = run.getClip().duration;
      const phase = ((run.time % dur) + dur) % dur / dur;
      const prev = this._prevPhase;
      if (prev >= 0 && phase > prev) {
        if (prev < 0.42 && phase >= 0.42) cb('step', 0);
        if (prev < 0.92 && phase >= 0.92) cb('step', 1);
      }
      this._prevPhase = phase;
    } else {
      this._prevPhase = -1;
    }
  }

  /** World-space collision box; z is always around the runner plane (z≈0). */
  getBox() {
    const h = this.sliding ? SLIDE_H : STAND_H;
    return {
      x: this.x,
      y0: this.y,
      y1: this.y + h,
      z: 0,
      halfW: PLAYER_HALF_W,
      halfD: PLAYER_HALF_D,
    };
  }

  /** Approximate chest position for particles / magnet. */
  get center() {
    return { x: this.x, y: this.y + (this.sliding ? 0.55 : 1.05), z: 0 };
  }

  dispose() {
    this.root.removeFromParent();
    this.blob.removeFromParent();
    this.blob.geometry.dispose();
    this.blob.material.dispose();
    this.mixer.stopAllAction();
  }
}
