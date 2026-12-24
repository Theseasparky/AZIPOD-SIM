// Browser probes of the built app: things that only show with a page, a keyboard and storage around the physics.
// Serves dist/ (or takes BASE_URL) and drives it with Playwright's Chromium. Run after a build: npm run probes
//   ONLY=P0-01,P0-05 npm run probes      a few of them
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const DIST = process.env.DIST ?? fileURLToPath(new URL('../dist', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = join(DIST, p);
  if (!f.startsWith(DIST) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const base = process.env.BASE_URL ?? `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

/** A page with the app running (`ready: false`: do not wait for it). `store`: what is saved on the device beforehand.
 *  It belongs to the probe that opened it, and closes with it. */
async function open(mine, q = '', { store = {}, gate = false, ready = true, vp = { width: 1280, height: 800 } } = {}) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
  mine.push(ctx);
  await ctx.addInitScript(([s, g]) => {
    if (sessionStorage.getItem('probe')) return;             // once: a reload finds what the app itself left
    sessionStorage.setItem('probe', '1');
    if (!g) localStorage.setItem('azb-gate', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, [store, gate]);
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  await page.goto(base + q);
  if (ready) await page.waitForFunction(() => globalThis.__azb?.S.rt, null, { timeout: 30000 });
  return page;
}
const state = page => page.evaluate(() => { const { S } = globalThis.__azb, r = S.rt; return { t: r.state.t, n: r.state.n, e: r.state.e, psi: r.state.psi, u: r.state.u, v: r.state.v, r: r.state.r, rpm: r.cmd.pods.map(p => p.rpm), alpha: r.cmd.pods.map(p => p.alpha), lever: r.lever, paused: S.paused, sc: S.sc.id, ship: r.spec.id, T: r.spec.T, scale: S.view.scale, speedIdx: S.speedIdx, aground: r.world.aground ?? 0, depth: r.depthHere }; });
/** Step the physics directly: independent of the frame rate. */
const run = (page, s) => page.evaluate(n => { const r = globalThis.__azb.S.rt; for (let i = 0; i < n; i++) r.step(); }, Math.round(s * 20));
/** Does the clock run? */
async function runs(page, ms = 700) { const a = (await state(page)).t; await page.waitForTimeout(ms); const b = (await state(page)).t; return Number.isFinite(b) && b > a; }
/** Wait for a toast that says this. */
const says = (page, re) => page.waitForFunction(([src]) => { const t = document.getElementById('toast'); return !t.hidden && new RegExp(src).test(document.getElementById('toast-text').textContent); }, [re.source], { timeout: 5000 }).then(() => true, () => false);
const toastText = page => page.evaluate(() => (document.getElementById('toast').hidden ? '' : document.getElementById('toast-text').textContent));

const probes = [];
const probe = (id, name, fn) => probes.push({ id, name, fn });
const ok = (cond, note) => { if (!cond) throw new Error(note); };

// ---------------------------------------------------------------- P0-01: nothing saved or typed can stop the app
const D0 = { ship: null, speedIdx: 0 };
for (const [name, store] of Object.entries({
  badCam: { 'azb-settings': { disp: { cam: 'moon' } } }, badSpeed: { 'azb-settings': { speedIdx: 99 } }, nullSpeed: { 'azb-settings': { ...D0, speedIdx: -3.7 } },
  protoShip: { 'azb-settings': { ship: '__proto__' } }, constructorShip: { 'azb-settings': { ship: 'constructor' } },
  badPred: { 'azb-settings': { pred: { count: 1e9, intervalIdx: 'x', alts: [null, 'moon'] } } }, notJson: { 'azb-settings': '{oops' }, array: { 'azb-settings': [1, 2], 'azb-menu': [], 'azb-guide': 'null' },
  badStart: { 'azb-start-miami-terminal-v': { n: 0, e: 0, psi: 90, kn: 1e6 } }, badBerth: { 'azb-berth2-miami-terminal-v': { v: 2, addF: [null, {}], addB: [1, null], delF: [null], delB: [{}] } },
  badFenders: { 'azb-shipfenders-lady': [null, 1, {}], 'azb-shipfenders-spirit': [null] },
})) probe('P0-01', `starts with a bad saved value: ${name}`, async open => {
  const p = await open('', { store });
  ok(await runs(p), `clock stopped: ${JSON.stringify(await state(p))}`);
  const s = await state(p); ok([s.n, s.e, s.u].every(Number.isFinite) && Math.abs(s.u) < 20, `state ${JSON.stringify(s)}`);
  ok(!p.errors.length, p.errors[0]);
});
for (const q of ['?ship=__proto__', '?ship=constructor', '?scenario=__proto__', '?zoom=1e-9', '?zoom=Infinity', '?zoom=-1', '?t=NaN', '?t=-5', '?cam=moon&view=x&tod=y'])
  probe('P0-01', `starts with a bad address: ${q}`, async open => {
    const p = await open(q);
    ok(await runs(p), 'clock stopped');
    const t0 = Date.now(); const s = await state(p); ok(Date.now() - t0 < 1000, `answers after ${Date.now() - t0} ms`);
    ok(s.scale >= 0.1 && s.scale <= 30, `scale ${s.scale}`); ok(!p.errors.length, p.errors[0]);
  });
probe('P0-01', 'a start that fails for any other reason falls back to the defaults, and says so', async open => {
  // the app's own start-up throws once, while it fills the menu
  const p = await open('', { store: { 'azb-settings': { ship: 'spirit', speedIdx: 2 } } });
  await p.evaluate(() => sessionStorage.setItem('boom', '1'));
  await p.addInitScript(() => {
    const append = Node.prototype.appendChild;
    Node.prototype.appendChild = function (c) {
      if (c?.className === 'grp' && sessionStorage.getItem('boom')) { sessionStorage.removeItem('boom'); throw new Error('probe: thrown while starting'); }
      return append.call(this, c);
    };
  });
  await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt, null, { timeout: 30000 });
  ok(await runs(p), 'clock stopped'); ok(/were reset/.test(await toastText(p)), `toast: ${await toastText(p)}`);
  ok((await state(p)).speedIdx === 0, 'defaults are back');
});
probe('P0-01', '?t=600 runs on to ten minutes, a slice per frame, and then in real time', async open => {
  const p = await open('?scenario=trials&t=600');
  ok(/Fast-forwarding \d\d:\d\d \/ 10:00/.test(await p.waitForFunction(() => { const t = document.getElementById('toast'); return !t.hidden && t.textContent; }).then(h => h.jsonValue())), 'says so');
  await p.waitForFunction(() => globalThis.__azb.S.rt.state.t >= 600, null, { timeout: 30000 });
  await p.waitForTimeout(500); const t = (await state(p)).t; ok(t >= 600 && t < 606, `clock ${t}`);
});
probe('P0-01', 'Reset all settings forgets everything but the first-run card', async open => {
  const p = await open('', { store: { 'azb-settings': { speedIdx: 3 }, 'azb-start-quai27': { n: 1, e: 1, psi: 0, kn: 0 }, other: 'x' } });
  p.on('dialog', d => d.accept());
  await p.click('#b-menu'); await p.click('.tabs [data-tab=settings]'); await p.locator('summary', { hasText: 'Sensors' }).click();
  await Promise.all([p.waitForNavigation(), p.click('#b-forget')]);
  await p.waitForFunction(() => globalThis.__azb?.S.rt);
  const left = await p.evaluate(() => ({ ...localStorage })); const s = await state(p);
  ok(s.speedIdx === 0 && left['azb-gate'] === '1' && left.other === 'x' && !left['azb-start-quai27'], JSON.stringify(left));
});

// ---------------------------------------------------------------- P0-02: keys let go when the window loses them
for (const how of ['blur', 'pagehide', 'visibilitychange']) probe('P0-02', `a held key stops working after ${how}`, async open => {
  const p = await open('?scenario=trials');
  await p.keyboard.down('w'); await p.waitForTimeout(400);
  await p.evaluate(h => { if (h === 'visibilitychange') { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event(h)); } else dispatchEvent(new Event(h)); }, how);
  await p.waitForTimeout(100); const a = (await state(p)).rpm[0]; await p.waitForTimeout(900); const b = (await state(p)).rpm[0];
  ok(Math.abs(b - a) < 0.01, `rpm order ${a.toFixed(2)} → ${b.toFixed(2)} with nobody at the keys`);
});

// ---------------------------------------------------------------- P0-03: levers taken over from the joystick
probe('P0-03', 'JOY to LINKED: no rpm left on, she neither slides nor swings', async open => {
  const p = await open('?scenario=trials&ship=spirit');
  const r = await p.evaluate(() => {
    const { S } = globalThis.__azb, go = s => { for (let i = 0; i < s * 20; i++) S.rt.step(); }, b = document.getElementById('b-mode');
    S.rt.env.windSpeed = 0; S.rt.env.current = () => [0, 0]; Object.assign(S.rt.state, { u: 0, v: 0, r: 0 });
    S.cmd.pods.forEach(q => (q.rpm = 0)); S.rt.state.pods.forEach(q => (q.rpm = 0));
    b.click(); b.click(); const joy = S.rt.lever;
    S.rt.joy = { x: 0.6, y: 0, r: 0 }; go(6); S.rt.joy = { x: 0, y: 0, r: 0 }; go(20);
    b.click(); const st = S.rt.state, out = { joy, lever: S.rt.lever, rpm: S.cmd.pods.map(q => q.rpm), v0: st.v }; go(60);
    return { ...out, v: st.v, rot: st.r * 180 / Math.PI * 60 };
  });
  ok(r.joy === 'joy' && r.lever === 'twin', JSON.stringify(r));
  ok(r.rpm.every(x => x === 0) && Math.abs(r.v) < 0.05 && Math.abs(r.rot) < 2, `rpm ${r.rpm}, sway ${r.v.toFixed(3)} m/s, ROT ${r.rot.toFixed(1)}°/min`);
  ok(/Levers taken over: rpm 0/.test(await toastText(p)), 'says so');
});
probe('P0-03', 'INDEP, JOY, LINKED straight through: levers that were set apart come back at rpm 0', async open => {
  const p = await open('?scenario=trials&ship=spirit');
  const r = await p.evaluate(() => {
    const { S } = globalThis.__azb, D = Math.PI / 180, b = document.getElementById('b-mode'), deg = () => S.cmd.pods.map(q => [Math.round(q.alpha / D), +q.rpm.toFixed(3)]);
    const set = (a0, r0, a1, r1) => { Object.assign(S.cmd.pods[0], { alpha: a0 * D, rpm: r0 }); Object.assign(S.cmd.pods[1], { alpha: a1 * D, rpm: r1 }); };
    b.click(); set(90, 0.4, -90, 0.4); b.click(); b.click(); const viaJoy = deg();
    return { viaJoy, lever: S.rt.lever };
  });
  ok(r.lever === 'twin' && r.viaJoy.every(([, rpm]) => rpm === 0), JSON.stringify(r));
});

// ---------------------------------------------------------------- P0-04: nobody starts aground
const SHIP_IDS = ['becancour', 'lady', 'spirit', 'kvlcc2', 'kvlcc2-ballast', 'kcs', 'panamax', 'ulcv', 'lng', 'ropax', 'cruise-shaft', 'asd-tug', 'vsp-tug', 'rotor-tug', 'hsc-cat', 'psv', 'ahts', 'icebreaker', 'push-convoy', 'frigate', 'superyacht', 'panamax-rotor', 'paspaley-pearl', 'cb-baltic', 'cb-baltic-ballast', 'my40', 'my50', 'my90', 'gb42'];
for (const id of SHIP_IDS) probe('P0-04', `opened in the default place, she floats: ${id}`, async open => {
  const p = await open(`?ship=${id}`); await run(p, 1);
  const s = await state(p); ok(s.aground === 0 && s.ship === id, `${s.ship} at ${s.sc}, ${s.aground.toFixed(1)} m into the bottom`);
});
probe('P0-04', 'a saved deep ship is not restored aground', async open => {
  const p = await open('', { store: { 'azb-settings': { ship: 'kvlcc2' } } }); await run(p, 1);
  const s = await state(p); ok(s.ship === 'kvlcc2' && s.aground === 0 && s.sc !== 'miami-terminal-v', JSON.stringify(s));
  ok(await says(p, /needs 20\.8 m; .* is too shallow, so she opens at/), `toast: ${await toastText(p)}`);
});
probe('P0-04', 'the ships list says which are too deep for a real-chart place', async open => {
  const p = await open(); await p.click('#b-menu');
  const t = await p.evaluate(() => [...document.querySelectorAll('#ships button')].filter(b => /Too deep for this place/.test(b.textContent)).map(b => b.querySelector('b').textContent));
  ok(t.some(x => /KVLCC2/i.test(x)), `marked: ${t.join(', ') || 'none'}`);
});

// ---------------------------------------------------------------- P0-05, P0-06, P0-07: the first run, the menu, and who paused her
probe('P0-05', 'the simulator waits behind the first-run card', async open => {
  const p = await open('', { gate: true }); await p.waitForTimeout(1200);
  const a = await state(p); ok(a.t === 0 && a.paused, `t ${a.t}, paused ${a.paused}`);
  await p.click('#gate-ok'); ok(await runs(p), 'and runs once it is read');
});
probe('P0-06', 'the first menu ever opened shows one tab', async open => {
  const p = await open(); await p.click('#b-menu');
  const n = await p.evaluate(() => [...document.querySelectorAll('#sheet details.sec')].filter(d => d.getClientRects().length).map(d => d.dataset.tab));
  ok(n.length === 1 && n[0] === 'ships', `sections showing: ${n.length} (${[...new Set(n)]})`);
});
probe('P0-07', 'PLACE, then MENU, then another place: she is not left paused', async open => {
  const p = await open(); await p.click('#b-place'); ok((await state(p)).paused, 'paused while placing');
  await p.click('#b-menu'); await p.click('.tabs [data-tab=places]');
  await p.evaluate(() => [...document.querySelectorAll('#scenarios button')].find(b => /Quai 27/.test(b.textContent)).click());
  await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'quai27' && document.getElementById('sheet').hidden);
  ok(!(await state(p)).paused && await runs(p), 'runs in the new place');
});
probe('P0-07', 'paused by the player, she stays paused through MENU and PLACE', async open => {
  const p = await open(); await p.click('#b-pause'); await p.click('#b-menu'); await p.click('#b-close'); ok((await state(p)).paused, 'after the menu');
  await p.click('#b-place'); await p.click('#b-place'); ok((await state(p)).paused, 'after PLACE'); await p.click('#b-pause'); ok(await runs(p), 'runs again');
});
probe('P0-07', 'Esc closes PLACE and lets her run on', async open => {
  const p = await open(); await p.click('#b-place'); await p.keyboard.press('Escape');
  ok(await p.evaluate(() => document.getElementById('start-bar').hidden), 'closed'); ok(!(await state(p)).paused, 'running');
});
probe('P0-07', 'Esc during a slow chart download, then Space: the old place stays, paused', async open => {
  const p = await open('?scenario=quai27');
  await p.route(/split.*\.(azc|azp)/i, async r => { await new Promise(f => setTimeout(f, 2500)); await r.continue().catch(() => {}); });
  await p.click('#b-menu'); await p.click('.tabs [data-tab=places]');
  await p.evaluate(() => [...document.querySelectorAll('#scenarios button')].find(b => /Ro-Pax ferry to Gat/.test(b.textContent)).click());
  await p.waitForTimeout(300); await p.keyboard.press('Escape');
  ok(/^Loading .* was cancelled/.test(await toastText(p)), `toast: ${await toastText(p)}`);
  await p.keyboard.press(' '); await p.waitForTimeout(3500);
  const s = await state(p); ok(s.sc === 'quai27' && s.paused, `${s.sc}, paused ${s.paused}`);
});

// ---------------------------------------------------------------- P0-08: aground is a state
probe('P0-08', 'aground: the chip and the UKC cell stay, never negative, and RESTART floats her', async open => {
  const p = await open('?scenario=quai27'); const hud = () => p.evaluate(() => ({ ukc: document.getElementById('r-ukc').textContent, flag: document.getElementById('r-flag').hidden ? '' : document.getElementById('r-flag').textContent, restart: !document.getElementById('b-restart')?.hidden }));
  await p.evaluate(() => { const { S } = globalThis.__azb; S.cmd.pods.forEach(q => { q.rpm = 1; q.alpha = -0.3; }); });
  let at = 0; for (; at < 600; at += 20) { await run(p, 20); if ((await state(p)).aground > 0.1) break; }
  ok(at < 600, 'never took the ground');
  const seen = []; for (let k = 0; k < 4; k++) { await run(p, 20); await p.waitForTimeout(250); seen.push(await hud()); }
  const s = await state(p); ok(s.aground > 0, 'still aground');
  ok(seen.every(h => h.ukc === 'AGROUND' && /^AGROUND · engines to stop/.test(h.flag) && h.restart), JSON.stringify(seen));
  await p.click('#b-restart'); await p.waitForFunction(() => globalThis.__azb.S.rt.state.t < 5);
  await p.waitForTimeout(300); const h = await hud(); ok(!/AGROUND/.test(h.ukc + h.flag) && !(parseFloat(h.ukc) < 0), JSON.stringify(h));
});

// ---------------------------------------------------------------- P0-09: the menu's worked-out sections always end
for (const q of ['?scenario=river&ship=push-convoy', '?scenario=trials&ship=frigate', '?scenario=trials&ship=kvlcc2']) probe('P0-09', `pilot card, validation and sea trials come out: ${q}`, async open => {
  const p = await open(q); await p.click('#b-menu');
  await p.waitForFunction(() => !['poster', 'validation', 'trials'].some(i => /Computing/.test(document.getElementById(i).textContent)), null, { timeout: 60000 });
  const t = await p.evaluate(() => ['validation', 'trials', 'poster'].map(i => document.getElementById(i).textContent).join(' '));
  ok(!/NaN/.test(await p.evaluate(() => document.getElementById('validation').textContent)), 'NaN in the validation'); ok(!p.errors.length, p.errors[0]);
  if (!/kvlcc2/.test(q)) ok(!/KVLCC2 captive/.test(t), 'names another ship\'s data');
});

// ---------------------------------------------------------------- run them, a few pages at a time
const only = process.env.ONLY?.split(','), list = probes.filter(p => !only || only.includes(p.id));
let failed = 0, next = 0; const lines = [];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < list.length) {
    const i = next++, p = list[i];
    const mine = []; let err = null, timer;
    try { await Promise.race([p.fn((q, o) => open(mine, q, o)), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timed out after 60 s')), 60000); })]); }
    catch (e) { err = e; failed++; }
    clearTimeout(timer); await Promise.all(mine.map(c => c.close().catch(() => {})));
    lines[i] = `${err ? 'FAIL' : ' ok '}  ${p.id}  ${p.name}${err ? `\n        ${String(err.message).split('\n')[0].slice(0, 400)}` : ''}`;
  }
}));
console.log(lines.join('\n')); console.log(`\n${list.length - failed} of ${list.length} probes pass`);
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
