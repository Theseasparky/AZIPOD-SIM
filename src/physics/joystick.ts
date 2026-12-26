// The joystick and its holds: stick and references in, lever orders out. One step of the control loops, used by the
// simulation and by the forecast, which otherwise would draw a ship that is being held as if nobody held her.
import { DEG, type ShipSpec, wrapAngle } from './ship';
import type { Command, ShipState } from './sim';
import { allocate, calmEst, deadzone, dpForces, type DPState, type Est, joyFilterT, joyLimits, JOY_RATE_DEAD, steadyOrders } from './allocation';

/** Joystick auto heading (HDG HOLD), rate gain × ship length in m/s: 1.7 /s on the 47 m yacht, 0.32 /s on a
 *  250 m cruise ship, whose slower pods and thruster would otherwise chase the swing round and round. */
const JOY_RATE_GAIN = 80;
/** …and its heading stiffness, rad/s: soft, as the bow thruster takes seconds to spin up. */
const JOY_HDG_W = 0.12;

/** What the loops remember from one step to the next. */
export interface JoyMem {
  /** Auto heading: the heading to keep has been taken. */
  latched: boolean;
  /** The state estimate the loops work on, filtered; none: not on the joystick, or ideal sensors. */
  est: Est | null;
}
export interface Stick { x: number; y: number; r: number }

/** One step on the sensors' estimate `est`, as the real system does it; `inertia` is her mass and yaw inertia, water
 *  included. Writes the orders to `cmd`; `dp` and `mem` move on. */
export function joyOrders(spec: ShipSpec, inertia: { m: number; Iz: number }, st: ShipState, est: Est, j: Stick, dp: DPState, mem: JoyMem, noisy: boolean, btEff: number, cmd: Command, dt: number) {
  const lim = joyLimits(spec, btEff);
  // sensor noise is filtered out of the loops and out of the orders; ideal sensors have none
  const e = mem.est = noisy ? calmEst(mem.est, est, dt, joyFilterT(spec.L)) : est;
  const was: Command | null = noisy ? { pods: cmd.pods.map(p => ({ alpha: p.alpha, rpm: p.rpm })), bt: cmd.bt } : null;
  const d = dpForces(spec, inertia.m, inertia.Iz, e, { ...dp, hdgHold: false }, lim);   // position; heading below
  // touching the stick moves the DP reference: the operator is in charge
  if (dp.posHold && (Math.abs(j.x) > 0.05 || Math.abs(j.y) > 0.05)) { dp.nRef = est.n; dp.eRef = est.e; }
  const c = (a: number) => Math.max(-1, Math.min(1, a));
  // auto heading (HDG HOLD): with the twist centred the gyro stops any swing the stick or the hull causes
  // (pushing sideways under way turns the bow against the push), then keeps the heading she settles on.
  // Off, the stick is a plain force order and she swings as the hull and thrusters dictate.
  let yaw = j.r;
  if (dp.hdgHold) {
    if (Math.abs(j.r) > 0.05) mem.latched = false;
    else {
      if (!mem.latched && Math.abs(e.r) < 0.2 * DEG) { dp.psiRef = e.psi; mem.latched = true; }
      const k = JOY_RATE_GAIN / spec.L, dPsi = mem.latched ? wrapAngle(e.psi - dp.psiRef) : 0;
      yaw = -inertia.Iz * (k * (noisy ? deadzone(e.r, JOY_RATE_DEAD) : e.r) + JOY_HDG_W * JOY_HDG_W * dPsi) / lim.N;
    }
  }
  // in auto heading, heading comes before sway: the sideways push gives way when the bow thruster cannot balance it
  allocate(spec, st, { x: c(j.x + d.Y), y: c(j.y + d.X), r: c(yaw) }, btEff, cmd, dp.hdgHold);
  if (was) steadyOrders(was, cmd, dt);
}
