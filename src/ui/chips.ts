// The row of chips over the chart. On a phone LINES, TUGS, ANCHOR and PLACE go behind a MORE chip, and the end of the
// row fades while there is more of it to scroll to. In a window as small as a desktop's at 200 % zoom and up, only MENU,
// PAUSE and the speed stay out.
const $ = (id: string) => document.getElementById(id)!;

export function initChips() {
  const nav = document.querySelector('.mapbtns') as HTMLElement, row = nav.querySelector('.chiprow') as HTMLElement;
  const more = $('b-more'), extra = $('chips-more'), next = extra.nextElementSibling, narrow = matchMedia('(max-width: 600px)'), tiny = matchMedia('(max-width: 640px) and (max-height: 400px)');
  const kept = $('b-speed'), folds = () => narrow.matches || tiny.matches;
  // the row as it is written: what stands before the chips of MORE, and what after them; the order to go back to
  const chips = [...row.children].filter(c => c !== extra), at = chips.indexOf(kept) + 1, first = chips.slice(at, chips.indexOf(next!)), last = chips.slice(chips.indexOf(next!));
  const open = (on: boolean) => { extra.hidden = folds() && !on; more.setAttribute('aria-expanded', String(on)); };
  const fade = () => {
    row.classList.toggle('fade-l', row.scrollLeft > 2);
    row.classList.toggle('fade-r', row.scrollWidth - row.clientWidth - row.scrollLeft > 2);
  };
  const place = () => {
    if (tiny.matches) { extra.prepend(...first); extra.append(...last); } else { kept.after(...first); row.append(...last); }
    if (folds()) nav.append(extra); else row.insertBefore(extra, next);
    nav.classList.toggle('tiny', tiny.matches); open(false); fade();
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

/** RESTART comes out of the row's end, beside PAUSE and lit, while she is aground or lost. */
let front = false;
export function restartUpFront(on: boolean) {
  if (on === front) return; front = on;
  const b = $('b-restart'); b.classList.toggle('on', on);
  if (on) $('b-pause').after(b); else $('b-rewind').after(b);
}
