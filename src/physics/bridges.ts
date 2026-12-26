// Bridges over the water: fixed ones, and the movable spans a bridge tender opens (bascule leaves that lift, swing
// spans that turn on their pivot pier). Each has a vertical clearance, given as charted in the US above mean high
// water; the clearance she has now is that plus however far the tide stands below MHW. A ship whose air draft is
// more than the clearance meets the span: while it is down (or moving) it is a solid in her way, and she strikes it.
import { bboxOf, type Obstacle, type Pt } from './contact';
import type { ShipSpec } from './ship';

export type BridgeKind = 'fixed' | 'bascule' | 'swing';
export interface BridgeDef {
  id: string; name: string; kind: BridgeKind;
  /** The span over the water (the deck in plan): bank to bank, as charted. */
  poly: Pt[];
  /** Movable spans: the span's axis across the channel, end a to end b (hinges of a double-leaf bascule; a swing
   *  span turns on the pier at its middle), and the deck's width along the channel. */
  a?: Pt; b?: Pt; width?: number;
  /** Vertical clearance with the span down [m above MHW], and the level of MHW above chart datum. */
  clr: number; mhw: number;
  /** Seconds from the tender's go to fully open (and the same to close). */
  moveSec?: number;
  /** How long after a call the tender starts (horn, traffic gates down; a swing bridge's tender called out). */
  callSec?: number;
  /** A railway bridge: left open, lowered for trains (s into the run of the first, every, and how long down). */
  trains?: { first: number; every: number; down: number };
  /** Opens only at set times: every `every` s from `at` s into the run (an Intracoastal schedule). */
  schedule?: { at: number; every: number };
  vhf?: string;
  /** Over a side canal, off the channel that is steered through. */
  side?: boolean;
  /** The opening rule in a sentence, as published (shown to the player). */
  rule?: string;
}

/** Height above the waterline of the highest point of her (mast, radar arch, antennas) [m]. */
export function airDraftOf(sp: Pick<ShipSpec, 'look'> & { airDraft?: number }) {
  if (sp.airDraft !== undefined) return sp.airDraft;
  const lk = sp.look, decks = (lk.decks ?? []).map(d => d.h);
  return Math.max(lk.bridgeH + 3, lk.funnel?.h ?? 0, ...decks) + 2;
}

export type BridgeState = 'closed' | 'called' | 'opening' | 'open' | 'closing';
const STEEL = { k: 6e6, c: 1.5e6, mu: 0.3, unload: 0.04 };

export class BridgeSim {
  state: BridgeState;
  /** 0 down, 1 fully open. */
  p: number;
  t = 0;                      // time in the state [s]
  msg = '';
  private wantClose = false;
  private quietT = 0;         // time open with her clear of the span
  private passed = false;     // she has been under it since it opened
  readonly obstacle: Obstacle;

  constructor(public def: BridgeDef) {
    const open = def.kind !== 'fixed' && !!def.trains;
    this.state = open ? 'open' : 'closed'; this.p = open ? 1 : 0;
    const bb = bboxOf(def.poly);
    this.obstacle = { poly: def.poly, ...STEEL, kind: 'pier', bbox: bb, name: `${def.name}` };
  }
  /** Clearance under the span now [m], with the water at `level` above chart datum; Infinity when fully open. */
  clearance(level: number) { return this.def.kind !== 'fixed' && this.p >= 1 ? Infinity : this.def.clr + this.def.mhw - level; }
  closedClearance(level: number) { return this.def.clr + this.def.mhw - level; }
  /** Is the span in the way of a ship with this air draft? */
  blocks(air: number, level: number) { return air > this.clearance(level); }
  /** A call on the VHF (or the horn) for an opening. Returns the tender's answer. */
  request(t: number): string {
    const d = this.def;
    if (d.kind === 'fixed') return `${d.name} is fixed: ${d.clr.toFixed(1)} m at MHW.`;
    if (this.train(t)) return `${d.name}: a train is due, the bridge stays down until it has passed.`;
    if (this.state === 'open' || this.state === 'opening') { this.wantClose = false; this.quietT = 0; return `${d.name}: the bridge is ${this.state}, come ahead.`; }
    if (this.state === 'called') return `${d.name}: the opening is coming, stand by.`;
    if (d.schedule) {
      const next = nextScheduled(d.schedule, t);
      if (next - t > 30) { this.pendingAt = next; return `${d.name}: the next opening is in ${Math.round((next - t) / 60)} min, ${clock(next)}.`; }
    }
    this.call(); return `${d.name}: opening for you${d.callSec && d.callSec > 90 ? `, the tender is on the way (about ${Math.round(d.callSec / 60)} min)` : ''}.`;
  }
  private pendingAt = -1;
  /** When she is expected for a set opening [s into the run]; −1: she is not. */
  get due() { return this.pendingAt; }
  private call() { this.state = 'called'; this.t = 0; this.wantClose = false; this.quietT = 0; this.passed = false; }
  private train(t: number) {
    const tr = this.def.trains; if (!tr || t < tr.first - 120) return false;
    const k = (t - tr.first + 120) % tr.every;
    return k < tr.down + 120;                       // the bridge goes down two minutes before the train
  }
  /** Advance; `near`: her distance from the span's line [m] (negative: under it), so the tender keeps it open for her. */
  step(dt: number, t: number, near: number) {
    const d = this.def; if (d.kind === 'fixed') return;
    const move = d.moveSec ?? 60;
    this.t += dt;
    const train = this.train(t);
    if (this.pendingAt >= 0 && t >= this.pendingAt) { this.pendingAt = -1; if (this.state === 'closed') this.call(); }
    switch (this.state) {
      case 'called': if (this.t >= (d.callSec ?? 30)) { this.state = 'opening'; this.t = 0; this.msg = 'opening'; } break;
      case 'opening': this.p = Math.min(1, this.p + dt / move); if (this.p >= 1) { this.state = 'open'; this.t = 0; } break;
      case 'open':
        if (train && near > 5) { this.wantClose = true; this.msg = 'train'; }
        else if (!d.trains) {
          // the tender lowers it once she is through and clear (half a minute), or after five minutes if she never
          // comes; never on top of her
          if (near < 5) this.passed = true;
          this.quietT = near > 40 ? this.quietT + dt : 0;
          if (this.quietT > (this.passed ? 30 : 300)) this.wantClose = true;
        }
        if (this.wantClose && near > 5) { this.state = 'closing'; this.t = 0; this.wantClose = false; }
        break;
      case 'closing':
        if (near < 5) { this.state = 'opening'; this.t = 0; break; }   // she is under it: up again
        this.p = Math.max(0, this.p - dt / move); if (this.p <= 0) { this.state = 'closed'; this.t = 0; this.quietT = 0; }
        break;
      case 'closed':
        if (d.trains && !train) this.call();         // the train has gone: back up
        break;
    }
  }
  /** Her distance from the span (0 under it), from a point on her (the CG) and her half length. */
  distance(n: number, e: number, halfL: number) {
    const d = this.def;
    if (d.a && d.b) {
      // a movable span: how far she is up or down the channel from it, and, off to the side of it, from its nearer end
      const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), un = (d.b[0] - d.a[0]) / L, ue = (d.b[1] - d.a[1]) / L, dn = n - d.a[0], de = e - d.a[1];
      const along = dn * un + de * ue, off = Math.max(0, Math.abs(de * un - dn * ue) - (d.width ?? 10) / 2);
      return Math.max(0, Math.hypot(off, Math.max(0, -along, along - L)) - halfL);
    }
    return Math.max(0, polyDist(d.poly, n, e) - halfL);
  }
  /** Distance from a point to the span's footprint (0 on it). */
  footDist(n: number, e: number) { return polyDist(this.def.poly, n, e); }
  label(level: number, air: number) {
    const c = this.clearance(level), d = this.def;
    const st = d.kind === 'fixed' ? 'fixed' : this.state === 'called' ? 'opening soon' : this.state;
    return { st, clr: c, fits: air <= c, text: `${d.name}: ${st}, ${isFinite(c) ? `${c.toFixed(1)} m clear` : 'no limit'} (her air draft ${air.toFixed(1)} m)` };
  }
}

export function nextScheduled(s: { at: number; every: number }, t: number) {
  return t <= s.at ? s.at : s.at + Math.ceil((t - s.at) / s.every) * s.every;
}
/** Run time as a clock on the hour the run started at (00:00). */
export function clock(t: number) { const m = Math.floor(t / 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
/** Distance from a point to a polygon (0 inside). */
function polyDist(r: Pt[], n: number, e: number) {
  let inside = false, best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [an, ae] = r[j], [bn, be] = r[i];
    if ((be > e) !== (ae > e) && n < (an - bn) * (e - be) / (ae - be) + bn) inside = !inside;
    const dn = bn - an, de = be - ae, L2 = dn * dn + de * de, t = L2 ? Math.max(0, Math.min(1, ((n - an) * dn + (e - ae) * de) / L2)) : 0;
    best = Math.min(best, Math.hypot(n - an - t * dn, e - ae - t * de));
  }
  return inside ? 0 : best;
}
/** A movable span's deck from its axis and width. */
export function spanPoly(a: Pt, b: Pt, width: number): Pt[] {
  const un = b[0] - a[0], ue = b[1] - a[1], L = Math.hypot(un, ue), vn = -ue / L * width / 2, ve = un / L * width / 2;
  return [[a[0] + vn, a[1] + ve], [b[0] + vn, b[1] + ve], [b[0] - vn, b[1] - ve], [a[0] - vn, a[1] - ve]];
}
