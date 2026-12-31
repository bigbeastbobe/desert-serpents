import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, EDGE } from '../src/world.js';
test('same seed rebuilds the same desert, new seed makes a new one', async () => {
  const t = Date.now(), a = await generate(1234), ms = Date.now() - t, b = await generate(1234), c = await generate(98765);
  console.log('gen ms', ms, a.title, a.subtitle, Object.fromEntries(Object.entries(a.props).map(([k, v]) => [k, v.length])));
  let same = 0, diff = 0, bad = 0;
  for (let i = 0; i < a.H.length; i += 101) { if (a.H[i] === b.H[i]) same++; if (Math.abs(a.H[i] - c.H[i]) > 0.5) diff++; if (!Number.isFinite(a.H[i])) bad++; }
  const n = Math.ceil(a.H.length / 101);
  assert.equal(same, n); assert.equal(bad, 0); assert.ok(diff > n * 0.8);
  assert.deepEqual(a.props.rock[5], b.props.rock[5]);
});
