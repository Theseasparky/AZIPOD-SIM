// The card that opens with a place: what it is, what to do, and where the berth lies. It goes at its ×, at the first
// order, or by itself once she has run a while.
import { S, pause } from './state';
import * as D from './draw';

const $ = (id: string) => document.getElementById(id)!;
const RUN_ON = 20;                                        // s of running after which it goes by itself
const narrow = matchMedia('(max-width: 600px)'), low = matchMedia('(max-height: 520px)'), small = matchMedia('(max-height: 899px)');
let since = 0, showBerth = () => {}, changed = () => {};

export function initGoal(h: { showBerth(): void; changed(): void }) {
  ({ showBerth, changed } = h);
  $('goal-x').onclick = hideGoal;
  $('goal-start').onclick = () => { pause.drop('user'); hideGoal(); changed(); };
  $('goal-show').onclick = () => showBerth();
  document.querySelector('.tray')!.addEventListener('pointerdown', hideGoal, { passive: true });
  document.querySelector('.tray')!.addEventListener('keydown', e => { if (/^(Arrow|Page|Home|End|0)/.test((e as KeyboardEvent).key)) hideGoal(); }, true);
}
export const hideGoal = () => { $('goal').hidden = true; };

export function showGoal() {
  since = S.rt.state.t;
  $('goal-name').textContent = S.sc.name; $('goal-text').textContent = S.sc.goal ?? '';
  $('goal').hidden = false;
  drawGoal();
}
/** Ten times a second: the range to the berth, and Start while she is held. */
export function drawGoal() {
  if ($('goal').hidden) return;
  const rt = S.rt, struck = rt.contactLog[0], said = rt.alerts[0];
  if (rt.state.t - since > RUN_ON || rt.aground || struck && struck.t > since || said && said.t > since) { hideGoal(); return; }      // something to see to
  const under = narrow.matches && D.LAY.alertsBottom > D.LAY.chipsBottom + 1;
  $('goal').classList.toggle('tight', low.matches || narrow.matches && small.matches || under); $('goal').classList.toggle('under', under);
  const tg = S.berth.target, est = rt.sensors.out.est, dn = tg ? tg.n - est.n : 0, de = tg ? tg.e - est.e : 0;
  const at = tg ? `${D.rangeText(Math.hypot(dn, de))} off, bearing ${D.bearingText(dn, de)}` : '';
  if ($('goal-far').textContent !== at) { $('goal-berth').textContent = tg ? `${tg.name}: ` : ''; $('goal-far').textContent = at; }
  $('goal-at').hidden = $('goal-show').hidden = !tg;
  $('goal-start').hidden = !pause.has('user');
}
