// A row of tabs the way the keyboard expects it: Tab reaches the one that is open, the arrow keys, Home and End move
// between them, and the pane says which tab it belongs to. The arrows stay here: they do not steer the ship.
export function tabRow(list: HTMLElement, pick: (id: string) => void) {
  const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  for (const b of tabs) b.onclick = () => pick(b.dataset.tab!);
  list.addEventListener('keydown', e => {
    const i = tabs.indexOf(e.target as HTMLButtonElement), n = tabs.length;
    const to = i < 0 ? -1 : { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key] ?? -1;
    if (to < 0) return;
    e.preventDefault(); e.stopPropagation();
    pick(tabs[to].dataset.tab!); tabs[to].focus({ preventScroll: true });
  });
  /** Show which one is open; `pane` is what it opens. */
  return (id: string, pane: HTMLElement) => {
    for (const b of tabs) {
      const on = b.dataset.tab === id;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      if (on) pane.setAttribute('aria-labelledby', b.id);
    }
  };
}
