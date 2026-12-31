import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, EDGE } from '../src/world.js';
test('every kind of map leaves most of the desert open', async () => {
  for (const s of [3, 4]) {
    const w = await generate(s * 7919); let open = 0, n = 0;
    for (let i = 0; i < 4000; i++) { const a = i * 2.39996, d = Math.sqrt(i / 4000) * EDGE * 0.95, x = Math.cos(a) * d, z = Math.sin(a) * d; n++; if (!w.blocked(x, z, 1, 0) && !w.blocked(x, z, -1, 0)) open++; }
    console.log(w.title, '|', w.subtitle, (open / n).toFixed(2));
    assert.ok(open / n > 0.75, `${w.subtitle} too blocked`);
  }
});
