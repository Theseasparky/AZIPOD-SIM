// Help inside the simulator: a name and a purpose on every chip, the "?" sheet (what the buttons and the readouts mean,
// and the keys of the console in use), the words on the readouts explained where they stand, and a few hints for
// somebody new. The keys come from the console itself (stations.ts, `rows`), so the sheet cannot say something else.
import { S, pause } from './state';
import { SHIP } from '../physics/ship';
import { latUnit } from './draw';
import { toast } from '../app';
import type { KeyRow } from './stations';

const $ = (id: string) => document.getElementById(id)!;
const store = { get(k: string) { try { return localStorage.getItem(k); } catch { return null; } }, set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

// ---------------------------------------------------------------- the chips and the console's buttons
/** What each does, and its key. Their own word, which changes on some, goes in front. */
const CHIPS: Record<string, [does: string, key?: string]> = {
  'b-menu': ['ships, places and settings'],
  'b-install': ['puts SHIPSHAPE on this device as an app'],
  'b-pause': ['stops the clock and starts it again', 'Space'],
  'b-speed': ['how fast time runs: 1, 2, 4 or 8 times. Hold or right-click to go back a step', '[ ]'],
  'b-pred': ['shows where she will be. Cycles off, track, what-if', 'P'],
  'b-layers': ['ghost hulls, margin, swept path, pivot point, forces and closing speed, each on or off'],
  'b-view': ['turns the chart: north up, or her heading up', 'H'],
  'b-3d': ['chart, split screen or 3D view', 'V'],
  'b-cam': ['3D camera: bridge, port wing, starboard wing, chase, pods', 'C'],
  'b-follow': ['keeps the chart on her', 'F'],
  'b-target': ['shows the berth to make for'],
  'b-lines': ['mooring lines and their winches'],
  'b-tugs': ['orders to the assist tugs'],
  'b-anchor': ['anchors and windlass'],
  'b-place': ['puts her anywhere on the chart'],
  'b-own': ['she starts where you chose. A press brings the normal start back'],
  'b-rewind': ['back over the last three minutes'],
  'b-restart': ['back to the start of this place', 'R'],
  'b-help': ['what the buttons, readouts and keys mean', '?'],
  'b-bridge': ['clearance, air draft and calling the tender'],
  'b-lock': ['the lock master, levels and signals'],
  'b-ais': ['the ships around her'],
  'b-dmg': ['damage control: flooding, trim and list'],
  'b-coach': ['training guide: tips, steps and suggestions'],
  'b-more': ['lines, anchors, layers, rewind and the rest'],
};
const CONSOLE: Record<string, [does: string, key?: string]> = {
  'b-mode': ['how the pods are worked: linked, each on its own, or by joystick', 'M'],
  'b-zero': ['takes all power off', 'X'],
  'b-crash': ['lifts the azimuth limit, so that the pods may be turned right round at speed'],
  'b-hdg': ['the joystick keeps her heading'],
  'b-pos': ['the joystick keeps her in place'],
  'b-stay': ['the joystick stays where you let go of it'],
};
/** What a chip is lit for, where its word does not say it. */
const LIT: Record<string, () => string> = { 'b-anchor': () => (S.rt?.anchors.some(a => a.state === 'down') ? 'An anchor is down' : '') };
/** Its word, what it does and its key: the same for the eye (the tooltip) and the ear. `more` is said last. */
export function nameChip(id: string, more = LIT[id]?.() ?? '') {
  const [does, key] = CHIPS[id] ?? CONSOLE[id], b = $(id), k = key && (hers(key) ? `Shift+${key}` : key);
  const say = `${b.textContent!.trim()}: ${does}${more ? `. ${more}` : ''}${k ? ` (${k})` : ''}`;
  if (b.title === say) return;
  b.title = say; b.setAttribute('aria-label', say);
  if (k) b.setAttribute('aria-keyshortcuts', k);
}
export const nameChips = () => { for (const id in { ...CHIPS, ...CONSOLE }) if (id !== 'b-speed') nameChip(id); };

// ---------------------------------------------------------------- the words on the screen
const TERMS: [string, () => string][] = [
  ['HDG', () => 'Heading: where her bow points, in degrees from north.'],
  ['SOG', () => 'Speed over the ground, in knots.'],
  ['ROT', () => 'Rate of turn, in degrees a minute: + to starboard, − to port.'],
  ['COG', () => 'Course over the ground: the way she really moves, which wind and current take off her heading.'],
  ['STW', () => 'Speed through the water, in knots. The current is the difference from SOG.'],
  ['FWD', () => `Sideways speed of her bow, in ${latUnit()}: ◂ to port, ▸ to starboard. Shown when switched on under Settings, Display and sensors.`],
  ['AFT', () => `Sideways speed of her stern, in ${latUnit()}: ◂ to port, ▸ to starboard.`],
  ['LONG', () => `Fore-and-aft speed, in ${latUnit()}: + ahead, − astern.`],
  ['UKC', () => 'Under-keel clearance: the water left between her keel and the bottom, in metres.'],
  ['PRED', () => 'The prediction: where she will be if the levers stay as they are. PRED+IF adds what other orders would do.'],
  ['N-UP, HEAD-UP', () => 'The chart with north at the top, or with her heading at the top.'],
  ['SPLIT', () => 'The chart and the 3D view side by side. On levers, SPLIT means each works its own engine.'],
  ['FOLLOW', () => 'The chart moves with her.'],
  ['LINKED, INDEP, JOY', () => 'One lever works both pods; each pod has its own; or a joystick works pods and bow thruster together.'],
  ['AH, AS', () => 'Ahead and astern.'],
  ['AUTO-T', () => 'Automatic tension: the mooring winch heaves in or pays out by itself to keep a light pull on the line.'],
  ['MLLW', () => 'Mean lower low water: the average of the lower low tide of each day. US charts give depths below it.'],
];
const term = (t: string) => TERMS.find(x => x[0] === t)?.[1]();

/** The readouts say what they are: at the mouse, or under a finger held on one. */
function initGloss() {
  const hud = $('hud'), box = $('gloss');
  let timer = 0, held = false, over: Element | null = null;
  const hide = () => { clearTimeout(timer); box.hidden = true; };
  const cellOf = (e: Event) => { const c = (e.target as Element).closest('.cell'), t = c?.querySelector<HTMLElement>('.lab')?.dataset.term ?? ''; return c && term(t) ? [c, t] as const : null; };
  const show = (c: Element, t: string) => {
    box.innerHTML = `<b>${esc(t)}</b> ${esc(term(t)!)}`; box.hidden = false;
    const r = c.getBoundingClientRect(), w = box.offsetWidth;
    box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left - 8))}px`; box.style.top = `${r.bottom + 4}px`;
  };
  const soon = (e: PointerEvent, ms: number, then = () => {}) => { const c = cellOf(e); clearTimeout(timer); if (c) timer = window.setTimeout(() => { show(...c); then(); }, ms); return c; };
  hud.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const c = cellOf(e)?.[0] ?? null; if (c && c === over) return;       // the same one still: its figure has changed under the mouse
    over = c; if (!soon(e, 350)) hide();
  });
  hud.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { clearTimeout(timer); timer = window.setTimeout(hide, 200); over = null; } });
  box.addEventListener('pointerenter', () => clearTimeout(timer)); box.addEventListener('pointerleave', hide);
  hud.addEventListener('pointerdown', e => { held = false; hide(); if (e.pointerType !== 'mouse') soon(e, 450, () => { held = true; }); });
  for (const t of ['pointerup', 'pointercancel'] as const) hud.addEventListener(t, () => { if (!held) clearTimeout(timer); });
  hud.addEventListener('contextmenu', e => { if (cellOf(e)) e.preventDefault(); });
  hud.addEventListener('click', e => { if (held) { held = false; e.stopImmediatePropagation(); } else hide(); }, true);      // a hold is not a press
  document.addEventListener('pointerdown', e => { if (!hud.contains(e.target as Node) && !box.contains(e.target as Node)) hide(); }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); }, true);
}

// ---------------------------------------------------------------- the "?" sheet
let rows: () => readonly KeyRow[] = () => [];
/** Does the console in use have this key for itself? */
const hers = (k: string) => rows().some(r => r.k.includes(k.toLowerCase()));
const FACE: Record<string, string> = { arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→' };
const caps = (k: readonly string[]) => k.map(x => `<kbd>${esc(FACE[x] ?? (x.length === 1 ? x.toUpperCase() : x))}</kbd>`).join(' ');
const everywhere = (): KeyRow[] => {
  const own = (k: string) => (hers(k) ? [`Shift+${k.toUpperCase()}`] : [k]);
  return [
    { k: ['Space'], say: 'Stop the clock, start it again' }, { k: ['[', ']'], say: 'Time slower, faster' }, { k: own('r'), say: 'Restart this place' },
    { k: ['p'], say: 'Prediction: off, track, what-if' }, { k: ['h'], say: 'North up, heading up' }, { k: own('f'), say: 'Follow her' },
    { k: ['v'], say: 'Chart, split screen, 3D' }, { k: own('c'), say: '3D camera' }, { k: ['?'], say: 'This sheet' }, { k: ['Esc'], say: 'Close what is open' },
  ];
};
const table = (rs: readonly KeyRow[]) => `<dl class="keys">${rs.map(r => `<div><dt>${caps(r.k)}</dt><dd>${esc(r.say)}</dd></div>`).join('')}</dl>`;
const words = (rs: [string, string][]) => `<dl class="words">${rs.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl>`;
const typing = () => matchMedia('(any-hover: hover) and (any-pointer: fine)').matches;

const sheet = () => $('help') as HTMLDialogElement;
export const helpOpen = () => sheet().open;
export function openHelp() {
  if (helpOpen()) return;
  const keys = `<h3>Keys for the ${esc(SHIP.name)}</h3>${S.disp.keys ? '' : '<p class="hint">Letters, digits and brackets are switched off: Menu, Settings, Training and guidance, Single-key shortcuts.</p>'}${table(rows())}<h3>Keys on one lever, dial or slider</h3><p>Tab goes from one control to the next. The arrows then move that one: by 5 at a time, by 1 with Shift. Page Up and Page Down move it further, 0 sets it to zero, and Home and End go to its ends.</p><h3>Keys everywhere</h3>${table(everywhere())}`;
  const touch = '<h3>By touch</h3><p>Drag a lever or a wheel by its handle. A double tap takes it back to zero, and ZERO is held for a moment. The small buttons beside a control move it one step.</p>';
  const chips = Object.keys(CHIPS).filter(id => id !== 'b-help' && id !== 'b-more' && !($(id) as HTMLButtonElement).hidden).map(id => [$(id).textContent!.trim(), CHIPS[id][0].replace(/^./, c => c.toUpperCase()) + '.'] as [string, string]);
  const rest = `<h3>Buttons along the top</h3>${words(chips)}<h3>Alerts</h3><p>They stand under the buttons, two at most and the worst first; the button with a plus sign opens the rest. Press one to put the chart on the cause. FOLLOW brings it back to her.</p><h3>Readouts and short words</h3>${words(TERMS.map(([t, d]) => [t, d()]))}`;
  $('help-body').innerHTML = typing() ? keys + rest : touch + rest + keys;
  pause.add('help'); sheet().showModal(); $('help-body').scrollTop = 0;
}

// ---------------------------------------------------------------- the keys of a console new to the player, and three hints
const HINTS = 'azb-hints', KEYS = 'azb-keys-seen';
let hinted = 0, wait = 0, consoleNew = false;
/** The first few rows in one line. */
const inShort = () => rows().slice(0, 4).map(r => `${r.k.filter(k => !k.startsWith('arrow')).map(k => k.toUpperCase()).join(' ') || '← ↑ ↓ →'} ${r.say.toLowerCase()}`).join(' · ');
const layout = () => rows().flatMap(r => r.k.filter(k => k.length === 1)).sort().join('');
/** A console has been put up: are its keys new to this player? */
export function consoleUp() { const seen = store.get(KEYS) ?? ''; consoleNew = seen !== '*' && !seen.split(' ').includes(layout()); wait = 1.5; }
const point = (id: string) => { const b = $(id); b.classList.add('hinted'); setTimeout(() => b.classList.remove('hinted'), 9000); };
const FIRST: { when(): boolean; show(): void }[] = [
  { when: () => true, show: () => tell('Drag a lever or a wheel by its handle. A double tap takes it back to zero.') },
  { when: () => S.rt.state.t > 15 && S.pred.mode > 0 && S.pred.tracks.length > 0 && S.disp.view !== '3d', show: () => { point('b-pred'); tell('The outlines ahead of her show where she will be if the levers stay as they are.'); } },
  { when: () => S.rt.state.t > 45, show: () => { point('b-menu'); tell('MENU has more ships and places. ? explains the buttons, the readouts and the keys.', { label: 'Show me', run: openHelp }); } },
];
/** Closed by its ×: no more of them. */
const tell = (text: string, act?: { label: string; run: () => void }) => toast(text, act, 9000, () => { hinted = FIRST.length; store.set(HINTS, String(hinted)); });
/** Ten times a second, with the bridge in view and nobody else speaking. */
export function tickHints(busy: boolean) {
  const card = innerHeight <= 520 && (!$('goal').hidden || !$('end').hidden);             // no room for both on a low screen
  if (busy || card || S.paused || !$('toast').hidden) { wait = Math.max(wait, 1); return; }
  if ((wait -= 0.1) > 0) return;
  const next = FIRST[hinted];
  if (consoleNew && typing() && S.disp.keys) {
    consoleNew = false; store.set(KEYS, `${store.get(KEYS) ?? ''} ${layout()}`.trim());
    if (hinted === 0) store.set(HINTS, String(hinted = 1));                    // it does the work of the first hint
    toast(`Keys for this ship: ${inShort()}.`, { label: 'All keys', run: openHelp }, 12000);
  } else if (next?.when()) { hinted++; store.set(HINTS, String(hinted)); next.show(); }
}

export function initHelp(h: { rows(): readonly KeyRow[]; changed(): void }) {
  rows = h.rows; hinted = Number(store.get(HINTS)) || 0;
  $('b-help').onclick = openHelp; $('help-x').onclick = () => sheet().close();
  sheet().onclose = () => { if (sheet().open) return; pause.drop('help'); h.changed(); };      // told a little later: it can be open again by then
  sheet().onclick = e => { if (e.target === sheet()) sheet().close(); };                  // beside it
  initGloss();
}
