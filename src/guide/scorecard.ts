// How a run went, from the moment the place opened: the figures the exercises are debriefed on, for a run nobody set as
// an exercise, each with the time it was reached so that the moment can be looked at again. Its fields are plain ones: the
// tape notes them with the ship (physics/snapshot.ts), and a run that is taken back takes back what was measured in it.
import { approachSpeed, displacement } from '../physics/berths';
import { lineMBL } from '../physics/mooring';
import type { ContactEvent, Runtime, Touch } from '../physics/runtime';
import type { Traffic } from '../physics/traffic';
import { TOUCH, thing } from '../outcome';
import { fmtKn, fmtPct } from '../ui/fmt';
import { HALF_RULE, guideSpeed } from './align';
import type { Ctx } from './context';
import { fenderRow, judge, liesRow, mmss } from './exercises';
import type { Row } from './types';

/** The worst of something, and when it was. */
interface Peak { v: number; at: number; of?: string; d?: number; cm?: number }

/** The clear water between two hulls [m]: from every corner of one to the sides of the other, both ways. */
export function hullGap(a: Traffic['st'], ha: [number, number][], b: Traffic['st'], hb: [number, number][]) {
  const at = (s: Traffic['st'], h: [number, number][]) => { const c = Math.cos(s.psi), n = Math.sin(s.psi); return h.map(([x, y]) => [s.n + x * c - y * n, s.e + x * n + y * c]); };
  const p = at(a, ha), q = at(b, hb); let d = Infinity;
  for (const [u, w] of [[p, q], [q, p]]) for (const [n, e] of u) for (let i = 0; i < w.length; i++) {
    const [n0, e0] = w[i], [n1, e1] = w[(i + 1) % w.length], dn = n1 - n0, de = e1 - e0, k = Math.max(0, Math.min(1, ((n - n0) * dn + (e - e0) * de) / (dn * dn + de * de || 1)));
    d = Math.min(d, Math.hypot(n - n0 - k * dn, e - e0 - k * de));
  }
  return d;
}

export class Score {
  private first: ContactEvent | null = null; private hard: Touch | null = null;
  private squeeze: Peak | null = null; private closing: Peak | null = null; private water: Peak | null = null; private line: Peak | null = null;
  private near: Peak | null = null; private ground: Peak | null = null; private aground = false;
  private heel: Peak | null = null; private tow: Peak | null = null; private station: Peak | null = null;

  /** Several times a second while she runs. */
  step(c: Ctx, rt: Runtime, hull: [number, number][]) {
    const t = c.t, more = (p: Peak | null, v: number, of?: string): Peak | null => (Number.isFinite(v) && !(p && p.v >= v) ? { v, at: t, of } : p);
    for (let i = rt.contactLog.length - 1; i >= 0; i--) {     // the log is newest first, and short
      const ev = rt.contactLog[i]; if (!ev.hits.length) continue;
      this.first ??= ev;
      for (const h of ev.hits) if (!this.hard || h.vn > this.hard.vn) this.hard = { ...h };
      if (ev.maxDefl > (this.squeeze?.v ?? 0)) this.squeeze = { v: ev.maxDefl, at: ev.t };
    }
    // the guideline is one for ships, and in the last metres it asks for less than they land at: there the touch itself is judged
    if (c.spec.LOA >= 40 && c.berth && c.berth.dist < c.spec.LOA) for (const q of c.quay) if (q.d < 30 && q.d > 5) { const v = q.closing / guideSpeed(c.spec, q.d); if (v > (this.closing?.v ?? 0)) this.closing = { v, at: t, d: q.d, cm: q.closing }; }
    if (Number.isFinite(c.ukc) && c.ukc < (this.water?.v ?? Infinity) - 0.05) this.water = { v: Math.max(0, c.ukc), at: t };
    for (const l of rt.lines) if (l.state !== 'stowed') this.line = more(this.line, l.peakT / lineMBL(l), l.name);
    if (rt.aground && !this.aground) this.ground = more(this.ground, c.sog);
    this.aground = rt.aground;
    for (const o of rt.traffic) {
      if (o.setup.moored || Math.hypot(o.st.n - rt.state.n, o.st.e - rt.state.e) > (c.spec.LOA + o.spec.LOA) / 2 + 300) continue;
      const d = hullGap(rt.state, hull, o.st, o.hull); if (d < (this.near?.v ?? Infinity) - 0.5) this.near = { v: d, at: t, of: o.setup.label };
    }
    if (c.tow) { this.heel = more(this.heel, c.heel ? Math.abs(c.heel.phi / c.heel.edge) : NaN); this.tow = more(this.tow, c.tow.T / c.tow.mbl); }
    if (c.dp?.mode === 'auto') this.station = more(this.station, c.dp.err);
  }

  /** Her first contact and her hardest, whatever has dropped off the runtime's short log since. */
  touches(): Pick<ContactEvent, 't' | 'hits'>[] { return this.first ? [this.first, ...(this.hard ? [{ t: this.hard.t, hits: [this.hard] }] : [])] : []; }
  /** The moments worth keeping on the tape: those of the figures as they stand. */
  marks(): number[] {
    return [this.first?.t, this.hard?.t, ...[this.squeeze, this.closing, this.water, this.line, this.near, this.ground, this.heel, this.tow, this.station].map(p => p?.at)].flatMap(t => t ?? []);
  }

  /** The run in lines. `lies`: where she lies counts, as she is at her berth; `t`: when it was over. */
  rows(c: Ctx, rt: Runtime, lies: boolean, t = c.t): Row[] {
    const out: Row[] = [], land = approachSpeed(displacement(c.spec)), cm = (v: number) => `${(v * 100).toFixed(0)} cm/s`;
    const touch = (label: string, h: Touch): Row => {
      const f = h.with === 'fender', lim = f ? land : TOUCH;
      return { label, at: h.t, you: `${cm(h.vn)} on ${f ? 'the fenders' : thing(h.with, rt.traffic)}`, verdict: judge(h.vn, lim, 'too fast', f ? 1.5 * lim : 2 * lim),
        ref: f ? `the simulator's limit for her displacement is ${cm(land)}` : `the simulator calls ${cm(TOUCH)} and less a gentle touch` };
    };
    if (this.ground) out.push({ label: 'Took the ground', at: this.ground.at, you: `at ${fmtKn(this.ground.v)}`, verdict: 'aground' });
    if (lies) out.push(liesRow(c));
    const one = this.first && [...this.first.hits].sort((a, b) => a.t - b.t)[0];
    if (one) out.push(touch('First touch', one)); else out.push({ label: 'Contact', you: 'none' });
    if (one && this.hard && (this.hard.vn > one.vn + 0.005)) out.push(touch('Hardest touch', this.hard));
    if (this.squeeze) out.push({ ...fenderRow(this.squeeze.v), at: this.squeeze.at });
    if (this.closing) out.push({ label: 'Closing speed on the way in', at: this.closing.at, you: `${cm(this.closing.cm!)}, ${this.closing.d!.toFixed(0)} m off`, ref: `half the distance in cm/s is a published guideline (Ishihata): ${cm(HALF_RULE * this.closing.d!)} there` });
    if (this.line && this.line.v > 0.01) out.push({ label: 'Hardest line', at: this.line.at, you: `${fmtPct(this.line.v)} of its breaking load, ${this.line.of}`, ref: 'it parts at 100 %; up to 80 % is OK here', verdict: judge(this.line.v, 0.8, 'too much', 1) });
    if (this.heel) out.push({ label: 'Peak heel', at: this.heel.at, you: `${fmtPct(this.heel.v)} of the way to the deck edge`, ref: 'at 100 % the deck edge goes under', verdict: judge(this.heel.v, 1, 'too far', 1) });
    if (this.tow) out.push({ label: 'Peak towline load', at: this.tow.at, you: `${fmtPct(this.tow.v)} of its breaking load`, ref: 'it parts at 100 %; up to 80 % is OK here', verdict: judge(this.tow.v, 0.8, 'too much', 1) });
    if (this.station) out.push({ label: 'Furthest off her set point', at: this.station.at, you: `${this.station.v.toFixed(1)} m on the console` });
    if (this.near) out.push({ label: 'Nearest ship under way', at: this.near.at, you: `${this.near.v.toFixed(0)} m, ${this.near.of}` });
    if (this.water) out.push({ label: 'Least water under her', at: this.water.at, you: `${this.water.v.toFixed(1)} m` });
    out.push({ label: 'Time', you: mmss(t) });
    return out;
  }
}
