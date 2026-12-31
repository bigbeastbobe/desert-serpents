// Snake bodies are bent on the graphics card from a small table of points, so dozens can slither at once.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patch, nearShadows, U } from './shared.js';
import { smooth, clamp, lerp } from './rng.js';
import { STEP, CAP } from './sim.js';

const W = 96, META = 4, ROWS = 48, TRAILS = 12, TP = 150, TW = 3;

function bodyGeo(rings, seg) {
  const p = [], idx = [], n = seg + 1;
  for (let i = 0; i <= rings; i++) for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2 - Math.PI / 2; p.push(Math.cos(a), Math.sin(a), i / rings); }
  for (let i = 0; i < rings; i++) for (let k = 0; k < seg; k++) { const a = i * n + k; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  g.setAttribute('aRow', new THREE.InstancedBufferAttribute(new Float32Array(ROWS), 1)); g.instanceCount = 0; return g;
}
const BODY_VH = /* glsl */`
attribute float aRow; uniform highp sampler2D uBody;
varying vec2 vS; varying vec3 vT, vB; flat varying vec4 vC1, vC2, vC3, vX;
vec4 bp(int i, int r) { return texelFetch(uBody, ivec2(clamp(i, 0, ${W - 1}), r), 0); }
vec3 sPos, sNor;
void bend() {
  int row = int(aRow + 0.5); float f = position.z * ${(W - 1).toFixed(1)}; int i = min(int(f), ${W - 2}); float t = f - float(i);
  vec4 a = bp(i - 1, row), b = bp(i, row), c = bp(i + 1, row), d = bp(i + 2, row);
  vec4 q = 0.5 * ((2.0 * b) + (c - a) * t + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t + (3.0 * b - a - 3.0 * c + d) * t * t * t);
  vec3 tn = normalize(0.5 * ((c.xyz - a.xyz) + 2.0 * (2.0 * a.xyz - 5.0 * b.xyz + 4.0 * c.xyz - d.xyz) * t + 3.0 * (3.0 * b.xyz - a.xyz - 3.0 * c.xyz + d.xyz) * t * t) + vec3(1e-5, 0.0, 0.0));
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), tn)), up = cross(tn, side); float r = max(q.w, 0.0);
  float y = position.y < 0.0 ? position.y * 0.72 : position.y * (0.92 + 0.05 * position.y);
  sPos = q.xyz + side * position.x * r * 1.04 + up * y * r; sNor = normalize(side * position.x + up * position.y);
  vC1 = texelFetch(uBody, ivec2(${W}, row), 0); vC2 = texelFetch(uBody, ivec2(${W + 1}, row), 0); vC3 = texelFetch(uBody, ivec2(${W + 2}, row), 0); vX = texelFetch(uBody, ivec2(${W + 3}, row), 0);
  vS = vec2(atan(position.x, position.y), position.z * vC3.w / vC2.w); vT = tn; vB = normalize(cross(tn, sNor));
}`;
// Skin colours by species; s.x = angle from spine, s.y = distance along in body radii
const SKIN = /* glsl */`
vec3 skin(vec2 s, vec3 c1, vec3 c2, vec3 c3, float kind, float id, float seed) {
  float a = abs(s.x), n = texture2D(uNoise, vec2(s.x * 0.11, s.y * 0.028) + seed).r, m = 0.0, rim = 0.0; float j = (id - 0.5) * 0.16;
  if (kind < 0.5) { float q = abs(fract(s.y / 4.6) - 0.5) * 2.0, d = a / 1.25 + q * 0.95 + j; m = smoothstep(0.86, 0.80, d) * (1.0 - 0.55 * smoothstep(0.46, 0.30, d)); rim = smoothstep(0.80, 0.88, d) * smoothstep(1.04, 0.96, d);
    float q2 = abs(fract(s.y / 4.6 + 0.5) - 0.5) * 2.0; m = max(m, smoothstep(0.42, 0.34, length(vec2((a - 1.45) * 1.1, q2 * 0.95)) + j)); }
  else if (kind < 1.5) { float q = fract(s.y / 5.2) + j * 0.5; m = smoothstep(0.02, 0.05, q) * smoothstep(0.50, 0.46, q); rim = (smoothstep(-0.10, -0.06, q - 0.56) * smoothstep(0.08, 0.04, q - 0.56)) + smoothstep(0.90, 0.94, q); }
  else if (kind < 2.5) { float q = fract(s.y / 3.4 + sin(s.y * 0.7 + seed * 9.0) * 0.12); m = smoothstep(0.62, 0.50, length(vec2(a * 0.62, (q - 0.5) * 1.7)) + j + (n - 0.5) * 0.7); }
  else if (kind < 3.5) { m = smoothstep(0.30, 0.38, a + j) * smoothstep(0.78, 0.70, a + j) + smoothstep(1.25, 1.33, a + j) * smoothstep(1.6, 1.5, a + j) * 0.7; }
  else { m = smoothstep(0.50, 0.62, n + j * 1.6) * 0.85; rim = smoothstep(0.80, 0.9, id) * 0.4; }
  vec3 c = mix(c1 * (0.78 + 0.5 * n), c2, clamp(m, 0.0, 1.0)); c = mix(c, c3 * 0.9, clamp(rim, 0.0, 1.0) * 0.75);
  c = mix(c, mix(c1, c3, 0.45), smoothstep(1.0, 1.9, a) * 0.6); return c * (0.85 + 0.3 * id);
}`;

// ---- head ----
function loft(rows, seg, lower) { // rows: z, half width, top, bottom, squareness
  const p = [], idx = [], mask = [], n = seg + 1;
  for (const [z, w, t, b] of rows) for (let k = 0; k <= seg; k++) {
    const a = (k / seg) * Math.PI * 2 - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), e = 0.82; const x = Math.sign(c) * Math.abs(c) ** e * w, y = s > 0 ? (lower ? t - s ** 1.6 * b * 0.62 * (z > 0 ? 1 : 0.2) : s ** e * t) : -(Math.abs(s) ** e) * b * (!lower && z > 0.4 ? -1.5 * Math.abs(s) ** 1.2 : 1); // hollow jaws
    p.push(x, y, z); mask.push(z > (lower ? 0.35 : -0.3) && (lower ? s > 0.02 : s < -0.02) && Math.abs(c) < 0.93 ? 1 : 0);
  }
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < seg; k++) { const a = i * n + k; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aMask', new THREE.Float32BufferAttribute(mask, 1)); g.setIndex(idx); g.computeVertexNormals();
  const nr = g.attributes.normal; for (let i = 0; i < rows.length; i++) { const a = i * n, b = a + seg, x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b), l = Math.hypot(x, y, z) || 1; nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
const upperGeo = () => {
  const g = loft([[-1.0, 0.82, 0.80, 0.62], [-0.6, 0.98, 0.84, 0.62], [-0.2, 1.24, 0.90, 0.5], [0.2, 1.40, 0.95, 0.24], [0.6, 1.36, 0.98, 0.10], [1.0, 1.19, 0.97, 0.06], [1.35, 1.02, 0.86, 0.05], [1.75, 0.89, 0.69, 0.05], [2.15, 0.78, 0.58, 0.06], [2.45, 0.62, 0.48, 0.08], [2.62, 0.38, 0.32, 0.08], [2.68, 0.02, 0.1, 0.02]], 28), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // brow ridges, eye sockets, nostril and heat pits
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), dent = (cx, cy, cz, r, k) => { const d = Math.hypot(Math.abs(x) - cx, y - cy, z - cz); return d < r ? k * (1 - d / r) : 0; };
    if (y > 0.05) { const b = dent(0.78, 0.92, 1.2, 0.62, 0.17); p.setY(i, y + b); p.setX(i, x + Math.sign(x) * (b * 0.7 - dent(1.05, 0.5, 1.25, 0.4, 0.2) - dent(0.74, 0.3, 1.85, 0.25, 0.12) - dent(0.5, 0.38, 2.42, 0.22, 0.12))); }
  }
  g.computeVertexNormals(); return g;
};
const lowerGeo = () => loft([[-0.3, 1.02, 0.05, 0.62], [0.2, 1.30, 0.05, 0.52], [0.6, 1.27, 0.03, 0.44], [1.0, 1.10, 0.02, 0.40], [1.5, 0.90, 0.02, 0.35], [2.0, 0.74, 0.02, 0.29], [2.35, 0.56, 0.02, 0.21], [2.52, 0.32, 0.02, 0.12], [2.56, 0.02, 0.01, 0.02]], 24, true);
function fangGeo() {
  const parts = []; for (const e of [-1, 1]) { const c = new THREE.ConeGeometry(0.095, 0.85, 8, 5); c.rotateX(Math.PI); c.translate(0, -0.42, 0); const p = c.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) - y * y * 0.34); } c.translate(e * 0.42, 0, 1.95); c.computeVertexNormals(); parts.push(c); } return mergeGeometries(parts);
}
function eyeGeo() { const r = new THREE.SphereGeometry(0.235, 20, 14), l = r.clone().rotateY(Math.PI); for (const [g, e] of [[r, 1], [l, -1]]) { g.rotateY(-e * 0.42); g.rotateX(-0.06); g.translate(e * 0.90, 0.60, 1.24); } return mergeGeometries([r, l]); }
function tongueGeo() {
  const p = [], idx = [], rib = (pts) => { const k = p.length / 3; pts.forEach(([x, y, z, w]) => p.push(x - w, y, z, x + w, y, z)); for (let i = 0; i < pts.length - 1; i++) { const a = k + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } };
  rib([[0, 0, 0, 0.07], [0, 0.02, 0.6, 0.065], [0, 0, 1.05, 0.05]]); rib([[0.02, 0, 1.0, 0.035], [0.1, 0.03, 1.3, 0.025], [0.24, 0.12, 1.55, 0.004]]); rib([[-0.02, 0, 1.0, 0.035], [-0.1, 0.03, 1.3, 0.025], [-0.24, 0.12, 1.55, 0.004]]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function eyeTex() { // slit pupil, iris fibres
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#1a120a'; g.fillRect(0, 0, 256, 128); g.save(); g.translate(128, 64);
  const r = g.createRadialGradient(0, 0, 4, 0, 0, 46); r.addColorStop(0, '#fff3b0'); r.addColorStop(0.55, '#d8d8d8'); r.addColorStop(0.9, '#7a7a7a'); r.addColorStop(1, '#15100a'); g.fillStyle = r; g.beginPath(); g.arc(0, 0, 47, 0, 7); g.fill();
  for (let i = 0; i < 90; i++) { const a = i / 90 * 6.283, q = 0.5 + 0.5 * Math.sin(i * 12.99); g.strokeStyle = `rgba(20,10,0,${0.1 + q * 0.3})`; g.beginPath(); g.moveTo(Math.cos(a) * 9, Math.sin(a) * 9); g.lineTo(Math.cos(a) * 45, Math.sin(a) * 45); g.stroke(); }
  g.fillStyle = '#040302'; g.beginPath(); g.ellipse(0, 0, 7.5, 40, 0, 0, 7); g.fill(); g.restore(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const EYES = [[1.0, 0.62, 0.12], [0.95, 0.74, 0.34], [1.0, 0.20, 0.05]];

export class Serpents {
  constructor(scene, hq) {
    this.data = new Float32Array((W + META) * ROWS * 4); this.tex = new THREE.DataTexture(this.data, W + META, ROWS, THREE.RGBAFormat, THREE.FloatType);
    const uniforms = { uBody: { value: this.tex } }, scaleN = 'float big = clamp(floor(vC2.w * 1.2 + 0.6), 1.0, 4.0); vec4 sc = texture2D(uScale, vec2(vS.x / 6.28318 * 7.0, vS.y / 0.96) * big);'; // giants have more scales, not bigger ones
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.45 }), 'body', {
      uniforms, vh: BODY_VH, vn: 'bend(); objectNormal = sNor;', v: 'transformed = sPos;', fh: `varying vec2 vS; varying vec3 vT, vB; flat varying vec4 vC1, vC2, vC3, vX; vec4 gSc; float gBelly;${SKIN}`,
      color: `{ ${scaleN} gSc = sc; float a = abs(vS.x); gBelly = smoothstep(2.0, 2.25, a);
        vec3 c = skin(vS, vC1.rgb, vC2.rgb, vC3.rgb, vX.x, sc.a, vX.y); vec3 b = vC3.rgb * (0.75 + 0.25 * smoothstep(0.0, 0.25, fract(vS.y / 0.55)));
        c = mix(c, b, gBelly) * mix(0.30 + 0.85 * smoothstep(0.08, 0.55, sc.b), 1.0, gBelly);
        c = mix(c, uSandA, smoothstep(1.4, 2.4, a) * 0.22 * texture2D(uNoise, vS * vec2(0.3, 0.12)).g); // dust on the flanks
        diffuseColor.rgb = mix(c, vec3(0.8, 0.05, 0.02), vC1.w * 0.28) * (1.0 - 0.45 * vX.z); }`,
      rough: 'roughnessFactor = mix(0.62, 0.34, smoothstep(0.3, 0.8, gSc.b)) + vX.z * 0.3;',
      normal: 'vec3 wn = (vec4(normal, 0.0) * viewMatrix).xyz; vec2 k = (gSc.rg * 2.0 - 1.0) * (1.0 - gBelly) * smoothstep(60.0, 8.0, distance(vW, cameraPosition)) * 0.62; normal = normalize((viewMatrix * vec4(normalize(wn - normalize(vB) * k.x - normalize(vT) * k.y), 0.0)).xyz);',
    });
    const depth = new THREE.MeshDepthMaterial(); depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BODY_VH}`).replace('#include <begin_vertex>', 'bend(); vec3 transformed = sPos;'); }; depth.customProgramCacheKey = () => 'bodydepth';
    const mk = (rings, seg) => { const m = new THREE.Mesh(bodyGeo(rings, seg), mat); m.customDepthMaterial = depth; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
    this.near = mk(hq ? 260 : 180, hq ? 24 : 18); this.far = mk(90, 8); const fg = this.far.geometry; let fc = 0; this.far.onBeforeShadow = () => { fc = fg.instanceCount; fg.instanceCount = this.nearFar || 0; }; this.far.onAfterShadow = () => { fg.instanceCount = fc; };

    const HV = 'attribute vec3 aC1, aC2, aC3; attribute vec4 aK; varying vec3 vP, vNo, hC1, hC2, hC3; varying vec4 vK; attribute float aMask; varying float vMask; varying vec3 vAX, vAZ;', HV2 = 'vP = position; vNo = normal; hC1 = aC1; hC2 = aC2; hC3 = aC3; vK = aK; vMask = aMask; vAX = normalize((modelViewMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz); vAZ = normalize((modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);';
    const headMat = (lower) => patch(new THREE.MeshStandardMaterial({ roughness: 0.42, side: THREE.DoubleSide }), 'head' + lower, {
      vh: HV, v: HV2, fh: `varying vec3 vP, vNo, hC1, hC2, hC3; varying vec4 vK; varying float vMask; varying vec3 vAX, vAZ; vec4 gSc; float gSide; ${SKIN}`,
      color: `{ float side = smoothstep(0.35, 0.75, abs(normalize(vNo).x)); gSide = side; float big = clamp(floor(vK.z * 1.2 + 0.6), 1.0, 4.0); vec2 u1 = vP.xz * 0.85 * big, u2 = vP.zy * vec2(0.85, 1.0) * big; gSc = mix(texture2D(uScale, u1), texture2D(uScale, u2), side);
        float ang = atan(vP.x, max(vP.y, 0.001)); vec3 c = mix(hC1 * 1.05, hC2, smoothstep(0.55, 0.75, texture2D(uNoise, vP.xz * 0.16 + vK.y).g + 0.12));
        float line = abs(vP.y - 0.56 + (vP.z - 1.2) * -0.16); c = mix(c, hC2 * 0.8, smoothstep(0.20, 0.12, line) * smoothstep(1.35, 1.1, vP.z) * side); // dark stripe behind the eye
        c = mix(c, hC3, smoothstep(0.30, 0.12, vP.y) * 0.85); ${lower ? 'c = hC3 * 0.92;' : 'c *= 1.0 - 0.85 * smoothstep(0.13, 0.05, length(vec3(abs(vP.x) - 0.46, vP.y - 0.36, vP.z - 2.44))) - 0.7 * smoothstep(0.15, 0.06, length(vec3(abs(vP.x) - 0.76, vP.y - 0.28, vP.z - 1.86)));'}
        c *= (0.45 + 0.7 * smoothstep(0.08, 0.6, gSc.b)) * (0.85 + 0.3 * gSc.a); float fold = texture2D(uNoise, vP.xz * vec2(0.55, 0.16)).r; vec3 fl = mix(vec3(0.17, 0.022, 0.022), vec3(0.42, 0.125, 0.115), smoothstep(0.35, 0.72, fold)) * smoothstep(0.1, 2.0, vP.z) * (0.55 + 0.45 * smoothstep(0.0, 0.5, abs(vP.x)));
        diffuseColor.rgb = mix(mix(c, fl, smoothstep(0.4, 0.8, vMask)), vec3(0.8, 0.05, 0.02), vK.x * 0.28); }`,
      rough: 'roughnessFactor = mix(0.45, 0.2, vMask);',
      normal: 'vec2 kt = (gSc.rg * 2.0 - 1.0) * (1.0 - vMask) * 0.55; vec3 aY = cross(vAZ, vAX); normal = normalize(normal + mix(vAX * kt.x + vAZ * kt.y, vAZ * kt.x + aY * kt.y, gSide));',
    });
    const inst = (g, m, attrs) => { const o = new THREE.InstancedMesh(g, m, ROWS); nearShadows(o); o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; o.count = 0; if (attrs) { o.at = {}; for (const [k, n] of [['aC1', 3], ['aC2', 3], ['aC3', 3], ['aK', 4]]) { o.at[k] = new THREE.InstancedBufferAttribute(new Float32Array(ROWS * n), n); g.setAttribute(k, o.at[k]); } } scene.add(o); return o; };
    this.upper = inst(upperGeo(), headMat(false), true); this.lower = inst(lowerGeo(), headMat(true), true);
    this.fangs = inst(fangGeo(), patch(new THREE.MeshStandardMaterial({ color: 0xf3e9d2, roughness: 0.22 }), 'fang')); this.tongue = inst(tongueGeo(), patch(new THREE.MeshStandardMaterial({ color: 0x2a0608, roughness: 0.4, side: THREE.DoubleSide }), 'tongue'));
    this.eyes = inst(eyeGeo(), patch(new THREE.MeshPhysicalMaterial({ map: eyeTex(), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 }), 'eye')); this.eyes.setColorAt(0, new THREE.Color(1, 1, 1));

    // grooves left in the sand
    const n = TRAILS * TP * TW; this.tp = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.tu = new THREE.BufferAttribute(new Float32Array(n * 3), 3); const idx = [];
    for (let t = 0; t < TRAILS; t++) for (let i = 0; i < TP - 1; i++) for (let v = 0; v < TW - 1; v++) { const a = (t * TP + i) * TW + v; idx.push(a, a + 1, a + TW, a + 1, a + TW + 1, a + TW); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', this.tp); g.setAttribute('aU', this.tu); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
    // Drawn between the sand and the snakes, and nudged toward the camera, so bumps in the ground cannot cut through it.
    const tm = patch(new THREE.MeshStandardMaterial({ depthWrite: false, side: THREE.DoubleSide, roughness: 1, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }), 'trail', {
      vh: 'attribute vec3 aU; varying vec3 vU;', v: 'vU = aU;', vp: '{ float l = length(mvPosition.xyz), k = min(0.35 / l + 0.03, 0.3); gl_Position.z += projectionMatrix[3][2] * k / (1.0 - k); }', fh: 'varying vec3 vU; float gG;',
      color: '{ float x = vU.x, n = texture2D(uNoise, vW.xz / 1.7).r - 0.5; float ax = abs(x) + n * 0.22; float lip = smoothstep(0.55, 0.72, ax) * smoothstep(1.0, 0.8, ax), pit = smoothstep(0.66, 0.35, ax); gG = lip; diffuseColor.rgb = mix(uSandA, uSandB, 0.45) * (pit * 0.66 + lip * 1.12); diffuseColor.a = vU.z * (pit * 0.72 + lip * 0.6) * smoothstep(0.5, 0.25, texture2D(uM, MAPUV(vW.xz)).r); float under = vU.y * smoothstep(1.0, 0.25, abs(x)); diffuseColor.rgb = mix(diffuseColor.rgb, uSandA * 0.10, under); diffuseColor.a = max(diffuseColor.a * (1.0 - vU.y), under * 0.85); }',
      normal: '{ vec2 s = texture2D(uN, MAPUV(vW.xz)).xy; vec3 wn = vec3(s.x, sqrt(max(1.0 - dot(s, s), 0.02)), s.y); vec3 ac = normalize(cross(dFdx(vW), dFdy(vW))); vec2 gd = vec2(dFdx(vU.x), dFdy(vU.x)); vec3 dir = normalize(dFdx(vW) * gd.x + dFdy(vW) * gd.y + 1e-6); float sl = sin(clamp(vU.x, -1.0, 1.0) * 5.2) * -0.5; normal = normalize((viewMatrix * vec4(normalize(wn + dir * sl), 0.0)).xyz); }',
    });
    this.trail = new THREE.Mesh(g, tm); this.trail.frustumCulled = false; this.trail.receiveShadow = true; this.trail.renderOrder = -1; scene.add(this.trail); this.heads = new Map();
  }

  update(sim, cam, time, reach) {
    const { data } = this, P = { x: 0, z: 0, fx: 0, fz: 0 }, w = sim.w, p = sim.player, list = [];
    for (const s of sim.snakes) { if (s.gone) continue; const d = Math.hypot(s.x - cam.position.x, s.z - cam.position.z); if (d < 340 + s.r * 90) list.push([d, s]); }
    list.sort((a, b) => a[0] - b[0]); list.length = Math.min(list.length, ROWS); let nn = 0, nf = 0, h = 0, nearF = 0, nearH = 0;
    const M = new THREE.Matrix4(), J = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), C = new THREE.Color(); this.heads.clear();
    list.forEach(([dist, s], row) => {
      const o = row * (W + META) * 4, eaten = s.dead && s.id && !s.fading && s.eater && !s.eater.dead, start = s.dead && s.fullLen ? (eaten ? s.fullLen - s.len : 0) : 0, full = s.dead && s.fullLen ? s.fullLen : s.len, span = full - start;
      let ox = 0, oy = 0, oz = 0;
      if (eaten) { const e = s.eater, k = Math.min(1, s.swallow * 7); s.at(start, P); ox = (e.x + Math.sin(e.yaw) * e.r * 1.9 - P.x) * k; oz = (e.z + Math.cos(e.yaw) * e.r * 1.9 - P.z) * k; oy = e.r * 0.45 * k; }
      const sink = s.fading ? s.swallow * s.r * 2 : 0, breath = 1 + 0.018 * Math.sin(time * 2.2 + s.id);
      for (let i = 0; i < W; i++) {
        const t = i / (W - 1), d = start + t * span, u = d / full; s.at(d, P); const pull = Math.exp(-(d - start) / (s.r * 9)), x = P.x + ox * pull, z = P.z + oz * pull;
        let r = s.r * (0.70 + 0.30 * smooth(0.0, 0.16, u)) * (1 - 0.94 * smooth(0.52, 1.0, u) ** 1.25) * (u > 0.12 && u < 0.7 ? breath : 1); if (s.sp.hood) r *= 1 + 0.75 * s.rear * Math.exp(-(((d / s.r - 4) / 2.4) ** 2));
        for (const b of s.bulges) r += s.r * b.a * Math.exp(-(((u - b.t * 0.7) * full / (s.r * 3)) ** 2)) * (1 - b.t);
        const rise = s.rear * s.r * 4.2 * Math.exp(-((d / (s.r * 4.6)) ** 2)) + (s.strikeT > 0 ? s.r * 1.1 * Math.exp(-((d / (s.r * 6)) ** 2)) : 0), k = o + i * 4;
        data[k] = x; data[k + 1] = w.surface(x, z) + r * 0.62 + (s.id === 0 || !s.dead ? s.r * 0.16 * Math.exp(-d / (s.r * 3)) : 0) + rise + oy * pull - sink; data[k + 2] = z; data[k + 3] = r;
      }
      const m = o + W * 4, c = s.sp.c, hurt = s.hurt > 0 ? Math.min(1, s.hurt * 5) : 0, dead = s.dead ? 1 : 0;
      data.set([...c[0], hurt, ...c[1], s.r, ...c[2], full, s.sp.pattern, (s.id * 0.37) % 1, dead, 0], m);
      if (dist < 26 + s.r * 18) this.near.geometry.attributes.aRow.array[nn++] = row; else { this.far.geometry.attributes.aRow.array[nf++] = row; if (dist < reach + s.len + 25) nearF = nf; }

      // head: oriented along the first stretch of body
      if (dist > 260 || (eaten && s.swallow > 0.1)) return;
      X.set(data[o], data[o + 1], data[o + 2]); const back = Math.min(W - 1, Math.max(1, Math.round((s.r * 2.4 / span) * (W - 1)))) * 4 + o; Z.set(data[o] - data[back], data[o + 1] - data[back + 1], data[o + 2] - data[back + 2]).normalize();
      if (!s.dead) { Z.y = lerp(Z.y, s.rear > 0.05 || s.strikeT > 0 ? -0.12 : Z.y, 0.85); const wob = Math.sin(time * 1.7 + s.id * 2) * 0.10 * (s.speed < 3 ? 1 : 0.3); const fx = Math.sin(s.yaw + wob), fz = Math.cos(s.yaw + wob); Z.x = lerp(Z.x, fx, 0.6); Z.z = lerp(Z.z, fz, 0.6); Z.normalize(); }
      Y.set(0, 1, 0); const S = new THREE.Vector3().crossVectors(Y, Z).normalize(); Y.crossVectors(Z, S); const r = s.r * 0.86, sc = r; M.makeBasis(S, Y, Z).setPosition(X.addScaledVector(Y, s.r * 0.02)); M.scale(new THREE.Vector3(sc, sc, sc)); this.heads.set(s, X.clone());
      const mouth = s.mouth; J.makeRotationX(-mouth * 0.50); this.upper.setMatrixAt(h, J.premultiply(M)); this.eyes.setMatrixAt(h, J); const F = J.clone(); // fangs fold away when the mouth shuts
      F.multiply(new THREE.Matrix4().makeTranslation(0, 0.02, 1.95)).multiply(new THREE.Matrix4().makeRotationX(lerp(1.45, 0.05, clamp(mouth * 1.5, 0, 1)))).multiply(new THREE.Matrix4().makeTranslation(0, 0, -1.95)); this.fangs.setMatrixAt(h, mouth > 0.06 ? F : F.makeScale(0, 0, 0));
      J.makeTranslation(0, -0.03, 0).multiply(new THREE.Matrix4().makeRotationX(mouth * 0.72)); this.lower.setMatrixAt(h, J.premultiply(M));
      const f = (time * 0.55 + s.id * 0.37) % 1, out = s.dead ? 0 : f < 0.24 ? Math.sin((f / 0.24) * Math.PI) : 0; J.makeTranslation(0, 0.0, 2.35).multiply(new THREE.Matrix4().makeRotationX(Math.sin(time * 26) * 0.35 - 0.05)); J.scale(new THREE.Vector3(1, 1, Math.max(out, 0.001))); this.tongue.setMatrixAt(h, out > 0.02 ? J.premultiply(M) : J.makeScale(0, 0, 0));
      for (const g of [this.upper, this.lower]) { g.at.aC1.setXYZ(h, ...c[0]); g.at.aC2.setXYZ(h, ...c[1]); g.at.aC3.setXYZ(h, ...c[2]); g.at.aK.setXYZW(h, hurt, (s.id * 0.37) % 1, s.r, 0); } const e = EYES[s.sp.eye]; this.eyes.setColorAt(h, C.setRGB(e[0] * (s.dead ? 0.3 : 1), e[1] * (s.dead ? 0.3 : 1), e[2])); h++; if (dist < reach + 40) nearH = h;
    });
    this.tex.needsUpdate = true; for (const [m, n] of [[this.near, nn], [this.far, nf]]) { m.geometry.instanceCount = n; m.geometry.attributes.aRow.needsUpdate = true; m.visible = n > 0; }
    for (const m of [this.upper, this.lower, this.eyes, this.fangs, this.tongue]) { m.count = h; m.nearCount = nearH; m.instanceMatrix.needsUpdate = true; if (m.at) for (const k in m.at) m.at[k].needsUpdate = true; } this.eyes.instanceColor.needsUpdate = true;
    this.nearFar = nearF; this.trails(list, w);
  }
  trails(list, w) {
    const pa = this.tp.array, ua = this.tu.array, P = { x: 0, z: 0, fx: 0, fz: 0 }; let t = 0;
    for (const [d, s] of list) {
      if (t >= TRAILS || d > 120) break; if (s.dead) continue; const len = s.len, max = Math.min(len + 70, (CAP - 8) * STEP, s.travel + len * 0.97);
      for (let i = 0; i < TP; i++) { const q = i / (TP - 1), e = Math.min(q * (len + 70), max), out = Math.max(0, (e - len * 0.8) / (70 + len * 0.2)), wd = s.r * lerp(1.75, 1.45, clamp(e / len, 0, 1)); s.at(e, P); const k = (t * TP + i) * TW * 3, touch = smooth(s.r * 0.5, s.r * 3.5, e) * (1 - Math.min(1, s.rear * 1.3) * Math.exp(-((e / (s.r * 7)) ** 2))); // a raised head leaves no mark
        for (let v = 0; v < TW; v++) { const g = (v / (TW - 1)) * 2 - 1, x = P.x + P.fz * wd * g, z = P.z - P.fx * wd * g; pa[k + v * 3] = x; pa[k + v * 3 + 1] = w.height(x, z) + 0.035 + d * 0.0012; pa[k + v * 3 + 2] = z; ua[k + v * 3] = g; ua[k + v * 3 + 1] = (1 - smooth(len * 0.75, len, e)) * touch; ua[k + v * 3 + 2] = e >= max ? 0 : (1 - out) * touch; } }
      t++;
    }
    for (let i = t * TP * TW * 3; i < ua.length; i++) ua[i] = 0; this.tp.needsUpdate = true; this.tu.needsUpdate = true;
  }
}
