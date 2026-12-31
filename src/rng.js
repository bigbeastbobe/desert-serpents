// Seeded random numbers and noise, so one seed always rebuilds the same desert.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrapAngle = (a) => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };

// 2D gradient noise in about [-1, 1]. `period` makes it tile.
export function makeNoise(random) {
  const p = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; const a = random() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  for (let i = 255; i > 0; i--) { const j = (random() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const n = (x, y, period = 256) => {
    const fx = Math.floor(x), fy = Math.floor(y), dx = x - fx, dy = y - fy;
    const m = (v) => ((v % period) + period) % period & 255;
    const x0 = m(fx), x1 = m(fx + 1), y0 = m(fy), y1 = m(fy + 1);
    const u = dx * dx * dx * (dx * (dx * 6 - 15) + 10), v = dy * dy * dy * (dy * (dy * 6 - 15) + 10);
    const a = p[p[x0] + y0], b = p[p[x1] + y0], c = p[p[x0] + y1], d = p[p[x1] + y1];
    const n0 = gx[a] * dx + gy[a] * dy, n1 = gx[b] * (dx - 1) + gy[b] * dy;
    const n2 = gx[c] * dx + gy[c] * (dy - 1), n3 = gx[d] * (dx - 1) + gy[d] * (dy - 1);
    return (n0 + (n1 - n0) * u + (n2 + (n3 - n2) * u - n0 - (n1 - n0) * u) * v) * 1.5;
  };
  n.fbm = (x, y, oct, period = 256) => {
    let s = 0, a = 0.5;
    for (let i = 0; i < oct; i++) { s += a * n(x, y, period); x = x * 2 + (period === 256 ? 17.3 : 0); y = y * 2 + (period === 256 ? 9.1 : 0); if (period < 256) period *= 2; a *= 0.5; }
    return s;
  };
  return n;
}
