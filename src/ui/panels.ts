// The panels over the chart: one at a time, each opened and shut by its own chip, which says so and is lit while its
// panel is up. Esc shuts the panel and × does; from the keyboard the focus then goes back to the chip.
const $ = (id: string) => document.getElementById(id)!;

const shown = () => document.querySelector<HTMLElement>('.panel:not([hidden])');

/** Panel → chip. */
const CHIP: Record<string, string> = {
  'p-lines': 'b-lines', 'p-tugs': 'b-tugs', 'p-anchor': 'b-anchor', 'p-bridge': 'b-bridge', 'p-lock': 'b-lock', 'p-dmg': 'b-dmg', 'p-coach': 'b-coach', 'p-replay': 'b-rewind', 'p-layers': 'b-layers',
};
/** What stands under the chips (alerts, the goal, the end card) goes beside a panel that has room for it on its right. Where there is none,
 *  the alerts keep a strip above the panel (see `strip`) and a card stands over it. */
const ROOM = 340;
export function beside() {
  const p = shown(), app = $('app'), r = p?.getBoundingClientRect(), ok = !!r && r.left < innerWidth / 3 && innerWidth - r.right - 24 >= ROOM;
  if (ok) app.style.setProperty('--beside', `${Math.round(r.right) + 8}px`); else app.style.removeProperty('--beside');
  app.classList.toggle('crowded', !!p && !ok);
}
let up: HTMLElement | null = null;

let hooks = { place() {}, leaving(_next: string | null) {}, covers(_top: number, _left: number) {} };
let top = 0, left = 0;

/** The chips say which panel is up, however it came or went. Ten times a second, and after a press. */
export function syncPanels() {
  if (shown() !== up) { up = shown(); beside(); }
  // a panel across the whole width: she is to be seen above it (a line more or less in it does not move the chart)
  const r = up?.getBoundingClientRect(), t = r && r.width > innerWidth * 0.8 ? r.top : 0, l = r && !t && r.left > innerWidth * 0.4 ? r.left : 0;
  if (Math.abs(t - top) > 20 || !t !== !top || l !== left) hooks.covers(top = t, left = l);
  for (const [p, c] of [...Object.entries(CHIP), ['ais', 'b-ais']]) { const on = String(!$(p).hidden), b = $(c); if (b.getAttribute('aria-expanded') !== on) b.setAttribute('aria-expanded', on); }
}
/** Shows this panel, or shuts it if it is the one that is up; null shuts whatever is. */
export function openPanel(id: string | null) {
  hooks.leaving(id);
  for (const p of document.querySelectorAll<HTMLElement>('.panel')) p.hidden = p.id !== id || !p.hidden;
  hooks.place(); syncPanels();
}
/** Back to the chip of a panel; on a phone that may be behind MORE. */
function toChip(panel: string) { const see = (e: HTMLElement) => e.getClientRects().length > 0; ([$(CHIP[panel]), $('b-more')].find(see) ?? $('map')).focus({ preventScroll: true }); }
/** Esc: false when there is no panel to shut. */
export function shutPanel() {
  const p = shown(); if (!p) return false;
  const had = p.contains(document.activeElement) || document.activeElement === $(CHIP[p.id]);
  p.querySelector<HTMLElement>('[data-close]')!.click();
  if (had && p.hidden) toChip(p.id);
  return true;
}

export function initPanels(h: typeof hooks) {
  hooks = h;
  for (const [p, c] of [...Object.entries(CHIP), ['ais', 'b-ais']]) {
    $(c).setAttribute('aria-controls', p); if (p !== 'ais') $(p).tabIndex = -1;
  }
  for (const x of document.querySelectorAll<HTMLElement>('[data-close]')) x.onclick = () => { $(x.dataset.close!).hidden = true; };
  // after the chip or the × has done its own work
  let from: Element | null = null; document.addEventListener('click', () => { from = document.activeElement; }, true);
  document.addEventListener('click', e => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-close], .mapbtns [aria-controls]') : null; if (!b) return;
    syncPanels(); if (e.detail || from !== b) return;                     // by hand, or by the program
    const id = b.dataset.close ?? b.getAttribute('aria-controls')!, p = $(id); if (!CHIP[id]) return;
    // opened from the keyboard: on into it, or the way there would be past every other chip
    if (b.dataset.close) { if (p.hidden) toChip(id); } else if (!p.hidden && !p.contains(document.activeElement)) p.focus({ preventScroll: true });
  });
  syncPanels();
}

/** Fill a list of rows of buttons anew, and leave the focus on the button it was on, or in the same row. */
export function refill(box: HTMLElement, html: string) {
  const a = document.activeElement instanceof HTMLElement && box.contains(document.activeElement) ? document.activeElement : null;
  const key = (e: HTMLElement) => JSON.stringify(e.dataset), was = a && key(a), row = a && [...box.children].indexOf(a.closest('.lrow')!);
  box.innerHTML = html; if (!a) return;
  const all = [...box.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  (all.find(b => key(b) === was) ?? box.children[row!]?.querySelector<HTMLElement>('button:not(:disabled)') ?? all[0])?.focus({ preventScroll: true });
}
