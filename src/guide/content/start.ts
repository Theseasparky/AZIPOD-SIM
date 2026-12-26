// Getting started: the first four things to do with any ship. The orders are worded for her own console ({do.…} in
// controls.ts), and the proofs give them on every ship in the fleet.
import { FAMS } from '../types';
import type { Content, Procedure } from '../types';

const ALL = [...FAMS];

const PROCEDURES: Procedure[] = [
  {
    id: 'start-ahead', track: 'start', fam: ALL, review: 'draft', proof: 'start-ahead',
    title: 'Ahead, stop, astern',
    brief: 'Find out how soon she moves, how she runs on, and what brings her back.',
    steps: [
      { id: 'ahead', text: '{do.ahead} Watch SOG rise. A big ship takes minutes: 1× at the top runs time faster.', check: 'making-way' },
      { id: 'stop', text: '{do.stop} Watch SOG again: she runs on without power.', check: 'orders-off', hold: 5 },
      { id: 'astern', text: '{do.astern} Keep it there until SOG is nearly zero.', check: 'checked-astern' },
      { id: 'back', text: 'A little longer, and she moves astern.', check: 'sternway' },
      { id: 'still', text: '{do.stop} A touch ahead takes the last of the way off her.', check: 'still-after-astern' },
    ],
    real: [
      { text: 'For boat crews: a heavy vessel carries her way after the propulsion is stopped and runs on for some distance. Knowing how far she runs from different speeds is very important when manoeuvring.', src: ['uscg-boat-crew'], conf: 'published' },
    ],
    sim: 'A minute after the stop order the big cargo and cruise ships in this model still have nine tenths of their speed. The motor yachts have about half of theirs, or less.',
  },
  {
    id: 'start-turn', track: 'start', fam: ALL, review: 'draft', proof: 'start-turn',
    title: 'Turn her, then steady her',
    brief: 'Swing her bow to starboard, then stop the swing. It takes an order of its own.',
    steps: [
      { id: 'ahead', text: '{do.ahead} Get her moving.', check: 'making-way' },
      { id: 'turn', text: '{do.turn}', check: 'turned' },
      { id: 'steady', text: '{do.steady} If she goes on swinging, a little the other way stops her.', check: 'steadied', hold: 2 },
    ],
    real: [
      { text: 'For boat crews: the rudder swings the stern the opposite way to the bow, about the pivot point. Before a turn, make sure that the stern will clear the pier.', src: ['uscg-boat-crew'], conf: 'published' },
    ],
    sim: 'In this model the VLCC, the bulk carrier and the biggest container ship go on swinging after the helm is back amidships. They need the helm the other way.',
  },
  {
    id: 'start-stop', track: 'start', fam: ALL, review: 'draft', proof: 'start-stop', measures: 'runon',
    title: 'Stop her where you mean to',
    brief: 'Pick a mark, run up to it and stop her there. How far she runs on tells you when to begin.',
    steps: [
      { id: 'mark', text: 'Pick a mark ahead of her, a few of her own lengths off: a buoy, a corner, a bridge.', check: 'ack' },
      { id: 'ahead', text: '{do.ahead} Head for the mark.', check: 'making-way' },
      { id: 'stop', text: '{do.stop} Do it well before the mark, and see how much way she keeps.', check: 'orders-off', hold: 10 },
      { id: 'astern', text: '{do.astern} Have the way off her by the mark.', check: 'checked-astern' },
      { id: 'still', text: '{do.stop} Is she short of the mark, or past it? Begin that much later or earlier next time.', check: 'still-after-check' },
    ],
    real: [
      { text: 'For boat crews: at low speed ahead, astern propulsion is often used both to check her way and to gain sternway.', src: ['uscg-boat-crew'], conf: 'published' },
    ],
  },
  {
    id: 'start-alongside', track: 'start', fam: ALL, needs: ['berth'], review: 'draft', proof: 'start-alongside',
    title: 'Come alongside',
    brief: 'Slow down early, stop abreast of the berth, then go in sideways and send a line.',
    steps: [
      { id: 'slow', text: 'Come toward the berth at a small angle. Be down to a walk when you are a ship\'s length off.', check: 'slow-near-berth' },
      { id: 'abreast', text: 'Stop her abreast of the berth, parallel to it and a little way off.', check: 'abreast-berth' },
      { id: 'in', text: 'Go in sideways, bow and stern together, and slower the nearer you get.', check: 'on-the-berth' },
      { id: 'line', text: '{do.stop} Now open LINES and send one ashore.', check: 'line-fast' },
    ],
    real: [
      { text: 'For boat crews: control matters when docking, not speed. Keep just enough way on to steer against the wind and the current, and approach into them where possible.', src: ['uscg-boat-crew'], conf: 'published' },
      { text: 'For boat crews: when the wind blows off the dock, approach at a sharp angle, 45° or more. When it blows onto the dock, approach parallel to the berth, and touch with no movement ahead or astern.', src: ['uscg-boat-crew'], conf: 'published' },
    ],
  },
];

export const START: Content = { cards: [], procedures: PROCEDURES, exercises: [] };
