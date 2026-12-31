// Terrain, sky, water, rocks, plants, ruins.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, makeNoise, lerp } from './rng.js';
import { HALF, SIZE } from './world.js';
import { patch, nearShadows, COMMON, U } from './shared.js';

const CHUNK = 64, COUNT = SIZE / CHUNK, LODS = [32, 16, 8], LOD_AT = [96, 430, 1e9];

function chunkGeo(seg) {
  const p = [], idx = [], n = seg + 1, s = CHUNK / seg;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) p.push(i * s, 0, j * s);
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  const edge = []; // skirts hide seams between detail levels
  for (let i = 0; i < seg; i++) edge.push(i); for (let i = 0; i < seg; i++) edge.push(i * n + seg); for (let i = seg; i > 0; i--) edge.push(seg * n + i); for (let i = seg; i > 0; i--) edge.push(i * n);
  const base = p.length / 3; for (const e of edge) p.push(p[e * 3], -1, p[e * 3 + 2]);
  for (let i = 0; i < edge.length; i++) { const k = (i + 1) % edge.length; idx.push(edge[i], edge[k], base + i, edge[k], base + k, base + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); return g;
}
const LAND_FRAG = {
  fh: /* glsl */`float gRock, gRough, gGlint; vec2 gRip, gWall;`,
  color: /* glsl */`
  { vec2 p = vW.xz; vec4 nn = texture2D(uN, MAPUV(p)), mm = texture2D(uM, MAPUV(p));
    float dist = distance(vW, cameraPosition);
    vec4 n1 = texture2D(uNoise, p / 61.0), n2 = texture2D(uNoise, p / 11.0), n3 = texture2D(uNoise, p / 2.3);
    vec2 w = vec2(dot(p, uWind), dot(p, vec2(-uWind.y, uWind.x)));
    vec4 r1 = texture2D(uRip, w / 10.0), r2 = texture2D(uRip, (w + 31.0) / 37.0);
    vec2 slope = nn.xy; float up = sqrt(max(1.0 - dot(slope, slope), 0.0));
    gRock = smoothstep(0.34, 0.66, mm.r + (n2.r - 0.5) * 0.55);
    float salt = mm.a * (1.0 - gRock), wet = mm.g;
    float t = clamp(mm.b * 0.7 + (n1.g - 0.5) * 0.9 + 0.15, 0.0, 1.0);
    vec3 sand = mix(uSandA, uSandB, t);
    sand *= 0.86 + 0.24 * r1.b + 0.10 * (n3.r - 0.5) + 0.16 * (r1.a - 0.5) * smoothstep(40.0, 4.0, dist);
    sand = mix(sand, uRockA * 0.8, 0.20 * smoothstep(0.35, 0.15, r1.b) * smoothstep(0.4, 0.7, n1.b)); // dark grains settle in troughs
    sand = mix(sand, sand * vec3(1.16, 1.12, 1.03), smoothstep(0.94, 0.80, up));
    float crack = smoothstep(0.045, 0.0, abs(n2.b - 0.5)) * 0.4 + smoothstep(0.03, 0.0, abs(n3.g - 0.5)) * 0.25;
    sand = mix(sand, vec3(0.70, 0.66, 0.60) * (0.82 + 0.3 * n3.b) * (1.0 - crack), salt * smoothstep(0.35, 0.6, n1.r + salt * 0.3));
    float wall = smoothstep(0.90, 0.72, up); vec2 pw = vec2(p.x * 0.8 + p.y * 0.8, vW.y * 1.3); float away = smoothstep(60.0, 260.0, dist); vec4 q2 = mix(n2, mix(texture2D(uNoise, pw / 13.0), texture2D(uNoise, pw.yx / 83.0 + n1.b * 0.35), away), wall), q3 = mix(n3, mix(texture2D(uNoise, vec2(pw.x, pw.y * 2.2) / 4.1), texture2D(uNoise, pw / 37.0 + 0.4), away * 0.8), wall);
    float band = vW.y * 0.42 + (n1.r - 0.5) * 4.0 + (q2.g - 0.5) * mix(1.3, 5.0, away) + (texture2D(uNoise, p / 310.0).r - 0.5) * 9.0;
    float str = 0.5 + 0.5 * sin(band * 2.1) * sin(band * 0.73 + 1.3) * mix(1.0, 0.7, away);
    vec3 rock = mix(uRockA, uRockB, clamp(str * 1.05 + q2.r * 0.55 - 0.28, 0.0, 1.0)) * (0.45 + 1.05 * q3.r);
    rock = mix(rock, sand, smoothstep(0.80, 0.95, up) * smoothstep(0.35, 0.65, n1.a) * 0.85);
    vec3 col = mix(sand, rock, gRock);
    col = mix(col, vec3(0.085, 0.095, 0.03) * (0.6 + n3.r), smoothstep(0.35, 0.8, wet + (n2.r - 0.5) * 0.7) * 0.8);
    col *= 1.0 - 0.45 * smoothstep(0.55, 1.0, wet);
    diffuseColor.rgb = col;
    float calm = (1.0 - gRock) * (1.0 - salt * 0.85) * (1.0 - wet * 0.8);
    vec2 g = (r1.rg * 2.0 - 1.0) * 0.55 * calm * smoothstep(170.0, 12.0, dist) + (r2.rg * 2.0 - 1.0) * 0.24 * calm;
    g = uWind * g.x + vec2(-uWind.y, uWind.x) * g.y;
    vec2 e = vec2(0.012, 0.0); float rs = 0.9 * gRock + 0.12;
    g += vec2(texture2D(uNoise, p / 11.0 - e.xy).r - texture2D(uNoise, p / 11.0 + e.xy).r, texture2D(uNoise, p / 11.0 - e.yx).r - texture2D(uNoise, p / 11.0 + e.yx).r) * rs * 1.6;
    if (gRock > 0.01) { vec2 k = pw / 13.0; float h0 = q2.r + q3.r * 0.35; float hx = texture2D(uNoise, k + vec2(0.012, 0.0)).r + texture2D(uNoise, vec2(pw.x + 0.16, pw.y * 2.2) / 4.1).r * 0.35, hy = texture2D(uNoise, k + vec2(0.0, 0.012)).r + texture2D(uNoise, vec2(pw.x, pw.y * 2.2 + 0.16) / 4.1).r * 0.35; gWall = vec2(h0 - hx, h0 - hy) * wall * gRock * 5.0 * (1.0 - away); gWall.y += cos(band * 2.1) * 0.30 * wall * gRock * (1.0 - away * 0.6); } else gWall = vec2(0.0);
    gRip = g; gRough = mix(0.94, 0.8, gRock) - wet * 0.35 - salt * 0.12;
    gGlint = calm * step(0.985, r1.a) * smoothstep(26.0, 3.0, dist);
  }`,
  rough: 'roughnessFactor = gRough;',
  normal: /* glsl */`{ vec2 s = texture2D(uN, MAPUV(vW.xz)).xy; vec3 wn = vec3(s.x, sqrt(max(1.0 - dot(s, s), 0.02)), s.y);
    wn = normalize(wn + vec3(gRip.x + gWall.x * 0.7, gWall.y, gRip.y + gWall.x * 0.7)); normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }`,
  light: 'reflectedLight.directDiffuse += uSunCol * gGlint * land.z * 0.5;',
};
export class Terrain {
  constructor(scene) {
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 1 }), 'land', {
      height: true, ...LAND_FRAG,
      v: 'vec2 wp = (instanceMatrix * vec4(position, 1.0)).xz; transformed.y = landH(wp) + min(position.y, 0.0) * 5.0;',
    });
    this.m = new THREE.Matrix4(); this.box = new THREE.Box3(); this.frustum = new THREE.Frustum();
    this.meshes = LODS.map((s) => { const m = new THREE.InstancedMesh(chunkGeo(s), mat, COUNT * COUNT); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; m.renderOrder = -2; scene.add(m); return m; }); // first, so the sky only fills what is left
  }
  setWorld(w) {
    this.range = [];
    for (let j = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++) {
      let lo = 1e9, hi = -1e9; const x = i * CHUNK - HALF + 1, z = j * CHUNK - HALF + 1;
      for (let a = 0; a <= CHUNK; a += 4) for (let b = 0; b <= CHUNK; b += 4) { const h = w.height(x + a, z + b); if (h < lo) lo = h; if (h > hi) hi = h; }
      this.range.push(lo - 6, hi + 2);
    }
  }
  update(cam) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const n = [0, 0, 0], M = new THREE.Matrix4();
    for (let j = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++) {
      const x = i * CHUNK - HALF + 1, z = j * CHUNK - HALF + 1, k = (j * COUNT + i) * 2;
      if (Math.hypot(x + 32, z + 32) > 1090) continue;
      this.box.min.set(x, this.range[k], z); this.box.max.set(x + CHUNK, this.range[k + 1], z + CHUNK);
      if (!this.frustum.intersectsBox(this.box)) continue;
      const d = Math.hypot(Math.max(x - cam.position.x, 0, cam.position.x - x - CHUNK), Math.max(z - cam.position.z, 0, cam.position.z - z - CHUNK));
      const l = LOD_AT.findIndex((q) => d < q); this.meshes[l].setMatrixAt(n[l]++, M.makeTranslation(x, 0, z));
    }
    this.meshes.forEach((m, l) => { m.count = n[l]; m.instanceMatrix.needsUpdate = true; });
  }
}

export class Sky {
  constructor(scene, renderer) {
    const make = (env) => new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: !env, uniforms: U, toneMapped: !env,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `${COMMON} varying vec3 vD;
      float hash(vec3 p){ p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){ vec3 d = normalize(vD); vec3 c = skyCol(d);
      ${env ? 'if (d.y < 0.0) c = mix(c, uSandA * (uSunCol * max(uSun.y, 0.1) * 0.85 + uZenith * 0.7) * mix(1.0, 0.12, uNight), smoothstep(0.0, -0.18, d.y));' : `
        float s = dot(d, uSun);
        if (d.y > 0.0) {
          vec2 q = d.xz / (d.y + 0.16); vec2 w = vec2(dot(q, uWind), dot(q, vec2(-uWind.y, uWind.x)));
          float a = texture2D(uNoise, w * vec2(0.05, 0.16) + uTime * 0.0006).r, b = texture2D(uNoise, w * vec2(0.17, 0.42) + 0.3).g;
          float cl = smoothstep(0.52, 0.86, a * 0.75 + b * 0.35) * smoothstep(0.02, 0.22, d.y);
          vec3 lit = uSunCol * mix(0.95, 0.10, uNight) + uGlow * pow(max(s, 0.0), 4.0) * 0.9;
          c = mix(c, lit, cl * 0.5);
          vec3 g = d * 190.0; vec3 id = floor(g); float st = hash(id);
          float pt = smoothstep(0.32, 0.0, length(fract(g) - 0.5)) * step(0.988, st) * (0.35 + 0.65 * fract(st * 917.0)) * (0.8 + 0.2 * sin(uTime * 2.0 + st * 900.0));
          c += vec3(0.85, 0.9, 1.0) * pt * uNight * (1.0 - cl) * smoothstep(0.03, 0.3, d.y) * 1.1;
          float mw = texture2D(uNoise, d.xz * 0.8 + d.y).b * exp(-pow(dot(d, normalize(vec3(0.6, 0.25, -0.5))) * 3.6, 2.0)); c += vec3(0.055, 0.06, 0.09) * mw * uNight;
        }
        float disc = smoothstep(0.99980, 0.99990, s); vec3 moon = vec3(1.0, 0.97, 0.88) * (0.8 + 0.5 * texture2D(uNoise, d.xy * 7.0).r) * 1.4;
        c = mix(c + uSunCol * disc * 14.0 * (1.0 - step(0.9, uNight)), moon, step(0.9, uNight) * smoothstep(0.99955, 0.99962, s));`}
        gl_FragColor = vec4(c, 1.0);
        ${env ? '' : '#include <tonemapping_fragment>\n#include <colorspace_fragment>'} }`,
    });
    const geo = new THREE.SphereGeometry(1, 48, 32);
    this.mesh = new THREE.Mesh(geo, make(false)); this.mesh.frustumCulled = false; this.mesh.renderOrder = -1; scene.add(this.mesh);
    this.env = new THREE.Scene(); const e = new THREE.Mesh(geo, make(true)); e.frustumCulled = false; this.env.add(e);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.scene = scene;
  }
  bake(w) { this.rt?.dispose(); this.rt = this.pmrem.fromScene(this.env); this.scene.environment = this.rt.texture; this.scene.environmentIntensity = w.time.env; }
}

// ---- prop models, all built from maths ----
const R = rng(31), nz = makeNoise(R), V = (x, y, z) => new THREE.Vector3(x, y, z);
function paint(g, c, c2) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3), p = g.attributes.position; g.computeBoundingBox(); const b = g.boundingBox;
  for (let i = 0; i < n; i++) { const t = c2 ? (p.getY(i) - b.min.y) / (b.max.y - b.min.y) : 0; for (let k = 0; k < 3; k++) a[i * 3 + k] = lerp(c[k], (c2 || c)[k], t); }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function rock(detail, cuts, flat) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const planes = Array.from({ length: cuts }, () => [V(R() - 0.5, (R() - 0.5) * 0.8, R() - 0.5).normalize(), lerp(0.52, 0.85, R())]), p = g.attributes.position, v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); for (const [n, d] of planes) { const o = v.dot(n) - d; if (o > 0) v.addScaledVector(n, -o * 0.94); }
    const q = 1 + nz(v.x * 2.2 + 5, v.y * 2.2 + v.z * 1.7) * 0.13 + nz(v.x * 6 + v.z * 3, v.y * 7 + 3) * 0.05; v.multiplyScalar(q); v.y *= flat; p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return paint(g, [1, 1, 1]);
}
function tube(pts, rad, seg = 7, ribs = 0) {
  const pos = [], idx = [], up = V(0.13, 0.2, 1).normalize();
  pts.forEach((p, i) => {
    const t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize(), a = up.clone().cross(t).normalize(), b = t.clone().cross(a);
    for (let k = 0; k < seg; k++) { const q = k / seg * 6.28318, r = rad[i] * (ribs ? 0.86 + 0.14 * Math.abs(Math.cos(q * ribs / 2)) : 1), c = Math.cos(q) * r, s = Math.sin(q) * r; pos.push(p.x + a.x * c + b.x * s, p.y + a.y * c + b.y * s, p.z + a.z * c + b.z * s); }
  });
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function cactus(arms, seg) {
  const stem = (pts, r) => { const c = new THREE.CatmullRomCurve3(pts).getPoints(12); return tube(c, c.map((_, i) => r * (i > 10 ? 0.62 - (i - 11) * 0.55 : i === 0 ? 0.85 : 1)), seg, seg / 2); }, parts = [stem([V(0, -0.3, 0), V(0.04, 2, 0), V(0, 4.4, 0.05)], 0.36)];
  for (let i = 0; i < arms; i++) { const a = i * 2.4 + R(), y = lerp(1.4, 2.4, R()), l = lerp(0.8, 1.1, R()), h = lerp(1, 1.9, R()), c = Math.cos(a), s = Math.sin(a); parts.push(stem([V(c * 0.2, y, s * 0.2), V(c * l * 0.8, y + 0.05, s * l * 0.8), V(c * l, y + 0.5, s * l), V(c * l, y + h, s * l)], 0.23)); }
  return paint(mergeGeometries(parts), [0.10, 0.115, 0.05], [0.12, 0.17, 0.065]);
}
function blades(n, h, spread, w, c1, c2, droop) {
  const pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, l = h * lerp(0.5, 1, R()), s = spread * lerp(0.3, 1, R()), bx = Math.cos(a), bz = Math.sin(a), px = -bz * w, pz = bx * w, o = R() * 0.12 * spread, k = pos.length / 3;
    for (let q = 0; q <= 3; q++) { const t = q / 3, x = bx * (o + s * t * t), z = bz * (o + s * t * t), y = l * (t - droop * t * t), f = 1 - t * 0.92; pos.push(x - px * f, y, z - pz * f, x + px * f, y, z + pz * f); if (q < 3) idx.push(k + q * 2, k + q * 2 + 1, k + q * 2 + 2, k + q * 2 + 1, k + q * 2 + 3, k + q * 2 + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return paint(g, c1, c2);
}
function shrub() {
  const parts = [];
  for (let i = 0; i < 11; i++) { const a = R() * 6.28, l = lerp(0.5, 0.95, R()), e = V(Math.cos(a) * l, lerp(0.35, 0.95, R()), Math.sin(a) * l); parts.push(paint(tube([V(0, -0.05, 0), e.clone().multiplyScalar(0.5).add(V(0, 0.08, 0)), e], [0.032, 0.02, 0.008], 4), [0.13, 0.09, 0.055]));
    for (let k = 0; k < 3; k++) { const b = blades(6, 0.24, 0.17, 0.014, [0.13, 0.115, 0.05], [0.24, 0.21, 0.10], 0.3); const t = lerp(0.55, 1, R()); b.translate(e.x * t, e.y * t, e.z * t); parts.push(b); } }
  return mergeGeometries(parts);
}
function deadTree() {
  const parts = [], grow = (p, d, l, r, n) => {
    const pts = [p], rad = [r]; let q = p.clone(), e = d.clone(); for (let i = 1; i <= 4; i++) { e.add(V(R() - 0.5, (R() - 0.35) * 0.6, R() - 0.5).multiplyScalar(0.42)).normalize(); q = q.clone().addScaledVector(e, l / 4); pts.push(q); rad.push(r * (1 - i * 0.14)); }
    parts.push(tube(pts, rad, n > 1 ? 8 : 5)); if (n > 0) for (let i = 0; i < (n > 2 ? 3 : 2); i++) grow(pts[2 + (i % 3)], e.clone().add(V(R() - 0.5, R() * 0.4, R() - 0.5).multiplyScalar(1.9)).normalize(), l * 0.68, r * 0.52, n - 1); };
  grow(V(0, -0.2, 0), V(0, 1, 0), 2.1, 0.22, 3); return paint(mergeGeometries(parts), [0.17, 0.12, 0.085], [0.27, 0.22, 0.17]);
}
function palm(n) {
  const c = new THREE.CatmullRomCurve3([V(0, -0.3, 0), V(0.25, 2, 0), V(0.75, 4.2, 0.1), V(1.0, 6, 0.1)]).getPoints(20), parts = [paint(tube(c, c.map((_, i) => 0.23 - i * 0.005 + (i % 2) * 0.03), 9), [0.17, 0.11, 0.07])], top = c[20];
  const pos = [], idx = [];
  for (let f = 0; f < 15; f++) { const a = f / 15 * 6.283 + R() * 0.3, lift = lerp(0.1, 1.1, R()), L = lerp(2.3, 3.1, R()), cx = Math.cos(a), cz = Math.sin(a), at = (t) => V(top.x + cx * L * t, top.y + lift * Math.sin(t * 2.2) - 1.7 * t * t * t, top.z + cz * L * t);
    parts.push(paint(tube([0, 0.2, 0.4, 0.6, 0.8, 1].map(at), [0.045, 0.036, 0.028, 0.02, 0.013, 0.004], 4), [0.13, 0.13, 0.05]));
    for (let i = 1; i < n; i++) for (const e of [-1, 1]) { const t = i / n, p = at(t), q = at(t + 0.4 / n), l = 0.95 * Math.sin(Math.PI * (0.12 + t * 0.83)) * lerp(0.85, 1.1, R()), k = pos.length / 3; pos.push(p.x, p.y, p.z, q.x, q.y, q.z, p.x + cx * l * 0.55 - cz * e * l, p.y - l * 0.42, p.z + cz * l * 0.55 + cx * e * l); idx.push(k, k + 1, k + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); parts.push(paint(g, [0.055, 0.085, 0.025], [0.12, 0.17, 0.05])); return mergeGeometries(parts);
}
function rib() {
  const parts = []; for (const e of [-1, 1]) { const pts = [], rad = []; for (let i = 0; i <= 12; i++) { const t = i / 12, a = t * 2.35; pts.push(V(e * Math.sin(a) * 2.3 * (1 - t * 0.12), 3.3 * (0.5 + 0.5 * Math.cos(a)) * 1.25 - 0.55, 0.35 * Math.sin(t * 3))); rad.push(lerp(0.2, 0.075, t) + 0.03 * Math.sin(t * 9)); } parts.push(tube(pts, rad, 8)); }
  const v = rock(2, 5, 0.8); v.scale(0.42, 0.42, 0.42); v.translate(0, 3.6, 0); parts.push(v); parts.forEach((g) => paint(g, [0.56, 0.48, 0.36], [0.66, 0.59, 0.47])); return mergeGeometries(parts);
}
function column() {
  const seg = 40, prof = [[1.05, -1], [1.05, 0.3], [0.9, 0.42], [0.74, 0.55]]; for (let i = 0; i <= 14; i++) prof.push([0.72 - i * 0.007, 0.6 + i * 0.42]); const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.5) { const a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 - 0.075 * Math.pow(Math.abs(Math.sin(a * 8)), 0.6) + nz(a * 2 + 9, y * 1.3) * 0.07; p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); if (y > 6.3) p.setY(i, y + nz(Math.cos(a) * 1.5, Math.sin(a) * 1.5 + 8) * 0.9); } }
  g.deleteAttribute('uv'); const cap = new THREE.CircleGeometry(0.62, 20); cap.rotateX(-Math.PI / 2); cap.translate(0, 6.42, 0); cap.deleteAttribute('uv'); g.computeVertexNormals(); return paint(mergeGeometries([g, cap]), [0.50, 0.38, 0.25], [0.60, 0.48, 0.34]);
}

export class Props {
  constructor(scene, hq) {
    this.near = hq ? 1 : 0.8; const seg = hq ? 26 : 16, surf = /* glsl */`
      { vec4 a = texture2D(uNoise, vW.xz / 5.0 + vW.y * 0.07), b = texture2D(uNoise, vec2(vW.x + vW.z, vW.y) / 3.1), c = texture2D(uNoise, vec2(vW.x - vW.z, vW.y * 1.7) / 1.1); gH = b.r * 0.6 + c.g * 0.4;
        float up = normalize(cross(dFdx(vW), dFdy(vW))).y;`;
    const bump = '{ vec3 dx = dFdx(vW), dy = dFdy(vW); vec3 n0 = (vec4(normal, 0.0) * viewMatrix).xyz; vec3 r1 = cross(dy, n0), r2 = cross(n0, dx); float det = dot(dx, r1); vec3 g = sign(det) * (dFdx(gH) * r1 + dFdy(gH) * r2); float k = abs(det); if (k > 1e-9) { vec3 w = normalize(k * n0 - gBump * g); normal = normalize((viewMatrix * vec4(w, 0.0)).xyz); } }';
    const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true, ...o });
    this.rockMat = patch(std(), 'rock', { fh: 'float gH; const float gBump = 0.16;', color: `${surf}
        float str = 0.5 + 0.5 * sin(vW.y * 2.4 + a.r * 7.0); vec3 rk = mix(uRockA, uRockB, clamp(str * 0.5 + b.r * 0.75 - 0.1, 0.0, 1.0)) * (0.55 + 0.9 * c.r);
        rk = mix(rk, mix(uSandA, uSandB, 0.5), smoothstep(0.72, 0.95, up + (b.g - 0.5) * 0.5) * 0.7); diffuseColor.rgb = diffuseColor.rgb * rk; }`, normal: bump });
    this.stoneMat = patch(std({ side: THREE.DoubleSide }), 'stone', { fh: 'float gH; const float gBump = 0.05;', color: `${surf} diffuseColor.rgb *= 0.5 + 0.85 * gH; diffuseColor.rgb = mix(diffuseColor.rgb, uSandA, smoothstep(0.62, 0.8, a.g) * 0.4); }`, normal: bump });
    const sway = 'transformed.xz += uWind * position.y * position.y * SWAY * (0.6 + sin(uTime * 2.1 + instanceMatrix[3].x + instanceMatrix[3].z * 0.7) + 0.4 * sin(uTime * 5.3 + position.x * 3.0));';
    this.leafMat = patch(std({ side: THREE.DoubleSide }), 'leaf', { v: sway.replace('SWAY', '0.045') });
    this.palmMat = patch(std({ side: THREE.DoubleSide, roughness: 0.6 }), 'palm', { v: sway.replace('SWAY', '0.0035') });
    const def = (type, geos, mat, dist, max, shadow = true) => ({ type, dist, meshes: geos.map((g) => { const m = new THREE.InstancedMesh(g, mat, max); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.count = 0; nearShadows(m); scene.add(m); m.setColorAt(0, new THREE.Color(1, 1, 1)); return m; }) });
    this.defs = [
      def('rock', [rock(3, 9, 0.7), rock(3, 12, 0.62), rock(3, 7, 0.8)], this.rockMat, 230, 500), def('boulder', [rock(5, 11, 0.85), rock(5, 14, 0.75), rock(5, 9, 1.1)], this.rockMat, 900, 160),
      def('cactus', [cactus(3, seg), cactus(2, seg), cactus(0, seg)], this.stoneMat, 330, 260), def('shrub', [shrub(), shrub(), shrub()], this.leafMat, 150, 260), def('grass', [blades(26, 0.75, 0.5, 0.012, [0.20, 0.15, 0.07], [0.42, 0.33, 0.17], 0.35), blades(34, 0.6, 0.6, 0.011, [0.18, 0.13, 0.06], [0.38, 0.29, 0.14], 0.45), blades(20, 0.95, 0.45, 0.012, [0.22, 0.16, 0.08], [0.45, 0.36, 0.19], 0.3)], this.leafMat, 110, 420, false),
      def('tree', [deadTree(), deadTree(), deadTree()], this.stoneMat, 420, 60), def('palm', [palm(hq ? 30 : 18), palm(hq ? 30 : 18), palm(hq ? 30 : 18)], this.palmMat, 600, 90), def('rib', [rib()], this.stoneMat, 520, 130), def('column', [column()], this.stoneMat, 620, 130),
    ];
    const wm = patch(new THREE.MeshStandardMaterial({ color: 0x0d3b38, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.86 }), 'water', { normal: 'vec2 q = (texture2D(uNoise, vW.xz / 9.0 + uTime * 0.012).rg + texture2D(uNoise, vW.zx / 5.0 - uTime * 0.017).gb - 1.0) * 0.22 * smoothstep(130.0, 5.0, distance(vW, cameraPosition)) * 0.55; normal = normalize((viewMatrix * vec4(normalize(vec3(q.x, 1.0, q.y)), 0.0)).xyz);' });
    this.water = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(new THREE.CircleGeometry(1.25, 48).rotateX(-Math.PI / 2), wm); m.visible = false; m.receiveShadow = true; scene.add(m); return m; }); this.at = V(1e9, 0, 0);
  }
  setWorld(w) { this.w = w; this.at.set(1e9, 0, 0); this.water.forEach((m, i) => { const o = w.oases[i]; m.visible = !!o; if (o) { m.position.set(o.x, o.y, o.z); m.scale.setScalar(o.r); } }); }
  update(p, scale, reach) {
    if (Math.hypot(p.x - this.at.x, p.z - this.at.z) < 9 && Math.abs(reach - this.reach) < reach * 0.15) return; this.at.set(p.x, 0, p.z); this.reach = reach; const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = V(1, 1, 1), O = V(0, 0, 0), C = new THREE.Color();
    for (const d of this.defs) {
      const n = d.meshes.map(() => 0), far = d.type === 'boulder' ? d.dist * this.near : d.dist * scale * this.near;
      const shade = reach + 18; // near ones first, so the shadow pass can stop early
      for (let pass = 0; pass < 2; pass++) { if (pass) d.meshes.forEach((m, k) => { m.nearCount = n[k]; }); for (const o of this.w.props[d.type]) {
        const l = Math.hypot(o.x - p.x, o.z - p.z); if (l > far || (l < shade) === !!pass) continue; const k = o.v % d.meshes.length, m = d.meshes[k]; if (n[k] >= m.instanceMatrix.count) continue;
        const s = o.s * Math.min(1, (far - l) / (far * 0.12)); E.set(o.tilt, o.rot, o.tilt * 0.6); Q.setFromEuler(E); S.set(s, s * (o.cut || 1), s); const sink = d.type === 'boulder' || d.type === 'rock' ? 0.22 : d.type === 'column' ? 0.25 : 0.03;
        M.compose(O.set(o.x, o.y - s * sink, o.z), Q, S); m.setMatrixAt(n[k], M); const c = 0.78 + o.tint * 0.44; if (o.lush) C.setRGB(0.42 * c, 0.75 * c, 0.4 * c); else C.setRGB(c, c * 0.99, c * 0.97); m.setColorAt(n[k]++, C);
      } }
      d.meshes.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
    }
  }
}
