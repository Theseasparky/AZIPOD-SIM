// Speed against the critical speed of the water she is in.
import { G } from './consts';

/** Depth Froude number U/√(gh): 1 is the critical speed, at which her waves can no longer run ahead of her. */
export const depthFroude = (u: number, depth: number) => (Number.isFinite(depth) && depth > 0 ? Math.abs(u) / Math.sqrt(G * depth) : 0);

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Past the critical speed (a fast craft that has got over it) these effects fade again: 1 up to Fnh 1, 0 from 1.3. */
const past = (Fnh: number) => 1 - smooth(1, 1.3, Fnh);

/** Resistance rise near the critical speed: 1 up to a depth Froude number of 0.5, about 3 from 0.9 to 1. The height
 *  and the shape are the owner's figures: no reference found for this factor. */
export const depthFroudeRise = (Fnh: number) => 1 + 2 * smooth(0.5, 0.9, Fnh) * past(Fnh);

/** How far squat follows the confined-water rule because she is near the critical speed: 0 up to Fnh 0.5, 1 from
 *  0.6. Sinkage grows to a maximum just below the critical speed (Gourlay & Tuck 2001, The maximum sinkage of a ship). */
export const criticalSquat = (Fnh: number) => Math.min(1, Math.max(0, (Fnh - 0.5) / 0.1)) * past(Fnh);

/** From here she is told: approaching the critical speed for this depth. */
export const FNH_ADVISE = 0.6;
