// A simple stand-in for a human player, used to test balance.
import { Sim, edible } from '../src/sim.js'; import { wrapAngle } from '../src/rng.js';
export function drive(sim) {
  const p = sim.player, i = sim.input; let best = null, bd = 1e9, danger = null, dd = 1e9;
  for (const s of sim.snakes) { if (s === p || s.dead) continue; const d = Math.hypot(s.x - p.x, s.z - p.z); if (edible(p, s)) { const c = d - s.level * 2; if (c < bd) { bd = c; best = s; } } else { const near = d - s.r * 5; if ((s.target === p || s.level > p.level * 1.4) && near < 18 + p.r * 4 && near < dd) { dd = near; danger = s; } } }
  let yaw = best ? Math.atan2(best.x - p.x, best.z - p.z) : p.yaw; const t = danger; i.sprint = false;
  if (t) { const d = Math.hypot(t.x - p.x, t.z - p.z), to = Math.atan2(t.x - p.x, t.z - p.z), win = (t.hp / p.bite) * 0.8 < (p.hp / t.bite) * 1.1; if (!win || p.hp < p.maxHp * 0.3) { yaw = to + 2.7; i.sprint = true; } else { yaw = to; if (d < p.reach && Math.abs(wrapAngle(to - p.yaw)) < 0.8) i.strike = true; } } else { i.sprint = bd < 25; if (best && bd < p.reach) i.strike = true; }
  i.x = Math.sin(yaw); i.z = Math.cos(yaw); i.mag = 1;
}
export function playRun(world, opts, limit = 420, watch) {
  const sim = new Sim(world, opts); let bites = 0; for (let i = 0; i < 30 * limit && !sim.over; i++) { if (i % 3 === 0) drive(sim); sim.update(1 / 30); if (sim.pendingPicks) sim.pick(sim.choices()[0].id); for (const e of sim.events) if (e.type === 'bite' && e.b.id === 0) bites++; sim.events.length = 0; watch?.(sim, i); }
  return { level: sim.player.level, kills: sim.stats.kills, sec: Math.round(sim.stats.time), dead: sim.over, bitten: bites, coins: Math.round(sim.stats.coins), sim };
}
