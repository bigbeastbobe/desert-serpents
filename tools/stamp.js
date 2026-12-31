// Writes the offline worker with a version taken from the built files, so phones pick up updates.
import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync } from 'node:fs';
const files = ['index.html', 'style.css', 'game.js', 'manifest.webmanifest', 'fonts/rakkas.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-700.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
const h = createHash('sha1'); for (const f of files) try { h.update(readFileSync('docs/' + f)); } catch { console.warn('missing', f); }
writeFileSync('docs/sw.js', `const V = 'serpents-${h.digest('hex').slice(0, 10)}', F = ${JSON.stringify(['./', ...files])};
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(F.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('serpents-') && n !== V).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; e.respondWith(caches.open(V).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request))); });
`);
