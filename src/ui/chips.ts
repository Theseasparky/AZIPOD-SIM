// The row of chips over the chart. On a phone LINES, TUGS, ANCHOR and PLACE go behind a MORE chip, and the end of the
// row fades while there is more of it to scroll to.
const $ = (id: string) => document.getElementById(id)!;

export function initChips() {
  const nav = document.querySelector('.mapbtns') as HTMLElement, row = nav.querySelector('.chiprow') as HTMLElement;
  const more = $('b-more'), extra = $('chips-more'), next = extra.nextElementSibling, narrow = matchMedia('(max-width: 600px)');
  const open = (on: boolean) => { extra.hidden = narrow.matches && !on; more.setAttribute('aria-expanded', String(on)); };
  const fade = () => {
    row.classList.toggle('fade-l', row.scrollLeft > 2);
    row.classList.toggle('fade-r', row.scrollWidth - row.clientWidth - row.scrollLeft > 2);
  };
  const place = () => { if (narrow.matches) nav.append(extra); else row.insertBefore(extra, next); open(false); fade(); };
  narrow.addEventListener('change', place);
  more.onclick = () => open(more.getAttribute('aria-expanded') !== 'true');
  extra.addEventListener('click', () => { if (narrow.matches) { if (extra.contains(document.activeElement)) more.focus(); open(false); } });
  nav.addEventListener('keydown', e => { if (e.key === 'Escape' && more.getAttribute('aria-expanded') === 'true') { open(false); more.focus(); } });
  document.addEventListener('pointerdown', e => { if (e.target !== more && !extra.contains(e.target as Node)) open(false); }, true);
  row.addEventListener('scroll', fade, { passive: true });
  const ro = new ResizeObserver(fade); for (const e of [row, ...row.children]) ro.observe(e);     // a chip that comes or goes changes its own size
  place();
}

/** RESTART comes out of the row's end, beside PAUSE and lit, while she is aground or lost. */
let front = false;
export function restartUpFront(on: boolean) {
  if (on === front) return; front = on;
  const b = $('b-restart'); b.classList.toggle('on', on);
  if (on) $('b-pause').after(b); else $('b-rewind').after(b);
}
