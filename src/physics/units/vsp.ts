// Voith Schneider (cycloidal) propeller: a vertical-axis rotor whose blade pitch varies
// cyclically. Moving one control point sets the thrust vector's direction and size directly,
// so thrust goes anywhere in a few seconds with no slewing (the "normal law", Schneider).
// Modelled as a thrust vector (x, y) that follows the order with a first-order lag. The blades meet the
// ordered pitch less the advance of the ship, taken as vectors: making way takes the ahead part of the
// thrust and leaves the athwartships part, so steering costs ahead thrust and never adds any. Plus the
// drag of the side force and cross-flow drag on the blade cage. No open-water side-force curves for a
// Voith Schneider unit were found to check this against: no reference found.
import { RHO } from '../consts';
import type { PodSpec } from '../ship';

/** Unit state: alpha = direction of the actual thrust vector, rpm = its size (blade eccentricity 0..1). */
export function stepVsp(p: PodSpec, ps: { alpha: number; rpm: number }, cmd: { alpha: number; rpm: number }, dt: number) {
  const k = Math.min(1, dt / p.vsp!.respT);
  const e = Math.max(0, Math.min(1, cmd.rpm));
  const ax = ps.rpm * Math.cos(ps.alpha), ay = ps.rpm * Math.sin(ps.alpha);
  const bx = e * Math.cos(cmd.alpha), by = e * Math.sin(cmd.alpha);
  const nx = ax + (bx - ax) * k, ny = ay + (by - ay) * k;
  ps.rpm = Math.hypot(nx, ny);
  if (ps.rpm > 1e-4) ps.alpha = Math.atan2(ny, nx);
}

/** Force of one VSP on the hull (body axes about the origin). Vz: advance at which full pitch gives no thrust. */
export function vspForce(p: PodSpec, ps: { alpha: number; rpm: number }, ur: number, vr: number, r: number, Vz: number) {
  const ca = Math.cos(ps.alpha), sa = Math.sin(ps.alpha);
  const up = ur - p.y * r, vp = vr + p.x * r, V = Math.hypot(up, vp);
  const K = p.Tb * p.thrustMul * ps.rpm, adv = Math.min(1 / Vz, 1.15 / Math.max(V, 1e-6));   // windmilling: no more than 15 % drag
  let X = K * (ca - up * adv), Y = K * (sa - vp * adv);
  const T = X * ca + Y * sa;
  // Under way the side force is lift, square to the water the unit meets and not to the ship's centre line: in a
  // turn it leans aft by the drift there. At low speed it is a jet, and costs nothing.
  if (V > 1e-3) X -= Math.max(0, Y * vp) * up / (V * V) * Math.min(1, V / Vz);
  // blade cage in cross-flow: drag against the local water velocity, whatever the thrust
  const q = 0.5 * RHO * p.strutArea * 1.0 * V;
  X -= q * up; Y -= q * vp;
  return { X, Y, N: p.x * Y - p.y * X, T };
}
