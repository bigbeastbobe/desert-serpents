// How far does each snake get? node test/ladder.js <snake index> <seconds> [bloodline rank]
import { generate } from '../src/world.js'; import { SNAKES } from '../src/meta.js'; import { playRun } from './bot.js';
const [i, secs, rank = 0] = process.argv.slice(2).map(Number), world = await generate(4242), t0 = Date.now(), lv = [], coins = [], sec = [], by = {};
for (let g = 0; g < 40 && Date.now() - t0 < secs * 1000; g++) { let killer; const r = playRun(world, { snake: SNAKES[i].id, seed: 900 + g, boost: { bite: 1 + rank * 0.1, hp: 1 + rank * 0.1 } }, 900); killer = r.sim.player.lastHit; const k = r.dead ? `${killer?.kind}` : 'alive'; by[k] = (by[k] || 0) + 1; lv.push(r.level); coins.push(r.coins); sec.push(r.sec); }
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1); console.log(SNAKES[i].id.padEnd(11), 'runs', lv.length, 'level', avg(lv), 'max', Math.max(...lv), 'min/run', (avg(sec) / 60).toFixed(1), 'coins', avg(coins), JSON.stringify(by));
