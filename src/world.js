// The desert generator. Everything about a map comes from one seed.
import { rng, makeNoise, clamp, lerp, smooth } from './rng.js';

export const N = 1024, CELL = 2, SIZE = N * CELL, HALF = SIZE / 2, EDGE = 900;

const LANDS = [
  { id: 'erg', words: ['Golden Erg', 'Sea of Dunes', 'Amber Waste'], sandA: [0.62, 0.36, 0.155], sandB: [0.74, 0.49, 0.25], rockA: [0.30, 0.16, 0.085], rockB: [0.48, 0.29, 0.16], dune: 1.25, mesa: 0.42, salt: 0.1 },
  { id: 'canyon', words: ['Red Canyons', 'Rust Mesas', 'Bloodstone Maze'], sandA: [0.55, 0.22, 0.09], sandB: [0.66, 0.33, 0.16], rockA: [0.30, 0.085, 0.04], rockB: [0.52, 0.21, 0.10], dune: 0.6, mesa: 0.17, salt: 0.1 },
  { id: 'salt', words: ['Bone Flats', 'White Salt', 'Pale Expanse'], sandA: [0.62, 0.52, 0.40], sandB: [0.76, 0.69, 0.58], rockA: [0.27, 0.21, 0.16], rockB: [0.46, 0.38, 0.30], dune: 0.55, mesa: 0.36, salt: 0.9 },
  { id: 'ash', words: ['Black Ash', 'Cinder Fields', 'Obsidian Reach'], sandA: [0.30, 0.215, 0.15], sandB: [0.47, 0.34, 0.22], rockA: [0.045, 0.04, 0.04], rockB: [0.13, 0.11, 0.10], dune: 0.9, mesa: 0.27, salt: 0.0 },
  { id: 'rose', words: ['Rose Dunes', 'Copper Sands', 'Ember Drift'], sandA: [0.64, 0.29, 0.155], sandB: [0.76, 0.43, 0.27], rockA: [0.27, 0.12, 0.09], rockB: [0.46, 0.25, 0.18], dune: 1.05, mesa: 0.31, salt: 0.25 },
];
const TIMES = [
  { id: 'dawn', word: 'at Dawn', elev: 0.24, sun: [1.0, 0.66, 0.40], power: 3.6, zenith: [0.13, 0.25, 0.48], horizon: [0.80, 0.52, 0.36], glow: [1.0, 0.48, 0.20], fall: 3.2, fog: 0.00115, env: 0.75, night: 0 },
  { id: 'day', word: 'at High Sun', elev: 0.95, sun: [1.0, 0.92, 0.80], power: 3.5, zenith: [0.07, 0.21, 0.52], horizon: [0.62, 0.62, 0.60], glow: [0.55, 0.45, 0.32], fall: 4.2, fog: 0.0008, env: 0.8, night: 0 },
  { id: 'afternoon', word: 'in the Long Light', elev: 0.48, sun: [1.0, 0.82, 0.60], power: 3.7, zenith: [0.08, 0.22, 0.50], horizon: [0.72, 0.60, 0.48], glow: [0.9, 0.58, 0.30], fall: 3.8, fog: 0.0009, env: 0.75, night: 0 },
  { id: 'dusk', word: 'at Dusk', elev: 0.17, sun: [1.0, 0.50, 0.24], power: 3.5, zenith: [0.09, 0.12, 0.30], horizon: [0.72, 0.33, 0.20], glow: [1.2, 0.42, 0.14], fall: 2.8, fog: 0.0012, env: 0.75, night: 0.25 },
  { id: 'night', word: 'by Moonlight', elev: 0.62, sun: [0.56, 0.70, 1.0], power: 1.55, zenith: [0.010, 0.020, 0.052], horizon: [0.055, 0.085, 0.14], glow: [0.10, 0.14, 0.22], fall: 3.0, fog: 0.0010, env: 1.15, night: 1 },
];
const NAMES_A = ['Qar', 'Zah', 'Tam', 'Khel', 'Ash', 'Mor', 'Sul', 'Naz', 'Ved', 'Ubar', 'Rim', 'Dhar', 'Izz', 'Oru'];
const NAMES_B = ['ra', 'eth', 'oun', 'ira', 'akh', 'em', 'usa', 'ir', 'andar', 'oth', 'ani', 'esh'];

export function describe(seed) {
  const r = rng(seed ^ 0x5bd1e995), pick = (a) => a[(r() * a.length) | 0];
  const land = pick(LANDS), time = pick(TIMES);
  return { land, time, title: pick(NAMES_A) + pick(NAMES_B), subtitle: `${pick(land.words)} ${time.word}` };
}

const pause = () => new Promise((r) => setTimeout(r, 0));

export async function generate(seed, onProgress = () => {}) {
  const info = describe(seed), { land, time } = info;
  const r = rng(seed), noise = makeNoise(r);
  const wind = r() * Math.PI * 2, wc = Math.cos(wind), ws = Math.sin(wind);
  const lam = lerp(90, 150, r()), duneAmp = lerp(9, 15, r()) * land.dune, hill = lerp(6, 17, r());
  const mesaAt = land.mesa + lerp(-0.05, 0.05, r()), mesaH = lerp(30, 58, r()), mesaScale = lerp(210, 330, r()), warpAmt = lerp(0.6, 1.6, r());
  const H = new Float32Array(N * N), rock = new Float32Array(N * N), flat = new Float32Array(N * N);

  const oases = [];
  const want = 4 + ((r() * 4) | 0);
  for (let t = 0; t < 200 && oases.length < want; t++) {
    const a = r() * 6.283, d = lerp(110, 760, Math.sqrt(r())), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (oases.every((o) => Math.hypot(o.x - x, o.z - z) > 260)) oases.push({ x, z, r: lerp(17, 34, r()), y: 0 });
  }
  const duneRow = (u, l) => { // gentle windward side, steep slip face
    const f = u / l - Math.floor(u / l);
    return f < 0.7 ? smooth(0, 0.7, f) : 1 - smooth(0.7, 1, f);
  };
  const raw = (x, z) => {
    const big = noise.fbm(x / 420, z / 420, 3);
    const field = smooth(-0.32, 0.25, noise.fbm(x / 330 + 40, z / 330 - 12, 2));
    const u = x * wc + z * ws, v = -x * ws + z * wc;
    const w1 = noise.fbm(u / 230, v / 150, 2) * warpAmt;
    const along = 0.55 + 0.45 * noise(v / 95 + 7, u / 260);
    let h = big * hill * 2 + duneRow(u + w1 * lam, lam) * duneAmp * along * field;
    h += duneRow(u + w1 * 30 + noise(v / 40, u / 60) * 22, lam * 0.31) * duneAmp * 0.17 * (0.35 + field);
    h += noise(x / 19, z / 19) * 0.35;
    const m = noise.fbm(x / mesaScale - 31, z / mesaScale + 57, 4) + 0.05 * noise(x / 23, z / 23);
    const centre = smooth(70, 150, Math.hypot(x, z));
    const m1 = smooth(mesaAt, mesaAt + 0.045, m) * centre, m2 = smooth(mesaAt + 0.075, mesaAt + 0.11, m) * centre;
    const talus = smooth(mesaAt - 0.09, mesaAt, m) * centre;
    const mesa = talus * mesaH * 0.13 + m1 * mesaH * 0.5 + m2 * mesaH * 0.42;
    h = h * (1 - m1 * 0.75) + mesa;
    const d = Math.hypot(x, z), rim = EDGE + 26 * noise(x / 90, z / 90);
    const e = smooth(rim, rim + 32, d);
    h += e * (62 + 26 * noise.fbm(x / 60, z / 60, 3)) + smooth(rim - 80, rim, d) * 8;
    return [h, clamp(Math.max(talus * 0.55, m1 > 0.02 ? 1 : 0, e * 1.5), 0, 1), 1 - field];
  };
  for (const o of oases) o.y = Math.min(raw(o.x, o.z)[0], raw(o.x + o.r, o.z)[0], raw(o.x, o.z + o.r)[0]) - 0.5;

  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5) * CELL - HALF, z = (j + 0.5) * CELL - HALF, k = j * N + i;
      let [h, ro, fl] = raw(x, z);
      for (const o of oases) {
        const d = Math.hypot(x - o.x, z - o.z);
        if (d < o.r * 3.6) {
          const t = smooth(o.r * 3.6, o.r * 1.25, d);
          h = lerp(h, o.y + 0.9 - 3.4 * smooth(o.r * 1.15, o.r * 0.35, d), t); ro *= 1 - t; fl = lerp(fl, 0.4, t);
        }
      }
      H[k] = h; rock[k] = ro; flat[k] = fl;
    }
    if (j % 48 === 47) { onProgress(0.75 * j / N); await pause(); }
  }

  const sunAz = r() * Math.PI * 2, ce = Math.cos(time.elev), sun = [Math.cos(sunAz) * ce, Math.sin(time.elev), Math.sin(sunAz) * ce];
  const lit = bakeShadow(H, sun);
  onProgress(0.8); await pause();
  const nrm = new Float32Array(N * N * 4), mat = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, at = (a, b) => H[clamp(b, 0, N - 1) * N + clamp(a, 0, N - 1)];
    const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * CELL), dz = (at(i, j + 1) - at(i, j - 1)) / (2 * CELL), l = Math.hypot(dx, 1, dz);
    const bowl = (at(i + 7, j) + at(i - 7, j) + at(i, j + 7) + at(i, j - 7)) / 4 - H[k];
    const x = (i + 0.5) * CELL - HALF, z = (j + 0.5) * CELL - HALF;
    let wet = 0;
    for (const o of oases) wet = Math.max(wet, smooth(o.r * 2.1, o.r * 1.0, Math.hypot(x - o.x, z - o.z)));
    nrm.set([-dx / l, -dz / l, lit[k], clamp(1 - bowl * 0.055, 0.35, 1)], k * 4);
    const steep = smooth(0.62, 0.95, Math.hypot(dx, dz));
    rock[k] = clamp(Math.max(steep * smooth(0.05, 0.3, rock[k]), rock[k] * 0.45), 0, 1);
    mat[k * 4] = rock[k] * 255; mat[k * 4 + 1] = wet * 255;
    mat[k * 4 + 2] = clamp(0.5 + noise.fbm(x / 70, z / 70, 3), 0, 1) * 255;
    mat[k * 4 + 3] = clamp(smooth(0.55, 0.95, flat[k]) * land.salt, 0, 1) * 255;
  }
  onProgress(0.9); await pause();

  const world = { seed, ...info, wind, sun, H, rock, nrm, mat, oases, sunColor: time.sun };
  attachQueries(world);
  scatter(world, r, noise);
  onProgress(1); await pause();
  return world;
}

// Sweep outward from the sun so every dune and mesa casts a true long shadow.
function bakeShadow(H, sun) {
  const sh = new Float32Array(N * N), out = new Float32Array(N * N);
  const m = Math.max(Math.abs(sun[0]), Math.abs(sun[2])), sx = sun[0] / m, sz = sun[2] / m;
  const drop = (sun[1] / Math.hypot(sun[0], sun[2])) * Math.hypot(sx, sz) * CELL, byRow = Math.abs(sz) >= Math.abs(sx);
  const dir = (byRow ? sz : sx) > 0 ? 1 : -1, side = byRow ? sx : sz;
  const at = (a, b) => (byRow ? a * N + b : b * N + a);
  for (let q = 0; q < N; q++) {
    const a = dir > 0 ? N - 1 - q : q;
    for (let b = 0; b < N; b++) {
      const k = at(a, b); let s = -1e9; const p = a + dir;
      if (p >= 0 && p < N) {
        const f = clamp(b + side, 0, N - 1.001), i = Math.floor(f), t = f - i;
        s = sh[at(p, i)] * (1 - t) + sh[at(p, i + 1)] * t - drop;
      }
      out[k] = 1 - smooth(0.1, 1.5, s - H[k]); sh[k] = Math.max(H[k], s);
    }
  }
  return out;
}

export function attachQueries(w) {
  const { H } = w;
  const bil = (A, x, z) => {
    const fx = clamp((x + HALF) / CELL - 0.5, 0, N - 1.001), fz = clamp((z + HALF) / CELL - 0.5, 0, N - 1.001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + N] * (1 - u) + A[k + N + 1] * u) * v;
  };
  w.height = (x, z) => bil(H, x, z);
  w.rockAt = (x, z) => bil(w.rock, x, z);
  w.surface = (x, z) => { // ground, or the water's surface at an oasis
    let h = bil(H, x, z);
    for (const o of w.oases) if (Math.abs(x - o.x) < o.r * 1.4 && Math.abs(z - o.z) < o.r * 1.4 && h < o.y - 0.12) h = o.y - 0.12;
    return h;
  };
  w.oasisAt = (x, z) => w.oases.find((o) => Math.hypot(x - o.x, z - o.z) < o.r * 1.5);
  // steepest climb a snake can manage is about 45 degrees
  w.blocked = (x, z, dx, dz) => (w.height(x + dx * 1.6, z + dz * 1.6) - w.height(x, z)) / 1.6 > 1.0;
}

const HASH = 16;
function scatter(w, r, noise) {
  const props = { rock: [], boulder: [], cactus: [], shrub: [], tree: [], palm: [], rib: [], column: [], grass: [] }, grid = new Map();
  const ok = (x, z) => Math.hypot(x, z) < EDGE - 5 && Math.hypot(x, z) > 14;
  const slope = (x, z) => Math.hypot(w.height(x + 1.5, z) - w.height(x - 1.5, z), w.height(x, z + 1.5) - w.height(x, z - 1.5)) / 3;
  const add = (type, x, z, s, col = 0, extra = {}) => {
    const p = { x, z, y: w.height(x, z), s, rot: r() * 6.283, tilt: (r() - 0.5) * 0.24, v: (r() * 3) | 0, tint: r(), r: col, ...extra };
    props[type].push(p);
    if (col > 0) {
      for (let a = Math.floor((x - col) / HASH); a <= Math.floor((x + col) / HASH); a++)
        for (let b = Math.floor((z - col) / HASH); b <= Math.floor((z + col) / HASH); b++) { const k = a * 4096 + b; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); }
    }
  };
  const spot = () => { const a = r() * 6.283, d = Math.sqrt(r()) * EDGE; return [Math.cos(a) * d, Math.sin(a) * d]; };
  const dryLand = (x, z) => !w.oases.some((o) => Math.hypot(x - o.x, z - o.z) < o.r * 1.5);

  for (let i = 0; i < 9000; i++) { // rocks gather around cliffs
    const [x, z] = spot(), ro = w.rockAt(x, z);
    if (!ok(x, z) || !dryLand(x, z) || slope(x, z) > 0.9) continue;
    if (r() < 0.10 + ro * 0.9) { const s = lerp(0.25, 1.5, r() ** 3); add('rock', x, z, s, s > 0.75 ? s * 0.8 : 0); }
    if (r() < 0.012 + ro * 0.10) { const s = lerp(2, 6.5, r() ** 1.7); add('boulder', x, z, s, s * 0.86); }
  }
  for (let i = 0; i < 9000; i++) {
    const [x, z] = spot(); if (!ok(x, z) || !dryLand(x, z)) continue;
    const g = noise.fbm(x / 120 + 90, z / 120, 2), sl = slope(x, z);
    if (sl > 0.45) continue;
    if (g > 0.02 && r() < 0.6) add('shrub', x, z, lerp(0.5, 1.5, r()));
    if (g > 0.1 && r() < 0.17) add('cactus', x, z, lerp(0.7, 1.5, r()), 0.55);
    if (g < -0.18 && r() < 0.05) add('tree', x, z, lerp(0.8, 1.7, r()), 0.5);
    if (g > -0.1 && r() < 0.6) add('grass', x, z, lerp(0.6, 1.4, r()));
  }
  for (const o of w.oases) {
    const n = 12 + ((r() * 12) | 0);
    for (let i = 0; i < n; i++) { const a = r() * 6.283, d = o.r * lerp(1.2, 1.9, r()); add('palm', o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, lerp(0.8, 1.4, r()), 0.5); }
    for (let i = 0; i < 150; i++) { const a = r() * 6.283, d = o.r * lerp(1.0, 2.1, r()); add('grass', o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, lerp(0.9, 2.0, r()), 0, { lush: 1 }); }
  }
  w.sites = [];
  const site = (kind) => { for (let t = 0; t < 60; t++) { const [x, z] = spot(); if (ok(x, z) && Math.hypot(x, z) > 60 && dryLand(x, z) && slope(x, z) < 0.25 && w.rockAt(x, z) < 0.3 && w.sites.every((s) => Math.hypot(s.x - x, s.z - z) > 120)) { const s = { kind, x, z }; w.sites.push(s); return s; } } };
  for (let i = 0; i < 10; i++) { // skeletons of giant beasts
    const s = site('bones'); if (!s) continue; const a = r() * 6.283, big = lerp(0.8, 1.8, r()), n = 7 + ((r() * 5) | 0);
    for (let k = 0; k < n; k++) { const t = k / (n - 1), x = s.x + Math.sin(a) * (t - 0.5) * n * 2.1 * big, z = s.z + Math.cos(a) * (t - 0.5) * n * 2.1 * big; if (r() < 0.88) add('rib', x, z, big * (0.55 + 0.6 * Math.sin(Math.PI * (0.15 + t * 0.75))), 0, { rot: a, tilt: (r() - 0.5) * 0.3 }); }
  }
  for (let i = 0; i < 9; i++) { // lost temples
    const s = site('ruins'); if (!s) continue; const a = r() * 6.283, n = 3 + ((r() * 4) | 0), big = lerp(0.8, 1.35, r());
    for (let k = 0; k < n; k++) for (const e of [-1, 1]) {
      if (r() < 0.2) continue;
      const u = (k - (n - 1) / 2) * 6 * big, v = e * 5 * big;
      add('column', s.x + Math.sin(a) * u + Math.cos(a) * v, s.z + Math.cos(a) * u - Math.sin(a) * v, big, 1.05 * big, { cut: r() < 0.45 ? lerp(0.2, 0.7, r()) : 1, tilt: (r() - 0.5) * 0.12 });
    }
  }
  w.props = props;
  const none = [];
  w.near = (x, z) => grid.get(Math.floor(x / HASH) * 4096 + Math.floor(z / HASH)) || none;
}
