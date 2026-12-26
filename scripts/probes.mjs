// Browser probes of the built app: things that only show with a page, a keyboard and storage around the physics.
// Serves dist/ (or takes BASE_URL) and drives it with Playwright's Chromium. Run after a build: npm run probes
//   ONLY=P0-01,P3-04 npm run probes      a few of them, by how their number starts
//   JOBS=1 npm run probes                one page at a time, on a slow machine (4 otherwise)
//   PART=1/3 npm run probes              every third of them, from the first: the parts can run on machines of their own
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const DIST = process.env.DIST ?? fileURLToPath(new URL('../dist', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
/** The site has moved on: its service worker is another one. */
let newer = false;
const server = createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = join(DIST, p);
  if (!f.startsWith(DIST) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  const b = p === '/sw.js' && newer ? Buffer.concat([readFileSync(f), Buffer.from('\n// newer')]) : readFileSync(f); res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'content-length': b.length }); res.end(b);
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const base = process.env.BASE_URL ?? `http://127.0.0.1:${server.address().port}/`;
// 3D in software where there is no graphics card. Not --use-angle=swiftshader: that draws the chart in it as well, ten times slower
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

/** A page with the app running (`ready: false`: do not wait for it), the card with the goal put away unless `card`, the hints for
 *  somebody new switched off unless `hints`. `store`: what is saved on the device beforehand.
 *  It belongs to the probe that opened it, and closes with it. */
async function open(mine, q = '', { store = {}, gate = false, ready = true, card = false, hints = false, vp = { width: 1280, height: 800 }, touch = false, ua, slow, sw = 'block', fetched } = {}) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: sw, hasTouch: touch, isMobile: touch, userAgent: ua });
  mine.push(ctx);
  await ctx.addInitScript(([s, g, hints]) => {
    if (sessionStorage.getItem('probe')) return;             // once: a reload finds what the app itself left
    sessionStorage.setItem('probe', '1');
    if (!g) localStorage.setItem('azb-gate', '1');
    if (!hints) { localStorage.setItem('azb-hints', '9'); localStorage.setItem('azb-keys-seen', '*'); }
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, [store, gate, hints]);
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  if (fetched) page.on('request', r => fetched.push(r.url().split('/').pop()));
  if (slow) await page.route(slow.what ?? slow, async r => { await (slow.until ?? new Promise(f => setTimeout(f, 1500))); await r.continue().catch(() => {}); });   // 1.5 s, or until the check says so
  await page.goto(base + q);
  if (ready) { await page.waitForFunction(() => globalThis.__azb?.S.rt, null, { timeout: 30000 }); if (!card) await page.evaluate(() => document.getElementById('goal-x').click()); }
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
// alone: one that measures time, or opens the 3D view, run by itself after the rest: the pages share one browser, and where 3D is drawn in software its start stops every page's drawing for up to some seconds
const probe = (id, name, fn, alone = /b-3d/.test(String(fn)), limit = 60) => probes.push({ id, name, fn, alone, limit });      // limit: seconds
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
  await p.click('#b-menu'); await p.click('.tabs [data-tab=settings]'); await p.locator('summary', { hasText: 'Privacy' }).click();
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
const SHIP_IDS = ['becancour', 'lady', 'spirit', 'kvlcc2', 'kvlcc2-ballast', 'kcs', 'panamax', 'ulcv', 'lng', 'ropax', 'cruise-shaft', 'asd-tug', 'vsp-tug', 'rotor-tug', 'hsc-cat', 'psv', 'ahts', 'icebreaker', 'push-convoy', 'frigate', 'superyacht', 'panamax-rotor', 'expedition-yacht', 'tanker-38k', 'tanker-38k-ballast', 'my40', 'my50', 'my90', 'gb42'];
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
  const t = await p.evaluate(() => [...document.querySelectorAll('#ships .row')].filter(r => /Too deep for this place/.test(r.textContent)).map(r => r.querySelector('button').textContent));
  ok(t.some(x => /KVLCC2/i.test(x)), `marked: ${t.join(', ') || 'none'}`);
});

// ---------------------------------------------------------------- P0-05, P0-06, P0-07: the first run, the menu, and who paused her
probe('P0-05', 'the simulator waits behind the first-run card', async open => {
  const p = await open('', { gate: true }); await p.waitForTimeout(1200);
  const a = await state(p); ok(a.t === 0 && a.paused, `t ${a.t}, paused ${a.paused}`);
  await p.uncheck('#gate-paused'); await p.click('#gate-free'); ok(await runs(p), 'and runs once it is answered');
});
probe('P0-06', 'the first menu ever opened shows one tab', async open => {
  const p = await open(); await p.click('#b-menu');
  const n = await p.evaluate(() => [...document.querySelectorAll('#sheet details.sec')].filter(d => d.getClientRects().length).map(d => d.closest('.pane').id.slice(5)));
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
probe('P0-07', 'the menu and the keys shut and opened again at once stay open, and she stays held', async open => {
  const p = await open('?scenario=quai27'); for (const [on, off, is] of [['b-menu', 'b-close', 'sheet'], ['b-help', 'help-x', 'help']]) {
    await p.evaluate(async ([on, off]) => { const c = id => document.getElementById(id).click(); c(on); await new Promise(r => setTimeout(r, 200)); c(off); c(on); }, [on, off]); await p.waitForTimeout(400);
    ok(await p.evaluate(id => document.getElementById(id).open, is) && (await state(p)).paused, `${is} shut again`); await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(!(await state(p)).paused, `${is}: still held`);
  }
});

// ---------------------------------------------------------------- P0-08: aground is a state
probe('P0-08', 'aground: the chip and the UKC cell stay, never negative, and RESTART floats her', async open => {
  const p = await open('?scenario=quai27'); const hud = () => p.evaluate(() => ({ ukc: document.getElementById('r-ukc').textContent, flag: [...document.querySelectorAll('#alerts-shown .flag:not([hidden])')].map(b => b.textContent).join(' | '), restart: !document.getElementById('b-restart')?.hidden }));
  await p.evaluate(() => { const { S } = globalThis.__azb; S.cmd.pods.forEach(q => { q.rpm = 1; q.alpha = -0.3; }); });
  let at = 0; for (; at < 600; at += 20) { await run(p, 20); if ((await state(p)).aground > 0.1) break; }
  ok(at < 600, 'never took the ground');
  await p.waitForFunction(() => !document.getElementById('end').hidden, null, { timeout: 5000 }); await p.evaluate(() => document.getElementById('end-x').click());      // the card that says the same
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

// ---------------------------------------------------------------- Phase 1: what the corrected physics shows on the bridge
const PHONE = { width: 390, height: 844 };
/** Open water, dead calm, at a speed with the levers to suit it. */
const under = (page, kn, rpm) => page.evaluate(([kn, rpm]) => {
  const { S } = globalThis.__azb; S.rt.env.windSpeed = 0; S.rt.env.current = () => [0, 0]; S.rt.state.u = kn * 0.5144;
  S.rt.state.pods.forEach(q => (q.rpm = rpm)); S.cmd.pods.forEach(q => (q.rpm = rpm));
}, [kn, rpm]);
/** The words drawn on this canvas in the next half second, with the room each takes and has [px]. */
const drawn = (page, sel) => page.evaluate(sel => new Promise(done => {
  const c = document.querySelector(sel), g = c.getContext('2d'), was = g.fillText, out = {};
  g.fillText = function (t, x, y) { out[t] = [this.measureText(t).width, c.clientWidth]; was.call(this, t, x, y); };
  const t0 = performance.now(), look = () => setTimeout(() => (Object.keys(out).length || performance.now() - t0 > 8000 ? (delete g.fillText, done(out)) : look()), 500); look();
}), sel);
for (const vp of [PHONE, { width: 1440, height: 900 }]) probe('P1-01', `reverse order: REV BLOCKED, then TAKING RPM OFF, inside the dial (${vp.width} px)`, async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp }); await under(p, 14, 0.7);
  await p.click('#b-pause'); await run(p, 1);
  await p.evaluate(() => globalThis.__azb.S.cmd.pods.forEach(q => (q.rpm = -0.7))); await run(p, 1);
  const a = await drawn(p, '.pod.port canvas'); await run(p, 3.5); const b = await drawn(p, '.pod.port canvas');
  for (const [d, want] of [[a, 'REV BLOCKED'], [b, 'TAKING RPM OFF']]) {
    const mine = Object.keys(d).filter(t => want.includes(t)); ok(mine.join(' ') === want, `drew ${Object.keys(d)}, not ${want}`);
    for (const t of mine) ok(Math.hypot(d[t][0] / 2, 13) < 0.375 * d[t][1],       // the corners of either line, inside the ring
      `${t}: ${d[t][0].toFixed(0)} px of text in a ${d[t][1]} px dial`);
  }
});
probe('P1-03', 'CANCEL LIMITS lifts the load programme and puts it back', async open => {
  const p = await open('?scenario=trials&ship=panamax'), at = () => p.evaluate(() => [!!globalThis.__azb.S.cmd.pods[0].cancelLimits, document.querySelector('[data-a=limits]').getAttribute('aria-pressed')].join());
  await p.click('[data-a=limits]'); await p.waitForTimeout(200); ok(await at() === 'true,true', await at());
  await p.click('[data-a=limits]'); await p.waitForTimeout(200); ok(await at() === 'false,false', await at());
});
probe('P1-05', 'BT INEFFECTIVE at speed, not in harbour', async open => {
  const p = await open('?scenario=trials&ship=spirit'); const tray = () => p.evaluate(() => document.querySelector('.st-az').textContent);
  await under(p, 14, 0.6); await run(p, 5); await p.waitForTimeout(400); ok(/BT INEFFECTIVE/.test(await tray()), 'not said at 14 kn');
  for (const width of [390, 360, 320, 844, 1024]) {
    await p.setViewportSize({ width, height: width === 844 ? 390 : 800 }); await p.waitForTimeout(250);
    const o = await p.evaluate(() => {
      const r = document.createRange(); r.selectNodeContents(document.getElementById('bt-label')); const t = r.getBoundingClientRect();
      return [...document.querySelectorAll('.st-az canvas, .st-az button, .st-az .podread')].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.left < t.right && b.right > t.left && b.top < t.bottom - 1 && b.bottom > t.top + 1; }).map(e => e.id || e.className || e.tagName).concat(t.left < 0 || t.right > innerWidth ? ['the edge'] : []);
    });
    ok(!o.length, `at ${width} px it runs into ${o}`);
  }
  await under(p, 2, 0.05); await run(p, 60); await p.waitForTimeout(400); ok(!/INEFFECTIVE/.test(await tray()), 'still said at 2 kn');
});
probe('P1-06', 'near the critical speed for the depth she says so', async open => {
  const p = await open('?scenario=hsc&ship=spirit');
  await p.click('#b-pause');      // twice her draught under her: near critical at 9 m/s, and well clear of the bottom
  const r = await p.evaluate(() => { const { S } = globalThis.__azb, rt = S.rt; rt.world.depthAt = () => 2 * rt.spec.T; rt.state.u = 9; rt.state.pods.forEach(q => (q.rpm = 1)); S.cmd.pods.forEach(q => (q.rpm = 1)); for (let i = 0; i < 40; i++) rt.step(); return [rt.nearCritical, rt.fnh, !rt.aground]; });
  await p.waitForFunction(() => /critical speed/.test(document.getElementById('legend').textContent), null, { timeout: 5000 }).catch(() => {});
  const t = await p.evaluate(() => document.getElementById('legend').textContent);
  ok(r[0] && r[2] && /Approaching critical speed for this depth: \d+ %/.test(t), `${r}: ${t}`);
});
probe('P1-07', 'the speed chip tells the speed she really makes', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.evaluate(() => { globalThis.__azb.S.speedIdx = 3; });
  const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 }); await p.waitForTimeout(5000);
  const clock = () => p.evaluate(() => [performance.now() / 1000, globalThis.__azb.S.rt.state.t, document.getElementById('b-speed').textContent]);
  const a = await clock(); await p.waitForTimeout(4500); const b = await clock();
  const made = (b[1] - a[1]) / (b[0] - a[0]), chosen = parseFloat(b[2]), says = parseFloat(b[2].split('→')[1] ?? b[2]);
  ok(Math.abs(says - made) < 0.35 * Math.max(made, 1) || (says === chosen && made > 0.75 * chosen), `chip ${b[2]}, really ${made.toFixed(2)}×`);
});
probe('P1-08', 'heel: a gauge beside the pods where there is room, words in the readouts everywhere', async open => {
  for (const [vp, gauge] of [[{ width: 1440, height: 900 }, true], [PHONE, false]]) {
    const p = await open('?scenario=trials&ship=spirit', { vp }); await under(p, 22, 1); await p.click('#b-pause');
    await p.evaluate(() => globalThis.__azb.S.cmd.pods.forEach(q => (q.alpha = 35 * Math.PI / 180))); await run(p, 17); await p.waitForFunction(() => /[1-9]°/.test(document.getElementById('r-heel').textContent), null, { timeout: 5000 }).catch(() => {});
    const r = await p.evaluate(() => ({ deg: globalThis.__azb.S.rt.heel * 180 / Math.PI, said: document.getElementById('r-heel').textContent, shown: !!document.querySelector('#heel-az').getClientRects().length }));
    ok(Math.abs(r.deg) > 4 && r.said === `Heel ${Math.round(Math.abs(r.deg))}° to ${r.deg < 0 ? 'port' : 'starboard'}` && r.shown === gauge, `${vp.width} px: ${JSON.stringify(r)}`);
    if (gauge) { const w = Object.keys(await drawn(p, '#heel-az canvas')).join(' '); ok(w.includes(`${Math.abs(r.deg).toFixed(1)}°`), `gauge drew ${w}`); }
  }
});
probe('P1-08', 'azimuth limit: off at first, holds at speed, CRASH STOP lifts it, RESTART puts it back, saved', async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp: PHONE });
  const at = () => p.evaluate(() => ({ lim: !!globalThis.__azb.S.cmd.azLimit, btn: !document.getElementById('b-crash').hidden, on: document.getElementById('b-crash').getAttribute('aria-pressed') }));
  const is = async (want, when) => { const g = await at(); ok(JSON.stringify(g) === JSON.stringify(want), `${when}: ${JSON.stringify(g)}`); };
  await is({ lim: false, btn: false, on: 'false' }, 'at first');
  await p.evaluate(() => document.getElementById('s-azlim').click()); await is({ lim: true, btn: true, on: 'false' }, 'switched on');
  await under(p, 20, 1); await p.evaluate(() => globalThis.__azb.S.cmd.pods.forEach(q => (q.alpha = 1.2))); await run(p, 12);
  const deg = () => p.evaluate(() => Math.round(globalThis.__azb.S.rt.state.pods[0].alpha * 180 / Math.PI));
  ok(await deg() === 35, `pod at ${await deg()}°`);
  await p.click('#b-crash'); await is({ lim: false, btn: true, on: 'true' }, 'CRASH STOP'); await run(p, 12); ok(await deg() > 60, `freed, pod at ${await deg()}°`);
  await p.evaluate(() => document.getElementById('b-restart').click()); await is({ lim: true, btn: true, on: 'false' }, 'RESTART');
  await p.waitForTimeout(2300); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); await is({ lim: true, btn: true, on: 'false' }, 'after a reload');
});
for (const id of ['my50', 'spirit']) probe('P1-08', `line loads fit in the lines panel on a phone: ${id}`, async open => {
  const p = await open(`?ship=${id}`, { vp: PHONE }); await p.evaluate(() => document.getElementById('b-lines').click());
  await p.click('#b-pause');
  // on top of a bollard, so every line reaches one; then a heavy load on each
  const r = await p.evaluate(() => { const { S } = globalThis.__azb, l = S.rt.lines; [S.rt.state.n, S.rt.state.e] = S.sc.bollards[0]; S.rt.allLines(0, 'pass'); const fast = l.filter(x => x.state === 'fast'); for (const x of fast) { x.T = x.peakT = S.rt.spec.L < 80 ? 4e4 : 7e5; x.L0 = 118; } return fast.length; });
  await p.waitForFunction(() => [...document.querySelectorAll('#lines .lrow .t')].some(e => /\d (kg|t)/.test(e.textContent)), null, { timeout: 10000 }).catch(() => {});
  const t = await p.evaluate(() => [...document.querySelectorAll('#lines .lrow .t')].map(e => ({ s: e.textContent, over: e.scrollWidth - e.clientWidth, out: e.getBoundingClientRect().right - document.getElementById('p-lines').getBoundingClientRect().right })));
  ok(r > 0, 'no line fast'); ok(t.every(x => x.over <= 1 && x.out <= 0), JSON.stringify(t.filter(x => x.over > 1 || x.out > 0)[0]));
  ok(t.some(x => (id === 'my50' ? /\d kg/ : /\d t/).test(x.s)), JSON.stringify(t.map(x => x.s)));
});
for (const id of ['spirit', 'lady']) probe('P1-09', `sea trials table without a NaN: ${id}`, async open => {
  const p = await open(`?scenario=trials&ship=${id}`); await p.click('#b-menu');
  await p.waitForFunction(() => /Steady turning diameter/.test(document.getElementById('trials').textContent), null, { timeout: 60000 });
  const t = await p.evaluate(() => ['trials', 'poster'].map(i => document.getElementById(i).textContent).join(' ')); ok(!/NaN|Infinity|undefined/.test(t), t.match(/.{40}(NaN|Infinity|undefined).{20}/)?.[0]);
});

// ---------------------------------------------------------------- P2-01: who gets the keys
const ui = page => page.evaluate(() => { const { S } = globalThis.__azb; return { pred: S.pred.mode, headUp: S.view.headUp, follow: S.view.follow, view: S.disp.view, cam: S.disp.cam, speed: S.speedIdx, paused: S.paused, lever: S.rt.lever, bt: +S.cmd.bt.toFixed(2), sbt: +(S.cmd.sbt ?? 0).toFixed(2), rpm: S.cmd.pods.map(q => +(q.pitch ?? q.rpm).toFixed(2)), alpha: S.cmd.pods.map(q => +q.alpha.toFixed(2)) }; });
/** Which of these changed. */
const diff = (a, b) => Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).join();
/** Hold a key for a while, or until it has done something (`from`: how things were). */
const hold = async (page, k, ms = 350, from = null) => {
  await page.keyboard.down(k); await page.waitForTimeout(ms);
  for (let i = 0; from && i < 20 && diff(from, await ui(page)) === ''; i++) await page.waitForTimeout(200);
  await page.keyboard.up(k);
};
probe('P2-01', 'Ctrl, Alt and Cmd combinations are left to the browser', async open => {
  const p = await open('?scenario=trials&ship=spirit'), a = await ui(p);
  for (const k of ['Control+p', 'Control+f', 'Alt+v', 'Meta+m', 'Control+x', 'Control+h', 'Meta+[']) await p.keyboard.press(k);
  await p.keyboard.down('Control'); await hold(p, 'w'); await p.keyboard.up('Control');
  ok(diff(a, await ui(p)) === '', `changed ${diff(a, await ui(p))}`);
});
probe('P2-01', 'Space on a focused button presses it, and does not pause; on nothing it pauses, once', async open => {
  const p = await open('?scenario=trials&ship=spirit'), a = await ui(p);
  await p.focus('#b-pred'); await p.keyboard.press(' '); let b = await ui(p); ok(diff(a, b) === 'pred', `button: changed ${diff(a, b)}`);
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.down(' '); await p.keyboard.down(' '); await p.keyboard.down(' '); await p.keyboard.up(' ');
  const c = await ui(p); ok(diff(b, c) === 'paused' && c.paused, `page: changed ${diff(b, c)}`);
  for (const k of [' ', 'Enter']) { const was = await p.getAttribute('#b-hud', 'aria-expanded'); await p.focus('#b-hud'); await p.keyboard.press(k); ok(await p.getAttribute('#b-hud', 'aria-expanded') !== was, `"${k}" on the readouts`); }
  ok((await ui(p)).paused, 'the readouts paused her');
});
probe('P2-01', 'arrows on a focused slider step the slider, not the pods', async open => {
  const p = await open('?scenario=trials&ship=spirit'), a = await ui(p);
  await p.focus('#bt'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); const b = await ui(p);
  ok(diff(a, b) === 'bt' && b.bt > 0, `changed ${diff(a, b)}, thruster ${b.bt}`);
});
probe('P2-01', 'the arrows work every console', async open => {
  for (const [ship, id] of [['spirit', 'pods'], ['ropax', 'pitch and helm'], ['kcs', 'telegraph'], ['asd-tug', 'drives'], ['rotor-tug', 'drives'], ['my50', 'throttles']]) {
    const p = await open(`?scenario=trials&ship=${ship}`); await p.evaluate(() => { const { S } = globalThis.__azb; document.getElementById('b-pause').click(); S.cmd.pods.forEach(q => { q.rpm = 0; if (q.pitch !== undefined) q.pitch = 0; q.alpha = 0; }); });
    const a = await ui(p); await hold(p, 'ArrowUp', 100, a); const b = await ui(p); await hold(p, 'ArrowRight', 100, b); const c = await ui(p); await p.context().close();
    ok(b.rpm.every((x, i) => x > a.rpm[i]), `${ship} ${id}: up, ${a.rpm} to ${b.rpm}`);
    ok(c.alpha.every((x, i) => x !== b.alpha[i]), `${ship} ${id}: right, ${b.alpha} to ${c.alpha}`);
  }
});
probe('P2-01', 'letters still work after a chip was clicked', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.click('#b-pred'); const a = await ui(p);
  await p.keyboard.press('h'); await p.keyboard.press('f'); await p.keyboard.press('m'); await p.keyboard.press(']'); const b = await ui(p);
  ok(diff(a, b) === 'headUp,follow,speed,lever', `changed ${diff(a, b)}`);
});
probe('P2-01', 'a held shortcut works once', async open => {
  const p = await open('?scenario=trials&ship=spirit'), a = await ui(p);
  for (let i = 0; i < 6; i++) await p.keyboard.down('p'); await p.keyboard.up('p');
  ok((await ui(p)).pred === (a.pred + 1) % 3, `predictor ${a.pred} to ${(await ui(p)).pred}`);
});
probe('P2-01', 'behind the menu, the first-run card and PLACE the keys do nothing', async open => {
  const all = async p => { for (const k of ['p', 'h', 'v', 'f', 'x', 'm', ']', ' ']) await p.keyboard.press(k); await hold(p, 'w', 250); await hold(p, 'ArrowUp', 250); };
  for (const [what, store, go] of [['the card', { gate: true }, null], ['the menu', {}, '#b-menu'], ['PLACE', {}, '#b-place']]) {
    const p = await open('?scenario=trials&ship=spirit', store); if (go) await p.click(go);
    await p.evaluate(() => document.activeElement?.blur()); const a = await ui(p); await all(p); ok(diff(a, await ui(p)) === '', `${what}: changed ${diff(a, await ui(p))}`);
  }
  // a key held as the menu opens lets go
  const p = await open('?scenario=trials&ship=spirit'); await p.keyboard.down('w'); await p.waitForTimeout(150); await p.evaluate(() => document.getElementById('b-menu').click()); await p.waitForTimeout(150);
  const a = await ui(p); await p.waitForTimeout(400); ok(diff(a, await ui(p)) === '', 'the held key went on');
});
probe('P2-01', 'typing in the menu types, and Space opens a section there', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.click('#b-menu'); const a = await ui(p);
  await p.click('#menu-q'); await p.keyboard.type('p h v x'); ok(await p.inputValue('#menu-q') === 'p h v x', 'the search box');
  await p.keyboard.press('Escape'); ok(await p.isVisible('#sheet'), 'Esc in a filled search box empties it first');
  await p.click('.tabs [data-tab=settings]'); const sum = p.locator('#pane-settings details.sec > summary').first(), open0 = () => sum.evaluate(e => e.parentElement.open), was = await open0();
  await sum.focus(); await p.keyboard.press(' '); ok(await open0() !== was, 'Space on a section heading');
  ok(diff(a, await ui(p)) === '', `changed ${diff(a, await ui(p))}`);
});
probe('P2-01', 'a console with its own C or F keeps it; Shift gives the camera and follow', async open => {
  const p = await open('?scenario=trials&ship=ropax&view=split'); await p.waitForTimeout(500); const a = await ui(p);
  await hold(p, 'c', 200, a); const b = await ui(p); ok(diff(a, b) === 'sbt', `C: changed ${diff(a, b)}`);
  await p.keyboard.press('Shift+C'); const c = await ui(p); ok(diff(b, c) === 'cam', `Shift+C: changed ${diff(b, c)}`);
  const q = await open('?scenario=trials&ship=rotor-tug'), d = await ui(q); await q.keyboard.press('Shift+F'); ok(diff(d, await ui(q)) === 'follow', `Shift+F: changed ${diff(d, await ui(q))}`);
  const r = await open('?scenario=trials&ship=spirit'), e = await ui(r); await r.keyboard.press('c'); ok(diff(e, await ui(r)) === '', 'C on the chart changed the camera');
});
probe('P2-01', 'single-key shortcuts switched off: letters do nothing, Space, Esc and the arrows do; saved', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.evaluate(() => document.getElementById('s-keys').click()); await p.waitForTimeout(2300); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt);
  const a = await ui(p); for (const k of ['p', 'h', 'f', 'm', ']', 'x']) await p.keyboard.press(k); await hold(p, 'w'); ok(diff(a, await ui(p)) === '', `letters changed ${diff(a, await ui(p))}`);
  await hold(p, 'ArrowUp', 200, a); await p.keyboard.press(' '); ok(diff(a, await ui(p)) === 'paused,rpm', `Space and arrow changed ${diff(a, await ui(p))}`);
});
probe('P2-01', 'Esc closes the topmost: panel, PLACE, menu; the first-run card stays', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.click('#b-anchor'); await p.keyboard.press('Escape'); ok(!await p.isVisible('#p-anchor'), 'panel');
  await p.click('#b-menu'); await p.keyboard.press('Escape'); ok(!await p.isVisible('#sheet'), 'menu');
  const g = await open('', { gate: true }); await g.keyboard.press('Escape'); ok(await g.isVisible('#gate'), 'card');
});

// ---------------------------------------------------------------- P2-02: a finger on the controls
/** One finger: down at a point, through others, and up again. */
const finger = async page => {
  const cdp = await page.context().newCDPSession(page), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  return {
    tap: async (x, y, ms = 40) => { await send('touchStart', [{ x, y }]); await page.waitForTimeout(ms); await send('touchEnd', []); await page.waitForTimeout(60); },
    /** Two taps, sent together: a busy machine cannot put time between them. */
    twice: async (x, y) => { await Promise.all([['touchStart', [{ x, y }]], ['touchEnd', []], ['touchStart', [{ x, y }]], ['touchEnd', []]].map(a => send(...a))); await page.waitForTimeout(60); },
    /** Two fingers either side of (x, y), from r0 to r1 px apart from it, their middle moving by (dx, dy). */
    pinch: async (x, y, r0, r1, dx = 0, dy = 0) => {
      const at = k => { const r = r0 + (r1 - r0) * k; return [{ x: x + dx * k - r, y: y + dy * k, id: 1 }, { x: x + dx * k + r, y: y + dy * k, id: 2 }]; };
      await send('touchStart', at(0).slice(0, 1)); await send('touchStart', at(0)); for (let k = 1; k <= 10; k++) { await send('touchMove', at(k / 10)); await page.waitForTimeout(16); } await send('touchEnd', at(1).slice(0, 1)); await send('touchEnd', []); await page.waitForTimeout(100);
    },
    drag: async (x0, y0, x1, y1) => { await send('touchStart', [{ x: x0, y: y0 }]); for (let k = 1; k <= 8; k++) await send('touchMove', [{ x: x0 + (x1 - x0) * k / 8, y: y0 + (y1 - y0) * k / 8 }]); await send('touchEnd', []); await page.waitForTimeout(60); },
  };
};
const box = (page, sel) => page.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, sel);
for (const vp of [PHONE, { width: 1024, height: 768 }]) probe('P2-02', `a tap on lever, dial or thruster slider changes nothing; a drag from the handle does (${vp.width} px)`, async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp }), f = await finger(p); await p.click('#b-pause'); const a = await ui(p);
  const L = await box(p, '#rpm-0'), A = await box(p, '#dial-0'), T = await box(p, '#bt'), same = async what => ok(diff(a, await ui(p)) === '', `${what}: changed ${diff(a, await ui(p))}`);
  await f.tap(L.x, L.t + 14); await same('tap by the top of the lever'); await p.waitForTimeout(350);
  await f.tap(L.x, L.b - 12); await same('tap by its foot');
  for (const [x, y] of [[A.r - 6, A.y], [A.x, A.b - 6], [A.x, A.y]]) { await f.tap(x, y); await p.waitForTimeout(350); } await same('taps on the dial');
  await f.tap(T.l + 8, T.y); await p.waitForTimeout(350); await f.tap(T.r - 8, T.y); await same('taps on the slider');
  await f.drag(A.x, A.b - 8, A.r - 8, A.y); await same('a drag across the dial off the handle');
  const y = await p.evaluate(() => { const c = document.getElementById('rpm-0'), H = c.clientHeight / 2 - 10; return c.getBoundingClientRect().top + 10 + H - globalThis.__azb.S.cmd.pods[0].rpm * H; });
  await f.drag(L.x, y, L.x, y + 20); const b = await ui(p), H = L.h / 2 - 10; ok(diff(a, b) === 'rpm' && Math.abs(b.rpm[0] - (a.rpm[0] - 20 / H)) < 0.06, `20 px down the lever: ${a.rpm} to ${b.rpm}`);
  const R = (A.w / 2 - 14) * 0.86; await f.drag(A.x, A.y - R, A.x + R, A.y); const c = await ui(p); ok(diff(b, c) === 'alpha' && c.alpha.every(v => Math.abs(v - Math.PI / 2) < 0.03), `the handle a quarter turn: ${c.alpha}`);
  await f.drag(T.x, T.y, T.x + 30, T.y); const d = await ui(p); ok(diff(c, d) === 'bt' && Math.abs(d.bt - Math.min(1, 30 / ((T.w - 30) / 2))) < 0.06, `slider 30 px: ${d.bt}`);
});
probe('P2-02', 'a double tap: rpm 0, azimuth 0, thruster 0', async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp: PHONE }), f = await finger(p); await p.click('#b-pause');
  await p.evaluate(() => { const { S } = globalThis.__azb; S.cmd.pods.forEach(q => { q.rpm = 0.5; q.alpha = 1; }); S.cmd.bt = 0.6; document.getElementById('bt').value = '60'; });
  for (const [sel, what] of [['#rpm-0', 'rpm'], ['#dial-0', 'alpha'], ['#bt', 'bt']]) { const a = await ui(p), r = await box(p, sel); await f.twice(r.x + 4, r.y + 6); const b = await ui(p); ok(diff(a, b) === what && [b[what]].flat().every(v => v === 0), `${sel}: changed ${diff(a, b)} to ${b[what]}`); }
});
probe('P2-02', 'ZERO: held by a finger, a tap only says so; a click works at once; clear of the lever mode', async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp: PHONE }), f = await finger(p), a = await ui(p), z = await box(p, '#b-zero'), m = await box(p, '#b-mode');
  ok(z.t - m.b >= 12 || z.l - m.r >= 12, `${z.t - m.b} px below LINKED`);
  await f.tap(z.x, z.y); ok(diff(a, await ui(p)) === '', 'a tap zeroed'); ok(await says(p, /Hold ZERO/), `toast: ${await toastText(p)}`);
  await f.tap(z.x, z.y, 700); ok((await ui(p)).rpm.every(v => v === 0), `held: rpm ${(await ui(p)).rpm}`);
  const q = await open('?scenario=trials&ship=spirit'); await q.click('#b-zero'); ok((await ui(q)).rpm.every(v => v === 0), 'click');
  const r = await open('?scenario=trials&ship=spirit'); await r.focus('#b-zero'); await r.keyboard.press('Enter'); ok((await ui(r)).rpm.every(v => v === 0), 'Enter');
});
probe('P2-02', 'the mouse still sets lever and dial where it points', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.click('#b-pause'); const L = await box(p, '#rpm-0'), A = await box(p, '#dial-0');
  await p.mouse.click(L.x, L.t + 14); const b = await ui(p); ok(b.rpm[0] > 0.85, `rpm ${b.rpm}`);
  await p.mouse.click(A.r - 10, A.y); const c = await ui(p); ok(Math.abs(c.alpha[0] - Math.PI / 2) < 0.05, `azimuth ${c.alpha}`);
});

// ---------------------------------------------------------------- P2-03: small control fixes
probe('P2-03', 'in JOY the buttons under the pods and beside the thruster are disabled, and come back', async open => {
  const p = await open('?scenario=trials&ship=spirit'), off = () => p.evaluate(() => { const b = [...document.querySelectorAll('.st-az .nb')]; return `${b.filter(x => x.disabled && x.getAttribute('aria-disabled') === 'true').length}/${b.length}`; });
  ok(await off() === '0/10', await off()); await p.keyboard.press('m'); await p.keyboard.press('m'); ok(await off() === '10/10', `JOY: ${await off()}`); await p.keyboard.press('m'); ok(await off() === '0/10', `LINKED: ${await off()}`);
});
probe('P2-03', 'speed: a click up, a right click or long press down; 1× again after a reload', async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp: { width: 1024, height: 768 } }), at = async () => (await ui(p)).speed, r = await box(p, '#b-speed');
  await p.click('#b-speed'); await p.click('#b-speed'); await p.click('#b-speed'); ok(await at() === 3, `up to ${await at()}`);
  await p.click('#b-speed', { button: 'right' }); ok(await at() === 2, `right click: ${await at()}`);
  const f = await finger(p); await f.tap(r.x, r.y, 750); ok(await at() === 1, `long press: ${await at()}`); await f.tap(r.x, r.y); ok(await at() === 2, `tap after it: ${await at()}`);
  await p.waitForTimeout(2300); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(await at() === 0, `after a reload: ${await at()}`);
});
probe('P2-03', 'readouts: heading 000.0, no signed zeros, small plants in kW', async open => {
  const p = await open('?scenario=trials&ship=my50'), t = id => p.evaluate(i => document.getElementById(i).textContent, id);
  await p.evaluate(() => { const { S } = globalThis.__azb; S.rt.sensors.mode = S.sensMode = 'ideal'; S.rt.env.windSpeed = 0; S.rt.env.current = () => [0, 0]; Object.assign(S.rt.state, { psi: -0.0005, u: 0, v: 0, r: 0 }); S.cmd.pods.forEach(q => (q.rpm = 0)); S.rt.state.pods.forEach(q => (q.rpm = 0)); S.rt.step(); document.getElementById('b-pause').click(); });
  await p.waitForTimeout(600); ok(await t('r-hdg') === '000.0', `heading ${await t('r-hdg')}`); ok(await t('r-rot') === '0', `ROT ${await t('r-rot')}`); ok(await t('r-long') === '0.00', `LONG ${await t('r-long')}`);
  ok(/^Power \d+\/\d+ kW|MW/.test(await t('r-pwr')), await t('r-pwr'));
});

// ---------------------------------------------------------------- P3-01: every console on every screen
/** Controls of the tray that are out of the window, or that lie on one another. */
/** Until the console has the size it will keep. */
const settled = page => page.evaluate(async () => { await document.fonts.ready; const t = document.querySelector('.tray'); for (let h = -1, n = 0; n < 10; ) { await new Promise(requestAnimationFrame); const q = t.getBoundingClientRect().height; n = q === h ? n + 1 : 0; h = q; } });
const misfits = page => page.evaluate(() => {
  const seen = [...document.querySelectorAll('.tray button, .tray canvas, .tray input')].filter(e => e.getClientRects().length && !e.closest('.st-more')).map(e => [e.textContent.trim() || e.getAttribute('aria-label') || e.id || e.className, e.getBoundingClientRect()]);
  const out = seen.filter(([, r]) => r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < 0 || r.bottom > innerHeight + 0.5).map(([n]) => `${n} is out of the window`);
  seen.forEach(([a, x], i) => { for (const [b, y] of seen.slice(i + 1)) if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1.5 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1.5) out.push(`${a} lies on ${b}`); });
  const m = document.querySelector('.st-main'); if (m && m.scrollWidth > m.clientWidth + 1) out.push(`${m.scrollWidth - m.clientWidth} px too wide`);
  return out.slice(0, 4).join('; ');
});
const SIZES = [[1440, 900], [1280, 720], [1024, 768], [768, 1024], [390, 844], [375, 667], [320, 568], [852, 393], [734, 343], [568, 320]];
for (const ship of ['kcs', 'ulcv', 'ropax', 'my40', 'my50', 'hsc-cat', 'psv', 'asd-tug', 'vsp-tug', 'icebreaker', 'push-convoy', 'panamax-rotor']) probe('P3-01', `${ship}: the whole console is on every screen, and what is not is behind its button`, async open => {
  const bad = [];
  for (const touch of [false, true]) { const p = await open(`?scenario=trials&ship=${ship}`, { touch }); for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(250);
    const m = await misfits(p); if (m) bad.push(`${width}×${height}${touch ? ' touch' : ''}: ${m}`);
    const w = await p.evaluate(() => { const v = e => e.getClientRects().length > 0, b = document.querySelector('.cb.more'), behind = document.querySelectorAll('.st-more .cell').length; return { ok: behind ? v(b) : !v(b), lost: [...document.querySelectorAll('.st-main .cell:not([hidden])')].filter(c => !v(c)).length }; });
    if (!w.ok || w.lost) bad.push(`${width}×${height}: a cell is hidden with nothing to show it`);
  } }
  ok(!bad.length, bad.join(' | '));
});
probe('P3-01', 'the engine room opens above the levers, and they stay where they are', async open => {
  const p = await open('?scenario=trials&ship=kcs', { vp: PHONE }), at = () => box(p, '.st-main .tel'), a = await at(), b = p.locator('.cb.more');
  ok(await b.getAttribute('aria-expanded') === 'false', 'open from the start'); await b.click(); await p.waitForTimeout(300);
  ok(await b.getAttribute('aria-expanded') === 'true' && /MAIN ENGINE/.test(await p.evaluate(() => document.querySelector('.st-more').innerText)), 'not shown'); const c = await at(); ok(Math.abs(c.t - a.t) < 1 && Math.abs(c.l - a.l) < 1, `telegraph moved ${c.t - a.t} px`);
  await b.click(); ok(!await p.isVisible('.st-more'), 'still open');
});
probe('P3-01', 'telegraph and helm by finger: a tap or a sideways swipe changes no order', async open => {
  const p = await open('?scenario=trials&ship=kcs', { vp: PHONE }), f = await finger(p); await p.click('#b-pause'); const a = await ui(p), T = await box(p, '.tel'), H = await box(p, 'canvas.helm');
  const same = async w => ok(diff(a, await ui(p)) === '', `${w}: changed ${diff(a, await ui(p))}`), knob = await p.evaluate(() => { const c = document.querySelector('.tel'), r = c.getBoundingClientRect(), q = globalThis.__azb.S; const t = q.rt.spec.pods[0].shaft.telegraph, st = [...t.ahead].reverse().concat(0, t.astern.map(v => -v)), k = st.findIndex(v => Math.abs(v - q.cmd.pods[0].rpm) < 1e-6); return [r.left + 26, r.top + 14 + k * (r.height - 28) / (st.length - 1), (r.height - 28) / (st.length - 1)]; });
  await f.tap(T.l + 30, T.t + 20); await same('tap on the telegraph'); await p.waitForTimeout(350); await f.drag(T.l + 10, T.b - 20, T.r, T.b - 20); await same('swipe across its foot'); await f.drag(knob[0], knob[1], knob[0] + 60, knob[1]); await same('swipe across the handle');
  await f.tap(H.l + 20, H.t + 30); await p.waitForTimeout(350); await same('tap on the helm');
  await f.drag(knob[0], knob[1], knob[0], knob[1] - 2 * knob[2]); const b = await ui(p); ok(diff(a, b) === 'rpm' && b.rpm[0] > a.rpm[0], `two orders up: ${a.rpm} to ${b.rpm}`);
  await f.drag(H.x, H.t + 14, H.x + 40, H.t + 24); const c = await ui(p); ok(diff(b, c) === 'alpha' && c.alpha[0] > 0.1, `the wheel to starboard: ${c.alpha}`);
});
probe('P3-01', 'the DP joystick keeps what it is held at, and springs back when let go', async open => {
  const p = await open('?scenario=trials&ship=psv'), J = await box(p, '.jjoy'), joy = () => p.evaluate(() => globalThis.__azb.S.rt.dps.joy.x);
  await p.mouse.move(J.x, J.t + 30); await p.mouse.down(); await p.waitForTimeout(300); const a = await joy(); await p.waitForTimeout(900); const b = await joy(); ok(a > 0.2 && Math.abs(a - b) < 0.01, `held: ${a} to ${b}`);
  await p.mouse.up(); await p.waitForFunction(() => globalThis.__azb.S.rt.dps.joy.x < 0.02, null, { timeout: 15000 });
});

// ---------------------------------------------------------------- P3-02: the first-run card
for (const [width, height] of [[375, 667], [320, 568], [852, 393], [568, 320]]) probe('P3-02', `the heading, the notice and the two ways in can be seen at once (${width}×${height})`, async open => {
  const p = await open('', { vp: { width, height }, gate: true }), r = await p.evaluate(() => { const q = e => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }, n = document.querySelector('#gate-note b').getBoundingClientRect(), go = document.querySelector('.gate-go'); return [q(document.getElementById('gate-h')), q(document.getElementById('gate-easy')) && q(document.getElementById('gate-free')), n.top > 0 && n.bottom < go.getBoundingClientRect().top]; });
  ok(r.every(Boolean), `heading ${r[0]}, buttons ${r[1]}, notice ${r[2]}`);
  await p.evaluate(() => { document.getElementById('gate').scrollTop = 1e4; }); ok(await p.evaluate(() => { const c = document.getElementById('gate-skip').closest('label').getBoundingClientRect(); return c.bottom <= innerHeight && c.top >= document.querySelector('.gate-go').getBoundingClientRect().bottom - 1; }), 'the last line comes into view');
});

// ---------------------------------------------------------------- P3-03: two fingers
const world = (page, x, y) => page.evaluate(([x, y]) => globalThis.__azb.D.fromScr(x, y), [x, y]);
probe('P3-03', 'a pinch keeps the water under the fingers, moves with them, and she is still followed', async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp: PHONE }), f = await finger(p); await p.click('#b-pause'); await p.waitForTimeout(300);
  const zoom = () => p.evaluate(() => globalThis.__azb.S.view.scale), s0 = await zoom(), a = await world(p, 300, 300); await f.pinch(300, 300, 30, 60); await p.waitForTimeout(300);
  const b = await world(p, 300, 300), s1 = await zoom(); ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 5, `moved ${Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(1)} m`); ok(Math.abs(s1 / s0 - 2) < 0.05, `scale ×${s1 / s0}`); ok((await ui(p)).follow, 'no longer followed');
  await f.pinch(200, 300, 50, 50, 40, 60); await p.waitForTimeout(300); const c = await world(p, 200, 300), d = await world(p, 240, 360); ok(Math.hypot(c[0] - d[0], c[1] - d[1]) > 5, 'no two-finger pan');
  const at = await p.evaluate(() => { const { S } = globalThis.__azb; return globalThis.__azb.D.toScr(S.rt.state.n, S.rt.state.e); }); await p.click('#b-pause'); await run(p, 60); await p.waitForTimeout(500);
  const now = await p.evaluate(() => { const { S } = globalThis.__azb; return globalThis.__azb.D.toScr(S.rt.state.n, S.rt.state.e); }); ok(Math.hypot(at[0] - now[0], at[1] - now[1]) < 12, `after a minute under way she is ${Math.hypot(at[0] - now[0], at[1] - now[1]).toFixed(0)} px away`);
});
probe('P3-03', 'the wheel zooms about the cursor; zoomed off the chart she is let go, and FOLLOW brings her back', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.click('#b-pause'); await p.waitForTimeout(300); await p.mouse.move(900, 300); const a = await world(p, 900, 300);
  await p.mouse.wheel(0, -300); await p.waitForTimeout(300); const b = await world(p, 900, 300); ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1, `moved ${Math.hypot(a[0] - b[0], a[1] - b[1])} m`); ok((await ui(p)).follow, 'let go at once');
  for (let i = 0; i < 5; i++) await p.mouse.wheel(0, -500); await p.waitForTimeout(300); ok(!(await ui(p)).follow, 'still followed, off the chart');
  await p.click('#b-follow'); await p.waitForTimeout(300); const d = await p.evaluate(() => { const { S, D } = globalThis.__azb, q = D.toScr(S.rt.state.n, S.rt.state.e), c = D.chartCentre(); return Math.hypot(q[0] - c[0], q[1] - c[1]); }); ok(d < 20, `${d} px off the middle`);
});
probe('P3-03', 'two fingers on the readouts or the tray do not enlarge the page; in the menu they do', async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp: PHONE }), f = await finger(p), z = () => p.evaluate(() => visualViewport.scale);
  await f.pinch(190, 50, 20, 90); ok(await z() === 1, `readouts: ${await z()}`); const t = await box(p, '.tray'); await f.pinch(190, t.b - 20, 20, 90); ok(await z() === 1, `tray: ${await z()}`); const m = await box(p, '.mapbtns'); await f.pinch(190, m.y, 20, 90); ok(await z() === 1, `chips: ${await z()}`);
  await p.click('#b-menu'); await p.waitForTimeout(300); await f.pinch(190, 400, 20, 90); ok(await z() > 1.2, `menu: ${await z()}`);
});
probe('P3-03', 'a swipe over the wind slider scrolls the menu and leaves the wind; a drag along it sets it', async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp: PHONE }), f = await finger(p); await p.click('#b-pause'); await p.click('#b-menu');
  await p.evaluate(() => { const s = document.getElementById('s-ws'); for (const t of document.querySelectorAll('[role=tab]')) { t.click(); s.closest('details').open = true; if (s.getClientRects().length) break; } s.scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(300);
  const st = () => p.evaluate(() => [document.getElementById('s-ws').value, document.getElementById('sheet').scrollTop, globalThis.__azb.S.env.windKn]), a = await st(), r = await box(p, '#s-ws');
  await f.drag(r.l + r.w * 0.8, r.y, r.l + r.w * 0.8 + 3, r.y - 150); await p.waitForTimeout(400); const b = await st(); ok(b[1] > a[1] + 60, `scrolled ${b[1] - a[1]} px`); ok(b[0] === a[0] && b[2] === a[2], `wind ${a[2]} to ${b[2]}`);
  await p.evaluate(() => document.getElementById('s-ws').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); const q = await box(p, '#s-ws'); ok(await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [q.l + 10, q.y]) === 's-ws', `the slider at ${q.y} is under ${await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [q.l + 10, q.y])}`); await f.drag(q.l + 10, q.y, q.l + 120, q.y); ok(+(await st())[0] > 5, `along it: ${await st()}`);
});

// ---------------------------------------------------------------- P3-04: small phones, and phones held sideways
probe('P3-04a', 'the pods: the thruster has a row of its own and no control lies on another, whatever the lever mode', async open => {
  const p = await open('?scenario=trials&ship=spirit'), bad = [];
  for (const mode of ['LINKED', 'INDEP', 'JOY']) {
    ok(await p.textContent('#b-mode') === mode, `not in ${mode}`);
    for (const [width, height] of [...SIZES, [360, 640], [412, 915], [600, 960]]) {
      await p.setViewportSize({ width, height }); await p.waitForTimeout(200); const m = await misfits(p), bt = await box(p, '#bt'), z = `${mode} ${width}×${height}`;
      if (m) bad.push(`${z}: ${m}`); if (bt.w < (width < height ? 120 : 84)) bad.push(`${z}: thruster ${bt.w} px`);
      const cut = await p.evaluate(() => [...document.querySelectorAll('.podread, .ctl .cb')].filter(e => e.getClientRects().length && [e, ...e.children].some(c => c.scrollWidth > c.clientWidth + 1 && c.clientWidth)).map(e => e.textContent).join()); if (cut) bad.push(`${z}: cut off: ${cut}`);
    }
    await p.click('#b-mode');
  }
  ok(!bad.length, bad.join(' | '));
});
probe('P3-04b', 'a phone held sideways: every box of the pods stands on a backing, with the chart between them', async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp: { width: 852, height: 393 } });
  const r = await p.evaluate(() => [...document.querySelectorAll('.st-az > *')].map(e => { const c = getComputedStyle(e); return [c.backgroundColor, parseFloat(c.paddingTop), getComputedStyle(document.querySelector('.tray')).backgroundColor]; }));
  ok(r.length === 3 && r.every(q => !/, 0\)|\/ 0\)|transparent/.test(q[0]) && q[1] >= 6 && q[2] === 'rgba(0, 0, 0, 0)'), JSON.stringify(r));
});

probe('P3-04c', 'a phone held sideways: the panels stand at the right, and MENU and PAUSE can be pressed', async open => {
  const p = await open(), bad = [];
  for (const [width, height] of [[734, 343], [568, 320], [852, 393]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(250);
    for (const b of ['b-anchor', 'b-tugs', 'b-lines']) {
      await p.evaluate(b => document.getElementById(b).click(), b); await p.waitForTimeout(100);
      const r = await p.evaluate(() => { const at = id => { const r = document.getElementById(id).getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id === id; }, e = [...document.querySelectorAll('.panel')].find(e => e.getClientRects().length), q = e.getBoundingClientRect(), hud = document.getElementById('hud').getBoundingClientRect(), L = globalThis.__azb.D.LAY; return { menu: at('b-menu'), pause: at('b-pause'), hud: q.top >= hud.bottom, tray: q.bottom <= L.trayTop, left: q.left / innerWidth, h: q.height }; });
      if (!r.menu || !r.pause || !r.hud || !r.tray || r.left < 0.45 || r.h < 120) bad.push(`${width}×${height} ${b}: ${JSON.stringify(r)}`);
      await p.evaluate(b => document.getElementById(b).click(), b);
    }
  }
  ok(!bad.length, bad.join(' | '));
});

probe('P3-04d', 'chips: MORE holds four of them under 600 px, the end fades, and the camera chip comes into view', async open => {
  const p = await open('', { vp: { width: 375, height: 667 } }), seen = () => p.evaluate(() => ['b-lines', 'b-tugs', 'b-anchor', 'b-place'].filter(i => document.getElementById(i).getClientRects().length).length), cls = () => p.evaluate(() => document.querySelector('.chiprow').className);
  const cover = id => p.evaluate(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id === id; }, id);
  ok(await seen() === 0 && await cover('b-more') && await cover('b-menu') && await cover('b-pause'), 'the row at first'); ok(/fade-r/.test(await cls()) && !/fade-l/.test(await cls()), await cls());
  await p.click('#b-more'); ok(await seen() === 4 && await cover('b-lines') && await cover('b-place'), `${await seen()} behind MORE`); await p.click('#b-anchor'); ok(await seen() === 0 && await p.isVisible('#p-anchor'), 'ANCHOR opens its panel and MORE closes');
  await p.click('#b-more'); await p.mouse.click(187, 300); ok(await seen() === 0, 'a press on the chart closes it');
  await p.focus('#b-more'); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); ok(await p.evaluate(() => document.activeElement.id) === 'b-lines', 'Tab goes on into it'); await p.keyboard.press('Escape'); ok(await seen() === 0 && await p.evaluate(() => document.activeElement.id) === 'b-more', 'Escape closes it');
  await p.evaluate(() => { document.querySelector('.chiprow').scrollLeft = 0; document.getElementById('b-3d').click(); }); await p.waitForFunction(() => globalThis.__azb.v3, null, { timeout: 30000 }); await p.waitForTimeout(400); ok(await cover('b-cam'), 'the camera chip is out of sight');
  await p.waitForFunction(() => { const r = document.querySelector('.chiprow'), at = !/fade-r/.test(r.className); r.scrollLeft = 1e4; return at; }, null, { polling: 100, timeout: 4000 }).catch(() => {}); ok(/fade-l/.test(await cls()) && !/fade-r/.test(await cls()), `at the end: ${await cls()}`);
  await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(250); ok(await seen() === 4 && !await p.isVisible('#b-more') && !/fade/.test(await cls()), `wide: ${await seen()} ${await cls()}`);
  ok(await p.evaluate(() => [...document.querySelectorAll('.mapbtns .mb')].filter(b => b.getClientRects().length).map(b => b.id).join().startsWith('b-menu,b-pause,b-speed,b-rewind,b-restart,b-pred,b-layers,b-view,b-3d,b-cam,b-follow,b-target,') && [...document.querySelectorAll('.mapbtns .mb')].filter(b => b.getClientRects().length).map(b => b.id).join().includes(',b-lines,b-tugs,b-anchor,b-place,')), 'the order on a wide screen');
});

const chartShare = page => page.evaluate(() => { const L = globalThis.__azb.D.LAY; return (L.trayTop - document.getElementById('hud').getBoundingClientRect().bottom) / innerHeight; });
probe('P3-04e', 'the chart has 55 % of a small phone and 60 % of a laptop between the readouts and the console', async open => {
  const p = await open('', { vp: { width: 375, height: 667 } }); await p.waitForTimeout(300); const a = await chartShare(p); ok(a >= 0.55, `375×667: ${(a * 100).toFixed(1)} %`);
  await p.setViewportSize({ width: 1280, height: 720 }); await settled(p); const b = await chartShare(p); ok(b >= 0.6, `1280×720: ${(b * 100).toFixed(1)} %`);
});
probe('P3-04e', 'low window: HDG, SOG, ROT and UKC in one row, uncut; the rest at a press, and still there next time', async open => {
  const p = await open('?scenario=trials&ship=spirit', { vp: { width: 320, height: 568 } }), seen = () => p.evaluate(() => [...document.querySelectorAll('.hud .lab, .hud .env span')].filter(e => e.getClientRects().length && e.textContent).map(e => e.textContent.split(' ')[0]).join());
  ok(await seen() === 'HDG,SOG,ROT,UKC', await seen());
  await p.evaluate(() => { const { S } = globalThis.__azb; S.rt.state.r = -0.0095; S.rt.state.u = 11.8; }); await p.waitForTimeout(400);
  const cut = await p.evaluate(() => { const c = [...document.querySelectorAll('.hud .cell')].filter(e => e.getClientRects().length).map(e => [...e.children].filter(q => q.getClientRects().length).map(q => q.getBoundingClientRect())).map(q => [Math.min(...q.map(r => r.left)), Math.max(...q.map(r => r.right))]), h = document.getElementById('hud').getBoundingClientRect(); return c.some(([l, r], i) => r > h.right || (i && l < c[i - 1][1])) ? JSON.stringify(c) : ''; }); ok(!cut, cut);
  await p.click('#hud'); ok(/ROT.*LONG.*UKC.*Wind/.test(await seen()), `opened: ${await seen()}`);
  await p.waitForTimeout(2300); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); await p.waitForTimeout(300); ok(/Wind/.test(await seen()), `after a reload: ${await seen()}`);
});
// ---------------------------------------------------------------- P8-1: how much the readouts say
const readouts = page => page.evaluate(() => {
  const vis = q => [...document.querySelectorAll(q)].filter(e => e.getClientRects().length && e.textContent), h = document.getElementById('hud').getBoundingClientRect(), hit = [];
  const cells = vis('.hud .cell').map(e => ({ of: e.firstChild.textContent, r: [...e.children].filter(q => q.getClientRects().length && getComputedStyle(q).visibility !== 'hidden').map(q => q.getBoundingClientRect()) })).map(({ of, r }) => ({ of, l: Math.min(...r.map(q => q.left)), t: Math.min(...r.map(q => q.top)), r: Math.max(...r.map(q => q.right)), b: Math.max(...r.map(q => q.bottom)) }));
  for (const [i, a] of cells.entries()) { if (a.r > h.right || a.l < h.left || a.b > h.bottom + 1) hit.push(`${a.of} is cut`); for (const b of cells.slice(i + 1)) if (a.l < b.r && b.l < a.r && a.t < b.b - 3 && b.t < a.b - 3) hit.push(`${a.of} on ${b.of}`); }
  return { names: cells.map(c => c.of).join(), env: vis('.hud .env span').length > 0, tops: Math.max(...cells.map(c => c.t)) - Math.min(...cells.map(c => c.t)), h: h.height, hit: hit.join(', ') };
});
const preset = async (page, k) => { await page.evaluate(k => document.querySelector(`#seg-hud [data-v="${k}"]`).click(), k); await page.waitForTimeout(200); return readouts(page); };
for (const [width, height, all, std] of [[320, 568, 'HDG,SOG,ROT,COG,STW,LONG,UKC', 'HDG,SOG,ROT,UKC'], [390, 844, 'HDG,SOG,ROT,COG,STW,LONG,UKC', 'HDG,SOG,ROT,UKC'], [1280, 720, 'HDG,SOG,ROT,COG,STW,LONG,UKC'], [1920, 1080, 'HDG,SOG,ROT,COG,STW,LONG,UKC']]) probe('P8-1', `Trainee, Standard and Pro each show their readouts, whole and side by side (${width}×${height})`, async open => {
  const p = await open('?scenario=canal&ship=spirit', { vp: { width, height } });
  await p.evaluate(() => { const { S } = globalThis.__azb, s = S.rt.state; s.u = 11.8; s.r = -0.0095; s.psi = 4.79; }); await run(p, 1);
  const a = await preset(p, 'trainee'); ok(a.names === 'Heading,Speed,Turn rate,Under keel' && !a.env && a.tops < 3 && !a.hit, `Trainee: ${JSON.stringify(a)}`);
  const b = await preset(p, 'standard'); ok(b.names === (std ?? all) && !b.env && !b.hit && Math.abs(b.h - a.h) < 2, `Standard: ${JSON.stringify(b)}`);
  if (width < 720 || height === 720) { const c = await chartShare(p); ok(c >= (width < 720 ? 0.5 : 0.6), `the chart has ${(c * 100).toFixed(1)} %`); }
  const c = await preset(p, 'pro'); ok(c.names === all && c.env && !c.hit, `Pro: ${JSON.stringify(c)}`);
});
probe('P8-1', 'the readouts come in Standard; the preset is kept, a press opens and shuts the rest, and the names are explained in each', async open => {
  const p = await open('?scenario=canal&ship=spirit', { vp: { width: 1920, height: 1080 } });
  ok(await p.evaluate(() => globalThis.__azb.S.disp.hud) === 'standard' && !(await readouts(p)).env, 'at first'); await p.click('#hud'); ok((await readouts(p)).env, 'a press opens them'); await p.click('#hud'); ok(!(await readouts(p)).env, 'and shuts them');
  await preset(p, 'trainee'); await p.hover('#r-rot'); await p.waitForSelector('#gloss:not([hidden])'); ok(/^ROT Rate of turn/.test(await p.textContent('#gloss')), await p.textContent('#gloss')); await p.keyboard.press('Escape'); await p.waitForTimeout(700); ok(!await p.isVisible('#gloss'), 'Escape puts it away, though the figure goes on changing'); await p.click('#hud'); const all = await readouts(p); ok(/Course/.test(all.names) && all.env, JSON.stringify(all)); await p.click('#hud');
  await preset(p, 'pro'); await p.waitForTimeout(2300); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); await p.waitForTimeout(300); const r = await readouts(p); ok(r.env && /^HDG/.test(r.names) && await p.getAttribute('#seg-hud [data-v="pro"]', 'aria-pressed') === 'true', `after a reload: ${JSON.stringify(r)}`);
});

// ---------------------------------------------------------------- P8-2: the layers on the chart
const ALL_LAYERS = { ghosts: true, margin: true, swept: true, pivot: true, forces: true, closing: true };
/** What the chart writes in one frame, with the colour of each word. */
const chartWords = page => page.evaluate(() => {
  const { D, tick } = globalThis.__azb, g = CanvasRenderingContext2D.prototype, f = g.fillText, out = [];
  g.fillText = function (s, ...a) { if (this.canvas.id === 'map') out.push([String(s), this.fillStyle]); return f.call(this, s, ...a); };
  tick(100); g.fillText = f; return { out, ok: D.C.ok, amber: D.C['alt-crash'], warn: D.C.warn };
});
probe('P8-2', 'LAYERS: each of the six has its own button, puts its own marks on the chart and takes them off, and is kept', async open => {
  const p = await open('?scenario=quai27&ship=spirit&wind=0@0&current=0@0&capture'); await offBerth(p, 0, 20, 0);
  await p.evaluate(() => { const { S } = globalThis.__azb; S.paused = true; S.rt.state.v = -0.1; S.rt.state.r = 0.004; S.rt.sensors.mode = S.sensMode = 'ideal'; S.rt.step(1e-6); S.view.scale = 1.6; for (const t of S.rt.tugs) { t.order = 0.7; t.F = -t.side * 0.7 * t.Fmax; } }); await ticks(p, 6, 100); await predicted(p); await p.evaluate(() => { globalThis.__azb.S.pred.pending = true; globalThis.__azb.S.pred.lastSend = 1e12; globalThis.__azb.S.pred.margin = Array.from({ length: 400 }, (_, i) => i / 6); });
  await p.click('#b-layers'); ok(await p.getAttribute('#b-layers', 'aria-expanded') === 'true' && await p.locator('#layers button').count() === 6, 'the strip');
  const pressed = () => p.evaluate(() => [...document.querySelectorAll('#layers button')].map(b => +(b.getAttribute('aria-pressed') === 'true')).join('')); ok(await pressed() === '100001', `at first: ${await pressed()}`);
  // the chart round her, away from the lights that flash
  const pic = () => p.evaluate(() => { const { S, D, tick } = globalThis.__azb, c = document.getElementById('map'); for (let i = 0; i < 2; i++) tick(100); const [x, y] = D.toScr(S.rt.state.n, S.rt.state.e), d = c.getContext('2d').getImageData(x - 200, y - 90, 400, 180).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] * 65536 + d[i + 1] * 256 + d[i + 2]) | 0; return h; });
  ok(await pic() === await pic(), 'two frames of the same are not the same');
  for (const k of ['ghosts', 'margin', 'swept', 'pivot', 'forces', 'closing']) {
    const press = () => p.click(`#layers [data-v="${k}"]`), a = await pic(); await press(); const b = await pic(); const word = { ghosts: /^\+\d+ s$/, pivot: /^PIVOT \d/, forces: /^PUSH \d/, closing: / m ▾/ }[k], has = async () => (await chartWords(p)).out.some(w => word?.test(w[0])), wrote = await has(); await press(); ok(a !== b && (word ? k === 'ghosts' || wrote !== await has() : a === await pic()), `${k}: ${a} ${b} ${wrote}`); ok((await p.textContent('#layer-says')).length > 40, `${k}: ${await p.textContent('#layer-says')}`);
  }
  for (const k of ['margin', 'swept', 'pivot', 'forces']) await p.click(`#layers [data-v="${k}"]`); ok(await pressed() === '111111', await pressed());
  const kept = await p.evaluate(() => new Promise(r => setTimeout(() => r(JSON.parse(localStorage.getItem('azb-settings') ?? '{}').layers), 2300))); ok(JSON.stringify(kept) === JSON.stringify(ALL_LAYERS), JSON.stringify(kept));
  const q = await open('?scenario=quai27&ship=spirit', { store: { 'azb-settings': { pred: { mode: 0 }, layers: { ghosts: true } } } }); await q.click('#b-layers'); ok(await q.getAttribute('#layers [data-v="ghosts"]', 'aria-pressed') === 'false', 'with the prediction off there are no ghosts'); await q.click('#layers [data-v="swept"]'); ok(await q.evaluate(() => globalThis.__azb.S.pred.mode) === 1 && await predicted(q), 'the swept path switches the prediction on');
});
probe('P8-2', 'the same orders give the same run with every layer on and with none', async open => {
  const end = async layers => { const p = await open('?scenario=quai27&ship=spirit&wind=25@120&current=1@300&gusts=on&capture', { store: { 'azb-settings': { layers } } }); return p.evaluate(() => { const { S, tick } = globalThis.__azb; S.rt.cmd.pods.forEach((q, i) => { q.rpm = 0.5; q.alpha = i ? 0.3 : -0.2; }); S.rt.cmd.bt = 0.5; for (let i = 0; i < 600; i++) tick(100); const s = S.rt.state; return JSON.stringify([s.t, s.n, s.e, s.psi, s.u, s.v, s.r]); }); };
  const [a, b] = await Promise.all([end(ALL_LAYERS), end({ ghosts: false, margin: false, swept: false, pivot: false, forces: false, closing: false })]); ok(a === b, `${a} ${b}`);
});
probe('P8-2', 'the ghosts stand where she is after 30, 60, 120 and 180 seconds, each with its time, and the swept path covers her all the way', async open => {
  const p = await open('?scenario=trials&ship=spirit&capture'); await p.evaluate(() => { const { S } = globalThis.__azb; S.pred.source = 'ideal'; S.layers.swept = true; S.rt.state.u = 5; S.rt.cmd.pods.forEach(q => { q.rpm = 0.6; q.alpha = 0.35; }); S.rt.state.pods.forEach(q => { q.rpm = 0.6; q.alpha = 0.35; }); S.view.scale = 0.22; S.pred.tracks = []; });
  await ticks(p, 1); await p.evaluate(() => { globalThis.__azb.S.paused = true; }); await p.waitForTimeout(400); await p.evaluate(() => { globalThis.__azb.S.pred.tracks = []; }); await ticks(p, 4, 100); await predicted(p);
  const said = (await chartWords(p)).out.map(w => w[0]).filter(t => /^\+\d+ s$/.test(t)); ok(said.join() === '+30 s,+60 s,+120 s,+180 s', said.join());
  const r = await p.evaluate(() => { const { S, D } = globalThis.__azb, rt = S.rt, t = S.pred.tracks.find(x => x.alt === 'current'), path = D.sweptPath(t), g = document.createElement('canvas').getContext('2d'), out = [], L = 290, B = 32;
    const inside = (x, y, m = 0) => { const s = rt.state, c = Math.cos(s.psi), q = Math.sin(s.psi); return g.isPointInPath(path, s.e + q * x + c * (y + m), s.n + c * x - q * (y + m)); };
    let lost = 0; for (let k = 1; k <= 3600; k++) { rt.step(); if (k % 100) continue; for (const [x, y] of [[0, 0], [L * 0.35, 0], [-L * 0.4, B * 0.4], [-L * 0.4, -B * 0.4]]) if (!inside(x, y)) lost++; if ([600, 1200, 2400, 3600].includes(k)) { const w = t.poses[k / 20]; out.push(+Math.hypot(w.n - rt.state.n, w.e - rt.state.e).toFixed(2)); } }
    return { out, lost, side: inside(0, 200), len: t.poses.length }; });
  ok(r.out.every(d => d < 1) && r.lost === 0 && !r.side && r.len === 181, JSON.stringify(r));
});
probe('P8-2', 'three minutes ahead is drawn, but a contact is called out no sooner than before', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await p.evaluate(() => { const { S } = globalThis.__azb; S.rt.state.t = 20; S.paused = true; S.pred.pending = true; S.pred.lastSend = 1e12; globalThis.put = c => { S.pred.tracks = [{ ...S.pred.tracks[0], alt: 'current', contactT: c, groundT: null, hit: { with: 'pier', vn: 1, e: 1 } }]; }; });
  await p.waitForFunction(() => globalThis.__azb.S.pred.tracks.length || (globalThis.__azb.S.pred.pending = false, globalThis.__azb.S.pred.lastSend = 0, false)); await p.evaluate(() => { const { S } = globalThis.__azb; S.pred.pending = true; S.pred.lastSend = 1e12; });
  const called = async c => { await p.evaluate(c => put(c), c); await p.waitForTimeout(1900); return p.evaluate(() => [...document.querySelectorAll('.flag:not([hidden])')].some(b => /Predicted contact/.test(b.textContent))); };
  ok(!await called(150), 'at 150 s'); ok(await called(50), 'at 50 s');
});
probe('P8-2', 'closing on the quay: green under 0.15 kn, amber to 0.30, red above, with one, two and three marks', async open => {
  const p = await open('?scenario=quai27&ship=spirit&capture'); await p.evaluate(() => { const { S } = globalThis.__azb; S.paused = true; S.sensMode = S.rt.sensors.mode = 'ideal'; S.pred.mode = 0; S.disp.unit = 'kn'; });
  for (const [kn, marks, k] of [[0.1, '▾', 'ok'], [0.2, '▾▾', 'amber'], [0.4, '▾▾▾', 'warn'], [0.05, '▾', 'ok']]) {
    await offBerth(p, 0, 20, 0); await p.evaluate(v => { const { S } = globalThis.__azb, st = S.rt.state, side = S.berth.target.side ?? -1; Object.assign(st, { u: 0, r: 0, v: v * 0.51444 * side }); S.rt.sensors.update?.(st, 0); S.rt.step(1e-6); st.v = v * 0.51444 * side; S.rt.step(1e-6); }, kn); await ticks(p, 3, 100);
    const w = await chartWords(p), hit = w.out.filter(([t]) => / m ▾/.test(t)); ok(hit.length === 2 && hit.every(([t, c]) => new RegExp(` m ${marks} 0\\.\\d+ kn$`).test(t) && c === w[k]), `${kn} kn: ${JSON.stringify(hit)} not ${marks} in ${w[k]}`);
  }
});
probe('P8-2', 'the forces: a tug green, amber and red by her load, and the current pushing the way it sets', async open => {
  const p = await open('?scenario=quai27&ship=spirit&current=1@340&capture', { store: { 'azb-settings': { layers: ALL_LAYERS, pred: { mode: 0 } } } }); await offBerth(p, 0, 60, 0); await p.evaluate(() => { globalThis.__azb.S.paused = true; globalThis.__azb.S.view.scale = 1.6; });
  for (const [f, k] of [[0.3, 'ok'], [0.7, 'amber'], [0.95, 'warn']]) { await p.evaluate(f => { for (const t of globalThis.__azb.S.rt.tugs) { t.order = f; t.F = -t.side * f * t.Fmax; } }, f); await ticks(p, 2, 100); const w = await chartWords(p), hit = w.out.filter(([t]) => /^PUSH/.test(t)); ok(hit.length === 2 && hit.every(([, c]) => c === w[k]), `${f}: ${JSON.stringify(hit)} not ${w[k]}`); }
  const c = await p.evaluate(() => { const { S, D } = globalThis.__azb, s = S.rt.state; Object.assign(s, { u: 0, v: 0, r: 0 }); const f = D.currentPush(), n = f.X * Math.cos(s.psi) - f.Y * Math.sin(s.psi), e = f.X * Math.sin(s.psi) + f.Y * Math.cos(s.psi); return { to: (Math.atan2(e, n) * 180 / Math.PI + 360) % 360, t: Math.hypot(n, e) / 9810 }; }); ok(Math.abs(c.to - 340) < 25 && c.t > 1, JSON.stringify(c));
  const none = await p.evaluate(() => { const { S, D } = globalThis.__azb; S.rt.env.current = () => [0, 0]; return D.currentPush(); }); ok(none === null, 'no current, no arrow');
});
probe('P8-2', 'all five layers together take at most 2.5 ms a frame at PortMiami', async open => {
  const p = await open('?scenario=miami-terminal-v&ship=spirit&wind=25@120&current=1@300&capture', { store: { 'azb-settings': { traffic: 'busy' } } }); await offBerth(p, 0, 20, 0); await p.evaluate(() => { const { S } = globalThis.__azb; S.rt.state.r = 0.004; for (const t of S.rt.tugs) { t.order = 0.7; t.F = -t.side * 0.7 * t.Fmax; } S.rt.cmd.bt = 0.6; }); await ticks(p, 20); await predicted(p);
  const r = await p.evaluate(all => { const { S, D, tick } = globalThis.__azb, c = document.getElementById('map').getContext('2d'); S.paused = true;
    const once = on => { for (const k in all) S.layers[k] = on; const a = performance.now(); tick(100); c.getImageData(0, 0, 1, 1); return performance.now() - a; }, off = [], on = []; for (let i = 0; i < 12; i++) { once(i % 2 === 0); }
    for (let i = 0; i < 80; i++) { off.push(once(false)); on.push(once(true)); } const mid = a => a.sort((x, y) => x - y)[a.length >> 1]; return { off: mid(off), on: mid(on) }; }, ALL_LAYERS); ok(r.on - r.off <= 2.5, `${(r.on - r.off).toFixed(2)} ms: ${r.on.toFixed(2)} with them, ${r.off.toFixed(2)} without`); console.log(`       layers: ${(r.on - r.off).toFixed(2)} ms a frame, painted (${r.on.toFixed(2)} with, ${r.off.toFixed(2)} without)`);
}, true);

// ---------------------------------------------------------------- P8-3: the night dimmer
/** How bright the screen is at a few places, 0 to 255, as it is seen (a dialog and its backdrop included). */
const lights = async (page, at) => { const png = (await page.screenshot()).toString('base64'); return page.evaluate(async ([png, at]) => { const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return at.map(([x, y, w, h]) => { const d = g.getImageData(x, y, w, h).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += (d[k] + d[k + 1] + d[k + 2]) / 3; return s / (d.length / 4); }); }, [png, at]); };
const bright = (page, v) => page.evaluate(v => { const i = document.getElementById('s-bright'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, v);
probe('P8-3', 'the dimmer darkens the chart, the readouts, the console, the menu and the help alike, once each, and takes no press', async open => {
  const p = await open('?scenario=quai27&ship=spirit&capture', { vp: { width: 1280, height: 720 } }); await p.evaluate(() => { globalThis.__azb.S.paused = true; }); await ticks(p, 3, 100); const at = await p.evaluate(() => ['.chiprow', '.hud', '.tray'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + 20, r.y + 4, 400, r.height - 8].map(Math.round); })); at.push([700, 220, 300, 120]);
  const full = await lights(p, at); for (const [v, b] of [[60, 0.6], [20, 0.2], [100, 1]]) { await bright(p, v); const l = await lights(p, at); ok(l.every((x, i) => Math.abs(x - full[i] * b) < 1.5 + full[i] * 0.02), `${v} %: ${l.map((x, i) => (x / full[i]).toFixed(2))}`); }
  const open1 = async (what, go, spot) => { await bright(p, 100); await go(); await p.waitForTimeout(400); const a = await lights(p, spot); await bright(p, 40); const b = await lights(p, spot); ok(b.every((x, i) => Math.abs(x - a[i] * 0.4) < 1.5 + a[i] * 0.03), `${what}: ${b.map((x, i) => (x / a[i]).toFixed(2))}`); };
  await open1('the menu', () => p.click('#b-menu'), [[300, 20, 600, 120], [300, 300, 600, 300]]); await p.keyboard.press('Escape'); await open1('the help, and the chart behind it', () => p.click('#b-help'), [[500, 200, 280, 300], [20, 250, 200, 100], [20, 620, 200, 80]]); await p.keyboard.press('Escape');
  await bright(p, 20); ok(await p.evaluate(() => [[640, 300], [200, 650], [60, 92]].every(([x, y]) => document.elementFromPoint(x, y).id !== 'dim')), 'it is in the way'); await p.click('#b-pred'); await p.click('#b-tugs'); ok(await p.isVisible('#p-tugs'), 'TUGS does not open'); const z = await p.evaluate(() => ({ dim: +getComputedStyle(document.getElementById('dim')).zIndex, tray: +getComputedStyle(document.querySelector('.tray')).zIndex, toast: +getComputedStyle(document.getElementById('toast')).zIndex })); ok(z.dim > z.tray && z.dim > z.toast, JSON.stringify(z));
});
probe('P8-3', 'a ticked box is in the colour of the console, not the browser’s blue, in every palette', async open => {
  for (const palette of ['day', 'dusk', 'night']) { const p = await open('?scenario=quai27&ship=spirit', { store: { 'azb-settings': { disp: { palette } } } }); await p.click('#b-menu'); await p.click('#mt-settings'); const r = await p.evaluate(() => { const i = document.getElementById('s-sound'); i.closest('details').open = true; i.checked = true; i.scrollIntoView({ block: 'center' }); const b = i.getBoundingClientRect(); return [b.x + 1, b.y + 1, b.width - 2, b.height - 2].map(Math.round); }); await p.waitForTimeout(200);
    const c = await p.evaluate(async ([png, [x, y, w, h]]) => { const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(x, y, w, h).data; let r = 0, b = 0; for (let k = 0; k < d.length; k += 4) { r += d[k]; b += d[k + 2]; } return [r, b].map(v => Math.round(v / (d.length / 4))); }, [(await p.screenshot()).toString('base64'), r]); ok(c[0] > c[1] + 40, `${palette}: red ${c[0]}, blue ${c[1]}`); await p.close(); }
});
probe('P8-3', 'the brightness goes from 100 to 20 %, by key too, is kept, and Reset brings it back', async open => {
  const p = await open('?scenario=quai27&ship=spirit', { store: { 'azb-settings': { disp: { bright: 0.5 } } } }); ok(await p.isVisible('#dim') && await p.evaluate(() => getComputedStyle(document.getElementById('dim')).opacity) === '0.5', 'not kept'); await p.click('#b-menu'); await p.click('#mt-settings'); await p.evaluate(() => { for (const id of ['s-bright', 'b-forget']) document.getElementById(id).closest('details').open = true; }); await p.focus('#s-bright');
  ok(await p.textContent('#o-bright') === '50 %', `it says ${await p.textContent('#o-bright')}`); await p.keyboard.press('Home'); ok(await p.textContent('#o-bright') === '20 %' && await p.evaluate(() => globalThis.__azb.S.disp.bright) === 0.2, await p.textContent('#o-bright')); await p.keyboard.press('End'); ok(await p.textContent('#o-bright') === '100 %' && await p.isHidden('#dim'), 'at 100 % there is nothing over the screen'); await p.keyboard.press('Home');
  p.on('dialog', d => d.accept()); await Promise.all([p.waitForNavigation(), p.click('#b-forget')]); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(await p.evaluate(() => globalThis.__azb.S.disp.bright) === 1 && await p.isHidden('#dim'), 'still dark after a reset');
  for (const bad of [0, -3, 'x', null, 9]) { const q = await open('?scenario=quai27&ship=spirit', { store: { 'azb-settings': { disp: { bright: bad } } } }); const b = await q.evaluate(() => globalThis.__azb.S.disp.bright); ok(b >= 0.2 && b <= 1, `${bad} gives ${b}`); await q.close(); }
});

// ---------------------------------------------------------------- P8-4: the scorecard, and the moments behind it
/** Sets her abeam of her berth at Quai 27, drifting on to it, all lines out: some seconds later she is berthed. `off` metres, `v` m/s. */
const drift = (p, off = 6, v = 0.12) => p.evaluate(([off, v]) => { const { S } = globalThis.__azb, t = S.berth.target, q = t.psi * Math.PI / 180, s = S.rt.state, side = S.sc.mooringSide ?? -1; S.rt.env.windSpeed = 0; S.rt.env.current = () => [0, 0]; S.rt.tugs.forEach(x => { x.order = 0; }); S.cmd.pods.forEach(x => (x.rpm = 0)); s.pods.forEach(x => (x.rpm = 0)); S.cmd.bt = 0;
  Object.assign(s, { n: t.n - Math.sin(q) * off * -side, e: t.e + Math.cos(q) * off * -side, psi: q, u: 0, v: v * side, r: 0 }); S.rt.allLines(0, 'pass'); }, [off, v]);
const fast8 = p => p.evaluate(() => { globalThis.__azb.S.speedIdx = 3; });
const berthedCard = p => p.waitForFunction(() => /^Berthed/.test(document.getElementById('end-name').textContent) && !document.getElementById('end').hidden, null, { timeout: 45000 });
const scoreRows = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#end-rows .coach-row2')].map(r => [r.querySelector('.k').textContent, { you: r.querySelector('b').textContent, at: r.querySelector('[data-see]')?.dataset.see }])));
probe('P8-4', 'berthed: the scorecard, See it shows her at the first touch, Back to now brings the card back as it was', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await drift(p); await fast8(p); await berthedCard(p); await stopped(p); ok(!await p.isVisible('#end-rows'), 'open at once'); await p.click('#end-score'); ok(await p.getAttribute('#end-score', 'aria-expanded') === 'true', 'aria');
  const r = await scoreRows(p); ok(/ cm\/s on the fenders (OK|borderline|too fast)$/.test(r['First touch']?.you) && r['Where she lies'] && !r['Where she lies'].at && r['Fender squeeze'] && r['Closing speed on the way in'] && r['Least water under her'] && r.Time && !r.Time.at, JSON.stringify(r)); ok(/^Overall: (OK|borderline|too fast)$/.test(await p.textContent('#end-rows .coach-overall')), 'overall');
  const text = (await card(p)).match(/([\d.]+) m off the mark/)[1], l = r['Where she lies'].you.match(/([\d.]+) m \S+(?: of)? the mark, ([\d.]+) m/); ok(Math.abs(Math.hypot(+l[1], +l[2]) - +text) < 0.12, `${text} and ${r['Where she lies'].you}`);
  const end = await pose(p), see = p.locator('#end-rows [data-see]').first(), at = +await see.getAttribute('data-see'); await see.focus(); await p.keyboard.press('Enter'); await p.waitForSelector('#p-replay:not([hidden])'); const then = await pose(p); ok(Math.abs(then.t - at) <= 0.6, `${then.t} for ${at}`);
  ok(await p.textContent('#rw-what') === `First touch: ${r['First touch'].you.replace(/ (OK|borderline|too fast)$/, '')}`, await p.textContent('#rw-what')); await p.waitForFunction(() => document.getElementById('end').hidden, null, { timeout: 2000 }); await p.click('#rw-now'); await p.waitForFunction(() => !document.getElementById('end').hidden && document.activeElement?.dataset?.see, null, { timeout: 3000 });
  ok(diff(await pose(p), end) === '' && await p.evaluate(() => document.activeElement.dataset.see) === String(at) && JSON.stringify(await scoreRows(p)) === JSON.stringify(r), 'the card is another'); await p.click('#b-rewind'); ok(!await p.isVisible('#rw-what'), 'REWIND by itself speaks of the touch');
});
probe('P8-4', 'gone on from an earlier moment, the scorecard forgets what came after', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await drift(p, 5, 0.3); await fast8(p); await p.waitForFunction(() => globalThis.__azb.S.rt.contactLog[0]?.hits.length, null, { timeout: 45000, polling: 30 }); await p.waitForTimeout(300); await stopped(p);
  await p.click('#b-rewind'); await p.fill('#rw', '-10'); await p.evaluate(() => { globalThis.__azb.S.speedIdx = 0; }); await p.click('#rw-go'); await stopped(p); await p.evaluate(() => { const s = globalThis.__azb.S.rt.state; s.v *= 0.35; }); await p.evaluate(() => { globalThis.__azb.S.speedIdx = 3; }); await stopped(p, false); await berthedCard(p); await p.click('#end-score');
  const r = await scoreRows(p), v = +r['First touch'].you.match(/^(\d+)/)[1]; ok(v < 20, `it still speaks of the first try: ${JSON.stringify(r['First touch'])}`); ok(!r['Hardest touch'] || +r['Hardest touch'].you.match(/^(\d+)/)[1] < 20, JSON.stringify(r['Hardest touch']));
});
probe('P8-4', 'a touch more than three minutes ago can still be looked at', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await drift(p, 3, 0.1); await p.evaluate(() => { globalThis.__azb.S.rt.lines.forEach(l => (l.state = 'stowed')); }); await fast8(p); await p.waitForFunction(() => globalThis.__azb.S.rt.contactLog[0]?.hits.length, null, { timeout: 45000 }); const t = (await pose(p)).t;
  await runBy(p, 215); ok(await p.evaluate(() => document.getElementById('end').hidden), 'a card already'); await drift(p, 0.1, 0); await p.evaluate(() => { globalThis.__azb.S.rt.allLines(0, 'pass'); }); await stopped(p, false); await berthedCard(p); await stopped(p); await p.click('#end-score'); const b = p.locator('#end-rows [data-what^="First touch"]'); ok(await b.count() === 1, JSON.stringify(await scoreRows(p)));
  const now = (await pose(p)).t, at = +await b.getAttribute('data-see'); ok(now - at > 185 && Math.abs(at - t) < 8, `${at}, now ${now}`); await b.click(); const q = await pose(p); ok(Math.abs(q.t - at) <= 0.6, `${q.t} for ${at}`); ok(/^3 min \d+ s back, /.test(await p.textContent('#rw-at')), await p.textContent('#rw-at')); await p.keyboard.press('Escape'); ok(Math.abs((await pose(p)).t - now) < 0.01, 'not back');
});
probe('P8-4', 'aground and struck have a scorecard too; an open one does not go by itself', async open => {
  const p = await open('?scenario=canal'); await p.evaluate(() => { Object.assign(globalThis.__azb.S.rt.state, { n: 600, e: 103, u: 0.5, v: 0.7 }); }); await p.waitForFunction(() => document.getElementById('end-name').textContent === 'Aground', null, { timeout: 15000 }); await p.click('#end-score'); const r = await scoreRows(p); ok(/^at \d\.\d kn aground$/.test(r['Took the ground']?.you), JSON.stringify(r)); ok(await p.textContent('#end-rows .coach-overall') === 'Overall: aground', 'overall');
  const q = await open('?scenario=quai27&ship=spirit'); await q.evaluate(() => { const { S } = globalThis.__azb; S.rt.contactLog.unshift({ t: S.rt.state.t, vn: 0.4, F: 1, hard: true, energy: 5e4, maxDefl: 0, fenders: 0, hits: [{ with: 'quay', t: S.rt.state.t, vn: 0.4 }] }); }); await q.waitForFunction(() => /^Struck/.test(document.getElementById('end-name').textContent)); await q.click('#end-score'); ok(/^40 cm\/s on quay too fast$/.test((await scoreRows(q))['First touch'].you), 'struck');
  await fast8(q); await q.waitForFunction(t => globalThis.__azb.S.rt.state.t > t + 30, (await pose(q)).t, { timeout: 20000 }); ok(await q.isVisible('#end-rows'), 'it went'); await q.click('#end-score'); await q.waitForFunction(() => document.getElementById('end').hidden, null, { timeout: 3000 });
});
probe('P8-4', 'the debrief of an exercise has the same buttons, and comes back after the look', async open => {
  const p = await open('?scenario=quai27&ship=spirit', { store: { 'azb-guide': { on: true, steps: true, seen: ['intro'] } } }); if (!await p.isVisible('#b-coach')) await p.click('#b-more'); await p.click('#b-coach'); await p.click('#ct-drills'); const id = await p.evaluate(() => [...document.querySelectorAll('#coach-body [data-a^="e:"]')].map(b => b.dataset.a).find(a => /berth|land|along/i.test(a)) ?? null); ok(id, 'no exercise that lands'); await p.click(`#coach-body [data-a="${id}"]`); await p.waitForFunction(() => document.querySelector('#coach-btns [data-a="finish"]'), null, { timeout: 20000 }); await p.waitForFunction(() => globalThis.__azb.S.berth.target);
  await p.evaluate(() => { globalThis.__azb.S.cmd.pods.forEach((x, i) => { x.rpm = 0.2; void i; }); }); await p.waitForTimeout(600); await drift(p, 3, 0.1); await fast8(p); await p.waitForFunction(() => /^Debrief/.test(document.querySelector('#coach-tabs [aria-selected="true"]').textContent) && document.querySelector('#coach-body .coach-row2'), null, { timeout: 45000 });
  const see = p.locator('#coach-body [data-see]').first(); ok(await see.count() === 1, await p.textContent('#coach-body')); const at = +await see.getAttribute('data-see'); await see.click(); await p.waitForSelector('#p-replay:not([hidden])'); ok(Math.abs((await pose(p)).t - at) <= 0.6, 'another moment'); await p.click('#rw-x'); await p.waitForFunction(() => !document.getElementById('p-coach').hidden && document.activeElement?.dataset?.see, null, { timeout: 3000 });
});
probe('P8-4', 'at every size the card with its scorecard is clear of the controls, scrolls inside, and keeps its buttons', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await drift(p); await fast8(p); await berthedCard(p); await stopped(p);
  for (const wide of [false, true]) { if (wide) { await p.setViewportSize({ width: 1280, height: 800 }); await p.click('#end-score'); } for (const [width, height] of SIZES) { await p.setViewportSize({ width, height }); let b; const fine = b => b.r[0] >= 0 && b.r[2] <= width && b.r[1] >= 0 && b.over <= 1 && !b.out.length && (!wide || b.rows >= 60) && b.wide <= 1 && !b.cut; for (let k = 0; k < 12; k++) { await p.waitForTimeout(250); b = await p.evaluate(() => { const e = document.getElementById('end'), r = e.getBoundingClientRect(), s = document.getElementById('end-rows'); return { r: [r.left, r.top, r.right, r.bottom].map(Math.round), over: Math.round(r.bottom - globalThis.__azb.D.LAY.trayTop), rows: Math.round(s.getBoundingClientRect().height), wide: s.scrollWidth - s.clientWidth, cut: document.getElementById('end-name').scrollHeight > document.getElementById('end-name').clientHeight + 2, out: [...e.querySelectorAll('.cb')].filter(x => x.getClientRects().length).filter(x => { const q = x.getBoundingClientRect(); return q.right > r.right || q.bottom > r.bottom + 1 || q.left < r.left; }).map(x => x.id) }; }); if (fine(b)) break; } ok(fine(b), `${wide ? 'open' : 'folded'} ${width}×${height}: ${JSON.stringify(b)}`); } }
});
for (const ship of ['spirit', 'kcs', 'my50', 'hsc-cat', 'psv', 'asd-tug', 'vsp-tug']) probe('P3-04e', `${ship}: the console folds down to its orders, and comes back as it was`, async open => {
  const p = await open(`?scenario=trials&ship=${ship}`, { vp: { width: 375, height: 667 } }), f = await finger(p); await settled(p);
  const folds = on => p.waitForFunction(v => document.querySelector('.tray').classList.contains('folded') === v, on, { timeout: 4000 }).then(() => settled(p)).then(() => true, () => false);
  const seen = () => p.evaluate(() => [...document.querySelectorAll('.tray canvas, .tray button, .tray input')].filter(e => e.getClientRects().length && e.id !== 'tray-fold').length), n0 = await seen(), t0 = await box(p, '.tray'), b = await box(p, '#tray-fold');
  await f.drag(b.x, b.y, b.x, b.y + 80); ok(await folds(true), 'a drag down does not fold it'); const t1 = await box(p, '.tray'), say = await p.textContent('#tray-orders'); ok(await seen() === 0 && t1.h <= 46, `${await seen()} controls left, ${t1.h} px high`); ok(/STOP|NEUTRAL|%|MID/.test(say), say);
  await run(p, 5); await p.setViewportSize({ width: 852, height: 393 }); await settled(p); await p.setViewportSize({ width: 375, height: 667 }); await settled(p);
  await f.drag(b.x, t1.y, b.x, t1.y - 80); ok(await folds(false), 'a drag up does not open it'); const t2 = await box(p, '.tray'), m = await misfits(p); ok(await seen() === n0 && Math.abs(t2.h - t0.h) < 2, `${await seen()} of ${n0} controls back, ${t2.h} px high instead of ${t0.h}`); ok(!m, m);
  await f.tap(b.x, b.y - 8); ok(await folds(true), 'a tap does not fold it'); await p.focus('#tray-fold'); await p.keyboard.press('Enter'); ok(await folds(false) && await seen() === n0, 'Enter does not open it');
  const drew = await p.evaluate(() => [...document.querySelectorAll('.tray canvas')].filter(c => c.getClientRects().length && !c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v)).length); ok(!drew, `${drew} dials are blank`);
  ok(!p.errors.length, p.errors.join());
});

for (const [width, height] of [[375, 667], [852, 393], [1280, 720]]) probe('P3-04f', `menu: heading, tabs, search and Close stay while the list scrolls (${width}×${height})`, async open => {
  const p = await open('', { vp: { width, height } }); await p.click('#b-menu');
  await p.evaluate(() => { document.querySelectorAll('.grp').forEach(d => (d.open = true)); document.getElementById('sheet').scrollTop = 900; }); await p.waitForTimeout(200);
  const r = await p.evaluate(() => { const top = id => { const e = typeof id === 'string' ? document.querySelector(id) : id, r = e.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e; }; return { scrolled: document.getElementById('sheet').scrollTop, seen: ['.sheet-top h1', '#b-close', '#menu-q', '.tabs [data-tab=places]'].filter(q => !top(q)), h: document.querySelector('.sheet-top').getBoundingClientRect().height / innerHeight }; });
  ok(r.scrolled > 500 && !r.seen.length, JSON.stringify(r)); ok(r.h < 0.27, `the heading takes ${(r.h * 100).toFixed(0)} % of the window`);
  // a list button that takes the focus from below or above is not hidden under them
  const under = await p.evaluate(() => { const bs = [...document.querySelectorAll('#ships button')].filter(b => b.getClientRects().length), out = []; for (const b of [...bs].reverse()) { b.focus(); const r = b.getBoundingClientRect(); if (r.top < document.querySelector('.sheet-top').getBoundingClientRect().bottom - 1) out.push(b.textContent.slice(0, 20)); } return out; }); ok(!under.length, `under the heading: ${under.join()}`);
  await p.click('.tabs [data-tab=places]'); ok(await p.evaluate(() => document.getElementById('sheet').scrollTop) === 0, 'another tab starts at its top');
  const line = () => p.isVisible('#shipline'); if (width < 480) { ok(!await line(), 'the particulars are folded'); await p.click('#ship-more'); } ok(await line() && /Lpp 260/.test(await p.textContent('#shipline')), 'the particulars');
});

/** Controls in sight whose part that a finger can land on is under 44 px either way; what is scrolled half out does not count. */
const small = (page, within = '#app') => page.evaluate(within => {
  const out = [];
  for (const e of document.querySelectorAll(within + ' :is(button, input, select, summary, a[href], [role=button], .tray canvas)')) {
    const r = e.getBoundingClientRect(), lab = e.closest('label') ?? (e.id ? document.querySelector(`label[for="${e.id}"]`) : null), sc = e.closest('.chiprow, .panel, .sheet')?.getBoundingClientRect(), fade = e.closest('.fade-r') ? 28 : -1, top = e.closest('.sheet') && !e.closest('.sheet-top') ? document.querySelector('.sheet-top').getBoundingClientRect().bottom : sc?.top;
    const q = e.type === 'checkbox' && lab ? lab.getBoundingClientRect() : r;
    if (!e.getClientRects().length || e.matches('canvas:not(.dial, .rpm, .tel, .helm, .lever), .credits p a')          // the sources are links in running text
      || (sc && (r.left < sc.left - 1 || r.right > sc.right - fade || q.top - 5 < top || q.bottom + 5 > sc.bottom))) continue;
    const mine = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || (e.type === 'checkbox' && !!lab?.contains(t))); }, cx = r.x + r.width / 2, cy = r.y + r.height / 2; if (!mine(cx, cy)) continue;
    const go = (dx, dy) => { let k = 0; while (k < 44 && mine(cx + dx * (k + 0.5), cy + dy * (k + 0.5))) k += 0.5; return k; }, w = go(-1, 0) + go(1, 0), h = go(0, -1) + go(0, 1);
    if (w < 43.5 || h < 43.5) out.push(`${e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 20)} ${w}×${h}`);
  }
  return out;
}, within);
probe('P3-04g', 'a touch screen: 44 px for a finger on every control in sight, in the console, the panels and the menu', async open => {
  const bad = [], look = async (p, what) => { const s = await small(p); if (s.length) bad.push(`${what}: ${s.join(', ')}`); };
  for (const [width, height] of [[375, 667], [390, 844], [320, 568], [734, 343], [1024, 768]]) {
    const p = await open('', { vp: { width, height }, touch: true }); await settled(p); ok(await p.evaluate(() => matchMedia('(pointer: coarse)').matches), 'not a touch screen'); await look(p, `${width}×${height}`);
    for (const id of ['b-lines', 'b-tugs', 'b-anchor']) { await p.evaluate(i => document.getElementById(i).click(), id); await p.waitForTimeout(150); const s = await small(p, '.panel'); if (s.length) bad.push(`${width}×${height} ${id}: ${s.join(', ')}`); await p.evaluate(i => document.getElementById(i).click(), id); }
    await p.evaluate(() => document.getElementById('b-menu').click()); await p.waitForTimeout(200); await look(p, `${width}×${height} menu`);
    await p.evaluate(() => { document.querySelector('[role=tab][data-tab=settings]').click(); document.querySelectorAll('#pane-settings details').forEach(d => (d.open = true)); }); for (let y = 0, n = await p.evaluate(() => document.getElementById('sheet').scrollHeight); y < n; y += height * 0.6) { await p.evaluate(y => { document.getElementById('sheet').scrollTop = y; }, y); await look(p, `${width}×${height} settings at ${Math.round(y)}`); }
    await p.context().close();
  }
  ok(!bad.length, bad.slice(0, 5).join(' | '));
});

const shipAt = page => page.evaluate(() => { const { S, D } = globalThis.__azb, [x, y] = D.toScr(S.rt.state.n, S.rt.state.e); return { x, y }; });
for (const [width, height] of [[667, 375], [844, 390], [568, 320], [375, 667], [1280, 720]]) probe('P3-04', `the own ship lies in the part of the chart that can be seen, not under the controls (${width}×${height})`, async open => {
  const p = await open('', { vp: { width, height }, touch: height < 700 }); await settled(p); await p.waitForTimeout(400);
  const s = await shipAt(p), L = await p.evaluate(() => { const { chipsBottom, trayTop } = globalThis.__azb.D.LAY; return { chipsBottom, trayTop }; });
  ok(s.y > L.chipsBottom + 20 && s.y < L.trayTop - 20, `she lies at ${s.y.toFixed(0)}, between ${L.chipsBottom} and ${L.trayTop}`);
});
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
for (const [width, height] of [[375, 667], [844, 390], [568, 320]]) probe('P3-04h', `iPhone: the install hint goes by itself, is not seen over the menu, and × means never again (${width}×${height})`, async open => {
  const p = await open('', { vp: { width, height }, touch: true, ua: IPHONE }), there = () => p.evaluate(() => { const r = document.getElementById('toast').getBoundingClientRect(); return r.width > 0 && !!document.elementFromPoint(r.x + r.width / 2, r.y + 6)?.closest('#toast'); }), said = () => p.evaluate(() => localStorage.getItem('azb-ios-hint'));
  ok(await says(p, /Add to Home Screen/), 'no hint'); const t = await box(p, '#toast'), s = await shipAt(p);
  ok(t.w > 100 && t.t > 0, JSON.stringify(t)); if (width > height) ok(s.x < t.l - 40 || s.x > t.r + 40 || s.y < t.t - 20 || s.y > t.b + 20, `over the ship: ${JSON.stringify([t, s])}`);
  await p.evaluate(() => document.getElementById('b-menu').click()); ok(!await there(), 'over the menu'); await p.evaluate(() => document.getElementById('b-close').click());
  await p.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 9000 }); ok(await said() === null, 'going by itself is not a no');
  await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); await p.evaluate(() => document.getElementById('goal-x').click()); ok(await says(p, /Add to Home Screen/), 'and it is back next time'); await p.click('#toast-x'); ok(!await there() && await said() === '1', '× did not store it');
});
const NOTE = page => page.evaluate(async () => {
  // what the chart's note writes in one frame, and where
  const { D } = globalThis.__azb, g = D.ctx, was = g.fillText, out = []; g.fillText = function (t, x, y) { if (/NOT FOR NAV|DEPTHS m|IALA|^CHART|TIDE/.test(t)) out.push({ t, x, y, w: g.measureText(t).width }); return was.apply(g, arguments); };
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); g.fillText = was; const last = out.findLastIndex(q => /NOT FOR NAV/.test(q.t)), n = out.slice(0, last + 1), first = n.slice(0, -1).findLastIndex(q => /NOT FOR NAV/.test(q.t)); const lines = n.slice(first + 1);
  return { lines, hid: lines.filter(l => [1, l.w / 2, l.w - 1].some(dx => document.elementFromPoint(l.x + dx, l.y - 5)?.id !== 'map')).map(l => l.t), W: D.W };
});
for (const q of ['', '?scenario=ijm-lock-in', '?scenario=trials&ship=kcs', '?scenario=trials&ship=psv']) probe('P3-04i', `“NOT FOR NAVIGATION” is whole on every window, on its own line where the note is broken (${q || 'the first place'})`, async open => {
  const p = await open(q); const bad = [];
  for (const [width, height] of [...SIZES, [360, 740], [280, 653]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(250); const { lines, hid, W } = await NOTE(p), end = lines.at(-1);
    if (!end || hid.length || lines.some(l => l.x < 0 || l.x + l.w > W)) bad.push(`${width}×${height}: ${JSON.stringify({ lines, hid, W })}`);
    else if (lines.length > 1 && end.t !== 'NOT FOR NAVIGATION') bad.push(`${width}×${height}: ends in ${end.t}`);
  }
  ok(!bad.length, bad.join(' | ').slice(0, 700));
});

// ---------------------------------------------------------------- P4: first run, goals and feedback
probe('P4-01', 'the welcome is modal: it has the focus, keeps it, and Esc is no answer the first time', async open => {
  const p = await open('', { gate: true }), at = () => p.evaluate(() => document.activeElement.id);
  ok(await p.evaluate(() => document.getElementById('gate').matches(':modal')), 'not modal'); ok(await at() === 'gate-easy', `focus on ${await at()}`);
  for (let i = 0; i < 9; i++) { await p.keyboard.press('Tab'); ok(await p.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('#gate')), `Tab ${i + 1} leaves it`); }
  for (let i = 0; i < 3; i++) await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(await p.waitForFunction(() => document.getElementById('gate').open, null, { timeout: 5000 }).catch(() => false), 'Esc closed it');
  const n = await p.evaluate(() => [document.getElementById('gate-ships').textContent, document.getElementById('gate-places').textContent, document.querySelectorAll('#ships .grp .row').length, document.querySelectorAll('#scenarios .grp:not([data-key="place:start"]) .row').length]); ok(n[0] === String(n[2]) && n[1] === String(n[3]), `counts: ${n}`);
});
probe('P4-01', 'the easy practice: open water, the 50 ft yacht, paused; it comes back next time, and then Esc closes it', async open => {
  const p = await open('', { gate: true }), there = () => p.evaluate(() => { const { S } = globalThis.__azb; return `${S.sc.id} ${S.rt.spec.id} ${S.paused} ${document.getElementById('gate').open}`; });
  await p.click('#gate-easy'); await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'trials'); await p.waitForTimeout(300); ok(await there() === 'trials my50 true false', await there());
  await p.keyboard.press('Space'); ok(await runs(p), 'Space starts her');
  await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(await p.evaluate(() => document.getElementById('gate').open), 'not there next time');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(!await p.evaluate(() => document.getElementById('gate').open), 'Esc'); ok(await p.evaluate(() => globalThis.__azb.S.paused), 'she waits');
});
probe('P4-01', 'free play opens the place asked for; “Skip this next time” does, and Settings brings the welcome back', async open => {
  const p = await open('?scenario=swing', { gate: true }), shown = () => p.evaluate(() => document.getElementById('gate').open);
  ok(/Swing basin/.test(await p.textContent('#gate-free-at')), 'says where'); await p.uncheck('#gate-paused'); await p.check('#gate-skip'); await p.click('#gate-free');
  ok(await runs(p) && await p.evaluate(() => globalThis.__azb.S.sc.id) === 'swing', 'runs there');
  await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(!await shown(), 'not skipped');
  await p.click('#b-menu'); await p.click('[role=tab][data-tab=settings]'); await p.evaluate(() => { document.getElementById('s-welcome').closest('details').open = true; }); ok(!await p.isChecked('#s-welcome'), 'setting'); await p.check('#s-welcome');
  await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(await shown(), 'back');
});
probe('P4-01', 'easy practice while the first place is still being fetched: it opens, and the late chart does not take over', async open => {
  const p = await open('', { gate: true, ready: false, slow: /\.az[cp]/ }); await p.waitForSelector('#gate[open]'); await p.click('#gate-easy'); await p.waitForFunction(() => globalThis.__azb.S.rt?.spec.id === 'my50'); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => globalThis.__azb.S.sc.id) === 'trials' && !await toastText(p), `${await p.evaluate(() => globalThis.__azb.S.sc.id)} ${await toastText(p)}`); await p.keyboard.press('Space'); ok(await runs(p), 'runs');
});

// ---------------------------------------------------------------- P4-02: what to do here, and where the berth is
/** Where the berth is shown: its mark on the chart, clear of what lies over it, or the arrow at the edge. */
const berthShown = p => p.evaluate(() => {
  const { S, D } = globalThis.__azb, t = S.berth.target, c = document.getElementById('map').getBoundingClientRect(), tray = document.querySelector('.tray').getBoundingClientRect(), chips = document.querySelector('.mapbtns').getBoundingClientRect();
  if (!t) return null;
  if (D.edge) { const { x, y } = D.edge; return { how: 'arrow', x, y, clear: x > 0 && x < c.width && y > chips.bottom && y < tray.top, over: document.elementFromPoint(x, y)?.id }; }
  const [x, y] = D.toScr(t.n, t.e); return { how: 'mark', x, y, clear: x > 0 && x < c.width && y > chips.bottom && y < tray.top };
});
for (const [vp, touch] of [[{ width: 1280, height: 720 }, false], [{ width: 390, height: 844 }, true], [{ width: 734, height: 343 }, true]]) probe('P4-02', `the berth or an arrow to it is on the chart at the start: ${vp.width}×${vp.height}`, async open => {
  for (const id of ['mbm-bowin', 'quai27', 'miami-approach', 'aci-sternto']) {
    const p = await open(`?scenario=${id}`, { vp, touch }); await p.waitForFunction(i => globalThis.__azb.S.sc.id === i && globalThis.__azb.S.berth.target, id); await settled(p);
    const s = await berthShown(p); ok(s?.clear, `${id}: ${JSON.stringify(s)}`); await p.context().close();
  }
});
probe('P4-02', 'the card says what to do and how far; TARGET shows the berth, FOLLOW comes back; the first order puts the card away', async open => {
  const p = await open('?scenario=quai27', { card: true }), card = () => p.isVisible('#goal'), at = () => p.evaluate(() => { const { S } = globalThis.__azb, t = S.berth.target; return Math.hypot(S.view.cN - t.n, S.view.cE - t.e); });
  ok(await card() && /Quai 27/.test(await p.textContent('#goal-name')) && /port side to/.test(await p.textContent('#goal-text')), await p.textContent('#goal'));
  ok(/Quai 27 · main quay: 6\d\d m off, bearing \d{3}°/.test(await p.textContent('#goal-at')), await p.textContent('#goal-at'));
  await p.click('#goal-show'); await p.waitForTimeout(200); ok(await at() < 1, `${await at()} m from it`); ok((await berthShown(p)).how === 'mark', 'no mark');
  await p.click('#b-follow'); await p.waitForTimeout(200); ok(await at() > 300, 'not back on her'); await p.click('#b-target'); await p.waitForTimeout(200); ok(await at() < 1, 'TARGET');
  ok(await card(), 'gone too early'); await p.keyboard.press('w'); ok(!await card(), 'still there after an order');
});
probe('P4-02', 'the iPhone hint waits for the card, and MORE opens over it', async open => {
  const p = await open('', { vp: { width: 390, height: 844 }, touch: true, ua: IPHONE, card: true }); await p.click('#b-pause'); await p.waitForTimeout(2500); ok(await p.isVisible('#goal') && !await toastText(p), await toastText(p));
  const top = () => p.evaluate(() => { const r = document.getElementById('b-place').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id; });
  await p.click('#b-more'); ok(await top() === 'b-place', `PLACE is under ${await top()}`); await p.click('#b-more'); await p.click('#goal-x'); await says(p, /Add to Home Screen/);
});
probe('P4-02', 'held at the start the card has a Start button; it goes by itself after a while under way', async open => {
  const p = await open('?scenario=quai27', { card: true }); await p.keyboard.press('Space'); ok(await p.waitForSelector('#goal-start', { timeout: 5000 }).catch(() => null), 'no Start while paused');
  await p.click('#goal-start'); ok(!await p.isVisible('#goal') && await runs(p), 'Start');
  await p.click('#b-menu'); await p.click('[role=tab][data-tab=places]'); await p.click('#scenarios button:has-text("Swing basin")'); await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'swing');
  ok(await p.isVisible('#goal') && !await p.isVisible('#goal-at') && !await p.isVisible('#b-target'), 'a berth where there is none'); await run(p, 25); await p.waitForTimeout(300); ok(!await p.isVisible('#goal'), 'still there');
});
for (const vp of [{ width: 390, height: 844 }, { width: 375, height: 667 }, { width: 734, height: 343 }, { width: 852, height: 393 }]) probe('P4-02', `the card covers neither her nor the console: ${vp.width}×${vp.height}`, async open => {
  for (const q of ['?scenario=quai27', '?scenario=mbm-bowin']) {
    const p = await open(q, { vp, touch: true, card: true }); await p.click('#b-pause'); await p.waitForFunction(() => globalThis.__azb.S.paused); await p.waitForTimeout(400); const g = await box(p, '#goal'), t = await box(p, '.tray');
    ok(g.b <= t.t + 1, `${q}: card to ${g.b}, console from ${t.t}`); const s = await p.evaluate(() => { const { S, D } = globalThis.__azb, e = S.rt.sensors.out.est; return D.toScr(e.n, e.e); });
    ok(!(s[0] > g.l && s[0] < g.r && s[1] > g.t && s[1] < g.b), `${q}: over her at ${s.map(Math.round)}, card ${JSON.stringify(g)}`); await p.context().close();
  }
});

// ---------------------------------------------------------------- P4-03: a list that says where to start
const inMenu = async (p, tab) => { await p.click('#b-menu'); await p.click(`[role=tab][data-tab=${tab}]`); };
probe('P4-03', 'places and ships are named by their titles; Start here is first and open', async open => {
  const p = await open(); await inMenu(p, 'places'); ok(await p.evaluate(() => { const g = document.querySelector('#scenarios .grp'); return g.open && g.querySelector('summary').textContent === 'Start here' && g.querySelectorAll('.row').length === 3; }), 'Start here');
  for (const tab of ['places', 'ships']) {
    await p.click(`[role=tab][data-tab=${tab}]`); await p.evaluate(() => document.querySelectorAll('.grp').forEach(d => (d.open = true)));
    const n = [...(await p.locator(tab === 'places' ? '#scenarios' : '#ships').ariaSnapshot()).matchAll(/button "([^"]*)"/g)].map(m => m[1].length).sort((a, b) => a - b); ok(n.length > 28 && n[n.length >> 1] < 80 && n.at(-1) < 80, `${tab}: ${n.length} names, median ${n[n.length >> 1]}, longest ${n.at(-1)}`);
  }
});
probe('P4-03', 'Start here opens open water with the small yacht; More shows the brief without opening the place', async open => {
  const p = await open(); await inMenu(p, 'places'); const row = p.locator('[data-key="place:start"] .row').first(); await row.locator('summary').click();
  ok(/crash stop/.test(await row.locator('p').innerText()) && await p.evaluate(() => globalThis.__azb.S.sc.id) === 'miami-terminal-v', 'More'); await row.locator('button').click(); await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'trials');
  ok(await p.evaluate(() => globalThis.__azb.S.rt.spec.id) === 'my50', 'not the yacht');
});
probe('P8-5', 'every ship row has her propulsion, size and displacement, and no power is given as 0.0 MW', async open => {
  const p = await open(); await inMenu(p, 'ships'); const r = await p.evaluate(() => [...document.querySelectorAll('#ships .grp .row')].map(r => ({ t: r.querySelector('button').textContent, line: r.querySelector('span:not(.tags)').textContent, tags: [...r.querySelectorAll('.tags i')].map(i => i.textContent) }))); ok(r.length > 28, `${r.length}`);
  const bad = r.filter(x => !/^LOA [\d.]+ m · B [\d.]+ m · T [\d.]+ m · /.test(x.line) || /(^|[^\d.])0(\.0)? [Mk]W/.test(x.line) || x.tags.length !== 2 || !/^[\d\u00a0]+ t$/.test(x.tags[1])); ok(!bad.length, JSON.stringify(bad.slice(0, 3)));
});
const GROUPS = ['Display & sensors', 'Realism & assists', 'Training & guidance', 'Install & offline', 'Privacy', 'About & languages'];
probe('P8-6', 'the settings stand in six groups, folded at first; each opens on its own controls', async open => {
  const p = await open(); await inMenu(p, 'settings');
  const seen = () => p.evaluate(() => [...document.querySelectorAll('#pane-settings :is(button, input, select)')].filter(e => e.getClientRects().length && e.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })).map(e => e.id || e.closest('[id]').id));
  const g = await p.evaluate(() => [...document.querySelectorAll('#pane-settings > details')].map(d => [d.querySelector('h2').firstChild.textContent.trim(), d.open])); ok(g.map(x => x[0]).join() === GROUPS.join() && g.every(x => !x[1]), JSON.stringify(g)); ok(!(await seen()).length, 'folded');
  const want = { 'Display & sensors': ['seg-detail', 'seg-hud', 's-bright', 'seg-sens', 'seg-steps', 's-sound'], 'Realism & assists': ['s-ws', 'b-berth', 'b-startpick', 'seg-traffic', 'seg-dmg', 's-azlim'], 'Training & guidance': ['g-on', 's-keys', 's-welcome'], 'Install & offline': ['b-areas'], Privacy: ['b-forget'], 'About & languages': [] };
  for (const [name, ids] of Object.entries(want)) { const sum = p.locator('#pane-settings > details > summary', { hasText: name }); await sum.click(); const s = await seen(); ok(ids.every(i => s.includes(i)), `${name}: ${ids.filter(i => !s.includes(i))}`); await sum.click(); }
});
probe('P8-6', 'every link to a reading page leads to one, in the language it names', async open => {
  const p = await open(); const r = await p.evaluate(async () => Promise.all([...document.querySelectorAll('#languages a')].map(async a => { const x = await fetch(a.href), t = x.ok ? await x.text() : ''; return { t: a.textContent, ok: x.ok, lang: a.lang, page: /<html[^>]*lang="([^"]+)"/.exec(t)?.[1] }; })));
  ok(r.length === 14 && r.every(x => x.ok && (!x.lang || x.page.startsWith(x.lang))), JSON.stringify(r)); ok(r.slice(0, 8).map(x => x.lang).join() === 'en,es,hr,fr,it,pt,de,nl', 'languages');
});
probe('P8-6', 'the guide leads to its reference, whichever tab the menu was left on', async open => {
  const p = await open('?scenario=quai27&guide=on,nosteps'); await inMenu(p, 'places'); await p.click('#b-close'); await p.click('#b-coach'); await p.locator('#coach-btns [data-a=ref]').first().click(); await p.waitForTimeout(200);
  const r = await p.evaluate(() => { const b = document.getElementById('sec-guide').getBoundingClientRect(); return { tab: document.getElementById('sheet').dataset.tab, open: document.getElementById('sheet').open, top: Math.round(b.top), h: Math.round(b.height) }; }); ok(r.open && r.tab === 'settings' && r.h > 100 && r.top >= 0 && r.top < 400, JSON.stringify(r));
});
probe('P4-03', 'the search counts ships and places, finds words of the brief, and × clears it', async open => {
  const p = await open(); await inMenu(p, 'places'); await p.fill('#menu-q', 'bascule'); ok(await p.textContent('#menu-n') === '0 ships · 1 place', await p.textContent('#menu-n')); ok(await p.locator('#scenarios .row:visible').count() === 1, 'rows');
  await p.fill('#menu-q', 'tug'); const n = (await p.textContent('#menu-n')).match(/^(\d+) ships · (\d+) places$/); ok(n && +n[2] === await p.locator('#scenarios .row:visible').count(), `${n}`);
  await p.click('#menu-qx'); ok(await p.inputValue('#menu-q') === '' && await p.textContent('#menu-n') === '' && !await p.isVisible('#menu-qx') && await p.evaluate(() => document.activeElement.id) === 'menu-q', 'cleared'); ok(await p.isVisible('[data-key="place:start"]'), 'Start here is back');
});

// ---------------------------------------------------------------- P4-04: how it went
/** Put her somewhere from the berth: metres along (− short) and off (+ to starboard), going ahead at u [m/s]; engines stopped. */
const offBerth = (p, along, off, u, turn = 0) => p.evaluate(([a, o, u, turn]) => { const { S } = globalThis.__azb, t = S.berth.target, s = S.rt.state, q = t.psi * Math.PI / 180, c = Math.cos(q), n = Math.sin(q);
  Object.assign(s, { n: t.n + a * c - o * n, e: t.e + a * n + o * c, psi: q + turn * Math.PI / 180, u, v: 0, r: 0 }); S.cmd.pods.forEach(x => (x.rpm = 0)); s.pods.forEach(x => (x.rpm = 0)); S.rt.env.windSpeed = 0; }, [along, off, u, turn]);
const card = p => p.evaluate(() => (document.getElementById('end').hidden ? null : `${document.getElementById('end-name').textContent} | ${document.getElementById('end-text').textContent}`));
probe('P4-04', 'bow-in to the slip: she runs in and stops at the mark, and the card says so', async open => {
  const p = await open('?scenario=mbm-bowin'); await p.waitForFunction(() => globalThis.__azb.S.berth.target); await offBerth(p, -14, 0.1, 0.6); ok(!await card(p), 'a card before she is there');
  // a hand on the levers: a touch ahead to keep her coming, then astern as she nears the mark
  await p.evaluate(() => { const { S } = globalThis.__azb, t = S.berth.target, q = t.psi * Math.PI / 180, r = S.rt; S.env.gusts = false; for (let i = 0; i < 20 * 90; i++) { const s = r.state, a = (s.n - t.n) * Math.cos(q) + (s.e - t.e) * Math.sin(q), want = Math.max(-0.2, Math.min(0.5, -a * 0.12)), o = Math.max(-0.4, Math.min(0.3, (want - s.u) * 1.5)); S.cmd.pods.forEach(x => (x.rpm = Math.abs(o) < 0.03 ? 0 : o)); r.step(); if (Math.abs(a) < 0.5 && Math.abs(s.u) < 0.05) break; } S.cmd.pods.forEach(x => (x.rpm = 0)); });
  await p.waitForFunction(() => !document.getElementById('end').hidden, null, { timeout: 15000 }); const s = await card(p);
  ok(/^Berthed at Dock A · slip, port side to the finger \| \d\.\d m off the mark, \d° off heading\. (No contact|Touched|First touch)/.test(s), s); ok(await p.isVisible('#end-next') && await p.isVisible('#end-free'), 'buttons');
  await p.click('#end-free'); await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'mbm-practice'); await p.waitForTimeout(400); ok(!await card(p), 'the card came along');
});
probe('P4-04', 'a moored yacht hit at half a metre a second is named, and Restart starts again', async open => {
  const p = await open('?scenario=mbm-bowin'); await p.waitForFunction(() => globalThis.__azb.S.rt.traffic.length);
  await p.evaluate(() => { const { S } = globalThis.__azb, t = S.rt.traffic.map(x => x.st).sort((a, b) => Math.hypot(a.n - S.rt.state.n, a.e - S.rt.state.e) - Math.hypot(b.n - S.rt.state.n, b.e - S.rt.state.e))[0], c = Math.cos(t.psi), n = Math.sin(t.psi), d = 19 /* any nearer and she lies in the quay */; const k = [1, -1].map(k => [t.n + k * d * c, t.e + k * d * n]).sort((a, b) => Math.hypot(a[0] - S.rt.state.n, a[1] - S.rt.state.e) - Math.hypot(b[0] - S.rt.state.n, b[1] - S.rt.state.e))[0] /* the fairway end: the other is in the dock */, to = Math.atan2(t.e - k[1], t.n - k[0]); Object.assign(S.rt.state, { n: k[0], e: k[1], psi: to, u: 0.5, v: 0, r: 0 }); S.cmd.pods.forEach(x => (x.rpm = 0)); S.rt.state.pods.forEach(x => (x.rpm = 0)); });
  await p.waitForFunction(() => /^Struck/.test(document.getElementById('end-name').textContent), null, { timeout: 20000 }); const s = await card(p); ok(/^Struck moored yacht: [345]\d cm\/s/.test(s), s);
  const f = await p.evaluate(() => [...document.querySelectorAll('#alerts-shown .flag:not([hidden])')].map(b => b.textContent).join(' | ')); ok(!/Struck|COLLISION/.test(f), `an alert says it too: ${f}`); await p.click('#end-again'); await p.waitForFunction(() => globalThis.__azb.S.rt.state.t < 3 && !globalThis.__azb.S.rt.contactLog.length); ok(!await card(p), 'still there');
});
probe('P4-04', 'the finger touched gently is “Alongside”, never struck; the touch ahead at her own berth is a landing', async open => {
  const p = await open('?scenario=mbm-bowin'); await p.waitForFunction(() => globalThis.__azb.S.berth.target); await offBerth(p, 0, 0, 0); await p.evaluate(() => { globalThis.__azb.S.rt.state.v = -0.05; });
  await p.waitForFunction(() => globalThis.__azb.S.rt.contactLog.length, null, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(300); const f = await p.evaluate(() => { const l = globalThis.__azb.S.rt.contactLog; return `${document.getElementById('advice').textContent} | ${document.getElementById('end-name').textContent} | ${JSON.stringify(l.map(e => e.hits))}`; });
  ok(/^Alongside (finger pier|quay|pontoon): \d cm\/s/.test(f) && !/struck/i.test(f), f);
  const q = await open('?scenario=quai27'); await offBerth(q, 0, 4, 0); const away = await q.evaluate(() => { const { S } = globalThis.__azb, side = S.sc.mooringSide; S.rt.state.v = side * 0.08; S.rt.tugs.forEach(t => (t.order = 0)); return side; });
  await q.waitForFunction(() => /Landing in|Predicted contact|Landed/.test(document.getElementById('r-flag').textContent), null, { timeout: 15000 }); const g = await q.textContent('#r-flag'); ok(/Landing in \d+ s|Landed/.test(g), `${g} (side ${away})`);
});
probe('P4-04', 'aground: the card, with a way to start again', async open => {
  const p = await open('?scenario=canal'); await p.evaluate(() => { Object.assign(globalThis.__azb.S.rt.state, { n: 600, e: 103, u: 0.5, v: 0.7 }); /* set gently on to the bank: put down in it she capsizes, and is lost */ }); await p.waitForFunction(() => document.getElementById('end-name').textContent === 'Aground', null, { timeout: 15000 });
  const s = await card(p); ok(/^Aground \| She took the ground at \d\.\d kn/.test(s), s); await p.click('#end-again'); await p.waitForFunction(() => !globalThis.__azb.S.rt.aground); await p.waitForTimeout(300); ok(!await card(p), 'still there');
});

// ---------------------------------------------------------------- P4-05: restart and rewind
const pose = p => p.evaluate(() => { const s = globalThis.__azb.S.rt.state; return { t: s.t, n: s.n, e: s.e, psi: s.psi, u: s.u }; });
const stopped = (p, on = true) => p.evaluate(on => { if (globalThis.__azb.S.paused !== on) document.getElementById('b-pause').click(); }, on);
/** Run on by the simulator itself, as fast as it goes, and by its own loop, so that what is on the tape is what the app put there. */
const runBy = async (p, s) => { const t = (await pose(p)).t + s; await p.evaluate(() => { globalThis.__azb.S.speedIdx = 3; }); await p.waitForFunction(t => { const { S } = globalThis.__azb; if (S.rt.state.t < t) return false; S.paused = true; return true; }, t, { timeout: 60000, polling: 10 }); };
probe('P4-05', 'thirty seconds back, the same orders: the same place within half a metre', async open => {
  const p = await open('?scenario=quai27'); await p.evaluate(() => { const { S } = globalThis.__azb; S.cmd.pods.forEach((x, i) => { x.rpm = 0.5; x.alpha = i ? 0.4 : -0.3; }); S.cmd.bt = 0.6; });
  await runBy(p, 45); await p.evaluate(() => { globalThis.at = JSON.stringify(globalThis.__azb.S.cmd); }); const end = await pose(p);
  await p.evaluate(() => { const { S } = globalThis.__azb; S.cmd.pods.forEach(x => (x.rpm = -0.2)); S.cmd.bt = 0; });       // other orders since: those of then come back
  await p.click('#b-rewind'); await p.waitForSelector('#p-replay:not([hidden])'); const back = await pose(p); ok(Math.abs(end.t - 30 - back.t) < 0.6, `${end.t} → ${back.t}`); ok(await p.evaluate(() => JSON.stringify(globalThis.__azb.S.cmd) === globalThis.at), 'orders'); ok(+(await p.inputValue('#bt')) === 60, 'the thruster slider');
  ok(/^30 s back, 00:\d\d$/.test(await p.textContent('#rw-at')), await p.textContent('#rw-at')); await p.click('#rw-go'); ok(!(await state(p)).paused, 'still held'); ok(!await p.isVisible('#p-replay'), 'panel');
  await p.evaluate(t => { const { S } = globalThis.__azb; S.paused = true; while (S.rt.state.t < t - 0.001) S.rt.step(); }, end.t); const again = await pose(p); const d = Math.hypot(again.n - end.n, again.e - end.e); ok(d < 0.5, `${d} m`); ok(Math.abs(again.psi - end.psi) < 1e-3, 'heading');
});
probe('P4-05', 'the slider shows any moment; × and Escape put her back where she was', async open => {
  const p = await open('?scenario=quai27'); await runBy(p, 40); const end = await pose(p); await p.click('#b-rewind'); const min = +(await p.getAttribute('#rw', 'min')); ok(min <= -38 && min >= -46, `reach ${min}`);
  for (const v of [-10, -35, -1]) { await p.fill('#rw', String(v)); const q = await pose(p); ok(Math.abs(q.t - end.t - v) < 0.6, `${v}: ${q.t - end.t}`); } ok(await p.isDisabled('#b-pause'), 'PAUSE'); await p.click('#rw-x'); let q = await pose(p); ok(diff(q, end) === '', diff(q, end)); ok((await state(p)).paused, 'she was stopped');
  await p.click('#b-rewind'); ok((await pose(p)).t < end.t - 20, 'not back'); await p.keyboard.press('Escape'); q = await pose(p); ok(diff(q, end) === '', 'Escape'); await p.click('#b-rewind'); await p.click('#b-lines'); ok(await p.isVisible('#p-lines') && !await p.isVisible('#p-replay'), 'one panel'); q = await pose(p); ok(diff(q, end) === '', 'another panel');
});
probe('P4-05', 'RESTART, the chip and the key: the clock at 0 and the start pose', async open => {
  const p = await open('?scenario=quai27'); await stopped(p); await p.evaluate(() => { const s = globalThis.__azb.S.rt.state; globalThis.p0 = [globalThis.__azb.S.sc.start.n, globalThis.__azb.S.sc.start.e]; void s; });
  const fresh = () => p.waitForFunction(() => { const s = globalThis.__azb.S.rt.state; return s.t < 2 && Math.hypot(s.n - globalThis.p0[0], s.e - globalThis.p0[1]) < 5; }, null, { timeout: 10000 });
  await run(p, 60); await p.click('#b-restart'); await fresh(); await run(p, 20); await p.keyboard.press('r'); await fresh(); await stopped(p); await run(p, 60);
  await p.keyboard.press('r'); await p.waitForTimeout(200); ok((await pose(p)).t > 50, 'a slip of the finger'); ok(/Press R once more/.test(await toastText(p)), await toastText(p)); await p.keyboard.press('r'); await fresh();
});
probe('P4-05', 'R is hers on a console that has it; Shift+R restarts', async open => {
  const p = await open('?scenario=ice'); const own = await p.evaluate(() => globalThis.__azb.S.rt.spec.pods.length); await stopped(p); await run(p, 10); const a = await pose(p); await p.keyboard.press('r'); await p.waitForTimeout(300); const b = await pose(p); if (own > 2) ok(b.t >= a.t, 'restarted'); else ok(b.t < 3, 'did not');
  const q = await open('?scenario=quai27'); await stopped(q); await run(q, 10); await q.keyboard.press('Shift+R'); await q.waitForFunction(() => globalThis.__azb.S.rt.state.t < 3);
});
probe('P4-05', 'every card on trouble offers both ways back; Rewind 30 s takes her off the bank', async open => {
  const p = await open('?scenario=canal'); await runBy(p, 35); await p.evaluate(() => { Object.assign(globalThis.__azb.S.rt.state, { n: 600, e: 112, u: 1 }); globalThis.__azb.S.paused = false; }); await p.waitForFunction(() => document.getElementById('end-name').textContent === 'Aground' && !document.getElementById('end').hidden, null, { timeout: 15000 });
  ok(await p.isVisible('#end-back') && await p.isVisible('#end-again') && !await p.isVisible('#end-next'), 'buttons'); ok(await p.evaluate(() => document.getElementById('b-pause').nextElementSibling.id === 'b-restart'), 'RESTART up front'); await p.click('#end-back');
  await p.waitForFunction(() => !globalThis.__azb.S.rt.aground && document.getElementById('end').hidden, null, { timeout: 5000 }); await p.waitForFunction(() => document.getElementById('b-pause').nextElementSibling.id !== 'b-restart'); ok(/s back/.test(await toastText(p)), 'toast');
});
probe('P4-05', 'at every size the rewind panel is whole and clear of the controls', async open => {
  const p = await open('?scenario=quai27'); await runBy(p, 40); await p.evaluate(() => document.getElementById('b-rewind').click()); await p.waitForSelector('#p-replay:not([hidden])');
  const at = () => p.evaluate(() => { const r = document.getElementById('p-replay').getBoundingClientRect(), t = document.querySelector('.tray').getBoundingClientRect(), g = document.getElementById('rw-go').getBoundingClientRect(); return { r: [r.left, r.top, r.right, r.bottom].map(Math.round), h: document.getElementById('p-replay').hidden, sh: document.getElementById('p-replay').scrollHeight - document.getElementById('p-replay').clientHeight, go: Math.round(g.bottom), top: Math.round(t.top), w: innerWidth, H: innerHeight }; });
  const fine = b => !b.h && b.r[0] >= 0 && b.r[2] <= b.w && b.r[1] >= 0 && b.sh <= 1 && b.go <= b.r[3] + 1;
  for (const [width, height] of SIZES) { await p.setViewportSize({ width, height }); let b; for (let k = 0; k < 12; k++) { await p.waitForTimeout(250); if (fine(b = await at())) break; }
    ok(fine(b), `${width}×${height}: ${JSON.stringify(b)}`); }
});

probe('P4-05', 'the message about a lost ship, with two things to do, is whole at every size', async open => {
  const p = await open('?scenario=quai27'); await p.evaluate(() => { globalThis.__azb.S.rt.damage.lost = 'capsized'; }); await p.waitForFunction(() => !document.getElementById('toast').hidden && !document.getElementById('toast-act2').hidden, null, { timeout: 15000 });
  for (const [width, height] of SIZES) { await p.setViewportSize({ width, height }); let b; for (let k = 0; k < 12; k++) { await p.waitForTimeout(250); b = await p.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(), t = r('toast'); return { out: ['toast-text', 'toast-act', 'toast-act2', 'toast-x'].filter(i => { const q = r(i); return q.left < t.left || q.right > t.right || q.top < t.top || q.bottom > t.bottom; }), on: t.left >= 0 && t.right <= innerWidth && t.top >= 0 && t.bottom <= innerHeight, lines: Math.round(r('toast-text').height / 20), hidden: document.getElementById('toast').hidden }; }); if (!b.out.length && b.on) break; } ok(!b.out.length && b.on && b.lines <= 3 && !b.hidden, `${width}×${height}: ${JSON.stringify(b)}`); }
});

// ---------------------------------------------------------------- P4-06: help inside the simulator
const sheetKeys = p => p.evaluate(() => [...document.querySelectorAll('#help-body h3')].find(h => /^Keys for the/.test(h.textContent)).nextElementSibling.textContent);
probe('P4-06', 'every chip says what it does and its key, to the eye and to the ear alike', async open => {
  for (const q of ['?scenario=quai27', '?scenario=ice', '?scenario=river', '?scenario=trials&ship=my50']) { const p = await open(q); await p.evaluate(() => document.getElementById('b-3d').click()); await p.waitForTimeout(400);
    const bad = await p.evaluate(() => [...document.querySelectorAll('.mapbtns .mb, #b-mode, #b-zero')].filter(b => b.getClientRects().length).filter(b => !b.title || b.title !== b.getAttribute('aria-label') || b.textContent.trim().length > 1 && !b.title.startsWith(b.textContent.trim())).map(b => `${b.id}: ${b.title} | ${b.getAttribute('aria-label')}`)); ok(!bad.length, `${q} ${bad.join('; ')}`); }
  const p = await open(), t = id => p.getAttribute(id, 'title'); ok(await t('#b-pred') === 'PRED: shows where she will be. Cycles off, track, what-if (P)', await t('#b-pred')); await p.click('#b-pred'); ok((await t('#b-pred')).startsWith('PRED+IF: '), 'its word changed'); ok(await p.getAttribute('#b-pred', 'aria-keyshortcuts') === 'P', 'aria-keyshortcuts');
});
probe('P4-06', 'the ? sheet has the keys of the console in use: the yacht’s are not the cruise ship’s', async open => {
  const y = await open('?scenario=trials&ship=my50'), s = await open('?scenario=trials&ship=spirit'); await y.keyboard.press('?'); await s.click('#b-help'); const a = await sheetKeys(y), b = await sheetKeys(s); ok(a !== b && /Throttles/.test(a) && /Port pod/.test(b), `${a} | ${b}`);
  const t = (await pose(y)).t; await y.waitForTimeout(600); ok((await pose(y)).t === t, 'she runs on behind it'); await y.keyboard.press('x'); ok(await y.evaluate(() => document.getElementById('help').open), 'a key went through'); await y.keyboard.press('Escape'); ok(!await y.evaluate(() => document.getElementById('help').open), 'Esc'); await y.waitForFunction(() => !globalThis.__azb.S.paused, null, { timeout: 3000 });
  await s.click('#help-x'); ok(await s.evaluate(() => document.activeElement.id === 'b-help'), 'the focus went back'); await s.click('#b-help'); await s.mouse.click(5, 5); ok(!await s.evaluate(() => document.getElementById('help').open), 'a click beside it');
});
probe('P4-06', 'the sheet lists every key a console answers to, and no other', async open => {
  for (const q of ['trials&ship=my50', 'trials&ship=spirit', 'ice', 'escort', 'dp', 'trials&ship=hsc', 'trials&ship=kcs', 'trials&ship=rotor-tug']) { const p = await open(`?scenario=${q}`); await p.evaluate(() => { globalThis.__azb.S.paused = true; }); await p.click('#b-help'); const said = await p.evaluate(() => [...[...document.querySelectorAll('#help-body h3')].find(h => /^Keys for the/.test(h.textContent)).nextElementSibling.querySelectorAll('kbd')].map(k => k.textContent)); await p.keyboard.press('Escape');
    ok(said.length > 5, `${q}: ${said}`); const kinds = new Set(said); ok(kinds.size === said.length, `${q}: twice ${said}`);
    if (await p.evaluate(() => !document.getElementById('st-gen').hidden)) for (const k of 'abcdefghijklmnopqrstuvwxyz123') { const took = await p.evaluate(k => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); if (/[pvhf]/.test(k)) return null; document.body.dispatchEvent(e); dispatchEvent(new KeyboardEvent('keyup', { key: k })); return e.defaultPrevented; }, k); if (took !== null && (!/[crm]/.test(k) || !took)) ok(took === kinds.has(k.toUpperCase()), `${q}: ${k} ${took}`); } }
});
probe('P4-06', 'a console new to the player says its keys once; the three hints come one at a time, and never again', async open => {
  const p = await open('?scenario=trials&ship=my50', { hints: true }); await p.waitForFunction(() => /^Keys for this ship: W S throttles ahead, astern/.test(document.getElementById('toast-text').textContent), null, { timeout: 15000 }); await p.click('#toast-act'); ok(await p.evaluate(() => document.getElementById('help').open), 'ALL KEYS'); await p.keyboard.press('Escape');
  await run(p, 50); await p.waitForFunction(() => /^The outlines ahead/.test(document.getElementById('toast-text').textContent) && !document.getElementById('toast').hidden, null, { timeout: 15000 }); ok(await p.evaluate(() => document.getElementById('b-pred').classList.contains('hinted')), 'PRED pointed at'); await p.evaluate(() => { document.getElementById('toast').hidden = true; });
  await p.waitForFunction(() => /^MENU has more/.test(document.getElementById('toast-text').textContent), null, { timeout: 15000 }); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); await run(p, 60); await p.waitForTimeout(3500); ok(!await p.isVisible('#toast'), await toastText(p));
  const q = await open('?scenario=trials&ship=my50', { hints: true, touch: true, vp: PHONE }); await q.waitForFunction(() => /^Drag a lever/.test(document.getElementById('toast-text').textContent), null, { timeout: 15000 }); await q.click('#toast-x'); await run(q, 60); await q.waitForTimeout(3000); ok(!await q.isVisible('#toast'), 'closed by its ×, and still another came');
});
probe('P4-06', 'a readout says what it is: at the mouse, and under a finger held on it', async open => {
  const p = await open(); await p.hover('#r-long'); await p.waitForSelector('#gloss:not([hidden])'); ok(/^LONG Fore-and-aft speed, in m\/s/.test(await p.textContent('#gloss')), await p.textContent('#gloss')); await p.keyboard.press('Escape'); ok(!await p.isVisible('#gloss'), 'Esc');
  const q = await open('', { touch: true, vp: PHONE }), f = await finger(q), b = await q.locator('#r-rot').boundingBox(), was = await q.getAttribute('#b-hud', 'aria-expanded'); await f.tap(b.x + 8, b.y + 8, 700); await q.waitForSelector('#gloss:not([hidden])'); ok(/^ROT Rate of turn/.test(await q.textContent('#gloss')), 'ROT'); ok(await q.getAttribute('#b-hud', 'aria-expanded') === was, 'the hold opened the readouts');
  const tapped = () => q.waitForFunction(was => document.getElementById('b-hud').getAttribute('aria-expanded') !== was && document.getElementById('gloss').hidden, was, { timeout: 1500 }).then(() => true, () => false);
  let ok1 = false; for (let i = 0; i < 4 && !ok1; i++) { await f.tap(b.x + 8, b.y + 8, 0); ok1 = await tapped(); }      // on a busy machine a tap can last as long as a hold: again
  ok(ok1, 'a tap');
});

// ---------------------------------------------------------------- P4-07: a ship that suits the place
/** Pick a ship in the menu by her name. */
const pickShip = async (p, name) => { await p.click('#b-menu'); await p.click('.tabs [data-tab=ships]'); await p.fill('#menu-q', name); await p.locator('#ships .row > button', { hasText: name }).last().click(); };
probe('P4-07', 'Motor yacht 40 ft at Terminal V: the offer; taken, a marina opens; Stay here keeps the place and says so', async open => {
  const p = await open('?scenario=miami-terminal-v'); await pickShip(p, 'Motor yacht 40 ft'); await p.waitForSelector('#suit[open]'); ok(/small for this place$/.test(await p.textContent('#suit-h')) && /^Try /.test(await p.textContent('#suit-go')), await p.textContent('#suit'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(await p.evaluate(() => globalThis.__azb.S.rt.spec.id) === 'spirit' && await p.isVisible('#sheet'), 'Esc changes nothing');
  await p.locator('#ships .row > button', { hasText: 'Motor yacht 40 ft' }).last().click(); await p.click('#suit-go'); await p.waitForFunction(() => globalThis.__azb.S.sc.id.startsWith('mbm-') && globalThis.__azb.S.rt.spec.id === 'my40' && document.getElementById('sheet').hidden, null, { timeout: 20000 });
  const q = await open('?scenario=miami-terminal-v'); await pickShip(q, 'Motor yacht 40 ft'); await q.click('#suit-stay'); await q.waitForFunction(() => globalThis.__azb.S.rt.spec.id === 'my40' && document.getElementById('sheet').hidden); await q.waitForFunction(() => /^This place was written for the /.test(document.getElementById('toast-text').textContent), null, { timeout: 5000 });
  const r = await q.evaluate(() => { const { S } = globalThis.__azb; return { sc: S.sc.id, u: S.rt.state.u, tugs: S.rt.tugs.length, chip: document.getElementById('b-tugs').hidden }; }); ok(r.sc === 'miami-terminal-v' && r.u < 0.3 && !r.tugs && r.chip, JSON.stringify(r));
});
probe('P4-07', 'a ship of the right size is not asked about; a place picked with the wrong ship offers its own', async open => {
  const p = await open('?scenario=quai27'); ok(await p.isVisible('#b-tugs'), 'TUGS for a big ship'); await pickShip(p, '3600 TEU'); await p.waitForFunction(() => globalThis.__azb.S.rt.spec.id === 'kcs' && document.getElementById('sheet').hidden); ok(!await p.evaluate(() => document.getElementById('suit').open), 'asked');
  const q = await open('?scenario=trials&ship=my50'); await q.click('#b-menu'); await q.click('.tabs [data-tab=places]'); await q.fill('#menu-q', 'Dredged channel'); await q.locator('#scenarios .row:not([hidden]) > button', { hasText: 'Dredged channel' }).last().click(); await q.waitForFunction(() => document.getElementById('toast-act').textContent === 'Take her' && !document.getElementById('toast').hidden, null, { timeout: 8000 });
  await q.click('#toast-act'); await q.waitForFunction(() => globalThis.__azb.S.sc.id === 'canal' && globalThis.__azb.S.rt.spec.id === 'spirit');
});

// ---------------------------------------------------------------- P4-08: the address, the last place, a link to share
const where = p => p.evaluate(() => { const { S } = globalThis.__azb; return `${S.sc.id} ${S.rt.spec.id} ${S.speedIdx}`; });
const goTo = async (p, name) => { await p.click('#b-menu'); await p.click('.tabs [data-tab=places]'); await p.fill('#menu-q', name); await p.locator('#scenarios .row:not([hidden]) > button', { hasText: name }).last().click(); await p.waitForFunction(() => document.getElementById('sheet').hidden); };
probe('P4-08', 'a place and a ship picked, then a reload: the same place and ship, at 1×, heading up as it was', async open => {
  const p = await open(); await goTo(p, 'Dredged channel'); await pickShip(p, 'Cruise ship 278 m'); await p.waitForFunction(() => globalThis.__azb.S.rt.spec.id === 'lady' && document.getElementById('sheet').hidden); await p.click('#b-speed'); await p.click('#b-speed'); await p.keyboard.press('h');
  ok(await where(p) === 'canal lady 2', await where(p)); ok(new URL(p.url()).search === '?scenario=canal&ship=lady', p.url()); await p.waitForFunction(() => JSON.parse(localStorage.getItem('azb-settings') ?? '{}').headUp === true, null, { timeout: 6000 });
  await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(await where(p) === 'canal lady 0' && await p.textContent('#b-view') === 'HEAD-UP', `${await where(p)} ${await p.textContent('#b-view')}`);
  await p.goto(new URL('./', p.url()).href); await p.waitForFunction(() => document.getElementById('toast-act').textContent === 'Start fresh' && !document.getElementById('toast').hidden, null, { timeout: 15000 }); ok(await where(p) === 'canal lady 0', `opened again: ${await where(p)}`); ok(/^Back at Dredged channel/.test(await toastText(p)), await toastText(p));
  await p.click('#toast-act'); await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'miami-terminal-v' && globalThis.__azb.S.rt.spec.id === 'spirit', null, { timeout: 20000 });
});
probe('P4-08', 'Dredged channel and then Panamax, which is too deep for it: a reload comes back to where the app took her', async open => {
  const p = await open(); await goTo(p, 'Dredged channel'); await pickShip(p, 'Panamax bulk carrier'); await p.waitForFunction(() => globalThis.__azb.S.rt.spec.id === 'panamax' && document.getElementById('sheet').hidden); const there = await where(p); ok(there === 'trials panamax 0' && await says(p, /needs 14.45 m/), there); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(await where(p) === there, await where(p));
  const q = await open('?scenario=canal&ship=panamax&view=split'); ok(await where(q) === 'canal spirit 0' && new URL(q.url()).search === '?scenario=canal&ship=spirit&view=split', `${await where(q)} ${q.url()}`);
});
probe('P4-08', 'the welcome offers to resume, or to start fresh; somebody new sees neither', async open => {
  const n = await open('', { gate: true }); ok(!await n.isVisible('#gate-fresh') && /^Free play/.test(await n.textContent('#gate-free')), 'new'); const last = { 'azb-last': { scenario: 'canal', ship: 'lady' }, 'azb-met': '1' };
  const p = await open('', { gate: true, store: last }); ok(/^ResumeDredged channel.*, Cruise ship 278 m · twin Azipod$/.test(await p.textContent('#gate-free')) && await p.evaluate(() => document.activeElement.id) === 'gate-free', await p.textContent('#gate-free')); await p.click('#gate-free'); ok(await where(p) === 'canal lady 0', await where(p));
  const q = await open('', { gate: true, store: last }); await q.click('#gate-fresh'); await q.waitForFunction(() => globalThis.__azb.S.sc.id === 'miami-terminal-v' && globalThis.__azb.S.rt.spec.id === 'spirit' && !document.getElementById('gate').open, null, { timeout: 20000 });
  const b = await open('', { store: { 'azb-last': '{"scenario":"atlantis","ship":7}' } }); ok(await where(b) === 'miami-terminal-v spirit 0', `nonsense: ${await where(b)}`);
});
probe('P4-08', 'a link brings its weather, through a restart too, and leaves what was saved alone', async open => {
  const own = { ship: 'kcs', disp: { palette: 'day', cam: 'chase' } }, p = await open('?scenario=canal&ship=lady&wind=22@200&current=1.5@90&tod=night&cam=port&guide=on', { store: { 'azb-settings': own, 'azb-guide': { on: false } } }), w = () => p.evaluate(() => { const e = globalThis.__azb.S.env; return `${e.windKn}@${e.windFrom} ${e.curKn}@${e.curSet}`; });
  ok(await w() === '22@200 1.5@90', await w()); await p.keyboard.press('r'); await p.waitForTimeout(300); ok(await w() === '22@200 1.5@90', `restarted: ${await w()}`); await p.waitForTimeout(2600);
  const kept = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('azb-settings')); return [s.ship, s.disp.palette, s.disp.cam, JSON.parse(localStorage.getItem('azb-guide')).on, localStorage.getItem('azb-last')].join(); }); ok(kept === 'kcs,day,chase,false,', kept);
  await p.evaluate(() => { globalThis.copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { globalThis.copied = t; } } }); document.getElementById('b-link').click(); }); const url = await p.evaluate(() => globalThis.copied); ok(new URL(url).search === '?scenario=canal&ship=lady&wind=22@200&current=1.5@090', url);
  await goTo(p, 'Trials'); ok(await w() !== '22@200 1.5@90', 'the next place has its own weather');
});

// ---------------------------------------------------------------- P4-09: loading, the berth line, lines, PLACE, paused
const kbps = async (p, k) => { const c = await p.context().newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: k * 1024, uploadThroughput: 1e6 }); };
probe('P4-09a', 'a chart on a slow line: its row says how far it is; opened without the menu, a message does', async open => {
  const p = await open('?scenario=trials'); await kbps(p, 400); await p.click('#b-menu'); await p.click('.tabs [data-tab=places]'); await p.fill('#menu-q', 'Los Angeles'); const row = p.locator('#scenarios .row:not([hidden]) > button').last(), who = row.locator('xpath=..').locator('.who'), was = await who.textContent(); await row.click();
  const far = async () => { const m = /^Loading chart… (\d\.\d) \/ (\d\.\d) MB$/.exec(await p.evaluate(() => document.querySelector('#scenarios .row:has(button[aria-busy]) .who')?.textContent ?? '')); return m && [+m[1], +m[2]]; };
  let a, b; for (let k = 0; k < 60 && !(a = await far()); k++) await p.waitForTimeout(80); await p.waitForTimeout(700); b = await far(); ok(a && b && b[0] > a[0] && a[1] === 1.6 && b[1] === 1.6, `${a} then ${b}`); ok(!await p.isVisible('#loading'), 'said twice');
  await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('#scenarios button[aria-busy]')); ok(await who.textContent() === was && /^trials/.test(await where(p)), 'given up, and the row still says so');
  let go; const q = await open('?scenario=la-cruise', { ready: false, slow: { what: /\.az[cp]/, until: new Promise(r => { go = r; }) } }); await q.waitForFunction(() => /^Loading the chart: Los Angeles/.test(document.getElementById('loading').textContent) && !document.getElementById('loading').hidden); go(); await q.waitForFunction(() => globalThis.__azb.S.rt && document.getElementById('loading').hidden, null, { timeout: 20000 });
});
probe('P4-09a', 'a place under the mouse, or with the focus, is fetched ahead; passing over a row is not enough', async open => {
  const p = await open('?scenario=trials'), got = []; p.on('request', r => { const m = /(\w+)-[^/]*\.az[pc]/.exec(r.url()); if (m) got.push(m[1]); }); await p.click('#b-menu'); await p.click('.tabs [data-tab=places]'); await p.fill('#menu-q', 'Split'); const row = p.locator('#scenarios .row:not([hidden]) > button').last();
  await row.hover(); await p.mouse.move(2, 2); await p.waitForTimeout(500); ok(!got.length, `passing: ${got}`); await row.hover(); await p.waitForTimeout(600); ok(got.sort().join() === 'split,split', `under the mouse: ${got}`);
  await row.click(); await p.waitForFunction(() => globalThis.__azb.S.sc.area === 'split'); ok(got.length === 2, `fetched twice: ${got}`);
});

probe('P4-09b', 'near the berth: its name, what is still to go, which side of the line, which way to turn', async open => {
  const p = await open('?scenario=quai27'); await p.evaluate(() => { const { S } = globalThis.__azb, t = S.berth.target, q = t.psi * Math.PI / 180; S.pred.mode = 0; S.pred.tracks = []; Object.assign(S.rt.state, { n: t.n - 30 * Math.cos(q) - 25 * Math.sin(q), e: t.e - 30 * Math.sin(q) + 25 * Math.cos(q), psi: q + 0.2, u: 0, v: 0, r: 0 }); });
  await p.waitForFunction(() => /^Quai 27 · main quay: \d+ m to go · \d+ m right of the line · turn \d+° to port$/.test(document.getElementById('r-flag').textContent), null, { timeout: 8000 });
});

probe('P4-09c', 'bow and stern speeds: no empty readouts while they are off; no unit beside a dash', async open => {
  const p = await open('?scenario=trials'); await p.evaluate(() => { Object.assign(globalThis.__azb.S.rt.state, { u: 0, v: 0, r: 0 }); globalThis.__azb.S.cmd.pods.forEach(x => (x.rpm = 0)); globalThis.__azb.S.rt.state.pods.forEach(x => (x.rpm = 0)); });
  await run(p, 30);                                       // the speed log lags
  await p.waitForFunction(() => document.getElementById('r-cog').textContent === '—', null, { timeout: 8000 }); const cells = () => p.evaluate(() => [...document.querySelectorAll('#hud .cell')].filter(c => c.getClientRects().length).map(c => c.innerText.replace(/\s+/g, ' ').trim())); const a = await cells();
  ok(!a.some(t => /^(FWD|AFT)/.test(t)) && a.includes('COG —') && a.includes('UKC —'), a.join(' | ')); await p.evaluate(() => document.getElementById('s-latspd').click()); await p.waitForTimeout(400); const b = await cells(); ok(b.some(t => /^FWD .*m\/s$/.test(t)) && b.some(t => /^AFT .*m\/s$/.test(t)), b.join(' | '));
});

probe('P4-09d', 'ALL ASHORE takes the lines up gently and says so; a boat out of reach is told to come nearer', async open => {
  const p = await open('?scenario=mbm-thead&ship=my90'), put = g => p.evaluate(g => { const { S } = globalThis.__azb, t = S.berth.target, a = t.psi * Math.PI / 180, o = -(t.side ?? 1) * g; S.paused = true; S.rt.placeAt(t.n - o * Math.sin(a), t.e + o * Math.cos(a), a, 0); }, g);
  await p.click('#b-lines'); const hint = await p.textContent('#lines-hint');
  await put(20); await p.click('[data-all][data-m="pass"]'); const far = await p.evaluate(() => [globalThis.__azb.S.rt.alerts[0]?.text, globalThis.__azb.S.rt.lines.filter(l => l.state === 'fast').length]);
  const seen = await says(p, /^Too far from the dock/); await p.evaluate(() => (document.getElementById('toast').hidden = true)); await p.click('[data-l="0"][data-m="pass"]'); const one = await says(p, /^Too far from the dock/);
  await p.evaluate(() => [globalThis.__azb.S.cmd, globalThis.__azb.S.rt.state].forEach(c => c.pods.forEach(q => (q.rpm = 0))));      // out of gear
  await put(2); await p.click('[data-all][data-m="pass"]'); const said = await toastText(p), modes = await p.evaluate(() => globalThis.__azb.S.rt.lines.filter(l => l.state === 'fast').map(l => l.mode));
  await run(p, 120); const v = await p.evaluate(() => { const r = globalThis.__azb.S.rt; return { touch: Math.max(0, ...r.contactLog.flatMap(e => e.hits.map(h => h.vn))), n: r.contactLog.length }; });
  ok(/within 8 m of a cleat/.test(hint) && far[1] === 0 && /^Too far from the dock: come within 8 m/.test(far[0]) && seen && one && /taken up gently/.test(said) && modes.length >= 4 && modes.every(m => m === 'auto') && v.n > 0 && v.touch < 0.25, JSON.stringify({ v, modes, far, seen, one, said, hint }));
});

const heading = async p => +/Heading (\d+)°/.exec(await p.textContent('#st-hint'))?.[1];
/** Where the ring ahead of the ship being placed is, when she lies where she is now. */
const ring = (p, psi) => p.evaluate(psi => { const { S, D } = globalThis.__azb, s = S.rt.state; return D.startHandle({ n: s.n, e: s.e, psi }); }, psi);
probe('P4-09e', 'PLACE: the ring ahead of her turns her where she lies, buttons do it by 1° and 10°; a tap moves her', async open => {
  for (const vp of [undefined, PHONE]) {
    const p = await open('?scenario=quai27', { vp, touch: !!vp }); await p.evaluate(() => document.getElementById('b-place').click());
    // drawn and at rest: she is on the chart, and the view is where it was a moment ago
    await p.waitForFunction(() => { const { S, D } = globalThis.__azb, s = S.rt.state, q = D.toScr(s.n, s.e), was = globalThis.seen; globalThis.seen = q.map(Math.round).join(); return was === globalThis.seen && document.elementFromPoint(...q)?.id === 'map'; }, null, { polling: 150, timeout: 8000 });
    const h0 = await heading(p), at = await ring(p, h0), to = await ring(p, (h0 + 90) % 360), v0 = await p.evaluate(() => globalThis.__azb.S.view.cN);
    ok(await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, at) === 'map' && await p.evaluate(() => { const { S, D } = globalThis.__azb, s = S.rt.state; return document.elementFromPoint(...D.toScr(s.n, s.e)).id; }) === 'map', 'she and the ring are in sight');
    await p.mouse.move(...at); await p.mouse.down(); await p.mouse.move((at[0] + to[0]) / 2, (at[1] + to[1]) / 2, { steps: 4 }); await p.mouse.move(...to, { steps: 4 }); await p.mouse.up();
    const h1 = await heading(p); await p.evaluate(() => document.querySelector('[data-turn="1"]').click()); const h2 = await heading(p); await p.evaluate(() => { for (const t of [-10, -1]) document.querySelector(`[data-turn="${t}"]`).click(); }); const h3 = await heading(p);
    ok(Math.abs((h1 - h0 + 360) % 360 - 90) <= 1 && (h2 - h1 + 360) % 360 === 1 && (h2 - h3 + 360) % 360 === 11 && await p.evaluate(() => globalThis.__azb.S.view.cN) === v0, JSON.stringify({ h0, h1, h2, h3 }));
    await p.evaluate(() => document.getElementById('st-now').click()); await settled(p); ok(Math.abs((await state(p)).psi * 180 / Math.PI - h3) < 3 || Math.abs(Math.abs((await state(p)).psi * 180 / Math.PI - h3) - 360) < 3, `she lies ${((await state(p)).psi * 180 / Math.PI).toFixed(0)}°, asked ${h3}°`);
  }
});
probe('P4-09e', 'a start of her own: a chip says so and brings the normal one back; a run under way goes on', async open => {
  const p = await open('?scenario=quai27'), own = () => p.isVisible('#b-own'), saved = () => p.evaluate(() => localStorage.getItem('azb-start-quai27')), place = () => p.click('#b-place'), n0 = (await state(p)).n;
  ok(!await own(), 'no chip at first'); await place(); ok(!await p.isVisible('#st-clear') && await p.textContent('#st-now') === 'Move her now' && await p.textContent('#st-go') === 'Always start here', 'the words');
  await p.mouse.click(400, 330); await p.click('#st-go'); await p.waitForFunction(() => !globalThis.__azb.S.paused && globalThis.__azb.S.rt.state.t < 5); const n1 = (await state(p)).n;
  ok(await own() && await saved() && Math.abs(n1 - n0) > 20 && await says(p, /PLACE, then Back to normal start/), `moved ${(n1 - n0).toFixed(0)} m, ${await toastText(p)}`);
  await run(p, 60); await p.click('#b-own'); ok(!await own() && !await saved() && (await state(p)).t > 55 && await says(p, /normal start is back, from the next restart/), 'the run goes on');
  await p.click('#toast-act'); await p.waitForFunction(() => globalThis.__azb.S.rt.state.t < 5); ok(Math.abs((await state(p)).n - n0) < 20, 'and RESTART goes there');
  await place(); await p.mouse.click(400, 330); await p.click('#st-go'); await p.waitForFunction(() => !globalThis.__azb.S.paused); await place(); await p.click('#st-clear'); await p.waitForFunction(() => !globalThis.__azb.S.paused); ok(!await own() && !await saved() && Math.abs((await state(p)).n - n0) < 20, 'Back to normal start');
});

probe('P4-09f', '3D without a connection: says what it needs, leaves no LOADING behind, and works once she is online', async open => {
  const p = await open('?scenario=trials'), tag = () => p.textContent('#v3d-tag'); await p.context().setOffline(true); await p.click('#b-3d');
  ok(await says(p, /^3D needs a connection the first time\. Try again when online\.$/) && !await tag() && await p.textContent('#b-3d') === '2D' && await p.isHidden('#v3d'), `${await toastText(p)} | ${await tag()}`);
  await p.context().setOffline(false); await p.click('#b-3d'); await p.waitForFunction(() => globalThis.__azb.v3, null, { timeout: 20000 }).catch(() => {}); ok(await p.evaluate(() => !!globalThis.__azb.v3) && await p.isVisible('#v3d'), `online again: ${await toastText(p)} | ${await tag()}`);
});

probe('P4-09g', 'while she is held PAUSED stands on the chart and by the clock, clear of what else is there; the chip keeps its name and is lit', async open => {
  for (const vp of [{ width: 1440, height: 900 }, PHONE, { width: 844, height: 390 }, { width: 320, height: 568 }]) {
    const p = await open('?scenario=quai27&ship=spirit', { vp, touch: vp.width < 900 }), chip = () => p.evaluate(() => { const b = document.getElementById('b-pause'); return `${b.textContent} ${b.getAttribute('aria-pressed')} ${b.classList.contains('on')}`; });
    const badge = () => p.evaluate(() => [document.getElementById('held').textContent, document.getElementById('r-held').hidden].join()), is = async (want, t) => ok(await p.waitForFunction(w => [document.getElementById('held').textContent, document.getElementById('r-held').hidden].join() === w, want, { timeout: 4000 }).then(() => true, () => false), `${vp.width} px, ${t}: ${await badge()}`);
    await is(',true', 'running'); ok(await chip() === 'PAUSE false false', await chip()); await p.click('#b-pause'); await is('PAUSED,false', 'held'); ok(await chip() === 'PAUSE true true', await chip());
    const r = await p.evaluate(() => { const b = document.getElementById('held').getBoundingClientRect(), { D } = globalThis.__azb; return { inside: b.left > 0 && b.right <= innerWidth - 16 && b.bottom <= D.LAY.trayTop && b.top > D.LAY.chipsBottom, over: [...document.querySelectorAll('#hud, .mapbtns .mb, .tray button, #tray-fold, #legend, #ais')].filter(e => { const q = e.getBoundingClientRect(); return q.width && q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top; }).map(e => e.id) }; });
    ok(r.inside && !r.over.length, `${vp.width} px: ${JSON.stringify(r)}`);
    await p.evaluate(() => document.getElementById('b-menu').click()); await p.evaluate(() => document.getElementById('b-close').click()); await is('PAUSED,false', 'after it'); await p.click('#b-pause'); await is(',true', 'running again');
    await p.evaluate(() => document.getElementById('b-place').click()); await is('PAUSED,false', 'being placed');
  }
});

const coach = p => p.evaluate(() => { const t = id => document.getElementById(id).innerText.replace(/\s+/g, ' ').trim(); return { open: !document.getElementById('p-coach').hidden, tab: document.querySelector('#coach-tabs [aria-selected=true]').id, body: t('coach-body'), btns: t('coach-btns'), draft: !document.getElementById('coach-draft').hidden && t('coach-draft'), focus: document.activeElement?.id }; });
const coachIs = (p, re, tab) => p.waitForFunction(([src, tab]) => new RegExp(src).test(document.getElementById('coach-body').innerText) && (!tab || document.querySelector('#coach-tabs [aria-selected=true]').id === tab), [re.source, tab], { timeout: 15000 }).then(() => true, () => false);
probe('P4-10', 'COACH with the 50 ft yacht: first drills, her own turn on the engines, the marina exercises, and nothing about tugs', async open => {
  const p = await open('?scenario=ftl-canals&ship=my50&guide=on'); await p.click('#b-coach'); let c = await coach(p);
  ok(c.open && c.tab === 'ct-drills' && /Getting started/.test(c.body) && /Come alongside/.test(c.body) && /Turn on the engines/.test(c.body) && /Back in between the pilings/.test(c.body), JSON.stringify(c)); ok(!/tug/i.test(c.body), c.body);
  ok(!/tug/i.test(await p.evaluate(() => document.getElementById('guide-ref').textContent.match(/[^.]*\bdrill/gi)?.join() ?? '')), 'the reference has a tug drill');
  // stern-to: she does not lie along anything there; and tug drills are for places with tugs
  await open('?scenario=aci-sternto&guide=on').then(async q => { await q.click('#b-coach'); c = await coach(q); ok(/Getting started/.test(c.body) && !/Come alongside/.test(c.body), c.body); });
  for (const [q, want] of [['quai27&ship=spirit', true], ['trials&ship=spirit', false]]) { const v = await open(`?scenario=${q}&guide=on`); await v.click('#b-coach'); c = await coach(v); ok(/Work two assist tugs/.test(c.body) === want, `${q}: ${c.body}`); }
});
probe('P4-10', 'DRAFT stands by every drill, tip and result at the brief level too, with a line that says what it means', async open => {
  const p = await open('?scenario=quai27&ship=spirit&guide=on'); await p.click('#b-coach'); let c = await coach(p), [rows, chips] = await p.evaluate(() => [document.querySelectorAll('#coach-body .coach-list').length, document.querySelectorAll('#coach-body .coach-list .gc.draft').length]);
  ok(await p.evaluate(() => globalThis.__azb.S.guide.level) === 'brief' && rows > 6 && chips === rows && c.draft === 'These training notes are drafts, not yet reviewed.', `${chips} of ${rows}, ${c.draft}`);
  await p.evaluate(() => document.getElementById('b-pause').click());        // or the last step ticks itself off: she is steady already
  await p.click('[data-a="p:start-turn"]'); c = await coach(p); ok(/DRAFT/.test(c.body) && /Step 1 of 3/.test(c.body), c.body);
  for (let i = 0; i < 3; i++) await p.click('#coach-btns [data-a=next]'); c = await coach(p); ok(c.tab === 'ct-debrief' && /0 of 3 steps done ?DRAFT/.test(c.body), JSON.stringify(c));
});
probe('P4-10', 'Hints, Drills and Debrief: with the mouse, and with the arrow keys, which do not steer her', async open => {
  for (const vp of [{ width: 1280, height: 720 }, PHONE, { width: 844, height: 390 }]) {
    const p = await open('?scenario=quai27&ship=spirit&guide=on', { vp, touch: vp.width < 900 }); await p.evaluate(() => document.getElementById('b-coach').click()); const a0 = (await state(p)).alpha.join();
    for (const [id, re] of [['ct-hints', /Nothing to suggest/], ['ct-debrief', /Nothing to debrief yet/], ['ct-drills', /Getting started/]]) { await p.click('#' + id); ok(await coachIs(p, re, id), `${vp.width}: ${JSON.stringify(await coach(p))}`); }
    for (const [k, id] of [['ArrowRight', 'ct-debrief'], ['ArrowRight', 'ct-hints'], ['ArrowLeft', 'ct-debrief'], ['Home', 'ct-hints'], ['End', 'ct-debrief']]) { await p.keyboard.press(k); const c = await coach(p); ok(c.tab === id && c.focus === id && await p.getAttribute('#coach-pane', 'aria-labelledby') === id && await p.evaluate(() => document.querySelectorAll('#coach-tabs [tabindex="0"], #coach-tabs button:not([tabindex])').length) === 1, `${k}: ${JSON.stringify(c)}`); }
    ok((await state(p)).alpha.join() === a0, 'the arrows turned the pods'); const over = await p.evaluate(() => { const r = document.getElementById('p-coach').getBoundingClientRect(); return [...document.querySelectorAll('#coach-tabs button, #p-coach .x')].filter(b => { const q = b.getBoundingClientRect(); return q.left < r.left || q.right > r.right || q.top < r.top; }).length; }); ok(!over, `${vp.width}: ${over} outside the panel`);
  }
});
probe('P4-10', 'the first drill ticks off as she does it, and its figures stay in Debrief in the next place', async open => {
  const p = await open('?scenario=trials&ship=my50&guide=on'); await p.evaluate(() => { const { S } = globalThis.__azb; S.rt.state.u = 0; S.speedIdx = 2; }); await p.click('#b-coach'); await p.click('[data-a="p:start-ahead"]');
  const lever = v => p.evaluate(v => { const { S } = globalThis.__azb, n = S.rt.spec.pods[0].shaft.engine.nMin; S.rt.cmd.pods.forEach(c => { c.rpm = v * n; }); }, v); let said = [];
  await lever(1); ok(await coachIs(p, /Step 2 of 5/), JSON.stringify(await coach(p))); await lever(0); ok(await coachIs(p, /Step 3 of 5/), JSON.stringify(await coach(p)));
  await lever(-1); ok(await coachIs(p, /Step 5 of 5/), JSON.stringify(await coach(p))); await lever(0); ok(await coachIs(p, /Ahead, stop, astern: done/, 'ct-debrief'), JSON.stringify(await coach(p))); said = (await coach(p)).body; ok(/Distance run in all \d+ m/.test(said), said);
  await p.click('#coach-btns [data-a=close]'); ok(!(await coach(p)).open, 'CLOSE closes it'); await goTo(p, 'Quai 27'); await p.click('#b-coach'); await p.click('#ct-debrief'); ok(await coachIs(p, /Ahead, stop, astern: done/), JSON.stringify(await coach(p)));
});
probe('P4-10', 'a yacht exercise ends when she lies at her berth, and says how she touched and where she lies', async open => {
  const p = await open('?scenario=trials&ship=my50&guide=on'); await p.click('#b-coach'); await p.click('[data-a="e:ex-yacht-seawall"]'); await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'ftl-canals' && /Measuring/.test(document.getElementById('coach-body').innerText), null, { timeout: 20000 });
  await p.evaluate(() => { const { S } = globalThis.__azb, b = S.berth.target, s = S.rt.state; S.speedIdx = 3; S.rt.cmd.pods.forEach(c => { c.rpm = 0; }); s.pods.forEach(q => { q.rpm = 0; }); Object.assign(s, { n: b.n, e: b.e, psi: b.psi * Math.PI / 180, u: 0, v: 0, r: 0 }); });
  ok(await coachIs(p, /Where she lies/, 'ct-debrief'), JSON.stringify(await coach(p))); const c = await coach(p); ok(/Hardest touch (none|\d+ cm\/s)/.test(c.body) && /Overall: (OK|borderline)/.test(c.body) && /Las Olas/.test(c.body), c.body);
});
probe('P4-10', 'a tip while the player reads another tab only marks Hints; with the panel shut it opens there, and goes again', async open => {
  const p = await open('?scenario=trials&ship=spirit&guide=on'), tip = (page = p) => page.evaluate(() => { const { S } = globalThis.__azb, s = S.rt.state; s.u = 6; s.pods.forEach(q => { q.alpha = 1.2; }); S.rt.cmd.pods.forEach(c => { c.alpha = 1.2; c.rpm = 0.8; }); });
  const t = setInterval(() => tip().catch(() => {}), 100); try {
    await p.waitForFunction(() => !document.getElementById('p-coach').hidden, null, { timeout: 20000 }); let c = await coach(p); ok(c.tab === 'ct-hints' && /DRAFT/.test(c.body) && /GOT IT/.test(c.btns), JSON.stringify(c)); await p.click('#coach-btns [data-a=ok]'); ok(!(await coach(p)).open, 'GOT IT closes what a tip opened');
    const q = await open('?scenario=trials&ship=spirit&guide=on,notips'); await q.click('#b-coach'); ok((await coach(q)).tab === 'ct-drills', 'opens on the drills'); await q.evaluate(() => { globalThis.__azb.S.guide.tips = true; });
    const t2 = setInterval(() => tip(q).catch(() => {}), 100); try { ok(await q.waitForFunction(() => document.getElementById('ct-hints').textContent === 'Hints (1)', null, { timeout: 20000 }).then(() => true, () => false) && (await coach(q)).tab === 'ct-drills', JSON.stringify(await coach(q))); await q.click('#ct-hints'); c = await coach(q); ok(/GOT IT/.test(c.btns), JSON.stringify(c)); await q.click('#coach-btns [data-a=ok]'); c = await coach(q); ok(c.open && !/GOT IT/.test(c.btns), JSON.stringify(c)); } finally { clearInterval(t2); }
  } finally { clearInterval(t); }
});
probe('P4-10', 'the menu says why Brief and Explain cannot be used while the guide is off', async open => {
  const p = await open('?scenario=quai27'); await p.click('#b-menu'); await p.click('[data-tab=settings]'); await p.evaluate(() => { document.getElementById('sec-guide').closest('details').open = true; });
  const at = () => p.evaluate(() => { const g = document.getElementById('seg-glevel'); return { off: [...g.children].every(b => b.disabled), why: document.getElementById(g.getAttribute('aria-describedby')).getClientRects().length > 0 }; });
  let a = await at(); ok(a.off && a.why && /^Turn the training guide on first/.test(await p.textContent('#g-off')), JSON.stringify(a)); await p.click('#g-on'); a = await at(); ok(!a.off && !a.why, JSON.stringify(a));
});

const at = p => p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
probe('P5-01', 'the menu is a dialog: focus on its tab, Tab stays inside, Esc or Close brings the focus back to MENU, a place picked brings it to the chart', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await p.focus('#b-menu'); await p.keyboard.press('Enter');
  ok(await p.evaluate(() => document.getElementById('sheet').matches(':modal')) && await at(p) === 'mt-ships', `focus on ${await at(p)}`);
  for (let i = 0; i < 8; i++) { await p.keyboard.press('Tab'); ok(await p.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('#sheet')), `Tab ${i + 1} went to ${await at(p)}`); }
  await p.keyboard.press('Escape'); ok(await p.isHidden('#sheet') && await at(p) === 'b-menu' && !(await state(p)).paused, `after Esc: ${await at(p)}`);
  await p.click('#b-menu'); await p.click('#b-close'); ok(await at(p) === 'b-menu', `after Close: ${await at(p)}`);
  await goTo(p, 'Swing basin'); ok(await at(p) === 'map', `after a pick: ${await at(p)}`); await p.keyboard.press(' '); ok((await state(p)).paused && await p.isHidden('#sheet'), 'Space holds her, and does not open the menu');
});
probe('P5-01', 'the menu’s tabs: arrow keys, Home and End; each keeps its place in the list; its panel says whose it is', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.click('#b-menu'); const a0 = (await state(p)).alpha.join();
  const now = () => p.evaluate(() => ({ on: document.activeElement.id, panes: [...document.querySelectorAll('.pane')].filter(e => e.getClientRects().length).map(e => e.id).join(), by: [...document.querySelectorAll('#menu-tabs [role=tab]')].filter(b => b.tabIndex === 0).map(b => `${b.getAttribute('aria-controls')} ${document.getElementById(b.getAttribute('aria-controls')).getAttribute('aria-labelledby')} ${b.getAttribute('aria-selected')}`).join() }));
  for (const [k, t] of [['ArrowRight', 'places'], ['ArrowRight', 'settings'], ['ArrowRight', 'ships'], ['ArrowLeft', 'settings'], ['Home', 'ships'], ['End', 'settings'], ['ArrowLeft', 'places']]) { await p.keyboard.press(k); const n = await now(); ok(n.on === 'mt-' + t && n.panes === 'pane-' + t && n.by === `pane-${t} mt-${t} true`, `${k}: ${JSON.stringify(n)}`); }
  ok((await state(p)).alpha.join() === a0, 'the arrows turned the pods');
  const top = v => p.evaluate(v => { const s = document.getElementById('sheet'); if (v !== undefined) s.scrollTop = v; return s.scrollTop; }, v); await p.evaluate(() => document.querySelectorAll('.grp').forEach(d => (d.open = true))); await top(500);
  const press = async id => { const b = await p.locator(id).boundingBox(); await p.mouse.click(b.x + 20, b.y + 20); };      // as a hand does: the test browser's own click would scroll first
  await press('#mt-ships'); ok(await top() === 0, 'ships at the top'); await press('#mt-places'); ok(await top() === 500, `places at ${await top()}`);
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft'); ok(await top() === 500, `places by the arrow keys at ${await top()}`); await p.keyboard.press('Escape'); await p.click('#b-menu'); ok(await top() === 500, `opened again at ${await top()}`);
});
probe('P5-01', 'what is done in the menu is answered in the menu; a message to the bridge waits behind it', async open => {
  const p = await open('?scenario=quai27'); await p.click('#b-menu'); await p.click('#mt-settings'); await p.locator('summary', { hasText: 'Traffic' }).click(); await p.click('#b-retraffic');
  ok(await p.textContent('#menu-say') === 'New traffic.' && await p.evaluate(() => { const r = document.getElementById('menu-say').getBoundingClientRect(); return document.elementFromPoint(r.x + 10, r.y + r.height / 2)?.id; }) === 'menu-say' && await p.isHidden('#toast'), await p.textContent('#menu-say'));
  await p.evaluate(() => dispatchEvent(new CustomEvent('azb-model-failed', { detail: 'a tug' }))); const over = () => p.evaluate(() => { const r = document.getElementById('toast').getBoundingClientRect(); return r.width > 0 && !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#toast'); });
  ok(await p.evaluate(() => !document.getElementById('toast').hidden) && !await over(), 'the message lies over the menu'); await p.waitForTimeout(8000); await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(await over() && await p.textContent('#menu-say') === '', 'it is there when the menu has closed');
});
probe('P5-01', 'the welcome: a dialog with the focus on the easy practice; once answered the focus is on the chart', async open => {
  const p = await open('', { gate: true }); ok(await p.evaluate(() => document.getElementById('gate').matches(':modal')) && await at(p) === 'gate-easy', await at(p)); await p.uncheck('#gate-paused'); await p.click('#gate-free'); await p.waitForFunction(() => !document.getElementById('gate').open); ok(await at(p) === 'map', await at(p));
});

const alerts = p => p.evaluate(() => ({ shown: [...document.querySelectorAll('#alerts-shown .flag')].filter(b => b.getClientRects().length).map(b => b.textContent), said: document.getElementById('alerts').textContent, advice: document.getElementById('advice').textContent }));
probe('P5-02', 'aground: a role=alert says so for as long as she is, and says it once', async open => {
  const p = await open('?scenario=canal'); await p.evaluate(() => { globalThis.heard = []; new MutationObserver(l => l.forEach(m => heard.push(...[...m.addedNodes].map(n => n.textContent)))).observe(document.getElementById('alerts'), { childList: true, subtree: true, characterData: true }); Object.assign(globalThis.__azb.S.rt.state, { n: 600, e: 112, u: 2 }); });
  await p.waitForFunction(() => globalThis.__azb.S.rt.aground, null, { timeout: 15000 }); await p.waitForTimeout(4000);
  const tree = await p.locator('#alerts').ariaSnapshot(); ok(/^- alert: .*AGROUND/m.test(tree) || /alert/.test(tree) && /AGROUND/.test(tree), tree); const n = await p.evaluate(() => heard.filter(t => /AGROUND/.test(t)).length); ok(n === 1, `said ${n} times`);
  ok(await p.evaluate(() => { const h = document.getElementById('hud'); return h.tagName === 'SECTION' && !h.querySelector('[role=alert], .flag') && !h.closest('[role=button]'); }), 'the readouts');
});
probe('P5-02', 'five things at once: two shown and “+N”, the worst first; “+N” shows them all; a press puts the chart on the cause', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await p.evaluate(() => { const { S } = globalThis.__azb, r = S.rt; S.paused = true; r.alerts.length = 0; r.alert('Head line ashore', 'good'); r.alert('Stern line 48 t — near breaking', 'heavy'); r.alert('Head line PARTED', 'heavy'); r.anchors[0].state = 'down'; r.anchors[0].pos = [r.state.n + 300, r.state.e + 200]; r.anchors[0].dragV = 0.3; });
  await p.waitForFunction(() => document.querySelectorAll('#alerts-shown .flag:not([hidden])').length > 2); let a = await alerts(p); ok(a.shown.length === 3 && a.shown[0] === 'PORT BOW ANCHOR DRAGGING' && a.shown[1] === 'Head line PARTED' && /^\+\d$/.test(a.shown[2]), JSON.stringify(a.shown)); ok(/PARTED/.test(a.said) && /DRAGGING/.test(a.said) && /breaking/.test(a.said) && !/ashore/.test(a.said), a.said);
  await p.click('#r-flag'); ok(await p.evaluate(() => { const { S } = globalThis.__azb, q = S.rt.anchors[0].pos; return Math.hypot(S.view.cN - q[0], S.view.cE - q[1]) < 1 && !S.view.follow; }), 'the chart is not on the anchor');
  await p.click('#alerts-n'); a = await alerts(p); ok(a.shown.length > 3 && a.shown.at(-1) === 'LESS', JSON.stringify(a.shown)); await p.click('#alerts-n'); ok((await alerts(p)).shown.length === 3, 'LESS');
});
probe('P5-02', 'a prediction that comes and goes does not flicker, and is read out in steps; the way to the berth at most once in five seconds', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await p.evaluate(() => { const { S } = globalThis.__azb; S.paused = true; globalThis.track = on => { S.pred.tracks = on ? [{ ...globalThis.tk, contactT: null, groundT: 42 }] : [{ ...globalThis.tk, contactT: null, groundT: null }]; }; });
  await p.waitForFunction(() => globalThis.__azb.S.pred.tracks.length); await p.evaluate(() => { const { S } = globalThis.__azb; globalThis.tk = S.pred.tracks[0]; S.pred.pending = true; const s = S.pred; let t = s.tracks; Object.defineProperty(s, 'tracks', { get: () => t, set: v => { if (v.mine) t = v; }, configurable: true }); globalThis.track = on => { const v = [{ ...globalThis.tk, contactT: null, groundT: on ? 42 : null }]; v.mine = true; s.tracks = v; }; globalThis.seen = []; setInterval(() => seen.push(/grounding/.test(document.getElementById('r-flag').textContent) && !document.getElementById('r-flag').hidden), 50); track(false); });
  await p.waitForTimeout(1800); await p.evaluate(() => { seen.length = 0; let k = 0; const i = setInterval(() => { track(++k % 2 === 1 || k > 12); if (k > 12) clearInterval(i); }, 400); }); await p.waitForTimeout(6500);
  const flips = await p.evaluate(() => seen.filter((v, i) => i && v !== seen[i - 1]).length); ok(flips <= 1, `changed ${flips} times`); const a = await alerts(p); ok(/Predicted grounding in 42 s/.test(a.shown[0]) && /Predicted grounding within 45 seconds/.test(a.said), JSON.stringify(a));
  const q = await open('?scenario=quai27'); await offBerth(q, -60, 12, 0); await q.evaluate(() => { const { S } = globalThis.__azb; S.rt.state.u = 0.6; S.pred.mode = 0; S.rt.alerts.length = 0; S.rt.tugs.forEach(t => (t.order = 0)); globalThis.told = []; new MutationObserver(() => told.push([performance.now(), document.getElementById('advice').textContent])).observe(document.getElementById('advice'), { childList: true, characterData: true, subtree: true }); }); await q.waitForTimeout(12000);
  const t = (await q.evaluate(() => told)).filter(x => /Quai 27/.test(x[1])), gaps = t.slice(1).map((x, i) => x[0] - t[i][0]); ok(t.length >= 2 && gaps.every(g => g > 4900), JSON.stringify(t));
});
probe('P5-02', 'orders given from the keyboard are read out once they have settled; the readouts open at a button', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.keyboard.down('ArrowRight'); await p.waitForTimeout(700); await p.keyboard.up('ArrowRight'); await p.waitForFunction(() => /^Both 0[1-9]\d°, \d+ %$/.test(document.getElementById('helm-announce').textContent), null, { timeout: 3000 });
  const q = await open('?scenario=trials&ship=kcs'); await q.keyboard.press('ArrowUp'); await q.waitForFunction(() => /ahead$/.test(document.getElementById('helm-announce').textContent), null, { timeout: 3000 }); await q.keyboard.press('x'); await q.waitForFunction(() => /^Stop/.test(document.getElementById('helm-announce').textContent), null, { timeout: 3000 });
  const b = await q.locator('#b-hud').boundingBox(); ok(b.width >= 24 && b.height >= 24, JSON.stringify(b)); ok(/^- button "More readouts/m.test(await q.locator('#hud').ariaSnapshot()) || /button "More readouts/.test(await q.locator('#hud').ariaSnapshot()), await q.locator('#hud').ariaSnapshot());
});

probe('P5-03', 'dynamic positioning: RESET takes the faults away again', async open => {
  const p = await open('?scenario=dp'); await p.waitForFunction(() => globalThis.__azb.S.rt.dps && document.querySelector('.dpins'));
  const f = () => p.evaluate(() => { const d = globalThis.__azb.S.rt.dps; return [d.faults.units.some(Boolean), d.refs.some(r => r.drift[0] || r.drift[1])]; }), hit = q => p.evaluate(q => document.querySelector(q).click(), q);
  await hit('.dpins [data-f="1"]'); await hit('.dpins [data-x=common]'); ok((await f()).every(Boolean), 'the faults did not come'); await hit('.dpins [data-x=reset]'); ok(!(await f()).some(Boolean), 'they are still there');
});

/** Every lever, dial, wheel and slider of the console that can be seen. */
const sliders = p => p.evaluate(() => [...document.querySelectorAll('.tray [role=slider], .tray input[type=range]')].filter(e => e.getClientRects().length && e.tabIndex === 0).map(e => e.getAttribute('aria-label') ?? e.labels?.[0]?.textContent.trim()));
const orders = p => p.evaluate(() => JSON.stringify([globalThis.__azb.S.cmd, globalThis.__azb.S.rt.joy, globalThis.__azb.S.rt.dps?.joy]));
probe('P5-03', 'every console: Tab reaches each control, an arrow changes its order, and its value is in the accessibility tree', async open => {
  const bad = [];
  for (const [ship, sc, n] of [['spirit', 'trials', 5], ['kcs', 'trials', 3], ['ropax', 'trials', 5], ['push-convoy', 'trials', 5], ['rotor-tug', 'trials', 3], ['vsp-tug', 'trials', 2], ['hsc-cat', 'trials', 3], ['my50', 'trials', 5], ['psv', 'dp', 1]]) {
    const p = await open(`?scenario=${sc}&ship=${ship}`); await p.waitForFunction(() => document.querySelector('.tray [role=slider][aria-valuetext]')); await p.evaluate(() => { globalThis.__azb.S.paused = true; });
    const want = await sliders(p), got = new Set(), mute = await p.evaluate(() => [...document.querySelectorAll('.tray [role=slider], .tray input[type=range]')].filter(e => e.getClientRects().length && !e.getAttribute('aria-valuetext')).length); if (mute) bad.push(`${ship}: ${mute} without words`); if (want.length < n) bad.push(`${ship}: only ${want.length} controls`);
    await p.evaluate(() => document.getElementById('tray-fold').focus());
    for (let i = 0; i < 90 && got.size < want.length; i++) {
      await p.keyboard.press('Tab'); const me = await p.evaluate(() => { const e = document.activeElement; return e.matches('.tray [role=slider], .tray input[type=range]') ? e.getAttribute('aria-label') ?? e.labels?.[0]?.textContent.trim() : null; }); if (!me || got.has(me)) continue;
      got.add(me); const o0 = await orders(p), t0 = await p.evaluate(() => document.activeElement.getAttribute('aria-valuetext')); await p.keyboard.press('ArrowDown');
      let moved = false; for (let k = 0; k < 80 && !moved; k++) { moved = await orders(p) !== o0; if (!moved) await p.waitForTimeout(50); } if (!moved) bad.push(`${ship}, ${me}: the arrow does nothing`); await p.waitForFunction(t => document.activeElement.getAttribute('aria-valuetext') !== t, t0, { timeout: 2000 }).catch(() => bad.push(`${ship}, ${me}: still says ${t0}`));
      const ring = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle); if (ring === 'none') bad.push(`${ship}, ${me}: no focus ring`);
    }
    for (const w of want) if (!got.has(w)) bad.push(`${ship}: Tab does not come to ${w}`);
    const tree = (await (await p.context().newCDPSession(p)).send('Accessibility.getFullAXTree')).nodes.filter(n => n.role?.value === 'slider' && !n.ignored).map(n => [n.name?.value, n.value?.value]);
    for (const w of want) if (!tree.some(([n, v]) => n === w && Number.isFinite(+v))) bad.push(`${ship}: ${w} is not in the tree with its value: ${JSON.stringify(tree)}`);
    await p.context().close();
  }
  ok(!bad.length, bad.slice(0, 6).join(' | '));
});
probe('P5-03', 'the keys on a dial and a lever: 5, 1 with Shift, 45° or 25 % a page, the ends, and 0; the other keys still do what they did', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.evaluate(() => { const { S } = globalThis.__azb; S.paused = true; S.cmd.pods.forEach(q => { q.rpm = 0; q.alpha = 0; }); });
  const a = () => p.evaluate(() => { const q = globalThis.__azb.S.cmd.pods[0]; return `${Math.round(q.alpha * 180 / Math.PI)} ${Math.round(q.rpm * 100)}`; }), key = async (k, want) => { await p.keyboard.press(k); const g = await a(); ok(g === want, `${k}: ${g}, not ${want}`); };
  await p.focus('#dial-0'); for (const [k, w] of [['ArrowRight', '5 0'], ['ArrowUp', '10 0'], ['Shift+ArrowLeft', '9 0'], ['PageUp', '54 0'], ['PageDown', '9 0'], ['End', '180 0'], ['ArrowRight', '-175 0'], ['Home', '0 0'], ['ArrowLeft', '-5 0'], ['0', '0 0']]) await key(k, w);
  await p.focus('#rpm-0'); for (const [k, w] of [['ArrowUp', '0 5'], ['Shift+ArrowUp', '0 6'], ['PageUp', '0 31'], ['End', '0 100'], ['ArrowUp', '0 100'], ['Home', '0 -100'], ['0', '0 0']]) await key(k, w);
  await p.keyboard.press('['); await p.keyboard.press('n'); await p.keyboard.press('Space'); ok(!await p.evaluate(() => globalThis.__azb.S.paused), 'Space on a lever does not start the clock');
  // on the joystick: it stays where the keys put it until the focus goes elsewhere
  await p.evaluate(() => { const { S } = globalThis.__azb; const b = document.getElementById('b-mode'); for (let i = 0; i < 4 && S.rt.lever !== 'joy'; i++) b.click(); }); const joy = () => p.evaluate(() => { const j = globalThis.__azb.S.rt.joy; return `${Math.round(j.x * 100)} ${Math.round(j.y * 100)} ${Math.round(j.r * 100)}`; });
  if (await p.evaluate(() => globalThis.__azb.S.rt.lever === 'joy')) {
    await p.focus('#dial-0'); await p.keyboard.press('PageUp'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300); ok(await joy() === '5 25 0', `stick ${await joy()}`); ok(/25 % ahead, 5 % to starboard/.test(await p.getAttribute('#dial-0', 'aria-valuetext')), await p.getAttribute('#dial-0', 'aria-valuetext'));
    ok(await p.evaluate(() => ['rpm-0', 'rpm-1', 'dial-1'].every(i => document.getElementById(i).tabIndex === -1)), 'what the joystick works is still in the way of Tab');
    await p.focus('#bt'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200); ok(await joy() === '0 0 5', `yaw ${await joy()}`); await p.focus('#b-zero'); await p.waitForTimeout(200); ok(await joy() === '0 0 0', `let go ${await joy()}`);
  } else throw new Error('no joystick');
});
probe('P5-03', 'a mouse on a lever does not take the arrows with it: they go on working both pods', async open => {
  const p = await open('?scenario=trials&ship=spirit'); const b = await p.locator('#rpm-0').boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height * 0.4); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y + b.height * 0.3, { steps: 4 }); await p.mouse.up();
  ok(await p.evaluate(() => document.activeElement === document.body), await at(p)); const o0 = await orders(p); await p.keyboard.down('ArrowRight'); await p.waitForTimeout(500); await p.keyboard.up('ArrowRight'); const al = await p.evaluate(() => globalThis.__azb.S.cmd.pods.map(q => q.alpha)); ok(al[0] > 0.1 && al[0] === al[1], `${o0} -> ${al}`);
});

probe('P5-03', 'waterjets linked: the other lever moves with the one that is worked', async open => {
  const p = await open('?scenario=trials&ship=hsc-cat'); await p.waitForFunction(() => document.querySelector('.tray .lev[aria-valuenow]')); const read = () => p.evaluate(() => [...document.querySelectorAll('.tray .lev')].map(e => +e.getAttribute('aria-valuenow'))), now = async was => { for (let i = 0; i < 40; i++) { await p.waitForTimeout(250); const v = await read(); if (i > 1 && (!was || v.every((x, k) => x !== was[k]))) return v; } return read(); };   // what is read out follows a few times a second
  const a = await now(); await p.focus('.tray .lev'); await p.keyboard.press('PageUp'); const b = await now(a); ok(b[0] === a[0] + 25 && b[1] === b[0], `${a} -> ${b}`);
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.down('s'); await p.waitForTimeout(600); await p.keyboard.up('s'); const c = await now(b); ok(c[0] < b[0] - 5 && c[1] === c[0], `${b} -> ${c}`);
});

// ---------------------------------------------------------------- real ships' names are out of the app
const REAL = /paspaley|cb baltic|carnival spirit|valiant lady|spirit-class|lady-class/i;
probe('NAMES', 'an old link, an old choice and fenders hung before still find a ship that was renamed', async open => {
  const p = await open('?scenario=trials&ship=paspaley-pearl'); ok(await p.evaluate(() => globalThis.__azb.S.rt.spec.id) === 'expedition-yacht', 'old link');
  const f = JSON.stringify([{ x: 0, y: 16, nx: 0, ny: 1, width: 2, height: 2, Rr: 1e5, Er: 1e5, dRated: 0.6, mu: 0.2 }]);
  const q = await open('', { store: { 'azb-settings': JSON.stringify({ ship: 'cb-baltic' }), 'azb-shipfenders-cb-baltic': f } });
  const [id, n] = await q.evaluate(() => [globalThis.__azb.S.rt.spec.id, globalThis.__azb.S.rt.world.shipFenders?.length]); ok(id === 'tanker-38k' && n === 1, `${id}, ${n} fenders`);
});
probe('NAMES', 'no ship, place or sheet in the menu carries a real ship\u2019s name', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.click('#b-menu'); const t = await p.evaluate(() => document.getElementById('sheet').textContent); ok(t.length > 4000 && !REAL.test(t), REAL.exec(t)?.[0] ?? `${t.length} characters`);
  for (const ship of ['spirit', 'lady', 'expedition-yacht', 'tanker-38k']) { const q = await open(`?scenario=trials&ship=${ship}`), a = await q.evaluate(() => document.body.textContent + globalThis.__azb.S.rt.spec.name + globalThis.__azb.S.rt.spec.note); ok(!REAL.test(a), `${ship}: ${REAL.exec(a)?.[0]}`); }
});

// ---------------------------------------------------------------- the forecast against the simulation
probe('FORECAST', 'the ro-pax pushed sideways by both thrusters: a minute on, she is where the app’s own forecast put her', async open => {
  const p = await open('?scenario=trials&ship=ropax');
  await p.evaluate(() => { const { S } = globalThis.__azb, rt = S.rt; S.paused = true; S.pred.mode = 1; S.pred.source = 'ideal'; S.pred.count = 5; Object.assign(rt.env, { windSpeed: 0, gusts: false }); S.env.curKn = 0; rt.env.current = () => [0, 0];
    Object.assign(rt.state, { u: 0, v: 0, r: 0 }); rt.state.pods.forEach(x => (x.rpm = 0)); rt.cmd.pods.forEach(x => { x.rpm = 0; if (x.pitch !== undefined) x.pitch = 0; }); rt.cmd.bt = 1; rt.cmd.sbt = 1; globalThis.from = S.pred.jobId; });
  await p.waitForFunction(() => { const s = globalThis.__azb.S.pred; return s.jobId > globalThis.from + 3 && s.tracks[0]?.poses.at(-1).t >= 60; }, null, { timeout: 20000 });
  const [m, deg] = await p.evaluate(() => { const { S } = globalThis.__azb, q = S.pred.tracks.find(t => t.alt === 'current').poses.find(x => x.t === 60), rt = S.rt, t0 = rt.state.t; while (rt.state.t < t0 + 60) rt.step(); return [Math.hypot(q.n - rt.state.n, q.e - rt.state.e), Math.abs(q.psi - rt.state.psi) * 57.3]; });
  ok(m < 1 && deg < 1, `${m.toFixed(1)} m and ${deg.toFixed(1)}° out`);
});
probe('FORECAST', 'a yacht drifting onto a moored neighbour is warned of it before she touches', async open => {
  const p = await open('?scenario=mbm-bowin'); await p.waitForFunction(() => globalThis.__azb.S.rt.traffic.length);
  await p.evaluate(() => { const { S } = globalThis.__azb, me = S.rt.state, far = a => Math.hypot(a.n - me.n, a.e - me.e), t = S.rt.traffic.map(x => x.st).sort((a, b) => far(a) - far(b))[0], c = Math.cos(t.psi), n = Math.sin(t.psi), d = 24;
    const k = [1, -1].map(k => ({ n: t.n + k * d * c, e: t.e + k * d * n })).sort((a, b) => far(a) - far(b))[0]; S.pred.mode = 1; Object.assign(me, { n: k.n, e: k.e, psi: Math.atan2(t.e - k.e, t.n - k.n), u: 0.35, v: 0, r: 0 }); S.cmd.pods.forEach(x => (x.rpm = 0)); me.pods.forEach(x => (x.rpm = 0)); });
  await p.waitForFunction(() => globalThis.__azb.S.pred.tracks.some(t => /^collision with Moored/.test(t.hit?.with ?? '')), null, { timeout: 8000 });
  const [touched, s] = await p.evaluate(() => [globalThis.__azb.S.rt.contactLog.length, globalThis.__azb.S.pred.tracks[0].contactT]); ok(!touched && s > 2, `${touched} touches, ${s} s ahead`);
  await p.waitForFunction(() => /Predicted contact/.test([...document.querySelectorAll('#alerts-shown .flag:not([hidden])')].map(b => b.textContent).join(' ')), null, { timeout: 20000 });
  ok(!await p.evaluate(() => globalThis.__azb.S.rt.contactLog.length), 'said only once she touched');
});

// ---------------------------------------------------------------- P5-04: names, groups and states
probe('P5-04a', 'every chip and console button is called by the word on it first, and the word follows its state', async open => {
  const wrong = p => p.evaluate(() => [...document.querySelectorAll('.mapbtns .mb:not(.zoom .mb), .tray .cb, .tray .head')].filter(b => b.getClientRects().length && b.textContent.trim() && b.getAttribute('aria-label') && !b.getAttribute('aria-label').startsWith(b.textContent.trim())).map(b => `${b.textContent.trim()} is called ${b.getAttribute('aria-label')}`));
  const p = await open('?scenario=quai27&ship=spirit'), name = id => p.getAttribute('#' + id, 'aria-label'); await p.waitForTimeout(400); ok(!(await wrong(p)).length, (await wrong(p)).join());
  await p.click('#b-3d'); ok(/^SPLIT: .*view/.test(await name('b-3d')), await name('b-3d')); for (let i = 0; i < 4; i++) await p.click('#b-cam'); ok(/^PODS: 3D camera: .*pods/.test(await name('b-cam')), await name('b-cam')); await p.click('#b-3d'); await p.click('#b-3d');
  await p.click('#b-pred'); ok(/^PRED\+IF: /.test(await name('b-pred')), await name('b-pred')); await p.click('#b-view'); ok(/^HEAD-UP: /.test(await name('b-view')), await name('b-view')); await p.click('#b-mode'); ok(/^INDEP: /.test(await name('b-mode')), await name('b-mode'));
  await p.evaluate(() => { globalThis.__azb.S.rt.anchor(0, 'letgo'); }); await p.waitForFunction(() => /An anchor is down/.test(document.getElementById('b-anchor').getAttribute('aria-label')), null, { timeout: 5000 }); ok(!(await wrong(p)).length, (await wrong(p)).join());
  for (const ship of ['ropax', 'hsc-cat', 'rotor-tug', 'my50']) { const q = await open(`?scenario=trials&ship=${ship}`); await q.waitForTimeout(300); ok(!(await wrong(q)).length, (await wrong(q)).join()); await q.context().close(); }
});
probe('P5-04b', 'lines and anchors: a named group each, what is on is pressed, and the focus stays where it was when the row changes', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await p.evaluate(() => { const { S } = globalThis.__azb, t = S.berth.target; Object.assign(S.rt.state, { n: t.n, e: t.e, psi: t.psi * Math.PI / 180, u: 0, v: 0, r: 0 }); S.cmd.pods.forEach(q => { q.rpm = 0; }); S.rt.state.pods.forEach(q => { q.rpm = 0; }); });
  await p.click('#b-lines'); const names = await p.evaluate(() => [...document.querySelectorAll('#lines [role=group]')].map(g => document.getElementById(g.getAttribute('aria-labelledby')).textContent)); ok(names.length >= 8 && new Set(names).size === names.length, names.join());
  const one = names.find(n => !/^(Rig lines on:|All lines)$/.test(n)), g = p.getByRole('group', { name: one, exact: true }); await g.getByRole('button', { name: 'SEND ASHORE' }).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.activeElement.closest('.lrow')?.querySelector('.nm').textContent) === one, `the focus went to ${await at(p)}`);
  await p.waitForFunction(n => globalThis.__azb.S.rt.lines.some(l => l.name === n && l.state === 'fast'), one, { timeout: 40000 }).catch(() => {}); if (await p.evaluate(n => globalThis.__azb.S.rt.lines.some(l => l.name === n && l.state === 'fast'), one)) {
    await p.waitForTimeout(300); await g.getByRole('button', { name: 'BRAKE' }).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(200); ok(await g.getByRole('button', { name: 'BRAKE', pressed: true }).count() === 1 && await p.evaluate(() => document.activeElement.textContent) === 'BRAKE', 'BRAKE is not pressed, or the focus is gone');
  } else throw new Error('the line never came fast');
  await p.click('#b-anchor'); const a = p.getByRole('group', { name: /BOW/ }).first(); ok(await a.count() === 1, 'no anchor group'); await a.getByRole('button', { name: 'LET GO' }).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(400); ok(await a.getByRole('button', { name: 'LET GO', pressed: true }).count() === 1, 'LET GO is not pressed');
});
probe('P5-04c', 'one panel at a time; its chip says so and is lit; Esc shuts it and the focus goes back to the chip', async open => {
  const p = await open('?scenario=miami-tstage&ship=spirit'); await p.waitForTimeout(500);
  const up = () => p.evaluate(() => [...document.querySelectorAll('.panel')].filter(x => !x.hidden).map(x => x.id).join()), chips = () => p.evaluate(() => [...document.querySelectorAll('.mapbtns [aria-expanded=true]')].map(b => b.id).join());
  const all = await p.evaluate(() => [...document.querySelectorAll('.mapbtns [aria-controls^=p-]')].filter(b => b.getClientRects().length).map(b => [b.id, b.getAttribute('aria-controls')]).sort((a, b) => (a[0] === 'b-rewind') - (b[0] === 'b-rewind')));  /* last: there must be something to go back to */ ok(all.length >= 4, JSON.stringify(all));
  for (const [chip, panel] of all) { await p.waitForTimeout(chip === 'b-rewind' ? 1200 : 0); await p.click('#' + chip); ok(await up() === panel && await chips() === chip, `${chip}: ${await up()} | ${await chips()}`); }
  await p.keyboard.press('Escape'); ok(await up() === '' && await chips() === '', 'Esc after the mouse');
  for (const [chip, panel] of all) {
    await p.focus('#' + chip); await p.keyboard.press('Enter'); ok(await up() === panel, `${chip} from the keyboard: ${await up()}`); ok(await p.evaluate(id => document.getElementById(id).contains(document.activeElement), panel), `${chip}: the focus is on ${await at(p)}`);
    await p.keyboard.press('Tab'); await p.keyboard.press('Escape'); ok(await up() === '' && await at(p) === chip, `${chip}: after Esc ${await up()} | ${await at(p)}`);
  }
  await p.focus('#b-anchor'); await p.keyboard.press('Enter'); await p.focus('#p-anchor [data-close]'); await p.keyboard.press('Enter'); await p.waitForTimeout(100); ok(await up() === '' && await at(p) === 'b-anchor', `× leaves the focus on ${await at(p)}`);
  // on a phone the chip is behind MORE again by then
  const q = await open('?scenario=quai27&ship=spirit', { vp: PHONE }); await q.focus('#b-more'); await q.keyboard.press('Enter'); await q.focus('#b-anchor'); await q.keyboard.press('Enter'); ok(await q.isVisible('#p-anchor'), 'no panel on the phone'); await q.keyboard.press('Escape'); ok(!await q.isVisible('#p-anchor') && await at(q) === 'b-more', `phone: ${await at(q)}`);
});
probe('P5-04d', 'the legend, LINKED and TRANSIT are buttons: Tab and Enter work them', async open => {
  const p = await open('?scenario=trials&ship=ropax'); await p.click('#b-pred'); await p.waitForFunction(() => !document.getElementById('legend').hidden, null, { timeout: 15000 }); ok(await p.evaluate(() => document.getElementById('legend').tagName) === 'BUTTON', 'not a button');
  const ex = () => p.getAttribute('#legend', 'aria-expanded'), e0 = await ex(); await p.focus('#legend'); await p.keyboard.press('Enter'); await p.waitForTimeout(200); ok(await ex() !== e0, 'Enter'); await p.keyboard.press('Space'); await p.waitForTimeout(200); ok(await ex() === e0 && !await p.evaluate(() => globalThis.__azb.S.paused), `Space: ${e0} → ${await ex()}, focus on ${await at(p)}, paused ${await p.evaluate(() => globalThis.__azb.S.paused)}`);
  const l = p.getByRole('button', { name: /^LINKED/ }); await l.focus(); await p.keyboard.press('Enter'); ok(await p.getByRole('button', { name: /^SPLIT/ }).count() === 1, 'SPLIT'); await p.focus('.tray .lev'); await p.keyboard.press('PageUp'); const pi = await p.evaluate(() => globalThis.__azb.S.cmd.pods.map(q => q.pitch)); ok(pi[0] - pi[1] > 0.2, pi.join());
  const q = await open('?scenario=trials&ship=hsc-cat'); await q.getByRole('button', { name: /^TRANSIT/ }).focus(); await q.keyboard.press('Enter'); await q.getByRole('slider', { name: 'Joystick' }).waitFor({ timeout: 5000 }); ok(await q.getByRole('button', { name: /^JOYSTICK/ }).count() === 1, 'no joystick');
});
probe('P5-04e', 'the tables of the pilot card, the trials and the validation: every column has a name, and one that scrolls can be reached', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.click('#b-menu'); await p.click('.tabs [data-tab=settings]'); await p.evaluate(() => document.querySelectorAll('#pane-settings details').forEach(d => { d.open = true; }));
  await p.waitForFunction(() => document.querySelector('.ptable') && document.querySelector('#validation .trials') && document.querySelector('#trials thead'), null, { timeout: 50000 });
  const bad = await p.evaluate(() => [...document.querySelectorAll('.ptable, .trials')].flatMap(t => { const h = [...t.rows[0].cells], n = Math.max(...[...t.rows].map(r => r.cells.length)); return h.length === n && h.every(c => c.tagName === 'TH' && c.scope === 'col' && c.textContent.trim()) ? [] : [t.rows[0].innerText]; })); ok(!bad.length, bad.join(' | '));
  const tw = await p.evaluate(() => [...document.querySelectorAll('.tw')].filter(t => !(t.tabIndex === 0 && t.getAttribute('role') === 'region' && t.getAttribute('aria-label'))).length); ok(!tw, `${tw} without a name`);
});

// ---------------------------------------------------------------- P5-05: palettes
probe('P5-05', 'by night the console is amber on black, no blue-white anywhere in it; the light console is for the day chart only', async open => {
  const p = await open('?scenario=miami-tstage&ship=spirit', { store: { 'azb-settings': JSON.stringify({ disp: { palette: 'night' } }) } });
  // every colour of text in the console, as OKLCH through a canvas pixel
  const inks = () => p.evaluate(() => { const g = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }), out = {}; for (const e of document.querySelectorAll('.hud *, .mapbtns *, .tray *, .panel *')) { if (!e.getClientRects().length || !e.textContent.trim()) continue; const c = getComputedStyle(e).color; if (out[c]) continue; g.fillStyle = c; g.fillRect(0, 0, 1, 1); out[c] = [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); } return Object.values(out); });
  const pale = ([r, g, b]) => b > 150 && b >= r - 20;                       // white or blue-white
  await p.click('#b-lines'); const n = await inks(); ok(n.length >= 4 && !n.some(pale), `night: ${JSON.stringify(n.filter(pale))}`);
  // the instruments: no pixel of the dial or the levers is pale either
  const px = () => p.evaluate(() => { let top = 0; for (const c of document.querySelectorAll('.tray canvas')) { if (!c.width) continue; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) top = Math.max(top, Math.min(d[i], d[i + 1], d[i + 2])); } return top; });
  await p.waitForTimeout(300); ok(await px() < 130, `an instrument has a pixel at ${await px()} of 255 grey`);
  const con = () => p.evaluate(() => [document.documentElement.getAttribute('data-console'), getComputedStyle(document.querySelector('.tray')).backgroundColor].join());
  await p.click('#b-menu'); await p.click('.tabs [data-tab=settings]'); await p.evaluate(() => document.querySelectorAll('#pane-settings details').forEach(d => { d.open = true; }));
  await p.click('#seg-con [data-v=light]'); ok(/^,/.test(await con()), `light by night: ${await con()}`); await p.click('#seg-pal [data-v=dusk]'); ok(/^,/.test(await con()), `light at dusk: ${await con()}`);
  await p.click('#seg-pal [data-v=day]'); ok(/^light/.test(await con()), `day: ${await con()}`); await p.click('#b-close'); await p.waitForTimeout(400); ok(await px() > 200, 'the instruments kept their dark dress');
  await p.waitForTimeout(2300); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(/^light/.test(await con()), 'not kept');
});
probe('P5-05', 'auto follows the device, and the light console goes with it', async open => {
  const p = await open('?scenario=trials&ship=spirit', { store: { 'azb-settings': JSON.stringify({ disp: { palette: 'auto', dayConsole: 'light' } }) } }), con = () => p.evaluate(() => document.documentElement.getAttribute('data-console'));
  const comes = v => p.waitForFunction(v => document.documentElement.getAttribute('data-console') === v, v, { timeout: 10000 }).then(() => true, () => false);
  await p.emulateMedia({ colorScheme: 'light' }); ok(await comes('light'), `light device: ${await con()}`); await p.emulateMedia({ colorScheme: 'dark' }); ok(await comes(null), `dark device: ${await con()}`);
});

// ---------------------------------------------------------------- P5-06: type, cues that are not a colour, forced colours, zoom
// The smallest text in sight outside the chart, and the smallest one written on an instrument, in px; with whose it is.
const smallest = async p => {
  await p.evaluate(() => { globalThis.__txt = [99, '']; const g = CanvasRenderingContext2D.prototype, was = g.__fill ??= g.fillText; g.fillText = function (t, ...a) { if (this.canvas.closest?.('.tray, .ais, .panel')) { const px = parseFloat(/([\d.]+)px/.exec(this.font)?.[1] ?? 99); if (px < globalThis.__txt[0]) globalThis.__txt = [px, `${this.canvas.className} "${t}"`]; } return was.call(this, t, ...a); }; });
  if (await p.evaluate(() => [...document.querySelectorAll('.tray canvas')].some(c => c.getClientRects().length))) await p.waitForFunction(() => globalThis.__txt[0] < 99, null, { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(300);
  return p.evaluate(() => { let html = [99, '']; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const e = w.currentNode.parentElement; if (!w.currentNode.data.trim() || !e.getClientRects().length || e.closest('.sr, .sr-only, script, style, svg')) continue; const px = parseFloat(getComputedStyle(e).fontSize); if (px < html[0]) html = [px, `${e.className || e.tagName} "${w.currentNode.data.trim().slice(0, 20)}"`]; } return { html, drawn: globalThis.__txt }; });
};
const BENCHES = [['miami-tstage', 'spirit'], ['trials', 'panamax'], ['trials', 'tanker-38k'], ['trials', 'ropax'], ['trials', 'rotor-tug'], ['trials', 'vsp-tug'], ['trials', 'hsc-cat'], ['dp', 'psv'], ['trials', 'my50']];
for (const [size, vp, touch, min] of [['desk', { width: 1280, height: 800 }, false, 12], ['phone', PHONE, true, 12.5], ['small phone', { width: 320, height: 568 }, true, 12.5]])
  probe('P5-06a', `no text under ${min} px on any console, ${size}`, async open => {
    for (const [sc, ship] of BENCHES) { const p = await open(`?scenario=${sc}&ship=${ship}`, { vp, touch }), t = await smallest(p); ok(t.html[0] >= min && t.drawn[0] >= min && t.drawn[0] < 99, `${ship}: ${JSON.stringify(t)}`); const over = await p.evaluate(() => [...document.querySelectorAll('.tray button')].filter(b => { if (!b.getClientRects().length) return false; const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().width > b.clientWidth + 1; }).map(b => b.innerText)); ok(!over.length, `${ship}: too long for the button: ${over}`); await p.close(); }
  });
probe('P5-06a', 'nor in the menu, the panels and the traffic plot; the figures that change keep their width', async open => {
  const p = await open('?scenario=miami-terminal-v&ship=spirit'); await p.click('#b-menu');
  for (const t of await p.$$eval('.tabs [data-tab]', b => b.map(x => x.dataset.tab))) { await p.click(`.tabs [data-tab=${t}]`); await p.evaluate(() => document.querySelectorAll('.pane details').forEach(d => { d.open = true; })); const m = await smallest(p); ok(m.html[0] >= 12, `${t}: ${m.html}`); }
  await p.click('#b-close'); for (const c of ['b-lines', 'b-env', 'b-ais']) { if (!await p.evaluate(id => !!document.getElementById(id)?.getClientRects().length, c)) continue; await p.click(`#${c}`); const m = await smallest(p); ok(m.html[0] >= 12 && m.drawn[0] >= 12, `${c}: ${JSON.stringify(m)}`); }
  const loose = await p.evaluate(() => [...document.querySelectorAll('.hud b, .hud .val, .tray .mono, .podread, .stat .v')].filter(e => e.getClientRects().length && /\d/.test(e.textContent) && !getComputedStyle(e).fontVariantNumeric.includes('tabular-nums')).map(e => `${e.className || e.tagName} ${e.textContent.slice(0, 16)}`)); ok(!loose.length, loose.join(' | '));
});

// what is written and dashed on the chart from here on, by canvas text and pattern
const inked = p => p.evaluate(() => { const g = CanvasRenderingContext2D.prototype, t = g.__ft ??= g.fillText, d = g.__sd ??= g.setLineDash, T = globalThis.__ink = { text: new Set(), dash: new Set() }; g.fillText = function (s, ...a) { if (this.canvas.id === 'map' || this.canvas.closest?.('.ais')) T.text.add(s); return t.call(this, s, ...a); }; g.setLineDash = function (a) { if (this.canvas.id === 'map') T.dash.add(a.map(v => Math.round(v * globalThis.__azb.S.view.scale * 10) / 10).join(' ')); return d.call(this, a); }; });
const ink = async p => { await p.waitForTimeout(600); return p.evaluate(() => ({ text: [...globalThis.__ink.text], dash: [...globalThis.__ink.dash] })); };
probe('P5-06b', 'what-if tracks: each has its own dash, the same in the legend, and its name at the end', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await inked(p); await p.evaluate(() => { globalThis.__azb.S.pred.mode = 2; });
  await p.waitForFunction(() => document.querySelectorAll('#legend .sw path').length === 5, null, { timeout: 15000 }); const i = await ink(p);
  const sw = await p.$$eval('#legend .row', r => r.filter(e => e.querySelector('.sw')).map(e => [e.querySelector('.nm').textContent, e.querySelector('path').getAttribute('stroke-dasharray')]));
  ok(new Set(sw.map(s => s[1])).size === 5, `the same dash twice: ${JSON.stringify(sw)}`); for (const [n, d] of sw) if (d) ok(i.dash.includes(d), `${n}: ${d} is not on the chart (${i.dash.join(' | ')})`);
  for (const n of ['PORT', 'STBD', 'CRASH', 'STOP', 'AS SET']) ok(i.text.includes(n), `no ${n} at the end of a track`);
});
probe('P5-06b', 'a ship that will pass too close has a "!" on the chart, on the plot and under it', async open => {
  const p = await open('?scenario=meet&ship=spirit'); await inked(p); const mine = async () => (await ink(p)).text.filter(t => /CONTAINER/.test(t));
  await p.evaluate(() => { const S = globalThis.__azb.S; S.traffic.open = true; S.traffic.sel = S.rt.traffic[0]; }); await p.click('#ais-head[aria-expanded=false]'); await p.waitForTimeout(400);
  await p.evaluate(() => { const S = globalThis.__azb.S, t = S.rt.traffic[0]; S.view.scale *= 0.35; t.st.n = S.rt.state.n + 900; t.st.e = 0; }); await p.waitForFunction(() => globalThis.__azb.S.rt.traffic[0].ais.danger, null, { timeout: 8000 });
  await p.evaluate(() => globalThis.__ink.text.clear()); const m = await mine(); ok(m.length >= 2 && m.every(t => t.startsWith('! ')), m.join(' | ')); await p.waitForFunction(() => /^! /.test(document.querySelector('.ais-info b')?.textContent ?? ''), null, { timeout: 5000 });
});

probe('P5-06c', 'in forced colours what is on is filled, every button has an edge, and the instruments keep their ground', async open => {
  const p = await open('?scenario=miami-terminal-v&ship=spirit'), sys = k => p.evaluate(k => { const d = document.createElement('i'); d.style.cssText = `forced-color-adjust:none;color:${k}`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, k);
  await p.emulateMedia({ forcedColors: 'active' }); await p.click('#b-lines'); await p.waitForTimeout(300); const hi = await sys('Highlight'), on = await sys('HighlightText');
  const look = () => p.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length && b.closest('.mapbtns, .tray, .panel, .sheet')).map(b => { const c = getComputedStyle(b); return { t: b.innerText.trim() || b.id, on: b.matches('.mb.on, .cb.on, [aria-pressed=true], .mb[aria-expanded=true], [aria-selected=true]'), bg: c.backgroundColor, ink: c.color, edge: parseFloat(c.borderTopWidth) > 0 && !/^rgba.*, 0\)$/.test(c.borderTopColor), bare: b.matches('.fold, .more, .head, .lnk, [role=tab], .scen button, .mbk') }; }));
  const check = (l, where) => { const lit = l.filter(b => b.on); ok(lit.length, `${where}: nothing is on`); for (const b of lit) ok(b.bg === hi && b.ink === on, `${where}, ${b.t}: ${b.ink} on ${b.bg}`); ok(!l.some(b => !b.on && b.bg === hi), `${where}: something that is off is filled`); const no = l.filter(b => !b.edge && !b.bare).map(b => b.t); ok(!no.length, `${where}: no edge: ${no.join(', ')}`); };
  const l = await look(); check(l, 'chart'); for (const n of ['LINES', 'FOLLOW', 'STBD', 'LINKED']) ok(l.some(b => b.t === n && b.on), `${n} is not on`);
  ok(await p.evaluate(() => [...document.querySelectorAll('.tray canvas')].every(c => !/^rgba.*, 0\)$/.test(getComputedStyle(c).backgroundColor))), 'an instrument has no ground of its own');
  await p.click('#b-menu'); await p.click('.tabs [data-tab=settings]'); await p.waitForTimeout(200); await p.evaluate(() => document.querySelectorAll('#pane-settings details').forEach(d => { d.open = true; })); check((await look()).filter(b => !/^(MENU|PAUSE)$/.test(b.t)), 'menu');
});
probe('P5-06c', 'more contrast on the device: the tokens change, on the canvases too, and back', async open => {
  const p = await open('?scenario=trials&ship=spirit', { store: { 'azb-settings': JSON.stringify({ disp: { palette: 'day' } }) } }), at = () => p.evaluate(() => [getComputedStyle(document.querySelector('.tray .lab, .tray .tag, .hud .lab')).color, globalThis.__azb.D.K.muted, globalThis.__azb.D.C.muted].join(' | '));
  const until = async f => { for (let i = 0; i < 30 && !f(await at()); i++) await p.waitForTimeout(100); return at(); }, a = await at(), all = b => a.split(' | ').every((c, i) => c !== b.split(' | ')[i]);
  await p.emulateMedia({ contrast: 'more' }); const b = await until(all); ok(all(b), `${a} before, ${b} after`); await p.emulateMedia({ contrast: 'no-preference' }); const c = await until(x => x === a); ok(c === a, `${c} after, ${a} before`);
});

// a desktop window of 1280 px at 200 and 400 % zoom, and the 320×256 of WCAG 1.4.10
for (const [width, height] of [[640, 360], [320, 180], [320, 256]]) probe('P5-06d', `zoomed until the window is ${width}×${height}: one line of readouts, MENU, PAUSE, speed and MORE, nothing over anything`, async open => {
  for (const [sc, ship] of [['miami-terminal-v', 'spirit'], ['trials', 'panamax'], ['trials', 'ropax'], ['dp', 'psv']]) {
    const p = await open(`?scenario=${sc}&ship=${ship}`, { vp: { width, height } }), low = height <= 300; await p.waitForTimeout(300);
    const out = await p.evaluate(() => [...document.querySelectorAll('.mapbtns button')].filter(b => b.getClientRects().length).map(b => b.id).join()); ok(out === 'b-menu,b-pause,b-speed,b-more', `${ship}: ${out}`);
    const hud = await box(p, '#hud'); ok(hud.h <= (low ? 30 : 60), `${ship}: the readouts are ${hud.h} px high`);
    // every control in sight: inside the window, and none over another
    const clash = () => p.evaluate(() => { const tray = document.querySelector('.tray'), t = tray.getBoundingClientRect(), es = [...document.querySelectorAll('.mapbtns button, #b-hud, .tray button, .tray input, .tray canvas')].filter(e => e.getClientRects().length && (e.id !== 'tray-fold')), bad = [];
      const rs = es.map(e => { const r = e.getBoundingClientRect(), i = tray.contains(e); return { e, l: r.left, r: r.right, t: i ? Math.max(r.top, t.top) : r.top, b: i ? Math.min(r.bottom, innerHeight) : r.bottom }; }).filter(q => q.b - q.t > 1), name = q => q.e.id || q.e.innerText || q.e.className;
      for (const [i, a] of rs.entries()) { if (a.l < -1 || a.r > innerWidth + 1 || a.t < -1 || a.b > innerHeight + 1) bad.push(`${name(a)} runs out of the window`); for (const b of rs.slice(i + 1)) if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) bad.push(`${name(a)} over ${name(b)}`); }
      return bad; });
    let c = await clash(); ok(!c.length, `${ship}: ${c.join(' | ')}`); ok(await p.evaluate(() => document.querySelector('.tray').classList.contains('folded')) === low, `${ship}: the console is ${low ? 'open' : 'folded'}`);
    if (low) {                                              // open, it stays under the chips and scrolls to its end
      await p.click('#tray-fold'); await p.waitForTimeout(300); c = await clash(); ok(!c.length, `${ship}, open: ${c.join(' | ')}`);
      const e = await p.evaluate(() => { const t = document.querySelector('.tray'), m = document.getElementById('b-menu').getBoundingClientRect(), bs = [...t.querySelectorAll('button')].filter(b => b.getClientRects().length && b.id !== 'tray-fold'), last = bs[bs.length - 1]; const top = t.getBoundingClientRect().top; last.scrollIntoView({ block: 'nearest' }); const r = last.getBoundingClientRect(); return { top, chips: m.bottom, seen: r.top >= top && r.bottom <= innerHeight + 1, last: last.innerText || last.id, side: t.scrollWidth - t.clientWidth }; });
      ok(e.top >= e.chips && e.seen && e.side <= 1, `${ship}: ${JSON.stringify(e)}`);
    }
    await p.click('#b-more'); const more = await p.evaluate(() => { const m = document.getElementById('chips-more'), r = m.getBoundingClientRect(), all = ['b-pred', 'b-view', 'b-3d', 'b-follow', 'b-anchor', 'b-place', 'b-rewind', 'b-restart', 'b-help', 'b-zin', 'b-zout'].filter(i => document.getElementById(i).parentElement.closest('#chips-more') !== m || !document.getElementById(i).getClientRects().length); return { all, r: [r.left, r.right, r.bottom], h: innerHeight, w: innerWidth, side: m.scrollWidth - m.clientWidth }; }); ok(!more.all.length && more.r[0] >= 0 && more.r[1] <= more.w && more.r[2] <= more.h && more.side <= 1, `${ship}, MORE: ${JSON.stringify(more)}`);
    const z = await p.evaluate(() => globalThis.__azb.S.view.scale); await p.click('#b-zin'); await p.click('#b-zin'); await p.waitForTimeout(300); ok(await p.evaluate(() => globalThis.__azb.S.view.scale) > z, `${ship}: + does nothing`); await p.keyboard.press('Escape');
    await p.click('#b-menu', { timeout: 3000 }); await p.waitForSelector('dialog[open]', { timeout: 3000 }); await p.close();
  }
});
probe('P5-06d', 'back at 100 % every chip is in its old place, and the console stays as it is', async open => {
  const p = await open('?scenario=miami-terminal-v&ship=spirit'), ids = () => p.evaluate(() => [...document.querySelectorAll('.mapbtns button')].map(b => b.id).join()), a = await ids();
  const size = async (width, height, home) => { await p.setViewportSize({ width, height }); await p.waitForFunction(([a, home]) => ([...document.querySelectorAll('.mapbtns button')].map(b => b.id).join() === a) === home, [a, home], { timeout: 4000 }).catch(() => {}); };
  await size(640, 360, false); ok(await ids() !== a, 'nothing moved'); await size(390, 844, false); await size(320, 180, false); await size(1280, 800, true); ok(await ids() === a, `${await ids()} after ${a}`);
});

// text on the chart; the letters and figures of the wind gauge in its corner are an instrument's
const chartText = async p => { await p.evaluate(() => { const g = CanvasRenderingContext2D.prototype, t = g.__cf ??= g.fillText, T = globalThis.__sizes = {}; g.fillText = function (s, ...a) { if (this.canvas.id === 'map' && !/^[NWC]$|^\d{3}° /.test(s)) { const px = Math.round(parseFloat(/([\d.]+)px/.exec(this.font)[1]) * 10) / 10; (T[px] ??= new Set()).add(s); } return t.call(this, s, ...a); }; }); await p.waitForTimeout(500); return p.evaluate(() => Object.entries(globalThis.__sizes).map(([px, s]) => [+px, [...s]]).sort((a, b) => a[0] - b[0])); };
probe('P5-06e', 'chart text: 11 px or more, the tenths of a sounding 9 or more; Small, Medium and Large in the settings, kept', async open => {
  const p = await open('?scenario=miami-tstage&ship=my40', { hints: 'done' }), least = {}; await p.evaluate(() => { const { S } = globalThis.__azb; S.view.scale = 0.75; S.disp.detail = 'full'; });
  for (const [v, whole] of [['s', 11], ['m', 12], ['l', 15]]) {
    await p.click('#b-menu'); await p.click('.tabs [data-tab=settings]'); await p.evaluate(v => { const b = document.querySelector(`#seg-text [data-v=${v}]`); b.closest('details').open = true; b.click(); }, v); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    const t = await chartText(p), tenths = t.filter(([, s]) => s.every(x => /^\d$/.test(x)) && s.length > 1), rest = t.filter(x => !tenths.includes(x)); least[v] = rest[0][0];
    ok(tenths.length && tenths.every(([px]) => px >= 9), `${v}: tenths at ${tenths.map(x => x[0])} px`); ok(rest.every(([px]) => px >= whole), `${v}: ${rest.filter(([px]) => px < whole).map(([px, s]) => `${px} px: ${s.slice(0, 3)}`)}`);
  }
  await p.waitForTimeout(2300); await p.reload({ waitUntil: 'load' }); await settled(p); ok(await p.evaluate(() => globalThis.__azb.S.disp.text) === 'l', 'the size is forgotten');
});

probe('P5-06f', 'less motion asked for: the chart is round at once, the wind and the sea stand still; ships and time go on', async open => {
  const p = await open('?scenario=miami-tstage&ship=spirit'), rot = () => p.evaluate(() => globalThis.__azb.S.view.rot);
  // the steps the chart takes to come round to the ship's heading, frame by frame
  const swing = () => p.evaluate(async () => { const { S } = globalThis.__azb, out = new Set(); document.getElementById('b-view').click(); for (let i = 0; i < 25; i++) { await new Promise(requestAnimationFrame); out.add(Math.round(S.view.rot * 20)); } return out.size; });
  let eased = 0; for (let i = 0; i < 3 && eased < 5; i++) { if (i) { await p.evaluate(() => document.getElementById('b-view').click()); await p.waitForTimeout(1500); } eased = await swing(); }       // a busy machine can take it in one long frame
  ok(eased > 4, `without it: ${eased} steps`); await p.evaluate(() => document.getElementById('b-view').click()); await p.waitForTimeout(1500); await p.emulateMedia({ reducedMotion: 'reduce' }); await p.waitForTimeout(200);
  const calm = await swing(); ok(calm <= 3 && Math.abs(await rot()) > 0.5, `with it: ${calm} steps, to ${await rot()}`);
  const q = await open('?scenario=trials&ship=lady', { vp: { width: 700, height: 420 } }), clock = () => q.evaluate(() => globalThis.__azb.v3.water.u.clock.value); await in3d(q);
  let a = await clock(); await q.waitForFunction(a => globalThis.__azb.v3.water.u.clock.value > a, a, { timeout: 15000 }); await q.emulateMedia({ reducedMotion: 'reduce' }); await q.waitForTimeout(500);
  a = await clock(); const t = await q.evaluate(() => globalThis.__azb.S.rt.state.t); await q.waitForFunction(t => globalThis.__azb.S.rt.state.t > t + 1, t, { timeout: 15000 }); ok(await clock() === a, `the sea went on: ${a} to ${await clock()}`);
}, true);

// ---- icons
probe('P5-07a', 'icons: drawn, one shape for a meaning, none written as a character; a button with one still has its name', async open => {
  for (const [sc, ship] of [['miami-tstage', 'spirit'], ['dp', 'psv'], ['trials', 'panamax'], ['trials', 'rotor-tug']]) {
    const p = await open(`?scenario=${sc}&ship=${ship}`); await p.evaluate(() => { document.getElementById('b-place').click(); for (const e of document.querySelectorAll('.legend, .cb.more')) e.click(); }); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const uses = [...document.querySelectorAll('use')], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), glyphs = []; for (let n; (n = w.nextNode());) { const m = /[▴▾▲▼◀▶↺↻⟲⟳⚠]/.exec(n.data); if (m) glyphs.push(`${m[0]} in ${n.data.trim().slice(0, 30)}`); }
      const named = b => (b.getAttribute('aria-label') ?? b.textContent).trim(), withIcon = [...document.querySelectorAll('button')].filter(b => b.querySelector('use'));
      return { n: withIcon.length, lost: uses.filter(u => !document.querySelector(u.getAttribute('href'))).length, flat: uses.filter(u => u.closest('svg').getClientRects().length && u.closest('svg').getBoundingClientRect().width < 8).length, glyphs, nameless: withIcon.filter(b => !named(b)).length, loud: uses.map(u => u.closest('svg')).filter(s => s.getAttribute('aria-hidden') !== 'true' && !s.getAttribute('aria-label')).length, twins: withIcon.map(named).filter((x, i, a) => /5 m|°/.test(x) && a.indexOf(x) !== i) }; });
    ok(r.n > 3 && !r.lost && !r.flat && !r.glyphs.length && !r.nameless && !r.loud && !r.twins.length, `${ship}: ${JSON.stringify(r)}`); await p.close();
  }
});

probe('P5-07b', 'the row is four groups with a line between them; what is on has a tint, a border and says so; a lost ship puts RESTART beside PAUSE', async open => {
  const p = await open('?scenario=miami-tstage&ship=spirit'), groups = () => p.evaluate(() => [...document.querySelectorAll('.chiprow .set')].filter(g => g.getClientRects().length).map(g => `${g.getAttribute('aria-label')}: ${[...g.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.id.slice(2)).join(' ')}`));
  const want = ['App and simulation: menu pause speed rewind restart', 'View: pred layers view 3d follow target', 'Operations: lines tugs anchor place', 'Help and zoom: help zin zout']; ok((await groups()).join('|') === want.join('|'), (await groups()).join('|'));
  const lines = await p.evaluate(() => [...document.querySelectorAll('.chiprow .set')].filter(g => g.getClientRects().length && getComputedStyle(g, '::before').content !== 'none').length); ok(lines === 3, `${lines} lines`);
  const look = () => p.evaluate(() => { const c = id => { const s = getComputedStyle(document.getElementById(id)); return [s.backgroundColor, s.borderTopColor, s.color, document.getElementById(id).getAttribute('aria-pressed')]; }; return { on: c('b-follow'), pred: c('b-pred'), off: c('b-place'), pause: c('b-pause') }; });
  await p.click('#b-pause'); await p.mouse.move(600, 400); await p.waitForFunction(() => { const g = id => getComputedStyle(document.getElementById(id)).backgroundColor; return g('b-pause') === g('b-follow'); }, null, { timeout: 4000 }).catch(() => {}); const l = await look(); ok(l.on.join() === l.pred.join() && l.on.join() === l.pause.join() && l.on[3] === 'true' && l.on[0] !== l.off[0] && l.on[1] !== l.off[1] && l.on[2] !== l.off[2], JSON.stringify(l));
  await p.click('#b-pause'); await p.focus('#b-restart'); await p.evaluate(() => { globalThis.__azb.S.rt.damage.lost = 'capsized'; }); await p.waitForFunction(() => document.getElementById('b-pause').nextElementSibling.id === 'b-restart', null, { timeout: 5000 }); ok(await p.evaluate(() => document.activeElement.id) === 'b-restart', `moved, and the focus is on ${await p.evaluate(() => document.activeElement.id)}`);
  const q = await open('?scenario=quai27&ship=spirit', { vp: PHONE, touch: true }), row = () => q.evaluate(() => [...document.querySelectorAll('.chiprow .mb')].filter(b => b.getClientRects().length).map(b => b.id.slice(2)).join(' ')); ok(await row() === 'menu pause speed pred view 3d follow target', `phone: ${await row()}`);
  await q.evaluate(() => { globalThis.__azb.S.rt.damage.lost = 'capsized'; }); await q.waitForFunction(() => document.getElementById('b-pause').nextElementSibling?.id === 'b-restart', null, { timeout: 5000 }); await q.click('#b-more'); ok(await q.evaluate(() => [...document.querySelectorAll('#chips-more .mb')].map(b => b.id.slice(2)).join(' ')) === 'lines tugs anchor place layers rewind help', 'behind MORE, lost');
});

probe('P5-07c', 'the small buttons under a pod: a pair to turn it and a pair for its power, each under its caption; a magnifier before the zoom pair', async open => {
  for (const [vp, touch] of [[{ width: 1440, height: 900 }, false], [PHONE, true], [{ width: 360, height: 640 }, true]]) {
    const p = await open('?scenario=trials&ship=spirit', { vp, touch }), r = await p.evaluate(() => [...document.querySelectorAll('.podnudge')].map(n => { const b = [...n.querySelectorAll('.nb')].map(x => x.getBoundingClientRect()), c = [...n.querySelectorAll('.cap')], mid = (a, z) => (a.left + z.right) / 2; return c.map((x, i) => { const q = x.getBoundingClientRect(); return { t: x.textContent, off: Math.round(mid(q, q) - mid(b[2 * i], b[2 * i + 1])), over: q.bottom <= b[2 * i].top + 1, names: [...n.querySelectorAll('.nb')].slice(2 * i, 2 * i + 2).map(e => e.getAttribute('aria-label')).join(' / ') }; }); }));
    ok(r.length === 2 && r.every(([a, b]) => a.t === 'AZ ±5°' && b.t === 'RPM' && Math.abs(a.off) < 4 && Math.abs(b.off) < 6 && a.over && b.over && /azimuth.*anticlockwise \/ .*azimuth.* clockwise/.test(a.names) && /rpm down \/ .*rpm up/.test(b.names)), `${vp.width}: ${JSON.stringify(r)}`);
    if (!touch) ok(await p.isVisible('.zoom use'), 'no magnifier'); await p.close();
  }
});

probe('P5-07d', 'a percentage is written one way everywhere, a state in capitals, and a message and its buttons as a sentence', async open => {
  const squeezed = p => p.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), bad = []; for (let n; (n = w.nextNode());) if (!/^(STYLE|SCRIPT)$/.test(n.parentElement.tagName) && /\d%/.test(n.data)) bad.push(n.data.trim().slice(0, 60)); for (const e of document.querySelectorAll('[aria-label],[title],[aria-valuetext]')) for (const a of ['aria-label', 'title', 'aria-valuetext']) if (/\d%/.test(e.getAttribute(a) ?? '')) bad.push(e.getAttribute(a).slice(0, 60)); return bad; });
  for (const [sc, ship] of [['quai27', 'spirit'], ['trials', 'ropax'], ['trials', 'rotor-tug'], ['trials', 'vsp-tug'], ['trials', 'hsc-cat'], ['dp', 'psv'], ['ijm-lock-in', 'spirit']]) {
    const p = await open(`?scenario=${sc}&ship=${ship}`); await p.evaluate(() => { globalThis.wrote = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { wrote.push(String(t)); return f.call(this, t, ...a); }; for (const d of document.querySelectorAll('.bench, details')) { d.classList.add('open'); d.open = true; } });
    await p.keyboard.press('ArrowUp'); await p.waitForTimeout(700); const c = await p.evaluate(() => [...new Set(wrote)].filter(t => /\d%/.test(t))), t = await squeezed(p); ok(!c.length && !t.length, `${ship}: ${[...c, ...t].join(' | ')}`);
    if (sc === 'quai27') {
      await p.click('#b-anchor'); await p.waitForTimeout(200); const st = () => p.textContent('#an-0'); ok(await st() === 'HOME', await st()); await p.evaluate(() => globalThis.__azb.S.rt.anchor(0, 'walk')); await p.waitForFunction(() => /^WALKING OUT, \d+ m$/.test(document.getElementById('an-0').textContent), null, { timeout: 5000 }).catch(() => {}); ok(/^WALKING OUT/.test(await st()), await st());
      await p.evaluate(() => globalThis.__azb.S.rt.anchor(0, 'heave')); await p.waitForFunction(() => /^(AWEIGH|HOME)/.test(document.getElementById('an-0').textContent), null, { timeout: 5000 }).catch(() => {}); ok(/^(AWEIGH|HOME)/.test(await st()), await st());
      await p.click('#b-lines'); await p.waitForTimeout(200); const row = await p.locator('#lines .lrow').first().innerText(); ok(/^Rig lines on:\s+PORT\s+STBD\s+BOTH$/.test(row.trim()), row); await p.click('#b-tugs'); await p.waitForTimeout(200); ok(/^(IDLE|REPOS|PUSH|PULL)/.test(await p.textContent('#tt-0')), await p.textContent('#tt-0'));
      await p.keyboard.press('Escape'); await p.evaluate(() => { globalThis.__azb.S.rt.state.t = 40; }); await p.keyboard.press('r'); await p.waitForFunction(() => !document.getElementById('toast').hidden, null, { timeout: 4000 }); ok(await p.textContent('#toast-act') === 'Restart', await p.textContent('#toast-act'));
    }
    if (sc === 'ijm-lock-in') { await p.click('#b-lock'); await p.waitForTimeout(400); ok(/Gates: sea (OPEN|SHUT|\d+ % OPEN) · canal (OPEN|SHUT|\d+ % OPEN)/.test(await p.textContent('#lock-state')), await p.textContent('#lock-state')); }
    await p.close();
  }
});

for (const [vp, touch] of [[{ width: 1440, height: 900 }, false], [PHONE, true], [{ width: 360, height: 640 }, true]]) probe('P5-07e', `every word on a lever, a dial or a button of a console is written whole (${vp.width} wide)`, async open => {
  for (const [ship, sc] of [['spirit'], ['kcs'], ['ropax'], ['my50'], ['hsc-cat'], ['icebreaker'], ['vsp-tug'], ['psv', 'dp']]) {
    const p = await open(`?scenario=${sc ?? 'trials'}&ship=${ship}`, { vp, touch });
    await p.evaluate(() => { globalThis.cut = {}; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...a) { const c = this.canvas; if (c.closest?.('.tray') && String(t).trim()) { const m = this.measureText(t), T = this.getTransform(), q = [[x - m.actualBoundingBoxLeft, y - m.actualBoundingBoxAscent], [x + m.actualBoundingBoxRight, y + m.actualBoundingBoxDescent]].map(([X, Y]) => [T.a * X + T.c * Y + T.e, T.b * X + T.d * Y + T.f]); const lo = Math.min(q[0][0], q[1][0]), hi = Math.max(q[0][0], q[1][0]), up = Math.min(q[0][1], q[1][1]), dn = Math.max(q[0][1], q[1][1]), k = devicePixelRatio * 1.01; if (lo < -k || hi > c.width + k || up < -k || dn > c.height + k) cut[`${t} on ${c.className || c.id || c.getAttribute('aria-label')}`] = [lo, hi, c.width, up, dn, c.height].map(Math.round); } return f.call(this, t, x, y, ...a); }; });
    await p.waitForTimeout(500); const c = await p.evaluate(() => cut); ok(!Object.keys(c).length, `${ship}: ${JSON.stringify(c)}`);
    // a small button over a word of the instrument beside it, or a word wider than its own button
    const o = await p.evaluate(() => { const vis = e => e.getClientRects().length, cs = [...document.querySelectorAll('.tray canvas')].filter(vis).map(e => e.getBoundingClientRect()), out = []; for (const b of [...document.querySelectorAll('.tray .nb, .tray .cb')].filter(vis)) { const r = b.getBoundingClientRect(); if (b.matches('.nb') && cs.some(c => Math.min(r.right, c.right) - Math.max(r.left, c.left) > 1 && Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top) > 1)) out.push(`${b.getAttribute('aria-label')} lies on an instrument`); if (b.textContent.trim()) { const g = document.createRange(); g.selectNodeContents(b); const t = g.getBoundingClientRect(); if (t.width > r.width - 2 || t.height > r.height) out.push(`${b.textContent.trim()} is ${Math.round(t.width)}×${Math.round(t.height)} in ${Math.round(r.width)}×${Math.round(r.height)}`); } } return out; }); ok(!o.length, `${ship}: ${o.join(' | ')}`); await p.close();
  }
});

probe('P5-08', 'what lies over what: one ladder; a message is over the console and under the menu; a dimmer on its rung darkens the console and lets a press through', async open => {
  const p = await open('?scenario=quai27&ship=spirit', { store: { 'azb-settings': { disp: { bright: 0.5 } } } }), z = await p.evaluate(() => Object.fromEntries(['map', 'v3d', 'legend', 'goal', 'hud', 'alerts-shown', 'p-lines', 'toast', 'sheet', 'gate', 'help'].map(id => [id, +getComputedStyle(document.getElementById(id)).zIndex]).concat([['chips', +getComputedStyle(document.querySelector('.mapbtns')).zIndex], ['tray', +getComputedStyle(document.querySelector('.tray')).zIndex]])));
  ok(JSON.stringify(z) === JSON.stringify({ map: 0, v3d: 1, legend: 20, goal: 20, hud: 25, 'alerts-shown': 25, 'p-lines': 30, toast: 40, sheet: 50, gate: 60, help: 50, chips: 20, tray: 35 }), JSON.stringify(z));
  await p.click('#b-lines'); await p.evaluate(() => dispatchEvent(new CustomEvent('azb-model-failed', { detail: 'a tug' }))); await says(p, /3D model of a tug/);
  await p.evaluate(() => { document.getElementById('dim').style.pointerEvents = 'auto'; });              // only so that it can be found by a point
  const over = () => p.evaluate(() => Object.fromEntries(['b-zero', 'hud', 'b-menu', 'toast', 'p-lines', 'dial-0'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [id, document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id]; })));
  ok(Object.values(await over()).every(x => x === 'dim'), `over them: ${JSON.stringify(await over())}`);
  await p.evaluate(() => { document.getElementById('dim').style.pointerEvents = ''; }); await p.click('#b-mode'); ok(await p.getAttribute('#b-mode', 'aria-pressed') !== 'true' || /INDEP/.test(await p.textContent('#b-mode')), 'the press did not go through');
  await p.click('#b-menu'); await p.waitForTimeout(300); const o = await p.evaluate(() => { const r = document.getElementById('toast').getBoundingClientRect(); return [r.height > 0, !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#sheet')]; }); ok(o[0] && o[1], `the message and the menu: ${o}`);
});
for (const [width, height, touch] of [[1440, 900, false], [1024, 768, false], [390, 844, true], [360, 640, true], [844, 390, true], [667, 375, true]]) probe('P5-08', `a message stands under the buttons, clear of her, the card, the alerts and the console (${width}×${height})`, async open => {
  const say = async w => { await w.evaluate(() => dispatchEvent(new CustomEvent('azb-model-failed', { detail: 'the harbour tug on the port bow' }))); await w.waitForTimeout(350); };
  const look = w => w.evaluate(() => { const b = e => { const r = e.getBoundingClientRect(); return e.hidden || !r.height ? null : [r.left, r.top, r.right, r.bottom].map(Math.round); }, id = q => b(document.getElementById(q)); return { t: id('toast'), chips: b(document.querySelector('.mapbtns')), goal: id('goal'), end: id('end'), pills: [...document.querySelectorAll('#alerts-shown > *')].map(b).filter(Boolean), tray: globalThis.__azb.D.LAY.trayTop }; });
  const hits = (a, b) => a && b && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const p = await open('?scenario=quai27&ship=spirit', { vp: { width, height }, touch, card: true }); await p.waitForTimeout(400); await say(p); const a = await look(p), s = await shipAt(p), her = [s.x - 12, s.y - 12, s.x + 12, s.y + 12];
  ok(a.t && a.t[1] >= a.chips[3] - 1 && a.t[3] <= a.tray && a.goal && (width <= 600 || !hits(a.t, a.goal)) && !a.pills.some(f => hits(a.t, f)) && !hits(a.t, her), `with the card: ${JSON.stringify({ ...a, her })}`);
  await p.click('#goal-x'); await say(p); const c = await look(p), under = Math.max(c.chips[3], ...c.pills.filter(f => c.t && f[0] < c.t[2] && f[2] > c.t[0]).map(f => f[3])); ok(c.t && (height < 500 || Math.abs((c.t[0] + c.t[2]) / 2 - width / 2) < 3) && c.t[1] - under >= 0 && c.t[1] - under < 14, `without it: ${JSON.stringify(c)}`);
  const q = await open('?scenario=canal', { vp: { width, height }, touch }); await q.evaluate(() => Object.assign(globalThis.__azb.S.rt.state, { n: 600, e: 112, u: 2 })); await q.waitForFunction(() => globalThis.__azb.S.rt.aground && !document.getElementById('end').hidden, null, { timeout: 15000 });
  await q.evaluate(() => { const { S } = globalThis.__azb; Object.assign(S.rt.state, { u: 0, v: 0, r: 0 }); S.cmd.pods.forEach(x => { x.rpm = 0; }); }); await say(q); const d = await look(q); ok(d.t && d.end && !d.pills.some(f => hits(d.t, f)) && (width <= 600 || !hits(d.t, d.end)), `aground: ${JSON.stringify(d)}`);
  await q.evaluate(() => { document.getElementById('end-x').click(); globalThis.__azb.S.rt.state.u = 0.5; }); await q.waitForFunction(() => /AGROUND/.test(document.getElementById('r-flag')?.textContent) && !document.getElementById('r-flag').hidden, null, { timeout: 8000 }); await say(q); const g = await look(q); ok(g.t && (g.pills.length || g.end) && !g.pills.some(f => hits(g.t, f)), `the alert: ${JSON.stringify(g)}`);
});

// ---------------------------------------------------------------- P5-09 (the rest of it is npm run a11y)
probe('P5-09', 'a row of the menu: its button is its title alone and takes in the whole row; More lies over it', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await p.click('#b-menu'); await p.click('#mt-places'); const row = p.locator('[data-key="place:start"] .row').first();
  ok(await row.locator('> button').textContent() === 'Open water · trials', await row.locator('> button').textContent()); ok(!await row.locator('> button').getAttribute('aria-label') && /Nothing to hit here/.test(await row.evaluate(r => r.querySelector('button').getAttribute('aria-describedby').split(' ').map(i => document.getElementById(i).textContent).join(' '))), 'described by its line');
  const hit = (x, y) => row.evaluate((r, [x, y]) => { const b = r.getBoundingClientRect(), t = document.elementFromPoint(b.x + b.width * x, b.y + b.height * y); return t?.closest('summary') ? 'more' : t?.closest('p') ? 'text' : t?.closest('button') ? 'row' : 'nothing'; }, [x, y]);
  for (const [x, y] of [[0.02, 0.5], [0.5, 0.95], [0.9, 0.9], [0.5, 0.1]]) ok(await hit(x, y) === 'row', `${x},${y}: ${await hit(x, y)}`); ok(await hit(0.98, 0.15) === 'more', 'More');
  await row.locator('summary').click(); ok(await p.isVisible('#sheet') && await row.locator('p').evaluate(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + 20, r.y + r.height / 2)); }), 'what More says can be read and marked'); await row.click({ position: { x: 6, y: 60 } }); await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'trials' && document.getElementById('sheet').hidden);
});
probe('P5-09', 'a console\'s levers have their names the moment MORE shows them; what scrolls behind it can be scrolled from the keyboard', async open => {
  const p = await open('?scenario=trials&ship=kcs', { vp: PHONE }), more = p.locator('.st-gen .cb.more'); ok(await more.isVisible(), 'no button');
  const bare = await more.evaluate(b => { b.click(); return [...document.querySelectorAll('#st-more [role=slider]')].filter(e => e.getClientRects().length && !e.getAttribute('aria-valuetext')).length; }); ok(!bare, `${bare} without`);
  const r = await p.evaluate(() => { const m = document.getElementById('st-more'); return [m.scrollHeight > m.clientHeight + 1, m.tabIndex, m.getAttribute('aria-label')]; }); ok(!r[0] || (r[1] === 0 && r[2]), JSON.stringify(r));
});

// ---------------------------------------------------------------- P6: speed and robustness. In here 3D is drawn by the processor.
/** 3D on (twice: the whole window) and prepared. */
const in3d = async (p, n = 1) => { /* and ready to be drawn */ for (let i = 0; i < n; i++) await p.evaluate(() => document.getElementById('b-3d').click()); await p.waitForFunction(() => globalThis.__azb.v3?.ready && document.getElementById('v3d-wait').hidden, null, { timeout: 90000, polling: 100 }); };
/** Milliseconds each of n frames takes, one tick each and waited for (?capture). */
const frames3d = (p, n, set) => p.evaluate(async ([n, set]) => { const a = globalThis.__azb, gl = a.v3.renderer.backend.gl, px = new Uint8Array(4), out = []; Object.assign(a.S.disp, set); if (set.cam) a.v3.cam = set.cam; for (let i = 0; i < n; i++) { const t = performance.now(); a.tick(50); gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push(performance.now() - t); await new Promise(r => setTimeout(r)); } return out; }, [n, set]);
const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1];
for (const gfx of ['low', 'high']) probe('P6-01', `3D is prepared before it is shown: no camera's first frame takes three times a warm one, and no camera or time of day has a shader left to build (${gfx})`, async open => {
  const p = await open('?scenario=quai27&ship=spirit&capture', { store: { 'azb-settings': { disp: { gfx, palette: 'day' } } }, vp: { width: 900, height: 600 } });
  await p.evaluate(() => document.getElementById('b-3d').click()); ok(await p.isVisible('#v3d-wait') && await p.textContent('#v3d-wait') === 'Preparing 3D…', 'nothing says so'); await in3d(p, 0); await frames3d(p, 4, { cam: 'bridge' });
  await p.evaluate(() => { const gl = globalThis.__azb.v3.renderer.backend.gl, link = gl.linkProgram.bind(gl); globalThis.links = 0; gl.linkProgram = x => { globalThis.links++; link(x); }; }); const built = () => p.evaluate(() => { const n = globalThis.links; globalThis.links = 0; return n; });
  for (const [name, set] of [['PORT WING', { cam: 'port' }], ['PODS', { cam: 'pods' }], ['BRIDGE again', { cam: 'bridge' }], ['PODS again', { cam: 'pods' }], ['night', { palette: 'night' }], ['day', { palette: 'day' }]]) { const [first, ...warm] = await frames3d(p, 9, set); const n = await built();
    ok(!n && (set.palette || first < 3 * mid(warm)), `${name}: ${n} shaders, ${Math.round(first)} ms, then ${warm.map(Math.round)}`); }
}, true);
probe('P6-01', 'back to the chart and in again: the 3D view is the one it was; what changed meanwhile is built when it is looked at', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await in3d(p, 2); const mark = () => p.evaluate(() => { const v = globalThis.__azb.v3; return [v.mark ??= Math.random(), v.builtFor, v.turn]; }), a = await mark();
  await p.click('#b-3d'); ok(await p.isHidden('#v3d'), 'still there'); await p.waitForTimeout(300); await in3d(p, 1); const b = await mark(); ok(a.join() === b.join(), `${a} then ${b}`);
  await p.evaluate(() => { document.getElementById('b-3d').click(); document.getElementById('b-3d').click(); }); await goTo(p, 'Swing basin'); ok((await mark())[1] === a[1], 'built behind the chart'); await in3d(p, 1); ok(/^swing\|/.test((await mark())[1]), `${await mark()}`);
}, true);

const PLACE3D = { 'azb-settings': { disp: { gfx: 'low', palette: 'day' } } };
/** Another place, by its row in the menu, and its 3D view prepared. */
const place3d = async (p, id) => { await p.evaluate(id => document.querySelector(`#scenarios [data-place="${id}"] button`).click(), id); await p.waitForFunction(id => globalThis.__azb.S.sc.id === id, id); await p.waitForTimeout(80); await in3d(p, 0); };
probe('P6-02', 'to and fro between two places in 3D: the graphics memory and the heap stay where they are', async open => {
  const p = await open('?scenario=quai27&ship=spirit&capture', { store: PLACE3D, vp: { width: 500, height: 320 } }); await in3d(p, 2); const cdp = await p.context().newCDPSession(p);
  const holds = async () => { await frames3d(p, 2, { cam: 'pods' }); await frames3d(p, 2, { cam: 'chase' }); for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage'); return { mb: usedSize / 1048576, ...await p.evaluate(() => { const r = globalThis.__azb.v3.renderer, m = r.info.memory; return { textures: m.textures, geometries: m.geometries, drawn: r._objects._renderObjects.size, shaders: r._pipelines.caches.size }; }) }; };
  for (const id of ['canal', 'quai27', 'canal', 'quai27']) await place3d(p, id); const a = await holds(); for (let i = 0; i < 12; i++) await place3d(p, i % 2 ? 'quai27' : 'canal'); const b = await holds();
  for (const k of ['textures', 'geometries', 'drawn', 'shaders']) ok(a[k] === b[k], `${k}: ${a[k]}, 12 places on ${b[k]}`); ok(b.mb - a.mb < 2, `heap: ${a.mb.toFixed(1)} MB, 12 places on ${b.mb.toFixed(1)}`);
}, true, 180);      // sixteen places made ready in 3D, where the processor may have to draw them
probe('P6-02', "3D quality turned up and down, her own fenders hung twice, a lock and back: nothing breaks and nothing is left behind", async open => {
  const p = await open('?scenario=quai27&ship=spirit&capture', { store: PLACE3D, vp: { width: 500, height: 320 } }), errors = []; p.on('pageerror', e => errors.push(e.message)); await in3d(p, 2); await frames3d(p, 2, { cam: 'chase' });
  const tex = () => p.evaluate(() => globalThis.__azb.v3.renderer.info.memory.textures), gfx = async q => { await p.evaluate(q => globalThis.__azb.v3.setQuality(q), q); await in3d(p, 0); await frames3d(p, 2, {}); return tex(); };
  const high = await gfx('high'), low = await gfx('low');       // the library's placeholder for a mirror stays from the first time on
  ok(await gfx('high') === high, `high ${high}, then ${await tex()}`); ok(await gfx('low') === low, `low ${low}, then ${await tex()}`);
  for (const n of [1, 2, 0]) { await p.evaluate(n => { globalThis.__azb.S.rt.world.shipFenders = Array.from({ length: n }, (_, i) => ({ x: i * 20, y: 16, height: 3, width: 5, k: 1, c: 0, maxDefl: 1 })); }, n); await frames3d(p, 2, {}); ok(await p.evaluate(() => globalThis.__azb.v3.shipFenderG.children.length) === n, `${n} fenders: ${errors}`); }
  await place3d(p, 'ijm-lock-in'); await frames3d(p, 2, { cam: 'bridge' }); await place3d(p, 'quai27'); await frames3d(p, 2, { cam: 'chase' }); ok(await tex() === low && !errors.length, `${await tex()} textures, ${errors}`);
}, true);

/** Whether the 3D canvas holds a picture: more than a few colours in it. */
const drawn3d = p => p.evaluate(async () => { const v = globalThis.__azb.v3, gl = v?.renderer.backend.gl; if (!gl || !v.ready) return 0; await new Promise(requestAnimationFrame); v.render(); const px = new Uint8Array(4 * 64 * 64); gl.readPixels(gl.drawingBufferWidth / 2 - 32, gl.drawingBufferHeight / 2 - 32, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, px); const n = new Set(); for (let i = 0; i < px.length; i += 4) n.add(px[i] << 16 | px[i + 1] << 8 | px[i + 2]); return n.size; });
const lose3d = (p, restore = true) => p.evaluate(async restore => { const v = globalThis.__azb.v3, x = v.renderer.backend.gl.getExtension('WEBGL_lose_context'); v.taken = true; x.loseContext(); await new Promise(r => setTimeout(r, 30)); if (restore) x.restoreContext(); }, restore);
const again3d = p => p.waitForFunction(() => { const v = globalThis.__azb.v3; return v && !v.taken && v.ready && document.getElementById('v3d-wait').hidden; }, null, { timeout: 20000, polling: 50 }).then(() => true, () => false);
probe('P6-03', 'the driver takes the 3D graphics away: the view is drawn again (3 s asked for; where the processor draws, 5, or half as long again as it took to start), with what she was doing, and can be turned by hand', async open => {
  const p = await open('?scenario=trials&ship=lady', { store: PLACE3D, vp: { width: 700, height: 420 } }), errors = []; p.on('pageerror', e => errors.push(e.message)); const t0 = Date.now(); await in3d(p, 2); const first = Date.now() - t0; ok(await drawn3d(p) > 8, `before: ${await drawn3d(p)} colours`);
  await p.click('#b-cam'); const cam = await p.evaluate(() => globalThis.__azb.S.disp.cam), t = Date.now(); await lose3d(p); ok(await again3d(p), 'no 3D again'); const ms = Date.now() - t; ok(ms < Math.max(5000, 1.5 * first), `again after ${ms} ms, the first time ${first}`);
  ok(await drawn3d(p) > 8, `after: ${await drawn3d(p)} colours`); ok(await p.evaluate(() => globalThis.__azb.v3.cam) === cam && await p.isHidden('#toast') && await p.textContent('#b-3d') !== '2D' && !errors.length, `${cam}, ${await toastText(p)}, ${errors}`);
  const yaw = () => p.evaluate(() => { const c = globalThis.__azb.v3.camera.quaternion; return c.toArray().map(v => v.toFixed(3)).join(); }), a = await yaw(); await p.mouse.move(350, 200); await p.mouse.down(); await p.mouse.move(450, 200, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(300); ok(await yaw() !== a, `drag: ${a} then ${await yaw()}`);
}, true);
probe('P6-03', 'taken away a second time at once, or no new one to be had: back to the chart, and why; 3D can be asked for again', async open => {
  const p = await open('?scenario=trials&ship=lady', { store: PLACE3D, vp: { width: 700, height: 420 } }), chart = async t => ok(await p.waitForFunction(() => /^3D was reset by the graphics driver\. Tap 3D to restart\.×?$/.test(document.getElementById('toast').textContent) && document.getElementById('v3d').hidden && document.getElementById('b-3d').textContent === '2D', null, { timeout: 9000 }).then(() => true, () => false), `${t}: ${await toastText(p)}`);
  await in3d(p, 1); await lose3d(p, false); ok(await again3d(p), 'no 3D again'); await lose3d(p, false); await chart('twice'); await in3d(p, 1); ok(await again3d(p) && await p.isVisible('#v3d'), 'not asked for again');
  await p.evaluate(() => document.getElementById('b-3d').click()); await p.evaluate(() => document.getElementById('b-3d').click()); ok(await p.isHidden('#v3d'), 'still in 3D'); await lose3d(p, false); await p.waitForTimeout(300); await in3d(p, 1); ok(await again3d(p) && await drawn3d(p) > 8, 'lost behind the chart');
  await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); await in3d(p, 1); await p.evaluate(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl|webgpu/.test(k) ? null : g.call(this, k, ...a); }; }); await lose3d(p, false); await chart('no new one');
}, true);

/** Watches the chart: how often its still part is drawn anew, and how it is laid down ('whole' px, or 'bent'). */
const watchChart = p => p.evaluate(() => { const g = CanvasRenderingContext2D.prototype, d = g.drawImage, map = document.getElementById('map'), w = globalThis.__laid = { whole: 0, bent: 0, drawn: 0 }; g.drawImage = function (c, ...a) { if (this.canvas === map && c instanceof HTMLCanvasElement && c.width > map.width) { const t = this.getTransform(); w[t.b === 0 && t.a === 1 && Number.isInteger(a[0]) && Number.isInteger(a[1]) ? 'whole' : 'bent']++; } return d.call(this, c, ...a); }; const f = g.clearRect; g.clearRect = function (...a) { if (!this.canvas.isConnected && this.canvas.width > map.width) w.drawn++; return f.apply(this, a); }; });
const laid = p => p.evaluate(() => { const w = { ...globalThis.__laid }; Object.assign(globalThis.__laid, { whole: 0, bent: 0, drawn: 0 }); return w; });
const ticks = (p, n, ms = 33) => p.evaluate(([n, ms]) => { for (let i = 0; i < n; i++) globalThis.__azb.tick(ms); }, [n, ms]);
probe('P6-04', 'the still part of the chart is drawn once and laid down on whole pixels while she is followed; again for another scale, palette, ship or size of window', async open => {
  const p = await open('?scenario=miami-terminal-v&ship=spirit&capture', { vp: { width: 1000, height: 700 } }); await p.waitForTimeout(1200); await ticks(p, 9); await watchChart(p);
  const said = async (t, f) => { const w = await laid(p); ok(f(w), `${t}: ${JSON.stringify(w)}`); };
  await ticks(p, 90); await said('followed', w => w.whole === 90 && !w.bent && !w.drawn);
  await p.evaluate(() => { globalThis.__azb.S.view.scale *= 1.1; }); await ticks(p, 1); await said('zoomed a little', w => w.bent === 1 && !w.drawn); await ticks(p, 9); await said('then at rest', w => w.drawn === 1 && w.whole >= 5);
  await p.evaluate(() => { globalThis.__azb.S.view.scale *= 1.4; }); await ticks(p, 1); await said('zoomed by a button', w => w.drawn === 1 && w.whole === 1);
  await p.evaluate(() => { const v = globalThis.__azb.S.view; v.follow = false; v.cE += 60 / v.scale; }); await ticks(p, 1); await said('dragged 60 px', w => !w.drawn && w.whole === 1); await p.evaluate(() => { const v = globalThis.__azb.S.view; v.cE += 200 / v.scale; }); await ticks(p, 1); await said('dragged 260 px', w => w.drawn === 1 && w.whole === 1);
  const water = () => p.evaluate(() => { const c = document.getElementById('map'); return [...c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data].join(); });
  await p.evaluate(() => { const s = globalThis.__azb.S; s.view.cN += 3e5; }); await ticks(p, 1); const day = await water(); await laid(p); await p.evaluate(() => { globalThis.__azb.S.disp.palette = 'night'; document.documentElement.dataset.theme = 'dark'; }); await p.waitForTimeout(50); await ticks(p, 1); ok(await water() !== day, 'night, and the same water'); await said('night', w => w.drawn === 1);
  await p.setViewportSize({ width: 900, height: 640 }); await p.waitForTimeout(100); await ticks(p, 1); await said('another window', w => w.drawn + w.whole >= 1); 
}, true);
probe('P6-04', 'head-up the chart stands still while she does, turns with her smoothly, and is drawn sharp again when she steadies', async open => {
  const p = await open('?scenario=trials&ship=lady&capture', { vp: { width: 1000, height: 700 } }); await p.click('#b-view'); await p.evaluate(() => { const s = globalThis.__azb.S.rt.state; s.u = 0; s.v = 0; s.r = 0; }); await ticks(p, 60); await watchChart(p);
  const rot = await p.evaluate(() => { const a = globalThis.__azb, out = new Set(); let off = 0; for (let i = 0; i < 300; i++) { a.S.rt.state.r = 0; a.tick(33); out.add(a.S.view.rot); off = Math.max(off, Math.abs(a.S.view.rot - a.S.rt.sensors.out.est.psi)); } return [out.size, off * 180 / Math.PI]; }), w0 = await laid(p); /* over 12 runs of the gyro's noise: 23 to 75 headings, 29 to 116 frames turned; before, every frame */ ok(rot[0] < 110 && rot[1] < 0.35 && w0.bent < 160, `steady: ${rot[0]} headings in 300 frames, ${rot[1].toFixed(2)}° off at most, ${JSON.stringify(w0)}`);
  const turn = await p.evaluate(() => { const a = globalThis.__azb, d = []; for (let i = 0; i < 200; i++) { a.S.rt.state.r = 0.01; const was = a.S.view.rot; a.tick(33); d.push((a.S.view.rot - was) * 180 / Math.PI); } return d.slice(60).sort((x, y) => x - y); }), w1 = await laid(p); ok(turn[0] > 0 && turn.at(-1) < 0.08 && w1.bent > 100 && w1.drawn < 20, `turning at 34° a minute: ${turn[0].toFixed(3)} to ${turn.at(-1).toFixed(3)}° a frame, ${JSON.stringify(w1)}`);
  await p.evaluate(() => { const a = globalThis.__azb; for (let i = 0; i < 200; i++) { a.S.rt.state.r = 0; a.tick(33); } }); await laid(p); await ticks(p, 30); const w2 = await laid(p); ok(w2.whole >= 15, `steadied: ${JSON.stringify(w2)}`);
}, true);
probe('P6-04', 'fenders and bollards: the ones leant on are drawn squeezed, and what the berth editor adds is there', async open => {
  const p = await open('?scenario=quai27&ship=lady&capture', { vp: { width: 1000, height: 700 } }), px = (n, e) => p.evaluate(([n, e]) => { const a = globalThis.__azb, [x, y] = a.D.toScr(n, e), c = document.getElementById('map'), r = a.D.DPR; return [...c.getContext('2d').getImageData(Math.round(x * r), Math.round(y * r), 1, 1).data].slice(0, 3).join(); }, [n, e]);
  const f = await p.evaluate(() => { const a = globalThis.__azb, f = a.S.sc.fenders[40]; a.S.view.follow = false; a.S.view.scale = 8; a.S.view.cN = f.n; a.S.view.cE = f.e; a.tick(33); return { n: f.n - f.nn * f.height / 2, e: f.e - f.ne * f.height / 2, i: 40 }; }); await ticks(p, 2); const idle = await px(f.n, f.e);
  const press = by => p.evaluate(([i, by]) => { const a = globalThis.__azb, c = a.S.rt.ci, was = c.fenders; a.S.paused = true; c.fenders = by ? [{ i, defl: by * a.S.sc.fenders[i].height }] : []; a.tick(100); c.fenders = was; }, [f.i, by]);
  await press(0.2); const leant = await px(f.n, f.e); await press(0); ok(leant !== idle && await px(f.n, f.e) === idle, `idle ${idle}, leant on ${leant}, after ${await px(f.n, f.e)}`);
});

const predicted = (p, ms = 15000) => p.waitForFunction(() => globalThis.__azb.S.pred.tracks?.length > 0, null, { timeout: ms }).then(() => true, () => false);
const menuDone = (p, ms = 40000) => p.waitForFunction(() => ['poster', 'trials', 'validation'].every(id => { const t = document.getElementById(id).textContent; return t && !/Computing|could not|Could not/.test(t); }), null, { timeout: ms }).then(() => true, () => false);
probe('P6-05', 'the workers are files of their own: the predictor\'s is fetched at once, the trials\' only when the menu opens', async open => {
  const got = [], p = await open('?scenario=trials&ship=lady', { fetched: got }), of = re => got.filter(f => re.test(f)).length; ok(await predicted(p), 'no prediction'); ok(of(/^predict\.worker/) === 1 && !of(/^trials\.worker/), got.join()); await p.click('#b-menu'); await p.waitForTimeout(500); ok(of(/^trials\.worker/) === 1, `menu open: ${got.join()}`); ok(await menuDone(p), 'menu not filled in');
  const main = got.find(f => /^index-.*\.js$/.test(f)), size = await p.evaluate(async m => (await (await fetch(`assets/${m}`)).arrayBuffer()).byteLength, main); ok(size < 1486824 - 500000, `${main}: ${size} bytes`);
});
probe('P6-05', 'offline after the first visit: the page, its prediction and the menu\'s trials', async open => {
  const p = await open('?scenario=quai27&ship=lady', { sw: 'allow' }); await p.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: 30000 }); await p.context().setOffline(true); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt, null, { timeout: 20000 });
  ok(await predicted(p), 'no prediction offline'); await p.evaluate(() => document.getElementById('b-menu').click()); ok(await menuDone(p), await p.textContent('#trials'));
}, true);
probe('P6-05', 'a worker whose file does not come: said, and tried again; the menu tries again when it is next opened', async open => {
  const p = await open('?scenario=canal&ship=lady', { ready: false }); let up = false; await p.route(/worker-.*\.js/, r => (up ? r.continue() : r.abort())); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(await says(p, /^The predictor could not be loaded\. Trying again\.$/), await toastText(p));
  await p.evaluate(() => document.getElementById('b-menu').click()); await p.waitForFunction(() => /Could not be loaded/.test(document.getElementById('trials').textContent), null, { timeout: 5000 }).catch(() => ok(false, 'menu says nothing')); up = true; await p.evaluate(() => { document.getElementById('b-close')?.click(); }); await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.evaluate(() => document.getElementById('b-menu').click()); ok(await menuDone(p), `again: ${(await p.textContent('#trials')).slice(0, 80)}`); await p.keyboard.press('Escape'); ok(await predicted(p, 35000), 'no prediction after all');
}, true);

/** Every word on the chart this frame with its box, live and charted; and the pairs of them that lie over each other. */
const written = p => p.evaluate(() => {
  const { D } = globalThis.__azb, m = D.marksNow(), c = document.getElementById('map'), out = D.words.map(o => ({ t: o.text, b: [o.x - o.w / 2, o.y - o.h / 2, o.x + o.w / 2, o.y + o.h / 2] }));
  for (const o of m?.aids ?? []) if (o.on) out.push({ t: o.text.lines[0][0], b: [o.x + o.text.box[0], o.y + o.text.box[1], o.x + o.text.box[2], o.y + o.text.box[3]] });
  for (const o of m?.names ?? []) if (o.on) out.push({ t: o.t, b: [o.x - o.half, o.y - 7, o.x + o.half, o.y + 7] });
  for (const o of m?.soundings ?? []) if (o.on) out.push({ t: o.whole, b: [o.x - o.half, o.y - 6, o.x + o.half, o.y + 8] });
  const on = out.filter(o => o.b[2] > 0 && o.b[0] < c.clientWidth && o.b[3] > 0 && o.b[1] < c.clientHeight), hits = [];
  on.forEach((o, i) => { for (const q of on.slice(0, i)) if (o.b[0] < q.b[2] - 0.5 && o.b[2] > q.b[0] + 0.5 && o.b[1] < q.b[3] - 0.5 && o.b[3] > q.b[1] + 0.5) hits.push(`${o.t} over ${q.t}`); });
  return { n: on.length, live: D.words.map(o => o.text), hits };
});
for (const [vp, dpr] of [[{ width: 1280, height: 800 }, 'a desk'], [{ width: 390, height: 844 }, 'a phone']]) probe('P6-06', `no word on the chart lies over another, with traffic and what-if tracks, on ${dpr}`, async open => {
  for (const [q, zoom] of [['miami-terminal-v&ship=spirit', 0.6], ['ijm-lock-in&ship=becancour', 1.5], ['ftl-newriver&ship=my50', 0.25], ['quai27&ship=lady', 1.2], ['lb-ulcv&ship=ulcv', 1], ['lalb-gates&ship=psv', 1], ['nr-andrews&ship=my50', 0.4]]) {
    const p = await open(`?scenario=${q}&capture`, { vp, store: { 'azb-settings': { traffic: 'busy', pred: { mode: 2, count: 4 }, disp: { level: 'full' } } } }).catch(() => null); if (!p) { ok(false, `${q} did not open`); continue; }
    await p.evaluate(z => { globalThis.__azb.S.view.scale *= z; }, zoom); let n = 0; for (let i = 0; i < 6; i++) { await ticks(p, 40); await p.waitForTimeout(40); const w = await written(p); n = Math.max(n, w.live.length); ok(!w.hits.length, `${q}: ${w.hits.slice(0, 3).join('; ')} (${w.n} words)`); } ok(n > 0, `${q}: no live words`); await p.close();
  }
});
probe('P6-06', 'the predicted contact is readable wherever it lies on the chart: not under the readouts, the buttons, the console or a card', async open => {
  const p = await open('?scenario=quai27&ship=my40&capture', { vp: { width: 1280, height: 800 } }); await ticks(p, 5); await offBerth(p, 0, 60, 2, -90); await p.evaluate(() => globalThis.__azb.S.cmd.pods.forEach(c => (c.rpm = 0.4))); await ticks(p, 30); await p.waitForFunction(() => { globalThis.__azb.tick(33); return globalThis.__azb.S.pred.tracks.some(t => t.contactT !== null); }, null, { timeout: 10000 });
  for (const [x, y] of [[640, 60], [640, 160], [100, 200], [1200, 420], [640, 700], [20, 480], [640, 300]]) {
    const r = await p.evaluate(([x, y]) => { const a = globalThis.__azb, v = a.S.view, q = a.S.pred.tracks.find(t => t.alt === 'current').poses.at(-1); v.follow = false; a.D.setWorld(); a.D.pin(q.n, q.e, x, y); a.tick(300); a.tick(33); const w = a.D.words.find(o => /^CONTACT/.test(o.text)); if (!w) return null; const at = [[w.x - w.w / 2 + 2, w.y], [w.x, w.y], [w.x + w.w / 2 - 2, w.y]].map(([x, y]) => document.elementFromPoint(x, y)?.id); return { x: w.x, y: w.y, at }; }, [x, y]);
    ok(r && r.at.every(id => id === 'map') && r.y < 503, `contact at ${x},${y}: ${JSON.stringify(r)}`);
  }
});
probe('P6-06', 'the key to the forecast tracks does not cover the chart\'s note', async open => {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const p = await open('?scenario=miami-terminal-v&ship=spirit', { vp, store: { 'azb-settings': { pred: { mode: 2, count: 4 } } } }); await p.waitForFunction(() => globalThis.__azb.S.pred.tracks.length > 1); await p.waitForTimeout(500);
    const r = await p.evaluate(() => { const a = globalThis.__azb, l = document.getElementById('legend').getBoundingClientRect(); return { foot: l.bottom, note: a.D.LAY.trayTop - a.D.noteTop, shown: l.width > 0 }; }); ok(r.shown && r.foot <= r.note, `${vp.width}: ${JSON.stringify(r)}`); await p.close();
  }
});
probe('P6-06', 'finding every word its place and writing the chart\'s takes at most 2 ms a frame at PortMiami', async open => {
  const p = await open('?scenario=miami-terminal-v&ship=spirit&capture', { store: { 'azb-settings': { traffic: 'busy' } } }); await p.waitForTimeout(1000); await ticks(p, 40);
  const ms = await p.evaluate(() => { const { D, tick } = globalThis.__azb, t = []; for (let i = 0; i < 120; i++) { tick(33); D.setWorld(); const a = performance.now(); D.drawChartMarks(1e6 + i * 33); t.push(performance.now() - a); } return t.sort((x, y) => x - y)[60]; }); ok(ms <= 2, `${ms.toFixed(2)} ms`);
}, true);

probe('P6-07', 'the readouts and the compass on the chart give the same wind, gust and current, whatever the gusts do', async open => {
  const p = await open('?scenario=miami-terminal-v&ship=spirit&wind=24@110&current=0.8@300&gusts=on&capture'); await p.evaluate(() => { const g = CanvasRenderingContext2D.prototype, t = g.fillText; globalThis.__said = []; g.fillText = function (s, ...a) { if (this.canvas.id === 'map') globalThis.__said.push(String(s)); return t.call(this, s, ...a); }; });
  const seen = new Set(); let gusty = 0;
  for (let i = 0; i < 60; i++) {
    const r = await p.evaluate(() => { const { tick } = globalThis.__azb; for (let k = 0; k < 12; k++) tick(50); globalThis.__said.length = 0; tick(100); const t = globalThis.__said, c = t.indexOf('C'); return { wind: t[c + 1], cur: t[c + 2], hud: document.getElementById('r-wind').textContent, hudCur: document.getElementById('r-cur').textContent }; });
    const w = /^(\d{3})° (\d+)(?: G(\d+)| kn)$/.exec(r.wind), h = /^Wind (\d{3})° (\d+) kn(?:, gusts (\d+))?, rel [+−]?\d+°$/.exec(r.hud); seen.add(r.hud); if (h?.[3]) gusty++;
    ok(w && h && w[1] === h[1] && w[2] === h[2] && w[3] === h[3] && r.hudCur === `Current est ${r.cur}`, `${r.hud} | ${r.wind} | ${r.hudCur} | ${r.cur}`); if (!w || !h) break;
  }
  ok(seen.size > 3, `the figures stand still: ${[...seen].join(' | ')}`); ok(gusty > 0, 'no gust in 40 s of a gusty wind');
});
probe('P6-07', 'another wind set from the menu is on the readouts at once, while she is held too, and nothing of the old one is left in them', async open => {
  const p = await open('?scenario=trials&ship=spirit&wind=40@200&current=1.5@90'), says = () => p.textContent('#r-wind'), soon = async re => { for (let i = 0; i < 10 && !re.test(await says()); i++) await p.waitForTimeout(100); return re.test(await says()); } /* she reads her sensors twice a second */, set = v => p.evaluate(v => { const e = document.getElementById('s-ws'); e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  await p.waitForTimeout(500); let t = await says(); ok(/^Wind (19[789]|20[0123])° (39|4[01]) kn, rel/.test(t), `at the start: ${t}`); t = await p.textContent('#r-cur'); ok(/^Current est 0(89|9[01])° 1\.[456] kn/.test(t), t);
  await set(10); ok(await soon(/^Wind \d{3}° (9|1[01]) kn, rel/), `under way: ${await says()}`);
  await p.keyboard.press('Space'); await p.waitForTimeout(300); await set(25); ok(await soon(/^Wind \d{3}° 2[3-7] kn, rel/), `held: ${await says()}`);
});

// ---------------------------------------------------------------- P7-01, P7-02: the places
probe('P7-01', 'the marina places open quietly: no contact called out in the first ten seconds, the levers in neutral where she starts stopped', async open => {
  for (const id of ['mbm-practice', 'dk-pile', 'aci-pier', 'aci-sternto']) {
    const p = await open(`?scenario=${id}`); await p.waitForFunction(i => globalThis.__azb.S.sc.id === i, id); let t = 0; const heard = new Set();
    while (t < 9.5) { await p.waitForTimeout(250); const a = await p.evaluate(() => [globalThis.__azb.S.rt.state.t, document.getElementById('alerts').textContent, globalThis.__azb.S.rt.contactLog.length]); t = a[0]; if (t < 10 && /Predicted contact/.test(a[1])) heard.add(a[1]); ok(!a[2], `${id}: touched by ${t} s`); }
    ok(!heard.size, `${id}: ${[...heard]}`); if (id === 'mbm-practice') ok(await p.evaluate(() => globalThis.__azb.S.cmd.pods.every(c => c.rpm === 0)), 'in gear'); await p.context().close();
  }
});
probe('P7-01', 'a contact ahead is held back for ten seconds from the start, and called out after them', async open => {
  const p = await open('?scenario=quai27&ship=spirit'); await p.waitForFunction(() => globalThis.__azb.S.pred.tracks.length); await p.evaluate(() => {
    const { S } = globalThis.__azb, t = [{ ...S.pred.tracks[0], contactT: 25, groundT: null }]; S.paused = true; S.pred.pending = true; Object.defineProperty(S.pred, 'tracks', { get: () => t, set() {} }); S.rt.state.t = 3;
  });
  await p.waitForTimeout(1500); ok(!/Predicted contact/.test(await p.textContent('#alerts')), 'at 3 s'); await p.evaluate(() => (globalThis.__azb.S.rt.state.t = 11)); await p.waitForTimeout(1500); const t = await p.textContent('#alerts-shown'); ok(/Predicted contact in 25 s/.test(t), t);
});
probe('P7-01', 'Dinner Key: she starts on her lines and stays there; let go, she is free', async open => {
  const p = await open('?scenario=dk-shift'); await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'dk-shift'); const fast = () => p.evaluate(() => globalThis.__azb.S.rt.lines.filter(l => l.state === 'fast').length), n = await fast(); ok(n >= 4, `${n} lines fast`);
  const at = () => p.evaluate(() => { const s = globalThis.__azb.S.rt.state; return [s.n, s.e]; }), a = await at(); await run(p, 40); const b = await at(); ok(Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.3, `moved ${Math.hypot(b[0] - a[0], b[1] - a[1])} m`); ok(await p.evaluate(() => !globalThis.__azb.S.rt.contactLog.length), 'touched');
  ok(/on her lines/.test(await p.evaluate(() => globalThis.__azb.S.sc.brief)), 'the brief'); await p.evaluate(() => { const r = globalThis.__azb.S.rt; r.lines.forEach((l, i) => l.state === 'fast' && r.letGo(i)); }); ok(await fast() === 0, 'still fast');
});
probe('P7-02', 'back into a slip: the thrusters are off, and look it; the switch gives them back', async open => {
  const p = await open('?scenario=mbm-sternin'); await p.waitForFunction(() => globalThis.__azb.S.sc.id === 'mbm-sternin'); const b = p.locator('[data-a=thr]'), dead = () => p.evaluate(() => [...document.querySelectorAll('.st-gen .btwrap input, .st-gen .btwrap button')].map(e => e.disabled)), bt = () => p.evaluate(() => globalThis.__azb.S.cmd.bt);
  await p.waitForFunction(() => /OFF/.test(document.querySelector('[data-a=thr]')?.textContent)); ok(await b.getAttribute('aria-pressed') === 'false', 'aria-pressed'); let d = await dead(); ok(d.length > 1 && d.every(Boolean), `alive: ${d}`);
  await p.keyboard.down('e'); await p.waitForTimeout(500); await p.keyboard.up('e'); ok(await bt() === 0, `E gave ${await bt()}`); await p.evaluate(() => (globalThis.__azb.S.cmd.bt = 1)); await run(p, 2); ok(await p.evaluate(() => globalThis.__azb.S.rt.state.bt === 0), 'the thruster turns');
  await b.click(); await p.waitForTimeout(200); ok(/ON/.test(await b.textContent()) && await b.getAttribute('aria-pressed') === 'true', await b.textContent()); d = await dead(); ok(d.every(x => !x), `dead: ${d}`); await p.keyboard.down('e'); await p.waitForTimeout(500); await p.keyboard.up('e'); ok(await bt() > 0.1, `E gives ${await bt()}`);
  await b.click(); await p.waitForTimeout(200); ok(await bt() === 0 && (await dead()).every(Boolean), 'off again'); await p.keyboard.press('r'); await p.waitForTimeout(500); ok(/OFF/.test(await b.textContent()), 'after RESET');
  const q = await open('?scenario=mbm-bowin'); await q.waitForFunction(() => globalThis.__azb.S.sc.id === 'mbm-bowin'); await q.waitForTimeout(300); ok(/ON/.test(await q.textContent('[data-a=thr]')) && /to starboard/.test(await q.evaluate(() => globalThis.__azb.S.sc.brief)), 'bow in'); const s = await open('?scenario=quai27'); ok(!await s.$('[data-a=thr]'), 'a switch on a ship');
});
for (const vp of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 734, height: 343 }]) probe('P7-02', `the thruster switch fits the console: ${vp.width}×${vp.height}`, async open => {
  const p = await open('?scenario=mbm-sternin', { vp, touch: vp.width < 1000 }); await p.waitForFunction(() => /OFF/.test(document.querySelector('[data-a=thr]')?.textContent)); await settled(p);
  const r = await p.evaluate(() => { const b = document.querySelector('[data-a=thr]'), q = b.getBoundingClientRect(), all = [...b.parentElement.children].filter(e => e.offsetParent).map(e => e.getBoundingClientRect()); return { seen: !!b.offsetParent, w: q.width, h: q.height, cut: b.scrollWidth > b.clientWidth + 1, out: q.right > innerWidth + 1 || q.bottom > innerHeight + 1, over: all.some((a, i) => all.some((c, j) => j > i && a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1)) }; });
  ok(r.seen && !r.cut && !r.out && !r.over && r.h >= 30, JSON.stringify(r));
});
probe('P7-02', 'a place’s own berth is not called too short for its own ship', async open => {
  for (const [id, name] of [['miami-terminal-v', /Berth H/], ['split-cruise', /Berth 26/]]) {
    const p = await open(`?scenario=${id}`); await p.waitForFunction(i => globalThis.__azb.S.sc.id === i && globalThis.__azb.S.berth.target, id); await inMenu(p, 'settings'); const l = await p.evaluate(() => [...document.querySelectorAll('option')].map(o => o.textContent).filter(t => /the scenario’s berth/.test(t)));
    ok(l.length === 1 && name.test(l[0]) && !/too short/.test(l[0]), `${id}: ${l}`); await p.context().close();
  }
});

// ---------------------------------------------------------------- P8-7: what the lock and the bridge runs found
/** The alerts and the end card that are on the screen, and what lies over them. */
const covered = p => p.evaluate(() => [...document.querySelectorAll('#alerts-shown .flag, #end, #end .x, #end .goal-go .cb')].filter(e => e.getClientRects().length).flatMap(e => {
  const r = e.getBoundingClientRect(); return [[r.left + 4, r.top + 4], [(r.left + r.right) / 2, (r.top + r.bottom) / 2], [r.right - 4, r.bottom - 4]].map(([x, y]) => document.elementFromPoint(x, y)).filter(t => !e.contains(t) && !t?.closest('#alerts-shown, #end')).map(t => `${e.id || e.className} under ${t?.closest('[id]')?.id}`);
}));
const chipOf = async (p, id) => { const e = p.locator(`#${id}`); if (!await e.isVisible()) await p.click('#b-more'); await e.click(); };
for (const [w, h] of [...SIZES.filter(([w, h]) => Math.min(w, h) > 340 || h > w), [360, 640]]) probe('P8-7', `an open panel hides neither an alert nor how it went (${w}×${h})`, async open => {
  const bad = [];
  for (const id of ['b-lock', 'b-lines', 'b-tugs']) {
    const p = await open('?capture&scenario=ijm-lock-in', { vp: { width: w, height: h }, touch: w < 900 }), tick = n => p.evaluate(n => { for (let i = 0; i < n; i++) globalThis.__azb.tick(100); }, n), said = () => p.locator('#alerts-shown .flag:visible').count();
    await tick(5); await chipOf(p, id); await p.evaluate(() => { const { S } = globalThis.__azb; S.water.lock.call(S.rt.spec, S.rt.state); }); await tick(4);
    ok(await said(), `${id}: no alert`); bad.push(...(await covered(p)).map(x => `${id}: ${x}`));
    await p.evaluate(() => { const { S } = globalThis.__azb, t = S.rt.state.t; S.rt.contactLog.unshift({ t, vn: 0.4, F: 1, hard: true, energy: 5e4, maxDefl: 0, fenders: 0, hits: [{ with: 'lock gate', t, vn: 0.4 }] }); }); await tick(4);
    ok(await p.isVisible('#end'), `${id}: no card`); bad.push(...(await covered(p)).map(x => `${id}, card: ${x}`));
    await p.click('#end-x'); await tick(2); ok(await p.isVisible(`#p-${id.slice(2)}`), `${id}: the panel went too`); await p.context().close();
  }
  ok(!bad.length, bad.join(' | ').slice(0, 700));
});
probe('P8-7', 'with the lock’s log full, the button to call it keeps its height, and the log reads from the call to its answer', async open => {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    const p = await open('?capture&scenario=ijm-lock-in', { vp: { width, height }, touch: width < 600 }), tick = n => p.evaluate(n => { for (let i = 0; i < n; i++) globalThis.__azb.tick(100); }, n);
    await tick(3); await chipOf(p, 'b-lock'); const high = () => p.evaluate(() => Math.round(document.getElementById('lock-call').getBoundingClientRect().height)), tall = await high();
    await p.click('#lock-call'); await tick(2); for (let i = 0; i < 3; i++) { await p.evaluate(() => { const { S } = globalThis.__azb; S.water.lock.call(S.rt.spec, S.rt.state); }); await tick(12); }
    ok(await high() === tall && tall >= 34, `${width}: ${tall} px, then ${await high()}`);
    const log = await p.evaluate(() => [...document.querySelectorAll('#lock-log .lk-msg')].map(e => e.classList.contains('me'))); ok(log.length === 6 && log.every((me, i) => me === (i % 2 === 0)), `${width}: ${log}`);
  }
});
probe('P8-7', 'the chart gives both waters at a lock, and one tide elsewhere', async open => {
  const note = async q => (await NOTE(await open(q))).lines.map(l => l.t).join(' · '), a = await note('?scenario=ijm-lock-in'), b = await note('?scenario=ftl-newriver');
  ok(/SEA \+0\.\d\d m · CANAL −0\.40 m/.test(a) && !/TIDE/.test(a), a); ok(/TIDE \+0\.\d\d m (FALLING|RISING)/.test(b), b);
});
probe('P8-7', 'the bridges she steers for come before those over side canals, and a set opening is written down', async open => {
  const p = await open('?capture&scenario=ftl-newriver'), tick = n => p.evaluate(n => { for (let i = 0; i < n; i++) globalThis.__azb.tick(100); }, n), names = () => p.evaluate(() => [...document.querySelectorAll('#br-list .br-name')].map(e => e.firstChild.textContent.trim()));
  await tick(3); await p.click('#b-bridge'); await tick(2); const n = await names(); ok(n.length === 5 && !n.some(x => /^Canal/.test(x)) && n.includes('SE 3rd Avenue bridge'), n.join());
  const row = () => p.locator('.br-row', { hasText: 'East Las Olas Boulevard bridge Bascule' }); await row().locator('button').click(); await tick(3); ok(/DOWN, OPENS IN 15 MIN/.test(await row().innerText()), await row().innerText());
  // up against one over a side canal, that one comes first
  await p.evaluate(() => { const { S } = globalThis.__azb, b = S.rt.bridges.find(b => b.def.side); Object.assign(S.rt.state, { n: b.def.poly[0][0] + 12, e: b.def.poly[0][1], u: 0, v: 0 }); }); await tick(2); ok(/^Canal/.test((await names())[0]), (await names()).join());
});
for (const [q, id] of [['ijm-lock-in', 'b-lock'], ['ftl-newriver', 'b-bridge']]) probe('P8-7', `on a phone ${id === 'b-lock' ? 'LOCK' : 'BRIDGES'} stands in sight, before the view; turned to a wide window it is back at its place`, async open => {
  const p = await open(`?scenario=${q}`, { vp: { width: 390, height: 844 }, touch: true }), order = () => p.evaluate(() => [...document.querySelectorAll('.chiprow .mb')].map(b => b.id));
  const at = await p.evaluate(id => { const r = document.getElementById(id).getBoundingClientRect(); return [document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.id, r.right, document.getElementById('b-more').getBoundingClientRect().left]; }, id);
  ok(at[0] === id && at[1] <= at[2], JSON.stringify(at)); let o = await order(); ok(o.indexOf(id) < o.indexOf('b-pred'), o.join());
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(200); o = await order(); ok(o.indexOf(id) > o.indexOf('b-follow') && o.indexOf('b-lines') > o.indexOf('b-follow'), o.join());
});

// ---------------------------------------------------------------- P9: the margin, what is kept, an update under way, the panels, the stick, PLACE
probe('P9-1', 'the margin is worked out only while its layer is on, wider the further ahead and in gusts', async open => {
  const p = await open('?scenario=quai27&ship=spirit&wind=25@120&gusts=on'), m = () => p.evaluate(() => globalThis.__azb.S.pred.margin); await p.waitForTimeout(2500); ok(!(await m()).length, 'worked out with the layer off');
  await p.click('#b-layers'); await p.click('#layers [data-v="margin"]'); await p.waitForFunction(() => globalThis.__azb.S.pred.margin.length > 60, null, { timeout: 15000 }); const a = await m(); ok(a.every((x, i) => !i || x >= a[i - 1]) && a[60] > 2 && a[60] < 100, `${a[10]} ${a[60]} ${a.at(-1)}`);
});
probe('P9-2', 'what is changed just before leaving is kept; after a reset it is not', async open => {
  const p = await open('?scenario=quai27'), v = () => p.evaluate(() => globalThis.__azb.S.disp.vecMin), again = async f => { await Promise.all([p.waitForNavigation(), f()]); await p.waitForFunction(() => globalThis.__azb?.S.rt); };
  await p.waitForTimeout(2200); const own = await v(); await p.evaluate(() => { globalThis.__azb.S.disp.vecMin = 6; location.reload(); }); await p.waitForTimeout(500); await p.waitForFunction(() => globalThis.__azb?.S.rt); ok(await v() === 6, `kept: ${await v()}`);
  p.on('dialog', d => d.accept()); await again(() => p.evaluate(() => document.getElementById('b-forget').click())); ok(await v() === own, `after the reset: ${await v()}`);
});
probe('P9-3', '3D after the site has been updated under an open page: the new version is offered; with only the file missing, not', async open => {
  const p = await open('?scenario=quai27'); let page = 'same'; await p.route(/\/view-.*\.js/, r => r.fulfill({ status: 404, body: '' })); await p.route(u => u.pathname === '/', async r => (page === 'same' ? r.continue() : r.fulfill({ contentType: 'text/html', body: '<script type="module" src="/assets/index-other.js"></script>' })));
  const press = () => p.evaluate(() => document.getElementById('b-3d').click()); await press(); ok(await says(p, /^3D could not be loaded/), await toastText(p)); ok(await p.evaluate(() => globalThis.__azb.S.disp.view) === '2d', 'not back at the chart');
  page = 'new'; await press(); ok(await says(p, /has been updated since this page was opened/), await toastText(p)); ok(await p.textContent('#toast-act') === 'Reload', 'the button'); await Promise.all([p.waitForNavigation(), p.click('#toast-act').catch(() => {})]);
});
probe('P9-4', 'the chart of the first place visited opens without a connection the next time', async open => {
  const p = await open('?scenario=miami-terminal-v&ship=spirit', { sw: 'allow' }); const kept = () => p.evaluate(async () => (await (await caches.open('area-data')).keys()).map(r => r.url.split('.').pop()).sort().join()); for (let i = 0; i < 60 && await kept() !== 'azc,azp'; i++) await p.waitForTimeout(500); ok(await kept() === 'azc,azp', `kept: ${await kept()}`);
  await p.context().setOffline(true); await p.reload(); await p.waitForFunction(() => globalThis.__azb?.S.rt, null, { timeout: 20000 }); ok(await p.evaluate(() => globalThis.__azb.S.sc.id) === 'miami-terminal-v', await p.evaluate(() => globalThis.__azb.S.sc.id));
}, true);
probe('P9-4', 'a new version that arrives during a run is said once it has taken over, and the button loads it; until then she goes on', async open => {
  const p = await open('?scenario=quai27&ship=spirit', { sw: 'allow' }); await p.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: 30000 }); await run(p, 60); const t = (await state(p)).t; newer = true;
  try { await p.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); }); ok(await says(p, /^SHIPSHAPE has been updated\.$/), await toastText(p)); await p.waitForTimeout(2500); ok((await state(p)).t > t, 'the page loaded itself again'); await Promise.all([p.waitForNavigation(), p.click('#toast-act')]); await p.waitForFunction(() => globalThis.__azb?.S.rt, null, { timeout: 20000 }); ok((await state(p)).t < 30, 'not loaded again'); } finally { newer = false; }
}, true);
for (const [w, h] of [[390, 844], [360, 640], [844, 390]]) probe('P9-5', `with a panel open on a phone of ${w} × ${h} she is in sight beside it`, async open => {
  const p = await open('?scenario=ijm-lock-in&ship=spirit', { vp: { width: w, height: h }, touch: true });
  for (const id of ['b-lock', 'b-lines', 'b-anchor', 'b-tugs', 'b-layers']) {
    if (!await p.evaluate(id => { const b = document.getElementById(id); if (!b.hidden) b.click(); return !b.hidden; }, id)) continue; await p.waitForTimeout(300);
    const o = await p.evaluate(() => { const { S, D } = globalThis.__azb, [x, y] = D.toScr(S.rt.state.n, S.rt.state.e), e = document.elementFromPoint(x, y); return { x, y, on: e?.id, panel: e?.closest('.panel')?.id }; }); ok(o.on === 'map', `${id}: ${JSON.stringify(o)}`);
  }
  await p.evaluate(() => document.querySelector('.panel:not([hidden]) [data-close]').click()); await p.waitForTimeout(300); const mid = await p.evaluate(() => { const { S, D } = globalThis.__azb; return [D.toScr(S.rt.state.n, S.rt.state.e)[0], D.LAY.panelTop, D.LAY.panelLeft]; }); ok(Math.abs(mid[0] - w / 2) < 60 && !mid[1] && !mid[2], `shut again: ${mid}`);
});
probe('P9-6', 'the lines panel at a lock says what the lock is doing and the surge; LOCK offers the joystick to a ship that has one', async open => {
  const p = await open('?scenario=ijm-lock-in&ship=spirit'); await p.click('#b-lines'); ok(/^Lock: waiting for a call · surge on the ship \d+ kN, \d\.\d\d ‰/.test(await p.textContent('#lines-lock')), await p.textContent('#lines-lock'));
  await p.click('#b-lock'); await p.click('#lock-joyon'); ok(JSON.stringify(await p.evaluate(() => { const { S } = globalThis.__azb; return [S.rt.lever, S.rt.dp.hdgHold]; })) === '["joy",true]', 'joystick with the heading held'); ok(!await p.isVisible('#lock-joy'), 'offered still');
  const q = await open('?scenario=ijm-lock-in&ship=panamax'); await q.click('#b-lock'); ok(!await q.isVisible('#lock-joy'), 'offered to a ship on a shaft'); const r = await open('?scenario=quai27&ship=spirit'); await r.click('#b-lines'); ok(!await r.isVisible('#lines-lock'), 'no lock here');
});
probe('P9-7', 'STICK STAYS: the joystick and its twist stay where they are let go of, until ZERO; without it they spring back', async open => {
  const p = await open('?scenario=trials&ship=spirit'); await p.click('#b-mode'); await p.click('#b-mode'); const joy = () => p.evaluate(() => { const j = globalThis.__azb.S.rt.joy; return [j.x, j.y, j.r].map(v => +v.toFixed(2)); }), c = await p.locator('#dial-0').boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2;
  const push = async () => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 20, y - 25, { steps: 3 }); const on = await joy(); await p.mouse.up(); await p.waitForTimeout(250); return [on, await joy()]; };
  let [a, b] = await push(); ok(a[0] > 0.1 && a[1] > 0.1 && !b[0] && !b[1], `springs back: ${a} ${b}`);
  await p.click('#b-stay'); [a, b] = await push(); ok(String(a) === String(b) && b[0] > 0.1, `stays: ${a} ${b}`); await p.click('#b-pos'); ok(String(await joy()) === String(b), 'another button pressed'); await p.click('#b-zero'); await p.waitForTimeout(150); ok(String(await joy()) === '0,0,0', `ZERO: ${await joy()}`);
  await push(); await p.click('#b-stay'); await p.waitForTimeout(150); ok(String(await joy()) === '0,0,0', `switched off: ${await joy()}`);
});
probe('P9-8', 'RESTART leaves the levers worked the way they were', async open => {
  const p = await open('?scenario=quai27&ship=spirit'), mode = () => p.textContent('#b-mode'), again = async () => { await run(p, 5); await p.click('#b-restart'); await p.waitForFunction(() => globalThis.__azb.S.rt.state.t < 4); await p.waitForTimeout(200); };
  await again(); ok(await mode() === 'LINKED', await mode()); await p.click('#b-mode'); await again(); ok(await mode() === 'INDEP', await mode()); await p.click('#b-mode'); await p.click('#b-hdg'); await again(); ok(await mode() === 'JOY' && await p.getAttribute('#b-hdg', 'aria-pressed') === 'false', `${await mode()}, ${await p.getAttribute('#b-hdg', 'aria-pressed')}`);
});
probe('P9-9', 'PLACE goes to a berth, a start or a bridge from its list; BRIDGES sets the tide', async open => {
  const p = await open('?scenario=ftl-newriver&ship=my50'); await p.click('#b-place'); const all = await p.evaluate(() => [...document.querySelectorAll('#st-to option')].map(o => o.textContent)); ok(all.includes('SE 3rd Avenue bridge') && all.some(t => /^Bahia Mar/.test(t)) && !all.some(t => /face \d+$|^Canal/.test(t)), all.slice(0, 40).join('; '));
  const near = f => p.evaluate(f), to = async t => { await p.selectOption('#st-to', { label: t }); await p.waitForTimeout(150); };
  await to('SE 3rd Avenue bridge'); ok(await near(() => { const { S } = globalThis.__azb, b = S.rt.bridges.find(b => b.def.name === 'SE 3rd Avenue bridge').def.poly[0]; return Math.hypot(S.view.cN - b[0], S.view.cE - b[1]); }) < 60, 'the chart is not at the bridge');
  await to('Bahia Mar · alongside the outer wharf'); ok(/^Heading \d{3}°/.test(await p.textContent('#st-hint')), await p.textContent('#st-hint')); await p.click('#st-now'); const s = await state(p), v = await near(() => { const { S } = globalThis.__azb; return [S.view.cN, S.view.cE]; }); ok(Math.hypot(s.n - v[0], s.e - v[1]) < 60 && s.t < 60, 'she is not there');
  await p.click('#b-bridge'); const tide = () => p.textContent('#br-head'), t0 = await tide(); await p.selectOption('#br-tidenow', 'lw'); await p.waitForTimeout(300); ok(await tide() !== t0 && await p.inputValue('#s-tide') === 'lw', `${t0} / ${await tide()}`);
});

// ---------------------------------------------------------------- run them, a few pages at a time
const only = process.env.ONLY?.split(','), [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number), list = probes.filter(p => !only || only.some(o => p.id.startsWith(o))).filter((_, i) => i % parts === part - 1);
let failed = 0; const lines = [];
for (const alone of [false, true]) { const todo = [...list.keys()].filter(i => list[i].alone === alone); await Promise.all(Array.from({ length: alone ? 1 : +(process.env.JOBS ?? 4) }, async () => {
  while (todo.length) {
    const i = todo.shift(), p = list[i];
    const mine = []; let err = null, timer;
    try { await Promise.race([p.fn((q, o) => open(mine, q, o)), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`timed out after ${p.limit} s`)), p.limit * 1000); })]); }
    catch (e) { err = e; failed++; }
    clearTimeout(timer); await Promise.all(mine.map(c => c.close().catch(() => {})));
    lines[i] = `${err ? 'FAIL' : ' ok '}  ${p.id}  ${p.name}${err ? `\n        ${String(err.message).split('\n')[0].slice(0, 400)}` : ''}`;
  }
})); }
console.log(lines.join('\n')); console.log(`\n${list.length - failed} of ${list.length} probes pass`);
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
