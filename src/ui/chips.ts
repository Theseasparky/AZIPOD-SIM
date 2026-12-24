// The row of chips over the chart, in four groups. On a phone some of them go behind a MORE chip, and the end of the row
// fades while there is more of it to scroll to. In a window as small as a desktop's at 200 % zoom and up, only MENU, PAUSE
// and the speed stay out.
const $ = (id: string) => document.getElementById(id)!;

const narrow = matchMedia('(max-width: 600px)'), tiny = matchMedia('(max-width: 640px) and (max-height: 400px)');
/** Behind MORE on a phone, in this order; and what stays out in a tiny window. */
const BEHIND = ['b-lines', 'b-tugs', 'b-anchor', 'b-place', 'b-layers', 'b-rewind', 'b-restart', 'b-help'], KEPT = ['b-menu', 'b-install', 'b-pause', 'b-speed'];
/** RESTART comes out, beside PAUSE and lit, while she is aground or lost. */
let front = false, place = () => {};

export function initChips() {
  const nav = document.querySelector('.mapbtns') as HTMLElement, row = nav.querySelector('.chiprow') as HTMLElement;
  const more = $('b-more'), extra = $('chips-more'), folds = () => narrow.matches || tiny.matches;
  const groups = [...row.querySelectorAll('.set')].map(g => ({ g, chips: [...g.children] })), chips = groups.flatMap(x => x.chips);
  const open = (on: boolean) => { extra.hidden = !on; more.setAttribute('aria-expanded', String(on)); };
  const fade = () => {
    row.classList.toggle('fade-l', row.scrollLeft > 2);
    row.classList.toggle('fade-r', row.scrollWidth - row.clientWidth - row.scrollLeft > 2);
  };
  /** The children in this order, moved only if they are not so already. */
  const fill = (e: Element, want: Element[]) => { if (want.length !== e.children.length || want.some((c, i) => c !== e.children[i])) e.replaceChildren(...want); };
  const [, view, ops] = groups.map(x => x.g);
  place = () => {
    // On a phone the row begins with what this place asks for (LOCK, BRIDGES, DAMAGE), before the view: at its end they would be out of sight.
    if (narrow.matches !== !!(ops.compareDocumentPosition(view) & Node.DOCUMENT_POSITION_FOLLOWING)) { if (narrow.matches) view.before(ops); else view.after(ops); }
    const at = document.activeElement as HTMLElement | null, restart = $('b-restart');
    const away = (tiny.matches ? chips.filter(c => !KEPT.includes(c.id)) : narrow.matches ? BEHIND.map($) : []).filter(c => !(front && c === restart));
    for (const { g, chips } of groups) {
      const stay = chips.filter(c => !away.includes(c));
      if (front && stay.includes(restart)) { stay.splice(stay.indexOf(restart), 1); stay.splice(stay.indexOf($('b-pause')) + 1, 0, restart); }
      fill(g, stay);
    }
    fill(extra, away); open(false); fade();
    if (at && at !== document.activeElement && nav.contains(at)) (at.getClientRects().length ? at : more).focus({ preventScroll: true });       // moving it took the focus off it
  };
  for (const q of [narrow, tiny]) q.addEventListener('change', place);
  more.onclick = () => open(more.getAttribute('aria-expanded') !== 'true');
  extra.addEventListener('click', e => { if (folds() && !(e.target as Element).closest('.zoom')) { if (extra.contains(document.activeElement)) more.focus(); open(false); } });
  nav.addEventListener('keydown', e => { if (e.key === 'Escape' && more.getAttribute('aria-expanded') === 'true') { open(false); more.focus(); } });
  document.addEventListener('pointerdown', e => { if (e.target !== more && !extra.contains(e.target as Node)) open(false); }, true);
  row.addEventListener('scroll', fade, { passive: true });
  const ro = new ResizeObserver(fade); for (const e of [row, ...chips]) ro.observe(e);     // a chip that comes or goes changes its own size
  place();
}

export function restartUpFront(on: boolean) {
  if (on === front) return; front = on;
  $('b-restart').classList.toggle('on', on); place();
}
