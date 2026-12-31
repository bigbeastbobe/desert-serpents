// Dust, blood, venom and the sand carried on the wind.
import * as THREE from 'three';
import { COMMON, U } from './shared.js';
const MAX = 900;
export class Fx {
  constructor(scene) {
    this.p = new Float32Array(MAX * 3); this.v = new Float32Array(MAX * 3); this.c = new Float32Array(MAX * 4); this.s = new Float32Array(MAX); this.life = new Float32Array(MAX); this.max = new Float32Array(MAX).fill(1); this.g = new Float32Array(MAX); this.a = new Float32Array(MAX); this.i = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aC', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('aS', new THREE.BufferAttribute(this.s, 1));
    this.uni = { ...U, uPx: { value: 1 } };
    const frag = `${COMMON} varying vec4 vC; varying vec3 vW; void main(){ vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.05, length(q)) * vC.a; if (a < 0.004) discard; gl_FragColor = vec4(haze(vC.rgb, vW, cameraPosition), a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`;
    const m = new THREE.ShaderMaterial({ uniforms: this.uni, transparent: true, depthWrite: false, vertexShader: 'attribute vec4 aC; attribute float aS; uniform float uPx; varying vec4 vC; varying vec3 vW; void main(){ vC = aC; vW = position; vec4 p = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = min(aS * uPx / max(-p.z, 0.3), 260.0); }', fragmentShader: frag });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 3; scene.add(this.points);
    const n = 420, sp = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) sp[i] = Math.random(); const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.BufferAttribute(sp, 3)); this.wu = { ...U, uPx: this.uni.uPx, uC: { value: new THREE.Vector3() }, uL: { value: 1 } };
    const wm = new THREE.ShaderMaterial({ uniforms: this.wu, transparent: true, depthWrite: false, vertexShader: `uniform vec3 uC; uniform float uTime, uPx, uL; uniform vec2 uWind; varying vec4 vC; varying vec3 vW; uniform vec3 uSandB, uSunCol; void main(){ vec3 b = vec3(70.0, 9.0, 70.0), q = position * b; q.xz += uWind * uTime * (9.0 + position.y * 9.0); q.y += sin(uTime * 1.3 + position.x * 40.0); vec3 p = mod(q - uC, b) - b * 0.5; p.y *= position.z; vW = p + uC; float d = length(p); vC = vec4(uSandB * uSunCol * uL, 0.5 * smoothstep(34.0, 18.0, d) * smoothstep(1.0, 5.0, d)); vec4 v = viewMatrix * vec4(vW, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = 0.055 * uPx / max(-v.z, 0.5); }`, fragmentShader: frag });
    this.wind = new THREE.Points(w, wm); this.wind.frustumCulled = false; this.wind.renderOrder = 4; scene.add(this.wind);
  }
  setWorld(w) { const t = w.time, k = t.night ? 0.13 : 0.5 + t.elev * 0.5; this.wu.uL.value = k * 1.5; this.dustC = w.land.sandB.map((v, i) => v * t.sun[i] * k + 0.02 * v); this.dark = t.night ? 0.25 : 0.8; }
  add(x, y, z, vx, vy, vz, size, life, c, a, grav) {
    const i = this.i = (this.i + 1) % MAX, k = i * 3; this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz; this.s[i] = size; this.life[i] = this.max[i] = life; this.g[i] = grav; this.a[i] = a; this.c.set([c[0], c[1], c[2], a], i * 4);
  }
  dust(x, y, z, n, power, size) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = Math.random() * power; this.add(x + Math.cos(a) * 0.2, y + 0.1, z + Math.sin(a) * 0.2, Math.cos(a) * s, Math.random() * power * 0.45, Math.sin(a) * s, size * (0.6 + Math.random()), 0.5 + Math.random() * 0.8, this.dustC, 0.26, 0.6); } }
  blood(x, y, z, n, c = [0.30, 0.012, 0.008]) { const k = c.map((v) => v * this.dark); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 1 + Math.random() * 5; this.add(x, y, z, Math.cos(a) * s, 1.5 + Math.random() * 4, Math.sin(a) * s, 0.1 + Math.random() * 0.2, 0.5 + Math.random() * 0.4, k, 0.95, 13); } }
  update(dt, cam) {
    const { p, v, life } = this; for (let i = 0; i < MAX; i++) { if (life[i] <= 0) { this.c[i * 4 + 3] = 0; continue; } life[i] -= dt; const k = i * 3; v[k + 1] -= this.g[i] * dt; const f = this.g[i] < 2 ? 1 - dt * 2 : 1; v[k] *= f; v[k + 2] *= f; p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt; if (this.g[i] < 2) this.s[i] += dt * 1.6; this.c[i * 4 + 3] = this.a[i] * Math.max(0, life[i] / this.max[i]); }
    for (const k of ['position', 'aC', 'aS']) this.points.geometry.attributes[k].needsUpdate = true; this.wu.uC.value.copy(cam.position);
  }
}
