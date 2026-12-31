import * as THREE from 'three';
import { generate, HALF, SIZE } from './world.js';
import { Sim, SPECIES, UPGRADES, MAX_RANK, xpNeed, edible } from './sim.js';
import { Meta, SNAKES, LINE } from './meta.js';
import { U, setWorldUniforms } from './shared.js';
import { Terrain, Sky, Props } from './land.js';
import { Serpents } from './serpents.js';
import { Fx } from './fx.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { clamp, lerp, wrapAngle } from './rng.js';

const $ = (id) => document.getElementById(id), touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
document.body.classList.toggle('touch', touch);
const store = { get(k) { try { return JSON.parse(localStorage.getItem('ds.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('ds.' + k, JSON.stringify(v)); } catch { /* private mode */ } }, del(k) { try { localStorage.removeItem('ds.' + k); } catch { /* private mode */ } } };
const meta = new Meta(store), debug = new URLSearchParams(location.search).has('debug');

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); } catch (e) { $('loadText').textContent = 'This device cannot run 3D graphics in the browser (WebGL 2 is needed).'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, 1, 0.25, 2600), sunLight = new THREE.DirectionalLight(0xffffff, 3);
sunLight.castShadow = true; sunLight.shadow.mapSize.setScalar(touch ? 1536 : 2560); sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.05; scene.add(sunLight, sunLight.target);
const terrain = new Terrain(scene), sky = new Sky(scene, renderer), props = new Props(scene, !touch), serpents = new Serpents(scene, !touch), fx = new Fx(scene), sound = new Sound();
const input = new Input($('view'), { stick: $('stick'), nub: $('nub'), strike: $('strike'), sprint: $('sprint') });

let world, sim, mode = 'load', view = store.get('view') || 0, viewT = view, camYaw = 0, shake = 0, slowmo = 1, run = null, saveT = 0, maxDpr = Math.min(devicePixelRatio || 1, touch ? 2 : 1.75), dpr = maxDpr, frameAvg = 16, tuneT = 0;
const camPos = new THREE.Vector3(), look = new THREE.Vector3(); let snap = true, offX = 0, offY = 0;
sound.muted = !!store.get('muted');

let VW = 1, VH = 1; function resize() { const w = VW = $('view').clientWidth || innerWidth, h = VH = $('view').clientHeight || innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); fx.uni.uPx.value = h * dpr; }
new ResizeObserver(resize).observe($('view')); addEventListener('orientationchange', () => setTimeout(resize, 300)); resize();

// ---------- worlds ----------
async function loadWorld(seed) {
  mode = 'load'; show('load'); $('loadText').textContent = 'Shaping a new desert'; $('bar').style.transform = 'scaleX(0)'; await new Promise((r) => setTimeout(r, 30));
  world = await generate(seed >>> 0, (p) => { $('bar').style.transform = `scaleX(${p})`; });
  setWorldUniforms(world); terrain.setWorld(world); sky.bake(world); props.setWorld(world); fx.setWorld(world); drawMap();
  sunLight.color.setRGB(...world.time.sun); sunLight.intensity = world.time.power; renderer.toneMappingExposure = world.time.night ? 1.5 : 0.92; snap = true;
}
const newSeed = () => (Math.random() * 2 ** 32) >>> 0;
let used = false; // this desert has already been played in
const fresh = (o) => new Sim(world, { snake: meta.d.pick, boost: meta.boost(), ...o });
async function menu(seed, saved) { run = saved || null; await loadWorld(seed); used = false; sim = fresh({ menu: true, save: run || undefined }); mode = 'menu'; menuUI(); show('menu'); }
const coinText = () => { for (const e of document.querySelectorAll('[data-coins]')) e.textContent = meta.coins.toLocaleString(); };
const canBuy = () => SNAKES.some((q) => !meta.owns(q.id) && q.price <= meta.coins) || LINE.some((l) => meta.cost(l.id) <= meta.coins);
function menuUI() {
  const best = store.get('best'); $('place').textContent = world.title; $('placeSub').textContent = world.subtitle; $('cont').hidden = !run; if (run) $('cont').textContent = `Continue level ${run.level} hunt`; coinText();
  $('play').textContent = run ? 'Start over' : 'Start the hunt'; $('play').classList.toggle('ghost', !!run); $('play').dataset.sure = ''; $('reroll').hidden = !!run; $('shopBtn').classList.toggle('new', canBuy());
  $('best').textContent = best ? `Best run: level ${best.level}, ${best.kills} eaten` : 'Eat, grow, earn coins, and hatch something deadlier.';
  const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone; $('install').hidden = !!standalone || !touch;
}
function begin(saved) { sound.start(); navigator.storage?.persist?.().catch(() => {}); sim = fresh({ save: saved || undefined }); if (!saved) camYaw = sim.player.yaw; mode = 'play'; run = null; used = true; slowmo = 1; snap = true; input.release(); input.strike = false; labels.forEach((l) => { l.el.hidden = true; }); show('hud'); banner(world.title, world.subtitle); persist(); if (sim.pendingPicks) offer(); hint(); }

// ---------- shop ----------
let shopI = 0; const grow = (v, top) => clamp(Math.log(1 + v) / Math.log(1 + top), 0.04, 1);
function preview(id) { const p = sim.player, d = SNAKES.find((q) => q.id === id); p.kind = id; p.sp = SPECIES[id]; p.mod = { ...d }; p.level = 4; p.frac = 0; p.resize(); p.rewave(); p.hp = p.maxHp; }
function openShop() { mode = 'shop'; shopI = Math.max(0, SNAKES.findIndex((q) => q.id === meta.d.pick)); tab('S'); show('shop'); shopUI(); }
function closeShop() { if (used) { menu(newSeed()); return; } sim = fresh({ menu: true, save: run || undefined }); snap = true; mode = 'menu'; menuUI(); show('menu'); }
function tab(k) { $('snakeCard').hidden = k !== 'S'; $('lineCard').hidden = k !== 'L'; $('tabS').setAttribute('aria-pressed', k === 'S'); $('tabL').setAttribute('aria-pressed', k === 'L'); $('shopHead').textContent = k === 'S' ? 'Snakes' : 'Bloodline'; }
function shopUI() {
  coinText(); const q = SNAKES[shopI], own = meta.owns(q.id), chosen = meta.d.pick === q.id, b = $('sBuy'), short = q.price - meta.coins; preview(q.id); $('sName').textContent = SPECIES[q.id].name; $('sTrait').textContent = q.trait;
  $('sStats').innerHTML = [['Damage', q.dmg, 9], ['Health', q.hp, 6], ['Speed', q.speed, 1.2], ['Size', q.size, 1.9]].map(([n, v, top]) => `<div class="stat"><span>${n}</span><i><b style="transform:scaleX(${n === 'Speed' ? clamp((v - 0.7) / 0.5, 0.04, 1) : grow(v, top)})"></b></i><span>${v}x</span></div>`).join('');
  b.disabled = chosen || (!own && short > 0); b.textContent = chosen ? 'Your snake' : own ? 'Choose this snake' : short > 0 ? `${q.price.toLocaleString()} coins (${short.toLocaleString()} to go)` : `Buy for ${q.price.toLocaleString()} coins`;
  $('lineList').innerHTML = ''; for (const l of LINE) { const c = meta.cost(l.id), n = meta.rank(l.id), e = document.createElement('div'); e.className = 'line'; e.innerHTML = `<strong>${l.name}</strong><span>${l.per}, rank ${n}</span><button></button>`; const k = e.lastChild; k.innerHTML = c === Infinity ? 'Maxed' : `<span class="coins">${c.toLocaleString()}</span>`; k.setAttribute('aria-label', `Upgrade ${l.name}`); k.disabled = c > meta.coins; k.onclick = () => { if (meta.buyLine(l.id)) { sound.coin(); shopUI(); } }; $('lineList').append(e); }
}
const browse = (d) => { shopI = (shopI + d + SNAKES.length) % SNAKES.length; sound.click(); shopUI(); };

function hint() { if (store.get('seen')) return; store.set('seen', 1); const t = [touch ? 'Drag anywhere on the left to slither' : 'WASD to slither, Shift to sprint, Space or click to strike', 'Green names are food. Red names can eat you', 'Hit a snake while it rears up to stun it', 'Every kill pays coins for stronger snakes']; t.forEach((x, i) => setTimeout(() => mode === 'play' && toast(x, 4200), 3200 + i * 5000)); }
function persist() { if (sim && !sim.menu && !sim.over && (mode === 'play' || mode === 'pause' || mode === 'pick')) store.set('run', sim.save()); }
addEventListener('pagehide', persist); document.addEventListener('visibilitychange', () => { if (document.hidden) { persist(); if (mode === 'play') pause(); } });
function pause() { if (mode === 'play') { mode = 'pause'; persist(); $('ups').innerHTML = UPGRADES.filter((u) => sim.player.up[u.id]).map((u) => `<li>${u.name}<b>${'I'.repeat(sim.player.up[u.id]).replace('IIIII', 'V').replace('IIII', 'IV')}</b></li>`).join('') || '<li class="none">No mutations yet. You choose one every second level.</li>'; show('pause'); input.release(); } else if (mode === 'pause') { mode = 'play'; show('hud'); last = performance.now(); } }

// ---------- interface ----------
const panels = ['load', 'menu', 'hud', 'pause', 'pick', 'dead', 'shop'];
function show(p) { for (const k of panels) $(k).hidden = k !== p && !(k === 'hud' && (p === 'pause' || p === 'pick')); input.active = p === 'hud'; }
let bannerT; function banner(a, b, cls = '') { const e = $('banner'); e.className = cls; e.innerHTML = '<strong></strong><span></span>'; e.firstChild.textContent = a; e.lastChild.textContent = b; void e.offsetWidth; e.classList.add('go'); clearTimeout(bannerT); bannerT = setTimeout(() => e.classList.remove('go'), 3000); }
let toastT; function toast(s, ms = 2200) { const e = $('toast'); e.textContent = s; e.classList.add('go'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('go'), ms); }
function offer() {
  const c = sim.choices(); if (!c.length) { sim.pendingPicks = 0; return; } mode = 'pick'; input.release(); $('toast').classList.remove('go'); $('banner').classList.remove('go'); $('pickHead').textContent = `Level ${sim.player.level}`; const box = $('cards'); box.innerHTML = '';
  c.forEach((u, i) => { const r = sim.player.up[u.id] || 0, b = document.createElement('button'); b.className = 'card'; b.innerHTML = `<strong>${u.name}</strong><span>${u.text}</span><i>${Array.from({ length: MAX_RANK }, (_, k) => `<b class="${k <= r ? 'on' : ''}"></b>`).join('')}</i>`; b.onclick = () => { if (mode !== 'pick') return; sound.click(); sim.pick(u.id); persist(); if (sim.pendingPicks) offer(); else { mode = 'play'; show('hud'); input.strike = false; } }; box.append(b); if (i === 0 && !touch) setTimeout(() => b.focus(), 30); }); show('pick');
}
input.on = { wake: () => sound.start(), view: setView, pause, mute, digit: (i) => mode === 'pick' && $('cards').children[i]?.click() };
function setView() { view = view ? 0 : 1; store.set('view', view); sound.click(); if (mode === 'play') toast(view ? 'High view' : 'Ground view', 1000); }
function mute() { sound.mute(!sound.muted); store.set('muted', sound.muted); $('mute').textContent = sound.muted ? 'Sound: off' : 'Sound: on'; } $('mute').textContent = sound.muted ? 'Sound: off' : 'Sound: on';
$('play').onclick = async () => {
  sound.start(); sound.click();
  if (run) { if (!$('play').dataset.sure) { $('play').dataset.sure = '1'; $('play').textContent = `Tap again to give up level ${run.level}`; return; } const n = meta.bank(run.stats.coins); store.del('run'); run = null; await loadWorld(newSeed()); begin(); toast(`${n} coins banked from your last hunt`); return; }
  begin();
};
$('cont').onclick = () => { sound.start(); sound.click(); begin(run); };
$('reroll').onclick = () => { sound.start(); sound.click(); menu(newSeed()); };
$('shopBtn').onclick = () => { sound.start(); sound.click(); openShop(); }; $('shopDone').onclick = () => { sound.click(); closeShop(); }; $('prev').onclick = () => browse(-1); $('next').onclick = () => browse(1); $('tabS').onclick = () => { sound.click(); tab('S'); }; $('tabL').onclick = () => { sound.click(); tab('L'); };
$('sBuy').onclick = () => { const q = SNAKES[shopI]; if (meta.owns(q.id)) { meta.choose(q.id); sound.click(); } else if (meta.buySnake(q.id)) { sound.coin(); sound.level(); } shopUI(); };
$('again').onclick = async () => { sound.click(); await loadWorld(newSeed()); begin(); }; $('home').onclick = () => { sound.click(); menu(newSeed()); };
$('spend').onclick = () => { sound.click(); sim = fresh({ menu: true }); snap = true; openShop(); };
addEventListener('keydown', (e) => { if (mode === 'shop' && !$('snakeCard').hidden && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) browse(e.code === 'ArrowLeft' ? -1 : 1); });
$('pauseBtn').onclick = pause; $('resume').onclick = pause; $('mute').onclick = mute; $('viewBtn').onclick = setView; $('viewBtn2').onclick = () => { setView(); pause(); }; $('quit').onclick = () => { persist(); const s = store.get('run'); mode = 'menu'; run = s; used = false; sim = fresh({ menu: true, save: s }); snap = true; menuUI(); show('menu'); };
$('install').onclick = () => { $('how').hidden = false; }; $('how').onclick = () => { $('how').hidden = true; };

const labels = Array.from({ length: 12 }, () => { const el = document.createElement('div'); el.className = 'tag'; el.innerHTML = '<span></span><i><b></b></i>'; el.hidden = true; $('tags').append(el); return { el, name: el.firstChild, bar: el.querySelector('b'), txt: '', cls: '' }; });
const V3 = new THREE.Vector3(); function project(x, y, z) { V3.set(x, y, z).project(cam); return V3.z > 1 ? null : [(V3.x * 0.5 + 0.5) * VW, (-V3.y * 0.5 + 0.5) * VH]; }
function drawTags() {
  const p = sim.player, L = sim.snakes.filter((s) => s !== p && !s.dead).map((s) => [Math.hypot(s.x - p.x, s.z - p.z), s]).filter(([d, s]) => d < 70 + p.r * 40 || ((s.boss || s.giant) && d < 230)).sort((a, b) => a[0] - b[0]).slice(0, labels.length);
  labels.forEach((l, i) => {
    const s = L[i]?.[1], q = s && project(s.x, s.y + s.r * (2.6 + s.rear * 4.5) + 0.4, s.z); if (!q || q[0] < -60 || q[0] > VW + 60) { l.el.hidden = true; return; } l.el.hidden = false; l.el.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px) translate(-50%,-100%) scale(${clamp(1.15 - L[i][0] / 170, 0.6, 1)})`;
    const txt = `${s.boss ? 'Titan' : s.level < 1 ? 'Hatchling' : s.sp.name} ${s.level < 1 ? '' : s.level}`, cls = 'tag ' + (s.windup > 0 && s.target === p ? 'warn' : edible(p, s) ? 'food' : s.boss || s.level > p.level * 1.25 || edible(s, p) ? 'danger' : 'even') + (s.giant || s.boss ? ' giant' : ''); if (txt !== l.txt) l.name.textContent = l.txt = txt; if (cls !== l.cls) l.el.className = l.cls = cls; l.bar.style.transform = `scaleX(${clamp(s.hp / s.maxHp, 0, 1)})`; l.bar.parentNode.hidden = s.hp >= s.maxHp - 0.5;
  });
}
function pop(x, y, z, s, cls = '') { const q = project(x, y, z); if (!q) return; const e = document.createElement('div'); e.className = 'pop ' + cls; e.textContent = s; e.style.left = q[0] + 'px'; e.style.top = q[1] + 'px'; $('tags').append(e); setTimeout(() => e.remove(), 900); }

const mapC = document.createElement('canvas'); mapC.width = mapC.height = 256;
function drawMap() { const g = mapC.getContext('2d'), im = g.createImageData(256, 256), l = world.land, d = im.data; for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const k = ((j * 4 + 2) * 1024 + i * 4 + 2), ro = world.mat[k * 4] / 255, wet = world.mat[k * 4 + 1] / 255, sh = 0.75 + world.nrm[k * 4] * 0.9; for (let c = 0; c < 3; c++) d[(j * 256 + i) * 4 + c] = 255 * Math.sqrt(clamp(lerp(lerp(l.sandA[c], l.rockA[c], ro), [0.03, 0.22, 0.2][c], wet) * sh * 0.55, 0, 1)); d[(j * 256 + i) * 4 + 3] = 255; } g.putImageData(im, 0, 0); }
const radar = $('radar'), rc = radar.getContext('2d');
function drawRadar() {
  const S = 220, p = sim.player, range = 210, k = S / 2 / range; rc.setTransform(1, 0, 0, 1, 0, 0); rc.clearRect(0, 0, S, S); rc.save(); rc.beginPath(); rc.arc(S / 2, S / 2, S / 2 - 3, 0, 7); rc.clip(); rc.fillStyle = '#1b120b'; rc.fillRect(0, 0, S, S); rc.translate(S / 2, S / 2); rc.rotate(camYaw - Math.PI); rc.scale(k, k); rc.drawImage(mapC, -HALF - p.x, -HALF - p.z, SIZE, SIZE);
  for (const s of sim.snakes) { if (s === p || s.dead) continue; let x = s.x - p.x, z = s.z - p.z; const d = Math.hypot(x, z); if ((s.boss || s.giant) && d > range * 0.93) { x *= range * 0.93 / d; z *= range * 0.93 / d; } rc.fillStyle = edible(p, s) ? '#b9d65a' : s.boss || s.level > p.level * 1.25 ? '#ff5a3c' : '#ffd68a'; rc.beginPath(); rc.arc(x, z, (s.boss || s.giant ? 7.5 : clamp(1.6 + s.r * 2, 2.2, 5.5)) / k, 0, 7); rc.fill(); } rc.restore();
  rc.save(); rc.translate(S / 2, S / 2); rc.rotate(camYaw - p.yaw); rc.fillStyle = '#fff6e0'; rc.beginPath(); rc.moveTo(0, -11); rc.lineTo(7, 8); rc.lineTo(0, 4); rc.lineTo(-7, 8); rc.fill(); rc.restore();
}
let hudKey = ''; function drawHud() {
  const p = sim.player; $('hp').style.transform = `scaleX(${clamp(p.hp / p.maxHp, 0, 1)})`; $('xp').style.transform = `scaleX(${clamp(sim.xp / xpNeed(p.level), 0, 1)})`; $('st').style.transform = `scaleX(${p.stamina})`; $('strike').style.setProperty('--cd', p.strikeCd / 0.75);
  const coins = Math.floor(sim.stats.coins), k = `${p.level}|${Math.ceil(p.hp)}|${p.maxHp}|${coins}|${sim.rank}|${sim.alive}`; if (k !== hudKey) { hudKey = k; $('lv').textContent = p.level; $('hpT').textContent = `${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`; $('coinHud').textContent = coins.toLocaleString(); $('rank').textContent = sim.rank === 1 ? 'Apex predator' : `#${sim.rank} of ${sim.alive}`; }
  $('hurt').style.opacity = clamp(Math.max(p.hurt * 1.8, (0.32 - p.hp / p.maxHp) * 2.2), 0, 0.9); $('hurt').classList.toggle('poison', p.poison > 0 && p.hurt <= 0);
}

// ---------- what just happened ----------
function events() {
  const p = sim.player, loud = (s) => clamp(1.1 - Math.hypot(s.x - p.x, s.z - p.z) / 70, 0, 1), live = !sim.menu; for (const e of sim.events) {
    if (e.type === 'strike') { if (live) sound.strike(loud(e.s)); fx.dust(e.s.x, e.s.y, e.s.z, 9, 4 + e.s.r * 2, 0.6 + e.s.r); }
    else if (e.type === 'warn') { if (live) sound.rattle(loud(e.s) * 0.9); }
    else if (e.type === 'bite') { if (live) sound.bite(loud(e.b)); const y = world.surface(e.x, e.z) + e.b.r; fx.blood(e.x, y, e.z, 16); fx.dust(e.x, y - e.b.r, e.z, 8, 4, 0.8); if (live && (e.a === p || e.b === p)) { pop(e.x, y + e.b.r + 0.6, e.z, e.counter && e.a === p ? `Stunned! ${e.dmg}` : e.dmg, e.b === p ? 'mine' : e.head ? 'crit' : ''); shake = Math.max(shake, e.b === p ? 0.55 : 0.25); if (e.b === p) navigator.vibrate?.(40); } }
    else if (e.type === 'eat') { sound.bite(0.8); pop(p.x, p.y + p.r * 3 + 1, p.z, `+${Math.max(1, Math.round(e.coins))}`, 'coins'); sound.coin(0.5); fx.dust(p.x, p.y, p.z, 14, 5, 1); if (e.b.boss) { banner('Titan devoured', 'The desert goes quiet', 'boss'); shake = 0.8; } else if (e.b.giant) { banner('Colossus devoured', 'A giant falls to you', 'boss'); shake = 0.8; } }
    else if (e.type === 'gulp') sound.gulp();
    else if (e.type === 'level') { sound.level(); toast(`Level ${e.level}. +${Math.round(e.coins)} coins`); }
    else if (e.type === 'giant') { sound.boss(); toast(`A level ${e.s.level} Colossus is close. Keep your distance`, 3600); shake = Math.max(shake, 0.3); }
    else if (e.type === 'apex') { sound.level(); banner('Apex predator', `Nothing nearby is bigger than you. +${e.coins} coins`); }
    else if (e.type === 'boss') { if (live) { sound.boss(); banner('A Titan wakes', 'It has caught your scent', 'boss'); } }
    else if (e.type === 'death') { sound.death(); shake = 1; slowmo = 0.22; die(e.by); }
  } sim.events.length = 0;
}
function die(by) {
  store.del('run'); const s = sim.stats, lv = sim.player.level, best = store.get('best'), rec = !best || s.score > best.score; if (rec) store.set('best', { score: s.score, level: lv, kills: s.kills, time: s.time }); mode = 'dying'; $('hurt').style.opacity = 0.5; const won = meta.bank(s.coins); $('spend').classList.toggle('main', canBuy()); $('again').classList.toggle('main', !canBuy());
  $('killer').textContent = by ? `Eaten by a level ${Math.max(1, by.level)} ${by.sp.name}` : 'The desert took you'; const t = Math.floor(s.time); $('dl').textContent = lv; $('dk').textContent = s.kills; $('dt').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; $('ds').textContent = s.score.toLocaleString(); $('rec').textContent = rec && s.kills ? 'New best run' : '';
  setTimeout(() => { if (mode !== 'dying') return; mode = 'dead'; show('dead'); $('hurt').style.opacity = 0; const t0 = performance.now(), tick = () => { const q = clamp((performance.now() - t0) / 900, 0, 1); $('earned').textContent = `+${Math.round(won * (1 - (1 - q) ** 3)).toLocaleString()} coins`; if (q < 1) requestAnimationFrame(tick); }; tick(); if (won) sound.coin(); }, 2300);
}

// ---------- camera ----------
function camera(dt) {
  const p = sim.player, k = snap ? 1 : 1 - Math.exp(-dt * 7), inMenu = mode === 'menu' || mode === 'shop'; viewT += ((inMenu ? 0 : view) - viewT) * (snap ? 1 : 1 - Math.exp(-dt * 4)); const t = viewT * viewT * (3 - 2 * viewT), narrow = cam.aspect < 1 ? 1.12 : 1;
  if (inMenu) { const size = p.mod.size || 1, a = sim.time * 0.06 + 0.6, d = (3.2 + (p.r / size) * 6) * (cam.aspect < 1 ? 1.5 : 1) * (1 + (size - 1) * 0.55); look.set(p.x - Math.sin(p.yaw) * p.r * 5, p.y + p.r * 1.3, p.z - Math.cos(p.yaw) * p.r * 5); camPos.set(p.x + Math.sin(a + p.yaw) * d, 0, p.z + Math.cos(a + p.yaw) * d); camPos.y = Math.max(world.surface(camPos.x, camPos.z) + 0.5 + p.r, p.y + p.r * 2.2 + 0.3); if (snap) camYaw = p.yaw; }
  else {
    camYaw = wrapAngle(camYaw + wrapAngle(p.yaw - camYaw) * (snap ? 1 : 1 - Math.exp(-dt * lerp(2.3, 1.1, t)))); const sx = Math.sin(camYaw), sz = Math.cos(camYaw), d = lerp(5.4 + p.r * 9.5, 15 + p.r * 13, t) * narrow, h = lerp(2.5 + p.r * 4.6, 21 + p.r * 19, t) * narrow, a = lerp(4 + p.r * 5, 3, t);
    const wx = p.x - sx * d, wz = p.z - sz * d, wy = p.y + h; camPos.x = snap ? wx : lerp(camPos.x, wx, 1 - Math.exp(-dt * 11)); camPos.z = snap ? wz : lerp(camPos.z, wz, 1 - Math.exp(-dt * 11)); camPos.y = lerp(camPos.y, wy, k); const ly = p.y + p.r * lerp(2.2, 0, t); look.set(p.x + sx * a, snap ? ly : lerp(look.y, ly, k), p.z + sz * a);
    for (let i = 0; i <= 4; i++) { const q = i / 4 * 0.75, g = world.height(lerp(camPos.x, p.x, q), lerp(camPos.z, p.z, q)) + 0.9 + p.r * 0.8; camPos.y = Math.max(camPos.y, (g - (p.y + p.r) * q) / (1 - q) > camPos.y + 14 ? camPos.y : (g - (p.y + p.r) * q) / (1 - q)); }
  }
  snap = false; cam.position.copy(camPos); if (shake > 0.01) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; shake *= Math.exp(-dt * 7); } cam.lookAt(look); const fov = (cam.aspect < 1 ? 72 : 56) + (p.sprint && p.stamina > 0.03 && p.speed > p.baseSpeed ? 6 : 0) + (p.strikeT > 0 ? 5 : 0); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = lerp(cam.fov, fov, 1 - Math.exp(-dt * 7)); cam.updateProjectionMatrix(); } const inShop = mode === 'shop' ? 1 : 0, wide = cam.aspect > 1, sx0 = inShop && wide ? Math.min(400, VW * 0.48) / 2 / VW : 0, sy0 = inShop && !wide ? 0.21 : 0; offX = lerp(offX, sx0, k); offY = lerp(offY, sy0, k); if (offX + offY > 0.002) cam.setViewOffset(VW, VH, offX * VW, offY * VH, VW, VH); else if (cam.view?.enabled) cam.clearViewOffset(); cam.updateMatrixWorld();
  const span = lerp(30 + p.r * 14, 50 + p.r * 34, t), sc = sunLight.shadow.camera, sp = Math.round(span / 6) * 6; if (sc.right !== sp) { sc.left = sc.bottom = -sp; sc.right = sc.top = sp; sc.near = 1; sc.far = 420; sc.updateProjectionMatrix(); }
  const f = inMenu ? 0 : sp * 0.5, q = (sp * 2 / sunLight.shadow.mapSize.x) * 8, cx = Math.round((p.x + Math.sin(camYaw) * f) / q) * q, cz = Math.round((p.z + Math.cos(camYaw) * f) / q) * q; sunLight.target.position.set(cx, p.y, cz); sunLight.position.set(cx + world.sun[0] * 210, p.y + world.sun[1] * 210, cz + world.sun[2] * 210);
}

// ---------- loop ----------
let last = performance.now(), dustT = 0;
function step(dt) {
  if (!sim || mode === 'load') return; const p = sim.player, active = mode === 'play' || mode === 'menu' || mode === 'shop' || mode === 'dying' || mode === 'dead';
  if (mode === 'play') input.read(sim.input, camYaw); else { sim.input.mag = 0; sim.input.sprint = false; }
  if (active) { slowmo += ((mode === 'dying' ? 0.22 : 1) - slowmo) * Math.min(1, dt * 2); const s = dt * slowmo, n = Math.ceil(s / 0.02); for (let i = 0; i < n; i++) sim.update(s / n); events(); U.uTime.value += dt * slowmo;
    dustT -= dt; if (dustT < 0) { dustT = 0.07; for (const o of sim.snakes) if (!o.dead && o.speed > o.baseSpeed * 0.85 && Math.hypot(o.x - p.x, o.z - p.z) < 60) fx.dust(o.x, o.y, o.z, 1, 1.4, 0.4 + o.r * 0.8); } fx.update(dt * slowmo, cam); if (mode === 'play') sound.move(p.speed); else sound.move(0); }
  camera(dt); terrain.update(cam); const reach = sunLight.shadow.camera.right * 1.5; props.update(p, 1 + viewT * 0.35, reach); serpents.update(sim, cam, U.uTime.value, reach);
  if (mode === 'play') { drawHud(); drawTags(); drawRadar(); saveT += dt; if (saveT > 4) { saveT = 0; persist(); } if (sim.pendingPicks && !sim.over) offer(); }
  renderer.render(scene, cam);
}
function frame(now) {
  requestAnimationFrame(frame); const raw = now - last; last = now; if (document.hidden || !sim) return; step(Math.min(raw / 1000, 0.06));
  if (raw < 200) frameAvg = frameAvg * 0.94 + raw * 0.06; tuneT += raw; if (tuneT > 1700 && mode === 'play') { tuneT = 0; tune(); }
}
const quality = { phase: 'watch', base: 0, cuts: 0 };
function sharp(d) { d = clamp(d, 0.6, maxDpr); if (Math.abs(d - dpr) > 0.01) { dpr = d; resize(); } }
function tune() { // trade sharpness for speed, but only when that really helps
  const q = quality; if (q.phase === 'watch') { if (frameAvg > 21.5) { q.base = frameAvg; q.cuts = 1; q.phase = 'cut'; sharp(dpr * 0.85); } }
  else if (q.phase === 'cut') { if (frameAvg < q.base * 0.9) { if (frameAvg > 21.5) { q.base = frameAvg; q.cuts = 1; sharp(dpr * 0.85); } else q.phase = 'watch'; } else if (q.cuts++ < 3) sharp(dpr * 0.85); else { sharp(maxDpr); q.phase = 'check'; } }
  else if (q.phase === 'check') { if (frameAvg > q.base * 1.12) sharp(maxDpr * 0.72); q.phase = 'fixed'; }
}
if (debug) window.__g = { step, meta, terrain, serpents, get sim() { return sim; }, get world() { return world; }, get mode() { return mode; }, get frameAvg() { return frameAvg; }, get dpr() { return dpr; }, renderer, cam, scene, menu, begin, input, U, THREE, camPos, look, events, setYaw(y) { camYaw = y; snap = true; } };

if ('serviceWorker' in navigator && !debug) addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
const saved = store.get('run'), ask = new URLSearchParams(location.search).get('seed'); requestAnimationFrame(frame);
menu(saved?.v === 2 && !ask ? saved.seed : ask ? +ask : newSeed(), saved?.v === 2 && !ask ? saved : null).catch((e) => { console.error(e); $('loadText').textContent = 'The desert failed to load. Close the game and open it again.'; });
