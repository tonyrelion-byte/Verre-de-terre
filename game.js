(() => {
'use strict';

// ===== utilitaires =====
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const pxhash = (x, y) => {
  let h = (x * 73856093) ^ (y * 19349663) ^ (x * y * 83492791);
  h = (h ^ (h >> 13)) >>> 0;
  return (h % 10007) / 10007;
};

// ===== DOM =====
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const el = id => document.getElementById(id);
const elTimer = el('hud-timer'), elWind = el('hud-wind'), elTeams = el('teams');
const elBanner = el('banner'), elHint = el('hint');
const elWeapons = el('weapons');
const btnFire = el('btn-fire'), btnJump = el('btn-jump'), btnWeapons = el('btn-weapons');
const btnSkip = el('btn-skip'), btnMenu = el('btn-menu'), btnSound = el('btn-sound');
const joyVisual = el('joyvisual'), joyKnob = el('joyknob');

// ===== constantes =====
const WORLD_W = 2400, WORLD_H = 1200;
const GRAV = 640, PROJ_GRAV = 560, MAXV = 980;
const WORM_R = 8, WALK_SPEED = 78, JUMP_VY = -300, JUMP_VX = 115;
const TURN_TIME = 35;
const WATER_START = WORLD_H * 0.845;
const VIEW_H = 640;

// ===== état global =====
let dpr = 1, cssW = 0, cssH = 0;
let mask = new Uint8Array(WORLD_W * WORLD_H);
const tcv = document.createElement('canvas');
tcv.width = WORLD_W; tcv.height = WORLD_H;
const tctx = tcv.getContext('2d');
let waterY = WATER_START;

let state = 'menu'; // menu | play | fire | settle | over
let gameSeq = 0;
let teams = [], worms = [], projectiles = [], parts = [], floats = [], graves = [];
let timers = [];
let turnTeam = 0, activeWorm = null, turnTimer = TURN_TIME, turnCount = 0, wind = 0;
let curWeapon = 'bazooka', charging = false, chargePow = 0;
let shotsLeft = 0, turnEnding = false, settleAt = 0;
let aiPlanned = false, aiDir = 0, aiWalkT = 0, aiPhase = 'idle';
let paused = false;
let camShake = 0;
let input = { moveX: 0 };

const cam = { x: WORLD_W / 2, y: WORLD_H * 0.5, zoom: 0.6 };

// ===== armes =====
const WEAPONS = {
  bazooka: { name: 'Bazooka', icon: '🚀', lob: true, wind: 130, r: 38, dmg: 45 },
  grenade: { name: 'Grenade', icon: '💣', lob: true, wind: 28, r: 38, dmg: 45, fuse: 3 },
  shotgun: { name: 'Fusil à pompe', icon: '🔫', ammoKey: 'shotgun', shot: true, r: 8, dmg: 25 },
  dynamite: { name: 'Dynamite', icon: '🧨', ammoKey: 'dynamite', r: 55, dmg: 75, fuse: 4, drop: true },
  holy: { name: 'Grenade sacrée', icon: '⛪', ammoKey: 'holy', lob: true, wind: 28, r: 62, dmg: 95, fuse: 3 },
  strike: { name: 'Frappe aérienne', icon: '✈️', ammoKey: 'strike', target: true, r: 32, dmg: 35 },
  bomb: { name: 'Bombes', icon: '💣', hidden: true, wind: 40, r: 32, dmg: 35 },
};
const AMMO_KEYS = ['shotgun', 'dynamite', 'holy', 'strike'];

// ===== équipes / noms =====
const TEAM_DEFS = [
  { name: 'Rouges', color: '#ff5252', dark: '#b71c1c' },
  { name: 'Bleus', color: '#4fc3f7', dark: '#01579b' },
  { name: 'Verts', color: '#8bc34a', dark: '#33691e' },
];
const NAMES = ['Gus', 'Bob', 'Kiki', 'Zoé', 'Momo', 'Fifi', 'Riri', 'Loulou', 'Bibi', 'Nema', 'Toto', 'Piou'];
const DIFF = [
  { cands: 22, errA: 0.10, errP: 0.13, walk: 0.5 },
  { cands: 44, errA: 0.05, errP: 0.06, walk: 0.75 },
  { cands: 80, errA: 0.018, errP: 0.025, walk: 0.95 },
];
let opts = { wormsPer: 3, teams: 2, diff: 1 };

// ===== audio =====
const SFX = {
  ac: null, on: true, nbuf: null,
  init() {
    if (!this.ac) {
      try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      const len = this.ac.sampleRate;
      this.nbuf = this.ac.createBuffer(1, len, this.ac.sampleRate);
      const d = this.nbuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ac.state === 'suspended') this.ac.resume();
  },
  env(g, t0, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  },
  noise(t0, dur, peak, type, f0, f1, q) {
    const src = this.ac.createBufferSource(); src.buffer = this.nbuf; src.loop = true;
    const flt = this.ac.createBiquadFilter(); flt.type = type; flt.Q.value = q || 1;
    flt.frequency.setValueAtTime(f0, t0);
    flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = this.ac.createGain(); this.env(g, t0, 0.005, peak, dur);
    src.connect(flt).connect(g).connect(this.ac.destination);
    src.start(t0); src.stop(t0 + dur + 0.05);
  },
  tone(t0, dur, peak, type, f0, f1) {
    const o = this.ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = this.ac.createGain(); this.env(g, t0, 0.005, peak, dur);
    o.connect(g).connect(this.ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  },
  play(name) {
    if (!this.ac || !this.on) return;
    const t = this.ac.currentTime;
    switch (name) {
      case 'boom':
        this.noise(t, 0.55, 0.55, 'lowpass', 900, 60, 0.5);
        this.tone(t, 0.45, 0.5, 'sine', 110, 30);
        break;
      case 'bigboom':
        this.noise(t, 0.9, 0.7, 'lowpass', 700, 40, 0.5);
        this.tone(t, 0.8, 0.6, 'sine', 90, 22);
        break;
      case 'shoot':
        this.noise(t, 0.28, 0.3, 'bandpass', 400, 2400, 2);
        this.tone(t, 0.2, 0.15, 'sawtooth', 200, 600);
        break;
      case 'shot':
        this.noise(t, 0.16, 0.45, 'lowpass', 3500, 300, 1);
        this.tone(t, 0.12, 0.25, 'square', 220, 60);
        break;
      case 'jump': this.tone(t, 0.14, 0.2, 'square', 280, 620); break;
      case 'bounce': this.tone(t, 0.07, 0.18, 'triangle', 520, 300); break;
      case 'splash': this.noise(t, 0.5, 0.35, 'bandpass', 1400, 400, 1.5); break;
      case 'death': this.tone(t, 0.4, 0.25, 'sawtooth', 420, 70); break;
      case 'select': this.tone(t, 0.06, 0.15, 'square', 700, 900); break;
      case 'tick': this.tone(t, 0.05, 0.12, 'square', 1000, 1000); break;
      case 'holy':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(t + i * 0.09, 0.9, 0.14, 'sine', f, f));
        break;
    }
  },
};

// ===== bruit 1D =====
function noise1D(seed) {
  let s = seed;
  const rng = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const vals = new Float32Array(512);
  for (let i = 0; i < 512; i++) vals[i] = rng();
  return x => {
    const xi = Math.floor(x), f = x - xi;
    const a = vals[((xi % 512) + 512) % 512], b = vals[(((xi + 1) % 512) + 512) % 512];
    const t = f * f * (3 - 2 * f);
    return a + (b - a) * t;
  };
}

// ===== terrain =====
function solid(x, y) {
  x |= 0; y |= 0;
  if (x < 0 || x >= WORLD_W || y < 0 || y >= WORLD_H) return false;
  return mask[y * WORLD_W + x] === 1;
}

function genTerrain() {
  mask.fill(0);
  const n1 = noise1D(randi(1, 999999));
  const n2 = noise1D(randi(1, 999999));
  const n3 = noise1D(randi(1, 999999));
  const surf = new Float32Array(WORLD_W);
  for (let x = 0; x < WORLD_W; x++) {
    surf[x] = WORLD_H * 0.44
      + (n1(x * 0.0035) - 0.5) * 480
      + (n2(x * 0.014) - 0.5) * 160
      + (n3(x * 0.05) - 0.5) * 36;
  }
  for (let p = 0; p < 3; p++) {
    for (let x = 1; x < WORLD_W - 1; x++) surf[x] = (surf[x - 1] + surf[x] * 2 + surf[x + 1]) / 4;
  }
  const maxTop = Math.floor(WATER_START) - 130;
  for (let x = 0; x < WORLD_W; x++) {
    const top = clamp(surf[x] | 0, 120, maxTop);
    for (let y = top; y < WORLD_H; y++) mask[y * WORLD_W + x] = 1;
  }
  const nIsl = randi(2, 3);
  for (let i = 0; i < nIsl; i++) {
    const cx = rand(350, WORLD_W - 350), cy = rand(160, 360);
    const rx = rand(90, 170), ry = rand(28, 52);
    for (let y = Math.max(0, cy - ry - 4) | 0; y <= cy + ry + 4; y++) {
      for (let x = Math.max(0, cx - rx - 4) | 0; x <= cx + rx + 4; x++) {
        if (x < 0 || x >= WORLD_W || y < 0 || y >= WORLD_H) continue;
        const dx = (x - cx) / rx, dy = (y - cy) / ry;
        const wob = 1 + (n3(x * 0.03 + i * 40) - 0.5) * 0.28;
        if (dx * dx + dy * dy <= wob * wob) mask[y * WORLD_W + x] = 1;
      }
    }
  }
  paintTerrain(n2);
}

function paintTerrain(n2) {
  const img = tctx.createImageData(WORLD_W, WORLD_H);
  const d = img.data;
  const grass = new Uint8Array(WORLD_W * WORLD_H);
  const depth = new Uint8Array(WORLD_W * WORLD_H);
  for (let y = 0; y < WORLD_H; y++) {
    const row = y * WORLD_W;
    for (let x = 0; x < WORLD_W; x++) {
      const i = row + x;
      if (mask[i] !== 1) continue;
      const above = y > 0 ? mask[i - WORLD_W] : 0;
      grass[i] = above === 1 ? Math.min(grass[i - WORLD_W] + 1, 9) : 0;
      depth[i] = above === 1 ? Math.min(depth[i - WORLD_W] + 1, 255) : 0;
    }
  }
  for (let y = 0; y < WORLD_H; y++) {
    const row = y * WORLD_W;
    for (let x = 0; x < WORLD_W; x++) {
      const i = row + x;
      if (mask[i] !== 1) continue;
      const o = i * 4;
      const rn = pxhash(x, y);
      let r, g, b;
      if (grass[i] < 6) {
        const light = grass[i] === 0;
        r = light ? 108 : 86; g = light ? 196 : 158; b = light ? 74 : 60;
        r += (rn - 0.5) * 30; g += (rn - 0.5) * 40; b += (rn - 0.5) * 20;
      } else {
        const dp = depth[i];
        if (dp > 150 + (n2(x * 0.008 + y * 0.002) - 0.5) * 90) {
          r = 116; g = 110; b = 104;
        } else {
          r = 138; g = 96; b = 62;
          if ((y + ((x * 13) % 7)) % 26 < 2) { r -= 22; g -= 18; b -= 12; }
        }
        r += (rn - 0.5) * 34; g += (rn - 0.5) * 30; b += (rn - 0.5) * 24;
        if (rn > 0.975) { r -= 40; g -= 34; b -= 24; }
      }
      d[o] = clamp(r, 0, 255); d[o + 1] = clamp(g, 0, 255); d[o + 2] = clamp(b, 0, 255); d[o + 3] = 255;
    }
  }
  tctx.putImageData(img, 0, 0);
}

function crater(cx, cy, r) {
  const seed = rand(0, 10);
  const Rf = a => r * (0.86 + 0.13 * Math.sin(a * 3 + seed) + 0.07 * Math.sin(a * 7 + seed * 2));
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(WORLD_W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(WORLD_H - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy > Rf(Math.atan2(dy, dx)) ** 2) continue;
      mask[y * WORLD_W + x] = 0;
    }
  }
  tctx.save();
  tctx.globalCompositeOperation = 'destination-out';
  tctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = i / 48 * TAU, rr = Rf(a);
    const pxx = cx + Math.cos(a) * rr, pyy = cy + Math.sin(a) * rr;
    i ? tctx.lineTo(pxx, pyy) : tctx.moveTo(pxx, pyy);
  }
  tctx.closePath();
  tctx.fill();
  tctx.globalCompositeOperation = 'source-over';
  tctx.strokeStyle = 'rgba(25,12,4,0.55)';
  tctx.lineWidth = 3;
  tctx.stroke();
  tctx.restore();
}

// ===== décor (collines, nuages, ciel) =====
let hillFar = null, hillNear = null, clouds = [];
function genBackdrop() {
  hillFar = makeHills('#7fa8c9', 260, 0.004, 9);
  hillNear = makeHills('#5c8f6e', 190, 0.006, 13);
  clouds = [];
  for (let i = 0; i < 7; i++) {
    clouds.push({ x: rand(0, WORLD_W), y: rand(60, 380), s: rand(0.6, 1.5), spd: rand(4, 12) });
  }
}
function makeHills(color, h, freq, seedOff) {
  const c = document.createElement('canvas');
  c.width = 1600; c.height = h;
  const g = c.getContext('2d');
  const n = noise1D(randi(1, 999999));
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= 1600; x += 8) {
    const y = h - 30 - n(x * freq + seedOff) * h * 0.75;
    g.lineTo(x, y);
  }
  g.lineTo(1600, h);
  g.closePath();
  g.fill();
  return c;
}

// ===== particules / textes =====
function spawnParts(x, y, n, cfg) {
  for (let i = 0; i < n; i++) {
    if (parts.length > 420) parts.shift();
    const a = rand(0, TAU), sp = rand(cfg.sp0, cfg.sp1);
    parts.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (cfg.up || 0),
      life: rand(cfg.l0, cfg.l1), max: 1, size: rand(cfg.s0, cfg.s1),
      color: Array.isArray(cfg.color) ? pick(cfg.color) : cfg.color,
      grav: cfg.grav || 0, drag: cfg.drag || 1,
    });
    parts[parts.length - 1].max = parts[parts.length - 1].life;
  }
}
function boomParts(x, y, r) {
  spawnParts(x, y, 16, { sp0: 30, sp1: 150, l0: 0.5, l1: 1.1, s0: 6, s1: 16, color: ['rgba(90,90,90,0.7)', 'rgba(130,130,130,0.6)', 'rgba(60,60,60,0.7)'], up: 60, drag: 0.92 });
  spawnParts(x, y, 14, { sp0: 80, sp1: 320, l0: 0.2, l1: 0.5, s0: 2, s1: 4, color: ['#ffca28', '#ff7043', '#fff59d'], drag: 0.95 });
  spawnParts(x, y, 12, { sp0: 60, sp1: 260, l0: 0.5, l1: 1.2, s0: 2, s1: 5, color: ['#6d4c41', '#8d6e63', '#4e342e'], grav: 500, drag: 0.99 });
}
function splashParts(x, y) {
  spawnParts(x, y, 18, { sp0: 40, sp1: 200, l0: 0.4, l1: 0.9, s0: 2, s1: 5, color: ['rgba(120,190,255,0.9)', 'rgba(70,150,230,0.9)'], grav: 600, up: 120 });
}
function addFloat(x, y, txt, color) {
  floats.push({ x, y, txt, color: color || '#fff', life: 1.3, max: 1.3 });
}

function after(t, fn) {
  const seq = gameSeq;
  timers.push({ t, fn: () => { if (seq === gameSeq) fn(); } });
}

// ===== dégâts / explosions =====
function damage(w, amount) {
  if (w.dead || amount <= 0) return;
  w.hp = Math.max(0, w.hp - amount);
  addFloat(w.x, w.y - 22, '-' + amount, '#ff8a80');
}
function explode(x, y, r, dmg, big) {
  crater(x, y, r);
  boomParts(x, y, r);
  camShake = Math.min(22, camShake + r * 0.3);
  SFX.play(big ? 'bigboom' : 'boom');
  for (const w of worms) {
    if (w.dead) continue;
    const d = Math.hypot(w.x - x, w.y - y);
    const R2 = r * 1.55;
    if (d < R2 + WORM_R) {
      const t = Math.max(0, 1 - d / R2);
      damage(w, Math.round(dmg * t));
      const a = Math.atan2(w.y - y - 4, w.x - x);
      const k = 780 * Math.max(0.18, t);
      w.vx += Math.cos(a) * k;
      w.vy += Math.sin(a) * k - 160 * t;
      w.grounded = false;
    }
  }
  if (Math.abs(y - waterY) < r + 20) splashParts(x, waterY);
}

// ===== projectiles =====
class Projectile {
  constructor(type, x, y, vx, vy, owner) {
    this.type = type; this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.owner = owner; this.life = 0; this.dead = false;
    this.fuse = WEAPONS[type].fuse || 0;
    this.rest = false;
  }
  update(dt) {
    const def = WEAPONS[this.type];
    this.life += dt;
    if (this.fuse > 0) {
      this.fuse -= dt;
      if (this.fuse <= 0) { this.detonate(); return; }
    }
    if (this.rest) return;
    this.vy += PROJ_GRAV * dt;
    this.vx += (wind * (def.wind || 0)) * dt;
    let remaining = dt;
    const step = 1 / 240;
    while (remaining > 0 && !this.dead) {
      const s = Math.min(step, remaining);
      remaining -= s;
      const nx = this.x + this.vx * s, ny = this.y + this.vy * s;
      if (ny > WORLD_H + 50 || nx < -60 || nx > WORLD_W + 60) { this.dead = true; return; }
      if (this.life > 0.12) {
        for (const w of worms) {
          if (w.dead || w === this.owner && this.life < 0.25) continue;
          if (Math.hypot(w.x - nx, w.y - ny) < WORM_R + 4) {
            if (def.fuse) { this.x = nx; this.y = ny; this.bounceOff(wormNormal(nx, ny)); }
            else { this.x = nx; this.y = ny; this.detonate(); }
            return;
          }
        }
      }
      if (solid(nx, ny)) {
        this.x = nx; this.y = ny;
        if (def.fuse) this.bounceOff(wormNormal(nx, ny));
        else { this.detonate(); return; }
      } else {
        this.x = nx; this.y = ny;
      }
    }
  }
  bounceOff(n) {
    const dot = this.vx * n.x + this.vy * n.y;
    this.vx = (this.vx - 2 * dot * n.x) * 0.42;
    this.vy = (this.vy - 2 * dot * n.y) * 0.42;
    this.vx *= 0.7;
    if (Math.hypot(this.vx, this.vy) < 42) { this.vx = 0; this.vy = 0; this.rest = true; }
    SFX.play('bounce');
    spawnParts(this.x, this.y, 4, { sp0: 20, sp1: 70, l0: 0.2, l1: 0.4, s0: 1.5, s1: 3, color: '#cfd8dc', grav: 300 });
  }
  detonate() {
    if (this.dead) return;
    this.dead = true;
    const def = WEAPONS[this.type];
    explode(this.x, this.y, def.r, def.dmg, this.type === 'holy' || this.type === 'dynamite');
    if (this.type === 'holy') SFX.play('holy');
  }
  draw() {
    const def = WEAPONS[this.type];
    ctx.save();
    ctx.translate(this.x, this.y);
    if (this.type === 'bazooka') {
      const a = Math.atan2(this.vy, this.vx);
      ctx.rotate(a);
      ctx.fillStyle = '#37474f';
      ctx.fillRect(-9, -3, 18, 6);
      ctx.fillStyle = '#ff7043';
      ctx.fillRect(6, -3, 5, 6);
      if (Math.random() < 0.8) spawnParts(this.x - Math.cos(a) * 10, this.y - Math.sin(a) * 10, 1, { sp0: 5, sp1: 30, l0: 0.2, l1: 0.45, s0: 2, s1: 4, color: 'rgba(200,200,200,0.6)' });
    } else if (this.type === 'bomb') {
      ctx.fillStyle = '#263238';
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffca28'; ctx.fillRect(-1.5, -9, 3, 4);
    } else {
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU);
      ctx.fillStyle = this.type === 'holy' ? '#ffd54f' : (this.type === 'dynamite' ? '#b71c1c' : '#33691e');
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
      if (this.fuse > 0 && Math.floor(this.life * 8) % 2 === 0) {
        ctx.fillStyle = '#fff59d';
        ctx.beginPath(); ctx.arc(0, -9, 2.5 + Math.random() * 1.5, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }
}

function wormNormal(x, y) {
  let nx = (solid(x + 3, y) ? 1 : 0) - (solid(x - 3, y) ? 1 : 0);
  let ny = (solid(x, y + 3) ? 1 : 0) - (solid(x, y - 3) ? 1 : 0);
  if (nx === 0 && ny === 0) ny = -1;
  const l = Math.hypot(nx, ny) || 1;
  return { x: nx / l, y: ny / l };
}

// ===== vers =====
function makeWorm(x, y, team, name) {
  return {
    x, y, vx: 0, vy: 0, hp: 100, team, name,
    dir: 1, aimAngle: -Math.PI / 4, grounded: false, dead: false,
    blink: rand(0, 4), walkPhase: 0,
  };
}

function surfaceY(x) {
  for (let y = 60; y < WORLD_H; y++) if (solid(x, y)) return y;
  return WORLD_H * 0.5;
}

function spawnTeams() {
  worms = []; graves = [];
  const n = opts.teams, per = opts.wormsPer;
  teams = [];
  const names = NAMES.slice().sort(() => Math.random() - 0.5);
  for (let t = 0; t < n; t++) {
    const def = TEAM_DEFS[t];
    teams.push({
      idx: t, name: def.name, color: def.color, dark: def.dark,
      isAI: t > 0, wormCursor: 0,
      ammo: { shotgun: 2, dynamite: 1, holy: 1, strike: 2 },
    });
    for (let i = 0; i < per; i++) {
      let x, y, tries = 0;
      do {
        x = randi(120 + (t * 60), WORLD_W - 120 - ((n - 1 - t) * 60));
        y = surfaceY(x) - WORM_R - 1;
        tries++;
      } while (tries < 80 && (worms.some(w => Math.abs(w.x - x) < 70) || y > waterY - 30));
      worms.push(makeWorm(x, y, t, names.pop() || ('Ver' + i)));
    }
  }
}

function aliveWormsOf(teamIdx) { return worms.filter(w => w.team === teamIdx && !w.dead); }

function physicsWorm(w, dt) {
  if (w.dead) return;
  if (w.y > waterY + 6) { drown(w); return; }
  const wasGrounded = w.grounded;
  w.vy += GRAV * dt;
  if (w.vy > 1050) w.vy = 1050;
  let dx = w.vx * dt;
  const sdx = Math.sign(dx);
  let adx = Math.abs(dx);
  let guard = 0;
  while (adx > 0.01 && guard++ < 80) {
    const st = Math.min(1, adx); adx -= st;
    const nx = clamp(w.x + sdx * st, 3, WORLD_W - 3);
    if (nx === w.x) { w.vx = 0; break; }
    if (solid(nx, w.y) || solid(nx, w.y - 5) || solid(nx, w.y - WORM_R)) {
      let climbed = false;
      for (let up = 1; up <= 6; up++) {
        if (!solid(nx, w.y - up) && !solid(nx, w.y - 5 - up) && !solid(nx, w.y - WORM_R - up)) {
          w.x = nx; w.y -= up; climbed = true; break;
        }
      }
      if (!climbed) { w.vx = 0; break; }
    } else w.x = nx;
  }
  w.grounded = false;
  let dy = w.vy * dt;
  const sdy = Math.sign(dy);
  let ady = Math.abs(dy);
  guard = 0;
  while (ady > 0.01 && guard++ < 200) {
    const st = Math.min(1, ady); ady -= st;
    const ny = w.y + sdy * st;
    if (sdy > 0) {
      if (solid(w.x, ny + WORM_R)) {
        w.y = ny;
        while (solid(w.x, w.y + WORM_R)) w.y -= 1;
        land(w);
        break;
      } else w.y = ny;
    } else {
      if (solid(w.x, ny - WORM_R)) { w.vy = 0; break; }
      w.y = ny;
    }
  }
  if (wasGrounded && !w.grounded && w.vy >= 0 && w.vy < 220 && !solid(w.x, w.y + WORM_R)) {
    for (let d = 1; d <= 7; d++) {
      if (solid(w.x, w.y + WORM_R + d)) {
        w.y += d;
        while (solid(w.x, w.y + WORM_R)) w.y -= 1;
        w.grounded = true; w.vy = 0; break;
      }
    }
  }
  if (!w.grounded && solid(w.x, w.y)) {
    let up = 0;
    while (solid(w.x, w.y) && up++ < 40) w.y -= 1;
    w.vy = 0;
  }
  if (w.grounded) {
    w.vx *= Math.pow(0.0005, dt);
    if (Math.abs(w.vx) < 4) w.vx = 0;
  }
  if (w.y > waterY + 6) drown(w);
}

function land(w) {
  if (w.vy > 390) {
    const dmg = Math.round((w.vy - 390) / 9);
    if (dmg > 0) {
      damage(w, dmg);
      SFX.play('bounce');
      spawnParts(w.x, w.y + WORM_R, 6, { sp0: 20, sp1: 80, l0: 0.2, l1: 0.5, s0: 2, s1: 4, color: '#8d6e63', grav: 400 });
    }
  }
  w.vy = 0;
  w.grounded = true;
}

function drown(w) {
  if (w.dead) return;
  w.dead = true; w.hp = 0;
  splashParts(w.x, waterY);
  SFX.play('splash');
  addFloat(w.x, waterY - 24, 'Gloups !', '#81d4fa');
  checkVictory();
}

function walkStep(w, dx) {
  const before = w.x;
  w.vx = clamp(w.vx + dx * 40, -WALK_SPEED * 1.4, WALK_SPEED * 1.4);
  if (w.grounded) w.vx = clamp(dx * 60, -WALK_SPEED, WALK_SPEED);
  if (Math.abs(dx) > 0.5) w.dir = dx > 0 ? 1 : -1;
  w.walkPhase += Math.abs(dx) * 0.25;
  return Math.abs(w.x - before) > 0.1;
}

function doJump(w) {
  if (!w.grounded) return;
  w.vy = JUMP_VY;
  w.vx = w.dir * JUMP_VX;
  w.grounded = false;
  SFX.play('jump');
}

// ===== tirs =====
function launchProjectile(w, ang, pow, typeOverride) {
  const type = typeOverride || curWeapon;
  const def = WEAPONS[type];
  const v = 300 + pow * 690;
  const p = new Projectile(type, w.x + Math.cos(ang) * 14, w.y + Math.sin(ang) * 14, Math.cos(ang) * v, Math.sin(ang) * v, w);
  projectiles.push(p);
  SFX.play('shoot');
  useAmmo(type);
  beginFireState();
}
function dropDynamite(w) {
  const p = new Projectile('dynamite', w.x + w.dir * 10, w.y - 4, w.dir * 90, -60, w);
  projectiles.push(p);
  useAmmo('dynamite');
  SFX.play('shoot');
  beginFireState();
}
function fireShotgun(w) {
  const a = w.aimAngle;
  let x = w.x + Math.cos(a) * 12, y = w.y + Math.sin(a) * 12;
  spawnParts(x, y, 8, { sp0: 60, sp1: 220, l0: 0.1, l1: 0.25, s0: 2, s1: 4, color: ['#ffca28', '#fff'] });
  SFX.play('shot');
  camShake = Math.min(10, camShake + 4);
  for (let i = 0; i < 900; i++) {
    x += Math.cos(a); y += Math.sin(a);
    if (x < 0 || x > WORLD_W || y < 0 || y > WORLD_H) break;
    if (solid(x, y)) { crater(x, y, 9); break; }
    let hit = null;
    for (const o of worms) {
      if (o.dead) continue;
      if (Math.hypot(o.x - x, o.y - y) < WORM_R + 4) { hit = o; break; }
    }
    if (hit) {
      damage(hit, WEAPONS.shotgun.dmg);
      hit.vx += Math.cos(a) * 260;
      hit.vy += Math.sin(a) * 260 - 90;
      hit.grounded = false;
      break;
    }
  }
  useAmmo('shotgun');
  shotsLeft--;
  if (shotsLeft > 0) {
    if (teams[turnTeam].isAI) {
      after(0.5, () => {
        if (state === 'play' && activeWorm === w && !w.dead) fireShotgun(w);
        else endTurn();
      });
    } else {
      showHint('Recharge… 2e tir !');
      after(0.55, () => hideHint());
    }
  } else {
    beginFireState();
    after(0.8, endTurn);
  }
}
function callAirstrike(tx) {
  useAmmo('strike');
  SFX.play('shoot');
  for (let i = 0; i < 5; i++) {
    after(i * 0.14, () => {
      const bx = clamp(tx + rand(-70, 70), 30, WORLD_W - 30);
      projectiles.push(new Projectile('bomb', bx + wind * 20, Math.max(20, cam.y - 420), wind * 35 + rand(-12, 12), 120, null));
    });
  }
  beginFireState();
}
function useAmmo(type) {
  const def = WEAPONS[type];
  if (def.ammoKey) teams[turnTeam].ammo[def.ammoKey] = Math.max(0, teams[turnTeam].ammo[def.ammoKey] - 1);
}
function beginFireState() {
  if (state !== 'play') return;
  state = 'fire';
  settleAt = 0.65;
}

// ===== tours =====
function startGame() {
  gameSeq++;
  paused = false;
  timers = []; parts = []; floats = []; projectiles = [];
  waterY = WATER_START;
  turnCount = 0;
  genTerrain();
  genBackdrop();
  spawnTeams();
  turnTeam = randi(0, teams.length - 1);
  state = 'play';
  camShake = 0;
  startTurn();
  ui.showScreen(null);
}

function startTurn() {
  turnCount++;
  if (turnCount > 8) waterY = Math.max(WORLD_H * 0.62, waterY - 2.5);
  if (turnCount % 4 === 0) {
    for (const t of teams) {
      const k = pick(AMMO_KEYS);
      t.ammo[k]++;
    }
  }
  const aliveTeams = teams.filter(t => aliveWormsOf(t.idx).length > 0);
  if (aliveTeams.length <= 1) { endGame(aliveTeams[0] || null); return; }
  let guard = 0;
  do {
    turnTeam = (turnTeam + 1) % teams.length;
    guard++;
  } while (aliveWormsOf(turnTeam).length === 0 && guard < 20);
  const pool = aliveWormsOf(turnTeam);
  const team = teams[turnTeam];
  team.wormCursor = (team.wormCursor + 1) % pool.length;
  activeWorm = pool[team.wormCursor];
  activeWorm.aimAngle = activeWorm.dir > 0 ? -Math.PI / 4 : Math.PI + Math.PI / 4;
  wind = rand(-1, 1);
  turnTimer = TURN_TIME;
  curWeapon = 'bazooka';
  charging = false; chargePow = 0;
  turnEnding = false;
  aiPlanned = false; aiPhase = 'idle'; aiDir = 0;
  input.moveX = 0;
  state = 'play';
  showBanner(TEAM_DEFS[turnTeam].name + ' !', activeWorm.name + (team.isAI ? ' (IA)' : ''));
  buildWeaponPanel();
  updateTeamsBar();
}

function endTurn() {
  if (turnEnding) return;
  if (state !== 'play' && state !== 'fire') return;
  turnEnding = true;
  charging = false;
  state = 'settle';
  settleAt = 0.5;
}

function resolveTurn() {
  for (const w of worms) {
    if (!w.dead && w.hp <= 0) killWorm(w);
  }
  const aliveTeams = teams.filter(t => aliveWormsOf(t.idx).length > 0);
  if (aliveTeams.length <= 1) { endGame(aliveTeams[0] || null); return; }
  after(0.7, startTurn);
  state = 'waiting';
}

function killWorm(w) {
  w.dead = true;
  SFX.play('death');
  addFloat(w.x, w.y - 26, '💀 ' + w.name, '#ccc');
  if (w.y < waterY - 10) {
    let gy = w.y;
    let up = 0;
    while (solid(w.x, gy + 6) && up++ < 30) gy -= 1;
    graves.push({ x: w.x, y: gy + 6 });
  }
  spawnParts(w.x, w.y, 10, { sp0: 30, sp1: 120, l0: 0.4, l1: 0.9, s0: 2, s1: 5, color: ['#ff8a80', '#e0e0e0'], grav: 350 });
  updateTeamsBar();
}

function endGame(winner) {
  state = 'over';
  ui.gameOver(winner);
}

function checkVictory() {
  if (state === 'over' || !teams.length) return;
  const alive = teams.filter(t => aliveWormsOf(t.idx).length > 0);
  if (alive.length <= 1) endGame(alive[0] || null);
}

// ===== IA =====
function simShot(x, y, ang, pow, type) {
  const def = WEAPONS[type];
  let vx = Math.cos(ang) * (300 + pow * 690);
  let vy = Math.sin(ang) * (300 + pow * 690);
  const dt = 1 / 60;
  for (let t = 0; t < 5; t += dt) {
    vx += wind * (def.wind || 0) * dt;
    vy += PROJ_GRAV * dt;
    x += vx * dt; y += vy * dt;
    if (x < 0 || x > WORLD_W || y > WORLD_H) return { x, y };
    if (y > waterY) return { x, y };
    if (t > 0.12 && solid(x, y)) return { x, y };
  }
  return { x, y };
}

function aiPlan() {
  const w = activeWorm;
  if (!w || w.dead) { endTurn(); return; }
  const enemies = worms.filter(o => !o.dead && o.team !== w.team);
  if (enemies.length === 0) { endTurn(); return; }
  const target = enemies.reduce((a, b) =>
    Math.hypot(b.x - w.x, b.y - w.y) < Math.hypot(a.x - w.x, a.y - w.y) ? b : a);
  const dist = Math.hypot(target.x - w.x, target.y - w.y);
  const D = DIFF[opts.diff];
  const ammo = teams[turnTeam].ammo;

  let weapon = 'bazooka';
  if (dist < 55 && ammo.dynamite > 0) weapon = 'dynamite';
  else if (dist < 320 && ammo.holy > 0 && Math.random() < 0.5) weapon = 'holy';
  else if (dist < 300 && losClear(w.x, w.y, target.x, target.y) && Math.random() < 0.6) weapon = 'shotgun';
  else if (dist > 420 && ammo.strike > 0 && Math.random() < 0.3) weapon = 'strike';
  else if (dist < 480 && Math.random() < 0.35) weapon = 'grenade';

  if (weapon === 'dynamite') {
    curWeapon = 'dynamite';
    w.dir = target.x > w.x ? 1 : -1;
    after(0.3, () => { if (state === 'play') { dropDynamite(w); } else endTurn(); });
    return;
  }
  if (weapon === 'strike') {
    curWeapon = 'strike';
    after(0.4, () => {
      if (state === 'play') callAirstrike(clamp(target.x + rand(-1, 1) * (60 - opts.diff * 15), 30, WORLD_W - 30));
      else endTurn();
    });
    return;
  }

  const isShot = weapon === 'shotgun';
  let bestScore = Infinity, best = null;
  const baseAng = Math.atan2(target.y - w.y, target.x - w.x);
  const cands = [];
  if (isShot) {
    cands.push({ ang: baseAng, pow: 1 });
  } else {
    for (let i = 0; i < D.cands; i++) {
      cands.push({
        ang: baseAng + rand(-1.35, 1.35),
        pow: rand(0.3, 1),
      });
    }
    for (const p of [0.5, 0.75, 1]) {
      cands.push({ ang: -Math.PI / 4 + (target.x < w.x ? Math.PI : 0), pow: p });
    }
  }
  for (const c of cands) {
    const imp = isShot
      ? { x: w.x + Math.cos(c.ang) * dist, y: w.y + Math.sin(c.ang) * dist }
      : simShot(w.x, w.y, c.ang, c.pow, weapon);
    let score = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - imp.x, e.y - imp.y) + (e === target ? 0 : 40);
      if (d < score) score = d;
    }
    if (score < bestScore) { bestScore = score; best = c; }
  }
  if (!best) { endTurn(); return; }

  const selfDist = Math.hypot(best.ang === undefined ? 0 : 0, 0);
  const needWalk = !isShot && bestScore > 130 && Math.random() < D.walk;
  if (needWalk) {
    aiPhase = 'walk';
    aiDir = target.x > w.x ? 1 : -1;
    aiWalkT = rand(1.0, 1.8);
    w.dir = aiDir;
    after(aiWalkT + 0.3, () => {
      aiPhase = 'idle';
      aiDir = 0;
      aiFire(w, target, enemies, weapon, D, isShot);
    });
  } else {
    after(0.35, () => aiFire(w, target, enemies, weapon, D, isShot));
  }
}

function aiFire(w, target, enemies, weapon, D, isShot) {
  if (state !== 'play' || w !== activeWorm || w.dead) { endTurn(); return; }
  if (isShot) {
    if (!losClear(w.x, w.y, target.x, target.y) || teams[turnTeam].ammo.shotgun <= 0) {
      weapon = 'bazooka';
      aiFire(w, target, enemies, 'bazooka', D, false);
      return;
    }
    curWeapon = 'shotgun';
    shotsLeft = Math.min(2, teams[turnTeam].ammo.shotgun + 0) + 0;
    shotsLeft = 2;
    w.dir = target.x > w.x ? 1 : -1;
    w.aimAngle = Math.atan2(target.y - w.y, target.x - w.x) + rand(-1, 1) * D.errA;
    fireShotgun(w);
    return;
  }
  let bestScore = Infinity, best = null;
  const baseAng = Math.atan2(target.y - w.y, target.x - w.x);
  for (let i = 0; i < D.cands; i++) {
    const c = { ang: baseAng + rand(-1.35, 1.35), pow: rand(0.3, 1) };
    const imp = simShot(w.x, w.y, c.ang, c.pow, weapon);
    let score = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - imp.x, e.y - imp.y) + (e === target ? 0 : 40);
      if (d < score) score = d;
    }
    if (score < bestScore) { bestScore = score; best = c; }
  }
  if (!best) { endTurn(); return; }
  best.ang += rand(-1, 1) * D.errA;
  best.pow = clamp(best.pow + rand(-1, 1) * D.errP, 0.15, 1);
  curWeapon = weapon;
  w.dir = Math.cos(best.ang) >= 0 ? 1 : -1;
  w.aimAngle = best.ang;
  launchProjectile(w, best.ang, best.pow, weapon);
}

function losClear(x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.ceil(d / 4);
  for (let i = 1; i < steps; i++) {
    const x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps;
    if (solid(x, y)) return false;
  }
  return true;
}

// ===== entrées =====
let joyId = null, aimId = null, joyOrigin = null;

function screenToWorld(sx, sy) {
  return {
    x: cam.x + (sx - cssW / 2) / cam.zoom,
    y: cam.y + (sy - cssH / 2) / cam.zoom,
  };
}

function setAimFromScreen(sx, sy) {
  if (!activeWorm || teams[turnTeam].isAI) return;
  const p = screenToWorld(sx, sy);
  const dx = p.x - activeWorm.x, dy = p.y - activeWorm.y;
  if (Math.hypot(dx, dy) < 4) return;
  activeWorm.aimAngle = Math.atan2(dy, dx);
  activeWorm.dir = Math.cos(activeWorm.aimAngle) >= 0 ? 1 : -1;
}

cv.addEventListener('pointerdown', e => {
  SFX.init();
  if (state !== 'play' || !activeWorm || teams[turnTeam].isAI) return;
  const def = WEAPONS[curWeapon];
  if (def.target) {
    const p = screenToWorld(e.clientX, e.clientY);
    callAirstrike(clamp(p.x, 30, WORLD_W - 30));
    hideHint();
  } else if (e.clientX < cssW * 0.4 && joyId === null) {
    joyId = e.pointerId;
    joyOrigin = { x: e.clientX, y: e.clientY };
    joyVisual.style.display = 'block';
    joyVisual.style.left = e.clientX + 'px';
    joyVisual.style.top = e.clientY + 'px';
    joyKnob.style.transform = 'translate(-50%,-50%)';
  } else if (aimId === null) {
    aimId = e.pointerId;
    setAimFromScreen(e.clientX, e.clientY);
  }
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId === joyId && joyOrigin) {
    let dx = e.clientX - joyOrigin.x;
    const max = 42;
    dx = clamp(dx, -max, max);
    input.moveX = Math.abs(dx) < 6 ? 0 : dx / max;
    joyKnob.style.transform = `translate(calc(-50% + ${dx}px), -50%)`;
  } else if (e.pointerId === aimId) {
    setAimFromScreen(e.clientX, e.clientY);
  }
});
function releasePointer(e) {
  if (e.pointerId === joyId) {
    joyId = null; joyOrigin = null; input.moveX = 0;
    joyVisual.style.display = 'none';
  }
  if (e.pointerId === aimId) aimId = null;
}
cv.addEventListener('pointerup', releasePointer);
cv.addEventListener('pointercancel', releasePointer);

btnFire.addEventListener('pointerdown', e => {
  e.preventDefault();
  SFX.init();
  btnFire.setPointerCapture(e.pointerId);
  if (state !== 'play' || !activeWorm || teams[turnTeam].isAI || turnEnding) return;
  const def = WEAPONS[curWeapon];
  if (def.ammoKey && teams[turnTeam].ammo[def.ammoKey] <= 0) { showHint('Plus de munitions !'); after(1.2, hideHint); return; }
  if (def.shot) {
    if (shotsLeft > 0) fireShotgun(activeWorm);
  } else if (def.target) {
    showHint('✈️ Touche la carte pour cibler');
  } else if (def.drop) {
    dropDynamite(activeWorm);
  } else {
    charging = true; chargePow = 0;
    btnFire.classList.add('charging');
  }
});
function fireRelease() {
  btnFire.classList.remove('charging');
  if (!charging) return;
  charging = false;
  if (state === 'play' && activeWorm && !teams[turnTeam].isAI && !turnEnding) {
    launchProjectile(activeWorm, activeWorm.aimAngle, Math.max(0.12, chargePow));
  }
}
btnFire.addEventListener('pointerup', fireRelease);
btnFire.addEventListener('pointercancel', fireRelease);

btnJump.addEventListener('pointerdown', e => {
  e.preventDefault();
  SFX.init();
  if (state === 'play' && activeWorm && !teams[turnTeam].isAI) doJump(activeWorm);
});

btnWeapons.addEventListener('pointerdown', e => {
  e.preventDefault();
  SFX.init();
  SFX.play('select');
  elWeapons.classList.toggle('hidden');
  buildWeaponPanel();
});
btnSkip.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (state === 'play' && !turnEnding) endTurn();
});
btnSound.addEventListener('pointerdown', e => {
  e.preventDefault();
  SFX.init();
  SFX.on = !SFX.on;
  btnSound.textContent = SFX.on ? '🔊' : '🔇';
});
btnMenu.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (state === 'menu' || state === 'over') return;
  paused = true;
  ui.showScreen('pause');
});

// clavier (test desktop)
const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = true;
  SFX.init();
  if (e.code === 'Space' && state === 'play' && activeWorm && !teams[turnTeam].isAI) {
    e.preventDefault();
    const def = WEAPONS[curWeapon];
    if (def.shot) { if (shotsLeft > 0) fireShotgun(activeWorm); }
    else if (def.drop) dropDynamite(activeWorm);
    else if (!def.target && !charging) { charging = true; chargePow = 0; btnFire.classList.add('charging'); }
  }
  if (e.code === 'KeyW' || e.code === 'ArrowUp') { if (state === 'play' && activeWorm && !teams[turnTeam].isAI) doJump(activeWorm); }
  if (e.code >= 'Digit1' && e.code <= 'Digit6' && state === 'play' && !teams[turnTeam].isAI) {
    const ks = Object.keys(WEAPONS);
    selectWeapon(ks[+e.code.slice(5) - 1] || 'bazooka');
  }
  if (e.code === 'KeyN' && state === 'play') endTurn();
});
addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'Space') fireRelease();
});
cv.addEventListener('mousedown', e => {
  if (state !== 'play' || !activeWorm || teams[turnTeam].isAI) return;
  if (WEAPONS[curWeapon].target) {
    const p = screenToWorld(e.clientX, e.clientY);
    callAirstrike(clamp(p.x, 30, WORLD_W - 30));
  }
});
cv.addEventListener('mousemove', e => {
  if (e.buttons === 1 && state === 'play' && activeWorm && !teams[turnTeam].isAI) setAimFromScreen(e.clientX, e.clientY);
});

function keyboardMove() {
  let mv = 0;
  if (keys['ArrowLeft'] || keys['KeyA']) mv -= 1;
  if (keys['ArrowRight'] || keys['KeyD']) mv += 1;
  return mv;
}

// ===== UI =====
function showBanner(main, sub) {
  elBanner.innerHTML = main + (sub ? '<small>' + sub + '</small>' : '');
  elBanner.classList.add('show');
  after(1.6, () => elBanner.classList.remove('show'));
}
function showHint(t) { elHint.textContent = t; elHint.classList.add('show'); }
function hideHint() { elHint.classList.remove('show'); }

function updateTeamsBar() {
  elTeams.innerHTML = '';
  for (const t of teams) {
    const maxHp = opts.wormsPer * 100;
    const hp = worms.filter(w => w.team === t.idx).reduce((s, w) => s + (w.dead ? 0 : w.hp), 0);
    const div = document.createElement('div');
    div.className = 'tp';
    div.innerHTML = `<span class="dot" style="background:${t.color}"></span>${t.name}
      <span class="bar"><i style="width:${(hp / maxHp) * 100}%;background:${t.color}"></i></span>
      <span>${hp}</span>`;
    elTeams.appendChild(div);
  }
}

function selectWeapon(k) {
  if (!WEAPONS[k]) return;
  const def = WEAPONS[k];
  if (def.ammoKey && teams[turnTeam].ammo[def.ammoKey] <= 0) return;
  curWeapon = k;
  SFX.play('select');
  if (def.target) showHint('✈️ Touche la carte pour cibler'); else hideHint();
  buildWeaponPanel();
}

function buildWeaponPanel() {
  elWeapons.innerHTML = '';
  const isPlayerTurn = state === 'play' && !teams[turnTeam].isAI;
  Object.entries(WEAPONS).forEach(([k, def], i) => {
    if (def.hidden) return;
    const b = document.createElement('button');
    b.className = 'wbtn' + (k === curWeapon ? ' sel' : '');
    const ammo = def.ammoKey ? teams[turnTeam].ammo[def.ammoKey] : Infinity;
    if (ammo <= 0) b.classList.add('empty');
    b.innerHTML = `<span class="ico">${def.icon}</span>${def.name}
      <span class="ammo">${ammo === Infinity ? '∞' : 'x' + ammo} · ${i + 1}</span>`;
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!isPlayerTurn) return;
      selectWeapon(k);
    });
    elWeapons.appendChild(b);
  });
}

const ui = {
  showScreen(name) {
    el('menu').classList.toggle('hidden', name !== 'menu');
    el('pause').classList.toggle('hidden', name !== 'pause');
    el('gameover').classList.toggle('hidden', name !== 'over');
  },
  gameOver(winner) {
    el('go-title').textContent = winner ? '🏆 ' + winner.name + ' gagnent !' : '☠️ Égalité !';
    el('go-sub').textContent = winner
      ? (winner.isAI ? "L'IA t'a eu cette fois…" : 'Belle victoire vermineuse !')
      : 'Personne ne survit.';
    this.showScreen('over');
  },
};

function wireMenu() {
  document.querySelectorAll('.opt-btns').forEach(group => {
    group.querySelectorAll('button').forEach(b => {
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        SFX.init();
        group.querySelectorAll('button').forEach(x => x.classList.remove('sel'));
        b.classList.add('sel');
        const g = group.id;
        if (g === 'opt-worms') opts.wormsPer = +b.dataset.v;
        if (g === 'opt-teams') opts.teams = +b.dataset.v;
        if (g === 'opt-diff') opts.diff = +b.dataset.v;
        SFX.play('select');
      });
    });
  });
  el('btn-play').addEventListener('pointerdown', e => { e.preventDefault(); SFX.init(); startGame(); });
  el('btn-resume').addEventListener('pointerdown', e => { e.preventDefault(); paused = false; ui.showScreen(null); });
  el('btn-restart').addEventListener('pointerdown', e => { e.preventDefault(); startGame(); });
  el('btn-quit').addEventListener('pointerdown', e => { e.preventDefault(); paused = false; state = 'menu'; ui.showScreen('menu'); });
  el('btn-again').addEventListener('pointerdown', e => { e.preventDefault(); startGame(); });
  el('btn-menu2').addEventListener('pointerdown', e => { e.preventDefault(); paused = false; state = 'menu'; ui.showScreen('menu'); });
}

// ===== boucle =====
let frameCount = 0, lastT = 0;

function update(dt) {
  for (let i = timers.length - 1; i >= 0; i--) {
    timers[i].t -= dt;
    if (timers[i].t <= 0) { const f = timers[i].fn; timers.splice(i, 1); f(); }
  }
  camShake = Math.max(0, camShake - dt * 40);

  if (state === 'play') {
    turnTimer -= dt;
    if (charging) chargePow = Math.min(1, chargePow + dt / 1.15);
    const isAI = teams.length && teams[turnTeam].isAI;
    if (isAI && !aiPlanned) { aiPlanned = true; after(0.9, aiPlan); }
    if (activeWorm && !activeWorm.dead) {
      let mv = 0;
      if (isAI) {
        mv = aiPhase === 'walk' ? aiDir : 0;
      } else if (joyId !== null) {
        mv = input.moveX;
      } else {
        mv = keyboardMove();
      }
      if (Math.abs(mv) > 0.05) {
        if (activeWorm.grounded) walkStep(activeWorm, mv);
        else activeWorm.dir = mv > 0 ? 1 : -1;
      }
    }
    if (turnTimer <= 0) {
      if (charging) fireRelease();
      showBanner('Temps écoulé !');
      endTurn();
    }
  }

  if (state === 'play' || state === 'fire' || state === 'settle' || state === 'waiting') {
    for (const w of worms) physicsWorm(w, dt);
    for (let i = projectiles.length - 1; i >= 0; i--) {
      projectiles[i].update(dt);
      if (projectiles[i].dead) projectiles.splice(i, 1);
    }
  }

  if (state === 'fire') {
    settleAt -= dt;
    const calm = projectiles.length === 0 &&
      worms.every(w => w.dead || (Math.abs(w.vy) < 40 && Math.abs(w.vx) < 8 && w.y < waterY + 6));
    if (calm && settleAt <= 0) resolveTurn();
  }

  if (state === 'settle') {
    settleAt -= dt;
    if (settleAt <= 0 && projectiles.length === 0) resolveTurn();
  }

  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.vy += p.grav * dt;
    p.vx *= Math.pow(p.drag, dt * 60);
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i];
    f.life -= dt; f.y -= 26 * dt;
    if (f.life <= 0) floats.splice(i, 1);
  }
  for (const c of clouds) {
    c.x += c.spd * dt;
    if (c.x > WORLD_W + 200) c.x = -200;
  }

  let fx = cam.x, fy = cam.y;
  if (state === 'fire' && projectiles.length) {
    const p = projectiles[0];
    fx = p.x; fy = p.y - 40;
  } else if (activeWorm && !activeWorm.dead) {
    fx = activeWorm.x; fy = activeWorm.y - 70;
  }
  cam.zoom = clamp(cssH / VIEW_H, 0.35, 1.1);
  const vw = cssW / cam.zoom / 2, vh = cssH / cam.zoom / 2;
  fx = vw * 2 >= WORLD_W ? WORLD_W / 2 : clamp(fx, vw, WORLD_W - vw);
  fy = clamp(fy, vh * 0.9, WORLD_H - vh);
  const k = Math.min(1, dt * 4.5);
  cam.x += (fx - cam.x) * k;
  cam.y += (fy - cam.y) * k;

  if (frameCount % 12 === 0 && teams.length) {
    elTimer.textContent = state === 'play' ? Math.max(0, Math.ceil(turnTimer)) : '–';
    elTimer.classList.toggle('low', state === 'play' && turnTimer < 10);
    const n = Math.ceil(Math.abs(wind) * 3);
    elWind.textContent = 'Vent ' + (wind >= 0 ? '→'.repeat(Math.max(1, n)) : '←'.repeat(Math.max(1, n)));
  }
  frameCount++;
}

function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, cssH);
  g.addColorStop(0, '#2a6fb5');
  g.addColorStop(0.55, '#8ecae6');
  g.addColorStop(1, '#dff3ff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cssW, cssH);

  const sunX = cssW * 0.82 - cam.x * 0.03, sunY = cssH * 0.16 - cam.y * 0.02;
  const sg = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 70);
  sg.addColorStop(0, 'rgba(255,240,180,0.95)');
  sg.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(sunX - 70, sunY - 70, 140, 140);
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(sunX, sunY, 22, 0, TAU); ctx.fill();

  for (const c of clouds) {
    const sxp = ((c.x - cam.x * 0.18) % (WORLD_W + 400) + WORLD_W + 400) % (WORLD_W + 400) - 200;
    const syp = c.y * cam.zoom * 0.8 + cssH * 0.04 - cam.y * 0.06;
    drawCloud(sxp, syp, c.s);
  }
  drawHills(hillFar, 0.25, 0.9);
  drawHills(hillNear, 0.45, 0.7);

  ctx.save();
  const shx = (Math.random() * 2 - 1) * camShake;
  const shy = (Math.random() * 2 - 1) * camShake;
  ctx.translate(cssW / 2, cssH / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-(cam.x + shx), -(cam.y + shy));

  const vw = cssW / cam.zoom, vh = cssH / cam.zoom;
  const sx = clamp(cam.x - vw / 2 - 2, 0, WORLD_W);
  const sy = clamp(cam.y - vh / 2 - 2, 0, WORLD_H);
  const sw = Math.min(WORLD_W - sx, vw + 4), sh = Math.min(WORLD_H - sy, vh + 4);
  ctx.drawImage(tcv, sx, sy, sw, sh, sx, sy, sw, sh);

  for (const gr of graves) drawGrave(gr);
  for (const w of worms) drawWorm(w);
  for (const p of projectiles) p.draw();
  for (const p of parts) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawWater();
  for (const f of floats) {
    ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(f.txt, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.txt, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  if (state === 'play' && activeWorm && !activeWorm.dead && !teams[turnTeam].isAI) {
    drawAimUI(activeWorm);
  }
  ctx.restore();
}

function drawCloud(x, y, s) {
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(x, y, 22 * s, 0, TAU);
  ctx.arc(x + 24 * s, y - 8 * s, 18 * s, 0, TAU);
  ctx.arc(x + 46 * s, y, 20 * s, 0, TAU);
  ctx.arc(x + 24 * s, y + 8 * s, 20 * s, 0, TAU);
  ctx.fill();
}

function drawHills(img, par, alpha) {
  if (!img) return;
  const sc = cam.zoom * 1.4;
  const w = img.width * sc, h = img.height * sc;
  let ox = (-cam.x * par) % w;
  if (ox > 0) ox -= w;
  const baseY = (WATER_START + 30 - cam.y) * cam.zoom + cssH / 2;
  ctx.globalAlpha = alpha;
  for (let x = ox - w; x < cssW + w; x += w) {
    ctx.drawImage(img, x, baseY - h, w, h);
  }
  ctx.globalAlpha = 1;
}

function drawWater() {
  const t = performance.now() / 1000;
  const x0 = cam.x - 1400, x1 = cam.x + 1400;
  ctx.beginPath();
  ctx.moveTo(x0, WORLD_H + 60);
  for (let x = x0; x <= x1; x += 24) {
    const y = waterY + Math.sin(x * 0.018 + t * 2.2) * 3 + Math.sin(x * 0.045 - t * 1.4) * 2;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(x1, WORLD_H + 60);
  ctx.closePath();
  const wg = ctx.createLinearGradient(0, waterY - 8, 0, waterY + 120);
  wg.addColorStop(0, 'rgba(64,164,223,0.82)');
  wg.addColorStop(1, 'rgba(13,71,161,0.94)');
  ctx.fillStyle = wg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = x0; x <= x1; x += 24) {
    const y = waterY + Math.sin(x * 0.018 + t * 2.2) * 3 + Math.sin(x * 0.045 - t * 1.4) * 2;
    x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawGrave(gr) {
  ctx.save();
  ctx.translate(gr.x, gr.y);
  ctx.fillStyle = '#90a4ae';
  ctx.beginPath();
  ctx.moveTo(-8, 0);
  ctx.lineTo(-8, -12);
  ctx.arc(0, -12, 8, Math.PI, 0);
  ctx.lineTo(8, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#546e7a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = '#eceff1';
  ctx.beginPath();
  ctx.moveTo(0, -14); ctx.lineTo(0, -6);
  ctx.moveTo(-4, -11); ctx.lineTo(4, -11);
  ctx.stroke();
  ctx.restore();
}

function drawWorm(w) {
  if (w.dead) return;
  const team = teams[w.team];
  ctx.save();
  ctx.translate(w.x, w.y);
  const bob = w.grounded && Math.abs(w.vx) < 4 ? Math.sin(performance.now() / 400 + w.blink) * 0.8 : 0;
  ctx.translate(0, bob);
  ctx.fillStyle = '#8d6e63';
  ctx.beginPath();
  ctx.ellipse(-w.dir * 4, 6, 4, 2.5, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(w.dir * 4, 6, 4, 2.5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f8a8c2';
  ctx.beginPath();
  ctx.ellipse(0, 0, WORM_R, WORM_R - 1.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,40,70,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#fbd3e0';
  ctx.beginPath();
  ctx.ellipse(w.dir * 3, 2, 4, 3, 0, 0, TAU);
  ctx.fill();
  const look = Math.atan2(Math.sin(w.aimAngle), Math.cos(w.aimAngle));
  const ex = w.dir * 2.5, ey = -4;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(ex - 3, ey, 3, 0, TAU); ctx.arc(ex + 3, ey, 3, 0, TAU); ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(ex - 3 + Math.cos(look) * 1.4, ey + Math.sin(look) * 1.4, 1.4, 0, TAU);
  ctx.arc(ex + 3 + Math.cos(look) * 1.4, ey + Math.sin(look) * 1.4, 1.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = team.color;
  ctx.beginPath();
  ctx.ellipse(0, -WORM_R + 1.5, WORM_R - 1, 2.6, 0, Math.PI, TAU);
  ctx.fill();
  ctx.fillRect(-WORM_R + 2, -WORM_R, 3, 4);
  ctx.restore();

  ctx.font = 'bold 12px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.strokeText(w.hp, w.x, w.y - 20);
  ctx.fillStyle = team.color;
  ctx.fillText(w.hp, w.x, w.y - 20);

  if (w === activeWorm && (state === 'play' || state === 'fire')) {
    const t = performance.now() / 1000;
    const ay = w.y - 34 + Math.sin(t * 5) * 3;
    ctx.fillStyle = team.color;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w.x - 7, ay - 8);
    ctx.lineTo(w.x + 7, ay - 8);
    ctx.lineTo(w.x, ay);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawAimUI(w) {
  const def = WEAPONS[curWeapon];
  if (def.target) return;
  const pow = charging ? Math.max(0.12, chargePow) : 0.55;
  const a = w.aimAngle;
  const cx = w.x + Math.cos(a) * 70, cy = w.y + Math.sin(a) * 70;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 9, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 13, cy); ctx.lineTo(cx - 5, cy);
  ctx.moveTo(cx + 5, cy); ctx.lineTo(cx + 13, cy);
  ctx.moveTo(cx, cy - 13); ctx.lineTo(cx, cy - 5);
  ctx.moveTo(cx, cy + 5); ctx.lineTo(cx, cy + 13);
  ctx.stroke();
  if (def.lob) {
    let x = w.x + Math.cos(a) * 14, y = w.y + Math.sin(a) * 14;
    let vx = Math.cos(a) * (300 + pow * 690), vy = Math.sin(a) * (300 + pow * 690);
    const dt = 1 / 60;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 40; i++) {
      vx += wind * (def.wind || 0) * dt;
      vy += PROJ_GRAV * dt;
      x += vx * dt; y += vy * dt;
      if (solid(x, y) || y > waterY || x < 0 || x > WORLD_W) break;
      if (i % 4 === 0) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, TAU);
        ctx.fill();
      }
    }
  }
  if (charging) {
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(w.x, w.y, 17, 0, TAU);
    ctx.stroke();
    const hue = 120 - chargePow * 120;
    ctx.strokeStyle = 'hsl(' + hue + ',90%,55%)';
    ctx.beginPath();
    ctx.arc(w.x, w.y, 17, -Math.PI / 2, -Math.PI / 2 + TAU * chargePow);
    ctx.stroke();
  }
}

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  cssW = window.innerWidth;
  cssH = window.innerHeight;
  cv.width = Math.round(cssW * dpr);
  cv.height = Math.round(cssH * dpr);
}

function loop(t) {
  const dt = Math.min(0.033, (t - lastT) / 1000) || 0.016;
  lastT = t;
  if (state !== 'menu' && !paused) update(dt);
  render();
  requestAnimationFrame(loop);
}

function init() {
  resize();
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 250));
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('gesturestart', e => e.preventDefault());
  wireMenu();
  genTerrain();
  genBackdrop();
  spawnTeams();
  updateTeamsBar();
  buildWeaponPanel();
  requestAnimationFrame(loop);
}

init();
})();
