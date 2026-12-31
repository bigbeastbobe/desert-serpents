// Plays whole careers with the bot to check prices: node test/career.js <player> <seconds>
import { generate } from '../src/world.js'; import { Meta, SNAKES, LINE } from '../src/meta.js'; import { playRun } from './bot.js';
const [who = 1, secs = 45] = process.argv.slice(2).map(Number), m = {}, meta = new Meta({ get: (k) => m[k], set: (k, v) => { m[k] = v; } }), world = await generate(4000 + who), t0 = Date.now(); let mins = 0; const log = []; let last = [];
while (Date.now() - t0 < secs * 1000) {
  const r = playRun(world, { snake: meta.d.pick, boost: meta.boost(), seed: who * 1000 + meta.d.runs }, 900); mins += r.sec / 60; meta.bank(r.coins); last.push(r.level);
  for (let go = true; go;) { go = false; const next = SNAKES.find((s) => !meta.owns(s.id)); if (next && meta.buySnake(next.id)) { log.push(`${next.id}@run${meta.d.runs}/${mins.toFixed(0)}min(lv~${(last.reduce((a, b) => a + b, 0) / last.length).toFixed(0)})`); last = []; go = true; continue; }
    for (const u of LINE) if (meta.cost(u.id) < (next ? next.price * 0.22 : 1e9) && meta.buyLine(u.id)) { go = true; break; } }
}
console.log(`P${who}`, log.join('  '), `| now ${meta.d.pick}, runs ${meta.d.runs}, ${mins.toFixed(0)} min, lv ${last.slice(-4)}, coins ${meta.coins}, line ${JSON.stringify(meta.d.line)}`);
