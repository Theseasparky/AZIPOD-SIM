// Where she starts: the scenario's own start, or one the player chose on the chart (kept per scenario on this
// device). While choosing, a ghost of her hull shows where she would lie, green with water enough under her
// from stem to stern, red where she would take the ground or lie in a quay.
import type { Scenario } from '../scenarios';
import { AREAS } from '../scenes/areas';

export interface StartPose { n: number; e: number; psi: number; kn: number }
const KEY = (sc: string) => `azb-start-${sc}`;
export const SPEEDS_KN = [0, 2, 4, 6, 8, 10];
/** Somewhere she can be put: on the area's chart, or within 20 km of the start of a hand-built place. */
function onChart(sc: Scenario, n: number, e: number) {
  const b = sc.area ? AREAS[sc.area].meta.bounds : null;
  return b ? n >= b[0] && n <= b[2] && e >= b[1] && e <= b[3] : Math.hypot(n - sc.start.n, e - sc.start.e) <= 20e3;
}
/** A start the picker could have made: on the chart, a heading in 0–360°, one of its speeds. */
export function startOk(sc: Scenario, v: unknown): v is StartPose {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<keyof StartPose, unknown>;
  return typeof p.n === 'number' && typeof p.e === 'number' && onChart(sc, p.n, p.e)
    && typeof p.psi === 'number' && p.psi >= 0 && p.psi < 360 && SPEEDS_KN.includes(p.kn as number);
}

/** The saved start of this place; one that is no longer usable is dropped. */
export function savedStart(sc: Scenario): StartPose | null {
  try {
    const raw = localStorage.getItem(KEY(sc.id)); if (raw === null) return null;
    let v: unknown = null; try { v = JSON.parse(raw); } catch { /* garbled: dropped below */ }
    if (startOk(sc, v)) return { n: v.n, e: v.e, psi: v.psi, kn: v.kn };
    localStorage.removeItem(KEY(sc.id));
  } catch { /* storage blocked */ }
  return null;
}
/** Keep a start for this place (or forget it, with null). False when it is off the chart, and not kept. */
export function saveStart(sc: Scenario, p: StartPose | null): boolean {
  if (p && !startOk(sc, p)) return false;
  try { if (p) localStorage.setItem(KEY(sc.id), JSON.stringify(p)); else localStorage.removeItem(KEY(sc.id)); } catch { /* ignored */ }
  return true;
}

/** The start being chosen (psi in degrees), and whether there is water enough under her there. */
export const pick = { on: false, pose: null as StartPose | null, ok: true, least: Infinity };
