// Game rules: snakes, fighting, growth, levels. No graphics in here, so it can be tested on its own.
import { rng, clamp, lerp, smooth, wrapAngle } from './rng.js';
import { EDGE } from './world.js';
import { SNAKES } from './meta.js';

export const STEP = 0.35, CAP = 640;

// c1 back, c2 markings, c3 belly; pattern: 0 diamonds, 1 bands, 2 blotches, 3 stripe, 4 speckled
export const SPECIES = {
  // yours to buy (some also live wild)
  boa: { name: 'Sand Boa', c: [[0.24, 0.10, 0.035], [0.045, 0.022, 0.014], [0.62, 0.45, 0.25]], pattern: 0, bold: 1, eye: 0 },
  albino: { name: 'Albino Python', c: [[0.72, 0.60, 0.40], [0.70, 0.33, 0.045], [0.82, 0.76, 0.64]], pattern: 2, bold: 1, eye: 2 },
  taipan: { name: 'Inland Taipan', c: [[0.34, 0.155, 0.03], [0.022, 0.014, 0.012], [0.70, 0.50, 0.17]], pattern: 4, bold: 1, eye: 2 },
  titanoboa: { name: 'Titanoboa', c: [[0.105, 0.085, 0.040], [0.014, 0.012, 0.010], [0.50, 0.36, 0.14]], pattern: 2, bold: 1, eye: 0 },
  // the food chain, smallest to largest
  thread: { name: 'Thread Snake', c: [[0.34, 0.20, 0.13], [0.16, 0.085, 0.06], [0.60, 0.44, 0.33]], pattern: 3, bold: 0.05, eye: 0, size: 0.6, hp: 0.5, dmg: 0.45, speed: 1.08 },
  viper: { name: 'Sand Viper', c: [[0.42, 0.24, 0.10], [0.20, 0.10, 0.045], [0.66, 0.52, 0.34]], pattern: 2, bold: 0.35, eye: 1, size: 0.82, speed: 1.02 },
  sidewinder: { name: 'Sidewinder', c: [[0.47, 0.33, 0.19], [0.27, 0.16, 0.085], [0.72, 0.62, 0.46]], pattern: 4, bold: 0.5, eye: 1, size: 0.9, speed: 1.1 },
  coral: { name: 'Coral Snake', c: [[0.50, 0.035, 0.02], [0.012, 0.012, 0.014], [0.70, 0.52, 0.16]], pattern: 1, bold: 0.55, eye: 2, size: 0.85, venom: 1 },
  racer: { name: 'Ghost Racer', c: [[0.52, 0.47, 0.38], [0.20, 0.17, 0.13], [0.76, 0.72, 0.62]], pattern: 3, bold: 0.4, eye: 0, size: 0.85, speed: 1.17 },
  rattler: { name: 'Diamondback', c: [[0.30, 0.225, 0.14], [0.085, 0.055, 0.035], [0.62, 0.54, 0.38]], pattern: 0, bold: 0.7, eye: 0, size: 1.05, venom: 0.5 },
  mamba: { name: 'Jade Mamba', c: [[0.10, 0.20, 0.055], [0.03, 0.075, 0.02], [0.46, 0.52, 0.22]], pattern: 4, bold: 0.8, eye: 1, speed: 1.12, venom: 1 },
  cobra: { name: 'King Cobra', c: [[0.022, 0.020, 0.021], [0.034, 0.029, 0.025], [0.50, 0.40, 0.23]], pattern: 1, bold: 0.9, eye: 2, size: 1.12, venom: 0.8, hood: 1 },
  python: { name: 'Rock Python', c: [[0.23, 0.155, 0.075], [0.055, 0.035, 0.022], [0.58, 0.47, 0.29]], pattern: 2, bold: 0.75, eye: 0, size: 1.55, hp: 1.9, dmg: 1.3, speed: 0.84 },
  colossus: { name: 'Colossus', c: [[0.16, 0.125, 0.085], [0.035, 0.027, 0.022], [0.44, 0.35, 0.23]], pattern: 0, bold: 1.1, eye: 1, size: 2.35, hp: 3, dmg: 1.6, speed: 0.68 },
  alpha: { name: 'Titan', c: [[0.13, 0.022, 0.014], [0.012, 0.009, 0.009], [0.46, 0.26, 0.10]], pattern: 0, bold: 1.2, eye: 2, size: 1.6, hp: 2.1, dmg: 1.15, venom: 0.7 },
};
export const UPGRADES = [
  { id: 'fangs', name: 'Longer Fangs', text: '+20% bite damage' },
  { id: 'scales', name: 'Iron Scales', text: 'Take 14% less damage' },
  { id: 'muscle', name: 'Coiled Muscle', text: '+8% speed' },
  { id: 'venom', name: 'Venom Glands', text: 'Bites poison for 3 seconds' },
  { id: 'heart', name: 'Second Heart', text: '+22% health' },
  { id: 'regen', name: 'Shed Skin', text: 'Heal faster all the time' },
  { id: 'lunge', name: 'Spring Strike', text: 'Strike further, recover sooner' },
  { id: 'hunger', name: 'Deep Hunger', text: '+20% growth from every kill' },
  { id: 'jaws', name: 'Unhinged Jaw', text: 'Swallow bigger snakes whole' },
];
export const MAX_RANK = 5;
export const xpNeed = (lv) => Math.round(30 + 22 * lv ** 1.35);

export class Snake {
  constructor(id, kind, level, x, z, yaw, mod) {
    Object.assign(this, { id, kind, sp: SPECIES[kind], level, x, z, yaw, up: {}, dead: false, boss: kind === 'alpha', giant: kind === 'colossus', frac: 0 });
    this.mod = mod || this.sp; // stats come from the shop for you, from the species for everyone else
    this.y = 0; this.speed = 0; this.stamina = 1; this.mouth = 0; this.rear = 0; this.hurt = 0; this.stun = 0;
    this.strikeT = 0; this.strikeCd = 0; this.windup = 0; this.struck = false; this.poison = 0; this.poisonDps = 0; this.slow = 0;
    this.eating = null; this.bulges = []; this.sinceHurt = 99; this.travel = 0;
    this.state = 'wander'; this.target = null; this.think = 0; this.stateT = 0; this.wish = yaw; this.throttle = 0.6; this.orbit = 1; this.sprint = false;
    this.px = new Float32Array(CAP); this.pz = new Float32Array(CAP); this.ph = new Float32Array(CAP); this.head = 0; this.rem = 0;
    this.resize(); this.hp = this.maxHp;
    for (let i = 0; i < CAP; i++) { this.px[i] = x - Math.sin(yaw) * i * STEP; this.pz[i] = z - Math.cos(yaw) * i * STEP; this.ph[i] = -i * STEP * this.waveK(); }
  }
  waveK() { return 6.283 / (this.r * 15 + 2); }
  resize() {
    const l = Math.max(0.4, this.level + this.frac), g = l < 30 ? l : 30 + (l - 30) * 0.5, u = this.up, m = this.mod, size = m.size || 1;
    // the wild gets tougher the deeper you go, so a better snake gets you further
    const deep = this.id === 0 ? 0 : Math.max(0, this.level - 2), wildHp = 1 + 0.05 * deep + 0.0015 * deep * deep, wildBite = 1 + 0.035 * deep + 0.001 * deep * deep;
    this.r = (0.245 + 0.046 * g ** 0.93) * size;
    this.len = Math.min((8 + 1.55 * g) * size ** 0.85, (CAP - 90) * STEP);
    this.maxHp = Math.max(6, Math.round((34 + this.level * 14) * (m.hp || 1) * wildHp * (1 + 0.22 * (u.heart || 0))));
    this.bite = (8 + this.level * 3) * (m.dmg || 1) * wildBite * (1 + 0.2 * (u.fangs || 0));
    this.baseSpeed = (10.5 + Math.min(this.r, 2.6) * 3) * (m.speed || 1) * (1 + 0.08 * (u.muscle || 0));
    this.reach = (5.6 + this.r * 6) * (1 + 0.18 * (u.lunge || 0));
  }
  rewave() { for (let i = 1; i < CAP; i++) this.ph[(this.head + i) % CAP] = this.ph[this.head] - i * STEP * this.waveK(); }
  push(x, z) {
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (d < 1e-6) return;
    let left = d, cx = this.x, cz = this.z; const ux = dx / d, uz = dz / d;
    while (this.rem + left >= STEP) {
      const t = STEP - this.rem; cx += ux * t; cz += uz * t; left -= t; this.rem = 0;
      const old = this.ph[this.head];
      this.head = (this.head + CAP - 1) % CAP; this.px[this.head] = cx; this.pz[this.head] = cz; this.ph[this.head] = old + STEP * this.waveK();
    }
    this.rem += left; this.x = x; this.z = z; this.travel += d;
  }
  // Point on the body, `d` metres behind the head. The curve stays put on the ground, like a real slither.
  at(d, out) {
    const { px, pz, ph, head } = this; let x, z, p, nx, nz;
    if (d <= this.rem) {
      const t = this.rem > 1e-5 ? d / this.rem : 0; x = lerp(this.x, px[head], t); z = lerp(this.z, pz[head], t);
      const n = (head + 2) % CAP; nx = this.x - px[n]; nz = this.z - pz[n]; p = ph[head] + (this.rem - d) * this.waveK();
    } else {
      const f = Math.min((d - this.rem) / STEP, CAP - 4), i = f | 0, t = f - i, a = (head + i) % CAP, b = (a + 1) % CAP;
      x = lerp(px[a], px[b], t); z = lerp(pz[a], pz[b], t); p = lerp(ph[a], ph[b], t);
      const m = (head + Math.max(0, i - 2)) % CAP, n = (head + Math.min(CAP - 1, i + 3)) % CAP; nx = px[m] - px[n]; nz = pz[m] - pz[n];
    }
    const l = Math.hypot(nx, nz) || 1, tail = 1 - 0.4 * smooth(this.len * 0.6, this.len, d);
    const amp = Math.sin(p) * this.r * 1.7 * smooth(this.r * 1.5, this.r * 9, d) * tail;
    out.x = x + (nz / l) * amp; out.z = z - (nx / l) * amp; out.fx = nx / l; out.fz = nz / l; return out;
  }
}

const P = { x: 0, z: 0, fx: 0, fz: 0 };
export const edible = (a, b) => !b.dead && !b.boss && b.level <= a.level * (0.62 + 0.05 * (a.up.jaws || 0) + (a.mod.gulp || 0)) + 0.35 && a !== b;

export class Sim {
  constructor(world, opts = {}) {
    this.w = world; this.rand = rng(opts.seed ?? (Math.random() * 2 ** 32)); this.time = 0; this.events = []; this.nextId = 1;
    this.population = opts.population ?? 40; this.menu = !!opts.menu; this.over = false; this.pendingPicks = 0;
    this.stats = { score: 0, kills: 0, time: 0, biggest: 0, coins: 0, titans: 0, giants: 0, apex: 0 }; this.nextBoss = 5; this.xp = 0; this.rank = 0; this.alive = 0; this.rankT = 0; this.giantT = 0;
    this.input = { x: 0, z: 0, mag: 0, sprint: false, strike: false };
    this.boost = { bite: 1, hp: 1, coin: 1, start: 0, ...opts.boost }; const id = opts.save?.snake || opts.snake || 'boa';
    const [x, z] = this.clearSpot(0, 0, 0, 20);
    this.snakes = [this.player = this.hatch(id, 1 + this.boost.start, x, z, this.rand() * 6.28)];
    if (opts.save) this.restore(opts.save);
    if (this.population) { this.spawnGiant(190); this.spawnGiant(300); }
    for (let i = 0; i < this.population; i++) this.spawn(i < 12 ? 38 : 70);
    this.ranking();
  }
  hatch(id, level, x, z, yaw) {
    const t = SNAKES.find((q) => q.id === id) || SNAKES[0], s = new Snake(0, t.id, level, x, z, yaw, { ...t, dmg: t.dmg * this.boost.bite, hp: t.hp * this.boost.hp });
    s.bold = 1; return s;
  }
  save() {
    const p = this.player;
    return { v: 2, seed: this.w.seed, snake: p.kind, level: p.level, xp: this.xp, hp: p.hp, up: p.up, x: p.x, z: p.z, yaw: p.yaw, stats: this.stats, nextBoss: this.nextBoss, picks: this.pendingPicks };
  }
  restore(s) {
    const p = this.player = this.snakes[0] = this.hatch(s.snake, s.level, s.x, s.z, s.yaw);
    p.up = { ...s.up }; this.xp = s.xp; p.frac = clamp(s.xp / xpNeed(p.level), 0, 1); p.resize(); p.hp = clamp(s.hp, 1, p.maxHp);
    this.stats = { ...this.stats, ...s.stats }; this.nextBoss = s.nextBoss; this.pendingPicks = s.picks || 0;
  }
  coins(n) { if (this.menu) return 0; n *= this.boost.coin; this.stats.coins += n; return n; }
  // Where you stand in the food chain around you.
  ranking() {
    const p = this.player; let above = 0, n = 1;
    for (const s of this.snakes) if (s.id && !s.dead) { n++; if (s.level > p.level || (s.level === p.level && s.r > p.r)) above++; if (s.giant && !s.seen && !this.menu && s.level > p.level * 1.3 && Math.hypot(s.x - p.x, s.z - p.z) < 85) { s.seen = true; this.emit('giant', { s }); } }
    this.rank = above + 1; this.alive = n;
    if (!this.menu && !p.dead && above === 0 && n > 10 && p.level >= 3 && !this.stats.apex) { this.stats.apex = 1; const c = this.coins(20 + p.level * 8); this.emit('apex', { coins: Math.round(c) }); }
  }
  emit(type, data) { if (this.events.length < 200) this.events.push({ type, ...data }); }

  clearSpot(cx, cz, min, max) {
    let x = cx, z = cz;
    for (let t = 0; t < 60; t++) {
      const a = this.rand() * 6.283, d = lerp(min, max, this.rand()); x = cx + Math.cos(a) * d; z = cz + Math.sin(a) * d;
      if (Math.hypot(x, z) < EDGE - 45 && this.w.rockAt(x, z) < 0.35 && !this.w.near(x, z).length) return [x, z];
    }
    const l = Math.hypot(x, z); return l > EDGE - 45 ? [x * (EDGE - 60) / l, z * (EDGE - 60) / l] : [x, z];
  }
  add(kind, lv, x, z) {
    const s = new Snake(this.nextId++, kind, lv, x, z, this.rand() * 6.283);
    s.orbit = this.rand() < 0.5 ? -1 : 1; s.think = this.rand() * 0.3; this.snakes.push(s); return s;
  }
  spawn(min = 130) {
    const p = this.player, R = this.rand, L = p.level, t = R(); let lv, kind;
    const [x, z] = this.clearSpot(p.x, p.z, L < 3 && t > 0.8 ? 170 : min, 330); // newborns get some room before meeting the strong
    const pick = (a) => a[(R() * a.length) | 0];
    if (t < 0.13) { // a wriggling nest of tiny ones
      const n = 2 + ((R() * 3) | 0); for (let i = 0; i < n; i++) this.add('thread', Math.max(0.5, Math.round(L * lerp(0.12, 0.3, R()))), x + (R() - 0.5) * 9, z + (R() - 0.5) * 9); return;
    }
    if (t < (L < 3 ? 0.66 : 0.52)) { lv = Math.round(L * lerp(0.3, 0.62, R())); if (lv < 1) lv = 0.5; kind = pick(['viper', 'sidewinder', 'racer', 'viper', 'coral']); }
    else if (t < (L < 3 ? 0.8 : 0.87)) { lv = Math.max(1, Math.round(L * lerp(0.7, 1.12, R()))); kind = pick(L < 4 ? ['rattler', 'sidewinder', 'racer', 'coral'] : ['rattler', 'cobra', 'coral', 'mamba', 'sidewinder', 'racer']); }
    else if (t < 0.95) { lv = Math.round(L * lerp(1.2, 1.5, R()) + 1); kind = pick(['rattler', 'cobra', 'mamba']); }
    else { lv = Math.round(L * lerp(1.25, 1.6, R()) + 2); kind = 'python'; }
    return this.add(kind, lv, x, z);
  }
  spawnGiant(min = 260) { // a couple of true monsters always roam the map
    const p = this.player, [x, z] = this.clearSpot(p.x, p.z, min, min + 170); return this.add('colossus', Math.round(p.level * lerp(1.6, 2.1, this.rand()) + 9), x, z);
  }
  spawnTitan() { const p = this.player, [x, z] = this.clearSpot(p.x, p.z, 150, 230), s = this.add('alpha', Math.round(p.level * 1.15 + 1), x, z); this.emit('boss', { s }); return s; }

  strike(s, yaw) {
    if (s.strikeCd > 0 || s.strikeT > 0 || s.stun > 0 || s.dead) return false;
    s.strikeT = 0.26; s.struck = false; s.strikeCd = (s.id === 0 ? 0.75 : 1.5) * (1 - 0.1 * (s.up.lunge || 0)); if (yaw !== undefined) s.yaw = yaw;
    s.windup = 0; this.emit('strike', { s }); return true;
  }

  update(dt) {
    dt = Math.min(dt, 0.05); this.time += dt; const p = this.player;
    if (!this.over && !this.menu) this.stats.time += dt;
    if (!p.dead) this.drivePlayer(dt);
    for (const s of this.snakes) {
      if (s.dead) { // a carcass nobody holds (or whose eater died) sinks into the sand
        if (s.id && (s.fading || s.eater?.dead)) { s.swallow += dt / s.swallowTime; s.len = s.fullLen * Math.max(0, 1 - s.swallow); if (s.swallow >= 1) s.gone = true; }
        continue;
      }
      if (s.id !== 0) this.drive(s, dt);
      this.move(s, dt); this.tick(s, dt);
    }
    for (const s of this.snakes) if (!s.dead && (s.id === 0 || Math.hypot(s.x - p.x, s.z - p.z) < 260)) this.mouth(s);
    for (let i = this.snakes.length - 1; i > 0; i--) {
      const s = this.snakes[i], far = Math.hypot(s.x - p.x, s.z - p.z);
      if (s.gone || (!s.boss && !s.giant && !s.dead && far > 430)) this.snakes.splice(i, 1);
    }
    let live = 0, giants = 0; for (const s of this.snakes) if (s.id && !s.dead) { if (s.giant) giants++; else live++; }
    if (live < this.population) this.spawn();
    if (this.population && giants < 2) { this.giantT += dt; if (this.giantT > 75) { this.giantT = 0; this.spawnGiant(); } }
    if (!this.menu && p.level >= this.nextBoss) { this.nextBoss += 5; this.spawnTitan(); }
    this.rankT -= dt; if (this.rankT <= 0) { this.rankT = 0.4; this.ranking(); }
    if (!this.menu && !this.over && Math.floor(this.stats.time / 20) > Math.floor((this.stats.time - dt) / 20)) this.coins(1 + p.level * 0.5); // staying alive pays
  }

  drivePlayer(dt) {
    const p = this.player, i = this.input;
    if (this.menu) { p.throttle = 0.13; p.wish = (this.menuYaw ??= p.yaw) + Math.sin(this.time * 0.35) * 0.5; if (this.w.blocked(p.x, p.z, Math.sin(p.yaw), Math.cos(p.yaw))) this.menuYaw += 0.03; return; }
    if (i.mag > 0.08) p.wish = Math.atan2(i.x, i.z);
    p.throttle = i.mag > 0.08 ? clamp(i.mag, 0.35, 1) : 0; p.sprint = i.sprint && i.mag > 0.08;
    if (i.strike) {
      i.strike = false; let best = null, bd = 1e9; // help the strike land on whatever you are facing
      const reach = p.reach + 4 + p.r * 2;
      for (const s of this.snakes) {
        if (s === p || s.dead || Math.hypot(s.x - p.x, s.z - p.z) > reach + s.len) continue;
        for (let d = 0; d < s.len * 0.92; d += Math.max(0.6, s.r)) {
          s.at(d, P); const dx = P.x - p.x, dz = P.z - p.z, l = Math.hypot(dx, dz), off = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.yaw));
          if (l < reach && off < 0.95) { const c = l * (1 + off) + (d < s.r * 5 ? -1.5 : 0); if (c < bd) { bd = c; best = Math.atan2(dx, dz); } }
        }
      }
      if (p.stamina > 0.12 && this.strike(p, best ?? p.yaw)) { p.stamina -= 0.12; p.wish = p.yaw; }
    }
  }

  // Enemy brain: hunt the weak, duel equals, flee from the strong, and turn to bite when cornered.
  drive(s, dt) {
    const p = this.player, R = this.rand; s.think -= dt; s.stateT += dt; s.sprint = false;
    if (s.strikeT > 0) return;
    if (s.windup > 0) {
      const t = s.target; s.throttle = 0; s.windup -= dt;
      if (!t || t.dead) { s.windup = 0; return; }
      const lead = 0.16, tx = s.aimX + Math.sin(t.yaw) * t.speed * lead * s.aimHead, tz = s.aimZ + Math.cos(t.yaw) * t.speed * lead * s.aimHead;
      s.wish = Math.atan2(tx - s.x, tz - s.z);
      if (s.windup <= 0) { this.strike(s, s.yaw + clamp(wrapAngle(s.wish - s.yaw), -0.7, 0.7)); s.orbit = R() < 0.35 ? -s.orbit : s.orbit; }
      return;
    }
    if (s.think <= 0) {
      s.think = 0.18 + R() * 0.12;
      if (s.target && (s.target.dead || s.target.gone)) s.target = null;
      const sense = 34 + s.r * 14 + (s.boss ? 170 : 0); let prey = null, foe = null, threat = null, dp = sense, df = sense, dt2 = 24 + s.r * 10;
      for (const o of this.snakes) {
        if (o === s || o.dead || ((this.menu || this.stats.time < 10) && o.id === 0)) continue;
        const raw = Math.hypot(o.x - s.x, o.z - s.z), d = raw * (o.id === 0 ? 0.9 : 1.05);
        if (edible(o, s)) { if (d - o.r * 6 < dt2) { dt2 = d - o.r * 6; threat = o; } }
        else if (edible(s, o)) { if ((o.level < s.level * 0.25 && raw > 9 + s.r * 4) || (s.bored === o && s.boredT > this.time)) continue; if (d < dp) { dp = d; prey = o; } } // crumbs are not worth a chase
        else if (d < df && (o.id === 0 || R() < 0.4)) { df = d; foe = o; }
      }
      const hurt = s.hp / s.maxHp, bold = s.sp.bold;
      if (s.grudge && !s.grudge.dead && s.grudgeT > this.time) { // it was bitten: fight back unless nearly dead
        if (hurt > 0.24 / (0.4 + bold) || s.boss) { s.state = 'fight'; s.target = s.grudge; } else { s.state = 'flee'; s.target = s.grudge; }
      } else if (threat) {
        const near = Math.hypot(threat.x - s.x, threat.z - s.z); s.target = threat;
        s.state = near < 7 + threat.r * 3 && s.stamina < 0.3 && R() < 0.3 + bold * 0.5 ? 'fight' : 'flee';
      } else if (hurt < 0.3 && !s.boss) s.state = 'rest';
      else if (s.boss && !p.dead) { s.state = 'fight'; s.target = p; }
      else if (prey) { if (s.target !== prey) s.chase = this.time; s.state = 'hunt'; s.target = prey; if (this.time - s.chase > 8 + bold * 5) { s.bored = prey; s.boredT = this.time + 9; s.state = 'wander'; s.target = null; } } // gives up on prey it cannot catch
      else if (foe && (s.state === 'fight' && s.target === foe || R() < 0.12 + bold * 0.22)) { s.state = 'fight'; s.target = foe; }
      else if (s.state !== 'wander') { s.state = 'wander'; s.target = null; }
      if (s.state === 'wander' || s.state === 'rest') { s.wish = s.giant && Math.hypot(p.x - s.x, p.z - s.z) > 330 ? Math.atan2(p.x - s.x, p.z - s.z) + (R() - 0.5) : s.yaw + (R() - 0.5) * 1.3; s.throttle = s.state === 'rest' ? 0.3 : 0.45 + R() * 0.2; }
    }
    const t = s.target;
    if (t && (s.state === 'hunt' || s.state === 'fight' || s.state === 'flee')) {
      let ax = t.x, az = t.z, head = 1, d = Math.hypot(ax - s.x, az - s.z);
      if (s.state !== 'flee') for (let q = t.r * 3; q < t.len * 0.85; q += Math.max(1.2, t.len / 14)) { // nearest part of its body
        t.at(q, P); const e = Math.hypot(P.x - s.x, P.z - s.z); if (e < d - 1.5) { d = e; ax = P.x; az = P.z; head = 0; }
      }
      const to = Math.atan2(ax - s.x, az - s.z);
      if (s.state === 'flee') { s.wish = Math.atan2(s.x - t.x, s.z - t.z) + Math.sin(this.time * 1.7 + s.id) * 0.45; s.throttle = 0.82; s.sprint = s.stamina > 0.3; }
      else if (s.state === 'hunt') { s.wish = to; s.throttle = 1; s.sprint = d < 22 && s.stamina > 0.4; if (d < s.reach * 0.8 && s.strikeCd <= 0 && Math.abs(wrapAngle(to - s.yaw)) < 0.4) this.wind(s, ax, az, head, 0.32); }
      else {
        const ring = s.reach * 0.85;
        if (d > ring * 1.7) { s.wish = to; s.throttle = 1; s.sprint = d > 18 && s.stamina > 0.5; }
        else if (s.strikeCd > 0.25) { s.wish = to + s.orbit * (d < ring * 0.7 ? 2.1 : 1.35); s.throttle = 0.8; } // circle, out of reach
        else {
          s.wish = to; s.throttle = d > ring ? 0.9 : 0.4; let busy = 0;
          for (const o of this.snakes) if (o !== s && o.target === t && (o.windup > 0 || o.strikeT > 0)) busy++;
          if (d < ring * 1.05 && busy < 2 && Math.abs(wrapAngle(to - s.yaw)) < 0.7) this.wind(s, ax, az, head, s.boss ? 0.46 : lerp(0.62, 0.42, clamp(s.level / 20, 0, 1)));
        }
      }
    }
    if (this.menu && Math.hypot(s.x - p.x, s.z - p.z) < 22 + s.r * 8) { s.wish = Math.atan2(s.x - p.x, s.z - p.z); s.throttle = 1; } // keep the title view clear
    if (s.state !== 'fight' || !t) this.avoid(s);
  }
  wind(s, x, z, head, t) { s.windup = t; s.windupMax = t; s.aimX = x; s.aimZ = z; s.aimHead = head; if (s.target?.id === 0) this.emit('warn', { s }); }
  avoid(s) {
    if (Math.hypot(s.x, s.z) > EDGE - 60) { s.wish = Math.atan2(-s.x, -s.z); return; }
    for (const a of [0, 0.7, -0.7, 1.4, -1.4, 2.4]) {
      const y = s.wish + a * s.orbit, sx = Math.sin(y), sz = Math.cos(y);
      if (!this.w.blocked(s.x + sx * 4, s.z + sz * 4, sx, sz) && !this.w.blocked(s.x + sx * 9, s.z + sz * 9, sx, sz)) { s.wish = y; return; }
    }
    s.wish = s.yaw + Math.PI;
  }

  move(s, dt) {
    s.stun = Math.max(0, s.stun - dt); s.strikeCd = Math.max(0, s.strikeCd - dt);
    const lunging = s.strikeT > 0, busy = s.eating ? 0.55 : 1;
    const turn = (4.3 / (1 + s.r * 0.75)) * (s.sprint ? 0.8 : 1) * (s.windup > 0 ? 1.2 : 1) * (lunging ? 0.25 : 1);
    s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(s.wish - s.yaw), -turn * dt, turn * dt));
    const sprinting = s.sprint && s.stamina > 0.02 && !lunging;
    s.stamina = clamp(s.stamina + dt * (sprinting ? -0.24 : 0.17), 0, 1);
    const wet = this.w.oasisAt(s.x, s.z) ? 0.85 : 1;
    let goal = s.baseSpeed * s.throttle * (sprinting ? (s.giant ? 1.25 : 1.65) : 1) * busy * wet * (s.slow > 0 ? 0.65 : 1);
    if (s.stun > 0) goal *= 0.15;
    if (lunging) { s.strikeT -= dt; s.speed = (s.reach / 0.26) * 1.05; if (s.strikeT <= 0) s.speed = goal * 0.5; } else s.speed += (goal - s.speed) * Math.min(1, dt * (s.windup > 0 ? 9 : 5));
    let sx = Math.sin(s.yaw), sz = Math.cos(s.yaw), step = s.speed * dt;
    if (step > 1e-5) {
      if (this.w.blocked(s.x, s.z, sx, sz)) { // slide along cliffs
        let free = false;
        for (const a of [0.5, -0.5, 1, -1, 1.5, -1.5]) { const y = s.yaw + a, qx = Math.sin(y), qz = Math.cos(y); if (!this.w.blocked(s.x, s.z, qx, qz)) { sx = qx; sz = qz; step *= 0.6; s.yaw = wrapAngle(s.yaw + a * dt * 5); free = true; break; } }
        if (!free) step = 0;
      }
      let nx = s.x + sx * step, nz = s.z + sz * step;
      for (const c of this.w.near(nx, nz)) {
        const dx = nx - c.x, dz = nz - c.z, m = c.r + s.r * 0.75, d = Math.hypot(dx, dz);
        if (d < m && d > 1e-4) { nx = c.x + (dx / d) * m; nz = c.z + (dz / d) * m; }
      }
      const l = Math.hypot(nx, nz); if (l > EDGE - 8) { nx *= (EDGE - 8) / l; nz *= (EDGE - 8) / l; }
      if (s.id === 0 && !lunging && !s.eating) for (const o of this.snakes) { // you cannot crawl through a much bigger snake
        if (o === s || o.dead || o.r < s.r * 1.3 || Math.abs(o.x - nx) > o.len + 5 || Math.abs(o.z - nz) > o.len + 5) continue;
        for (let d = o.r * 2.5; d < o.len * 0.9; d += o.r * 0.8) { o.at(d, P); const dx = nx - P.x, dz = nz - P.z, m = o.r * 0.85 + s.r * 0.7, q = Math.hypot(dx, dz); if (q < m && q > 1e-4) { nx = P.x + (dx / q) * m; nz = P.z + (dz / q) * m; break; } }
      }
      s.push(nx, nz);
    }
    s.y = this.w.surface(s.x, s.z);
  }

  tick(s, dt) {
    s.hurt = Math.max(0, s.hurt - dt); s.slow = Math.max(0, s.slow - dt); s.sinceHurt += dt;
    const open = s.strikeT > 0 ? 1 : s.windup > 0 ? 0.75 : s.eating ? 0.8 : 0;
    s.mouth += (open - s.mouth) * Math.min(1, dt * 16); s.rear += ((s.windup > 0 ? 1 : 0) - s.rear) * Math.min(1, dt * 11);
    if (s.poison > 0) { s.poison -= dt; this.damage(null, s, s.poisonDps * dt, true); if (s.dead) return; }
    const oasis = this.w.oasisAt(s.x, s.z) ? 0.05 : 0;
    s.hp = Math.min(s.maxHp, s.hp + dt * s.maxHp * ((s.sinceHurt > 5 ? 0.018 : 0) + 0.006 * (s.up.regen || 0) + oasis));
    for (const b of s.bulges) b.t += dt * 0.42; if (s.bulges.length && s.bulges[0].t > 1) s.bulges.shift();
    const e = s.eating;
    if (e) { // pull the meal in, head first
      e.swallow += dt / e.swallowTime; e.len = e.fullLen * Math.max(0, 1 - e.swallow);
      if (e.swallow >= 1) { e.gone = true; s.eating = null; s.bulges.push({ t: 0, a: clamp(e.r / s.r, 0.3, 1) * 0.75 }); if (s.id === 0) this.emit('gulp', { s }); }
    }
  }

  mouth(s) {
    if (s.eating || s.stun > 0) return;
    const reach = s.r * 1.9 + 0.3, hx = s.x + Math.sin(s.yaw) * s.r * 1.6, hz = s.z + Math.cos(s.yaw) * s.r * 1.6;
    for (const o of this.snakes) {
      if (o === s || o.dead || Math.abs(o.x - hx) > o.len + 4 || Math.abs(o.z - hz) > o.len + 4) continue;
      const food = edible(s, o), hunting = s.id === 0 || (s.state === 'hunt' && s.target === o);
      if (!(s.strikeT > 0 && !s.struck) && !(food && hunting)) continue;
      const m = reach + o.r + (s.strikeT > 0 ? s.r * 0.7 : 0);
      for (let d = 0; d < o.len * 0.96; d += Math.max(0.35, o.r * 0.9)) {
        o.at(d, P); if (Math.hypot(P.x - hx, P.z - hz) > m) continue;
        if (food && !(o.id === 0 && o.hp > o.maxHp * 0.25)) this.kill(s, o); // you can only be swallowed once you are weak
        else if (s.strikeT > 0) { s.struck = true; this.hit(s, o, d < o.r * 5, P.x, P.z); }
        break;
      }
      if (s.eating || s.struck) return;
    }
  }
  hit(a, b, head, x, z) {
    if (b.id === 0 && b.hurt > 0) return;
    let dmg = a.bite * (0.9 + this.rand() * 0.2) * (head ? 1.5 : 1); const counter = b.windup > 0;
    if (counter) { dmg *= 1.35; b.windup = 0; b.stun = b.boss || b.giant ? 0.35 : 0.8; b.strikeCd = 1; } // hit it while it rears up
    const v = (a.mod.venom || 0) + (a.up.venom || 0) * 0.5;
    if (v) { b.poison = 3; b.poisonDps = a.bite * 0.13 * v; b.slow = 0.8; }
    this.emit('bite', { a, b, dmg: Math.round(dmg), head, counter, x, z });
    this.damage(a, b, dmg);
  }
  damage(a, b, dmg, quiet) {
    if (b.id === 0) { if (this.menu) return; dmg *= 0.85 * 0.86 ** (b.up.scales || 0); if (!quiet) dmg = Math.min(dmg, b.maxHp * 0.55); } // never dead in one bite
    b.hp -= dmg; if (!quiet) { b.hurt = b.id === 0 ? 0.4 : 0.2; b.sinceHurt = 0; }
    if (a) { b.lastHit = a; b.grudge = a; b.grudgeT = this.time + 9; b.think = Math.min(b.think, 0.05); }
    if (b.hp <= 0) this.kill(a || b.lastHit, b);
  }
  kill(a, b) {
    if (b.dead) return;
    b.dead = true; b.hp = 0; b.fullLen = b.len; b.swallow = 0; b.mouth = 0.5; b.windup = 0; b.rear = 0; b.deathT = this.time;
    if (b.id === 0) { this.over = true; this.emit('death', { s: b, by: a }); if (a) { a.state = 'wander'; a.target = null; } return; }
    if (!a || a.dead || a.eating) { b.swallowTime = 1.6; b.fading = true; } else {
      a.eating = b; b.eater = a; b.swallowTime = clamp(0.45 + (b.r / a.r) * 0.55, 0.5, 1.3);
    }
    if (a && a.id === 0) this.reward(b); else if (a && !a.dead) this.fatten(a, b);
  }
  // Wild snakes grow by eating too. Whoever survives longest becomes the biggest.
  fatten(a, b) {
    a.frac += 0.25 + 0.6 * clamp(b.level / Math.max(a.level, 0.5), 0, 1.5); if (a.level < 1) a.level = 1;
    if (a.frac >= 1) { a.frac = 0; if (a.level < this.player.level * 3 + 14) a.level++; }
    const k = a.hp / a.maxHp; a.resize(); a.hp = Math.min(a.maxHp, a.maxHp * k + a.maxHp * 0.25); a.meals = (a.meals || 0) + 1;
  }
  reward(b) {
    const p = this.player, big = b.boss ? 4 : b.giant ? 3 : 1, gain = Math.round((12 + b.level * 11) * big * (1 + 0.2 * (p.up.hunger || 0)));
    const coins = this.coins((1 + b.level * 0.8) * (big > 1 ? 6 : 1)); if (b.boss) this.stats.titans++; if (b.giant) this.stats.giants++;
    this.xp += gain; this.stats.kills++; this.stats.score += gain * 10; this.stats.biggest = Math.max(this.stats.biggest, b.level);
    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * (b.boss ? 0.6 : 0.09 + 0.12 * clamp(b.level / p.level, 0, 1.5)));
    this.emit('eat', { b, gain, coins });
    while (this.xp >= xpNeed(p.level)) {
      this.xp -= xpNeed(p.level); p.level++; p.frac = 0; p.resize(); p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.35);
      if (p.level % 2 === 0 && this.choices().length) this.pendingPicks++;
      this.emit('level', { level: p.level, coins: this.coins(3 + p.level * 2.5) });
    }
    p.frac = this.xp / xpNeed(p.level); p.resize();
  }
  choices() {
    const open = UPGRADES.filter((u) => (this.player.up[u.id] || 0) < MAX_RANK), out = [];
    while (out.length < 3 && open.length) out.push(open.splice((this.rand() * open.length) | 0, 1)[0]);
    return out;
  }
  pick(id) { const p = this.player; p.up[id] = (p.up[id] || 0) + 1; const k = p.hp / p.maxHp; p.resize(); p.hp = p.maxHp * k; this.pendingPicks = Math.max(0, this.pendingPicks - 1); }
}
