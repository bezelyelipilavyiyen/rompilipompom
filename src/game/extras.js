// Near misses, missions, coin shop, trail and fireworks.
import * as THREE from 'three';

export const rim = { cool: { value: new THREE.Color(0x268cff) }, warm: { value: new THREE.Color(0xff8026) } };

const SKINS = [
  ['Harbor', 0, 0x268cff, 0xff8026], ['Toxic', 150, 0x39ff5a, 0xd4ff20], ['Bubblegum', 400, 0xff3fb4, 0x3fe8ff],
  ['Inferno', 900, 0xff2a10, 0xffc400], ['Phantom', 2000, 0xa040ff, 0xffffff],
];
const GOALS = { jump: ['Jump', 15], slide: ['Slide', 10], near: ['Near misses', 8], coin: ['Grab coins', 120], combo: ['Reach combo', 30] };
const KEY = 'rpp.extras';
const N = 600;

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

    const css = document.createElement('style');
    css.textContent = `.x-pop{position:fixed;left:50%;top:32%;transform:translateX(-50%);z-index:60;pointer-events:none;font:700 34px Oswald,sans-serif;color:#fff;text-shadow:0 0 18px #ff8a2a;animation:x-pop .9s forwards;white-space:nowrap}
    @keyframes x-pop{0%{scale:1.8;opacity:0}15%{scale:1;opacity:1}75%{opacity:1}100%{opacity:0;translate:0 -30px}}
    .x-open{position:fixed;z-index:50;top:calc(14px + env(safe-area-inset-top,0px));right:14px;display:none;font:700 17px Oswald,sans-serif;color:#1a0e06;background:linear-gradient(#ffc455,#f07818);border:0;border-radius:10px;padding:10px 20px;cursor:pointer}
    .x-box{position:fixed;inset:0;z-index:70;display:none;place-items:center;padding:14px;background:#000b;font:15px Inter,sans-serif;color:#fff}
    .x-panel{box-sizing:border-box;width:min(360px,100%);max-height:85dvh;overflow-y:auto;background:#17100d;border:1px solid #ffffff30;border-radius:14px;padding:16px}
    .x-panel button{display:block;width:100%;margin-top:8px;padding:12px;font:600 15px Inter,sans-serif;background:#2b201a;color:#fff;border:1px solid #ffffff30;border-radius:8px;cursor:pointer}`;
    document.head.append(css);
    this.box = document.createElement('div'); this.box.className = 'x-box'; document.body.append(this.box);
    this.btn = document.createElement('button'); this.btn.className = 'x-open'; this.btn.textContent = '🛒 Shop'; document.body.append(this.btn);
    this.btn.addEventListener('click', () => this.toggle(true));
    this.box.addEventListener('click', (e) => { if (e.target === this.box || e.target.dataset.close !== undefined) this.toggle(false); });
    // while the shop is open, keys must not start a run behind it
    addEventListener('keydown', (e) => {
      if (this.box.style.display !== 'grid') return;
      e.stopImmediatePropagation(); if (e.key === 'Escape') this.toggle(false);
    }, true);
    this.box.addEventListener('click', (e) => this.buy(e.target.dataset.skin));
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
    const m = Object.entries(this.data.missions).map(([k, v]) => `<div>${GOALS[k][0]}: ${v.n}/${v.goal}</div>`).join('');
    const shop = SKINS.map((s, n) => `<button data-skin="${n}">${s[0]} glow ${this.data.skin === n ? '(on)' : this.data.owned.includes(n) ? '' : `· ${s[1]} coins`}</button>`).join('');
    this.box.innerHTML = `<div class="x-panel"><b>Shop</b> (bank: ${this.storage.getTotalCoins()} coins)${shop}<p><b>Missions</b></p>${m}<button data-close>Close</button></div>`;
  }

  // the panel is only shown on the menu and game-over screens
  show(phase) {
    if (phase === this.screen) return;
    this.screen = phase;
    const open = phase === 'menu' || phase === 'gameover';
    this.btn.style.display = open ? 'block' : 'none';
    this.toggle(false);
    if (open) this.save();
  }

  toggle(open) {
    if (open) this.render();
    this.box.style.display = open ? 'grid' : 'none';
  }

  pop(text) {
    const el = document.createElement('div'); el.className = 'x-pop'; el.textContent = text;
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

  // returns true when an obstacle has just been dodged closely
  nearMiss(obstacles, player) {
    let hit = false;
    const now = performance.now();
    if (Math.abs(player.x - (this.lastX ?? player.x)) > 0.04) this.moved = now;
    this.lastX = player.x;
    for (const o of obstacles) {
      if (o.z < 0) { o.passed = false; continue; }
      if (o.passed || o.state !== 'live' || o.z < o.def.halfD) continue;
      o.passed = true;
      const dx = Math.abs(o.x - player.x);
      if (dx < o.def.halfW + 0.3 || (dx < 4 && now - this.moved < 450)) hit = true;
    }
    if (hit) { this.pop('CLOSE! +2'); this.audio.whoosh(); this.burst(player.x, 1.2, 0, 45, 5); this.track('near'); }
    return hit;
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
