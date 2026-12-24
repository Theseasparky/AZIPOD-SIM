// Accessibility check: serves dist/, opens every reading page and the app in light and dark, then the app opened up (the
// welcome, every tab of the menu, every panel, 3D, the guide, every kind of console) in its three dresses, and runs
// axe-core on each (WCAG 2.0/2.1/2.2 A and AA, best practice, and that a control's name holds the words on it). Then the
// keyboard alone: buttons, groups, levers, dialogs, panels. Needs Playwright with Chromium.
// Run after build:all: npm run a11y. A part of it: ONLY=menu,tugs npm run a11y (the pages of the site are then left out)
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const AXE = require.resolve('axe-core/axe.min.js');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = join(DIST, p); if (!f.startsWith(DIST) || !existsSync(f) || !statSync(f).isFile()) f = join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
// every page, and the app once more with its welcome open
const pages = !process.env.ONLY, urls = !pages ? [] : readFileSync(join(DIST, 'site/urls.txt'), 'utf8').trim().split('\n').map(u => base + new URL(u).pathname).flatMap(u => (new URL(u).pathname === '/' ? [`${u}?welcome`, u] : [u]));
const browser = await chromium.launch();
let failed = 0;
for (const colorScheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ colorScheme });
  await ctx.addInitScript(() => { try { if (!location.search.includes('welcome')) localStorage.setItem('azb-gate', '1'); } catch {} });
  const page = await ctx.newPage();
  for (const u of urls) {
    await page.goto(u, { waitUntil: 'load' });
    if (new URL(u).pathname === '/') await page.waitForTimeout(1500);
    await page.addScriptTag({ path: AXE });
    const v = await page.evaluate(async () => (await globalThis.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map(x => `${x.id} (${x.impact}, ${x.nodes.length})`));
    if (v.length) { failed++; console.log(`✗ ${colorScheme} ${new URL(u).pathname}${new URL(u).search}: ${v.join('; ')}`); }
  }
  await ctx.close();
}
console.log(`${urls.length * 2 - failed} of ${urls.length * 2} page views pass`);

// ---------------------------------------------------------------- the app, opened up
// Each state on its own page, in the three dresses of the console. A press that does not land fails the state.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const DRESS = { 'dark console': { palette: 'day', dayConsole: 'dark' }, night: { palette: 'night' }, 'light console': { palette: 'day', dayConsole: 'light' } };
const PHONE = { width: 390, height: 844 }, all = p => p.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
const chip = id => async p => { if (!await p.isVisible(`#${id}`)) await p.click('#b-more'); await p.click(`#${id}`); };
const tab = id => async p => { await p.click('#b-menu'); await p.click(`#mt-${id}`); await all(p); await p.waitForTimeout(400); };
const coach = t => async p => { if (!await p.isVisible('#p-coach')) await p.click('#b-coach'); await p.click(`#ct-${t}`); await p.waitForTimeout(300); await all(p); };
/** name, query, what to do there, options: `vp`, `store`, `gate` (leave the welcome up), `card` (leave the opening card up) */
const STATES = [
  ['the welcome', '', null, { gate: true }],
  ['the opening card', '?scenario=quai27&ship=spirit', p => p.waitForSelector('#goal:not([hidden])'), { card: true }],
  ['menu, ships', '?scenario=quai27&ship=spirit', tab('ships')], ['menu, places', '?scenario=quai27&ship=spirit', tab('places')], ['menu, settings', '?scenario=quai27&ship=spirit', tab('settings')],
  ['menu on a phone', '?scenario=quai27&ship=spirit', tab('ships'), { vp: PHONE }],
  ['lines', '?scenario=quai27&ship=spirit', chip('b-lines')], ['tugs', '?scenario=quai27&ship=spirit', chip('b-tugs')], ['anchors', '?scenario=quai27&ship=spirit', chip('b-anchor')],
  ['bridges', '?scenario=ftl-newriver&ship=my50', chip('b-bridge')], ['lock', '?scenario=ijm-lock-in', chip('b-lock')],
  ['damage', '?scenario=quai27&ship=spirit', async p => { await p.evaluate(() => { const d = globalThis.__azb.S.rt.damage; d.health[0] = 0.5; d.events.push({ t: 1, text: 'PORT UNIT DAMAGED · 50 %', level: 'heavy' }); }); await p.waitForSelector('#b-dmg:not([hidden])'); await p.click('#b-dmg'); }],
  ['rewind', '?scenario=quai27&ship=spirit', async p => { await p.waitForTimeout(2500); await p.click('#b-rewind'); await p.waitForSelector('#p-replay:not([hidden])'); }],
  ['placing her', '?scenario=quai27&ship=spirit', chip('b-place')], ['a phone on its side', '?scenario=quai27&ship=spirit', null, { vp: { width: 844, height: 390 } }], ['a window at 400 %', '?scenario=quai27&ship=spirit', async p => { await p.focus('#tray-fold'); await p.keyboard.press('Enter'); await p.waitForSelector('.tray:not(.folded)'); }, { vp: { width: 320, height: 256 } }],
  ['the berth on the chart', '?scenario=quai27&ship=spirit', async p => { await tab('settings')(p); await p.click('#b-editberth'); await p.waitForSelector('#edit-bar:not([hidden])'); }],
  ['traffic', '?scenario=quai27&ship=spirit', async p => { await p.waitForSelector('#b-ais:not([hidden])'); if (await p.isHidden('#ais')) await p.click('#b-ais'); }, { settings: { traffic: 'busy' } }],
  ['the screen dimmed', '?scenario=quai27&ship=spirit', async p => { await tab('settings')(p); await p.focus('#s-bright'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); }],
  ['the layers', '?scenario=quai27&ship=spirit', async p => { await chip('b-layers')(p); await p.click('#layers [data-v="forces"]'); }], ['the readouts in full', '?scenario=quai27&ship=spirit', null, { settings: { disp: { hud: 'pro', hudOpen: true } } }], ['the readouts for a trainee', '?scenario=quai27&ship=spirit', null, { settings: { disp: { hud: 'trainee' } } }],
  ['the readouts open', '?scenario=quai27&ship=spirit', p => p.click('#b-hud')], ['help', '?scenario=quai27&ship=spirit', p => p.click('#b-help')],
  ['a ship that does not suit', '?scenario=miami-terminal-v', async p => { await p.click('#b-menu'); await p.fill('#menu-q', 'Motor yacht 40'); await p.locator('#ships .row > button', { hasText: 'Motor yacht 40 ft' }).last().click(); await p.waitForSelector('#suit[open]'); }],
  ['a message', '?scenario=quai27&ship=spirit', async p => { await p.evaluate(() => dispatchEvent(new CustomEvent('azb-model-failed', { detail: 'a tug' }))); await p.waitForSelector('#toast:not([hidden])'); }],
  ['the scorecard', '?scenario=canal', async p => { await p.evaluate(() => Object.assign(globalThis.__azb.S.rt.state, { n: 600, e: 103, u: 0.5, v: 0.7 })); await p.waitForSelector('#end:not([hidden])'); await p.click('#end-score'); await p.waitForSelector('#end-rows .see'); }],
  ['aground', '?scenario=canal', async p => { await p.evaluate(() => Object.assign(globalThis.__azb.S.rt.state, { n: 600, e: 112, u: 2 })); await p.waitForSelector('#end:not([hidden])'); }],
  ['the forecasts named', '?scenario=quai27&ship=spirit', async p => { await p.waitForSelector('#legend:not([hidden])'); await p.click('#legend'); }, { settings: { pred: { mode: 2 } } }],
...[['chart and 3D', 1], ['3D', 2]].map(([name, n]) => [name, '?scenario=quai27&ship=spirit', async p => { for (let i = 0; i < n; i++) await p.evaluate(() => document.getElementById('b-3d').click()); await p.waitForFunction(() => globalThis.__azb.v3 && !document.getElementById('v3d').hidden && document.getElementById('v3d-wait').hidden, null, { timeout: 90000 }); }]),
  ['3D being prepared', '?scenario=quai27&ship=spirit', async p => { await p.click('#b-3d'); await p.waitForSelector('#v3d-wait:not([hidden])'); await p.evaluate(() => { const w = document.getElementById('v3d-wait'); new MutationObserver(() => { if (w.hidden) w.hidden = false; }).observe(w, { attributes: true }); }); }],
  ...['hints', 'drills', 'debrief'].map(t => [`guide, ${t}`, '?scenario=quai27&ship=spirit', coach(t), { guide: true }]), ['guide on a phone', '?scenario=quai27&ship=spirit', coach('hints'), { guide: true, vp: PHONE }],
  ['MORE on a phone', '?scenario=quai27&ship=spirit', p => p.click('#b-more'), { vp: PHONE }], ['folded console on a phone', '?scenario=quai27&ship=spirit', async p => { await p.focus('#tray-fold'); await p.keyboard.press('Enter'); await p.waitForSelector('.tray.folded'); }, { vp: PHONE }],
  ...[['kcs', 'trials'], ['ropax', 'trials'], ['rotor-tug', 'trials'], ['vsp-tug', 'trials'], ['hsc-cat', 'trials'], ['psv', 'dp'], ['my50', 'trials']].flatMap(([ship, sc]) => [[`console of ${ship}`, `?scenario=${sc}&ship=${ship}`], [`console of ${ship} on a phone, opened up`, `?scenario=${sc}&ship=${ship}`, async p => { for (const b of await p.locator('.tray .more-b, .tray [aria-expanded="false"]:not(#tray-fold)').all()) if (await b.isVisible()) await b.click(); }, { vp: PHONE }]]),
];
async function open(browser, q, { vp = { width: 1280, height: 800 }, dress = {}, gate, card, guide, settings = {}, store = {} } = {}) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 600, colorScheme: 'light' });
  const put = { ...(gate ? {} : { 'azb-gate': '1' }), 'azb-met': '1', 'azb-hints': 'done', 'azb-keys-seen': '*', ...(guide ? { 'azb-guide': JSON.stringify({ on: true }) } : {}), 'azb-settings': JSON.stringify({ ...settings, disp: { ...dress, ...settings.disp } }), ...store };
  await ctx.addInitScript(put => { try { for (const [k, v] of Object.entries(put)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch {} }, put);
  const page = await ctx.newPage(); page.setDefaultTimeout(20000); await page.goto(`${base}/${q}`, { waitUntil: 'load' });
  await page.waitForFunction(() => globalThis.__azb?.S.rt && [...document.querySelectorAll('.tray [role=slider]')].every(e => !e.getClientRects().length || e.hasAttribute('aria-valuenow'))); await page.waitForTimeout(500);   // the first frame names the levers
  if (!gate && !card) await page.evaluate(() => { const x = document.getElementById('goal-x'); if (x.getClientRects().length) x.click(); });
  return page;
}
const lint = async page => {
  // colours are read as they end up, not on the way there
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => Promise.all(document.getAnimations().filter(a => a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})))));
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async tags => (await globalThis.axe.run(document, { runOnly: tags, rules: { 'label-content-name-mismatch': { enabled: true } } })).violations.map(x => `${x.id} (${x.impact}): ${x.nodes.slice(0, 4).map(n => n.target.join(' ')).join(', ')}${x.nodes.length > 4 ? ` and ${x.nodes.length - 4} more` : ''}`), TAGS);
};
const only = process.env.ONLY?.split(','), jobs = Object.entries(DRESS).flatMap(([dress, set]) => STATES.filter(([name]) => !only || only.some(o => name.includes(o))).map(([name, q, act, opt]) => async () => {
  let bad; const page = await open(browser, q, { ...opt, dress: set });
  try { await act?.(page); await page.waitForTimeout(400); bad = await lint(page); } catch (e) { bad = [String(e.message).split('\n')[0]]; }
  await page.context().close(); return bad.length ? `✗ ${name}, ${dress}: ${bad.join('; ')}` : null;
}));
/** Four at a time. */
async function all4(jobs) { const out = []; let i = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (i < jobs.length) { const k = i++; out[k] = await jobs[k](); if (out[k]) console.log(out[k]); } })); return out.filter(Boolean).length; }
const states = await all4(jobs); failed += states;
console.log(`${jobs.length - states} of ${jobs.length} states of the app pass`);

// ---------------------------------------------------------------- the keyboard alone
const here = p => p.evaluate(() => { const e = document.activeElement; return e === document.body ? 'nothing' : e.id || e.getAttribute('aria-label') || e.textContent.trim(); });
const must = (is, note) => { if (!is) throw new Error(note); };
const at = async (p, id, when) => { const h = await here(p); must(h === id, `${when}: the focus is on ${h}, not ${id}`); };
const press = async (p, id, key) => { await p.focus(`#${id}`); await p.keyboard.press(key); await p.waitForTimeout(150); };
/** Tab goes round inside this and never out of it (the browser's own bars, where the focus is on nothing, are allowed). */
const trapped = async (p, sel, n) => { const seen = new Set(); for (const k of ['Tab', 'Shift+Tab']) for (let i = 0; i < n; i++) { await p.keyboard.press(k); const o = await p.evaluate(sel => { const e = document.activeElement; return [e === document.body || !!e.closest(sel), e.id || e.textContent.trim().slice(0, 30)]; }, sel); must(o[0], `${k} left ${sel} for ${o[1]}`); seen.add(o[1]); } must(seen.size > 1, `Tab goes nowhere in ${sel}`); };
const KEYS = [
  ['Enter and Space press a button', '?scenario=quai27&ship=spirit', async p => {
    for (const key of ['Enter', 'Space']) { await press(p, 'b-pause', key); must(await p.evaluate(() => globalThis.__azb.S.paused), `${key} on PAUSE does not pause`); await press(p, 'b-pause', key); must(!await p.evaluate(() => globalThis.__azb.S.paused), `${key} on RESUME does not resume`); }
  }],
  ['Enter and Space open and shut a group and More', '?scenario=quai27&ship=spirit', async p => {
    await p.click('#b-menu'); await p.click('#mt-places');
    for (const sel of ['#scenarios details.grp:not([open]) > summary', '#scenarios .more-of > summary']) { const h = await p.locator(sel).first().elementHandle(); for (const key of ['Enter', 'Space']) for (const want of [true, false]) { await h.focus(); await p.keyboard.press(key); must(await h.evaluate(e => e.parentElement.open) === want, `${key} on ${sel}: not ${want ? 'open' : 'shut'}`); } }
  }],
  ['Enter picks a ship in the menu', '?scenario=trials&ship=spirit', async p => { await p.click('#b-menu'); await p.fill('#menu-q', '3600 TEU'); await p.locator('#ships .row:not([hidden]) > button').last().focus(); await p.keyboard.press('Enter'); await p.waitForFunction(() => globalThis.__azb.S.rt.spec.id === 'kcs'); }],
  ['the arrows move every lever, dial, wheel, joystick and slider', '?scenario=trials&ship=spirit', async p => {
    for (const [ship, sc] of [['spirit', 'trials'], ['kcs', 'trials'], ['ropax', 'trials'], ['rotor-tug', 'trials'], ['vsp-tug', 'trials'], ['hsc-cat', 'trials'], ['psv', 'dp'], ['my50', 'trials']]) {
      await p.goto(`${base}/?scenario=${sc}&ship=${ship}`); await p.waitForFunction(() => document.querySelector('.tray [role=slider][aria-valuenow]')); const n = await p.locator('.tray [role=slider], .tray input[type=range]').count(); let moved = 0;
      const modes = p.locator('.tray :is([data-m=joy], [data-m=hdg], [data-m=auto])'); // in each of its modes, where the console has them
      for (let m = 0; m < Math.max(1, await modes.count()); m++) { if (await modes.count()) { await modes.nth(m).click(); await p.waitForTimeout(600); } for (let i = 0; i < n; i++) {
        const e = p.locator('.tray [role=slider], .tray input[type=range]').nth(i); if (!await e.isVisible() || await e.evaluate(e => e.tabIndex < 0 || e.disabled)) continue;
        const now = () => e.evaluate(e => e.getAttribute('role') === 'slider' ? e.getAttribute('aria-valuetext') : e.value), a = await now(); await e.focus(); await p.keyboard.press('ArrowUp'); if (await now() === a) await p.keyboard.press('ArrowRight');
        must(await now() !== a, `${ship}: the arrows do not move ${await e.getAttribute('aria-label')} (${a})`); moved++;
      } }
      must(moved >= 2, `${ship}: only ${moved} controls reached`);
    }
  }],
  ['the welcome: Tab stays in it, Esc shuts it and leaves the focus in the app', '', async p => { await trapped(p, '#gate', 12); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('gate').open); await p.keyboard.press('Tab'); must(await here(p) !== 'nothing', 'Tab finds nothing after the welcome'); }, { gate: true }],
  ['the menu: Tab stays in it, Esc shuts it and gives the focus back', '?scenario=quai27&ship=spirit', async p => { await press(p, 'b-menu', 'Enter'); must(await p.isVisible('#sheet'), 'Enter does not open it'); await trapped(p, '#sheet', 25); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('sheet').open); await at(p, 'b-menu', 'after Esc'); }],
  ['the tabs of the menu: left and right', '?scenario=quai27&ship=spirit', async p => { await press(p, 'b-menu', 'Enter'); await p.focus('#sheet [role=tab][aria-selected=true]'); const a = await here(p); await p.keyboard.press('ArrowRight'); const b = await here(p); must(a !== b && await p.evaluate(() => document.activeElement.getAttribute('aria-selected')) === 'true', `${a} → ${b}`); await p.keyboard.press('ArrowLeft'); await at(p, a, 'back'); }],
  ['help: Tab stays in it, Esc shuts it and gives the focus back', '?scenario=quai27&ship=spirit', async p => { await press(p, 'b-help', 'Enter'); must(await p.isVisible('#help'), 'Enter does not open it'); await trapped(p, '#help', 8); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('help').open); await at(p, 'b-help', 'after Esc'); }],
  ...[['b-lines', 'p-lines'], ['b-tugs', 'p-tugs'], ['b-anchor', 'p-anchor'], ['b-coach', 'p-coach', { guide: true }], ['b-lock', 'p-lock', {}, '?scenario=ijm-lock-in'], ['b-bridge', 'p-bridge', {}, '?scenario=ftl-newriver&ship=my50']].map(([b, id, opt, q = '?scenario=quai27&ship=spirit']) => [`panel ${id}: Enter opens it and goes in, Esc shuts it and gives the focus back`, q, async p => {
    if (await p.isVisible(`#${id}`)) await p.click(`#${b}`); await press(p, b, 'Enter'); must(await p.isVisible(`#${id}`), 'Enter does not open it'); must(await p.evaluate(id => document.getElementById(id).contains(document.activeElement), id), `the focus is on ${await here(p)}`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(150); must(await p.isHidden(`#${id}`), 'Esc does not shut it'); await at(p, b, 'after Esc');
  }, opt]),
  ['MORE on a phone: Enter opens it, Esc shuts it and gives the focus back', '?scenario=quai27&ship=spirit', async p => { await press(p, 'b-more', 'Enter'); must(await p.isVisible('#chips-more'), 'Enter does not open it'); await p.keyboard.press('Tab'); must(await p.evaluate(() => !!document.activeElement.closest('#chips-more')), `Tab goes to ${await here(p)}`); await p.keyboard.press('Escape'); await p.waitForTimeout(150); must(await p.isHidden('#chips-more'), 'Esc does not shut it'); await at(p, 'b-more', 'after Esc'); }, { vp: PHONE }],
];
const keys = KEYS.filter(([name]) => !only || only.some(o => name.includes(o)));
const keyed = await all4(keys.map(([name, q, act, opt]) => async () => {
  const page = await open(browser, q, { ...opt, settings: { ...opt?.settings } }); let bad = null;
  try { await act(page); } catch (e) { bad = `✗ keyboard, ${name}: ${String(e.message).split('\n')[0]}`; }
  await page.context().close(); return bad;
})); failed += keyed;
console.log(`${keys.length - keyed} of ${keys.length} keyboard checks pass`);
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
