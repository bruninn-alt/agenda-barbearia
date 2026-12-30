// Uso: node studio/render.mjs previa|filme|ferramentas|cenas [--kind=desktop|mobile] [--frames=N] [--samples=N]
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [mode = 'previa', ...rest] = process.argv.slice(2);
const arg = Object.fromEntries(rest.map((a) => a.replace(/^--/, '').split('=')));
const out = arg.out ? path.resolve(arg.out) : path.join(root, 'public', 'cena');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.woff2': 'font/woff2', '.css': 'text/css' };
const page0 = `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:"Manrope Variable";src:url(/node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2);font-weight:200 800}body{margin:0}</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type="module" src="/studio/engine.js"></script>`;
const server = createServer(async (q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (p === '/') { r.setHeader('content-type', 'text/html'); return r.end(page0); }
  const f = path.resolve(root, '.' + p); if (!f.startsWith(root + path.sep)) { r.statusCode = 403; return r.end(); }
  try { r.setHeader('content-type', types[path.extname(f)] ?? 'application/octet-stream'); r.end(await readFile(f)); } catch { r.statusCode = 404; r.end(); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage(); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) console.log('[cena]', m.text().slice(0, 700)); }); page.on('pageerror', (e) => console.log('[erro]', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => window.studio?.ready, null, { timeout: 40000 });
  console.log('GPU:', await page.evaluate(() => window.studio.gpu()));
  const save = async (rel, b64) => { const f = path.join(out, rel); await mkdir(path.dirname(f), { recursive: true }); const buf = Buffer.from(b64, 'base64'); await writeFile(f, buf); return buf.length; };
  const shot = (o) => page.evaluate((x) => window.studio.frame(x), o);
  const t0 = Date.now();
  if (mode === 'previa') {
    for (const kind of (arg.kind ?? 'desktop,mobile').split(',')) for (const t of (arg.t ?? '0,0.25,0.43,0.5,0.6,0.74,0.84,0.92,1').split(',').map(Number)) {
      const [w, h] = kind === 'desktop' ? [960, 540] : [400, 800]; const a = Date.now(); const r = await shot({ kind, t, w, h, samples: +(arg.samples ?? 10), quality: 0.8 }); await save(`${kind}-${String(Math.round(t * 100)).padStart(3, '0')}.webp`, r.data); console.log(kind, t, Date.now() - a, 'ms');
    }
  } else if (mode === 'filme') {
    const kind = arg.kind ?? 'desktop', n = +(arg.frames ?? (kind === 'desktop' ? 96 : 72)), [w, h] = kind === 'desktop' ? [1600, 900] : [720, 1440]; const quads = []; let bytes = 0;
    for (let i = 0; i < n; i++) { const t = i / (n - 1); const r = await shot({ kind, t, w, h, samples: +(arg.samples ?? 40), quality: +(arg.q ?? 0.62) }); quads.push(r.quad); bytes += await save(`${kind}/${String(i).padStart(3, '0')}.webp`, r.data); if (i % 12 === 0) console.log(kind, i, `${((Date.now() - t0) / 1000).toFixed(0)}s`, `${(bytes / 1e6).toFixed(2)} MB`); }
    await writeFile(arg.out ? path.join(out, `${kind}.json`) : path.join(root, 'src', 'components', 'home', `cena-${kind}.json`), JSON.stringify({ frames: n, width: w, height: h, bytes, quads })); console.log(kind, 'pronto', n, 'quadros', (bytes / 1e6).toFixed(2), 'MB');
  } else if (mode === 'ferramentas') {
    const list = { tesoura: { rot: [0.1, -0.35, 0.42] }, maquina: { rot: [0.12, -0.5, 0.2] }, pincel: { rot: [0.2, -0.3, 0.16] }, navalha: { rot: [0.15, -0.3, 0.5], w: 800, h: 640 }, pente: { rot: [0.25, -0.35, 0.3], w: 800, h: 560 }, relogio: { rot: [0.12, -0.32, 0.03], w: 720, h: 720 }, pomada: { rot: [0.55, -0.4, 0.1], w: 720, h: 560 }, frasco: { rot: [0.12, -0.5, 0.05] } };
    for (const [name, o] of Object.entries(list)) { if (arg.only && !arg.only.split(',').includes(name)) continue; const r = await page.evaluate((x) => window.studio.tool(x), { name, ...o }); console.log(name, await save(`ferramentas/${name}.webp`, r.data)); }
  } else if (mode === 'cenas') {
    const list = JSON.parse(await readFile(path.join(root, 'studio', 'cenas.json'), 'utf8'));
    for (const c of list) { if (arg.only && !arg.only.split(',').includes(c.name)) continue; const r = await shot({ w: c.w ?? 900, h: c.h ?? 1200, samples: +(arg.samples ?? 64), quality: 0.78, custom: c }); console.log(c.name, await save(`cenas/${c.name}.webp`, r.data)); }
  }
  console.log('total', ((Date.now() - t0) / 1000).toFixed(1), 's');
} finally { await browser.close(); server.close(); }
