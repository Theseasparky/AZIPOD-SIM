// Penalty contact between the waterline polygon and fixed obstacles.
// Spring–damper normal force + regularised Coulomb friction, at every
// penetrating vertex (hull vertex in obstacle, or obstacle corner in hull).
import type { ShipState } from './sim';
import { type HarbourIndex, fenIndexed, obsIndexed } from './spatial';

export type Pt = [number, number]; // [n, e]
export interface Obstacle {
  poly: Pt[];            // NED vertices
  k: number;             // contact stiffness per point [N/m]
  c: number;             // damping per point [N·s/m]
  mu: number;            // friction
  unload: number;        // unloading/loading force ratio (hysteresis); e ≈ √unload
  kind: 'quay' | 'fendered' | 'bank' | 'pier' | 'ship';
  bbox?: [number, number, number, number];
  /** A moving obstacle (another ship): its velocity [n, e], so the contact sees the closing speed between the two. */
  vel?: Pt;
  name?: string;
}

export interface ContactInfo {
  active: boolean;
  points: { n: number; e: number; vn: number; F: number; with?: string; slide?: number }[];   // with: what was hit (none: a fender doing its job); slide: friction force × sliding speed [W]
  fenders: { i: number; defl: number; F: number }[];    // loaded fenders this step
  shipFenders?: { i: number; defl: number; F: number }[];   // loaded fenders hung from her own side this step
}

/** Discrete fender unit (cone/cell type) on a quay face. */
export interface Fender {
  n: number; e: number;            // centre of the uncompressed front panel
  nn: number; ne: number;          // unit normal, pointing out into the water
  width: number;                   // panel width along the face [m]
  height: number;                  // uncompressed projection [m]
  Rr: number;                      // rated reaction at rated deflection [N]
  Er: number;                      // rated energy absorption [J]
  dRated: number;                  // rated deflection, fraction of height
  mu: number;
}

// Normalised reaction curve of a buckling cone fender, R/Rr vs δ/δrated (manufacturer-style).
const CURVE: [number, number][] = [[0, 0], [0.2, 0.62], [0.4, 0.95], [0.5, 1.0], [0.7, 0.93], [0.9, 0.96], [1.0, 1.0], [1.08, 1.35], [1.2, 3.0], [1.4, 9.0]];
export function fenderReaction(f: Fender, defl: number): number {
  const x = defl / (f.dRated * f.height);
  if (x <= 0) return 0;
  for (let i = 1; i < CURVE.length; i++) {
    if (x <= CURVE[i][0]) {
      const [x0, y0] = CURVE[i - 1], [x1, y1] = CURVE[i];
      return f.Rr * (y0 + (y1 - y0) * (x - x0) / (x1 - x0));
    }
  }
  const [xa, ya] = CURVE[CURVE.length - 2], [xb, yb] = CURVE[CURVE.length - 1];
  return f.Rr * (yb + (yb - ya) / (xb - xa) * (x - xb));
}

/**
 * A fender carried by the ship herself (a pneumatic fender hung over the side, as for ship-to-ship work or a
 * berth with no fenders of its own): body frame about the CG, on the waterline outline, pointing outboard.
 */
export interface ShipFender {
  x: number; y: number;            // where it hangs on the hull, body frame [m]
  nx: number; ny: number;          // unit normal, outboard
  width: number;                   // length along the hull [m]
  height: number;                  // diameter: how far it stands off the hull [m]
  Rr: number;                      // reaction at rated deflection [N]
  Er: number;                      // energy absorbed at rated deflection [J]
  dRated: number;                  // rated deflection, fraction of the diameter (60 % for a pneumatic fender)
  mu: number;
}
// Normalised reaction of a pneumatic (Yokohama-type) fender, R/Rr vs δ/δrated: soft at first, stiffening, no plateau.
const PNEU: [number, number][] = [[0, 0], [0.167, 0.05], [0.333, 0.14], [0.5, 0.27], [0.667, 0.45], [0.833, 0.68], [1.0, 1.0], [1.167, 1.55], [1.333, 3.0], [1.5, 9.0]];
export function shipFenderReaction(f: ShipFender, defl: number): number {
  const x = defl / (f.dRated * f.height);
  if (x <= 0) return 0;
  for (let i = 1; i < PNEU.length; i++) {
    if (x <= PNEU[i][0]) {
      const [x0, y0] = PNEU[i - 1], [x1, y1] = PNEU[i];
      return f.Rr * (y0 + (y1 - y0) * (x - x0) / (x1 - x0));
    }
  }
  const [xa, ya] = PNEU[PNEU.length - 2], [xb, yb] = PNEU[PNEU.length - 1];
  return f.Rr * (yb + (yb - ya) / (xb - xa) * (x - xb));
}
/** Pneumatic fender sizes (ISO 17357, 50 kPa initial pressure): diameter × length, rated reaction and energy at 60 % deflection. */
export const SHIP_FENDER_SIZES = [
  { id: 's', label: 'Ø1.5 × 3.0 m', height: 1.5, width: 3.0, Rr: 308e3, Er: 63e3 },
  { id: 'm', label: 'Ø2.5 × 5.5 m', height: 2.5, width: 5.5, Rr: 1315e3, Er: 491e3 },
  { id: 'l', label: 'Ø3.3 × 6.5 m', height: 3.3, width: 6.5, Rr: 2145e3, Er: 1028e3 },
] as const;
/** The point of the waterline outline nearest a body-frame point (x, y), with the outboard normal there. */
export function hullPointNear(x: number, y: number, hull: [number, number][] = HULL) {
  let best = Infinity, bx = 0, by = 0, nx = 0, ny = 1;
  const mx = hull.reduce((a, p) => a + p[0], 0) / (hull.length || 1);
  for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) {
    const [ax, ay] = hull[j], [cx, cy] = hull[i];
    const dx = cx - ax, dy = cy - ay, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    const qx = ax + t * dx, qy = ay + t * dy, d = (x - qx) ** 2 + (y - qy) ** 2;
    if (d < best) {
      best = d; bx = qx; by = qy;
      const l = Math.sqrt(l2); nx = dy / l; ny = -dx / l;
      if (nx * (qx - mx) + ny * qy < 0) { nx = -nx; ny = -ny; }       // outboard: away from the middle of her
    }
  }
  return { x: bx, y: by, nx, ny, d: Math.sqrt(best) };
}

// Waterline outline, body frame [x fwd, y stbd] about CG. Set by setHull().
export let HULL: [number, number][] = [];
/** Hull length past the perpendiculars (LOA − Lpp, at least 5 m; on a small craft at least a fifth of Lpp). */
export const hullOverhang = (L: number, LOA: number) => Math.max(Math.min(5, 0.2 * L), LOA - L);
export function buildHull(L: number, B: number, xg: number, LOA = L + 5): [number, number][] {
  // waterline outline: transom aft, parallel body, faired bow (overhang = LOA − Lpp, mostly forward)
  const over = hullOverhang(L, LOA);
  const pts: [number, number][] = [];
  const xs = -L / 2 - over * 0.2, xb = L / 2 + over * 0.8, xm1 = -L / 2 + 0.17 * L, xm2 = L * 0.12;
  const half = B / 2;
  const side: [number, number][] = [];
  for (let i = 0; i <= 26; i++) {
    const x = xs + (xb - xs) * (i / 26);
    let y: number;
    if (x > xm2) { const t = (x - xm2) / (xb - xm2); y = half * Math.pow(Math.max(0, 1 - t * t), 0.75); }
    else if (x < xm1) { const t = (xm1 - x) / (xm1 - xs); y = half * (1 - 0.14 * t * t); }
    else y = half;
    side.push([x - xg, y]);
  }
  for (const p of side) pts.push([p[0], p[1]]);
  for (let i = side.length - 2; i >= 0; i--) pts.push([side[i][0], -side[i][1]]);
  return pts;
}
export function setHull(h: [number, number][]) { HULL = h; }

export function bboxOf(poly: Pt[]): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [n, e] of poly) { a = Math.min(a, n); b = Math.min(b, e); c = Math.max(c, n); d = Math.max(d, e); }
  return [a, b, c, d];
}

function inside(p: Pt, poly: Pt[]) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ni, ei] = poly[i], [nj, ej] = poly[j];
    if ((ei > p[1]) !== (ej > p[1]) && p[0] < (nj - ni) * (p[1] - ei) / (ej - ei) + ni) ins = !ins;
  }
  return ins;
}
function closest(p: Pt, poly: Pt[]): [number, number, number] {
  let best = Infinity, bn = 0, be = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [an, ae] = poly[j], [bn2, be2] = poly[i];
    const dn = bn2 - an, de = be2 - ae, l2 = dn * dn + de * de || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - an) * dn + (p[1] - ae) * de) / l2));
    const qn = an + t * dn, qe = ae + t * de, d = (p[0] - qn) ** 2 + (p[1] - qe) ** 2;
    if (d < best) { best = d; bn = qn; be = qe; }
  }
  return [bn, be, Math.sqrt(best)];
}

export function hullWorld(st: ShipState): Pt[] {
  const c = Math.cos(st.psi), s = Math.sin(st.psi);
  return HULL.map(([x, y]) => [st.n + x * c - y * s, st.e + x * s + y * c]);
}

/** How hard a wall is to a small craft, against a ship. The walls' stiffness and damping are set for ships; on a hull
 *  under 500 t they were stronger than the 0.05 s step can follow, and a 25 t yacht that touched a quay at 0.1 m/s was
 *  thrown off at 1 m/s. In proportion to her weight she yields and stops as a 500 t ship does. */
export const contactSoft = (m: number) => Math.min(1, m / 500e3);
export function contactForces(st: ShipState, obs: Obstacle[], fenders: Fender[] | null, ci?: ContactInfo, idx?: HarbourIndex, shipF?: ShipFender[], soft = 1) {
  const c = Math.cos(st.psi), s = Math.sin(st.psi);
  let X = 0, Y = 0, N = 0;
  if (ci) { ci.active = false; ci.points.length = 0; ci.fenders.length = 0; if (ci.shipFenders) ci.shipFenders.length = 0; }
  const hw = hullWorld(st);
  const hb = bboxOf(hw);
  // ground velocity of a world point on the hull
  const vel = (pn: number, pe: number): Pt => {
    const dn = pn - st.n, de = pe - st.e;
    const vN = c * st.u - s * st.v, vE = s * st.u + c * st.v;
    return [vN - st.r * de, vE + st.r * dn];
  };
  const apply = (pn: number, pe: number, FN: number, FE: number) => {
    const fx = c * FN + s * FE, fy = -s * FN + c * FE;
    const dn = pn - st.n, de = pe - st.e;
    const x = c * dn + s * de, y = -s * dn + c * de;
    X += fx; Y += fy; N += x * fy - y * fx;
  };
  const resolve = (pn: number, pe: number, nN: number, nE: number, d: number, o: Obstacle) => {
    // n = unit normal pushing the hull out; d = penetration
    const [vN0, vE0] = vel(pn, pe), vN = vN0 - (o.vel?.[0] ?? 0), vE = vE0 - (o.vel?.[1] ?? 0);
    const vn = vN * nN + vE * nE;              // >0 separating
    // loading (vn<0): full stiffness; unloading: reduced → energy lost (crushing, rubber hysteresis)
    const load = 1 / (1 + Math.exp(vn / 0.01));
    const kEff = o.k * (o.unload + (1 - o.unload) * load);
    const Fn = Math.max(0, kEff * d - o.c * vn) * soft;
    if (Fn <= 0) return;
    const tN = vN - vn * nN, tE = vE - vn * nE, tm = Math.hypot(tN, tE);
    const fr = o.mu * Fn / (tm + 0.03);
    apply(pn, pe, Fn * nN - fr * tN, Fn * nE - fr * tE);
    if (ci) { ci.active = true; ci.points.push({ n: pn, e: pe, vn, F: Fn, with: o.name ?? (o.kind === 'bank' ? 'bank' : o.kind === 'ship' ? 'ship' : 'quay'), slide: tm > 0.2 ? fr * tm * tm : 0 }); }
  };
  const visit = (o: Obstacle) => {
    const b = o.bbox ?? (o.bbox = bboxOf(o.poly));
    if (b[0] > hb[2] || b[2] < hb[0] || b[1] > hb[3] || b[3] < hb[1]) return;
    for (const p of hw) {
      if (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3]) continue;
      if (!inside(p, o.poly)) continue;
      const [qn, qe, d] = closest(p, o.poly);
      if (d < 1e-6) continue;
      resolve(p[0], p[1], (qn - p[0]) / d, (qe - p[1]) / d, d, o);
    }
    for (const p of o.poly) {
      if (p[0] < hb[0] || p[0] > hb[2] || p[1] < hb[1] || p[1] > hb[3]) continue;
      if (!inside(p, hw)) continue;
      const [qn, qe, d] = closest(p, hw);
      if (d < 1e-6) continue;
      // hull must move away from the corner: −(outward hull normal)
      resolve(p[0], p[1], -(qn - p[0]) / d, -(qe - p[1]) / d, d, o);
    }
  };
  if (obsIndexed(idx, obs)) {
    // indexed static obstacles in their original order, then the moving ones appended after them
    for (const i of idx.obs.query(hb[0], hb[1], hb[2], hb[3])) visit(obs[i]);
    for (let i = idx.nObs; i < obs.length; i++) visit(obs[i]);
  } else for (const o of obs) visit(o);
  // her own fenders, hung over the side: the face of each one (both ends and the middle) pressed into a quay,
  // a pier or another ship pushes her off, on the fender's curve, before her plating gets there
  if (shipF?.length) {
    const reach = Math.max(...shipF.map(f => f.height)) + 1;
    const near: Obstacle[] = [];
    const take = (o: Obstacle) => {
      const b = o.bbox ?? (o.bbox = bboxOf(o.poly));
      if (!(b[0] > hb[2] + reach || b[2] < hb[0] - reach || b[1] > hb[3] + reach || b[3] < hb[1] - reach)) near.push(o);
    };
    if (obsIndexed(idx, obs)) {
      for (const i of idx.obs.query(hb[0] - reach, hb[1] - reach, hb[2] + reach, hb[3] + reach)) take(obs[i]);
      for (let i = idx.nObs; i < obs.length; i++) take(obs[i]);
    } else for (const o of obs) take(o);
    if (near.length) shipF.forEach((f, k) => {
      const oN = c * f.nx - s * f.ny, oE = s * f.nx + c * f.ny, tN = -oE, tE = oN;      // outboard and along the hull, world
      const hn = st.n + c * f.x - s * f.y, he = st.e + s * f.x + c * f.y;
      let best = 0, pn = 0, pe = 0, nN = 0, nE = 0, hit: Obstacle | null = null;
      for (const s2 of [-0.5, 0, 0.5]) {
        const p: Pt = [hn + oN * f.height + tN * f.width * s2, he + oE * f.height + tE * f.width * s2];
        for (const o of near) {
          const b = o.bbox!;
          if (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3] || !inside(p, o.poly)) continue;
          const [qn, qe, d] = closest(p, o.poly);
          if (d <= best || d < 1e-6) continue;
          best = d; hit = o; nN = (qn - p[0]) / d; nE = (qe - p[1]) / d;
          pn = hn + tN * f.width * s2; pe = he + tE * f.width * s2;                     // it bears on her side here
        }
      }
      if (!hit || best <= 0) return;
      const defl = Math.min(best, f.height);
      const [vN0, vE0] = vel(pn, pe), vN = vN0 - (hit.vel?.[0] ?? 0), vE = vE0 - (hit.vel?.[1] ?? 0);
      const vn = vN * nN + vE * nE;                                                     // >0 moving off
      // air-filled: little hysteresis (unloading ≈ 85 % of loading)
      const R = shipFenderReaction(f, defl) * (0.85 + 0.15 / (1 + Math.exp(vn / 0.005)));
      const Fn = Math.max(0, R - 0.02 * f.Rr * vn / 0.1);
      if (Fn <= 0) return;
      const tvN = vN - vn * nN, tvE = vE - vn * nE, tm = Math.hypot(tvN, tvE);
      const fr = f.mu * Fn / (tm + 0.03);
      apply(pn, pe, Fn * nN - fr * tvN, Fn * nE - fr * tvE);
      if (ci) {
        ci.active = true;
        ci.points.push({ n: pn, e: pe, vn, F: Fn, with: best > 1.1 * f.dRated * f.height ? 'fender bottomed out' : undefined });
        (ci.shipFenders ??= []).push({ i: k, defl, F: Fn });
      }
    });
  }
  if (fenders) {
    const fi = fenIndexed(idx, fenders) ? idx.fen.query(hb[0] - 3.5, hb[1] - 3.5, hb[2] + 3.5, hb[3] + 3.5) : null;
    const nf = fi ? fi.length : fenders.length;
    for (let k = 0; k < nf; k++) {
      const i = fi ? fi[k] : k;
      const f = fenders[i];
      if (f.n < hb[0] - 3 || f.n > hb[2] + 3 || f.e < hb[1] - 3 || f.e > hb[3] + 3) continue;
      // deepest point of the panel inside the hull (centre and both ends)
      const tN = -f.ne, tE = f.nn;
      let best = 0, bn = 0, be = 0;
      for (const s2 of [-0.5, 0, 0.5]) {
        const p: Pt = [f.n + tN * f.width * s2, f.e + tE * f.width * s2];
        if (!inside(p, hw)) continue;
        const [, , d] = closest(p, hw);
        if (d > best) { best = d; bn = p[0]; be = p[1]; }
      }
      if (best <= 0) continue;
      const [vN, vE] = vel(bn, be);
      const vn = vN * f.nn + vE * f.ne;      // >0 hull moving off the fender
      // rubber hysteresis: unloading reaction ≈ 55 % of loading
      const R = fenderReaction(f, best) * (0.55 + 0.45 / (1 + Math.exp(vn / 0.005)));
      const Fn = Math.max(0, R - 0.02 * f.Rr * vn / 0.1);
      const tvN = vN - vn * f.nn, tvE = vE - vn * f.ne, tm = Math.hypot(tvN, tvE);
      const fr = f.mu * Fn / (tm + 0.03);
      apply(bn, be, Fn * f.nn - fr * tvN, Fn * f.ne - fr * tvE);
      // a fender crushed past its rated deflection no longer protects the hull
      if (ci) { ci.active = true; ci.points.push({ n: bn, e: be, vn, F: Fn, with: best > 1.1 * f.dRated * f.height ? 'fender bottomed out' : undefined }); ci.fenders.push({ i, defl: best, F: Fn }); }
    }
  }
  return { X, Y, N };
}
