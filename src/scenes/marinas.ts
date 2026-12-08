// Marinas for small-craft work, laid into the real-chart areas: the slots, cleats, lazy lines and pilings the
// charts do not carry, set out on the structures they do.
//  - ACI Marina Split (area 'split'): pontoons B–F and the outer pier from OpenStreetMap (ODbL), already solid in
//    the area pack. Mediterranean moor: stern- or bow-to, lazy lines from a ground chain down the fairway.
//  - Miami Beach Marina (area 'miami'): docks, T-heads and finger piers from the NOAA ENC harbour cell, already
//    solid in the pack. Two boats to a double slip, each lying to a finger.
//  - Dinner Key Marina, Coconut Grove (area 'miami'): fixed piers from OSM and the NOAA cell (they lie a few metres
//    apart: the pier here is both); slips with a fixed finger down one side and two pilings at the mouth, set out
//    by rule (neither source maps the fingers or the pilings).
//  - Bahia Mar and Marina Bay (area 'ftl'): floating and fixed finger piers on the piers from OSM and the NOAA cell,
//    set out by rule.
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

// ---------------------------------------------------------------- Finger piers
/** A row of finger piers off a pier face (the edge at w0, the water to side sd): one at s0 and then every `pitch`
 *  m, `n` slips between them, each finger FW wide and `len` long. */
interface FingerRow { f: Frame; sd: -1 | 1; w0: number; s0: number; n: number; len: number; pitch?: number }
const PITCH = 6.8, FW = 0.8;
/** The centres of a row's slips. */
const slipsOf = (r: FingerRow) => Array.from({ length: r.n }, (_, k) => r.s0 + (k + 0.5) * (r.pitch ?? PITCH));
/** A row's fingers (a little into the pier, so they join it), and a cleat each side of each finger's outer end. */
function fingerRow(r: FingerRow, polys: Pt[][], bollards: Pt[], kinds: GearKind[], kind: GearKind) {
  const { f, sd, w0, len } = r, w1 = w0 + sd * len, wIn = w0 - sd * 0.3;
  for (let k = 0; k <= r.n; k++) {
    const s = r.s0 + k * (r.pitch ?? PITCH);
    polys.push(f.box(s - FW / 2, s + FW / 2, Math.min(wIn, w1), Math.max(wIn, w1)));
    bollards.push(f.at(s - FW / 2 + 0.15, w1 - sd * 0.5), f.at(s + FW / 2 - 0.15, w1 - sd * 0.5)); kinds.push(kind, kind);
  }
}
/** A boat in a row's slip k, centred between its fingers, the inner end 1 m off the pier. */
const slipPose = (r: FingerRow, k: number, end: 'bow' | 'stern', sp: Sp) => slotPose(r.f, r.sd, r.w0, slipsOf(r)[k], end, 1.0, sp);

// ---------------------------------------------------------------- Dinner Key Marina
// Piers from OSM (ways 94907551 'P' and 94907540 'Q', the line on their south-west edge), 232 m long, 60 m apart.
// The NOAA cell has a 2 m pier 4.5–6.4 m north-east of P's OSM deck (4.0–6.0 m of Q's): taken together, P is solid
// to 6.4 m north-east of its line, Q to 6.0 m. Slips 23 ft (7.0 m) between centres, a fixed finger 0.8 m wide and
// 9 m long down one side of each and a piling at each corner of its mouth, 15 m out: on P's north-east side and
// Q's south-west side; the fairway between the rows of pilings is 24 m.
export const DK = {
  P: new Frame([-5478.38, -6738.73], [-5317.98, -6907.66]),
  Q: new Frame([-5442.83, -6688.8], [-5283.29, -6857.33]),
};
const P_EDGE = -6.4, Q_EDGE = 0, SLIP_W = 7.0, SLIP_D = 15, DK_FINGER = 9;
const DK_P: FingerRow = { f: DK.P, sd: -1, w0: P_EDGE, s0: 22, n: 29, len: DK_FINGER, pitch: SLIP_W };
const DK_Q: FingerRow = { f: DK.Q, sd: 1, w0: Q_EDGE, s0: 22, n: 29, len: DK_FINGER, pitch: SLIP_W };
const P_SLIPS = slipsOf(DK_P), Q_SLIPS = slipsOf(DK_Q);
export const DK_TARGET = { p: 14, q: 17 };

export function dkLayout() {
  const { P, Q } = DK, solids: Pt[][] = [], fixed: Pt[][] = [], bollards: Pt[] = [], kinds: GearKind[] = [];
  // the piers (OSM deck and NOAA pier together) and their pilings, 0.35 m square
  solids.push(P.box(0, P.len, P_EDGE, 0.2), Q.box(0, Q.len, -6.0, 0.2));
  const pile = (f: Frame, s: number, w: number) => { const [n, e] = f.at(s, w), r = 0.18; solids.push([[n - r, e - r], [n - r, e + r], [n + r, e + r], [n + r, e - r]]); bollards.push([n, e]); kinds.push('piling'); };
  for (const s of P_SLIPS) pile(P, s - SLIP_W / 2, P_EDGE - SLIP_D);
  pile(P, P_SLIPS[P_SLIPS.length - 1] + SLIP_W / 2, P_EDGE - SLIP_D);
  for (const s of Q_SLIPS) pile(Q, s - SLIP_W / 2, Q_EDGE + SLIP_D);
  pile(Q, Q_SLIPS[Q_SLIPS.length - 1] + SLIP_W / 2, Q_EDGE + SLIP_D);
  // cleats on the pier abreast each slip's corners, and on the fingers' ends
  for (const s of P_SLIPS) bollards.push(P.at(s - SLIP_W / 2 + 0.7, P_EDGE + 0.3), P.at(s + SLIP_W / 2 - 0.7, P_EDGE + 0.3));
  for (const s of Q_SLIPS) bollards.push(Q.at(s - SLIP_W / 2 + 0.7, Q_EDGE - 0.3), Q.at(s + SLIP_W / 2 - 0.7, Q_EDGE - 0.3));
  while (kinds.length < bollards.length) kinds.push('pierCleat');
  fingerRow(DK_P, fixed, bollards, kinds, 'pierCleat');
  fingerRow(DK_Q, fixed, bollards, kinds, 'pierCleat');
  return { solids, fixed, bollards, kinds };
}
export const dkPose = {
  /** P's row, backed in, stern 1 m off the pier. */
  p: (sp: Sp, end: 'stern' | 'bow' = 'stern') => slipPose(DK_P, DK_TARGET.p, end, sp),
  /** Q's row, bow in. */
  q: (sp: Sp, end: 'stern' | 'bow' = 'bow') => slipPose(DK_Q, DK_TARGET.q, end, sp),
};
export function dkMoored(free: { p?: number; q?: number }): TrafficSetup[] {
  const out: TrafficSetup[] = [];
  P_SLIPS.forEach((_, k) => { if (k !== free.p && k % 6 !== 3) { const sp = k === (free.p ?? -9) - 1 || k === (free.p ?? -9) + 1 ? SMALL : pick(k, [MID, TRAWLER, SMALL]); out.push(moored(idOf(sp), slipPose(DK_P, k, k % 3 ? 'stern' : 'bow', sp), out.length + 1)); } });
  Q_SLIPS.forEach((_, k) => { if (k !== free.q && k % 5 !== 1) { const sp = pick(k, [SMALL, TRAWLER, MID]); out.push(moored(idOf(sp), slipPose(DK_Q, k, k % 2 ? 'stern' : 'bow', sp), out.length + 1)); } });
  return out;
}

// ---------------------------------------------------------------- Fort Lauderdale (area 'ftl')
// Bahia Mar Yachting Center: the outer wharf along the Intracoastal and the floating piers of its two basins, from
// OSM (ways 468024123 the wharf, 468024126/468024128/963614682 the north basin, 468024125/468024130/468024121 the
// south). The NOAA cell has the basins' outline and the mole between them but not the piers: they go in here as
// floating pontoons, 3 m (wharf) and 2.5 m wide. Frames run north to south along each pier (+w east), the wharf's
// from its south end (+w west, the Intracoastal side; the line is its west face).
export const BM = {
  W: new Frame([717.5, 2117.6], [1160.2, 2182.7]),
  P1: new Frame([1156.0, 2295.1], [1031.6, 2277.0]),
  P2: new Frame([1157.1, 2373.5], [1020.4, 2352.8]),
  PE: new Frame([1105.4, 2417.1], [1017.2, 2407.7]),
  S1: new Frame([842.9, 2178.7], [690.7, 2155.7]),
  S2: new Frame([834.0, 2297.7], [672.5, 2272.5]),
  S3: new Frame([824.0, 2360.8], [663.7, 2336.6]),
};
const BM_HW = 1.25;                                                   // half width of a basin pier
const BM_PIERS = [BM.P1, BM.P2, BM.PE, BM.S1, BM.S2, BM.S3];
/** Berths along the wharf's Intracoastal face (centres). */
const BM_WHARF = Array.from({ length: 13 }, (_, k) => 18 + k * 33);
// Marina Bay Marina, on the South Fork of the New River: a basin walled on three sides, open to the north, its
// fixed piers in the NOAA cell (shoreline constructions, solid in the pack). Centre lines of the east row (from the
// east wall, e −4008, out to the west) and the west row (from the west wall, e −4165, out to the east).
// Each pier's centre line through two points of the contact tiles (they slope a little), from the wall out.
const pier = (c0: number, c1: number, e0: number, e1: number, wall: number, head: number) => {
  const at = (e: number) => c0 + (c1 - c0) * (e - e0) / (e1 - e0);
  return new Frame([at(wall), wall], [at(head), head]);
};
const MB_E = ([[-1278.0, -1278.8, -4046], [-1344.5, -1345.5, -4050], [-1410.4, -1411.3, -4057], [-1451.2, -1451.8, -4047], [-1486.9, -1488.3, -4050]] as const)
  .map(([c0, c1, head]) => pier(c0, c1, -4020, -4040, -4008, head));
const MB_W = ([[-1377.2, -1377.5, -4103], [-1415.7, -1416.7, -4117], [-1455.9, -1456.9, -4114], [-1492.1, -1493.1, -4110]] as const)
  .map(([c0, c1, head]) => pier(c0, c1, -4130, -4150, -4165, head));
export const MB = { E: MB_E, W: MB_W };
// Las Olas Isles: the second canal north of the New River's mouth (a residential canal, seawalls both sides, 27 m
// across), its walls from the contact tiles. +w north.
export const LO = { S: new Frame([1852.1, 1500], [1861.5, 2000]), N: new Frame([1880.7, 1500], [1887.4, 2000]) };
// Downtown, the New River's south bank by the Riverwalk (straight here, its edge never north of n 1342.4). +w north.
export const NR = new Frame([1342.4, -300], [1342.4, -100]);
// Floating fingers 11 m long, slips 6.8 m (22 ft) between centres, on the faces of the basin piers that look into
// the fairways (Bahia Mar's slips take 40–60 ft boats); fixed ones 10 m long on Marina Bay's piers. The north face of
// Marina Bay's third east pier is left as it is, for the big yachts side-to.
const BM_ROWS = {
  p2w: { f: BM.P2, sd: -1, w0: -BM_HW, s0: 4, n: 13, len: 11 },
  p1e: { f: BM.P1, sd: 1, w0: BM_HW, s0: 4, n: 12, len: 11 },
  p2e: { f: BM.P2, sd: 1, w0: BM_HW, s0: 4, n: 12, len: 11 },
  s1e: { f: BM.S1, sd: 1, w0: BM_HW, s0: 4, n: 20, len: 11 },
  s2w: { f: BM.S2, sd: -1, w0: -BM_HW, s0: 4, n: 20, len: 11 },
  s3w: { f: BM.S3, sd: -1, w0: -BM_HW, s0: 4, n: 20, len: 11 },
} satisfies Record<string, FingerRow>;
const mbRow = (f: Frame, sd: -1 | 1): FingerRow => ({ f, sd, w0: sd, s0: 3, n: Math.floor((f.len - 4) / PITCH), len: 10 });
/** Marina Bay's finger rows: the north faces of the east row (bar the third) and of the west row. */
const MB_ROWS = { e0: mbRow(MB_E[0], -1), e1: mbRow(MB_E[1], -1), e3: mbRow(MB_E[3], -1), e4: mbRow(MB_E[4], -1), w0: mbRow(MB_W[0], 1), w1: mbRow(MB_W[1], 1), w2: mbRow(MB_W[2], 1), w3: mbRow(MB_W[3], 1) };
export const FTL_TARGET = { wharf: 7, p2: 6, mbSlip: 3, canal: 250, river: 100 };

export function ftlLayout() {
  const pontoons: Pt[][] = [], fixed: Pt[][] = [], bollards: Pt[] = [], kinds: GearKind[] = [];
  // Bahia Mar: the wharf (deck east of its line) and the basin piers, cleats every 6–8 m along each face
  pontoons.push(BM.W.box(0, BM.W.len, -3, 0));
  for (let s = 4; s < BM.W.len; s += 8) { bollards.push(BM.W.at(s, -0.3)); kinds.push('cleat'); }
  for (const f of BM_PIERS) {
    pontoons.push(f.box(0, f.len, -BM_HW, BM_HW));
    for (let s = 3; s < f.len; s += 6) { bollards.push(f.at(s, -BM_HW + 0.3), f.at(s, BM_HW - 0.3)); kinds.push('cleat', 'cleat'); }
  }
  for (const r of Object.values(BM_ROWS)) fingerRow(r, pontoons, bollards, kinds, 'cleat');
  // Marina Bay: cleats on both faces of every pier, and its fingers
  for (const f of [...MB_E, ...MB_W]) for (let s = 4; s < f.len - 1; s += 6) { bollards.push(f.at(s, -0.7), f.at(s, 0.7)); kinds.push('pierCleat', 'pierCleat'); }
  for (const r of Object.values(MB_ROWS)) fingerRow(r, fixed, bollards, kinds, 'pierCleat');
  // the canal's seawalls and the river bank: cleats along the coping
  for (let s = 150; s <= 450; s += 6) { bollards.push(LO.S.at(s, -0.4), LO.N.at(s, 0.4)); kinds.push('pierCleat', 'pierCleat'); }
  for (let s = 10; s <= 190; s += 5) { bollards.push(NR.at(s, -0.6)); kinds.push('pierCleat'); }
  return { solids: [] as Pt[][], pontoons, fixed, bollards, kinds };
}
export const ftlPose = {
  /** Along the wharf's Intracoastal face, heading south: port side to. */
  wharf: (sp: Sp) => alongPose(BM.W, 1, 0, BM_WHARF[FTL_TARGET.wharf], -1, sp),
  /** North basin, a slip on the west face of P2: backed in between the fingers. */
  p2: (sp: Sp, end: 'stern' | 'bow' = 'stern') => slipPose(BM_ROWS.p2w, FTL_TARGET.p2, end, sp),
  /** Marina Bay: the north face of the third pier in the east row, heading in toward the wall: starboard side to. */
  marinaBay: (sp: Sp) => alongPose(MB_E[2], -1, -1, 24, -1, sp),
  /** Marina Bay: a slip on the north face of the third pier in the west row, backed in. */
  mbSlip: (sp: Sp, end: 'stern' | 'bow' = 'stern') => slipPose(MB_ROWS.w2, FTL_TARGET.mbSlip, end, sp),
  /** Las Olas Isles: the canal's south seawall, heading west (in from the Intracoastal): port side to. */
  canal: (sp: Sp) => alongPose(LO.S, 1, 0.6, FTL_TARGET.canal, -1, sp),
  /** Downtown: the river's south bank, heading west (upstream): port side to. */
  river: (sp: Sp) => alongPose(NR, 1, 0, FTL_TARGET.river, -1, sp),
};
type FtlFree = { wharf?: number; p2?: number; marinaBay?: boolean; mbSlip?: number; canal?: boolean; river?: boolean };
export function ftlMoored(free: FtlFree): TrafficSetup[] {
  const out: TrafficSetup[] = [];
  const put = (sp: Sp, p: Pose) => out.push(moored(idOf(sp), p, out.length + 1));
  // boats in most of a row's slips, bow or stern in; a 40-footer either side of the scenario's own
  const slips = (r: FingerRow, seed: number, own?: number) => slipsOf(r).forEach((_, k) => {
    if (k === own || (k + seed) % 4 === 2) return;
    const sp = own !== undefined && Math.abs(k - own) === 1 ? SMALL : pick(k + seed, [MID, SMALL, TRAWLER]);
    put(sp, slipPose(r, k, (k + seed) % 3 ? 'stern' : 'bow', sp));
  });
  // the wharf: the big yachts, a gap here and there; either side of the scenario's own berth a smaller one
  BM_WHARF.forEach((s, k) => {
    if (k === free.wharf || k % 5 === 3) return;
    const sp = free.wharf !== undefined && Math.abs(k - free.wharf) === 1 ? MID : pick(k, [BIG, BIG, MID]);
    put(sp, alongPose(BM.W, 1, 0, s, k % 2 ? -1 : 1, sp));
  });
  // the basins' slips, and two boats side-to on the west face of the east pier
  Object.values(BM_ROWS).forEach((r, i) => slips(r, i, r === BM_ROWS.p2w ? free.p2 : undefined));
  [15, 38].forEach((s, k) => { const sp = pick(k, [TRAWLER, MID]); put(sp, alongPose(BM.PE, -1, -BM_HW, s, -1, sp)); });
  // Marina Bay: the slips, a big yacht on the third east pier's north face, two boats side-to on south faces
  Object.values(MB_ROWS).forEach((r, i) => slips(r, i + 1, r === MB_ROWS.w2 ? free.mbSlip : undefined));
  if (!free.marinaBay) put(BIG, ftlPose.marinaBay(BIG));
  [0, 2].forEach(k => { const sp = k ? TRAWLER : MID; put(sp, alongPose(MB_E[k], 1, 1, MB_E[k].len / 2, k ? 1 : -1, sp)); });
  // the canal: boats at the owners' seawalls, none across from the scenario's berth
  [150, 200, 300, 360, 420].forEach((s, k) => { const sp = pick(k, [MID, SMALL, TRAWLER]); put(sp, alongPose(LO.S, 1, 0.6, s, k % 2 ? 1 : -1, sp)); });
  [170, 330, 400].forEach((s, k) => { const sp = pick(k + 1, [SMALL, MID, TRAWLER]); put(sp, alongPose(LO.N, -1, -0.3, s, -1, sp)); });
  if (!free.canal) put(MID, ftlPose.canal(MID));
  // downtown: yachts along the Riverwalk ahead of and astern of the scenario's berth
  [50, 150].forEach((s, k) => { const sp = k ? MID : TRAWLER; put(sp, alongPose(NR, 1, 0, s, -1, sp)); });
  if (!free.river) put(MID, ftlPose.river(MID));
  return out;
}
/** Published depths where the chart has none or too little. Marina Bay: 10 ft (3.0 m) at the docks (marinas.com);
 *  the cell carries no depth inside its basin. Bahia Mar: 7–14 ft along the wharf face, 11 to 5½ ft at the
 *  finger piers (Coast Pilot 4); 13 ft at MLW (marinas.com). The New River's lower reach, uncharted in the cell
 *  (its depths are interpolated from the banks): 8 ft (2.5 m), the yachts' usual draught limit to the downtown docks. */
export const FTL_DEPTHS = [
  { poly: [[-1100, -4180], [-1100, -3990], [-1560, -3990], [-1560, -4180]] as Pt[], depth: 3.0 },
  { poly: BM.W.box(-30, BM.W.len + 30, 0, 40), depth: 3.0 },
  { poly: [[1060, 2185], [1215, 2185], [1215, 2420], [1060, 2420]] as Pt[], depth: 2.5 },
  { poly: [[660, 2135], [860, 2135], [860, 2445], [660, 2445]] as Pt[], depth: 2.5 },
  { poly: [[960, 700], [1440, 700], [1440, -330], [960, -330]] as Pt[], depth: 2.5 },
  // The New River and the canals off it, which the cell leaves uncharted (it interpolates their depths from the
  // banks, a false shoal in every one of them). Floors, not soundings: the main stem to the forks and the South
  // Fork down to the yacht yards and Marina Bay at 10 ft (3.0 m), the approach depth the marinas there publish
  // and the water the yachts that use them draw to; the North Fork, the Tarpon River and the residential canals
  // (Las Olas Isles, Rio Vista and the rest) at 7 ft (2.1 m), as the canal docks are advertised.
  { poly: [[1050, -2600], [1050, 900], [1700, 900], [1700, -2600]] as Pt[], depth: 3.0 },              // main stem, the Intracoastal to the forks
  { poly: [[-600, -3100], [-600, -2150], [1250, -2150], [1250, -3100]] as Pt[], depth: 3.0 },            // South Fork, the forks to State Road 84
  { poly: [[-1200, -4200], [-1200, -2850], [-350, -2850], [-350, -4200]] as Pt[], depth: 3.0 },           // South Fork, down to Marina Bay
  { poly: [[1080, -3800], [1080, -2400], [2150, -2400], [2150, -3800]] as Pt[], depth: 2.1 },            // North Fork and its canals
  { poly: [[-600, -3450], [-600, -2300], [700, -2300], [700, -3450]] as Pt[], depth: 2.1 },             // the canals off the South Fork
  { poly: [[300, -2300], [300, 250], [1150, 250], [1150, -2300]] as Pt[], depth: 2.1 },               // Tarpon River
  { poly: [[1550, -800], [1550, 0], [2150, 0], [2150, -800]] as Pt[], depth: 2.1 },                 // canals north of downtown
  { poly: [[250, 850], [250, 2150], [2250, 2150], [2250, 850]] as Pt[], depth: 2.1 },                // the canals either side of the Intracoastal
  { poly: [[-100, -50], [-100, 1000], [950, 1000], [950, -50]] as Pt[], depth: 2.1 },                 // …and south of the river's mouth
];

/** Marina structures and gear per area (laid in when the area is installed), and the depths the charts lack.
 *  Pontoons: floating structures the chart leaves out, solid and drawn low on the water. Fixed: finger piers the
 *  chart leaves out, solid and drawn at the height of the land. */
export interface MarinaGear { solids: Pt[][]; pontoons: Pt[][]; fixed: Pt[][]; bollards: Pt[]; kinds: GearKind[]; depths: { poly: Pt[]; depth: number }[]; floats: Pt[][] }
export function marinaGear(area: string): MarinaGear | null {
  if (area === 'split') { const g = aciLayout(); return { ...g, pontoons: [], fixed: [], depths: ACI_DEPTHS, floats: ACI_FLOATS }; }
  if (area === 'miami') { const a = mbmLayout(), b = dkLayout(); return { solids: [...a.solids, ...b.solids], pontoons: [], fixed: b.fixed, bollards: [...a.bollards, ...b.bollards], kinds: [...a.kinds, ...b.kinds], depths: [], floats: MBM_FLOATS }; }
  if (area === 'ftl') { const g = ftlLayout(); return { ...g, depths: FTL_DEPTHS, floats: [] }; }
  return null;
}
