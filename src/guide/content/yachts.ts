// Twin-screw motor yachts in a marina: turning on the engines, and one berth to try in each of the four marinas.
import type { Content, Exercise, Procedure } from '../types';

/** The motor yachts and the trawler: two shafts, each with its own gear lever. */
export const YACHTS = ['my40', 'my50', 'my90', 'gb42'];

const PROCEDURES: Procedure[] = [
  {
    id: 'yacht-spin', track: 'yacht', fam: ['cpp'], ships: YACHTS, review: 'draft', proof: 'yacht-spin',
    title: 'Turn on the engines',
    brief: 'One engine ahead, the other astern, both just in gear: turn her half round where she lies.',
    steps: [
      { id: 'still', text: 'Take the way off her, then both levers to neutral.', check: 'still' },
      { id: 'split', text: 'Tap LINKED so that it reads SPLIT. Starboard lever ahead, port lever astern: her bow goes to port.', check: 'opposed' },
      { id: 'half', text: 'Wait until she points the other way. If she creeps ahead, give the astern engine a little more.', check: 'half-round' },
      { id: 'stop', text: 'Both levers to neutral. A touch with the levers the other way stops the swing.', check: 'swing-stopped' },
    ],
    real: [
      { text: 'For boat crews: with the engines opposed, a twin-screw boat can turn right round in her own length. Boats work better ahead than astern, so she may gather some headway: a little more astern makes up for it.', src: ['uscg-boat-crew'], conf: 'published' },
      { text: 'For boat crews: learn this first in calm weather, in open water and at low speed.', src: ['uscg-boat-crew'], conf: 'published' },
    ],
    sim: 'In a calm, all four boats turn half round in this model within one length of where they began, and creep a little ahead while they do it.',
  },
];

const EXERCISES: Exercise[] = [
  {
    id: 'ex-yacht-seawall', track: 'yacht', fam: ['cpp'], ships: YACHTS, review: 'draft',
    title: 'Alongside in a canal',
    brief: 'Take the 50 ft yacht into a narrow canal and lay her port side to the seawall, between two other boats.',
    scenario: 'ftl-canals', ship: 'my50', begin: 'start', end: 'berthed', limit: 1500,
    objectives: ['Line her up before you go in: there is no room to turn round.', 'Stop abreast of the gap, parallel to the wall.', 'Let her go in sideways, and touch gently.'],
    metrics: ['touch', 'lies', 'time'],
    real: [
      { text: 'For boat crews: when the wind blows onto the dock, approach parallel to the berth with the fenders out, and touch with no movement ahead or astern.', src: ['uscg-boat-crew'], conf: 'published' },
    ],
  },
  {
    id: 'ex-yacht-thead', track: 'yacht', fam: ['cpp'], ships: YACHTS, review: 'draft',
    title: 'Onto the T-head, wind off the dock',
    brief: 'Bring the 90 ft yacht alongside the T-head at Miami Beach Marina while the trade wind blows her off.',
    scenario: 'mbm-thead', ship: 'my90', begin: 'start', end: 'berthed', limit: 1200,
    objectives: ['Stop abreast of the T-head before you go in.', 'Walk her sideways: engines opposed, rudders over, bow thruster to match.', 'Bring bow and stern in together against the wind.'],
    metrics: ['touch', 'lies', 'time'],
    real: [
      { text: 'For boat crews: when the wind blows off the dock, approach at a sharp angle, 45° or more.', src: ['uscg-boat-crew'], conf: 'published' },
      { text: 'For boat crews: spring lines are very useful when mooring with a wind or current that sets her off the dock.', src: ['uscg-boat-crew'], conf: 'published' },
    ],
  },
  {
    id: 'ex-yacht-sternto', track: 'yacht', fam: ['cpp'], ships: YACHTS, review: 'draft',
    title: 'Stern-to between two boats',
    brief: 'Turn the 50 ft yacht in the fairway at ACI Marina Split and back her into the gap on pontoon D.',
    scenario: 'aci-sternto', ship: 'my50', begin: 'start', end: 'berthed', limit: 1500,
    objectives: ['Stop abreast of the gap, then turn her on the engines until her stern points at it.', 'Back in slowly, and hold her straight against the crosswind.', 'Stop before her stern touches the pontoon.'],
    metrics: ['touch', 'lies', 'time'],
    real: [
      { text: 'For boat crews: when precise control is needed, keep her heading into the wind or the current, or as near to it as possible.', src: ['uscg-boat-crew'], conf: 'published' },
    ],
  },
  {
    id: 'ex-yacht-piles', track: 'yacht', fam: ['cpp'], ships: YACHTS, review: 'draft',
    title: 'Back in between the pilings',
    brief: 'Back the 50 ft yacht into a slip at Dinner Key with the trade wind across its mouth.',
    scenario: 'dk-pile', ship: 'my50', begin: 'start', end: 'berthed', limit: 1500,
    objectives: ['Turn her before the slip, not in it.', 'Point her stern at the gap between the pilings and back in, straight and slow.', 'Lay her along the finger pier.'],
    metrics: ['touch', 'lies', 'time'],
    real: [
      { text: 'For boat crews: come to a slip at low speed and square to it, half a boat length to a length off, then back in with the engines in gear and neutral by turns to keep her slow.', src: ['uscg-boat-crew'], conf: 'published' },
    ],
  },
];

export const YACHT: Content = { cards: [], procedures: PROCEDURES, exercises: EXERCISES };
