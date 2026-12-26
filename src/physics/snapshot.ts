// Takes a running simulation down and puts it back exactly: every object that can change, written back into itself, so
// that whatever else holds one (the levers, the panels, the 3D view) goes on holding the right one. It follows the
// objects as they are, private fields and random-number seeds included, so nothing has to be listed here when the
// runtime grows; only what never changes under way is named, and left alone.
/** Never changes while she runs, or is worked out afresh every step: held by reference, not looked into. */
const FIXED = new Set(['spec', 'obstacles', 'fenders', 'bollards', 'index', 'home', 'setup', 'hull', 'def', 'nav', 'grid', 'depthAt']);
/** One object as it was: its keys and what they held. An unchanged object shares the note of the time before. */
interface Note { o: object; k: readonly string[] | null; v: readonly unknown[] }
export interface Snap { t: number; notes: Note[] }

const isObj = (x: unknown): x is object => typeof x === 'object' && x !== null;
const same = (a: Note, k: Note['k'], v: Note['v']) => {
  if (a.v.length !== v.length || (a.k === null) !== (k === null)) return false;
  for (let i = 0; i < v.length; i++) if (!Object.is(a.v[i], v[i]) || k && a.k![i] !== k[i]) return false;
  return true;
};

export class Recorder {
  private last = new WeakMap<object, Note>();
  constructor(private fixed: ReadonlySet<string> = FIXED) {}

  /** Everything reachable from these, as it is now. */
  take(t: number, roots: readonly object[]): Snap {
    const notes: Note[] = [], seen = new Set<object>(), todo: object[] = [...roots];
    while (todo.length) {
      const o = todo.pop()!; if (seen.has(o)) continue; seen.add(o);
      let k: string[] | null = null, v: unknown[];
      if (o instanceof Map) v = [...o].flat(); else if (o instanceof Set) v = [...o];
      else if (ArrayBuffer.isView(o)) v = Array.from(o as Float64Array);
      else if (Array.isArray(o)) v = o.slice();
      else { k = Object.keys(o); v = k.map(x => (o as Record<string, unknown>)[x]); }
      const was = this.last.get(o), note = was && same(was, k, v) ? was : { o, k, v };
      this.last.set(o, note); notes.push(note);
      for (let i = 0; i < v.length; i++) if (isObj(v[i]) && !(k && this.fixed.has(k[i]))) todo.push(v[i] as object);
    }
    return { t, notes };
  }

  /** Put everything back as it was then. */
  static restore(s: Snap) {
    for (const { o, k, v } of s.notes) {
      if (k) {
        const r = o as Record<string, unknown>;
        for (const x of Object.keys(r)) if (!k.includes(x)) delete r[x];
        k.forEach((x, i) => { if (!Object.is(r[x], v[i])) r[x] = v[i]; });
      } else if (o instanceof Map) { o.clear(); for (let i = 0; i < v.length; i += 2) o.set(v[i], v[i + 1]); }
      else if (o instanceof Set) { o.clear(); for (const x of v) o.add(x); }
      else if (ArrayBuffer.isView(o)) (o as Float64Array).set(v as number[]);
      else { const a = o as unknown[]; a.length = v.length; for (let i = 0; i < v.length; i++) a[i] = v[i]; }
    }
  }
}

/** The last few minutes, a moment every so often: the oldest goes as a new one comes. What led up to a moment that is still
 *  spoken of (`marks`) stays, however long ago. */
export class Tape {
  private rec = new Recorder(); private snaps: Snap[] = []; private kept: Snap[] = [];
  constructor(readonly length = 180, readonly every = 0.5, readonly lead = 15) {}
  get moments(): readonly Snap[] { return this.kept.length ? [...this.kept, ...this.snaps] : this.snaps; }
  /** How far back it reaches from a time [s]. */
  reach(t: number) { return this.snaps.length ? t - this.snaps[0].t : 0; }
  /** Note this moment, if it is time for one. */
  step(t: number, roots: () => readonly object[], marks: () => readonly number[] = () => []) {
    const last = this.snaps.at(-1);
    if (last && t - last.t < this.every - 1e-6 && t >= last.t) return;
    this.mark(t, roots());
    const by = this.kept.length || this.snaps[0].t < t - this.length - 1e-6 ? marks() : [], spoken = (s: Snap) => by.some(m => s.t > m - this.lead && s.t < m + 1);
    if (this.kept.length) this.kept = this.kept.filter(spoken);
    while (this.snaps[0].t < t - this.length - 1e-6) { const s = this.snaps.shift()!; if (spoken(s)) this.kept.push(s); }
  }
  /** There is a moment within a second of this one. */
  has(t: number) { return this.moments.some(s => Math.abs(s.t - t) <= 1); }
  /** This moment, whether or not one is due. */
  mark(t: number, roots: readonly object[]) { const s = this.rec.take(t, roots); if (this.snaps.at(-1)?.t === t) this.snaps.pop(); this.snaps.push(s); return s; }
  /** The last moment at or before a time; the oldest there is if it reaches no further back. */
  at(t: number) { let s: Snap | undefined; for (const x of this.moments) { if (x.t > t + 1e-6 && s) break; s = x; } return s; }
  /** She goes on from here: what came after is gone. */
  cut(t: number) { while (this.snaps.length && this.snaps.at(-1)!.t > t + 1e-6) this.snaps.pop(); this.kept = this.kept.filter(s => s.t <= t + 1e-6); }
  clear() { this.snaps = []; this.kept = []; }
}
