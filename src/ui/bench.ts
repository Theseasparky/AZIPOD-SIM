// The console of a ship without twin Azipods: a row of cells. What the ship is steered and stopped with is always
// there; the gauges and the rest give way when the screen is too narrow for them, and wait behind a button.
import { refreshSliders } from './slider';
import { icon } from './icons';

/** Cells that can give way, the most dispensable first. */
const GIVES_WAY = ['dpins', 'dpcap', 'dpref', 'status', 'heelc', 'jetc', 'gauges', 'towl'];
/** On a phone held sideways this one too. */
const LAST = 'dpthr';

export type Fit = 'row' | 'tight' | 'mini' | 'stack';

/** The word at the right of a cell's heading as a button: LINKED, a press, SPLIT. `does`: what it is for. */
export function headButton(cell: HTMLElement, does: string, press: () => void) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'head'; b.onclick = press;
  cell.querySelector(':scope > .tag > b')!.replaceWith(b);
  return { say(word: string) { b.textContent = word; b.title = `${word}: ${does}`; b.setAttribute('aria-label', b.title); } };
}

export class Bench {
  readonly main = document.createElement('div');
  readonly more = document.createElement('div');
  readonly button = document.createElement('button');
  private cells: HTMLElement[] = [];
  private seen = '';

  /** `name`: what the button calls the cells behind it. */
  constructor(private host: HTMLElement, private name: string, private onOpen: () => void) {
    host.innerHTML = ''; host.dataset.fit = 'row';
    this.main.className = 'st-main'; this.more.className = 'st-more'; this.more.id = 'st-more'; this.more.hidden = true;
    this.button.type = 'button'; this.button.className = 'cb more'; this.button.hidden = true; this.button.setAttribute('aria-controls', 'st-more');
    this.button.onclick = () => { this.open(this.more.hidden); this.onOpen(); refreshSliders(); };   // named the moment they are in sight
    this.open(false);
    host.append(this.more, this.main);
  }
  private open(on: boolean) {
    this.more.hidden = !on; this.button.setAttribute('aria-expanded', String(on));
    this.button.innerHTML = `${this.name} ${icon(on ? 'up' : 'down')}`; this.reach();
  }
  /** Where there is more behind the button than fits, the arrows scroll it: Tab has to come to it. */
  private reach() {
    const m = this.more;
    if (m.scrollHeight > m.clientHeight + 1) { m.tabIndex = 0; m.setAttribute('role', 'group'); m.setAttribute('aria-label', this.name.charAt(0) + this.name.slice(1).toLowerCase()); }
    else for (const a of ['tabindex', 'role', 'aria-label']) m.removeAttribute(a);
  }
  cell(title: string, right = '', cls = '') {
    const d = document.createElement('section'); d.className = 'cell ' + cls;
    d.innerHTML = `<div class="tag"><span>${title}</span><b>${right}</b></div>`;
    this.main.appendChild(d); this.cells.push(d); return d;
  }
  /** Lay the cells out for the width there is. Measured, not by fixed widths: a tanker's console needs half of what a supply ship's does. */
  fit() {
    const w = this.host.clientWidth, short = innerHeight <= 520 && innerWidth >= 480, key = `${w}|${short}`;
    if (!w || key === this.seen) return;
    this.seen = key;
    const kind = (c: HTMLElement, k: string) => c.classList.contains(k);
    const give = GIVES_WAY.flatMap(k => this.cells.filter(c => kind(c, k) && !c.hidden));
    const place = (n: number, extra: HTMLElement[] = []) => {
      const out = new Set([...give.slice(0, n), ...extra]);
      for (const c of this.cells) (out.has(c) ? this.more : this.main).append(c);
      this.button.hidden = !out.size;
    };
    const fits = (f: Fit, extra = '') => { this.host.dataset.fit = f; this.main.className = `st-main${f === 'row' ? '' : ` compact ${f}${extra}`}`; return this.main.scrollWidth <= this.main.clientWidth; };
    const lone = this.cells[this.cells.length - 1]; for (const c of this.cells) c.classList.remove('alone');
    for (let n = 0; n <= give.length; n++) { place(n); if (fits('row')) return this.settle(); }
    if (fits('tight', ' pair') || fits('tight')) return this.settle();
    if (short) { if (!fits('mini')) place(give.length, this.cells.filter(c => kind(c, LAST))); return this.settle(); }
    // a phone held upright: two across, and the last takes the row it would have to itself
    fits('stack');
    let col = 0;
    for (const c of this.main.children) { const two = c.matches('.units, .thr.two'); if (!(c as HTMLElement).hidden) { if (c === lone && !two && col === 0) c.classList.add('alone'); col = two ? 0 : 1 - col; } }
    this.settle();
  }
  /** Nothing behind the button: nothing to keep open. */
  private settle() { if (this.button.hidden) this.open(false); this.reach(); }
}
