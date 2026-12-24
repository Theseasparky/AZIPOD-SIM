// The console folds down to one line with the orders in it: drag the bar at its top down, or press it.
import { S } from './state';
import { ordersLine } from './orders';

const $ = (id: string) => document.getElementById(id)!;
/** How far the bar is dragged before the console follows [px]. */
const DRAG = 24;
let on = false;
export const folded = () => on;

let changed = () => {};
function fold(f: boolean) {
  if (f === on) return;
  on = f;
  const b = $('tray-fold'), tray = b.parentElement!;
  tray.classList.toggle('folded', on); b.setAttribute('aria-expanded', String(!on));
  b.title = on ? 'Open the console' : 'Fold the console away';
  if (on) drawFold(); else { $('tray-orders').textContent = ''; b.setAttribute('aria-label', 'Console'); }
  changed();
}
/** What she is ordered to do now. */
export function ordersNow() {
  const rt = S.rt, hold = rt.dp.posHold ? 'POS HOLD' : rt.dp.hdgHold ? 'HDG HOLD' : undefined;
  return ordersLine(rt.spec, S.cmd, rt.lever === 'joy' ? { ahead: rt.joy.y, stbd: rt.joy.x, hold } : null);
}
export function drawFold() {
  if (!S.rt) return;                                     // still loading
  const line = ordersNow(), el = $('tray-orders');
  if (el.textContent !== line) { el.textContent = line; $('tray-fold').setAttribute('aria-label', `Console folded. Orders: ${line}`); }
}
/** `onChange`: the room for the chart and the console has changed. */
export function initFold(onChange: () => void) {
  changed = onChange;
  const b = $('tray-fold'), low = matchMedia('(max-height: 300px)');
  // in a window this low (a desktop's at 300 % zoom and up) the console would leave nothing of the chart: it waits folded
  const auto = () => { if (low.matches) fold(true); }; low.addEventListener('change', auto); auto();
  let y0 = 0, dragged = false;
  b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); y0 = e.clientY; dragged = false; });
  b.addEventListener('pointermove', e => {
    const dy = e.clientY - y0;
    if (!b.hasPointerCapture(e.pointerId) || dragged || Math.abs(dy) < DRAG) return;
    dragged = true; fold(dy > 0);
  });
  // A finger's tap counts as it lifts: a browser may leave out the click of a tap that follows a drag, or give it to
  // whatever has come under the finger since.
  b.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse' && !dragged) fold(!on); });
  b.addEventListener('touchend', e => e.preventDefault());
  b.addEventListener('click', e => { if (dragged && e.detail) dragged = false; else fold(!on); });
}
