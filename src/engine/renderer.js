// WebGL renderer factory + per-quality pixel budgets.

import * as THREE from 'three';
import { QUALITY_PRESETS } from '../core/config.js';

// Cap the total number of shaded pixels on huge displays / HiDPI phones so
// post-processing stays smooth. Ratios get reduced proportionally.
const MAX_PIXELS = {
  low: 1.7e6,
  medium: 2.4e6,
  high: 3.3e6,
  ultra: 4.4e6,
};

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true, // used directly by Low mode; composer modes resolve their own MSAA
    alpha: false,
    stencil: false,
    depth: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.info.autoReset = true;
  renderer.setClearColor(0x0b0908, 1);
  return renderer;
}

/** Effective pixel ratio for a preset at the given CSS viewport size. */
export function computePixelRatio(qualityKey, cssW, cssH) {
  const q = QUALITY_PRESETS[qualityKey] || QUALITY_PRESETS.medium;
  const device = Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  let ratio = Math.min(device, q.pixelRatio);
  const area = Math.max(1, cssW * cssH);
  const max = MAX_PIXELS[qualityKey] || 3e6;
  if (area * ratio * ratio > max) ratio = Math.sqrt(max / area);
  // never drop below 1x unless the raw viewport itself is gigantic
  if (ratio < 1) ratio = Math.max(1, Math.sqrt(max / area));
  return Math.max(0.75, ratio);
}

export function applyRendererQuality(renderer, qualityKey) {
  const q = QUALITY_PRESETS[qualityKey] || QUALITY_PRESETS.medium;
  renderer.shadowMap.enabled = q.shadows > 0;
  renderer.toneMappingExposure = qualityKey === 'low' ? 1.02 : 1.06;
}

export function detectGPUTier() {
  // best-effort hints; the adaptive quality system corrects mistakes live
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'low';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name.toLowerCase();
  } catch {
    return '';
  }
}
