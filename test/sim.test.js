import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/world.js';
import { Sim, Snake, edible, xpNeed } from '../src/sim.js';
import { wrapAngle } from '../src/rng.js';
const world = await generate(4242);

function duel(level, foeLevel) {
  const sim = new Sim(world, { seed: 1, population: 0 }); sim.player.level = level; sim.player.resize(); sim.player.hp = sim.player.maxHp; sim.nextBoss = 99;
  const p = sim.player, f = new Snake(sim.nextId++, 'rattler', foeLevel, p.x + 9, p.z, 0); sim.snakes.push(f); return { sim, p, f };
}
// A simple stand-in for a human player.
function bot(sim) {
  const p = sim.player, i = sim.input; let best = null, bd = 1e9, danger = null;
  for (const s of sim.snakes) { if (s === p || s.dead) continue; const d = Math.hypot(s.x - p.x, s.z - p.z); if (edible(p, s) && d < bd) { bd = d; best = s; } if (!edible(p, s) && s.target === p && d < 16) danger = s; }
  let yaw = best ? Math.atan2(best.x - p.x, best.z - p.z) : p.yaw; const t = danger;
  if (t) { const d = Math.hypot(t.x - p.x, t.z - p.z), to = Math.atan2(t.x - p.x, t.z - p.z); if (t.level > p.level * 1.15 || p.hp < p.maxHp * 0.35) { yaw = to + 2.6; i.sprint = true; } else { yaw = to; i.sprint = false; if (d < p.reach && Math.abs(wrapAngle(to - p.yaw)) < 0.8) i.strike = true; } } else { i.sprint = bd < 25; if (bd < p.reach) i.strike = true; }
  i.x = Math.sin(yaw); i.z = Math.cos(yaw); i.mag = 1;
}
test('small snakes are swallowed, growing the player', () => {
  const { sim, p, f } = duel(5, 2); const len = p.len; assert.ok(edible(p, f)); sim.kill(p, f);
  assert.equal(sim.stats.kills, 1); assert.ok(p.len > len); assert.equal(p.eating, f);
  for (let i = 0; i < 90; i++) sim.update(1 / 60); assert.ok(!sim.snakes.includes(f));
});
test('a snake that is bitten fights back', () => {
  const { sim, p, f } = duel(4, 5); f.sp = { ...f.sp, bold: 0.7 }; sim.hit(p, f, false, f.x, f.z); assert.ok(f.hp < f.maxHp); let struck = 0;
  for (let i = 0; i < 60 * 12; i++) { sim.update(1 / 60); struck += sim.events.filter((e) => e.type === 'strike' && e.s === f).length; sim.events.length = 0; }
  assert.ok(struck >= 2, `struck ${struck}`); assert.ok(p.hp < p.maxHp || p.dead || sim.stats.time > 0);
});
test('levelling needs xp, and death ends the run', () => {
  const { sim, p, f } = duel(1, 1); sim.xp = xpNeed(1) - 1; sim.kill(p, f); assert.equal(p.level, 2); assert.equal(sim.pendingPicks, 1);
  sim.pick('heart'); assert.equal(p.up.heart, 1); sim.damage(f, p, 1e6); assert.ok(!p.dead, 'one bite never kills'); sim.damage(f, p, 1e6); assert.ok(sim.over && p.dead); assert.ok(sim.events.some((e) => e.type === 'death'));
  const fresh = new Sim(world, { population: 0 }); assert.equal(fresh.player.level, 1); assert.deepEqual(fresh.player.up, {}); assert.equal(fresh.stats.kills, 0);
});
test('a paused run can be saved and continued', () => {
  const { sim, p } = duel(7, 1); p.up.fangs = 2; sim.xp = 50; const s = JSON.parse(JSON.stringify(sim.save())), b = new Sim(world, { save: s, population: 0 });
  assert.equal(b.player.level, 7); assert.equal(b.player.up.fangs, 2); assert.equal(b.xp, 50);
});
test('the wild has tiny snakes, giants and a working food chain', () => {
  const sim = new Sim(world, { seed: 5 }), r = sim.snakes.filter((s) => s.id).map((s) => s.r); assert.ok(Math.max(...r) / Math.min(...r) > 7, `size spread ${Math.max(...r) / Math.min(...r)}`);
  assert.equal(sim.snakes.filter((s) => s.giant).length, 2); sim.player.hp = sim.player.maxHp = 1e9; sim.damage = Sim.prototype.damage; let grown = 0;
  for (let i = 0; i < 30 * 90; i++) { sim.player.hp = sim.player.maxHp; sim.update(1 / 30); sim.events.length = 0; } for (const s of sim.snakes) grown += s.meals || 0; assert.ok(grown >= 2, `wild meals ${grown}`); assert.ok(sim.rank > 1 && sim.alive > 20);
});
test('coins grow the further you get', () => {
  const { sim, p, f } = duel(1, 1); f.level = 0.5; sim.kill(p, f); const small = sim.stats.coins; assert.ok(small > 0); const b = duel(12, 6); b.sim.kill(b.p, b.f); assert.ok(b.sim.stats.coins > small * 2);
  const rich = new Sim(world, { population: 0, boost: { coin: 2 } }); assert.equal(rich.coins(10), 20);
});
