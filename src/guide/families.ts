// Which propulsion family a ship belongs to, and which part of the guide speaks to it.
import { displacement } from '../physics/berths';
import type { ShipSpec } from '../physics/ship';
import type { Ctx } from './context';
import type { Fam, Need, Track } from './types';

/**
 * The family follows the bridge station and the kinds of unit she carries:
 *  - pod:       Azipods (the twin-pod ships, and the icebreaker's three pods on the 'asd' station)
 *  - asd/rotor: azimuth tugs (the rotor tug has three drives)
 *  - vsp:       Voith Schneider tractor
 *  - twostroke: direct-reversing two-stroke on a telegraph
 *  - cpp:       pitch lever or shaft-speed lever (CPP, geared, electric and turbine twin screws; the
 *               motor yachts' shift/throttle levers too)
 *  - jet:       waterjets
 *  - dp:        dynamic-positioning suites
 */
export function familyOf(spec: ShipSpec): Fam {
  const st = spec.station ?? 'azipod';
  if (st === 'dp') return 'dp';
  if (st === 'waterjet') return 'jet';
  if (st === 'vsp') return 'vsp';
  if (st === 'telegraph') return 'twostroke';
  if (st === 'cpp' || st === 'yacht') return 'cpp';
  if (st === 'asd') {
    if (spec.pods.every(p => (p.kind ?? 'azipod') === 'azipod')) return 'pod';
    return spec.pods.length >= 3 ? 'rotor' : 'asd';
  }
  return 'pod';
}

export function trackOf(fam: Fam): Track {
  return fam === 'pod' ? 'azipod' : fam === 'asd' || fam === 'vsp' || fam === 'rotor' ? 'tugs' : 'special';
}

/** Too small for assist tugs: under 500 t. */
export const small = (spec: ShipSpec) => displacement(spec) < 500e3;
/** Assist tugs are sent to her: she is no tug herself, and big enough for them. */
export const takesTugs = (spec: ShipSpec) => !spec.towPoints && !small(spec);
/** True when the card, procedure or exercise speaks to this ship. */
export function appliesTo(it: { fam: Fam[]; ships?: string[]; needs?: Need[] }, spec: ShipSpec): boolean {
  return it.fam.includes(familyOf(spec)) && (!it.ships || it.ships.includes(spec.id)) && (!it.needs?.includes('tugs') || takesTugs(spec));
}
/** She lies along it, and not with her stern or her bow to it or in a slip. */
export const sideTo = (berth: string) => !/\b(stern|bow)-(to|in)\b|\bslip\b|\bmed\b/i.test(berth);
/** The place she is in has what the drill needs. */
export const hasNeeds = (it: { needs?: Need[] }, c: Pick<Ctx, 'tugs' | 'tow' | 'berth' | 'lines'>) => (it.needs ?? []).every(n =>
  n === 'tugs' ? c.tugs.length > 0 : n === 'tow' ? !!c.tow : !!c.berth && c.lines > 0 && sideTo(c.berth.name));
