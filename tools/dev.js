// Local test server. POST /shot/<name>.png saves a picture into shots/.
import http from 'node:http'; import { readFile, writeFile, mkdir } from 'node:fs/promises'; import { extname, join, basename } from 'node:path';
const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }, root = join(import.meta.dirname, '..');
http.createServer(async (q, s) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (q.method === 'POST' && p.startsWith('/shot/')) { const b = []; for await (const c of q) b.push(c); await mkdir(join(root, 'shots'), { recursive: true }); await writeFile(join(root, 'shots', basename(p)), Buffer.concat(b)); return s.end('ok'); }
  if (p.includes('..')) return s.writeHead(400).end(); try { const f = join(root, 'docs', p.endsWith('/') ? p + 'index.html' : p); const body = await readFile(f); s.writeHead(200, { 'content-type': M[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body); } catch { s.writeHead(404).end('not found'); } }).listen(5188, '127.0.0.1', () => console.log('http://localhost:5188'));
