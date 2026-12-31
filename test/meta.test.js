import test from 'node:test';
import assert from 'node:assert/strict';
import { Meta, SNAKES, LINE } from '../src/meta.js';
import { SPECIES } from '../src/sim.js';
const mem = () => { const m = {}; return { get: (k) => (m[k] ? JSON.parse(m[k]) : null), set: (k, v) => { m[k] = JSON.stringify(v); } }; };
test('coins buy snakes, and purchases survive a restart', () => {
  const st = mem(), m = new Meta(st); assert.equal(m.buySnake('sidewinder'), false); m.bank(160.4); assert.equal(m.coins, 160); assert.ok(m.buySnake('sidewinder')); assert.equal(m.coins, 10); assert.equal(m.buySnake('sidewinder'), false); assert.equal(m.d.pick, 'sidewinder');
  const again = new Meta(st); assert.ok(again.owns('sidewinder')); assert.equal(again.coins, 10); assert.equal(again.choose('cobra'), false); assert.ok(again.choose('boa'));
});
test('bloodline upgrades cost more each time and raise stats', () => { const m = new Meta(mem()); m.bank(1e8); const a = m.cost('bite'); assert.ok(m.buyLine('bite')); assert.ok(m.cost('bite') > a); assert.ok(m.boost().bite > 1); for (let i = 0; i < 50; i++) m.buyLine('start'); assert.equal(m.rank('start'), LINE.find((l) => l.id === 'start').max); assert.equal(m.cost('start'), Infinity); });
test('every snake for sale costs more and bites harder than the last', () => { SNAKES.forEach((s, i) => { assert.ok(SPECIES[s.id], s.id); if (i) { assert.ok(s.price > SNAKES[i - 1].price); assert.ok(s.dmg > SNAKES[i - 1].dmg); } }); });
test('a damaged save falls back safely', () => { const st = mem(); st.set('meta', { v: 1, coins: 5, owned: [], pick: 'ghost' }); const m = new Meta(st); assert.equal(m.d.pick, 'boa'); assert.ok(m.owns('boa')); });
