// Scripted headless runs: what each drill does in this model. The cards and the tests make claims about
// them ("the 180° turn is the shortest of the powered stops", "an astern order at once is held off"), and
// these runs are what those claims are checked against. Used by the tests; the app never imports them.
import { DEG, KN } from '../physics/consts';
import { buildHull, setHull } from '../physics/contact';
import { DT, Runtime } from '../physics/runtime';
import { engines, fullAstern, primeRunning } from '../physics/pilot';
import { SHIP, setShip } from '../physics/ship';
import type { ShipSpec } from '../physics/ship';
import { makeState } from '../physics/sim';
import type { Env } from '../physics/sim';
import { leverToJet } from '../physics/units/jet';
import { consoleOf } from './controls';
import type { Order } from './controls';

const calm: Env = { windSpeed: 0, windFrom: 0, gusts: false, current: () => [0, 0], depth: Infinity };
const OPEN = { obstacles: [], fenders: [], bollards: [], depthAt: () => Infinity };

/** The ways to stop a twin-pod ship that the guide teaches (or warns about). */
export type StopMethod = 'swing180' | 'reverse' | 'reverse-direct' | 'indirect';
export interface StopRun {
  /** Her speed at the first order [kn]. */
  kn0: number;
  /** Track reach in ship lengths, and the time it took [s]. */
  reach: number; time: number;
  /** Heading change [°]. */
  heading: number;
  stopped: boolean;
  /** An order was held off by the reverse interlock at some point. */
  blocked: boolean;
}

/**
 * A twin-pod ship under way at `frac` of her top speed (Nowicki's tests ran at about 65 % of service speed)
 * is stopped by one of the methods, in deep calm water, until her speed is below half a knot.
 */
export function scriptedStop(spec: ShipSpec, method: StopMethod, frac = 0.65, limit = 2000): StopRun {
  const prev = SHIP;
  setShip(spec.id); setHull(buildHull(spec.L, spec.B, spec.xg, spec.LOA));
  try {
    const kn0 = frac * spec.vmaxKn, r0 = Math.min(1, kn0 / spec.vmaxKn);
    const st = makeState(spec, 0, 0, 0, kn0);
    st.pods.forEach(p => (p.rpm = r0));
    const cmd = { pods: spec.pods.map(() => ({ alpha: 0, rpm: r0 })), bt: 0 };
    const rt = new Runtime(spec, st, cmd, calm, OPEN);
    rt.setLever('indep');
    const out = (i: number) => (spec.pods[i].y < 0 ? -1 : 1);                       // outboard sign of each pod
    const below = () => st.pods.every(p => Math.abs(p.rpm) <= spec.revInterlock - 0.01);
    let path = 0, pn = st.n, pe = st.e, t = 0, blocked = false, staged = false;
    for (; t < limit; t += DT) {
      if (method === 'swing180') cmd.pods.forEach((p, i) => { p.alpha = out(i) * 179.9 * DEG; p.rpm = Math.abs(st.pods[i].alpha) > 160 * DEG ? 1 : 0.25 * r0; });
      else if (method === 'reverse-direct') cmd.pods.forEach(p => { p.alpha = 0; p.rpm = -1; });
      else {
        if (!staged && below()) staged = true;                                       // bring the rpm under the limit first, then astern
        cmd.pods.forEach((p, i) => { p.alpha = method === 'indirect' ? out(i) * 30 * DEG : 0; p.rpm = staged ? -1 : 0.25; });
      }
      rt.step(DT);
      if (rt.status.revBlocked.some(Boolean)) blocked = true;
      path += Math.hypot(st.n - pn, st.e - pe); pn = st.n; pe = st.e;
      if (Math.hypot(st.u, st.v) < 0.5 * KN) break;
    }
    return { kn0, reach: path / spec.L, time: t, heading: st.psi / DEG, stopped: Math.hypot(st.u, st.v) < 0.5 * KN, blocked };
  } finally {
    setShip(prev.id); setHull(buildHull(prev.L, prev.B, prev.xg, prev.LOA));
  }
}

/** Runs `fn` with `spec` as the ship in use (the hull for contact is global), and puts the previous ship back. */
export function withShip<T>(spec: ShipSpec, fn: () => T): T {
  const prev = SHIP;
  setShip(spec.id); setHull(buildHull(spec.L, spec.B, spec.xg, spec.LOA));
  try { return fn(); } finally { setShip(prev.id); setHull(buildHull(prev.L, prev.B, prev.xg, prev.LOA)); }
}

export interface AsternRun {
  /** Her speed when astern was ordered [kn]. */
  kn0: number;
  /** Track reach in ship lengths until her ahead speed changes sign (the IMO definition), and the time [s]. */
  reach: number; time: number;
  /** When the engine started astern [s after the order] and the shaft speed it started at (fraction of full rpm). */
  startAt: number; startShaft: number;
  /** The engine room's messages, in order, with repeats removed. */
  msgs: string[];
  stopped: boolean;
}

/** A direct-reversing ship running at engine order `order` (1 is navigation full), ordered full astern on the telegraph. */
export function scriptedCrashAstern(spec: ShipSpec, limit = 2400, order = 1): AsternRun {
  return withShip(spec, () => {
    const kn0 = 0.97 * order * spec.vmaxKn;
    const st = makeState(spec, 0, 0, 0, kn0);
    primeRunning(spec, st, order);
    const cmd = { pods: spec.pods.map(() => ({ alpha: 0, rpm: 0 })), bt: 0 };
    engines(spec, cmd, order);
    const rt = new Runtime(spec, st, cmd, calm, OPEN);
    for (let t = 0; t < 5; t += DT) rt.step(DT);
    engines(spec, cmd, fullAstern(spec));
    const msgs: string[] = [];
    let path = 0, pn = st.n, pe = st.e, t = 0, startAt = NaN, startShaft = NaN;
    for (; t < limit; t += DT) {
      rt.step(DT);
      path += Math.hypot(st.n - pn, st.e - pe); pn = st.n; pe = st.e;
      const m = rt.status.msg[0] ?? '';
      if (m && msgs[msgs.length - 1] !== m) msgs.push(m);
      if (Number.isNaN(startAt) && m === 'STARTING ASTERN') { startAt = t; startShaft = st.pods[0].rpm; }
      if (st.u <= 0) break;
    }
    return { kn0, reach: path / spec.L, time: t, startAt, startShaft, msgs, stopped: st.u <= 0 };
  });
}

export interface JetRun { kn0: number; reach: number; time: number; heading: number; stopped: boolean }

/** A waterjet ship under way, stopped with the buckets down and the throttle up, or left to coast on the engines idling. */
export function scriptedJetStop(spec: ShipSpec, mode: 'buckets' | 'coast', frac = 0.7, limit = 600): JetRun {
  return withShip(spec, () => {
    const kn0 = frac * spec.vmaxKn;
    const st = makeState(spec, 0, 0, 0, kn0);
    primeRunning(spec, st, frac);
    const cmd = { pods: spec.pods.map(() => ({ alpha: 0, rpm: 0, bucket: 1 })), bt: 0 };
    engines(spec, cmd, frac);
    const rt = new Runtime(spec, st, cmd, calm, OPEN);
    for (let t = 0; t < 5; t += DT) rt.step(DT);
    if (mode === 'buckets') engines(spec, cmd, fullAstern(spec)); else cmd.pods.forEach(p => { p.rpm = 0; p.bucket = 1; });
    let path = 0, pn = st.n, pe = st.e, t = 0;
    for (; t < limit; t += DT) {
      rt.step(DT);
      path += Math.hypot(st.n - pn, st.e - pe); pn = st.n; pe = st.e;
      if (Math.hypot(st.u, st.v) < 0.5 * KN) break;
    }
    return { kn0, reach: path / spec.L, time: t, heading: st.psi / DEG, stopped: Math.hypot(st.u, st.v) < 0.5 * KN };
  });
}

/** An order as the first drills word it for her console (controls.ts), given on a run. `much` below zero turns her to port. */
export function give(rt: Runtime, order: Order, much = 0.3) {
  const { spec, cmd } = rt, con = consoleOf(spec);
  if (con === 'stick') {
    const j = rt.dps!.joy;
    if (order === 'ahead') j.x = much; else if (order === 'astern') j.x = -much; else if (order === 'stop') j.x = j.y = j.r = 0; else j.r = order === 'turn' ? much / 0.6 : 0;
    return;
  }
  const tel = spec.pods[0].shaft?.telegraph, turned = con === 'drives' || con === 'rotor' || con === 'pads', helmed = !turned && con !== 'pods';
  if (order === 'turn' || order === 'steady') {
    const a = order === 'turn' ? much / 0.3 * 25 * DEG : 0;
    // drives and pods aft take the stern to port, the tractor's drives forward of midships her bow to starboard; helm to starboard
    cmd.pods.forEach((p, i) => { const fwd = spec.pods[i].x > 0; p.alpha = helmed ? a : con === 'rotor' && fwd ? 0 : fwd ? a : -a; });
    return;
  }
  const f = order === 'stop' ? 0 : con === 'telegraph' ? (order === 'ahead' ? tel!.ahead[0] : -tel!.astern[1]) : con === 'gear' ? (order === 'ahead' ? 1 : -1) * inGear(spec) : order === 'ahead' ? much : -much;
  if (con === 'jets') { const j = leverToJet(f, spec.pods[0].jet!.idle); cmd.pods.forEach(p => Object.assign(p, j)); return; }
  if (!turned) { engines(spec, cmd, f); return; }
  cmd.pods.forEach(p => { p.rpm = Math.abs(f); if (order !== 'stop') p.alpha = f < 0 ? Math.PI : 0; });
}
/** In gear with the throttle down: the shaft speed of an idling engine. */
const inGear = (spec: ShipSpec) => spec.pods[0].shaft!.engine.nMin!;
