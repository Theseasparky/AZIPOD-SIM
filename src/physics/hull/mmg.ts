// MMG standard-method hull forces (Yasukawa & Yoshimura 2015) for ships with published
// captive-test derivatives. Valid at manoeuvring speed and moderate drift / yaw rate; the
// returned weight w fades it out at low speed, large drift, sternway and very tight turns,
// where the low-speed cross-flow model takes over.
import { RHO } from '../consts';
import { depthFroude, depthFroudeRise } from '../shallow';
import type { Hydro, ShipSpec } from '../ship';

const smooth = (x: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Hull force and moment about midship (the body origin of MMG ships). */
export function mmgHull(s: ShipSpec, h: Hydro, ur: number, vr: number, r: number, out: { X: number; Y: number; N: number; w: number; keepR: boolean }) {
  const c = s.mmg!, L = c.Lref ?? s.L, win = c.range;
  const U = Math.hypot(ur, vr);
  if (U < 0.3 || ur < 0.3) { out.w = 0; return out; }
  const v = vr / U, rp = r * L / U;
  const [u0, u1] = win?.u ?? [0.6, 1.8], [v0, v1] = win?.v ?? [0.55, 0.85], [r0, r1] = win?.r ?? [0.9, 1.4];
  out.w = smooth(ur, u0, u1) * (1 - smooth(Math.abs(v), v0, v1)) * (1 - smooth(Math.abs(rp), r0, r1));
  if (out.w === 0) return out;
  const q = 0.5 * RHO * L * s.T * U * U;
  // shallow water: sway damping grows fastest, the (destabilising) N_v next, yaw damping least
  // (unified hulls: the published factors of Taimuri et al. 2020 for the linear groups)
  const fv = h.unified ? h.sh.Yv : h.fsh, fnv = h.unified ? h.sh.Nv : h.fsh ** 0.8, fnr = h.unified ? h.sh.Nr : h.fsh ** 0.6;
  out.keepR = c.R0 === undefined;
  out.X = q * (-(c.R0 ?? 0) * h.rShallow * depthFroudeRise(depthFroude(ur, h.hT * (s.hullT ?? s.T))) + c.Xvv * v * v + c.Xvr * v * rp + c.Xrr * rp * rp + c.Xvvvv * v ** 4);
  out.Y = q * (fv * (c.Yv * v + (c.Yvav ?? 0) * v * Math.abs(v) + c.Yvvv * v ** 3 + c.Yvvr * v * v * rp) + c.Yr * rp + (c.Yrar ?? 0) * rp * Math.abs(rp) + c.Yvrr * v * rp * rp + c.Yrrr * rp ** 3);
  out.N = q * L * (fnv * (c.Nv * v + (c.Nvav ?? 0) * v * Math.abs(v) + c.Nvvv * v ** 3 + c.Nvvr * v * v * rp) + fnr * (c.Nr * rp + (c.Nrar ?? 0) * rp * Math.abs(rp) + c.Nvrr * v * rp * rp + c.Nrrr * rp ** 3));
  return out;
}
