// The welcome: what this is and is not, and two ways in. A modal dialog, so that the bridge behind it is out of reach
// of keys, taps and screen readers until it is answered.
import { SHIPS } from '../physics/ship';
import { SCENARIOS } from '../scenarios';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, on: boolean) { try { if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k); } catch { /* private mode */ } },
};
const dialog = $<HTMLDialogElement>('gate');

/** Skipped on this device: "Skip this next time" was ticked. */
export const welcomeSkipped = () => store.get('azb-gate') === '1';
export const setWelcomeSkipped = (on: boolean) => store.set('azb-gate', on);
export const welcomeOpen = () => dialog.open;

/** The easy practice: deep open water, nothing to hit, and a small ship that answers at once. */
export const EASY = { scenario: 'trials', ship: 'my50' };

export type Way = 'easy' | 'free' | 'fresh';
/** Show the welcome and call `go` with the way in that was chosen, and whether to start paused. `fresh`: she has been
 *  somewhere before, so free play goes on there, and this is where a fresh start would take her. */
export function showWelcome(freePlace: string, fresh: string | null, go: (way: Way, paused: boolean) => void) {
  const met = store.get('azb-met') === '1';               // has it been answered here before?
  $('gate-ships').textContent = String(Object.keys(SHIPS).length);
  $('gate-places').textContent = String(SCENARIOS.length);
  $('gate-free-at').textContent = freePlace;
  $('gate-free-word').textContent = fresh ? 'Resume' : 'Free play';
  $('gate-fresh').hidden = !fresh; $('gate-fresh-at').textContent = fresh ?? '';
  $('gate-easy').autofocus = !fresh; $('gate-free').autofocus = !!fresh;
  let done = false;
  const answer = (way: Way) => {
    if (done) return;
    done = true;
    store.set('azb-met', true); setWelcomeSkipped($<HTMLInputElement>('gate-skip').checked);
    if (dialog.open) dialog.close();
    $('map').focus({ preventScroll: true });               // to the chart: there is no button behind it to go back to
    go(way, $<HTMLInputElement>('gate-paused').checked);
  };
  $('gate-easy').onclick = () => answer('easy');
  $('gate-free').onclick = () => answer('free');
  $('gate-fresh').onclick = () => answer('fresh');
  // Esc (or Back on a phone) is an answer only from somebody who has read it before
  dialog.onkeydown = e => { if (e.key === 'Escape' && !met) e.preventDefault(); };
  dialog.oncancel = e => { if (!met) e.preventDefault(); };
  const open = () => { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', ''); };
  dialog.onclose = () => { if (done) return; if (met) answer('free'); else open(); };      // some browsers close it at a second Esc whatever the page says
  open();
}
