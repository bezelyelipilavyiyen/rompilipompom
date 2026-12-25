// Post-processing pipeline.
//
// Order: RenderPass → [SSAO composite] → [Bokeh DOF] → Tonemap (ACES + sRGB) →
// Bloom → GradePass (split-tone, contrast, vignette, CA, boost rays, grain).
// Low preset bypasses the composer and renders straight to the canvas.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { QUALITY_PRESETS } from '../core/config.js';

// ---------------------------------------------------------------------------
// Tone mapping: linear HDR render target → ACES filmic → display sRGB.
// Running this before bloom keeps bloom on display-referred values so a hot
// HDR sky can't white out the whole frame.
// ---------------------------------------------------------------------------
const TonemapShader = {
  name: 'TonemapShader',
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    varying vec2 vUv;

    vec3 RRTAndODTFit(vec3 v) {
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }
    vec3 aces(vec3 color) {
      const mat3 ACESInputMat = mat3(
        vec3(0.59719, 0.07600, 0.02840),
        vec3(0.35458, 0.90834, 0.13383),
        vec3(0.04823, 0.01566, 0.83777)
      );
      const mat3 ACESOutputMat = mat3(
        vec3(1.60475, -0.10208, -0.00327),
        vec3(-0.53108, 1.10813, -0.07276),
        vec3(-0.07367, -0.00605, 1.07602)
      );
      color *= uExposure / 0.6;
      color = ACESInputMat * color;
      color = RRTAndODTFit(color);
      color = ACESOutputMat * color;
      return clamp(color, 0.0, 1.0);
    }
    vec3 linearToSRGB(vec3 c) {
      return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
    }
    void main() {
      vec3 src = texture2D(tDiffuse, vUv).rgb;
      vec3 mapped = aces(max(src, 0.0));
      gl_FragColor = vec4(linearToSRGB(mapped), 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// Screen-space ambient occlusion (depth only) multiplied over the scene colour
// ---------------------------------------------------------------------------
const SSAO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const SSAO_FRAG = /* glsl */ `
  #include <packing>

  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform sampler2D tNoise;
  uniform vec2 uResolution;
  uniform float uNear;
  uniform float uFar;
  uniform mat4 uProj;
  uniform mat4 uProjInv;
  uniform vec3 uKernel[16];
  uniform float uRadius;
  uniform float uBias;
  uniform float uIntensity;
  uniform float uFadeStart;
  uniform float uFadeEnd;

  varying vec2 vUv;

  float rawDepth(vec2 uv) {
    return texture2D(tDepth, uv).x;
  }
  float viewZFromRaw(float d) {
    return perspectiveDepthToViewZ(d, uNear, uFar);
  }
  vec3 viewPosition(vec2 uv, float viewZ) {
    vec2 ndc = uv * 2.0 - 1.0;
    vec4 ray = uProjInv * vec4(ndc, 1.0, 1.0);
    vec3 dir = normalize(ray.xyz / ray.w);
    return dir * (viewZ / dir.z);
  }

  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    float d = rawDepth(vUv);
    if (d >= 0.99995) {
      gl_FragColor = base;
      return;
    }

    vec2 texel = 1.0 / uResolution;
    float vz = viewZFromRaw(d);
    vec3 origin = viewPosition(vUv, vz);

    // view-space normal from neighbouring depth samples
    float vzR = viewZFromRaw(rawDepth(vUv + vec2(texel.x, 0.0)));
    float vzU = viewZFromRaw(rawDepth(vUv + vec2(0.0, texel.y)));
    vec3 pR = viewPosition(vUv + vec2(texel.x, 0.0), vzR);
    vec3 pU = viewPosition(vUv + vec2(0.0, texel.y), vzU);
    vec3 normal = normalize(cross(pR - origin, pU - origin));

    // random rotation from the 4x4 noise tile
    vec3 rnd = texture2D(tNoise, vUv * uResolution / 4.0).xyz * 2.0 - 1.0;
    vec3 tangent = normalize(rnd - normal * dot(rnd, normal));
    vec3 bitangent = cross(normal, tangent);
    mat3 tbn = mat3(tangent, bitangent, normal);

    float occlusion = 0.0;
    for (int i = 0; i < 16; i++) {
      vec3 samplePos = origin + (tbn * uKernel[i]) * uRadius;
      vec4 offset = uProj * vec4(samplePos, 1.0);
      vec2 suv = (offset.xy / offset.w) * 0.5 + 0.5;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
      float sd = rawDepth(suv);
      if (sd >= 0.99995) continue;
      float svz = viewZFromRaw(sd);
      vec3 sPos = viewPosition(suv, svz);
      float rangeCheck = smoothstep(0.0, 1.0, uRadius / (abs(origin.z - sPos.z) + 0.0001));
      occlusion += (sPos.z >= samplePos.z + uBias ? 1.0 : 0.0) * rangeCheck;
    }
    float ao = 1.0 - (occlusion / 16.0) * uIntensity;

    // fade out in the distance and right at the horizon
    float dist = -origin.z;
    float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, dist);
    ao = mix(1.0, ao, fade);
    ao = clamp(ao, 0.0, 1.0);

    gl_FragColor = vec4(base.rgb * ao, base.a);
  }
`;

function makeNoiseTexture() {
  const size = 4;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    // random vector in the XY plane, encoded to 0..255
    const a = Math.random() * Math.PI * 2;
    data[i * 4] = Math.floor((Math.cos(a) * 0.5 + 0.5) * 255);
    data[i * 4 + 1] = Math.floor((Math.sin(a) * 0.5 + 0.5) * 255);
    data[i * 4 + 2] = 128;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeKernel() {
  const kernel = [];
  for (let i = 0; i < 16; i++) {
    // hemisphere sample in tangent space, z ∈ (0, 1)
    const v = new THREE.Vector3(
      Math.random() * 2 - 1,
      Math.random() * 2 - 1,
      Math.random() * 0.9 + 0.1
    );
    v.normalize();
    let scale = (i + 1) / 16;
    scale = 0.12 + 0.88 * scale * scale; // cluster samples near the origin
    v.multiplyScalar(scale * (0.55 + Math.random() * 0.75));
    kernel.push(v);
  }
  return kernel;
}

class SsaoCompositePass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.needsSwap = true;
    this.enabled = true;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tNoise: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uProj: { value: camera.projectionMatrix.clone() },
        uProjInv: { value: camera.projectionMatrixInverse.clone() },
        uKernel: { value: makeKernel() },
        uRadius: { value: 0.62 },
        uBias: { value: 0.028 },
        uIntensity: { value: 1.45 },
        uFadeStart: { value: 55.0 },
        uFadeEnd: { value: 130.0 },
      },
      vertexShader: SSAO_VERT,
      fragmentShader: SSAO_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.fsQuad = new FullScreenQuad(this.material);
    this.noiseTex = makeNoiseTexture();
    this.material.uniforms.tNoise.value = this.noiseTex;
    this._warned = false;

    // plain copy fallback if the colour buffer ever lacks a depth texture
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: SSAO_VERT,
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }`,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.copyQuad = new FullScreenQuad(this.copyMat);
  }

  render(renderer, writeBuffer, readBuffer) {
    const depth = readBuffer.depthTexture;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (!depth) {
      if (!this._warned) {
        console.warn('SSAO: render target has no depth texture, skipping AO');
        this._warned = true;
      }
      this.copyMat.uniforms.tDiffuse.value = readBuffer.texture;
      this.copyQuad.render(renderer);
      renderer.autoClear = prevAutoClear;
      return;
    }
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = depth;
    u.uResolution.value.set(readBuffer.width, readBuffer.height);
    u.uNear.value = this.camera.near;
    u.uFar.value = this.camera.far;
    u.uProj.value.copy(this.camera.projectionMatrix);
    u.uProjInv.value.copy(this.camera.projectionMatrixInverse);
    this.fsQuad.render(renderer);
    renderer.autoClear = prevAutoClear;
  }

  dispose() {
    this.noiseTex.dispose();
    this.material.dispose();
    this.fsQuad.dispose();
    this.copyMat.dispose();
    this.copyQuad.dispose();
  }
}

// ---------------------------------------------------------------------------
// Final colour grade (operates on display-referred sRGB from the tonemap pass)
// ---------------------------------------------------------------------------
const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAspect: { value: 16 / 9 },
    uBoost: { value: 0 },
    uSpeed: { value: 0 },
    uFlash: { value: 0 },
    uHit: { value: 0 },
    uCA: { value: 1 },
    uGrain: { value: 0.034 },
    uVignette: { value: 0.5 },
    uExposureComp: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAspect;
    uniform float uBoost;
    uniform float uSpeed;
    uniform float uFlash;
    uniform float uHit;
    uniform float uCA;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uExposureComp;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 uv = vUv;
      vec2 centered = uv - 0.5;
      float r = length(vec2(centered.x * uAspect, centered.y));

      // --- chromatic aberration (radial) ---
      float ca = (0.0011 + 0.0026 * uBoost + 0.0012 * uSpeed) * uCA;
      vec2 shift = centered * (r * ca * 2.2);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + shift).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - shift).b;

      // --- clarity: unsharp mask ---
      vec2 px = vec2(dFdx(uv.x), dFdy(uv.y));
      vec3 blur = 0.25 * (texture2D(tDiffuse, uv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, uv - vec2(px.x, 0.0)).rgb
        + texture2D(tDiffuse, uv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, uv - vec2(0.0, px.y)).rgb);
      col += clamp(col - blur, -0.08, 0.08) * 0.55;

      // --- anamorphic streaks from bright lights ---
      vec3 streakSum = vec3(0.0);
      for (int i = 1; i <= 8; i++) {
        float f = float(i);
        vec2 o = vec2(f * 0.011, 0.0);
        vec3 a = texture2D(tDiffuse, uv + o).rgb;
        vec3 b = texture2D(tDiffuse, uv - o).rgb;
        streakSum += (max(a - 0.86, 0.0) + max(b - 0.86, 0.0)) * (1.0 - f / 9.0);
      }
      col += streakSum * vec3(0.35, 0.55, 1.0) * 0.16;

      // --- exposure lift ---
      col += uExposureComp;

      // --- split toning: cool shadows, warm highlights ---
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.82, 1.02, 1.17);
      vec3 highTint = vec3(1.065, 1.0, 0.915);
      vec3 tint = mix(shadowTint, highTint, smoothstep(0.06, 0.78, lum));
      col *= tint;

      // --- contrast S-curve ---
      col = clamp(col, 0.0, 1.0);
      vec3 s = col * col * (3.0 - 2.0 * col);
      col = mix(col, s, 0.2);

      // --- saturation ---
      float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l2), col, 1.12);
      col = max(col, 0.0);

      // --- vignette ---
      vec2 vc = vec2(centered.x * uAspect, centered.y);
      float vd = length(vc) / length(vec2(uAspect, 1.0) * 0.5);
      float vig = smoothstep(0.42, 1.28, vd);
      col *= 1.0 - vig * (uVignette + 0.16 * uBoost);

      // --- boost: golden radial rays + hot edges ---
      if (uBoost > 0.002) {
        vec2 p = vec2(centered.x * uAspect, centered.y);
        float ang = atan(p.y, p.x);
        float rr = length(p) / (0.5 * length(vec2(uAspect, 1.0)));
        float rays = pow(max(0.0, sin(ang * 19.0 + uTime * 2.4)), 9.0);
        rays += pow(max(0.0, sin(ang * 31.0 - uTime * 3.4 + 1.3)), 13.0) * 0.7;
        rays += pow(max(0.0, sin(ang * 11.0 + uTime * 1.7 + 2.1)), 6.0) * 0.45;
        float mask = smoothstep(0.18, 0.72, rr) * smoothstep(1.25, 0.55, rr);
        col += rays * mask * uBoost * vec3(1.0, 0.62, 0.24) * 0.5;
        col += smoothstep(0.32, 1.02, rr) * uBoost * vec3(0.22, 0.085, 0.02);
        col = mix(col, col * vec3(1.07, 1.0, 0.9), uBoost);
      }

      // --- speed rush: faint cool streaks at the edges ---
      if (uSpeed > 0.01) {
        vec2 p = vec2(centered.x * uAspect, centered.y);
        float ang = atan(p.y, p.x);
        float rr = length(p) / (0.5 * length(vec2(uAspect, 1.0)));
        float streak = pow(max(0.0, sin(ang * 37.0 + sin(rr * 9.0 + uTime * 5.0) * 1.5)), 14.0);
        col += streak * smoothstep(0.42, 1.0, rr) * uSpeed * vec3(0.55, 0.68, 0.9) * 0.22;
      }

      // --- white/gold flash (boost trigger, records) ---
      col += uFlash * vec3(1.0, 0.88, 0.68);

      // --- red hit vignette ---
      if (uHit > 0.001) {
        vec3 red = vec3(0.78, 0.08, 0.04);
        col = mix(col, red, uHit * smoothstep(0.22, 0.86, vd));
      }

      // --- film grain + dither ---
      float n = hash12(gl_FragCoord.xy + vec2(uTime * 61.7, uTime * 37.3));
      float n2 = hash12(gl_FragCoord.yx * 1.37 - vec2(uTime * 23.1, uTime * 51.9));
      col += (n - 0.5) * (uGrain + uBoost * 0.022);
      col += (n2 - 0.5) * 0.006;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// Pipeline manager
// ---------------------------------------------------------------------------
export class PostPipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.qualityKey = 'low';
    this.composer = null;
    this.renderPass = null;
    this.ssao = null;
    this.bokeh = null;
    this.bloom = null;
    this.tonemap = null;
    this.grade = null;
    this.focus = 9.5;
    this.w = 1;
    this.h = 1;
    this.pr = 1;
    this.effW = 1;
    this.effH = 1;
    this.fallbackDirect = false;
  }

  get active() {
    return !!this.composer && !this.fallbackDirect;
  }

  _disposeComposer() {
    if (!this.composer) return;
    this.renderPass?.dispose?.();
    this.ssao?.dispose?.();
    this.bokeh?.dispose?.();
    this.bloom?.dispose?.();
    this.tonemap?.dispose?.();
    this.grade?.dispose?.();
    this.composer.dispose();
    this.composer = null;
    this.renderPass = null;
    this.ssao = null;
    this.bokeh = null;
    this.bloom = null;
    this.tonemap = null;
    this.grade = null;
  }

  _buildComposer(qKey, w, h, pr) {
    const q = QUALITY_PRESETS[qKey];
    const renderer = this.renderer;
    const effW = Math.max(2, Math.round(w * pr));
    const effH = Math.max(2, Math.round(h * pr));

    const rt = new THREE.WebGLRenderTarget(effW, effH, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      samples: q.msaa || 0,
    });
    const depth = new THREE.DepthTexture(effW, effH);
    depth.format = THREE.DepthFormat;
    depth.type = THREE.UnsignedIntType;
    rt.depthTexture = depth;
    rt.texture.name = 'rpp.composer.rt1';

    const composer = new EffectComposer(renderer, rt);
    composer._pixelRatio = pr;
    composer.setSize(w, h);

    const renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(renderPass);
    this.renderPass = renderPass;

    if (q.ssao) {
      const ssao = new SsaoCompositePass(this.camera);
      composer.addPass(ssao);
      this.ssao = ssao;
    }

    if (q.dof) {
      const bokeh = new BokehPass(this.scene, this.camera, {
        focus: 10.0,
        aperture: 0.000085,
        maxblur: 0.0062,
      });
      composer.addPass(bokeh);
      this.bokeh = bokeh;
    }

    if (q.bloom) {
      const tonemap = new ShaderPass(TonemapShader);
      tonemap.uniforms.uExposure.value = qKey === 'ultra' ? 0.88 : 0.92;
      composer.addPass(tonemap);
      this.tonemap = tonemap;

      const bloom = new UnrealBloomPass(new THREE.Vector2(effW, effH), 0.34, 0.65, 0.86);
      composer.addPass(bloom);
      this.bloom = bloom;
    }

    const grade = new ShaderPass(GradeShader);
    composer.addPass(grade);
    this.grade = grade;

    this.composer = composer;
    this.w = w;
    this.h = h;
    this.pr = pr;
    this.effW = effW;
    this.effH = effH;
    this._syncGradeUniforms();
  }

  applyQuality(qKey, w, h, pr) {
    this.qualityKey = qKey;
    const q = QUALITY_PRESETS[qKey];
    this._disposeComposer();
    this.fallbackDirect = false;
    this.w = w;
    this.h = h;
    this.pr = pr;
    if (q.composer) {
      this._buildComposer(qKey, w, h, pr);
    }
  }

  setSize(w, h, pr) {
    this.w = w;
    this.h = h;
    this.pr = pr;
    if (!this.composer) {
      this.effW = Math.max(2, Math.round(w * pr));
      this.effH = Math.max(2, Math.round(h * pr));
      return;
    }
    // keep our pixel ratio in sync, then resize buffers + every pass
    this.composer._pixelRatio = pr;
    this.composer.setSize(w, h);
    this.effW = Math.max(2, Math.round(w * pr));
    this.effH = Math.max(2, Math.round(h * pr));
    this._syncGradeUniforms();
  }

  _syncGradeUniforms() {
    if (!this.grade) return;
    const u = this.grade.uniforms;
    u.uAspect.value = this.w / Math.max(1, this.h);
    u.uGrain.value = this.qualityKey === 'ultra' ? 0.03 : 0.034;
    u.uVignette.value = 0.46;
  }

  setFocus(dist) {
    this.focus = dist;
  }

  /**
   * @param {number} dt seconds
   * @param {number} time seconds
   * @param {{boost:number, speed:number, flash:number, hit:number}} state
   */
  render(dt, time, state) {
    const renderer = this.renderer;
    if (!this.composer || this.fallbackDirect) {
      renderer.setRenderTarget(null);
      renderer.render(this.scene, this.camera);
      return;
    }

    if (this.grade) {
      const u = this.grade.uniforms;
      u.uTime.value = time;
      u.uBoost.value = state.boost || 0;
      u.uSpeed.value = state.speed || 0;
      u.uFlash.value = state.flash || 0;
      u.uHit.value = state.hit || 0;
    }
    if (this.bokeh) {
      const u = this.bokeh.uniforms;
      u.focus.value = this.focus + 1.6;
      u.aperture.value = 0.000085 + 0.00003 * (state.boost || 0);
      u.maxblur.value = 0.0062;
    }
    if (this.bloom) {
      // bloom slightly hotter while boosting
      this.bloom.strength = 0.34 + 0.28 * (state.boost || 0);
    }

    try {
      this.composer.render(dt);
    } catch (err) {
      // last-resort safety: fall back to direct rendering rather than freeze
      console.error('Post pipeline failed, falling back to direct rendering', err);
      this.fallbackDirect = true;
      renderer.setRenderTarget(null);
      renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this._disposeComposer();
  }
}
