// The card that says how it went: the place is done, she is aground, or she struck something. It takes the flag's place
// while it is open, and goes at its ×, by itself (a knock is soon said), or when something new needs saying.
import { S, pause } from './state';
import * as D from './draw';
import { fmtKn } from './fmt';
import { DONE, TOUCH, Watch, contactText, fromBerth, touchText, worst } from '../outcome';
import type { ContactEvent } from '../physics/runtime';
import { DEG } from '../physics/consts';
import { SHIP } from '../physics/ship';
import { SCENARIOS, type Scenario } from '../scenarios';
import { Score } from '../guide/scorecard';
import { guideCtx } from '../guide/context';
import type { Row } from '../guide/types';
import { exerciseOn, scoreHtml } from './guide';
import { hideGoal } from './goal';
import { canSee, openReplay } from './replay';
import { refill } from './panels';

const $ = (id: string) => document.getElementById(id)!;
const KNOCK = 20;                                           // s a knock stays up
let hooks = { restart() {}, rewind() {}, open(_sc: Scenario) {}, hull: (): [number, number][] => [] };
let watch = new Watch({}), of: unknown = null, kind: '' | 'done' | 'aground' | 'struck' = '', at = 0, struckSaid = -Infinity, wasAground = false;
let next: Scenario = SCENARIOS[0], practice: Scenario | undefined;
let score = new Score(), scoreOf: unknown = null, wide = false, final: Row[] | null = null, html = '';      // the scorecard: whether it is unfolded, and the lines it ended with
/** What this run has measured: a new one with every run, and the tape notes it, so a rewind takes it back too. */
export function runScore() { if (scoreOf !== S.rt) { scoreOf = S.rt; score = new Score(); } return score; }

export function initEndCard(h: typeof hooks) {
  hooks = h;
  $('end-x').onclick = hideEnd;
  $('end-again').onclick = () => hooks.restart(); $('end-back').onclick = () => hooks.rewind();
  $('end-score').onclick = () => { wide = !wide; drawScore(); };
  $('end-rows').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-see]'); if (!b) return;
    const see = b.dataset.see!; openReplay({ t: +see, what: b.dataset.what!, back: () => { updateEnd(); $('end-rows').querySelector<HTMLElement>(`[data-see="${see}"]`)?.focus({ preventScroll: true }); } });
  });
  $('end-next').onclick = () => hooks.open(next);
  $('end-free').onclick = () => { if (practice) hooks.open(practice); else hideEnd(); };
}
function drawScore() {
  $('end-score').setAttribute('aria-expanded', String(wide)); $('end-rows').hidden = !wide; $('end').classList.toggle('wide', wide);
  if (!wide) { html = ''; $('end').style.maxHeight = ''; return; }
  $('end').style.maxHeight = `${Math.max(110, D.LAY.trayTop - $('end').getBoundingClientRect().top - 6)}px`;       // the list scrolls, the buttons stay
  const now = scoreHtml(final ?? runScore().rows(guideCtx(S.rt, S.berth.target, S.quay), S.rt, false, at), canSee);
  if (now !== html) { html = now; refill($('end-rows'), now); }
}
/** She goes on from an earlier moment: judge the run from there. */
export function resetEnd() { of = null; }
/** What the card says while it is up. */
export const endKind = () => kind;
export function hideEnd() { kind = ''; $('end').hidden = true; }

function show(k: typeof kind, title: string, text: string) {
  kind = k; at = S.rt.state.t; hideGoal(); wide = false; final = null; drawScore();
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
  if (pause.has('replay')) { $('end').hidden = true; return; }              // looking back: nothing is happening to her, and the card waits
  const c = guideCtx(rt, S.berth.target, S.quay), sc = runScore(); sc.step(c, rt, hooks.hull());
  if (of !== rt) { of = rt; watch = new Watch(DONE[S.sc.id] ?? {}); struckSaid = -Infinity; wasAground = false; hideEnd(); }
  const tg = S.berth.target, done = watch.step(rt, tg, S.water?.lock ?? null);
  const said = rt.alerts[0];
  if (kind && kind !== 'aground' && said && said.t > at + 1 && said.cls === 'heavy' || kind === 'struck' && t - at > KNOCK && !wide || kind === 'aground' && !rt.aground) hideEnd();
  if (rt.damage.lost) { if (kind) hideEnd(); return; }        // the ship is lost: that has its own message, with RESTART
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
    if (w?.when) show('done', w.said!, `${touchText(sc.touches(), rt.traffic)}.`);
    else {
      const d = fromBerth(tg!, rt.state), off = Math.hypot(d.along, d.off);
      show('done', `Berthed at ${tg!.name}`, `${off < 10 ? off.toFixed(1) : off.toFixed(0)} m off the mark, ${Math.abs(d.turn).toFixed(0)}° off heading. ${touchText(sc.touches(), rt.traffic)}.`);
    }
    const d = tg && fromBerth(tg, rt.state);                // where she is, not where her receiver has her: as the card's first line says
    final = sc.rows(d ? { ...c, berth: { ...c.berth!, along: d.along, off: d.off, dpsi: d.turn * DEG } } : c, rt, !w?.when);
  }
  if (kind) { $('end').hidden = false; drawScore(); }
}
