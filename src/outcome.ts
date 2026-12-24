// How it went, in words: what she touched, whether the touch ahead is the landing she is making for, and when a place is
// done. The limits here are this simulator's own (what counts as alongside, or as there); they are no port's figures.
import { approachSpeed, displacement } from './physics/berths';
import { fmtPct } from './ui/fmt';
import { DEG, KN } from './physics/consts';
import type { LockSim } from './physics/lock';
import type { Track } from './physics/predict';
import type { ContactEvent, Runtime, Touch } from './physics/runtime';
import { wrapAngle, type ShipSpec } from './physics/ship';

export interface Target { n: number; e: number; psi: number; name: string }      // psi in degrees
/** Slower than this a hull lands on what she touches; from here on she strikes it [m/s]. */
export const TOUCH = 0.1;

// ---------------------------------------------------------------- what she touched
const NAME: Record<string, string> = { finger: 'finger pier', 'lock gate': 'lock gate', ship: 'ship' };
/** A thing she touched, by the name the player knows it by. */
export function thing(what: string, traffic: Runtime['traffic'] = []) {
  const ship = /^collision with (.*)$/.exec(what)?.[1];
  if (ship) return traffic.find(t => t.setup.label === ship)?.setup.moored ? 'moored yacht' : ship;
  return NAME[what] ?? what;
}
/** The touch to speak of: the hardest on anything that is no fender, else the fenders. */
export const worst = (ev: Pick<ContactEvent, 'hits'>): Touch | null => ev.hits.reduce<Touch | null>((a, h) => (!a || (h.with !== 'fender' && (a.with === 'fender' || h.vn > a.vn)) ? h : a), null);

/** A contact in a line. `home`: it was at the berth she makes for. */
export function contactText(ev: ContactEvent, traffic: Runtime['traffic'], home: boolean): { text: string; cls: '' | 'good' | 'heavy'; struck: boolean } {
  const h = worst(ev), v = h?.vn ?? ev.vn, cm = `${(v * 100).toFixed(0)} cm/s`, kj = ev.energy >= 1e3 ? `, ${(ev.energy / 1e3).toFixed(0)} kJ` : '';
  if (h && h.with !== 'fender') {
    const what = thing(h.with, traffic);
    if (v >= TOUCH) return { text: `Struck ${what}: ${cm}${kj}`, cls: 'heavy', struck: true };
    return /^(finger|pontoon)$/.test(h.with) || home && !/^collision/.test(h.with) ? { text: `Alongside ${what}: ${cm}`, cls: 'good', struck: false } : { text: `Touched ${what}: ${cm}`, cls: '', struck: false };
  }
  const word = ev.maxDefl > 1 ? 'Fender overloaded' : v <= 0.1 ? 'Landed gently' : v <= 0.2 ? 'Firm landing' : 'Heavy landing';
  return { text: `${word}: ${cm}${kj}, fender ${fmtPct(ev.maxDefl)}`, cls: ev.maxDefl > 1 || v > 0.2 ? 'heavy' : v <= 0.1 ? 'good' : '', struck: ev.maxDefl > 1 };
}

// ---------------------------------------------------------------- the berth
/** Where she lies from a berth: metres past it (− short) and to starboard of its line, and degrees off its heading. */
export function fromBerth(tg: Target, p: { n: number; e: number; psi: number }) {
  const c = Math.cos(tg.psi * DEG), s = Math.sin(tg.psi * DEG), dn = p.n - tg.n, de = p.e - tg.e;
  return { along: dn * c + de * s, off: -dn * s + de * c, turn: wrapAngle(p.psi - tg.psi * DEG) / DEG };
}
/** The way to the berth, in words. Forward of its mark she has to come back, whichever end goes in first. */
export function wayTo(tg: Target, p: { n: number; e: number; psi: number }) {
  const { along, off, turn } = fromBerth(tg, p), m = (x: number) => `${Math.abs(x) < 9.95 ? Math.abs(x).toFixed(1) : Math.abs(x).toFixed(0)} m`, t = Math.round(Math.abs(turn));
  return [
    Math.abs(along) < 0.5 ? 'at the mark' : along < 0 ? `${m(along)} to go` : `back ${m(along)}`,
    Math.abs(off) < 0.25 ? 'on the line' : `${m(off)} ${off > 0 ? 'right' : 'left'} of the line`,
    t < 1 ? 'lined up' : `turn ${t}° to ${turn < 0 ? 'starboard' : 'port'}`,
  ].join(' · ');
}
/** The predicted contact is the landing: at the berth she makes for, on its own face, and no faster than she may land there
 *  (on fenders her approach speed limit, on bare timber or concrete TOUCH). */
export function landing(t: Track, tg: Target | null, sp: ShipSpec) {
  const p = t.poses.at(-1); if (!tg || !p || t.contactT === null || !t.hit || /^collision/.test(t.hit.with ?? '')) return false;
  const d = fromBerth(tg, p);
  return Math.abs(d.along) < sp.LOA / 2 && Math.abs(d.off) < sp.B && Math.abs(d.turn) < 25 && t.hit.vn < (t.hit.with ? TOUCH : approachSpeed(displacement(sp)));
}

/** Lying on her lines she works against the fenders and the wall: a touch slower than TOUCH there is nothing coming. */
export const onHerLines = (t: Track, rt: Runtime) => !!t.hit && t.hit.vn < TOUCH && !/^collision/.test(t.hit.with ?? '') && fast(rt) >= 2 && sog(rt) < 0.15;

// ---------------------------------------------------------------- done
export interface Tol { along: number; off: number; hdg: number; kn: number }
/** How near the berth counts as berthed: more room along it for a big ship, and less heading, since her ends are far out. */
export const tolFor = (sp: Pick<ShipSpec, 'LOA' | 'B'>): Tol => ({
  along: Math.min(10, Math.max(1.5, 0.05 * sp.LOA)), off: Math.min(2.5, Math.max(1, 0.05 * sp.B)), hdg: sp.LOA < 40 ? 8 : sp.LOA < 120 ? 3 : 1.5, kn: 0.15,
});
export interface Seen { rt: Runtime; lock: LockSim | null; mem: Record<string, boolean> }
/** When a place is done. With a berth: lying at it, stopped, with `lines` fast. Else `when` says so, for `hold` seconds, and `said` is the end card's first line. */
export interface Done { tol?: Partial<Tol>; lines?: number; hold?: number; when?(s: Seen): boolean; said?: string }

const fast = (rt: Runtime) => rt.lines.filter(l => l.state === 'fast').length, sog = (rt: Runtime) => Math.hypot(rt.state.u, rt.state.v), hdg = (rt: Runtime, to: number) => Math.abs(wrapAngle(rt.state.psi - to * DEG)) / DEG;
const throughLock = (end: 'a' | 'b') => ({ rt, lock }: Seen) => { if (!lock) return false; const s = lock.local(rt.state.n, rt.state.e)[0]; return end === 'b' ? s > lock.L + rt.spec.LOA / 2 : s < -rt.spec.LOA / 2; };

/** The places that end without a berth, or ask for more than lying at it. */
export const DONE: Record<string, Done> = {
  quai27: { lines: 2 },
  'split-medmoor': { said: 'Moored stern-to, on both anchors', hold: 10, when: ({ rt }) => rt.anchors.filter(a => a.state === 'down').length >= 2 && fast(rt) >= 2 && sog(rt) < 0.1 },
  'ijm-approach': { said: 'In the lock and fast', hold: 10, when: ({ rt, lock }) => { if (!lock) return false; const [s, w] = lock.local(rt.state.n, rt.state.e); return s > 0 && s < lock.L && Math.abs(w) < lock.def.width / 2 && fast(rt) >= 2 && sog(rt) < 0.1; } },
  'ijm-lock-in': { said: 'Through the lock and in the canal', when: throughLock('b') },
  'ijm-lock-vlcc': { said: 'Through the lock and in the canal', when: throughLock('b') },
  'ijm-lock-out': { said: 'Through the lock and out', when: throughLock('a') },
  canal: { said: 'Through the channel', when: ({ rt }) => rt.state.n > 1800 },
  swing: { said: 'Turned, and out of the basin', when: ({ rt }) => hdg(rt, 180) < 25 && rt.state.n < -1160 },
  meet: { said: 'Both ships are past', when: ({ rt }) => rt.traffic.length > 1 && rt.traffic[0].st.n < rt.state.n - 400 && rt.traffic[1].st.n > rt.state.n + 400 },
  river: { said: 'Under the bridge and clear', when: ({ rt }) => rt.state.e > 2405 + rt.spec.LOA / 2 },
  ice: { said: 'Out of the ice again', when: ({ rt, mem }) => { if (rt.state.n > 2900) mem.north = true; return !!mem.north && rt.state.n < -50; } },
  escort: { said: 'The tanker’s swing is stopped', hold: 20, when: ({ rt }) => rt.state.t > 200 && !!rt.escort && Math.abs(rt.escort.st.r) < 0.02 * DEG && !rt.capsized },
  dp: { said: 'On station through the faults', hold: 30, when: ({ rt }) => rt.state.t > 420 && Math.abs(rt.state.e - 82) < 4 && Math.abs(rt.state.n) < 6 && sog(rt) < 0.2 },
  anchorage: { said: 'Anchored, and she holds', hold: 60, when: ({ rt }) => rt.anchors.some(a => a.state === 'down' && a.out > 3 * a.depth) && sog(rt) < 0.15 },
};

/** Watches a run until its place is done, once. */
export class Watch {
  private since = NaN; private mem: Record<string, boolean> = {}; over = false;
  constructor(private done: Done) {}
  /** True the moment it is done. */
  step(rt: Runtime, tg: Target | null, lock: LockSim | null) {
    if (this.over || !tg && !this.done.when) return false;
    const w = this.done.when, t = rt.state.t;
    let ok: boolean;
    if (w) ok = w({ rt, lock, mem: this.mem });
    else {
      const d = fromBerth(tg!, rt.state), tol = { ...tolFor(rt.spec), ...this.done.tol };
      ok = Math.abs(d.along) <= tol.along && Math.abs(d.off) <= tol.off && Math.abs(d.turn) <= tol.hdg && sog(rt) < tol.kn * KN && fast(rt) >= (this.done.lines ?? 0);
    }
    if (!ok || rt.aground) { this.since = NaN; return false; }
    if (Number.isNaN(this.since)) this.since = t;
    return (this.over = t - this.since >= (this.done.hold ?? 5));
  }
}
/** The contacts of a run, in a line: the first touch, and the hardest where that was another. */
export function touchText(log: readonly Pick<ContactEvent, 't' | 'hits'>[], traffic: Runtime['traffic'], from = 0) {
  const hits = log.filter(e => e.t >= from).flatMap(e => e.hits).sort((a, b) => a.t - b.t);
  if (!hits.length) return 'No contact';
  const cm = (h: Touch) => `${(h.vn * 100).toFixed(0)} cm/s`, first = hits[0], top = hits.reduce((a, b) => (b.vn > a.vn ? b : a)), on = (h: Touch) => (h.with === 'fender' ? 'the fenders' : thing(h.with, traffic));
  return top.vn < first.vn + 0.005 ? `Touched ${on(first)} at ${cm(first)}` : `First touch ${cm(first)} on ${on(first)}, hardest ${cm(top)} on ${on(top)}`;
}
