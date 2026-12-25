// Close-call graze detection, missions, coin shop, spark trail and fireworks.
import * as THREE from 'three';

export const rim = { cool: { value: new THREE.Color(0x268cff) }, warm: { value: new THREE.Color(0xff8026) } };

const SKINS = [
  ['Harbor', 0, 0x268cff, 0xff8026], ['Toxic', 150, 0x39ff5a, 0xd4ff20], ['Bubblegum', 400, 0xff3fb4, 0x3fe8ff],
  ['Inferno', 900, 0xff2a10, 0xffc400], ['Phantom', 2000, 0xa040ff, 0xffffff],
];
const GOALS = { jump: ['Jump', 15], slide: ['Slide', 10], near: ['Close calls', 8], coin: ['Grab coins', 120], combo: ['Reach combo', 30] };
const KEY = 'rpp.extras';
const N = 600;

// Graze tuning: how close a clean pass has to be to count as a close call.
const H_GRAZE = 0.58; // side clearance (m) past a dodge obstacle edge
const V_GRAZE = 1.12; // vertical clearance (m) over a jump / under a slide obstacle
const V_GRAZE_TIGHT = 0.6; // tighter vertical clearance for cleared dodge obstacles

const hex = (n) => '#' + n.toString(16).padStart(6, '0');

const CART_SVG =
  '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M3 4h2.2l1.2 2.6h12.3l-1.8 7.2H7.4L5.6 6.2 5.1 5H3Z" fill="currentColor"/><circle cx="9.2" cy="18.4" r="1.7" fill="currentColor"/><circle cx="17.2" cy="18.4" r="1.7" fill="currentColor"/></svg>';
const CLOSE_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';

export class Extras {
  constructor({ scene, audio, storage }) {
    this.audio = audio; this.storage = storage;
    let d; try { d = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage unavailable */ }
    this.data = d || { skin: 0, owned: [0], missions: {} };
    for (const k in GOALS) this.data.missions[k] ||= { n: 0, goal: GOALS[k][1] };

    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3);
    this.vel = Array.from({ length: N }, () => [0, 0, 0, 0]); this.i = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const dot = document.createElement('canvas'); dot.width = dot.height = 32;
    const c = dot.getContext('2d'), gr = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'transparent'); c.fillStyle = gr; c.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.18, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.points.frustumCulled = false; scene.add(this.points);

    // Turn: the cart reads as "Shop" everywhere, with a drawn icon instead of an emoji.
    const btn = document.createElement('button');
    btn.id = 'shop-open';
    btn.className = 'shop-open';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Open shop');
    btn.innerHTML = `<span class="shop-open-ico" aria-hidden="true">${CART_SVG}</span><span>SHOP</span>`;
    document.body.append(btn);
    this.btn = btn;
    btn.addEventListener('click', () => this.toggle(true));

    const box = document.createElement('div');
    box.id = 'shop-box';
    box.className = 'shop-box';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Shop and missions');
    document.body.append(box);
    this.box = box;
    box.addEventListener('click', (e) => {
      const t = e.target;
      if (t === box || (t.closest && t.closest('[data-close]'))) { this.toggle(false); return; }
      const card = t.closest && t.closest('[data-skin]');
      if (card) this.buy(card.dataset.skin);
    });
    // while the shop is open, keys must not start a run behind it
    addEventListener('keydown', (e) => {
      if (this.box.style.display !== 'grid') return;
      e.stopImmediatePropagation(); if (e.key === 'Escape') this.toggle(false);
    }, true);

    this.apply(); this.screen = '';
  }

  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* ignore */ } }
  apply() { const s = SKINS[this.data.skin]; rim.cool.value.setHex(s[2]); rim.warm.value.setHex(s[3]); }

  buy(id) {
    if (id === undefined) return;
    const n = +id, cost = SKINS[n][1], bank = this.storage.getTotalCoins();
    if (!this.data.owned.includes(n)) {
      if (bank < cost) return this.pop(`Need ${cost - bank} more coins`);
      this.storage.setTotalCoins(bank - cost); this.data.owned.push(n); this.audio.fanfare();
    }
    this.data.skin = n; this.apply(); this.save(); this.render();
  }

  render() {
    const bank = this.storage.getTotalCoins();
    const skins = SKINS.map((s, n) => {
      const equipped = this.data.skin === n;
      const owned = this.data.owned.includes(n);
      const short = !owned && bank < s[1];
      const cls = `skin-card ${equipped ? 'is-equipped' : owned ? 'is-owned' : 'is-locked'}${short ? ' is-short' : ''}`;
      const state = equipped
        ? 'EQUIPPED'
        : owned
        ? 'OWNED · TAP TO WEAR'
        : `<span class="coin-icon" aria-hidden="true"></span>${s[1]}`;
      return `<button class="${cls}" type="button" data-skin="${n}" style="--c1:${hex(s[2])};--c2:${hex(s[3])}" aria-pressed="${equipped ? 'true' : 'false'}">
        <span class="skin-orb" aria-hidden="true"></span>
        <span class="skin-info"><strong>${s[0]}</strong><span class="skin-state">${state}</span></span>
      </button>`;
    }).join('');

    const missions = Object.entries(this.data.missions).map(([k, v]) => {
      const pct = Math.max(0, Math.min(100, Math.round((v.n / v.goal) * 100)));
      return `<div class="mission-row">
        <div class="mission-top"><span>${GOALS[k][0]}</span><b>${v.n} / ${v.goal}</b></div>
        <div class="mission-bar"><i style="width:${pct}%"></i></div>
      </div>`;
    }).join('');

    this.box.innerHTML = `<div class="shop-panel">
      <div class="shop-head">
        <div>
          <div class="shop-kicker">HARBOR EMPORIUM</div>
          <h2 class="shop-title">SHOP</h2>
        </div>
        <button class="shop-close" type="button" data-close aria-label="Close shop">${CLOSE_SVG}</button>
      </div>
      <div class="shop-bank">
        <div>
          <div class="shop-bank-cap">COIN BANK</div>
          <div class="shop-bank-val"><span class="coin-icon" aria-hidden="true"></span>${bank}<small>coins</small></div>
        </div>
        <div class="shop-bank-note">Earn more by running, grabbing coins and landing close calls.</div>
      </div>
      <div class="shop-body">
        <section class="shop-sec">
          <div class="shop-section-cap">Neon skins</div>
          <div class="shop-grid">${skins}</div>
        </section>
        <section class="shop-sec">
          <div class="shop-section-cap">Missions</div>
          <div class="shop-missions">${missions}</div>
        </section>
      </div>
    </div>`;
  }

  // the panel is only shown on the menu and game-over screens
  show(phase) {
    if (phase === this.screen) return;
    this.screen = phase;
    const open = phase === 'menu' || phase === 'gameover';
    this.btn.style.display = open ? 'inline-flex' : 'none';
    this.toggle(false);
    if (open) this.save();
  }

  toggle(open) {
    if (open) this.render();
    this.box.style.display = open ? 'grid' : 'none';
  }

  pop(text) {
    const el = document.createElement('div'); el.className = 'shop-pop'; el.textContent = text;
    document.body.append(el); setTimeout(() => el.remove(), 950);
  }

  // combo missions track the best value; the others add up across runs
  track(k, value) {
    const m = this.data.missions[k];
    m.n = k === 'combo' ? Math.max(m.n, value) : m.n + 1;
    if (m.n < m.goal) return;
    const reward = m.goal * (k === 'coin' ? 1 : 8);
    this.storage.setTotalCoins(this.storage.getTotalCoins() + reward);
    m.n = 0; m.goal = Math.ceil(m.goal * 1.4); this.save();
    this.pop(`Mission done! +${reward}`); this.audio.fanfare();
  }

  spark(x, y, z, vx, vy, vz, color, life) {
    const i = this.i = (this.i + 1) % N;
    this.pos.set([x, y, z], i * 3); this.col.set([color.r, color.g, color.b], i * 3);
    this.vel[i] = [vx, vy, vz, life];
  }

  burst(x, y, z, count, power) {
    for (let n = 0; n < count; n++) {
      const a = Math.random() * 6.283, b = Math.acos(Math.random() * 2 - 1), v = power * (0.5 + Math.random() * 0.5);
      this.spark(x, y, z, Math.cos(a) * Math.sin(b) * v, Math.cos(b) * v, Math.sin(a) * Math.sin(b) * v, n % 2 ? rim.cool.value : rim.warm.value, 0.5 + Math.random() * 0.6);
    }
  }

  fireworks() { this.burst(-3, 5, -14, 90, 7); this.burst(3, 6, -18, 90, 8); }

  /**
   * Real graze detection. Obstacles sweep toward the runner (+z); while an
   * obstacle's depth box overlaps the runner plane we sample how close the
   * clean pass was:
   *   - side graze: runner box passes within H_GRAZE of the obstacle's edge
   *   - vertical graze: runner clears a jumped barrier / slid beam with only a
   *     sliver to spare (or vaults a dodge prop)
   * The verdict lands once the obstacle is fully behind the runner. Real
   * collisions are excluded — those are handled by checkObstacleHits/death.
   * @returns {{coins:number, kind:string, type:string, x:number, z:number, clearance:number}|null}
   */
  nearMiss(obstacles, player) {
    if (!player) return null;
    const box = player.getBox();
    const pz = box.halfD + 0.04; // runner depth half-extent + collision slack
    const sample = (o, d) => {
      const dxGap = Math.abs(o.x - box.x) - (d.halfW + box.halfW);
      const dyGap = Math.max(box.y0 - d.y1, d.y0 - box.y1);
      o._nearSeen = true;
      if (dxGap <= 0 && dyGap <= 0) {
        o._nearClear = -1; // real overlap — never a graze
        return;
      }
      const vLimit = d.kind === 'jump' || d.kind === 'slide' ? V_GRAZE : V_GRAZE_TIGHT;
      let close = Infinity;
      if (dxGap > 0 && dxGap <= H_GRAZE) close = Math.min(close, dxGap);
      if (dyGap > 0 && dyGap <= vLimit) close = Math.min(close, dyGap);
      if (o._nearClear === undefined || close < o._nearClear) o._nearClear = close;
    };
    let best = null;
    for (const o of obstacles) {
      if (o.state !== 'live' || o._nearDone) continue;
      const d = o.def;
      const zr = d.halfD + pz;
      if (o.z < -zr - 0.06) { o._nearSeen = false; o._nearClear = Infinity; continue; }
      if (o.z <= zr + 0.06) {
        // overlapping in depth: sample separation of the two boxes
        sample(o, d);
        continue;
      }
      // past the runner plane: if a fast frame skipped the window, sample now
      if (!o._nearSeen) sample(o, d);
      o._nearDone = true;
      if (o._nearSeen && o._nearClear > 0 && o._nearClear <= V_GRAZE) {
        const clearance = o._nearClear;
        if (!best || clearance < best.clearance) {
          best = { coins: 2, kind: d.kind, type: o.type, x: o.x, z: o.z, clearance };
        }
      }
    }
    if (best) {
      this.audio.whoosh();
      this.burst(player.x, 1.2, 0.2, 45, 5);
      this.track('near');
    }
    return best;
  }

  update(dt, travel, player) {
    if (player) for (let n = 0; n < 2; n++) this.spark(player.x + (Math.random() - 0.5) * 0.6, player.y + 0.3 + Math.random() * 0.9, 0.4, 0, 0.3, 2, n ? rim.cool.value : rim.warm.value, 0.3);
    for (let i = 0; i < N; i++) {
      const v = this.vel[i];
      if (v[3] <= 0) continue;
      v[3] -= dt; v[1] -= 5 * dt;
      this.pos[i * 3] += v[0] * dt; this.pos[i * 3 + 1] += v[1] * dt; this.pos[i * 3 + 2] += v[2] * dt + travel * 0.4;
      if (v[3] <= 0) this.pos[i * 3 + 1] = -99;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
