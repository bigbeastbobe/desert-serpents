// Procedural textures plus the lighting, haze and sky code every material shares.
import * as THREE from 'three';
import { rng, makeNoise, clamp } from './rng.js';
import { N, HALF, SIZE } from './world.js';

const noise = makeNoise(rng(77));
function tex(size, data, srgb) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
function fromHeight(size, h, strength, extra) { // tangent normal in RG, height in B, extra in A
  const d = new Uint8Array(size * size * 4), at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x, dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y - 1) - at(x, y + 1)) * strength;
    d[k * 4] = clamp(dx * 0.5 + 0.5, 0, 1) * 255; d[k * 4 + 1] = clamp(dy * 0.5 + 0.5, 0, 1) * 255; d[k * 4 + 2] = clamp(h[k], 0, 1) * 255; d[k * 4 + 3] = extra ? extra[k] * 255 : 255;
  }
  return tex(size, d);
}
function rippleTex() {
  const S = 512, h = new Float32Array(S * S), g = new Float32Array(S * S), r = rng(5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const w = noise.fbm(u * 3, v * 3, 3, 3) * 0.95 + noise(u * 8 + 3, v * 8, 8) * 0.16;
    const f = u * 13 + w * 2.0, q = f - Math.floor(f), ridge = q < 0.66 ? q / 0.66 : (1 - q) / 0.34;
    const amp = clamp(0.62 + noise(u * 4, v * 4 + 2, 4) * 0.8, 0.08, 1);
    h[y * S + x] = 0.2 + (ridge * ridge * (3 - 2 * ridge)) * 0.6 * amp + (r() - 0.5) * 0.035; g[y * S + x] = r();
  }
  return fromHeight(S, h, 5.5, g);
}
function noiseTex() {
  const S = 256, d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let c = 0; c < 4; c++) d[(y * S + x) * 4 + c] = clamp(0.5 + noise.fbm(x / S * 4 + c * 0 + c * 13, y / S * 4 + c * 7, 5, 4) * 0.85, 0, 1) * 255;
  return tex(S, d);
}
function scaleTex() { // overlapping, keeled reptile scales
  const S = 256, C = 4, h = new Float32Array(S * S), id = new Float32Array(S * S), r = rng(9), ids = Array.from({ length: 64 }, r);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * C, v = y / S * C; let best = -1, bi = 0;
    for (let j = -1; j <= C * 2 + 1; j++) for (let i = -1; i <= C; i++) {
      const cx = i + (j & 1 ? 0.5 : 0) + 0.25, cy = j * 0.5 + 0.25, dx = Math.abs(u - cx), dy = v - cy;
      const e = Math.pow(dx / 0.46, 1.5) + Math.pow(Math.abs(dy) / 0.60, 1.5); if (e > 1) continue;
      const z = 0.36 + 0.5 * Math.sqrt(1 - e) - dy * 0.35 + 0.16 * Math.exp(-dx * dx * 330) * (1 - e);
      if (z > best) { best = z; bi = (((j + C * 2) % (C * 2)) * C + ((i + C) % C)) % 64; }
    }
    h[y * S + x] = best < 0 ? 0.05 : best; id[y * S + x] = ids[bi];
  }
  return fromHeight(S, h, 3.2, id);
}
export const T = { ripple: rippleTex(), noise: noiseTex(), scale: scaleTex() };

// Per-map values shared by all shaders.
export const U = {
  uH: { value: null }, uN: { value: null }, uM: { value: null }, uRip: { value: T.ripple }, uNoise: { value: T.noise }, uScale: { value: T.scale },
  uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3() }, uZenith: { value: new THREE.Vector3() }, uHorizon: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() },
  uFall: { value: 3 }, uFog: { value: 0.001 }, uNight: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) },
  uSandA: { value: new THREE.Vector3() }, uSandB: { value: new THREE.Vector3() }, uRockA: { value: new THREE.Vector3() }, uRockB: { value: new THREE.Vector3() },
};
export function setWorldUniforms(w) {
  for (const k of ['uH', 'uN', 'uM']) U[k].value?.dispose();
  const h = new THREE.DataTexture(w.H, N, N, THREE.RedFormat, THREE.FloatType); h.needsUpdate = true; U.uH.value = h;
  // Smaller copies are made here rather than on the graphics chip: not every phone can do that for this format.
  const toHalf = (a) => { const h = new Uint16Array(a.length); for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(a[i]); return h; };
  const mips = []; for (let a = w.nrm, s = N; ; s >>= 1) {
    mips.push({ data: toHalf(a), width: s, height: s }); if (s === 1) break; const q = s >> 1, b = new Float32Array(q * q * 4);
    for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) for (let c = 0; c < 4; c++) { const k = (j * 2 * s + i * 2) * 4 + c; b[(j * q + i) * 4 + c] = (a[k] + a[k + 4] + a[k + s * 4] + a[k + s * 4 + 4]) / 4; } a = b;
  }
  const n = new THREE.DataTexture(mips[0].data, N, N, THREE.RGBAFormat, THREE.HalfFloatType); n.mipmaps = mips; n.minFilter = THREE.LinearMipmapLinearFilter; n.magFilter = THREE.LinearFilter; n.generateMipmaps = false; n.anisotropy = 4; n.needsUpdate = true; U.uN.value = n;
  const m = new THREE.DataTexture(w.mat, N, N, THREE.RGBAFormat); m.minFilter = THREE.LinearMipmapLinearFilter; m.magFilter = THREE.LinearFilter; m.generateMipmaps = true; m.needsUpdate = true; U.uM.value = m;
  const { land: l, time: t } = w, s = (k, a) => U[k].value.fromArray(a);
  s('uSun', w.sun); s('uSunCol', t.sun); s('uZenith', t.zenith); s('uHorizon', t.horizon); s('uGlow', t.glow); s('uSandA', l.sandA); s('uSandB', l.sandB); s('uRockA', l.rockA); s('uRockB', l.rockB);
  U.uFall.value = t.fall; U.uFog.value = t.fog; U.uNight.value = t.night; U.uWind.value.set(Math.cos(w.wind), Math.sin(w.wind));
}

export const COMMON = /* glsl */`
uniform sampler2D uN, uM, uRip, uNoise, uScale;
uniform float uTime, uFall, uFog, uNight;
uniform vec3 uSun, uSunCol, uZenith, uHorizon, uGlow, uSandA, uSandB, uRockA, uRockB;
uniform vec2 uWind;
#define MAPUV(p) (((p) + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)})
vec3 skyCol(vec3 d) {
  float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-h * uFall));
  float low = exp(-h * 2.2);
  return c + uGlow * (pow(s, 5.0) * 0.32 * low + pow(s, 40.0) * 0.38 + pow(s, 400.0) * 0.6 * (1.0 - uNight * 0.6));
}
vec3 haze(vec3 col, vec3 wp, vec3 cam) {
  vec3 v = wp - cam; float dist = length(v); vec3 d = v / max(dist, 1e-3);
  float low = exp(-max(wp.y - 4.0, 0.0) * 0.012), f = 1.0 - exp(-pow(dist * uFog * (0.55 + 0.75 * low), 1.35));
  return mix(col, skyCol(normalize(vec3(d.x, max(d.y * 0.5, 0.015), d.z))), clamp(f, 0.0, 1.0));
}
`;
const HEIGHT = /* glsl */`
uniform highp sampler2D uH;
float landH(vec2 p) {
  vec2 f = clamp((p + ${HALF.toFixed(1)}) / 2.0 - 0.5, vec2(0.0), vec2(${(N - 1.001).toFixed(3)})); ivec2 i = ivec2(f); f -= vec2(i);
  float a = texelFetch(uH, i, 0).r, b = texelFetch(uH, i + ivec2(1, 0), 0).r, c = texelFetch(uH, i + ivec2(0, 1), 0).r, d = texelFetch(uH, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;
// Adds shared haze, baked long shadows and any extra shader code to a standard material.
// Shadows only reach so far, so only the nearest copies are drawn into the shadow map.
export function nearShadows(m) { let all = 0; m.nearCount = 0; m.onBeforeShadow = () => { all = m.count; m.count = m.nearCount; }; m.onAfterShadow = () => { m.count = all; }; }
export function patch(mat, key, o = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms);
    const rep = (src, tag, add, before) => src.replace(`#include <${tag}>`, before ? `${add}\n#include <${tag}>` : `#include <${tag}>\n${add}`);
    let v = s.vertexShader, f = s.fragmentShader;
    v = rep(v, 'common', `varying vec3 vW; uniform float uTime; uniform vec2 uWind;\n${o.height ? HEIGHT : ''}${o.vh || ''}`);
    if (o.vn) v = rep(v, 'beginnormal_vertex', o.vn);
    if (o.v) v = rep(v, 'begin_vertex', o.v);
    v = rep(v, 'project_vertex', `{ vec4 q = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        q = instanceMatrix * q;
      #endif
      vW = (modelMatrix * q).xyz; }\n${o.vp || ''}`);
    f = rep(f, 'common', `varying vec3 vW;\n${COMMON}${o.fh || ''}`);
    if (o.color) f = rep(f, 'color_fragment', o.color);
    if (o.rough) f = rep(f, 'roughnessmap_fragment', o.rough);
    if (o.normal) f = rep(f, 'normal_fragment_maps', o.normal);
    f = rep(f, 'lights_fragment_begin', `vec4 land = texture2D(uN, MAPUV(vW.xz));\nreflectedLight.directDiffuse *= land.z; reflectedLight.directSpecular *= land.z;`);
    f = rep(f, 'aomap_fragment', `reflectedLight.indirectDiffuse *= land.w; reflectedLight.indirectSpecular *= land.w * (0.35 + 0.65 * land.z);\n${o.light || ''}`);
    f = rep(f, 'tonemapping_fragment', 'gl_FragColor.rgb = haze(gl_FragColor.rgb, vW, cameraPosition);', true);
    s.vertexShader = v; s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => key; return mat;
}
