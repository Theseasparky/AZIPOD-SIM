// What needs saying to the bridge, in three tiers, and which of it is up at any moment. No DOM here.
//   critical: it is happening (aground, flooding, an anchor dragging, a hard contact)
//   caution:  it is about to, or something is overloaded (grounding or contact ahead)
//   advisory: good to know (a landing, a line ashore, an answer on the radio)
export type Tier = 'critical' | 'caution' | 'advisory';
const RANK: Record<Tier, number> = { critical: 0, caution: 1, advisory: 2 };

export interface Alarm {
  id: string; tier: Tier; text: string;
  good?: boolean;                          // it went well: shown in green
  /** What is read out, where the text itself changes all the time (a countdown). */
  say?: string;
  /** Where on the chart it is [n, e]. */
  at?: [number, number];
  /** It has to be so for this long before it shows, and stays this long after it has ceased [ms]: a prediction that
   *  comes and goes with every new track does not flicker. */
  enter?: number; leave?: number;
}

/** What is up: entered, and not yet left. Most pressing first; within a tier in the order they were given. */
export class Board {
  private up = new Map<string, { a: Alarm; since: number; last: number; order: number }>();
  clear() { this.up.clear(); }
  /** These are over now, however long they would have stayed: what was predicted has happened. */
  drop(...ids: string[]) { for (const id of ids) this.up.delete(id); }
  step(now: number, list: Alarm[]): Alarm[] {
    list.forEach((a, order) => {
      const u = this.up.get(a.id);
      if (u) { u.a = a; u.last = now; u.order = order; } else this.up.set(a.id, { a, since: now, last: now, order });
    });
    for (const [id, u] of this.up) {
      const gone = now - u.last, shown = u.last - u.since >= (u.a.enter ?? 0);
      if (gone > 0 && (!shown || gone > (u.a.leave ?? 0))) this.up.delete(id);
    }
    return [...this.up.values()].filter(u => u.last - u.since >= (u.a.enter ?? 0))
      .sort((p, q) => RANK[p.a.tier] - RANK[q.a.tier] || p.order - q.order).map(u => u.a);
  }
}

/** A level that is entered at one figure and left at another, so that it does not chatter about the limit. */
export class Latch {
  on = false;
  constructor(private enter: number, private leave: number) {}
  /** Below `enter` it is on, until it is above `leave`. */
  below(v: number) { this.on = v < (this.on ? this.leave : this.enter); return this.on; }
}

const STEPS = [10, 20, 30, 45, 60, 90, 120, 180, 240, 300];
/** A countdown as it is read out: in steps, so that it is said now and then and not every second. */
export const soon = (s: number) => { const k = STEPS.find(x => s <= x); return k ? `within ${k} seconds` : 'later'; };

/** The tier of something raised once: what has happened to her, or what may. */
export const tierOf = (text: string, cls: '' | 'good' | 'heavy'): Tier =>
  cls !== 'heavy' ? 'advisory' : /COLLISION|CAPSIZED|SHIP LOST|PARTED|BREACHED|DRAGGING|DECK EDGE|^AGROUND|^Bridge strike/.test(text) ? 'critical' : 'caution';
