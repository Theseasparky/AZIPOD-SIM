// The card that says how it went: the place is done, she is aground, or she struck something. It takes the flag's place
// while it is open, and goes at its ×, by itself (a knock is soon said), or when something new needs saying.
import { S, pause } from './state';
import { fmtKn } from './fmt';
import { DONE, TOUCH, Watch, contactText, fromBerth, touchText, worst } from '../outcome';
import type { ContactEvent } from '../physics/runtime';
import { SHIP } from '../physics/ship';
import { SCENARIOS, type Scenario } from '../scenarios';
import { exerciseOn } from './guide';
import { hideGoal } from './goal';

const $ = (id: string) => document.getElementById(id)!;
const KNOCK = 20;                                           // s a knock stays up
let hooks = { restart() {}, rewind() {}, open(_sc: Scenario) {} };
let watch = new Watch({}), of: unknown = null, kind: '' | 'done' | 'aground' | 'struck' = '', at = 0, struckSaid = -Infinity, wasAground = false;
let next: Scenario = SCENARIOS[0], practice: Scenario | undefined;

export function initEndCard(h: typeof hooks) {
  hooks = h;
  $('end-x').onclick = hideEnd;
  $('end-again').onclick = () => hooks.restart(); $('end-back').onclick = () => hooks.rewind();
  $('end-next').onclick = () => hooks.open(next);
  $('end-free').onclick = () => { if (practice) hooks.open(practice); else hideEnd(); };
}
/** She has been put back to an earlier moment: judge the run from there. */
export function resetEnd() { of = null; }
/** What the card says while it is up. */
export const endKind = () => kind;
export function hideEnd() { kind = ''; $('end').hidden = true; }

function show(k: typeof kind, title: string, text: string) {
  kind = k; at = S.rt.state.t; hideGoal();
  $('end-name').textContent = title; $('end-text').textContent = text; $('end-text').hidden = !text;
  $('end').dataset.kind = k; $('end-again').textContent = k === 'done' ? 'Retry' : 'Restart';
  $('end-next').hidden = $('end-free').hidden = k !== 'done'; $('end-back').hidden = k === 'done';
  if (k === 'done') {
    const i = SCENARIOS.indexOf(S.sc), after = [...SCENARIOS.slice(i + 1), ...SCENARIOS.slice(0, i)];
    next = after.find(s => !s.id.endsWith('-practice'))!; practice = SCENARIOS.find(s => s !== S.sc && !!s.area && s.area === S.sc.area && s.id.startsWith(S.sc.id.split('-')[0]) && s.id.endsWith('-practice'));
    $('end-next').setAttribute('aria-label', `Next: ${next.name}`); $('end-next').title = next.name; $('end-free').title = practice?.name ?? 'Close this and carry on';
  }
  $('end').hidden = false;
}
/** Was she at the berth she makes for when she touched? (now, near enough: the log is read ten times a second) */
export const atBerth = () => { const tg = S.berth.target; if (!tg) return false; const d = fromBerth(tg, S.rt.state); return Math.abs(d.along) < SHIP.LOA / 2 && Math.abs(d.off) < SHIP.B; };

/** Ten times a second. */
export function updateEnd() {
  const rt = S.rt, t = rt.state.t;
  if (of !== rt) { of = rt; watch = new Watch(DONE[S.sc.id] ?? {}); struckSaid = -Infinity; wasAground = false; hideEnd(); }
  const tg = S.berth.target, done = watch.step(rt, tg, S.water?.lock ?? null);
  const said = rt.alerts[0];
  if (kind && kind !== 'aground' && said && said.t > at + 1 && said.cls === 'heavy' || kind === 'struck' && t - at > KNOCK || kind === 'aground' && !rt.aground) hideEnd();
  if (rt.damage.lost) { if (kind) hideEnd(); return; }        // the ship is lost: that has its own message, with RESTART
  if (pause.has('replay')) return;                           // looking back: nothing is happening to her
  if (exerciseOn()) return;                                  // the exercise has its own debrief
  if (rt.aground && !wasAground) show('aground', 'Aground', `She took the ground at ${fmtKn(Math.hypot(rt.state.u, rt.state.v))}. Engines to stop.`);
  wasAground = rt.aground;
  const ev: ContactEvent | undefined = rt.contactLog[0], h = ev && worst(ev);
  if (kind !== 'aground' && ev && h && h.t > struckSaid && t - h.t < 2 && (h.with !== 'fender' && h.vn >= TOUCH || ev.maxDefl > 1)) {
    const c = contactText(ev, rt.traffic, atBerth()); struckSaid = h.t;
    show('struck', c.text, '');
  }
  if (done) {
    const w = DONE[S.sc.id];
    if (w?.when) show('done', w.said!, `${touchText(rt.contactLog, rt.traffic)}.`);
    else {
      const d = fromBerth(tg!, rt.state), off = Math.hypot(d.along, d.off);
      show('done', `Berthed at ${tg!.name}`, `${off < 10 ? off.toFixed(1) : off.toFixed(0)} m off the mark, ${Math.abs(d.turn).toFixed(0)}° off heading. ${touchText(rt.contactLog, rt.traffic)}.`);
    }
  }
}
