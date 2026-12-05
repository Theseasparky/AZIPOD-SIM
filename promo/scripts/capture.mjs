// Capture the reel's 3D clips from the real app, frame by frame (?capture + __azb.tick), at 1080 x 1920.
// Run 'npm run build' in the repo root first, then: node scripts/capture.mjs scripts/shots.json [shot ...]
// Frames land in OUT/<shot>/NNNN.jpg (default ./frames); scripts/encode.sh turns them into public/clips/*.mp4.
// PROBE=1 takes one low-res frame per shot, to frame the camera. VW/VH/DSF override the 540 x 960 @2x viewport (poster stills).
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const DIST = fileURLToPath(new URL('../../dist', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = join(DIST, p); if (!f.startsWith(DIST) || !existsSync(f) || !statSync(f).isFile()) f = join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
const PROBE = !!process.env.PROBE;
const OUT = process.env.OUT || './frames';
const shots = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const only = process.argv.slice(3);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: +(process.env.VW || 540), height: +(process.env.VH || 960) }, deviceScaleFactor: PROBE ? 1 : +(process.env.DSF || 2), serviceWorkers: 'block' });
await ctx.addInitScript(() => { try { localStorage.setItem('azb-gate', '1'); localStorage.setItem('azb-ios-hint', '1'); } catch {} });
for (const s of shots.filter(s => !only.length || only.includes(s.name))) {
  const page = await ctx.newPage();
  page.on('console', m => process.env.PROBE && console.log('console', m.text())); page.on('pageerror', e => console.log('pageerror', s.name, e.message));
  await page.goto(`${base}/?capture&${s.q}`); await page.waitForTimeout(4000);
  if (s.clean !== false) await page.evaluate(() => {
    const st = document.createElement('style');
    st.textContent = `body > *:not(#app), #app > *:not(#v3d) { visibility: hidden !important; } #v3d { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 99999 !important; visibility: visible !important; border: 0 !important; } #v3d * { visibility: visible !important; } #v3d-tag { display: none !important; } #c3d { width: 100% !important; height: 100% !important; }`;
    document.head.appendChild(st);
  });
  // setup: run code with A = __azb
  await page.evaluate(([setup, warm]) => {
    const A = globalThis.__azb; if (setup) new Function('A', setup)(A);
    for (let i = 0; i < warm * 20; i++) A.tick(50);
  }, [s.setup || '', s.warm ?? 2]);
  await page.waitForTimeout(2500);
  await page.evaluate(() => { const A = globalThis.__azb; if (document.querySelector('style:last-of-type')?.textContent.includes('#c3d')) A.v3?.resize(innerWidth, innerHeight); A.tick(33.333); });
  await page.waitForTimeout(500);
  const n = PROBE ? 1 : s.frames;
  const dir = join(OUT, s.name); mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  for (let f = 0; f < n; f++) {
    await page.evaluate(([per, f, n]) => { const A = globalThis.__azb; if (per) new Function('A', 'f', 'n', 'p', per)(A, f, n, f / Math.max(1, n - 1)); A.tick(33.333); }, [s.per || '', f, n]);
    await page.screenshot({ path: join(dir, PROBE ? `../${s.name}.jpg` : `${String(f).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 90 });
  }
  console.log('done', s.name, n, 'frames', ((Date.now() - t0) / n | 0), 'ms/f');
  await page.close();
}
await browser.close(); server.close();
