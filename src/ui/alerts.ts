// The alerts over the chart: two at most, the rest behind "+N"; a press puts the chart on the cause. What a screen reader
// says is kept apart from what is shown: a countdown is read out in steps, and the way to the berth now and then.
import { Board, Latch, soon, tierOf, type Alarm } from '../alarms';
import { contactText, landing, onHerLines, touchText, wayTo, worst } from '../outcome';
import { nearestBerth } from '../physics/berths';
import type { ContactEvent, Runtime } from '../physics/runtime';
import { KN, SHIP } from '../physics/ship';
import * as D from './draw';
import { atBerth, endKind } from './endcard';
import { ordersNow } from './fold';
import { exerciseOver } from './guide';
import { ordersChanged } from './orders';
import { S, calledWithin } from './state';

const $ = (id: string) => document.getElementById(id)!;
const BERTH_EVERY = 5000;                                 // between two readings of the way to the berth [ms]
const SETTLE = 10;                                        // from the start of a run before a contact ahead is called out: nobody has had time to give an order [s]
const narrow = matchMedia('(max-width: 600px)');
/** Alerts shown at once: on an upright phone one, while the card of the place is open under them. */
const most = () => (narrow.matches && !$('goal').hidden || $('app').matches('.crowded.strip') ? 1 : 2);
const board = new Board(), near = new Latch(60, 70);      // a contact ahead: caution inside a minute
let of: Runtime | null = null, tWas = 0, all = false, look = (_n: number, _e: number) => {};
/** The water in her five seconds ago: rising, or not any more. */
let level = { t: -10, tons: 0, rising: false };
const where = new WeakMap<ContactEvent, [number, number]>();

/** All there is to say now. */
function collect(rt: Runtime): Alarm[] {
  const st = rt.state, d = rt.damage, here: [number, number] = [st.n, st.e], out: Alarm[] = [];
  // states, for as long as they last
  if (rt.damageOn && d.lost || rt.capsized) out.push({ id: 'lost', tier: 'critical', text: `SHIP LOST · ${d.lost === 'foundered' ? 'she foundered' : 'she capsized'}`, at: here });
  if (rt.aground) out.push({ id: 'aground', tier: 'critical', text: 'AGROUND · engines to stop', at: here });
  const tons = rt.damageOn ? d.water * 1.025 : 0;
  if (tons >= 1 || rt.damageOn && d.inflow > 1e-3) {
    if (st.t - level.t > 5 || st.t < level.t) level = { t: st.t, tons, rising: tons > level.tons + Math.max(1, 0.001 * tons) };
    out.push({ id: 'flooding', tier: 'critical', text: `FLOODING · ${Math.round(tons)} t in${level.rising ? ', rising' : ''}`, say: `Flooding${level.rising ? ', rising' : ''}`, at: here });
  }
  for (const a of rt.anchors) if (a.dragV > 0.05) out.push({ id: `drag ${a.name}`, tier: 'critical', text: `${a.name} ANCHOR DRAGGING`, at: a.pos ? [a.pos[0], a.pos[1]] : here, leave: 3000 });
  // an exercise that is over: how she landed, not the last nudge against the fenders
  const ex = exerciseOver(st.t);
  if (ex !== null) { out.push({ id: 'touch', tier: 'advisory', text: touchText(rt.contactLog, rt.traffic, ex), at: here }); return out; }
  // what has just happened
  const last = rt.contactLog[0], hit = last && worst(last);
  if (hit && st.t - hit.t < 20) {
    const c = contactText(last, rt.traffic, atBerth()), q = rt.ci.points[0];
    if (!where.has(last)) where.set(last, q ? [q.n, q.e] : here);
    out.push({ id: 'contact', tier: c.struck ? 'critical' : c.cls === 'heavy' ? 'caution' : 'advisory', good: c.cls === 'good', text: c.text, at: where.get(last) });
  }
  const said = new Set<string>();
  rt.alerts.forEach((a, i) => {
    const tier = tierOf(a.text, a.cls), key = /^HULL \w+/.exec(a.text)?.[0] ?? a.text.replace(/\d+/g, '#');
    if (st.t - a.t >= 10 || tier === 'advisory' && i > 0 || said.has(key)) return;      // of the small talk, and of the holes in her, the latest only
    if (/^AGROUND|^SHIP LOST|^CAPSIZED|ANCHOR DRAGGING/.test(a.text) && out.some(o => /lost|aground|drag/.test(o.id))) return;   // up already, as a state
    if (/^COLLISION/.test(a.text) && hit && /^collision/.test(hit.with) && st.t - hit.t < 20) return;                          // the contact says it, with the speed
    said.add(key);
    out.push({ id: `said ${key}`, tier, good: a.cls === 'good', text: a.text, at: here });
  });
  // what is ahead of her, as things are set
  const cur = S.pred.tracks.find(t => t.alt === 'current'), wait = { enter: 300, leave: 1500 };
  if (S.pred.mode && cur && !rt.ci.active && !rt.aground) {
    const p = cur.poses.at(-1), at: [number, number] = p ? [p.n, p.e] : here, soonEnough = (t: number | null) => (t !== null && t <= calledWithin(rt.sensors.out.sog / KN) ? t : null), c = soonEnough(cur.contactT), g = soonEnough(cur.groundT);
    if (c !== null && onHerLines(cur, rt)) { /* nothing to report */ }
    else if (c !== null && landing(cur, S.berth.target, SHIP)) out.push({ id: 'landing', tier: 'advisory', text: `Landing in ${c.toFixed(0)} s`, say: `Landing ${soon(c)}`, at, ...wait });
    else if (c !== null) { if (st.t >= SETTLE) out.push({ id: 'contact ahead', tier: near.below(c) ? 'caution' : 'advisory', text: `Predicted contact in ${c.toFixed(0)} s`, say: `Predicted contact ${soon(c)}`, at, ...wait }); }
    else if (g !== null) out.push({ id: 'ground ahead', tier: 'caution', text: `Predicted grounding in ${g.toFixed(0)} s`, say: `Predicted grounding ${soon(g)}`, at, ...wait });
  }
  return out;
}

/** With nothing to report: the way to the berth she makes for, or the berth she is lying near and the water there. */
function berthLine(rt: Runtime): { text: string; at: [number, number] } | null {
  const tg = S.berth.target, est = rt.sensors.out.est;
  if (tg) return $('goal').hidden && Math.hypot(est.n - tg.n, est.e - tg.e) < 400 ? { text: `${tg.name}: ${wayTo(tg, est)}`, at: [tg.n, tg.e] } : null;      // the card gives the range while it is open
  const nb = S.sc.berths?.length && rt.sensors.out.sog < 4 * KN ? nearestBerth(S.sc.berths, est.n, est.e, 2 * SHIP.B) : null;
  return nb ? { text: `${nb.berth.name.replace(/ · face \d+$/, '')}: ${nb.berth.depth.toFixed(1)} m alongside, ${nb.d.toFixed(0)} m off`, at: [est.n, est.e] } : null;
}

// ---------------------------------------------------------------- shown
const pills: HTMLButtonElement[] = [];
/** The n-th alert's button: the same one from one moment to the next, so that a press lands on what was there. */
function pill(i: number) {
  const b = pills[i] ?? document.createElement('button');
  if (!pills[i]) { pills[i] = b; b.id = i ? `r-flag-${i + 1}` : 'r-flag'; b.type = 'button'; b.hidden = true; $('alerts-shown').insertBefore(b, $('alerts-n')); }
  return b;
}
const goal = new Map<HTMLButtonElement, [number, number]>();
function show(up: { text: string; tier: string; good?: boolean; at?: [number, number] }[]) {
  const more = $('alerts-n'), max = most(); if (up.length <= max) all = false;
  const n = all ? up.length : Math.min(max, up.length);
  for (let i = 0; i < Math.max(n, pills.length); i++) {
    const b = pill(i), a = i < n ? up[i] : null, cls = a ? `flag ${a.tier}${a.good ? ' good' : ''}` : 'flag';
    if (a && b.textContent !== a.text) b.textContent = a.text;
    if (b.className !== cls) b.className = cls;
    if (b.hidden === !!a) b.hidden = !a;
    if (a?.at) goal.set(b, a.at); else goal.delete(b);
  }
  const rest = up.length - max, t = all ? 'LESS' : `+${rest}`;
  more.hidden = rest <= 0; more.setAttribute('aria-expanded', String(all));
  if (more.textContent !== t) { more.textContent = t; more.setAttribute('aria-label', all ? 'LESS: show the first ones only' : `+${rest}: show all alerts`); }
}

// ---------------------------------------------------------------- read out
const lines = new Map<string, HTMLElement>();
/** Contact, grounding and what may lead to them: a line each, put in when it is new or says something else. A line taken
 *  out is not read. */
function announce(up: Alarm[]) {
  const box = $('alerts'), now = up.filter(a => a.tier !== 'advisory');
  for (const [id, p] of lines) if (!now.some(a => a.id === id)) { p.remove(); lines.delete(id); }
  for (const a of now) {
    let p = lines.get(a.id); const t = a.say ?? a.text;
    if (!p) { p = document.createElement('p'); lines.set(a.id, p); p.textContent = t; box.append(p); } else if (p.textContent !== t) p.textContent = t;
  }
}
let talked = -Infinity;
/** The rest, when the reader has a moment: news at once, the way to the berth no more than once in five seconds. */
function mention(now: number, news: string | null, way: string | null) {
  const el = $('advice'), t = news ?? way ?? '';
  if (el.textContent === t || !news && t && now - talked < BERTH_EVERY) return;
  el.textContent = t; talked = now;
}

/** Ten times a second. */
export function updateAlerts() {
  const rt = S.rt, now = performance.now();
  if (of !== rt || rt.state.t < tWas) { of = rt; board.clear(); near.on = false; level = { t: -10, tons: 0, rising: false }; }       // another run, or back to an earlier moment of this one
  tWas = rt.state.t;
  if (rt.ci.active || rt.aground) board.drop('landing', 'contact ahead', 'ground ahead');
  const up = board.step(now, collect(rt)), way = up.length ? null : berthLine(rt), card = endKind();
  // the end card says it already; and while it is up, only what cannot wait stands beside it
  const seen = card ? up.filter(a => a.tier === 'critical' && !(card === 'aground' && a.id === 'aground') && !(card === 'struck' && a.id === 'contact')) : up;
  show(way && !card ? [{ ...way, tier: 'info' }] : seen);
  announce(up); mention(now, up.find(a => a.tier === 'advisory')?.say ?? up.find(a => a.tier === 'advisory')?.text ?? null, way?.text ?? null);
  helm(now);
  const box = $('alerts-shown'), b = pills.some(p => !p.hidden) ? box.offsetTop + box.offsetHeight : D.LAY.chipsBottom;
  if (Math.abs(b - D.LAY.alertsBottom) > 0.5) { D.LAY.alertsBottom = b; $('app').style.setProperty('--alertsB', `${b}px`); }
}

// ---------------------------------------------------------------- orders given from the keyboard
let keyed = -Infinity, was = '', since = 0, told = '';
/** An order is about to be changed from the keyboard: once it has settled, what changed is read out. */
export function helmKeyed() { const now = performance.now(); if (now - keyed > 3000) told = was = ordersNow(); keyed = now; }
function helm(now: number) {
  if (now - keyed > 3000) return;
  const t = ordersNow();
  if (t !== was) { was = t; since = now; return; }
  if (t === told || now - since < 400) return;
  $('helm-announce').textContent = ordersChanged(told, t); told = t;
}

export function initAlerts(lookAt: typeof look) {
  look = lookAt; pill(0); pill(1);
  $('alerts-n').onclick = () => { all = !all; updateAlerts(); };
  $('alerts-shown').addEventListener('click', e => { const at = goal.get(e.target as HTMLButtonElement); if (at) look(...at); });
  const tray = document.querySelector('.tray')!;
  tray.addEventListener('keydown', helmKeyed, true);
  tray.addEventListener('click', e => { if (!(e as MouseEvent).detail) helmKeyed(); }, true);
}
