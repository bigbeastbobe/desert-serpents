import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/world.js';
import { playRun } from './bot.js';
const world = await generate(4242);
test('bot playthroughs stay valid and give a fair challenge', () => {
  const rows = []; for (let g = 0; g < 8; g++) { const r = playRun(world, { seed: 100 + g }, 420, (sim, i) => { if (i % 300 === 0) for (const s of sim.snakes) { assert.ok(Number.isFinite(s.x + s.z + s.y + s.hp + s.len), 'bad number'); assert.ok(Math.hypot(s.x, s.z) < 900); } }); delete r.sim; rows.push(r); }
  console.table(rows); assert.ok(rows.some((r) => r.level >= 5)); assert.ok(rows.filter((r) => r.kills > 0).length >= 7); assert.ok(rows.some((r) => r.bitten > 0)); assert.ok(rows.some((r) => r.dead));
});
