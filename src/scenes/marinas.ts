// Marinas for small-craft work, laid into the real-chart areas: the slots, cleats, lazy lines and pilings the
// charts do not carry, set out on the structures they do.
//  - ACI Marina Split (area 'split'): pontoons B–F and the outer pier from OpenStreetMap (ODbL), already solid in
//    the area pack. Mediterranean moor: stern- or bow-to, lazy lines from a ground chain down the fairway.
//  - Miami Beach Marina (area 'miami'): docks, T-heads and finger piers from the NOAA ENC harbour cell, already
//    solid in the pack. Two boats to a double slip, each lying to a finger.
//  - Dinner Key Marina, Coconut Grove (area 'miami'): fixed piers from OSM and the NOAA cell (they lie a few metres
//    apart: the pier here is both); pile slips, two pilings at each slip's mouth, set out by rule (neither source
//    maps the pilings).
// Frames: a structure edge's own axes, s along it from a, w to its right (positive w = (u_e, −u_n)).
import type { Pt } from '../physics/contact';
import { hullOverhang } from '../physics/contact';
import type { ShipSpec } from '../physics/ship';
import type { TrafficSetup } from '../physics/traffic';

export class Frame {
  u: Pt; v: Pt; len: number;
  constructor(public a: Pt, b: Pt) {
    const dn = b[0] - a[0], de = b[1] - a[1]; this.len = Math.hypot(dn, de);
    this.u = [dn / this.len, de / this.len]; this.v = [this.u[1], -this.u[0]];
  }
  at(s: number, w: number): Pt { return [this.a[0] + this.u[0] * s + this.v[0] * w, this.a[1] + this.u[1] * s + this.v[1] * w]; }
  /** Heading [deg] of a direction given in the frame (ds, dw). */
  psi(ds: number, dw: number) { const n = this.u[0] * ds + this.v[0] * dw, e = this.u[1] * ds + this.v[1] * dw; return ((Math.atan2(e, n) * 180 / Math.PI) + 360) % 360; }
  /** The rectangle s0..s1 × w0..w1. */
  box(s0: number, s1: number, w0: number, w1: number): Pt[] { return [this.at(s0, w0), this.at(s1, w0), this.at(s1, w1), this.at(s0, w1)]; }
}

/** Distances from the CG to the bow and to the stern, as the contact hull is drawn. */
export function ends(sp: Pick<ShipSpec, 'L' | 'LOA' | 'xg'>) {
  const over = hullOverhang(sp.L, sp.LOA);
  return { fwd: sp.L / 2 + 0.8 * over - sp.xg, aft: sp.L / 2 + 0.2 * over + sp.xg };
}

export interface Pose { n: number; e: number; psi: number; side: -1 | 1 }
type Sp = Pick<ShipSpec, 'L' | 'LOA' | 'xg' | 'B'>;

/** A ship whose heading lies along ±w (into or out of a slot that opens to side `sd` of the frame): her CG with
 *  the end `inner` (bow or stern) `gap` m off the structure edge at w0, abreast s. Side: the one that faces +s. */
function slotPose(f: Frame, sd: -1 | 1, w0: number, s: number, inner: 'bow' | 'stern', gap: number, sp: Sp): Pose {
  const { fwd, aft } = ends(sp);
  const out = inner === 'stern';                                   // stern in: she points out of the slot
  const w = w0 + sd * (gap + (out ? aft : fwd));
  const dw = out ? sd : -sd, [n, e] = f.at(s, w);
  // her starboard side: the heading turned 90° clockwise (north → east)
  const h = [f.v[0] * dw, f.v[1] * dw], stbd: Pt = [-h[1], h[0]];
  const facesPlusS = stbd[0] * f.u[0] + stbd[1] * f.u[1] > 0;
  return { n, e, psi: f.psi(0, dw), side: facesPlusS ? 1 : -1 };
}
/** Mediterranean moor: stern (or bow) to the edge at w0, abreast s. */
export const medPose = (f: Frame, sd: -1 | 1, w0: number, s: number, end: 'stern' | 'bow', sp: Sp) =>
  slotPose(f, sd, w0, s, end, end === 'stern' ? 1.0 : 1.4, sp);
/** In a slip beside a finger whose near face is at sF (the boat lies on the side of it that −dir points to):
 *  fenders on the finger, the inner end 1 m off the dock. */
export function fingerPose(f: Frame, sd: -1 | 1, w0: number, sF: number, dir: -1 | 1, end: 'bow' | 'stern', sp: Sp): Pose {
  const p = slotPose(f, sd, w0, sF - dir * (0.35 + sp.B / 2), end, 1.0, sp);
  return { ...p, side: dir > 0 ? p.side : (-p.side as -1 | 1) };
}
/** Alongside a face (the edge at w0, water to side sd), her hull centred abreast s, heading +s (dir 1) or −s. */
export function alongPose(f: Frame, sd: -1 | 1, w0: number, s: number, dir: -1 | 1, sp: Sp): Pose {
  const { fwd, aft } = ends(sp), sc = s - dir * (fwd - aft) / 2;
  const [n, e] = f.at(sc, w0 + sd * (0.4 + sp.B / 2));
  // the side to the face: starboard if the face is to her right
  const h: Pt = [f.u[0] * dir, f.u[1] * dir], stbd: Pt = [-h[1], h[0]];
  const faceDir: Pt = [-f.v[0] * sd, -f.v[1] * sd];
  return { n, e, psi: f.psi(dir, 0), side: stbd[0] * faceDir[0] + stbd[1] * faceDir[1] > 0 ? 1 : -1 };
}

/** A boat lying in a slot (neighbours): as traffic that does not move. */
const moored = (ship: string, p: Pose, k: number): TrafficSetup => ({ ship, label: `Moored yacht ${k}`, start: { n: p.n, e: p.e, psi: p.psi, kn: 0 }, moored: true });

const SMALL = { L: 10.6, LOA: 12.2, xg: -0.3, B: 4.0 };              // MY40, for placing neighbours
const MID = { L: 13.2, LOA: 15.4, xg: -0.4, B: 4.6 };                // MY50
const BIG = { L: 23.5, LOA: 27.4, xg: -0.8, B: 6.6 };                // MY90
const TRAWLER = { L: 11.6, LOA: 12.8, xg: -0.2, B: 4.4 };          // GB42, a trawler among the US boats
const idOf = (sp: Sp) => (sp === SMALL ? 'my40' : sp === MID ? 'my50' : sp === TRAWLER ? 'gb42' : 'my90');
/** Deterministic mix of neighbours, so a scenario looks the same every time. */
const pick = (k: number, opts: Sp[]) => opts[(k * 7 + 3) % opts.length];

// ---------------------------------------------------------------- ACI Marina Split
// Pontoon centre lines (OSM ways 244414232 'C', 244414226 'D'), 2 m wide in the pack; the outer pier (OSM way
// 244414233), its inner face 5.2 m (root) to 5.7 m (head) left of the line. Ground chain for the lazy lines
// down the middle of the fairway between C and D (they are 42 m apart).
export const ACI = {
  C: new Frame([-126.77, -810.65], [-55.21, -699.7]),
  D: new Frame([-76.54, -810.39], [-18.82, -720.15]),
  PIER: new Frame([90.32, -752.61], [-61.51, -643.91]),
};
const PIER_W = (s: number) => -5.2 - 0.5 * s / 187;
/** Slot centres along a pontoon edge from s0, slot width W, n of them. */
const slots = (s0: number, W: number, n: number) => Array.from({ length: n }, (_, k) => s0 + W / 2 + k * W);
// D's south-east side (into the C–D fairway): 50 ft slots; C's north-west side: 40 ft slots. The pier's inner face: 90 ft.
const D_SE = slots(8, 5.6, 16), C_NW = slots(10, 5.0, 20), PIER_IN = slots(14, 8.0, 19);
export const ACI_TARGET = { dSE: 8, cNW: 11, pier: 9 };

/** A floating pontoon's deck above the water [m]. */
export const PONTOON_DECK = 0.5;

/** What each marina line point is: a cleat on a floating pontoon, a cleat on a fixed pier, a piling, a lazy-line pick-up. */
export type GearKind = 'cleat' | 'pierCleat' | 'piling' | 'lazy';

export function aciLayout() {
  const { C, D, PIER } = ACI, bollards: Pt[] = [], kinds: GearKind[] = [];
  // cleats each side of every slot on the pontoon edge; lazy-line pick-ups out on the ground chain
  const row = (f: Frame, sd: -1 | 1, w0: number, ss: number[], W: number, lazyOff: number) => {
    for (const s of ss) {
      bollards.push(f.at(s - W / 2 + 0.6, w0 - sd * 0.3), f.at(s + W / 2 - 0.6, w0 - sd * 0.3));
      bollards.push(f.at(s, w0 + sd * lazyOff)); kinds.push('cleat', 'cleat', 'lazy');
    }
  };
  row(D, -1, -1.0, D_SE, 5.6, 19);
  row(C, 1, 1.0, C_NW, 5.0, 18);
  for (const s of PIER_IN) {
    const w0 = PIER_W(s);
    bollards.push(PIER.at(s - 3.4, w0 + 0.4), PIER.at(s + 3.4, w0 + 0.4), PIER.at(s, w0 - 30)); kinds.push('pierCleat', 'pierCleat', 'lazy');
  }
  return { solids: [] as Pt[][], bollards, kinds };
}
/** Who lies in the C–D fairway and along the pier, the scenario's own slot left empty. */
export function aciMoored(free: { dSE?: number; cNW?: number; pier?: number }): TrafficSetup[] {
  const out: TrafficSetup[] = [];
  // mostly 40-footers along D (the fairway is 40 m between the pontoons), 50-footers either side of the free slot
  D_SE.forEach((s, k) => { if (k !== free.dSE && k % 5 !== 2) { const sp = free.dSE !== undefined && Math.abs(k - free.dSE) === 1 ? MID : pick(k, [SMALL, SMALL, MID]); out.push(moored(idOf(sp), medPose(ACI.D, -1, -1.0, s, k % 3 ? 'stern' : 'bow', sp), out.length + 1)); } });
  C_NW.forEach((s, k) => { if (k !== free.cNW && k % 6 !== 4) { const sp = SMALL; out.push(moored(idOf(sp), medPose(ACI.C, 1, 1.0, s, k % 4 ? 'stern' : 'bow', sp), out.length + 1)); } });
  PIER_IN.forEach((s, k) => { if (k !== free.pier && k % 4 !== 1) { const sp = pick(k, [BIG, MID]); out.push(moored(idOf(sp), medPose(ACI.PIER, -1, PIER_W(s), s, 'stern', sp), out.length + 1)); } });
  return out;
}
export const aciPose = {
  dSE: (sp: Sp, end: 'stern' | 'bow' = 'stern') => medPose(ACI.D, -1, -1.0, D_SE[ACI_TARGET.dSE], end, sp),
  cNW: (sp: Sp, end: 'stern' | 'bow' = 'bow') => medPose(ACI.C, 1, 1.0, C_NW[ACI_TARGET.cNW], end, sp),
  pier: (sp: Sp) => medPose(ACI.PIER, -1, PIER_W(PIER_IN[ACI_TARGET.pier]), PIER_IN[ACI_TARGET.pier], 'stern', sp),
};
/** Published depths: about 3 m in the inner basin, more along the outer pier (CruisersWiki; PredictWind). The
 *  EMODnet grid is too coarse here and shows under 2 m. */
export const ACI_DEPTHS = [
  { poly: [[-222, -845], [-96, -840], [-82, -886], [-70, -893], [77, -821], [137, -775], [158, -748], [-29, -610], [-58, -620], [-91, -643], [-143, -661], [-185, -720], [-229, -790]] as Pt[], depth: 3.0 },
  { poly: ACI.PIER.box(0, 187, -6, -40), depth: 4.5 },
];
/** Where the chart's narrow structures are floating pontoons (drawn low, riding the water): the inner basin. */
export const ACI_FLOATS = [ACI_DEPTHS[0].poly];

// ---------------------------------------------------------------- Miami Beach Marina
// Two docks from the NOAA cell (OSM ways 258423149 'A' and 258423152 'B' on their centre lines), 74 m apart:
// A's fingers reach 10.8 m to its north side, B's 11 m to its south side, 2 m wide, every 15 m.
export const MBM = {
  A: new Frame([-305, 2317], [-249, 2408]),
  B: new Frame([-243, 2276], [-184, 2370]),
};
const A_FINGERS = [14.6, 29.75, 45.0, 60.0, 75.25, 90.3];             // near faces (low s) of the fingers
const B_FINGERS = [15.8, 30.0, 44.1, 58.0, 72.3, 86.5];
/** The double slips: [face of the T-head or finger below, face of the finger above]. */
const A_SLIPS: [number, number][] = [[0.3, 14.6], [16.6, 29.75], [31.75, 45.0], [47.0, 60.0], [62.0, 75.25], [77.25, 90.3]];
const B_SLIPS: [number, number][] = [[2.3, 15.8], [17.8, 30.0], [32.0, 44.1], [46.1, 58.0], [60.0, 72.3], [74.3, 86.5], [88.5, 100.4]];
export const MBM_TARGET = { a: 3, b: 3 };
/** A's T-head outer face as a frame of its own: s along it (A's +w), water to its right (A's −s). */
const TH = new Frame(MBM.A.at(-2.1, -19), MBM.A.at(-2.1, 17));
/** The floating docks A and B with their fingers and T-heads. */
export const MBM_FLOATS = [MBM.A.box(-6, 98, -22, 14), MBM.B.box(-4, 108, -16, 4)];

export function mbmLayout() {
  const bollards: Pt[] = [];
  // all on floating docks: cleats
  // cleats on each finger (root, middle, end, both faces) and on the dock edge abreast each half slip
  const fingers = (f: Frame, fs: number[], sd: -1 | 1, w0: number, reach: number) => {
    for (const s of fs) for (const ds of [-0.2, 2.2]) for (const w of [1.5, reach / 2, reach - 0.5]) bollards.push(f.at(s + ds, w0 + sd * w));
  };
  fingers(MBM.A, A_FINGERS, 1, 0, 10.8);
  fingers(MBM.B, B_FINGERS, -1, -1.7, 11);
  for (const [s0, s1] of A_SLIPS) for (const s of [s0 + 3, s1 - 3]) bollards.push(MBM.A.at(s, -0.3));
  for (const [s0, s1] of B_SLIPS) for (const s of [s0 + 3, s1 - 3]) bollards.push(MBM.B.at(s, -1.4));
  // the T-head of A: its outer face (s −2.1), cleats every 6 m
  for (let w = -18; w <= 16; w += 6) bollards.push(MBM.A.at(-1.8, w));
  return { solids: [] as Pt[][], bollards, kinds: bollards.map((): GearKind => 'cleat') };
}
/** A boat in half slip `half` (0: against the low finger, 1: against the high one). */
function mbmSlot(which: 'a' | 'b', k: number, half: 0 | 1, end: 'bow' | 'stern', sp: Sp) {
  const f = which === 'a' ? MBM.A : MBM.B, [s0, s1] = (which === 'a' ? A_SLIPS : B_SLIPS)[k];
  const sd = which === 'a' ? 1 : -1, w0 = which === 'a' ? 0 : -1.7;
  return half ? fingerPose(f, sd, w0, s1, 1, end, sp) : fingerPose(f, sd, w0, s0, -1, end, sp);
}
export const mbmPose = {
  /** A, slip 3, against the high finger (port side to, going in bow first). */
  bowIn: (sp: Sp) => mbmSlot('a', MBM_TARGET.a, 1, 'bow', sp),
  /** B, slip 3, against the high finger (port side to, backing in). */
  sternIn: (sp: Sp) => mbmSlot('b', MBM_TARGET.b, 1, 'stern', sp),
  /** Alongside A's T-head, heading north-north-west. */
  tHead: (sp: Sp) => alongPose(TH, 1, 0, 18.5, 1, sp),
};
export function mbmMoored(free: { a?: [number, 0 | 1]; b?: [number, 0 | 1] }): TrafficSetup[] {
  const out: TrafficSetup[] = [];
  const put = (which: 'a' | 'b', n: number) => {
    for (let k = 0; k < n; k++) for (const half of [0, 1] as const) {
      const fr = which === 'a' ? free.a : free.b;
      if (fr && fr[0] === k && fr[1] === half) continue;
      if ((k * 2 + half) % 7 === 5) continue;                       // an empty berth here and there
      // the slip next to the scenario's own: a smaller boat, so the target leaves room to get in
      const sp = fr && fr[0] === k ? SMALL : pick(k + half, [MID, SMALL, TRAWLER, MID]);
      out.push(moored(idOf(sp), mbmSlot(which, k, half, (k + half) % 3 ? 'stern' : 'bow', sp), out.length + 1));
    }
  };
  put('a', A_SLIPS.length); put('b', B_SLIPS.length);
  return out;
}

// ---------------------------------------------------------------- Dinner Key Marina
// Piers from OSM (ways 94907551 'P' and 94907540 'Q', the line on their south-west edge), 232 m long, 60 m apart.
// The NOAA cell has a 2 m pier 4.5–6.4 m north-east of P's OSM deck (4.0–6.0 m of Q's): taken together, P is solid
// to 6.4 m north-east of its line, Q to 6.0 m. Pile slips 6.1 m (20 ft) between piling centres, 15 m deep, on P's
// north-east side and Q's south-west side; the fairway between the rows of pilings is 24 m.
export const DK = {
  P: new Frame([-5478.38, -6738.73], [-5317.98, -6907.66]),
  Q: new Frame([-5442.83, -6688.8], [-5283.29, -6857.33]),
};
const P_EDGE = -6.4, Q_EDGE = 0, SLIP_W = 6.1, SLIP_D = 15;
const P_SLIPS = slots(22, SLIP_W, 32), Q_SLIPS = slots(22, SLIP_W, 32);
export const DK_TARGET = { p: 14, q: 17 };

export function dkLayout() {
  const { P, Q } = DK, solids: Pt[][] = [], bollards: Pt[] = [], kinds: GearKind[] = [];
  // the piers (OSM deck and NOAA pier together) and their pilings, 0.35 m square
  solids.push(P.box(0, P.len, P_EDGE, 0.2), Q.box(0, Q.len, -6.0, 0.2));
  const pile = (f: Frame, s: number, w: number) => { const [n, e] = f.at(s, w), r = 0.18; solids.push([[n - r, e - r], [n - r, e + r], [n + r, e + r], [n + r, e - r]]); bollards.push([n, e]); kinds.push('piling'); };
  for (const s of P_SLIPS) pile(P, s - SLIP_W / 2, P_EDGE - SLIP_D);
  pile(P, P_SLIPS[P_SLIPS.length - 1] + SLIP_W / 2, P_EDGE - SLIP_D);
  for (const s of Q_SLIPS) pile(Q, s - SLIP_W / 2, Q_EDGE + SLIP_D);
  pile(Q, Q_SLIPS[Q_SLIPS.length - 1] + SLIP_W / 2, Q_EDGE + SLIP_D);
  // cleats on the pier abreast each slip's corners
  for (const s of P_SLIPS) bollards.push(P.at(s - SLIP_W / 2 + 0.5, P_EDGE + 0.3), P.at(s + SLIP_W / 2 - 0.5, P_EDGE + 0.3));
  for (const s of Q_SLIPS) bollards.push(Q.at(s - SLIP_W / 2 + 0.5, Q_EDGE - 0.3), Q.at(s + SLIP_W / 2 - 0.5, Q_EDGE - 0.3));
  while (kinds.length < bollards.length) kinds.push('pierCleat');
  return { solids, bollards, kinds };
}
export const dkPose = {
  /** P's row, backed in, stern 1 m off the pier. */
  p: (sp: Sp, end: 'stern' | 'bow' = 'stern') => slotPose(DK.P, -1, P_EDGE, P_SLIPS[DK_TARGET.p], end, 1.0, sp),
  /** Q's row, bow in. */
  q: (sp: Sp, end: 'stern' | 'bow' = 'bow') => slotPose(DK.Q, 1, Q_EDGE, Q_SLIPS[DK_TARGET.q], end, 1.0, sp),
};
export function dkMoored(free: { p?: number; q?: number }): TrafficSetup[] {
  const out: TrafficSetup[] = [];
  P_SLIPS.forEach((s, k) => { if (k !== free.p && k % 6 !== 3) { const sp = k === (free.p ?? -9) - 1 || k === (free.p ?? -9) + 1 ? SMALL : pick(k, [MID, TRAWLER, SMALL]); out.push(moored(idOf(sp), slotPose(DK.P, -1, P_EDGE, s, k % 3 ? 'stern' : 'bow', 1.0, sp), out.length + 1)); } });
  Q_SLIPS.forEach((s, k) => { if (k !== free.q && k % 5 !== 1) { const sp = pick(k, [SMALL, TRAWLER, MID]); out.push(moored(idOf(sp), slotPose(DK.Q, 1, Q_EDGE, s, k % 2 ? 'stern' : 'bow', 1.0, sp), out.length + 1)); } });
  return out;
}

/** Marina structures and gear per area (laid in when the area is installed), and the depths the charts lack. */
export interface MarinaGear { solids: Pt[][]; bollards: Pt[]; kinds: GearKind[]; depths: { poly: Pt[]; depth: number }[]; floats: Pt[][] }
export function marinaGear(area: string): MarinaGear | null {
  if (area === 'split') { const g = aciLayout(); return { ...g, depths: ACI_DEPTHS, floats: ACI_FLOATS }; }
  if (area === 'miami') { const a = mbmLayout(), b = dkLayout(); return { solids: [...a.solids, ...b.solids], bollards: [...a.bollards, ...b.bollards], kinds: [...a.kinds, ...b.kinds], depths: [], floats: MBM_FLOATS }; }
  return null;
}
