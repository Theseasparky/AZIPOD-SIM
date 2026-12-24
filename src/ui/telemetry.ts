// The wind and the current as the bridge shows them. The readouts and the compass card on the chart are both written from
// the one snapshot kept here, so that they cannot say two different things.
import { KN } from '../physics/consts';
import type { Reading } from '../physics/sensors';

const EVERY = 0.25;            // s between two looks at the instruments
const WINDOW = 12;             // s the mean and the gust are taken over
const SHOWN = 240;             // ms the figures stand at least, at any speed of the clock
const ONE_S = Math.round(1 / EVERY);

/** Angles in radians, speeds in m/s. */
export interface EnvTelemetry {
  /** Mean true wind over the last 12 s: where it comes from, and its speed. */
  from: number; wind: number;
  /** The highest second of those 12 s, and whether it stands far enough above the mean to be called a gust. */
  gust: number; gusting: boolean;
  /** The wind on deck, from the bow: starboard positive. */
  rel: number;
  /** The current as the log and the receiver make it out: where it sets, and its speed. */
  set: number; cur: number;
}
type Look = { n: number; e: number; V: number; rn: number; re: number };
type Seen = Pick<Reading, 'windTrueSpeed' | 'windTrueFrom' | 'windRelAngle' | 'curEst'>;

export class EnvWatch {
  /** What every readout shows; the same object until the next one is made up. */
  now: EnvTelemetry = { from: 0, wind: 0, gust: 0, gusting: false, rel: 0, set: 0, cur: 0 };
  private looks: Look[] = []; private at = -Infinity; private shown = -Infinity; private run: unknown = null;

  /** Another wind was set: the figures start afresh from what the instruments read now. */
  afresh() { this.looks = []; this.at = this.shown = -Infinity; }

  /** Once a frame. `run`: the run she is in, `t`: its clock [s], `ms`: the wall clock. */
  step(run: unknown, t: number, ms: number, o: Seen) {
    if (run !== this.run || t < this.at) { this.run = run; this.afresh(); }          // another run, or back to an earlier moment of it
    if (t < this.at + EVERY - 1e-6) return;
    this.at = t;
    const V = o.windTrueSpeed;
    this.looks.push({ n: V * Math.cos(o.windTrueFrom), e: V * Math.sin(o.windTrueFrom), V, rn: Math.cos(o.windRelAngle), re: Math.sin(o.windRelAngle) });
    if (this.looks.length > WINDOW / EVERY) this.looks.shift();
    if (Math.abs(ms - this.shown) < SHOWN) return;
    this.shown = ms;
    const L = this.looks, sum = (k: keyof Look, a = L) => a.reduce((s, l) => s + l[k], 0), last = L.slice(-ONE_S);
    // seconds, not single looks: the scatter of the instrument is no gust
    let gust = 0; for (let i = 0; i + ONE_S <= L.length; i++) gust = Math.max(gust, sum('V', L.slice(i, i + ONE_S)) / ONE_S);
    const wind = sum('V') / L.length; gust = Math.max(gust, wind);
    const over = (gust - wind) / KN, cur = Math.hypot(...o.curEst);
    this.now = {
      from: Math.atan2(sum('e'), sum('n')), wind, gust, gusting: over > (this.now.gusting ? 2 : 3),
      rel: Math.atan2(sum('re', last), sum('rn', last)), set: cur > 0.02 ? Math.atan2(o.curEst[1], o.curEst[0]) : this.now.set, cur,
    };
  }
}
export const envWatch = new EnvWatch();
