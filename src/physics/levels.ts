// Water levels that change over time: the tide outside, a held canal level inside, and a lock chamber in
// between. The depth a ship has is the bed below datum plus the level of the water she is in.
import type { DepthField } from './harbour';

/** Harmonic tide: mean level and constituents (amplitude m, period h, phase deg), heights above datum. */
export interface TideDef { msl: number; cons: { amp: number; periodH: number; phaseDeg: number }[] }
export function tideAt(t: TideDef, sec: number) {
  let h = t.msl;
  for (const c of t.cons) h += c.amp * Math.cos(2 * Math.PI * sec / (c.periodH * 3600) - c.phaseDeg * Math.PI / 180);
  return h;
}
/** IJmuiden Buitenhaven, NAP (estimates, kept as config): M2, S2 and the shallow-water M4 that makes the
 *  rise faster than the fall; high water about +1.0, low water about −0.7, mean +0.1. */
export const IJMUIDEN_TIDE: TideDef = { msl: 0.1, cons: [{ amp: 0.70, periodH: 12.42, phaseDeg: 0 }, { amp: 0.15, periodH: 12.0, phaseDeg: 0 }, { amp: 0.08, periodH: 6.21, phaseDeg: 220 }] };

/** South-east Florida, the Intracoastal at Fort Lauderdale and Biscayne Bay, above MLLW: semidiurnal, a mean
 *  range of 2.4 ft (0.73 m), mean low water 0.03 m above MLLW. High water at time 0 (cos 0 = 1): the runs
 *  start at high water and the tide falls through them, about 0.05 m in the first hour, 0.18 m in two. */
export const FLORIDA_RANGE = 0.73, FLORIDA_MLW = 0.03;
export const FLORIDA_TIDE: TideDef = { msl: FLORIDA_MLW + FLORIDA_RANGE / 2, cons: [{ amp: FLORIDA_RANGE / 2, periodH: 12.42, phaseDeg: 0 }] };
export const FLORIDA_HW = FLORIDA_MLW + FLORIDA_RANGE;
/** The tidal stream as a fraction of its strongest, from the rate the tide rises or falls: +1 the strongest
 *  ebb (falling fastest, half-way down), −1 the strongest flood, 0 slack at high and at low water. */
export function streamAt(t: TideDef, sec: number) {
  let rate = 0, peak = 0;
  for (const c of t.cons) { const w = 2 * Math.PI / (c.periodH * 3600); rate += c.amp * w * Math.sin(w * sec - c.phaseDeg * Math.PI / 180); peak += c.amp * w; }
  return peak ? rate / peak : 0;
}
/** Where the tide is when the run starts (Florida, a 12.42 h tide): seconds into it from high water. */
export const TIDE_STAGES = [
  { id: 'hw', name: 'High water', t0: 0 },
  { id: 'ebb', name: 'Ebbing, half-way down', t0: 12.42 * 3600 / 4 },
  { id: 'lw', name: 'Low water', t0: 12.42 * 3600 / 2 },
  { id: 'flood', name: 'Flooding, half-way up', t0: 12.42 * 3600 * 3 / 4 },
] as const;
export type TideStage = typeof TIDE_STAGES[number]['id'];

/** Where each level applies: a function from a point to a zone id, and each zone's level now. */
export interface LevelModel {
  zoneAt(n: number, e: number): string;
  level(zone: string): number;
}
/** Depth with the water where it is: bed (below datum) plus the level of the zone. */
export function levelDepthField(bed: DepthField, L: LevelModel): DepthField {
  return (n, e) => bed(n, e) + L.level(L.zoneAt(n, e));
}
