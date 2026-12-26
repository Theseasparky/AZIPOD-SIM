// Fast-time dynamic prediction (runs in a worker). Same model family as the ship,
// driven by the actual lever settings; optionally with an onboard-style mismatched model
// fed from sensor estimates. Produces the "current" track plus what-if alternatives.
import type { Anchor } from './anchor';
import { DEG, ShipSpec } from './ship';
import { Command, Env, Model, ShipState, World, cloneState, GUST, mismatched, rk4, thrusterEff, updateActuators, Wrench } from './sim';
import type { DPState } from './allocation';
import { DpSystem, type DpSnap } from './dp';
import { type JoyMem, joyOrders, type Stick } from './joystick';
import { ContactInfo, contactForces, Fender, Obstacle, Pt, type ShipFender } from './contact';
import type { MooringLine } from './mooring';
import { squat, type DepthField } from './harbour';
import type { HarbourIndex } from './spatial';
import { engines, fullAstern, helm, isHelmShip } from './pilot';

export type Alt = 'current' | 'port' | 'stbd' | 'crash' | 'coast';
export const ALT_LABEL: Record<Alt, string> = {
  current: 'As set', port: 'Pods 35° → port turn', stbd: 'Pods 35° → stbd turn', crash: 'Crash stop (pods swung)', coast: 'Stop rpm (coast)',
};

export interface PredictJob {
  id: number;
  shipId: string;
  onboard: boolean;
  state: ShipState; cmd: Command;
  wind: { V: number; from: number };
  current: [number, number] | null;     // uniform estimate, or null = use scenario field
  scenarioId: string; curKn: number; curSet: number; depth: number;
  /** Lines as they stand; `bp` is the point of the bollard a line is fast to, so the worker never needs its
   *  own (possibly out of date) copy of the berth's bollards. */
  lines: (Pick<MooringLine, 'fair' | 'bollard' | 'L0' | 'state'> & { bp?: Pt })[];
  ext: Wrench;
  /** Anchors on the bottom as they stand (held on the brake for the length of the prediction). */
  anchors?: Anchor[];
  horizon: number; alts: Alt[];
  /** Where water levels change: the levels now and a lock's gates as they stand. */
  water?: { outer: number; inner: number; chamber: number; gates: Obstacle[] };
  /** Fairlead height and each line's bollard height (parallel to lines), for three-dimensional lines. */
  lineZ?: { fair: number; bol: number[] };
  /** Given: her squat and the water under her are reckoned all along the track, as the simulation does (1: she is
   *  near a bank). Not given: one depth, `depth`, and no squat. */
  confined?: number;
  /** Boats lying in their berths near her. */
  boats?: Obstacle[];
  /** Fenders she carries over her side: the first touch is on them, not her plating. */
  shipFenders?: ShipFender[];
  /** On the joystick: the stick as it stands, and its holds, which go on working all along the track. Where they are
   *  to keep her is given in the same place and heading as `state`. */
  joy?: { stick: Stick; dp: DPState; mem: JoyMem; noisy: boolean };
  /** Her DP system, if it is what gives the orders. */
  dps?: DpSnap;
  /** Given: work out the margin of the track as well (margin()). What there is to be unsure of: gusts, and how the
   *  sensors read. */
  unsure?: { gusts: boolean; sensors: 'none' | 'real' | 'ais' };
}
export interface Pose { t: number; n: number; e: number; psi: number; u: number; v: number; r: number }
export interface Track { alt: Alt; poses: Pose[]; stopT: number | null; stopDist: number; dist: number; contactT: number | null; groundT: number | null;
  /** What she touches first there (none: a fender), and how fast she closes it [m/s]. */
  hit?: { with?: string; vn: number };
  /** How far from here she may be, second by second [m] (margin()). */
  margin?: number[] }

export interface ScenarioWorld { obstacles: Obstacle[]; fenders: Fender[]; bollards: Pt[]; depthAt: DepthField; current: (kn: number, set: number) => (n: number, e: number) => [number, number]; index?: HarbourIndex }

export function runPrediction(spec: ShipSpec, job: PredictJob, sw: ScenarioWorld): Track[] {
  const sp = job.onboard ? mismatched(spec) : spec;
  const model = new Model(sp, job.depth);
  const field = job.current ? ((): [number, number] => job.current!) : sw.current(job.curKn, job.curSet);
  const env: Env = { windSpeed: job.wind.V, windFrom: job.wind.from, gusts: false, current: field, depth: job.depth };
  // lines that carry their bollard point use it (each line gets its own entry), else the world's bollards
  const ownPts = job.lines.some(l => l.bp);
  const bollards: Pt[] = ownPts ? job.lines.map(l => l.bp ?? [0, 0]) : sw.bollards;
  const lines = job.lines.map((l, i) => ({ fair: l.fair, bollard: ownPts ? (l.bp ? i : -1) : l.bollard, L0: l.L0, state: ownPts && !l.bp && l.state === 'fast' ? 'stowed' : l.state,
    kind: 'head', name: '', lead: 0, mode: 'brake', T: 0, peakT: 0 })) as MooringLine[];
  const world: World = { obstacles: [], fenders: [], contact: false, lines, bollards, ext: job.ext, depthAt: sw.depthAt, squat: 0, anchors: job.anchors,
    ...(job.lineZ && ownPts ? { lineZ: { fair: job.lineZ.fair, bol: (i: number) => job.lineZ!.bol[i] ?? job.lineZ!.fair } } : {}) };
  const probe: ContactInfo = { active: false, points: [], fenders: [] }, solid = job.boats?.length ? sw.obstacles.concat(job.boats) : sw.obstacles;
  const startsInContact = (() => { contactForces(job.state, solid, sw.fenders, probe, sw.index, job.shipFenders); return probe.active; })();
  const dt = job.horizon > 240 ? 1 : 0.5;
  // A small craft's shafts answer faster than half a second: stepped that coarsely their rpm swings to and fro, and a
  // superyacht on a steady course came out 228 m wrong after a minute. So shafts are worked out at the simulation's step.
  const fine = spec.pods.some(p => p.kind === 'shaft') ? Math.round(dt / 0.05) : 1;
  // the hull forces follow the water under her keel, as Runtime.step has them (once a second, past 2 % of change)
  let hydro = job.depth;
  const water = (st: ShipState) => {
    const h = sw.depthAt(st.n, st.e), cur = field(st.n, st.e), c = Math.cos(st.psi), s = Math.sin(st.psi);
    world.squat = squat(spec, Math.hypot(st.u - (c * cur[0] + s * cur[1]), st.v), h, job.confined);
    const to = isFinite(h) ? Math.max(spec.T * 1.05, h - world.squat) : Infinity;
    if (to !== hydro && !(Math.abs(to - hydro) < 0.02 * to)) { model.setDepth(to); hydro = to; }
  };
  return job.alts.map(alt => {
    const st = cloneState(job.state);
    world.aground = 0;
    const cmd: Command = { pods: job.cmd.pods.map(p => ({ ...p })), bt: job.cmd.bt, sbt: job.cmd.sbt, mode: job.cmd.mode, azLimit: job.cmd.azLimit && alt !== 'crash' };
    const rpm0 = Math.max(0.5, ...job.cmd.pods.map(p => Math.abs(p.rpm)));
    const shafts = isHelmShip(spec);
    if (shafts) {
      // what-ifs on the telegraph and the wheel: hard over with the engine as set, full astern, stop
      if (alt === 'port' || alt === 'stbd') helm(spec, cmd, (alt === 'port' ? -35 : 35) * DEG);
      if (alt === 'crash') engines(spec, cmd, fullAstern(spec));
      if (alt === 'coast') engines(spec, cmd, 0);
    } else {
      if (alt === 'port' || alt === 'stbd') cmd.pods.forEach(p => { p.alpha = (alt === 'port' ? 35 : -35) * DEG; p.rpm = rpm0; });
      if (alt === 'coast') cmd.pods.forEach(p => (p.rpm = 0));
    }
    const joy = alt === 'current' && job.joy ? structuredClone(job.joy) : null, dps = alt === 'current' && job.dps ? DpSystem.from(spec, job.dps) : null;
    /** Who steers her while nobody touches anything: the joystick's holds, or her DP system. */
    const hold = (dt: number) => {
      const cur = field(st.n, st.e), eff = thrusterEff(st.u - (Math.cos(st.psi) * cur[0] + Math.sin(st.psi) * cur[1]), sp);
      if (joy) joyOrders(sp, { m: model.h.M[0], Iz: model.h.M[8] }, st, st, joy.stick, joy.dp, joy.mem, joy.noisy, eff, cmd, dt);
      if (dps) { dps.update(st, st, job.wind, cmd, eff, dt); dps.spinDown(st, dt); }
    };
    const poses: Pose[] = [];
    let stopT: number | null = null, contactT: number | null = null, groundT: number | null = null, dist = 0, stopDist = 0, hit: Track['hit'];
    let lastN = st.n, lastE = st.e, nextRec = 0;
    const t0 = st.t;
    for (let t = 0; t <= job.horizon + 1e-9; t += dt) {
      if (t >= nextRec - 1e-9) {
        poses.push({ t, n: st.n, e: st.e, psi: st.psi, u: st.u, v: st.v, r: st.r });
        nextRec += 1;
        if (job.confined !== undefined) water(st);
        if (!startsInContact && Math.round(t) % 2 === 0) {
          contactForces(st, solid, sw.fenders, probe, sw.index, job.shipFenders);
          if (probe.active) { contactT = t; const q = probe.points.reduce((a, b) => (b.vn < a.vn ? b : a)); hit = { with: q.with, vn: Math.max(0, -q.vn) }; break; }
        }
        if ((world.aground ?? 0) > 0.05) { groundT = t; break; }
      }
      if (alt === 'crash' && !shafts) {
        // swing outboard through 180°, rpm eased during the sweep, then full
        st.pods.forEach((p, i) => {
          cmd.pods[i].alpha = (spec.pods[i].y < 0 ? -179.9 : 179.9) * DEG;
          cmd.pods[i].rpm = Math.abs(p.alpha) > 150 * DEG ? 1 : 0.3;
        });
      }
      for (let k = 0; k < fine; k++) { if (joy || dps) hold(dt / fine); updateActuators(sp, st, cmd, dt / fine); }
      rk4(model, st, env, job.wind, world, dt);
      dist += Math.hypot(st.n - lastN, st.e - lastE); lastN = st.n; lastE = st.e;
      if (stopT === null && (alt === 'crash' || alt === 'coast') && st.u <= 0.05) {
        stopT = t + dt; stopDist = dist;
        poses.push({ t: t + dt, n: st.n, e: st.e, psi: st.psi, u: st.u, v: st.v, r: st.r });
        break; // the officer takes the power off once she is stopped
      }
    }
    void t0;
    return { alt, poses, stopT, stopDist, dist, contactT, groundT, ...(hit ? { hit } : {}) };
  });
}

/** Typical errors (one standard deviation) of what the forecast starts from: position and speed from the receiver, rate of
 *  turn from the gyro, wind from the anemometer. They are the errors src/physics/sensors.ts puts on them. */
const READ = { pos: 0.6, speed: 0.035, rot: 0.0002, wind: 0.04, windDir: 2 * DEG };
/** The forecast's own steps, ten times those of the simulation: metres, and a share of the way she makes. */
const STEPS = { m: 0.5, way: 0.004 };
/** The pilot plug's smoothing and delay: its position is this much behind her [s]. */
const AIS_LATE = 9;

/**
 * How far off the forecast she may be, second by second [m], bow or stern, whichever is further: within it about 19 times
 * out of 20 (scripts/forecast.test.ts counts). Each thing nobody can know when the forecast is made is changed by its
 * typical error and the track worked out again; how far that moves her is added up, as independent errors are. The one
 * error that is always there, what the on-board model has wrong about the ship, counts in full.
 */
export function margin(spec: ShipSpec, job: PredictJob, sw: ScenarioWorld, base: Track): number[] {
  const { gusts, sensors } = job.unsure!, read = sensors !== 'none', one: PredictJob = { ...job, alts: ['current'], unsure: undefined }, st = job.state;
  const ends = (p: Pose) => [0.5, -0.5].map(k => { const x = k * spec.L - spec.xg; return [p.n + x * Math.cos(p.psi), p.e + x * Math.sin(p.psi)]; });
  const off = (j: PredictJob) => {
    const p = runPrediction(spec, j, sw)[0].poses; let last = 0;
    return base.poses.map((b, i) => { if (p[i]) { const a = ends(b), q = ends(p[i]); last = Math.max(...a.map((x, k) => Math.hypot(x[0] - q[k][0], x[1] - q[k][1]))); } return last; });
  };
  /** A gust comes and goes: over t seconds this share of it is left on the mean. An early push has longer to carry her
   *  than a late one, so three quarters of the time count. A ship held in her place is not carried off: she feels each. */
  const kept = !!job.dps || !!job.joy?.dp.posHold;
  const mean = (s: number, tau: number) => { const t = 0.75 * s; return kept || t < 1e-3 ? 1 : Math.sqrt(2 * tau / t - 2 * (tau / t) ** 2 * (1 - Math.exp(-t / tau))); };
  const parts: { d: number[]; k: (t: number) => number }[] = [];
  if (job.wind.V > 0.1 && (gusts || read)) {
    // the anemometer reads the wind of the moment, gust and all, and the forecast takes it to last
    const gf = gusts ? GUST.sF : 0, gd = gusts ? GUST.sD : 0, size = (s: number, r: number, tau: number, unit: number) => (t: number) => Math.hypot(s * mean(t, tau), read ? s : 0, read ? r : 0) / unit;
    parts.push({ d: off({ ...one, wind: { V: job.wind.V * 1.1, from: job.wind.from } }), k: size(gf, READ.wind, GUST.tauF, 0.1) });
    parts.push({ d: off({ ...one, wind: { V: job.wind.V, from: job.wind.from + 5 * DEG } }), k: size(gd, READ.windDir, GUST.tauD, 5 * DEG) });
  }
  if (read) {
    parts.push({ d: off({ ...one, state: { ...st, u: st.u + READ.speed } }), k: () => 1 }, { d: off({ ...one, state: { ...st, v: st.v + READ.speed } }), k: () => 1 }, { d: off({ ...one, state: { ...st, r: st.r + READ.rot } }), k: () => 1 });
  }
  const model = job.onboard ? off({ ...one, onboard: false }) : null, late = sensors === 'ais' ? AIS_LATE * Math.hypot(st.u, st.v) : 0;
  // in a turn a steady push takes her there and back; gusts do not, so what was once in doubt stays so
  let most = 0, way = 0;
  return base.poses.map((p, i) => (way += Math.hypot(p.u, p.v), most = Math.max(most, (model?.[i] ?? 0) + late + 2 * Math.hypot(read ? READ.pos : 0, STEPS.m + STEPS.way * way, ...parts.map(q => q.d[i] * q.k(p.t))))));
}
