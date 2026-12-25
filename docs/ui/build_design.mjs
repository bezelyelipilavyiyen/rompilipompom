// Generates the FigCraft authoring script for the ROMPILIPOMPOM UI rework.
// Usage: node docs/ui/build_design.mjs <out.json>
// Then:  figcraft-cli run <out.json> --out docs/ui/rompilipompom_ui.figcraft
//        figcraft-cli export docs/ui/rompilipompom_ui.figcraft --out docs/ui/renders

import { writeFileSync } from 'node:fs';

const C = {
  bg0: '#070608', bg1: '#100b0b', panel: '#17100e', panel2: '#201613',
  ink: '#f8f1e6', muted: '#c9b8a4', dim: '#93816f',
  ember: '#ff7a1c', hot: '#ff9c3f', gold: '#ffcb5c', soft: '#ffe6ad',
  teal: '#48e0d0', violet: '#c06bff', danger: '#ff5a45',
  dark: '#1a0d04',
  line: '#ffbc762b', lineStrong: '#ffbc7655', lineSoft: '#ffbc7617',
};

const grad = (stops, from = [0, 0], to = [0, 1]) => ({ type: 'linearGradient', stops, from, to });
const rgrad = (stops) => ({ type: 'radialGradient', stops });

function clean(o) {
  const out = {};
  for (const k in o) if (o[k] !== undefined) out[k] = o[k];
  return out;
}

const shadow = (color, y = 8, blur = 24) => [{ type: 'dropShadow', color, offset: [0, y], radius: blur, spread: 0 }];

function R(x, y, w, h, o = {}) {
  const props = clean({
    cornerRadius: o.radius,
    fills: o.fill !== undefined ? [o.fill] : undefined,
    strokes: o.stroke !== undefined ? [o.stroke] : undefined,
    strokeWeight: o.strokeW,
    strokeAlign: o.strokeW !== undefined ? 'inside' : undefined,
    opacity: o.opacity,
    rotation: o.rotation,
    effects: o.shadow ? shadow(o.shadow[0], o.shadow[1] ?? 8, o.shadow[2] ?? 24) : undefined,
  });
  return { type: 'rectangle', x, y, width: w, height: h, name: o.name, props };
}
function E(x, y, w, h, o = {}) {
  const props = clean({
    fills: o.fill !== undefined ? [o.fill] : undefined,
    strokes: o.stroke !== undefined ? [o.stroke] : undefined,
    strokeWeight: o.strokeW,
    strokeAlign: o.strokeW !== undefined ? 'inside' : undefined,
    opacity: o.opacity,
    effects: o.shadow ? shadow(o.shadow[0], o.shadow[1] ?? 8, o.shadow[2] ?? 24) : undefined,
  });
  return { type: 'ellipse', x, y, width: w, height: h, name: o.name, props };
}
function T(x, y, str, o = {}) {
  const props = clean({
    fontFamily: o.font || 'Inter',
    fontWeight: o.weight ?? 500,
    fontStyle: o.style,
    fontSize: o.size ?? 14,
    letterSpacing: o.track,
    textCase: o.upper ? 'upper' : undefined,
    fills: [o.fill ?? C.ink],
    textAlignHorizontal: o.align,
    opacity: o.opacity,
  });
  return {
    type: 'text', x, y, name: o.name, text: str,
    ...(o.w !== undefined ? { width: o.w } : {}),
    ...(o.h !== undefined ? { height: o.h } : { height: Math.ceil((o.size ?? 14) * 1.5) }),
    props,
  };
}

const D = (x, y, str, size, o = {}) =>
  T(x, y, str, { font: 'Bahnschrift', weight: 700, style: 'Bold Condensed', size, track: '-1%', ...o });
const H = (x, y, str, size, o = {}) =>
  T(x, y, str, { font: 'Bahnschrift', weight: 700, size, track: '12%', upper: true, ...o });
const B = (x, y, str, size, o = {}) =>
  T(x, y, str, { font: 'Inter', weight: 500, size, ...o });

function hazard(x, y, w, h, color, step = 10, skew = -30) {
  const out = [];
  for (let i = 0; i < Math.ceil(w / step); i++) {
    out.push(R(x + i * step, y, Math.max(3, step * 0.45), h, { fill: color, rotation: skew, name: 'stripe' }));
  }
  return out;
}

function logo(x, y, size, o = {}) {
  const lh = size * 0.86;
  return [
    D(x, y, 'ROMPILI', size, { fill: grad(['#fff8e2', '#ffd775', '#ff9a35']), track: '1%', name: 'Logo / ROMPILI' }),
    D(x + size * 0.42, y + lh, 'POMPOM', size, { fill: grad(['#ffe9b6', '#ffbe4d', '#f07a18']), track: '1.5%', name: 'Logo / POMPOM' }),
    D(x + size * 0.42 + size * 3.78, y + lh, '!', size, { fill: C.gold, track: '0%', name: 'Logo / bang' }),
  ];
}

function btnPrimary(x, y, w, h, label, sub, o = {}) {
  const cut = Math.round(h * 0.2);
  return [
    R(x, y, w, h, { fill: grad(['#ffe08a', '#ffb03f', '#f06e12']), radius: 8, stroke: '#ffe9bd', strokeW: 1, shadow: ['#ff7a1c66', 10, 30], name: 'CTA / ' + label }),
    R(x, y, h, h, { fill: '#2a100266', radius: 8, opacity: 0.55, name: 'CTA plate' }),
    R(x + 2, y + 2, 3, h - 4, { fill: '#fff6d9', radius: 2, opacity: 0.6 }),
    E(x + h / 2 - h * 0.23, y + h / 2 - h * 0.23, h * 0.46, h * 0.46, { stroke: '#1a0d04', strokeW: 2, opacity: 0.75 }),
    // play triangle
    { type: 'polygon', x: x + h / 2 - h * 0.09, y: y + h / 2 - h * 0.14, width: h * 0.28, height: h * 0.28, name: 'play', props: { fills: [C.dark] } },
    ...(sub
      ? [
          D(x + h + 14, y + h * 0.16, label, Math.round(h * 0.4), { fill: C.dark, track: '10%', name: 'CTA label' }),
          H(x + h + 16, y + h * 0.6, sub, Math.max(9, Math.round(h * 0.14)), { fill: '#4a2408', track: '28%', name: 'CTA sub' }),
        ]
      : [D(x, y + h * 0.26, label, Math.round(h * 0.42), { fill: C.dark, track: '10%', w, align: 'center', name: 'CTA label' })]),
    D(x + w - 34, y + h * 0.24, '›', Math.round(h * 0.5), { fill: C.dark, opacity: 0.8 }),
  ];
}

function ghostBtn(x, y, w, h, label, icon = 'gear') {
  const cx = x + h / 2, cy = y + h / 2;
  const iconNodes = [];
  if (icon === 'gear') {
    iconNodes.push(E(cx - 7, cy - 7, 14, 14, { stroke: C.soft, strokeW: 2 }));
    iconNodes.push(E(cx - 2.5, cy - 2.5, 5, 5, { fill: C.soft }));
    for (let i = 0; i < 4; i++) iconNodes.push(R(cx - 1.5, cy - 10, 3, 20, { fill: C.soft, rotation: i * 45 }));
  } else if (icon === 'sound') {
    iconNodes.push({ type: 'polygon', x: cx - 9, y: cy - 4, width: 6, height: 8, props: { fills: [C.soft] } });
    iconNodes.push({ type: 'polygon', x: cx - 5, y: cy - 8, width: 8, height: 16, props: { fills: [C.soft] } });
    iconNodes.push(E(cx, cy - 7, 14, 14, { stroke: C.soft, strokeW: 2 }));
    iconNodes.push(E(cx + 2, cy - 3, 8, 6, { stroke: C.soft, strokeW: 2, opacity: 0.6 }));
  } else if (icon === 'cart') {
    iconNodes.push(R(cx - 8, cy - 6, 15, 9, { stroke: C.soft, strokeW: 2, radius: 2 }));
    iconNodes.push(R(cx - 10, cy - 8, 5, 2, { fill: C.soft, rotation: -20 }));
    iconNodes.push(E(cx - 5, cy + 5, 3.5, 3.5, { fill: C.soft }));
    iconNodes.push(E(cx + 3, cy + 5, 3.5, 3.5, { fill: C.soft }));
  }
  return [
    R(x, y, w, h, { fill: grad(['#261a15ee', '#130d0bee']), radius: 8, stroke: C.lineStrong, strokeW: 1, name: 'Ghost / ' + label }),
    R(x, y, h, h, { fill: '#ffffff08', radius: 8, name: 'icon plate' }),
    ...iconNodes,
    H(x + h + 2, y + h * 0.32, label, Math.round(h * 0.29), { fill: C.ink, track: '14%' }),
  ];
}

function statTicket(x, y, w, o = {}) {
  const cells = o.cells || [
    ['BEST SCORE', '124,850', '842 m best run', true],
    ['COINS', '12,480', 'lifetime haul', false],
    ['BEST DISTANCE', '842 M', 'through the harbor', false],
    ['RUNS', '147', 'and counting', false],
  ];
  const cw = w / cells.length;
  const out = [R(x, y, w, 70, { fill: grad(['#17100ee6', '#0c0908e6']), radius: 10, stroke: C.line, strokeW: 1, name: 'Stats ticket', shadow: ['#00000066', 12, 30] })];
  cells.forEach(([cap, val, foot, hero], i) => {
    const cx = x + i * cw;
    if (i > 0) out.push(R(cx, y + 12, 1, 46, { fill: C.line, name: 'divider' }));
    if (hero) out.push(R(x + 2, y + 2, cw - 4, 66, { fill: rgrad(['#ff8a1c26', '#ff8a1c00']), radius: 8, name: 'hero tint' }));
    out.push(H(cx + 16, y + 12, cap, 9.5, { fill: hero ? C.soft : C.dim, track: '20%' }));
    out.push(D(cx + 16, y + 27, val, hero ? 25 : 22, { fill: hero ? C.gold : C.ink, track: '2%' }));
    out.push(B(cx + 16, y + 52, foot, 9.5, { fill: C.dim }));
  });
  return out;
}

function kbd(x, y, ch, w = 22) {
  return [
    R(x, y, w, 22, { fill: '#241813', radius: 5, stroke: C.lineStrong, strokeW: 1, name: 'kbd' }),
    H(x, y + 4, ch, 10.5, { fill: C.ink, track: '0%', w, align: 'center' }),
  ];
}

function keyHints(x, y) {
  const out = [];
  let cx = x;
  const add = (label, keys) => {
    for (const k of keys) {
      const w = k.length > 1 ? 16 + k.length * 6 : 22;
      out.push(...kbd(cx, y, k, w));
      cx += w + 3;
    }
    cx += 2;
    out.push(B(cx, y + 4, label, 11.5, { fill: C.muted }));
    cx += label.length * 6.3 + 16;
  };
  add('lane', ['A', 'D', '◀', '▶']);
  add('jump', ['W', 'SPACE']);
  add('slide', ['S']);
  return out;
}

// ---------------------------------------------------------------- scene art
function sceneBg(w, h, theme = 'sunset', seed = 7) {
  const out = [];
  let s = seed;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const PAL = {
    sunset: { top: '#1a1119', mid: '#6b2c1c', hor: '#ff8f45', road: '#120d0d', sun: '#ffb466', rim: '#ffb25a', cool: '#5ea8ff' },
    market: { top: '#0d0a20', mid: '#33124a', hor: '#ff3f9e', road: '#0f0b17', sun: '#ff5ac8', rim: '#ff6ad0', cool: '#52e8ff' },
    pier: { top: '#060e18', mid: '#0c2a3a', hor: '#3fd2d8', road: '#081014', sun: '#66f0ff', rim: '#58e6ff', cool: '#3fd2d8' },
    tunnel: { top: '#0c0806', mid: '#3a1a08', hor: '#ff9c3a', road: '#100b08', sun: '#ffb03a', rim: '#ff9a3c', cool: '#ffcf7a' },
    hud: { top: '#161018', mid: '#4d2418', hor: '#d97a3c', road: '#100c0c', sun: '#ffab5c', rim: '#ffa64e', cool: '#5ea8ff' },
  };
  const p = PAL[theme] || PAL.sunset;
  out.push(R(0, 0, w, h, { fill: grad([p.top, p.mid, p.hor], [0, 0], [0, 0.62]), name: 'sky' }));
  out.push(R(0, h * 0.62, w, h * 0.38, { fill: grad([p.road, '#070506'], [0, 0], [0, 1]), name: 'ground' }));
  // sun glow
  const sx = w * 0.72, sy = h * (theme === 'hud' ? 0.5 : 0.5);
  out.push(E(sx - h * 0.34, sy - h * 0.34, h * 0.68, h * 0.68, { fill: rgrad([p.sun + 'cc', p.sun + '22', p.sun + '00']), name: 'sun glow' }));
  out.push(E(sx - h * 0.075, sy - h * 0.075, h * 0.15, h * 0.15, { fill: rgrad([p.sun, p.sun + 'cc']), name: 'sun' }));
  // skyline
  for (let i = 0; i < 28; i++) {
    const bw = 24 + rnd() * 64;
    const bh = 50 + rnd() * 190;
    const bx = i * (w / 25) - 20 + rnd() * 20;
    const by = h * 0.62 - bh;
    out.push(R(bx, by, bw, bh, { fill: '#0e0a0e', opacity: 0.9 }));
    for (let k = 0; k < 5; k++) {
      if (rnd() < 0.55) out.push(R(bx + 5 + rnd() * (bw - 14), by + 8 + rnd() * (bh - 24), 4, 6, { fill: rnd() < 0.5 ? p.rim : p.cool, opacity: 0.55 + rnd() * 0.4 }));
    }
  }
  // horizon haze
  out.push(R(0, h * 0.56, w, h * 0.1, { fill: grad([p.hor + '00', p.hor + '55', p.hor + '00'], [0, 0], [0, 1]), name: 'haze' }));
  // road perspective
  const roadTop = h * 0.62, roadBot = h;
  const cx = w * 0.62;
  out.push({ type: 'polygon', x: cx - 60, y: roadTop, width: 120, height: roadBot - roadTop, name: 'road', props: { fills: [p.road] } });
  out.push({ type: 'polygon', x: cx - 150, y: roadTop, width: 300, height: roadBot - roadTop, name: 'road wide', props: { fills: [p.road], strokes: [p.rim + '33'], strokeWeight: 1 } });
  // lane dashes
  for (let i = 0; i < 9; i++) {
    const t = i / 9;
    const yy = roadTop + (roadBot - roadTop) * (t * t * 0.9 + 0.05);
    const ww = 2 + t * 5;
    const hh = 6 + t * 26;
    out.push(R(cx - 40 - t * 70, yy, ww + 1, hh, { fill: '#ffd58a', opacity: 0.35 + t * 0.25, rotation: 4 }));
    out.push(R(cx + 40 + t * 70, yy, ww + 1, hh, { fill: '#ffd58a', opacity: 0.35 + t * 0.25, rotation: -4 }));
  }
  // rain streaks
  for (let i = 0; i < 34; i++) {
    const rx = rnd() * w, ry = rnd() * h * 0.85;
    out.push(R(rx, ry, 1.2, 18 + rnd() * 22, { fill: '#cfe0ef', opacity: 0.1 + rnd() * 0.12, rotation: 8 }));
  }
  // neon signage dots
  for (let i = 0; i < 10; i++) {
    const nx = rnd() * w, ny = h * (0.46 + rnd() * 0.12);
    const col = rnd() < 0.5 ? p.rim : p.cool;
    out.push(E(nx - 18, ny - 18, 36, 36, { fill: rgrad([col + '88', col + '00']), opacity: 0.8 }));
  }
  return out;
}

// runner silhouette on a hover turntable
function showcaseFigure(cx, baseY, scale = 1, theme = 'sunset') {
  const pal = { sunset: ['#ffb25a', '#5ea8ff', '#ff8a2a'], market: ['#ff6ad0', '#52e8ff', '#ff3f9e'], pier: ['#58e6ff', '#3fd2d8', '#48e0d0'], hud: ['#ffa64e', '#5ea8ff', '#ff8a2a'], tunnel: ['#ffb03a', '#ffcf7a', '#ff7a1c'] }[theme] || ['#ffb25a', '#5ea8ff', '#ff8a2a'];
  const s = scale;
  const out = [];
  // glow behind
  out.push(E(cx - 190 * s, baseY - 330 * s, 380 * s, 380 * s, { fill: rgrad([pal[0] + '3a', pal[0] + '00']), name: 'hero glow' }));
  // pedestal rings
  out.push(E(cx - 160 * s, baseY - 26 * s, 320 * s, 56 * s, { fill: rgrad([pal[2] + '66', pal[2] + '00']), name: 'stage underglow' }));
  out.push(E(cx - 124 * s, baseY - 30 * s, 248 * s, 56 * s, { fill: grad(['#241813', '#0d0908']), stroke: pal[0] + 'aa', strokeW: Math.max(1, 2 * s), name: 'pedestal top' }));
  out.push(E(cx - 100 * s, baseY - 18 * s, 200 * s, 34 * s, { stroke: pal[2] + 'cc', strokeW: Math.max(1, 2.5 * s), name: 'pedestal ring inner', opacity: 0.9 }));
  out.push(E(cx - 112 * s, baseY + 12 * s, 224 * s, 26 * s, { fill: pal[2] + '55', name: 'pedestal rim glow' }));
  // runner: stylized shark-hoodie kid
  const u = s;
  // legs
  out.push(R(cx - 42 * u, baseY - 92 * u, 36 * u, 88 * u, { fill: grad(['#2b3038', '#10131a']), radius: 14 * u, rotation: 6, name: 'leg L' }));
  out.push(R(cx + 6 * u, baseY - 92 * u, 36 * u, 88 * u, { fill: grad(['#2b3038', '#10131a']), radius: 14 * u, rotation: -6, name: 'leg R' }));
  // sneakers
  out.push(R(cx - 58 * u, baseY - 22 * u, 58 * u, 24 * u, { fill: '#f4efe4', radius: 10 * u, stroke: pal[0], strokeW: 2, name: 'sneaker L' }));
  out.push(R(cx + 4 * u, baseY - 22 * u, 58 * u, 24 * u, { fill: '#f4efe4', radius: 10 * u, stroke: pal[0], strokeW: 2, name: 'sneaker R' }));
  // hoodie body
  out.push(R(cx - 62 * u, baseY - 232 * u, 122 * u, 150 * u, { fill: grad(['#3a2a22', '#1c1310'], [0, 0], [1, 1]), radius: 34 * u, stroke: pal[0] + '88', strokeW: 2, name: 'hoodie' }));
  // hoodie crest
  out.push(E(cx - 20 * u, baseY - 186 * u, 40 * u, 40 * u, { fill: rgrad(['#ffd071', '#f07a18']), name: 'crest' }));
  out.push(D(cx - 11 * u, baseY - 178 * u, 'R', 26 * u, { fill: C.dark }));
  // arms
  out.push(R(cx - 78 * u, baseY - 222 * u, 28 * u, 118 * u, { fill: grad(['#33241d', '#17100d']), radius: 14 * u, rotation: 10, name: 'arm L' }));
  out.push(R(cx + 50 * u, baseY - 222 * u, 28 * u, 118 * u, { fill: grad(['#33241d', '#17100d']), radius: 14 * u, rotation: -14, name: 'arm R' }));
  // head + shark hood
  out.push(R(cx - 42 * u, baseY - 296 * u, 84 * u, 78 * u, { fill: grad(['#4a352a', '#241813'], [0, 0], [1, 1]), radius: 30 * u, stroke: pal[0] + '99', strokeW: 2, name: 'shark hood' }));
  // fins
  out.push({ type: 'polygon', x: cx - 14 * u, y: baseY - 330 * u, width: 28 * u, height: 38 * u, name: 'fin', props: { fills: [grad(['#ffcf7a', '#e8751a'])] } });
  // face shadow
  out.push(E(cx - 25 * u, baseY - 274 * u, 50 * u, 40 * u, { fill: rgrad(['#1b110e', '#2c1c16']), name: 'face' }));
  // eyes glint
  out.push(E(cx - 12 * u, baseY - 262 * u, 5 * u, 5 * u, { fill: '#fff3d0' }));
  out.push(E(cx + 8 * u, baseY - 262 * u, 5 * u, 5 * u, { fill: '#fff3d0' }));
  // teeth
  out.push(R(cx - 16 * u, baseY - 242 * u, 32 * u, 5 * u, { fill: '#f8f1e6', radius: 2 }));
  // rim light
  out.push(R(cx + 42 * u, baseY - 300 * u, 5 * u, 260 * u, { fill: pal[0] + '55', radius: 3, name: 'rim warm' }));
  out.push(R(cx - 76 * u, baseY - 250 * u, 5 * u, 200 * u, { fill: pal[1] + '44', radius: 3, name: 'rim cool' }));
  return out;
}

// ---------------------------------------------------------------- drag hint
function dragHint(x, y, w = 132) {
  return [
    R(x, y, w, 30, { fill: '#0c0908cc', radius: 99, stroke: C.line, strokeW: 1, name: 'drag hint' }),
    E(x + 11, y + 9, 12, 12, { stroke: C.soft, strokeW: 1.6 }),
    E(x + 15, y + 7, 4, 4, { fill: C.gold }),
    H(x + 30, y + 9, 'DRAG TO SPIN', 9.5, { fill: C.soft, track: '16%' }),
  ];
}

// ================================================================== frames
const frames = [];
const addFrame = (name, x, y, w, h, children, bg) => frames.push({ name, x, y, w, h, children, bg });

// ---------- 1. Menu desktop 1440×900
{
  const w = 1440, h = 900;
  const nodes = [];
  nodes.push(...sceneBg(w, h, 'sunset', 11));
  // showcase figure on the right third
  nodes.push(...showcaseFigure(1030, 690, 1.3, 'sunset'));
  // dark scrim from left
  nodes.push(R(0, 0, w, h, { fill: grad(['#080606e6', '#080606a8', '#08060610', '#08060600'], [0, 0], [1, 0]), name: 'scrim left' }));
  nodes.push(R(0, 0, w, h, { fill: grad(['#08060655', '#08060600', '#08060600', '#080606aa'], [0, 0], [0, 1]), name: 'scrim v' }));
  const L = 86;
  // kicker row
  nodes.push(...hazard(L, 74, 46, 4, C.hot, 9));
  nodes.push(H(L + 58, 67, 'ENDLESS RUN  ·  HARBOR CITY  ·  NIGHT', 12, { fill: C.hot, track: '30%' }));
  // logo
  nodes.push(...logo(L - 4, 100, 112));
  // tagline
  nodes.push(B(L + 2, 330, 'The city never stops. Neither does he.', 16, { fill: C.ink, weight: 500 }));
  nodes.push(B(L + 2, 354, 'Run, slide, grab coins — and let the roar out.', 16, { fill: C.soft }));
  // CTA
  nodes.push(...btnPrimary(L, 416, 372, 78, 'PLAY', 'RUN, ROMPI!'));
  // ghost row
  nodes.push(...ghostBtn(L, 514, 176, 46, 'SETTINGS', 'gear'));
  nodes.push(...ghostBtn(L + 188, 514, 180, 46, 'SOUND ON', 'sound'));
  // stats ticket
  nodes.push(...statTicket(L - 2, 596, 566));
  // key hints
  nodes.push(...keyHints(L, 700));
  // bottom credit
  nodes.push(H(L, 760, '◆  10 LUCKY STARS IGNITE THE ROAR', 10, { fill: C.dim, track: '26%' }));
  // top right shop button (live overlay)
  nodes.push(R(w - 14 - 124, 14, 124, 42, { fill: grad(['#ffd26a', '#f07818']), radius: 10, stroke: C.lineStrong, strokeW: 1, shadow: ['#ff7a1c55', 6, 18], name: 'Shop button' }));
  nodes.push(...ghostIconLocal(w - 14 - 124 + 16, 27, 'cart', '#1a0e06'));
  nodes.push(H(w - 14 - 124 + 46, 27, 'SHOP', 15, { fill: C.dark, track: '14%' }));
  // drag hint
  nodes.push(...dragHint(1030 - 68, 800));
  addFrame('01 Menu — Desktop', 0, 0, w, h, nodes);
}

function ghostIconLocal(x, y, icon, color) {
  if (icon === 'cart') {
    return [
      R(x, y + 2, 16, 10, { stroke: color, strokeW: 2, radius: 2 }),
      R(x - 2, y, 6, 2, { fill: color, rotation: -20 }),
      E(x + 2, y + 14, 4, 4, { fill: color }),
      E(x + 11, y + 14, 4, 4, { fill: color }),
    ];
  }
  return [];
}

// ---------- 2. Menu mobile 390×844
{
  const w = 390, h = 844;
  const nodes = [];
  nodes.push(...sceneBg(w, h, 'sunset', 23));
  nodes.push(...showcaseFigure(212, 440, 1.0, 'sunset'));
  nodes.push(R(0, 0, w, h, { fill: grad(['#070506cc', '#07050610', '#0b0809e6', '#0b0809fa'], [0, 0], [0, 1]), name: 'scrim mobile' }));
  // top-left rotate hint (2 lines, clear of the shop button)
  nodes.push(R(12, 12, 228, 48, { fill: '#0c0908d9', radius: 12, stroke: C.line, strokeW: 1, name: 'rotate hint' }));
  nodes.push(R(20, 24, 12, 22, { stroke: C.soft, strokeW: 1.8, radius: 3 }));
  nodes.push(R(27, 21, 2, 4, { fill: C.gold }));
  nodes.push(B(40, 20, 'Turn your phone sideways', 10.5, { fill: C.soft, weight: 600 }));
  nodes.push(B(40, 35, 'for a wider view', 10.5, { fill: C.muted }));
  // top-right shop button
  nodes.push(R(w - 14 - 98, 14, 98, 38, { fill: grad(['#ffd26a', '#f07818']), radius: 10, shadow: ['#ff7a1c55', 6, 16], name: 'Shop button' }));
  nodes.push(...ghostIconLocal(w - 14 - 98 + 14, 26, 'cart', '#1a0e06'));
  nodes.push(H(w - 14 - 98 + 40, 25, 'SHOP', 13.5, { fill: C.dark, track: '13%' }));
  // bottom sheet content
  const L = 22;
  nodes.push(...hazard(L, 466, 36, 3, C.hot, 8));
  nodes.push(H(L + 46, 460, 'ENDLESS RUN · HARBOR CITY', 9.5, { fill: C.hot, track: '24%' }));
  nodes.push(...logo(L - 2, 482, 58));
  nodes.push(B(L, 606, 'Run, slide, grab coins — let the roar out.', 12.5, { fill: C.muted }));
  nodes.push(...btnPrimary(L, 634, w - 44, 68, 'PLAY', 'RUN, ROMPI!'));
  nodes.push(...ghostBtn(L, 714, (w - 44 - 10) / 2, 44, 'SETTINGS', 'gear'));
  nodes.push(...ghostBtn(L + (w - 44 - 10) / 2 + 10, 714, (w - 44 - 10) / 2, 44, 'SOUND ON', 'sound'));
  // stats 2x2 compact
  const cw = (w - 44 - 1) / 2;
  const cells = [['BEST SCORE', '124,850', true], ['COINS', '12,480', false], ['BEST DISTANCE', '842 M', false], ['RUNS', '147', false]];
  const sx = L, sy = 770;
  nodes.push(R(sx, sy, w - 44, 56, { fill: '#100b0ae6', radius: 10, stroke: C.line, strokeW: 1 }));
  nodes.push(R(sx + cw, sy, 1, 56, { fill: C.line }));
  nodes.push(R(sx, sy + 28, w - 44, 1, { fill: C.line }));
  cells.forEach(([cap, val, hero], i) => {
    const x = sx + (i % 2) * cw + 12, y = sy + (i < 2 ? 6 : 34);
    nodes.push(H(x, y, cap, 7.5, { fill: C.dim, track: '18%' }));
    nodes.push(D(x + 86, y - 4, val, 17, { fill: hero ? C.gold : C.ink }));
  });
  addFrame('02 Menu — Mobile', 1520, 0, w, h, nodes);
}

// ---------- components sheet (1000×960)
{
  const w = 1000, h = 960;
  const nodes = [];
  nodes.push(R(0, 0, w, h, { fill: grad(['#0e0a0b', '#070506']), name: 'bg' }));
  nodes.push(H(40, 34, 'ROMPILIPOMPOM · UI KIT', 11, { fill: C.hot, track: '30%' }));
  nodes.push(D(40, 54, 'Harbor Ember — components', 36, { fill: C.ink }));

  // boost banner
  nodes.push(H(40, 124, 'BOOST BANNER', 9.5, { fill: C.dim, track: '24%' }));
  nodes.push(E(40, 150, 430, 150, { fill: rgrad(['#ff8a1c33', '#ff8a1c00']) }));
  nodes.push(D(56, 174, 'ROMPILIPOMPOM!', 56, { fill: grad(['#fff7dd', '#ffd37a', '#ff8a2a']), track: '1%', name: 'boost word' }));
  nodes.push(D(60, 238, 'ROMPILIPOMPOM!', 56, { fill: '#ff3d2e', opacity: 0.35, track: '1%' }));
  nodes.push(H(60, 262, 'SPEED ×1.5  ·  ALL LANES', 12, { fill: C.soft, track: '44%' }));

  // close call
  nodes.push(H(540, 124, 'CLOSE CALL', 9.5, { fill: C.dim, track: '24%' }));
  nodes.push(E(532, 150, 380, 150, { fill: rgrad(['#ffcb5c2e', '#ffcb5c00']) }));
  nodes.push(...hazard(548, 178, 34, 4, C.gold, 8));
  nodes.push(D(590, 164, 'CLOSE CALL', 46, { fill: grad(['#fff7dd', '#ffcf6a', '#ff9a2e']), track: '2%' }));
  nodes.push(R(806, 174, 74, 34, { fill: '#ffcb5c22', radius: 99, stroke: C.lineStrong, strokeW: 1 }));
  nodes.push(D(818, 180, '+60', 22, { fill: C.gold }));
  nodes.push(H(592, 224, 'GRAZE BONUS  ·  COMBO +1', 10, { fill: C.soft, track: '30%' }));

  // district banner
  nodes.push(H(40, 336, 'DISTRICT BANNER', 9.5, { fill: C.dim, track: '24%' }));
  nodes.push(R(40, 360, 920, 158, { fill: grad(['#120c18f0', '#1e1030f0']), radius: 14, stroke: '#c06bff66', strokeW: 1, name: 'district banner' }));
  nodes.push(E(250, 372, 500, 136, { fill: rgrad(['#ff3f9e33', '#ff3f9e00']) }));
  nodes.push(H(40, 384, 'NOW ENTERING', 11, { fill: C.soft, track: '42%', w: 920, align: 'center' }));
  nodes.push(D(0, 408, 'NEON MARKET', 54, { fill: grad(['#fff0f8', '#ff8fd6', '#c06bff']), track: '4%', w: 1000, align: 'center' }));
  nodes.push(B(0, 476, 'Lanterns, neon and midnight bites', 13, { fill: '#e2c9ea', w: 1000, align: 'center' }));
  nodes.push(R(200, 470, 120, 1, { fill: '#c06bff66' }));
  nodes.push(R(680, 470, 120, 1, { fill: '#c06bff66' }));

  // rotate hint + shop button
  nodes.push(H(40, 556, 'ROTATE HINT / SHOP BUTTON', 9.5, { fill: C.dim, track: '24%' }));
  nodes.push(R(40, 580, 246, 52, { fill: '#0c0908e6', radius: 12, stroke: C.line, strokeW: 1 }));
  nodes.push(R(50, 594, 12, 22, { stroke: C.soft, strokeW: 1.8, radius: 3 }));
  nodes.push(R(57, 591, 2, 4, { fill: C.gold }));
  nodes.push(B(72, 590, 'Turn your phone sideways', 11, { fill: C.soft, weight: 600 }));
  nodes.push(B(72, 606, 'for a wider view', 11, { fill: C.muted }));
  nodes.push(R(304, 586, 118, 40, { fill: grad(['#ffd26a', '#f07818']), radius: 10, shadow: ['#ff7a1c55', 6, 16] }));
  nodes.push(...ghostIconLocal(318, 599, 'cart', '#1a0e06'));
  nodes.push(H(348, 598, 'SHOP', 14, { fill: C.dark, track: '14%' }));

  // roar meter states
  nodes.push(H(500, 556, 'ROAR METER STATES', 9.5, { fill: C.dim, track: '24%' }));
  const meter = (x, y, on, active, full, label, count) => {
    const o = [];
    o.push(R(x, y, 150, 62, { fill: grad(active ? ['#5a2808e6', '#281004e6'] : ['#18100de6', '#0a0706e6']), radius: 12, stroke: active ? '#ffc964' : full ? '#ffcd6e' : C.line, strokeW: 1, shadow: active || full ? ['#ff8a1c66', 0, 22] : undefined }));
    for (let i = 0; i < 10; i++) {
      o.push(R(x + 12 + i * 12.8, y + 10, 8, 7, { fill: i < on ? grad(['#ffe392', '#ff9a2e']) : '#ffd29624', radius: 1.5, rotation: -14 }));
    }
    o.push(H(x + 12, y + 24, label, 9, { fill: active ? '#fff3d0' : C.muted, track: '22%' }));
    o.push(H(x + 12, y + 24, count, 9, { fill: active ? '#fff3d0' : C.soft, track: '10%', w: 126, align: 'right' }));
    o.push(R(x + 12, y + 42, 126, 4, { fill: '#ffd2961a', radius: 99 }));
    if (active) o.push(R(x + 12, y + 42, 84, 4, { fill: grad(['#ff7a1c', '#ffe08a'], [0, 0], [1, 0]), radius: 99 }));
    return o;
  };
  nodes.push(...meter(500, 580, 0, false, false, 'ROAR', '0/10'));
  nodes.push(...meter(664, 580, 6, false, false, 'ROAR', '6/10'));
  nodes.push(...meter(828, 580, 10, false, true, 'ROAR READY', '10/10'));
  nodes.push(...meter(500, 654, 10, true, false, 'ROARING', '4.2s'));
  nodes.push(...meter(664, 654, 10, false, false, 'ROAR', '3/10'));

  // combo tiers
  nodes.push(H(40, 668, 'COMBO TIERS', 9.5, { fill: C.dim, track: '24%' }));
  const combo = (x, label, count, col, border, glow) => [
    R(x, 692, 172, 40, { fill: grad(['#18100de6', '#0a0706e6']), radius: 99, stroke: border, strokeW: 1, shadow: glow ? [glow, 0, 18] : undefined }),
    H(x + 18, 703, label, 15, { fill: col, track: '16%' }),
    D(x + 86, 700, count, 20, { fill: '#fff3d6', w: 72, align: 'right' }),
  ];
  nodes.push(...combo(40, 'COMBO', '×8', '#ffe08a', C.lineStrong, null));
  nodes.push(...combo(40, 'POMPA', '×16', '#ffb3d1', '#ff96be99', '#ff6eaa44'));
  nodes.push(...combo(40, 'AMONGA', '×32', '#c9f6ff', '#96ebffa6', '#78dcff44'));
  nodes.push(...combo(40, 'KONGALALA', '×64', '#ffe9b0', '#ffc46ee6', '#ff8c2844'));
  // (stacked vertically, adjust layout)
  nodes.push(...combo(224, 'COMBO', '×8', '#ffe08a', C.lineStrong, null));
  nodes.push(...combo(224, 'POMPA', '×16', '#ffb3d1', '#ff96be99', null));

  // buttons
  nodes.push(H(40, 768, 'BUTTONS', 9.5, { fill: C.dim, track: '24%' }));
  nodes.push(...btnPrimary(40, 792, 320, 66, 'PLAY', 'RUN, ROMPI!'));
  nodes.push(...btnPrimary(380, 795, 200, 44, 'RESUME', null));
  nodes.push(...ghostBtn(600, 794, 150, 44, 'SETTINGS', 'gear'));
  nodes.push(...ghostBtn(760, 794, 150, 44, 'SOUND ON', 'sound'));
  nodes.push(R(600, 852, 150, 44, { fill: '#2a1210cc', radius: 8, stroke: '#ff645066', strokeW: 1 }));
  nodes.push(H(600, 866, 'QUIT TO MENU', 11, { fill: '#ffb4a6', track: '14%', w: 150, align: 'center' }));
  nodes.push(R(760, 852, 150, 44, { fill: grad(['#ffe08a', '#f06e12']), radius: 8 }));
  nodes.push(H(760, 866, 'RUN AGAIN', 12, { fill: C.dark, track: '14%', w: 150, align: 'center' }));

  addFrame('03 Components', 2000, 0, w, h, nodes);
}

// ---------- 4. HUD desktop 1440×900
{
  const w = 1440, h = 900;
  const nodes = [];
  nodes.push(...sceneBg(w, h, 'hud', 5));
  nodes.push(...showcaseFigure(720, 790, 1.25, 'hud'));
  // top-left score
  nodes.push(H(26, 24, 'SCORE', 11, { fill: C.soft, track: '32%' }));
  nodes.push(D(24, 40, '128,450', 52, { fill: '#fff6e4', track: '2%' }));
  nodes.push(D(28, 102, '842', 16, { fill: C.muted }));
  nodes.push(H(58, 104, 'M', 11, { fill: C.hot, track: '14%' }));
  nodes.push(R(26, 128, 148, 24, { fill: '#140e0ccc', radius: 99, stroke: '#c06bff55', strokeW: 1 }));
  nodes.push(E(36, 135, 9, 9, { fill: C.violet }));
  nodes.push(H(52, 134, 'NEON MARKET', 9.5, { fill: '#e9c9ff', track: '18%' }));

  // top center roar meter
  const mx = w / 2 - 128, my = 18;
  nodes.push(R(mx, my, 256, 68, { fill: grad(['#18100de6', '#0a0706e6']), radius: 14, stroke: C.line, strokeW: 1, shadow: ['#00000066', 10, 24] }));
  for (let i = 0; i < 10; i++) nodes.push(R(mx + 18 + i * 22.4, my + 12, 15, 8, { fill: i < 6 ? grad(['#ffe392', '#ff9a2e']) : '#ffd29626', radius: 2, rotation: -14 }));
  nodes.push(H(mx + 18, my + 28, 'ROAR', 11, { fill: C.muted, track: '24%' }));
  nodes.push(H(mx + 18, my + 28, '6/10', 11, { fill: C.soft, track: '12%', w: 220, align: 'right' }));
  nodes.push(R(mx + 18, my + 50, 220, 4, { fill: '#ffd2961a', radius: 99 }));

  // top right coins + pause
  nodes.push(R(w - 26 - 170, 24, 126, 44, { fill: grad(['#18100de6', '#0a0706e6']), radius: 99, stroke: C.line, strokeW: 1 }));
  nodes.push(E(w - 26 - 156, 33, 26, 26, { fill: rgrad(['#fff6cf', '#ffd35e', '#f0932a', '#9a4c0c']), stroke: '#ffecb0', strokeW: 1 }));
  nodes.push(D(w - 26 - 156 + 8, 37, 'R', 13, { fill: '#6e3206' }));
  nodes.push(D(w - 26 - 122, 33, '128', 22, { fill: C.gold }));
  nodes.push(E(w - 26 - 44, 24, 44, 44, { fill: grad(['#18100de6', '#0a0706e6']), stroke: C.line, strokeW: 1 }));
  nodes.push(R(w - 26 - 30, 36, 5, 20, { fill: C.ink, radius: 1.5 }));
  nodes.push(R(w - 26 - 19, 36, 5, 20, { fill: C.ink, radius: 1.5 }));

  // combo readout
  nodes.push(R(w / 2 - 92, 96, 184, 38, { fill: grad(['#18100de6', '#0a0706e6']), radius: 99, stroke: '#ff96be99', strokeW: 1, shadow: ['#ff6eaa33', 0, 16] }));
  nodes.push(H(w / 2 - 74, 106, 'POMPA', 16, { fill: '#ffb3d1', track: '16%' }));
  nodes.push(D(w / 2 + 6, 104, '×18', 21, { fill: '#fff3d6' }));

  // close call popup
  nodes.push(E(w / 2 - 190, 236, 380, 160, { fill: rgrad(['#ffcb5c2b', '#ffcb5c00']) }));
  nodes.push(...hazard(w / 2 - 178, 270, 34, 4, C.gold, 8));
  nodes.push(D(w / 2 - 136, 252, 'CLOSE CALL', 46, { fill: grad(['#fff7dd', '#ffcf6a', '#ff9a2e']), track: '2%' }));
  nodes.push(R(w / 2 + 104, 262, 76, 34, { fill: '#ffcb5c22', radius: 99, stroke: C.lineStrong, strokeW: 1 }));
  nodes.push(D(w / 2 + 118, 268, '+60', 22, { fill: C.gold }));
  nodes.push(H(w / 2 - 134, 312, 'GRAZE BONUS  ·  COMBO +1', 10, { fill: C.soft, track: '30%' }));

  // key hint strip bottom-left
  nodes.push(...keyHints(26, h - 46));

  addFrame('04 HUD — Desktop', 0, 1000, w, h, nodes);
}

// ---------- 5. HUD mobile 390×844
{
  const w = 390, h = 844;
  const nodes = [];
  nodes.push(...sceneBg(w, h, 'hud', 9));
  nodes.push(...showcaseFigure(196, 760, 1.15, 'hud'));
  // top row score / coins / pause
  nodes.push(H(14, 14, 'SCORE', 9, { fill: C.soft, track: '28%' }));
  nodes.push(D(12, 28, '128,450', 32, { fill: '#fff6e4' }));
  nodes.push(D(14, 64, '842', 13, { fill: C.muted }));
  nodes.push(H(36, 66, 'M', 9, { fill: C.hot }));
  nodes.push(R(w - 14 - 104, 14, 60, 38, { fill: '#140e0ce6', radius: 99, stroke: C.line, strokeW: 1 }));
  nodes.push(E(w - 14 - 96, 22, 22, 22, { fill: rgrad(['#fff6cf', '#ffd35e', '#f0932a', '#9a4c0c']) }));
  nodes.push(D(w - 14 - 96 + 7, 25, 'R', 11, { fill: '#6e3206' }));
  nodes.push(D(w - 14 - 68, 21, '128', 18, { fill: C.gold }));
  nodes.push(E(w - 14 - 38, 14, 38, 38, { fill: '#140e0ce6', stroke: C.line, strokeW: 1 }));
  nodes.push(R(w - 14 - 26, 24, 4, 18, { fill: C.ink, radius: 1.2 }));
  nodes.push(R(w - 14 - 17, 24, 4, 18, { fill: C.ink, radius: 1.2 }));
  // roar meter full width row
  const mx = 14, my = 92, mw = w - 28;
  nodes.push(R(mx, my, mw, 46, { fill: grad(['#18100de6', '#0a0706e6']), radius: 10, stroke: C.line, strokeW: 1 }));
  for (let i = 0; i < 10; i++) nodes.push(R(mx + 12 + i * ((mw - 24) / 10), my + 8, (mw - 24) / 10 - 4, 6, { fill: i < 6 ? grad(['#ffe392', '#ff9a2e']) : '#ffd29626', radius: 2, rotation: -14 }));
  nodes.push(H(mx + 12, my + 20, 'ROAR', 8.5, { fill: C.muted, track: '22%' }));
  nodes.push(H(mx + 12, my + 20, '6/10', 8.5, { fill: C.soft, track: '10%', w: mw - 24, align: 'right' }));
  nodes.push(R(mx + 12, my + 36, mw - 24, 3, { fill: '#ffd2961a', radius: 99 }));
  // district pill
  nodes.push(R(14, 66, 128, 20, { fill: '#140e0ccc', radius: 99, stroke: '#ff8a2a66', strokeW: 1 }));
  nodes.push(E(22, 72, 8, 8, { fill: C.hot }));
  nodes.push(H(36, 71, 'HARBOR SUNSET', 8, { fill: C.soft, track: '14%' }));
  // combo
  nodes.push(R(w / 2 - 78, 148, 156, 34, { fill: grad(['#18100de6', '#0a0706e6']), radius: 99, stroke: '#ff96be99', strokeW: 1 }));
  nodes.push(H(w / 2 - 62, 157, 'POMPA', 13.5, { fill: '#ffb3d1', track: '16%' }));
  nodes.push(D(w / 2 + 4, 155, '×18', 18, { fill: '#fff3d6' }));
  // close call
  nodes.push(D(w / 2 - 126, 318, 'CLOSE CALL', 40, { fill: grad(['#fff7dd', '#ffcf6a', '#ff9a2e']), track: '2%' }));
  nodes.push(R(w / 2 + 98, 326, 62, 28, { fill: '#ffcb5c22', radius: 99, stroke: C.lineStrong, strokeW: 1 }));
  nodes.push(D(w / 2 + 110, 331, '+60', 18, { fill: C.gold }));
  // touch controls
  const cy = h - 84;
  const tc = (x, y, r, label, accent) => [
    E(x - r, y - r, r * 2, r * 2, { fill: rgrad(['#3a281ecc', '#120c0acc']), stroke: accent, strokeW: 1.5, shadow: ['#00000066', 8, 22] }),
    ...(label === 'left' ? [R(x - 4, y - 8, 4, 16, { fill: '#fff2dc', rotation: 40 }), R(x - 4, y - 8, 4, 16, { fill: '#fff2dc', rotation: -40 })] : []),
    ...(label === 'right' ? [R(x - 4, y - 8, 4, 16, { fill: '#fff2dc', rotation: -40 }), R(x - 4, y - 8, 4, 16, { fill: '#fff2dc', rotation: 40 })] : []),
    ...(label === 'up' ? [R(x - 8, y - 4, 16, 4, { fill: C.soft, rotation: 45 }), R(x - 8, y - 4, 16, 4, { fill: C.soft, rotation: -45 })] : []),
    ...(label === 'down' ? [R(x - 8, y - 4, 16, 4, { fill: '#cfe9ff', rotation: -45 }), R(x - 8, y - 4, 16, 4, { fill: '#cfe9ff', rotation: 45 })] : []),
  ];
  nodes.push(...tc(54, cy, 34, 'left', C.lineStrong));
  nodes.push(...tc(134, cy, 34, 'right', C.lineStrong));
  nodes.push(...tc(w - 134, cy, 34, 'down', '#96d2ff66'));
  nodes.push(...tc(w - 54, cy, 40, 'up', '#ffcd7855'));

  addFrame('05 HUD — Mobile', 1520, 1000, w, h, nodes);
}

// ---------- 6. Shop 900×760
{
  const w = 900, h = 760;
  const nodes = [];
  nodes.push(R(0, 0, w, h, { fill: grad(['#0d090b', '#060506']), name: 'bg' }));
  nodes.push(E(220, 120, 460, 460, { fill: rgrad(['#ff8a1c1c', '#ff8a1c00']) }));
  // panel
  const px = 150, py = 40, pw = 600, ph = 680;
  nodes.push(R(px, py, pw, ph, { fill: grad(['#1b1310', '#0f0b0a']), radius: 18, stroke: C.line, strokeW: 1, shadow: ['#000000aa', 24, 70] }));
  nodes.push(R(px + 24, py, pw - 48, 2, { fill: grad(['#ff7a1c00', '#ff9a3c', '#ffcb5c', '#ff7a1c00'], [0, 0], [1, 0]) }));
  nodes.push(H(px + 28, py + 26, 'CUSTOMIZE', 10, { fill: C.hot, track: '34%' }));
  nodes.push(D(px + 26, py + 44, 'HARBOR SHOP', 38, { fill: grad(['#fff4d6', '#ffcb5c', '#ff8a2a']) }));
  nodes.push(R(px + pw - 28 - 132, py + 44, 132, 38, { fill: '#0e0a09', radius: 99, stroke: C.line, strokeW: 1 }));
  nodes.push(E(px + pw - 28 - 120, py + 51, 24, 24, { fill: rgrad(['#fff6cf', '#ffd35e', '#f0932a', '#9a4c0c']) }));
  nodes.push(D(px + pw - 28 - 120 + 8, py + 54, 'R', 12, { fill: '#6e3206' }));
  nodes.push(D(px + pw - 28 - 86, py + 51, '1,240', 19, { fill: C.gold }));
  nodes.push(E(px + pw - 64, py + 24, 36, 36, { fill: '#221813', stroke: C.line, strokeW: 1 }));
  nodes.push(R(px + pw - 54, py + 34, 16, 2.5, { fill: C.muted, rotation: 45 }));
  nodes.push(R(px + pw - 54, py + 34, 16, 2.5, { fill: C.muted, rotation: -45 }));

  // skins (2 col, 5 items, first spans 2? no: 2x2 + 1)
  nodes.push(H(px + 28, py + 110, 'GLOW SKINS', 10, { fill: C.soft, track: '28%' }));
  nodes.push(R(px + 138, py + 115, pw - 166, 1, { fill: C.line }));
  const skins = [
    ['HARBOR', ['#5ea8ff', '#268cff'], ['#ffb25a', '#ff8026'], 'EQUIPPED', true, ''],
    ['TOXIC', ['#9dff6a', '#39ff5a'], ['#f4ff6a', '#d4ff20'], 'OWNED', false, ''],
    ['BUBBLEGUM', ['#7af0ff', '#3fe8ff'], ['#ff8ad8', '#ff3fb4'], '400 COINS', false, ''],
    ['INFERNO', ['#ff8a5a', '#ff2a10'], ['#ffe76a', '#ffc400'], '900 COINS', false, ''],
    ['PHANTOM', ['#d9a8ff', '#a040ff'], ['#ffffff', '#ffd9ff'], '2000 COINS', false, ''],
  ];
  const cw = (pw - 56 - 12) / 2, ch = 108;
  skins.forEach(([name, cool, warm, status, on], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const cx = px + 28 + col * (cw + 12), cy = py + 134 + row * (ch + 10);
    nodes.push(R(cx, cy, cw, ch, { fill: on ? grad(['#241710', '#140d0b']) : '#120d0c', radius: 12, stroke: on ? C.lineStrong : C.lineSoft, strokeW: on ? 1.5 : 1 }));
    // dual glow orb
    nodes.push(E(cx + 16, cy + 22, 54, 54, { fill: rgrad([cool[0], cool[1], '#00000000']) }));
    nodes.push(E(cx + 40, cy + 34, 52, 52, { fill: rgrad([warm[0], warm[1], '#00000000']), opacity: 0.9 }));
    nodes.push(E(cx + 42, cy + 36, 22, 22, { fill: rgrad(['#ffffff', '#ffffff88', '#ffffff00']) }));
    nodes.push(H(cx + 112, cy + 20, name, 14, { fill: C.ink, track: '14%' }));
    if (on) {
      nodes.push(R(cx + 112, cy + 44, 86, 22, { fill: '#ffcb5c22', radius: 99, stroke: C.lineStrong, strokeW: 1 }));
      nodes.push(H(cx + 124, cy + 50, 'EQUIPPED', 8.5, { fill: C.gold, track: '18%' }));
    } else if (status === 'OWNED') {
      nodes.push(H(cx + 112, cy + 48, 'OWNED  ·  TAP TO EQUIP', 8, { fill: C.muted, track: '14%' }));
    } else {
      nodes.push(E(cx + 112, cy + 46, 18, 18, { fill: rgrad(['#fff6cf', '#ffd35e', '#f0932a', '#9a4c0c']) }));
      nodes.push(D(cx + 136, cy + 44, status, 14, { fill: C.soft }));
    }
    nodes.push(R(cx + 16, cy + 88, cw - 32, 1, { fill: C.lineSoft }));
    nodes.push(H(cx + 16, cy + 93, 'RIM LIGHT PRESET', 7.5, { fill: C.dim, track: '18%' }));
  });
  // 6th cell = missions summary card
  {
    const cx = px + 28 + cw + 12, cy = py + 134 + 2 * (ch + 10);
    nodes.push(R(cx, cy, cw, ch, { fill: '#0e0a09', radius: 12, stroke: C.lineSoft, strokeW: 1 }));
    nodes.push(H(cx + 16, cy + 16, 'BANK', 8.5, { fill: C.dim, track: '22%' }));
    nodes.push(D(cx + 16, cy + 32, '1,240', 30, { fill: C.gold }));
    nodes.push(B(cx + 16, cy + 74, 'Coins banked across runs', 10, { fill: C.dim }));
  }

  // missions
  nodes.push(H(px + 28, py + 502, 'MISSIONS', 10, { fill: C.soft, track: '28%' }));
  nodes.push(R(px + 110, py + 507, pw - 138, 1, { fill: C.line }));
  const missions = [['Jump', 12, 15], ['Slide', 4, 10], ['Near misses', 6, 8], ['Grab coins', 84, 120], ['Reach combo', 18, 30]];
  missions.forEach(([label, n, goal], i) => {
    const my = py + 524 + i * 23;
    nodes.push(B(px + 28, my, label, 11.5, { fill: C.muted }));
    nodes.push(R(px + 190, my + 5, 280, 5, { fill: '#ffd2961a', radius: 99 }));
    const f = R(px + 190, my + 5, 280 * (n / goal), 5, { fill: grad(['#ff7a1c', '#ffcb5c'], [0, 0], [1, 0]), radius: 99 });
    nodes.push(f);
    nodes.push(H(px + pw - 28 - 74, my - 1, `${n}/${goal}`, 10, { fill: C.soft, track: '8%', w: 74, align: 'right' }));
  });
  nodes.push(R(px + 28, py + ph - 62, pw - 56, 38, { fill: grad(['#261a15', '#130d0b']), radius: 8, stroke: C.line, strokeW: 1 }));
  nodes.push(H(px + 28, py + ph - 49, 'CLOSE', 12, { fill: C.ink, track: '24%', w: pw - 56, align: 'center' }));
  addFrame('06 Shop', 2000, 1000, w, h, nodes);
}

// ---------- 7. Settings 900×800
{
  const w = 900, h = 800;
  const nodes = [];
  nodes.push(R(0, 0, w, h, { fill: grad(['#0d090b', '#060506']), name: 'bg' }));
  nodes.push(E(200, 100, 500, 500, { fill: rgrad(['#ff8a1c1a', '#ff8a1c00']) }));
  const px = 130, py = 40, pw = 640, ph = 720;
  nodes.push(R(px, py, pw, ph, { fill: grad(['#1b1310', '#0f0b0a']), radius: 18, stroke: C.line, strokeW: 1, shadow: ['#000000aa', 24, 70] }));
  nodes.push(R(px + 24, py, pw - 48, 2, { fill: grad(['#ff7a1c00', '#ff9a3c', '#ffcb5c', '#ff7a1c00'], [0, 0], [1, 0]) }));
  nodes.push(H(px + 30, py + 26, 'OPTIONS', 10, { fill: C.hot, track: '34%' }));
  nodes.push(D(px + 28, py + 44, 'SETTINGS', 38, { fill: grad(['#fff4d6', '#ffcb5c', '#ff8a2a']) }));
  nodes.push(E(px + pw - 58, py + 22, 36, 36, { fill: '#221813', stroke: C.line, strokeW: 1 }));
  nodes.push(R(px + pw - 48, py + 32, 16, 2.5, { fill: C.muted, rotation: 45 }));
  nodes.push(R(px + pw - 48, py + 32, 16, 2.5, { fill: C.muted, rotation: -45 }));
  // section: graphics quality
  nodes.push(R(px + 30, py + 112, pw - 60, 1, { fill: C.line }));
  nodes.push(H(px + 30, py + 124, 'GRAPHICS QUALITY', 10, { fill: C.soft, track: '24%' }));
  const segX = px + 30, segY = py + 148, segW = pw - 60;
  nodes.push(R(segX, segY, segW, 46, { fill: '#0a0706', radius: 10, stroke: C.lineSoft, strokeW: 1 }));
  ['AUTO', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA'].forEach((q, i) => {
    const bw = (segW - 8) / 5;
    const bx = segX + 4 + i * bw;
    if (i === 0) nodes.push(R(bx, segY + 4, bw - 3, 38, { fill: grad(['#ffd36f', '#ff8f2b']), radius: 6, shadow: ['#ff7a1c55', 4, 14] }));
    nodes.push(H(bx, segY + 17, q, 11, { fill: i === 0 ? C.dark : C.muted, track: '14%', w: bw - 3, align: 'center' }));
  });
  nodes.push(B(px + 30, py + 204, 'Auto → High. Auto picks the best preset for this device and adapts live.', 11, { fill: C.dim }));
  // sound sliders
  nodes.push(R(px + 30, py + 236, pw - 60, 1, { fill: C.line }));
  nodes.push(H(px + 30, py + 248, 'SOUND', 10, { fill: C.soft, track: '24%' }));
  const sliders = [['Master', 0.85], ['Music', 0.62], ['Effects', 0.88]];
  sliders.forEach(([label, v], i) => {
    const sy = py + 276 + i * 38;
    nodes.push(B(px + 30, sy + 5, label, 12.5, { fill: C.ink }));
    nodes.push(R(px + 130, sy + 10, 380, 6, { fill: '#ffd2961a', radius: 99 }));
    nodes.push(R(px + 130, sy + 10, 380 * v, 6, { fill: grad(['#ff7a1c', '#ffcb5c'], [0, 0], [1, 0]), radius: 99 }));
    nodes.push(E(px + 130 + 380 * v - 10, sy + 3, 20, 20, { fill: rgrad(['#fff6dd', '#ffc558', '#e8751a']), stroke: '#3c1900aa', strokeW: 1 }));
    nodes.push(H(px + pw - 30 - 48, sy + 4, `${Math.round(v * 100)}%`, 12, { fill: C.soft, track: '8%', w: 48, align: 'right' }));
  });
  const toggle = (y, label, on) => {
    nodes.push(B(px + 30, y + 6, label, 12.5, { fill: C.ink }));
    nodes.push(R(px + pw - 30 - 52, y, 52, 30, { fill: on ? grad(['#ff7a1c55', '#ffcb5c55'], [0, 0], [1, 0]) : '#0a0706', radius: 99, stroke: on ? C.lineStrong : C.line, strokeW: 1 }));
    nodes.push(E(px + pw - 30 - 52 + (on ? 25 : 3), y + 3, 24, 24, { fill: on ? grad(['#fff3d2', '#ffb347']) : grad(['#d9c8b4', '#948472']) }));
  };
  toggle(py + 392, 'Mute everything', false);
  // feel & controls
  nodes.push(R(px + 30, py + 440, pw - 60, 1, { fill: C.line }));
  nodes.push(H(px + 30, py + 452, 'FEEL & CONTROLS', 10, { fill: C.soft, track: '24%' }));
  toggle(py + 480, 'Camera shake', true);
  toggle(py + 522, 'On-screen touch buttons', true);
  nodes.push(B(px + 30, py + 562, 'Touch buttons only appear on touch devices. Swiping always works.', 11, { fill: C.dim }));
  // reset
  nodes.push(R(px + 30, py + 600, pw - 60, 1, { fill: C.line }));
  nodes.push(R(px + 30, py + 622, 190, 42, { fill: '#2a1210cc', radius: 8, stroke: '#ff645066', strokeW: 1 }));
  nodes.push(H(px + 30, py + 636, 'RESET PROGRESS', 11.5, { fill: '#ffb4a6', track: '14%', w: 190, align: 'center' }));
  nodes.push(B(px + 236, py + 634, 'Clears your best score, coins and best distance.', 11, { fill: C.dim }));
  addFrame('07 Settings', 2940, 1000, w, h, nodes);
}

// ---------- 8. Game over 900×800
{
  const w = 900, h = 800;
  const nodes = [];
  nodes.push(...sceneBg(w, h, 'sunset', 31));
  nodes.push(R(0, 0, w, h, { fill: '#080504b8', name: 'dim' }));
  nodes.push(R(0, 0, w, h, { fill: rgrad(['#00000000', '#000000cc']) }));
  const px = 170, py = 90, pw = 560, ph = 620;
  nodes.push(R(px, py, pw, ph, { fill: grad(['#1d1512', '#0e0a09']), radius: 16, stroke: C.line, strokeW: 1, shadow: ['#000000b0', 30, 80] }));
  // hazard top stripe
  for (let i = 0; i < 30; i++) nodes.push(R(px + i * 20, py + 0, 10, 6, { fill: i % 2 ? '#17110d' : '#ffb22e', rotation: -32 }));
  nodes.push(R(px + 26, py + 26, 120, 24, { fill: '#ff7a1c22', radius: 99, stroke: '#ff9a3c66', strokeW: 1 }));
  nodes.push(H(px + 36, py + 32, 'RUN OVER', 10, { fill: C.hot, track: '28%' }));
  // new record ribbon
  nodes.push(R(px + pw - 148, py + 24, 124, 30, { fill: grad(['#ffd25f', '#ff8a1e'], [0, 0], [1, 1]), radius: 6, rotation: 8, shadow: ['#ff7a1c66', 4, 14] }));
  nodes.push(H(px + pw - 142, py + 32, 'NEW RECORD', 10, { fill: C.dark, track: '16%', rotation: 8 }));
  nodes.push(D(px + 26, py + 58, 'NEW RECORD!', 46, { fill: grad(['#fffbe8', '#ffe07a', '#ff9a2e']) }));
  // stats
  const sx = px + 26, sy = py + 138;
  nodes.push(R(sx, sy, 228, 218, { fill: rgrad(['#ff8a1c2e', '#0b0807cc']), radius: 12, stroke: '#ffb45a4d', strokeW: 1 }));
  nodes.push(H(sx + 18, sy + 18, 'SCORE', 10, { fill: C.dim, track: '26%' }));
  nodes.push(D(sx + 18, sy + 42, '124,850', 50, { fill: C.gold, track: '1%', shadow: ['#ff8a1c44', 0, 22] }));
  nodes.push(B(sx + 18, sy + 112, 'Personal best', 11, { fill: C.soft }));
  nodes.push(H(sx + 18, sy + 132, '+12,480 ABOVE PREVIOUS', 8.5, { fill: C.hot, track: '14%' }));
  const cells = [['DISTANCE', '842 M'], ['COINS', '128'], ['BEST SCORE', '124,850'], ['SMASHED?', '—']];
  cells.slice(0, 3).forEach(([cap, val], i) => {
    const cx = sx + 240, cy = sy + i * 72.5, cw = pw - 52 - 240;
    nodes.push(R(cx, cy, cw, 68, { fill: '#0b0807b8', radius: 10, stroke: C.lineSoft, strokeW: 1 }));
    nodes.push(H(cx + 16, cy + 12, cap, 9, { fill: C.dim, track: '22%' }));
    nodes.push(D(cx + 16, cy + 28, val, 24, { fill: C.ink }));
  });
  nodes.push(B(sx, sy + 240, 'Previous best 112,370 — you cracked it by 12,480 points.', 12, { fill: C.soft }));
  // actions
  nodes.push(...btnPrimary(sx, py + ph - 128, 330, 62, 'RUN AGAIN', 'ONE MORE'));
  nodes.push(...ghostBtn(sx + 344, py + ph - 119, pw - 52 - 344, 44, 'MAIN MENU', 'gear'));
  addFrame('08 Game Over', 3840, 1000, w, h, nodes);
}

// ---------- 9. Pause 720×640
{
  const w = 720, h = 640;
  const nodes = [];
  nodes.push(...sceneBg(w, h, 'hud', 17));
  nodes.push(R(0, 0, w, h, { fill: '#080504b0' }));
  const px = 200, py = 92, pw = 320, ph = 456;
  nodes.push(R(px, py, pw, ph, { fill: grad(['#1d1512', '#0e0a09']), radius: 16, stroke: C.line, strokeW: 1, shadow: ['#000000b0', 26, 70] }));
  nodes.push(R(px + 24, py, pw - 48, 2, { fill: grad(['#ff7a1c00', '#ff9a3c', '#ffcb5c', '#ff7a1c00'], [0, 0], [1, 0]) }));
  nodes.push(H(px + 28, py + 28, 'TAKE A BREATH', 10, { fill: C.hot, track: '34%' }));
  nodes.push(D(px + 26, py + 46, 'PAUSED', 40, { fill: grad(['#fff4d6', '#ffcb5c', '#ff8a2a']) }));
  nodes.push(B(px + 28, py + 98, 'The harbor waits.', 12, { fill: C.muted }));
  nodes.push(...btnPrimary(px + 28, py + 132, pw - 56, 56, 'RESUME', null));
  const gb = (y, label, danger) => {
    nodes.push(R(px + 28, y, pw - 56, 42, { fill: danger ? '#2a1210cc' : grad(['#241a15ee', '#130d0bee']), radius: 8, stroke: danger ? '#ff645066' : C.lineStrong, strokeW: 1 }));
    nodes.push(H(px + 28, y + 14, label, 11.5, { fill: danger ? '#ffb4a6' : C.ink, track: '16%', w: pw - 56, align: 'center' }));
  };
  gb(py + 202, 'RESTART RUN', false);
  gb(py + 254, 'SETTINGS', false);
  gb(py + 306, 'QUIT TO MENU', true);
  addFrame('09 Pause', 0, 1960, w, h, nodes);
}

// ---------- 10. Loading 1440×900 (wide) — small frame 1000×560
{
  const w = 1000, h = 560;
  const nodes = [];
  nodes.push(R(0, 0, w, h, { fill: rgrad(['#241511', '#0a0808']) }));
  nodes.push(E(300, 110, 400, 400, { fill: rgrad(['#ff8a1c22', '#ff8a1c00']) }));
  nodes.push(H(0, 150, 'THE HARBOR IS WAITING', 12, { fill: C.hot, track: '46%', w, align: 'center' }));
  nodes.push(D(0, 182, 'ROMPILIPOMPOM', 72, { fill: grad(['#fff3cf', '#ffcb5c', '#ff7a1c']), track: '4%', w, align: 'center', shadow: ['#ff7a1c55', 2, 22] }));
  nodes.push(R(250, 300, 500, 6, { fill: '#ffc87826', radius: 99, stroke: '#ffc87833', strokeW: 1 }));
  nodes.push(R(250, 300, 312, 6, { fill: grad(['#ff7a1c', '#ffd26a'], [0, 0], [1, 0]), radius: 99, shadow: ['#ffa03c88', 0, 14] }));
  nodes.push(H(250, 324, 'PAINTING THE HARBOR…', 10.5, { fill: C.dim, track: '24%' }));
  nodes.push(H(250, 324, '62%', 10.5, { fill: C.soft, track: '14%', w: 500, align: 'right' }));
  addFrame('10 Loading', 760, 1960, w, h, nodes);
}

// ---------------------------------------------------------------- emit
const steps = frames.map((f) => ({
  command: 'node.create',
  params: {
    type: 'frame',
    x: f.x,
    y: f.y,
    width: f.w,
    height: f.h,
    name: f.name,
    select: false,
    props: { fills: [f.bg || C.bg0], clipsContent: true },
    children: f.children.map((c) => {
      const n = { ...c };
      delete n.name;
      if (c.name) n.name = c.name;
      return n;
    }),
  },
}));

const out = process.argv[2] || 'design_script.json';
writeFileSync(out, JSON.stringify(steps, null, 1));
console.log('wrote', out, 'frames:', frames.length, 'steps:', steps.length);
