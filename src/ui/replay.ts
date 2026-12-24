// REWIND: the last three minutes, twice a second. The panel holds her still and puts the moment under the slider on the
// chart, the readouts and the levers; she goes on from there, or from where she was. What is put back is the whole
// simulation (physics/snapshot.ts), so the same orders from the same moment give the same run.
import { S, pause } from './state';
import { Recorder, Tape, type Snap } from '../physics/snapshot';
import { toast } from '../app';
import { exerciseRunning } from './guide';

const $ = (id: string) => document.getElementById(id)!;
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** How far back a press goes [s]. */
export const BACK = 30;
const tape = new Tape();
/** What the console keeps to itself (a joystick held over): noted with the rest. */
const con: { state: unknown } = { state: null };
let hooks = { console: (): unknown => null, restored(_console: unknown) {}, opened() {}, closed() {} };
let now: Snap | null = null, was = false;                  // where she was when the panel was opened, and whether the player had her stopped

const roots = () => { con.state = hooks.console(); return [S.rt, S.env, con, ...(S.sc.levels ? [S.sc.levels] : [])]; };
/** After every step. */
export const record = () => tape.step(S.rt.state.t, roots);
/** Another place, or the quay changed under her: what is on the tape is of no use. */
export function clearTape() { tape.clear(); if (now) { now = null; end(); } }

const goTo = (s: Snap) => { Recorder.restore(s); hooks.restored(con.state); };
const slider = () => $('rw') as HTMLInputElement;
function say() {
  const back = -slider().value, t = S.rt.state.t;
  $('rw-at').textContent = back < 0.25 ? `Now, ${mmss(t)}` : `${back < 60 ? `${Math.round(back)} s` : `${Math.floor(back / 60)} min ${Math.round(back % 60)} s`} back, ${mmss(t)}`;
  slider().setAttribute('aria-valuetext', $('rw-at').textContent!);
  ($('rw-go') as HTMLButtonElement).disabled = back < 0.25;
}
function end() { $('p-replay').hidden = true; pause.drop('replay'); hooks.closed(); }

const refuse = () => {
  const no = exerciseRunning() ? 'No rewinding while an exercise is being measured. Restart it instead.' : pause.has('place') || pause.has('load') ? '' : tape.reach(S.rt.state.t) < 1 ? 'Nothing to rewind yet.' : null;
  if (no) toast(no); return no !== null;
};
export function openReplay() {
  if (now) { cancelReplay(); return; }
  if (refuse()) return;
  was = pause.has('user') && !S.rt.damage.lost;
  pause.add('replay'); hooks.opened(); now = tape.mark(S.rt.state.t, roots());
  const s = slider(); s.min = String(-Math.floor(tape.reach(now.t) * 2) / 2); s.value = String(Math.max(+s.min, -BACK));
  $('p-replay').hidden = false; scrub(); s.focus({ preventScroll: true });
}
function scrub() { if (!now) return; const s = tape.at(now.t + +slider().value); if (s) goTo(s); say(); }
/** Back to where she was. */
export function cancelReplay() { if (!now) return; const s = now; now = null; goTo(s); if (was) pause.add('user'); end(); }
/** On from the moment shown. */
function carryOn() { if (!now) return; now = null; tape.cut(S.rt.state.t); pause.drop('user'); end(); }
/** Half a minute back at once, and on from there. */
export function rewind(s = BACK) {
  if (now) cancelReplay();
  if (refuse()) return;
  const t = S.rt.state.t, to = tape.at(t - s); if (!to) return;
  goTo(to); tape.cut(to.t); pause.drop('user'); hooks.closed();
  toast(`${Math.round(t - to.t)} s back, with the orders she had then.`);
}
export function initReplay(h: typeof hooks) {
  hooks = h;
  slider().oninput = scrub;
  $('rw-go').onclick = carryOn; $('rw-now').onclick = cancelReplay; $('rw-x').onclick = cancelReplay;
}
