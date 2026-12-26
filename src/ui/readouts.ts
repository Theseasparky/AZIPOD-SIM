// The readouts at the top, in three presets. Trainee: heading, speed, rate of turn and the water under her keel, named in
// full. Standard: one row of them, by the names a bridge uses. Pro: every one of them at once. In each of the three a press
// brings out the rest, or puts it away again.
import { S } from './state';

const $ = (id: string) => document.getElementById(id)!;
/** The names in full, short enough to stand over a figure. */
const FULL: Record<string, string> = {
  HDG: 'Heading', SOG: 'Speed', ROT: 'Turn rate', COG: 'Course', STW: 'Speed in water', FWD: 'Bow sideways', AFT: 'Stern sideways', LONG: 'Fore and aft', UKC: 'Under keel',
};
let laid = () => {};

/** The preset and what is open, as S.disp has them. */
export function showReadouts() {
  const hud = $('hud'), { hud: preset, hudOpen: open } = S.disp;
  hud.dataset.preset = preset; hud.classList.toggle('open', open); $('b-hud').setAttribute('aria-expanded', String(open));
  for (const l of hud.querySelectorAll<HTMLElement>('.lab')) { const t = (l.dataset.term ??= l.textContent!); l.textContent = preset === 'trainee' ? FULL[t] : t; }
}
export function setPreset(p: typeof S.disp.hud) { S.disp.hud = p; S.disp.hudOpen = p === 'pro'; showReadouts(); laid(); }

/** `after`: the readouts have changed their height. */
export function initReadouts(after: () => void) {
  laid = () => requestAnimationFrame(after);
  showReadouts();
  $('hud').onclick = () => { S.disp.hudOpen = !S.disp.hudOpen; showReadouts(); laid(); };      // anywhere on them, and with a key on their button
}
