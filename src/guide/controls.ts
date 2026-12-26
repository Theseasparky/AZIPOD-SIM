// How the first orders are given on each console, in a sentence, so a drill for every ship names the controls of the one
// in use. The proofs give these same orders on every ship in the fleet (proofs.ts, `give`).
import type { ShipSpec } from '../physics/ship';

export type Order = 'ahead' | 'astern' | 'stop' | 'turn' | 'steady';
/** The consoles, by how they are worked: the twin-pod one, one combined lever per drive (aft, or two forward and one aft), the
 *  Voith pads, the telegraph, a lever ahead and astern, gear and throttle, jet levers and helm, and the DP joystick. */
export type Console = 'pods' | 'drives' | 'rotor' | 'pads' | 'telegraph' | 'lever' | 'gear' | 'jets' | 'stick';

export function consoleOf(s: ShipSpec): Console {
  switch (s.station) {
    case 'dp': return 'stick';
    case 'waterjet': return 'jets';
    case 'vsp': return 'pads';
    case 'telegraph': return 'telegraph';
    case 'cpp': return 'lever';
    case 'yacht': return 'gear';
    case 'asd': return s.pods.some(p => p.x > 0) ? 'rotor' : 'drives';
    default: return 'pods';
  }
}

const HELM = 'Helm over to starboard, engine still ahead.';
const SAY: Record<Order, Record<Console, string>> = {
  ahead: {
    pods: 'Dials at 000°, rpm levers a little ahead.', drives: 'Point the drives ahead and give them a little power.', rotor: 'Point all three drives ahead and give them a little power.',
    pads: 'Push both pads a little ahead.', telegraph: 'Telegraph to DEAD SLOW AHEAD.', lever: 'Lever a little ahead.', gear: 'Both levers into gear ahead.',
    jets: 'Both jet levers a little ahead.', stick: 'Joystick a little ahead.',
  },
  astern: {
    pods: 'Rpm levers below zero, astern.', drives: 'Power off, turn the drives to point astern, then power again.', rotor: 'Power off, turn the drives to point astern, then power again.',
    pads: 'Pull both pads back, astern.', telegraph: 'Telegraph to SLOW ASTERN.', lever: 'Lever astern.', gear: 'Both levers through neutral into gear astern.',
    jets: 'Both jet levers astern: the buckets drop.', stick: 'Joystick astern.',
  },
  stop: {
    pods: 'Rpm levers to zero.', drives: 'Power to zero.', rotor: 'Power to zero.', pads: 'Both pads to the middle.', telegraph: 'Telegraph to STOP.', lever: 'Lever to zero.',
    gear: 'Both levers to neutral.', jets: 'Both jet levers to zero.', stick: 'Joystick to the middle.',
  },
  turn: {
    pods: 'Turn the dials a little to port: the pods take her stern that way, and her bow goes to starboard.',
    drives: 'Turn the drives a little to port: they take her stern that way, and her bow goes to starboard.',
    rotor: 'Turn the aft drive a little to port: it takes her stern that way, and her bow goes to starboard.',
    pads: 'Push the pads a little to starboard: her drives are forward, so her bow goes that way.',
    telegraph: HELM, lever: HELM, gear: HELM, jets: HELM, stick: 'Twist bar to starboard.',
  },
  steady: {
    pods: 'Dials back to 000°.', drives: 'Drives back to ahead.', rotor: 'Aft drive back to ahead.', pads: 'Pads straight ahead again.',
    telegraph: 'Helm amidships.', lever: 'Helm amidships.', gear: 'Helm amidships.', jets: 'Helm amidships.', stick: 'Twist bar to the middle.',
  },
};
export const HOW = Object.fromEntries(Object.entries(SAY).map(([o, by]) => [o, (s: ShipSpec) => by[consoleOf(s)]])) as Record<Order, (s: ShipSpec) => string>;
