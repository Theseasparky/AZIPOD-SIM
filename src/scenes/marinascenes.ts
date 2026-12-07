// Close-quarters work for twin-screw motor yachts in three real marinas (scenes/marinas.ts): Mediterranean
// mooring at ACI Marina Split; slips with finger piers at Miami Beach Marina and pile slips at Dinner Key,
// the North American way of tying up. Neighbours lie in the other slots; the scenario's own is left empty.
import { MY50, MY90 } from '../ships/motoryacht';
import { ACI, DK, MBM, aciMoored, aciPose, dkMoored, dkPose, mbmMoored, mbmPose, ACI_TARGET, DK_TARGET, MBM_TARGET } from './marinas';

const at = (p: [number, number], psi: number, kn: number) => ({ n: +p[0].toFixed(1), e: +p[1].toFixed(1), psi: Math.round(psi), kn });
const split = { shoals: [], obstacles: [], fenders: [], bollards: [], landHeight: 1.2, chart: 'split', area: 'split', tide: 0, needsData: true as const, depth: 30, linesBoth: true };
const miami = { shoals: [], obstacles: [], fenders: [], bollards: [], landHeight: 1.2, chart: 'miami', area: 'miami', tide: 0.3, needsData: true as const, depth: 12 };

// ---------------------------------------------------------------- ACI Marina Split: Mediterranean moor
const ACI_IN = at(ACI.D.at(102, -20), ACI.D.psi(-1, 0), 1);           // in the mouth of the C–D fairway
export const ACI_STERNTO = {
  ...split,
  id: 'aci-sternto', name: 'ACI Marina Split · stern-to between two boats',
  brief: 'Mediterranean moor, the everyday way into a berth here. Bring the 50 ft twin-screw yacht down the fairway between pontoons C and D, turn her in her own length and back into the gap on D, stern-to, 1 m off the pontoon. A 12 kn bura blows down the fairway, across the slot: hold her straight with the engines split and the thrusters, pick up the lazy line forward and the stern lines to the cleats. Water about 3 m (published), 40 m between the rows. Lines from both sides are rigged.',
  ship: 'my50', berthName: 'Pontoon D · stern-to',
  pose: (sp: typeof MY50) => aciPose.dSE(sp, 'stern'),
  start: ACI_IN, windKn: 12, windFrom: 55, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 11,
  traffic: aciMoored({ dSE: ACI_TARGET.dSE }),
};
export const ACI_BOWTO = {
  ...split,
  id: 'aci-bowto', name: 'ACI Marina Split · bow-to on pontoon C',
  brief: 'Bow-to, as boats with a bathing platform aft sometimes lie for privacy, or where the stern would touch a shoal. Go in bow first to the empty slot on pontoon C, among the 40-footers, 1.4 m off the pontoon. Steering going ahead is easy; stopping is not: take the way off early, then a touch astern on both engines. A 10 kn jugo (south-easterly) on the beam of the slot. Lazy line aft, bow lines to the cleats.',
  ship: 'my50', berthName: 'Pontoon C · bow-to',
  pose: (sp: typeof MY50) => aciPose.cNW(sp, 'bow'),
  start: ACI_IN, windKn: 10, windFrom: 140, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 11,
  traffic: aciMoored({ cNW: ACI_TARGET.cNW }),
};
export const ACI_PIER = {
  ...split,
  id: 'aci-pier', name: 'ACI Marina Split · 90 ft stern-to on the outer pier',
  brief: 'The big yachts lie stern-to along the inside of the outer pier. Come in past its head with the 90 ft yacht, swing to put her stern to the gap between two others and back down, 1 m off, with the hydraulic thrusters holding the bow up to a 15 kn maestral (north-westerly) setting her along the pier. About 4.5 m alongside. Lines from both quarters, lazy line forward.',
  ship: 'my90', berthName: 'Outer pier · stern-to',
  pose: (sp: typeof MY90) => aciPose.pier(sp),
  start: at(ACI.PIER.at(18, -30), ACI.PIER.psi(1, 0), 2), windKn: 15, windFrom: 305, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 7,
  traffic: aciMoored({ pier: ACI_TARGET.pier }),
};
export const ACI_PRACTICE = {
  ...split,
  id: 'aci-practice', name: 'ACI Marina Split · free practice',
  brief: 'The marina to yourself: the fairways between the pontoons, the slots along them and the outer pier. Choose the yacht, the wind and the berth (Berth menu), and practise spinning on the engines, walking her sideways and backing in.',
  ship: 'my50',
  start: ACI_IN, windKn: 8, windFrom: 300, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 9,
  traffic: aciMoored({ dSE: ACI_TARGET.dSE, cNW: ACI_TARGET.cNW, pier: ACI_TARGET.pier }),
};

// ---------------------------------------------------------------- Miami Beach Marina: slips with finger piers
const MBM_IN = at(MBM.A.at(-22, 37), MBM.A.psi(1, 0), 1.5);           // off the T-heads, between docks A and B
export const MBM_BOWIN = {
  ...miami,
  id: 'mbm-bowin', name: 'Miami Beach Marina · bow-in to a slip',
  brief: 'Real chart: NOAA ENC. Two boats to a double slip, each tied to a finger pier: the North American way. Bring the 50 ft yacht in between the docks, turn to port and go in bow first to the empty half of the slip, port side to the finger, 1 m short of the dock. The flood sets 0.4 kn across the fairway and the 12 kn trade wind blows from the south-east: hold up to the finger with the stern thruster, spring line on the midships cleat first. About 12 ft (3.7 m) dockside.',
  ship: 'my50', berthName: 'Dock A · slip, port side to the finger',
  pose: (sp: typeof MY50) => mbmPose.bowIn(sp),
  start: MBM_IN, windKn: 12, windFrom: 130, gusts: true, currentKn: 0.4, currentSet: 330,
  mooringSide: -1 as const, zoom: 10,
  traffic: mbmMoored({ a: [MBM_TARGET.a, 1] }),
};
export const MBM_STERNIN = {
  ...miami,
  id: 'mbm-sternin', name: 'Miami Beach Marina · back into a slip',
  brief: 'Real chart: NOAA ENC. Backing in, the way a sport-fisherman or convertible lies so her cockpit is at the dock. Go up between the docks past the slip, stop, and back her in to the empty half on dock B, port side to the finger: twin screws only, no thrusters (switch them off in your head), the prop walk astern helping or fighting you. 12 kn south-easterly, flood 0.4 kn across the fairway.',
  ship: 'my50', berthName: 'Dock B · slip, stern-in',
  pose: (sp: typeof MY50) => mbmPose.sternIn(sp),
  start: MBM_IN, windKn: 12, windFrom: 130, gusts: true, currentKn: 0.4, currentSet: 330,
  mooringSide: -1 as const, zoom: 10,
  traffic: mbmMoored({ b: [MBM_TARGET.b, 1] }),
};
export const MBM_THEAD = {
  ...miami,
  id: 'mbm-thead', name: 'Miami Beach Marina · 90 ft to the T-head',
  brief: 'Real chart: NOAA ENC. The 90 ft yacht alongside the T-head at the end of dock A: too long for the slips. Come up the fairway inside the marina wall, stop abreast the T-head and walk her sideways onto it: outboard engine ahead, inboard astern, rudders over, bow thruster to match. The 15 kn trade wind blows her off the face. Spring first, then bow and stern lines.',
  ship: 'my90', berthName: 'Dock A · T-head',
  pose: (sp: typeof MY90) => mbmPose.tHead(sp),
  start: at(MBM.A.at(-15, -58), MBM.A.psi(0, 1), 1.5), windKn: 15, windFrom: 100, gusts: true, currentKn: 0.3, currentSet: 330,
  mooringSide: 1 as const, zoom: 7,
  traffic: mbmMoored({}),
};
export const MBM_PRACTICE = {
  ...miami,
  id: 'mbm-practice', name: 'Miami Beach Marina · free practice',
  brief: 'Real chart: NOAA ENC. The docks, slips and T-heads of the marina, boats in most of the slips. Choose the yacht, the wind and the berth, and practise in a real US marina.',
  ship: 'my50',
  start: MBM_IN, windKn: 10, windFrom: 110, gusts: true, currentKn: 0.2, currentSet: 330,
  mooringSide: -1 as const, zoom: 9,
  traffic: mbmMoored({ a: [MBM_TARGET.a, 1], b: [MBM_TARGET.b, 1] }),
};

// ---------------------------------------------------------------- Dinner Key Marina: pile slips
const DK_IN = at(DK.P.at(-30, -33), DK.P.psi(1, 0), 1.5);             // off the pier heads, between the rows
const dkStart = dkPose.p(MY50);
export const DK_PILE = {
  ...miami,
  id: 'dk-pile', name: 'Dinner Key Marina · back into a pile slip',
  brief: 'Real chart: NOAA ENC. A pile slip: no finger, a piling each side of the mouth and the pier behind. Come up the fairway between the rows, turn and back the 50 ft yacht in between the pilings, 20 ft (6.1 m) apart for her 15 ft (4.6 m) beam: a foot or two each side. Catch the windward piling with a line as you pass it, then stern lines to the pier. The 14 kn south-easterly trade blows across the slip mouth. 6–7 ft (about 2 m) of water: mind the draught.',
  ship: 'my50', berthName: 'Pier P · pile slip', linesBoth: true,
  pose: (sp: typeof MY50) => dkPose.p(sp, 'stern'),
  start: DK_IN, windKn: 14, windFrom: 130, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 10,
  traffic: dkMoored({ p: DK_TARGET.p }),
};
export const DK_SHIFT = {
  ...miami,
  id: 'dk-shift', name: 'Dinner Key Marina · out of a pile slip in a crosswind',
  brief: 'Real chart: NOAA ENC. She lies stern-in in a pile slip, the 14 kn trade wind across her. Leave without touching the pilings or the boat to leeward: keep her straight as she comes out (a line round the windward piling to pivot on, or both engines ahead and the thrusters), turn up the fairway and go in bow first to the slip waiting across it, on pier Q.',
  ship: 'my50', berthName: 'Pier Q · pile slip, bow-in', linesBoth: true,
  pose: (sp: typeof MY50) => dkPose.q(sp, 'bow'),
  start: at([dkStart.n, dkStart.e], dkStart.psi, 0), windKn: 14, windFrom: 130, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 10,
  traffic: dkMoored({ p: DK_TARGET.p, q: DK_TARGET.q }),
};
export const DK_PRACTICE = {
  ...miami,
  id: 'dk-practice', name: 'Dinner Key Marina · free practice',
  brief: 'Real chart: NOAA ENC. Two rows of pile slips facing each other across a 24 m fairway, 6–7 ft of water. Choose the yacht and the wind and practise backing in between the pilings.',
  ship: 'my50',
  start: DK_IN, windKn: 10, windFrom: 130, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 9,
  traffic: dkMoored({ p: DK_TARGET.p, q: DK_TARGET.q }),
};

export const MARINA_SCENARIOS = [ACI_STERNTO, ACI_BOWTO, ACI_PIER, ACI_PRACTICE, MBM_BOWIN, MBM_STERNIN, MBM_THEAD, MBM_PRACTICE, DK_PILE, DK_SHIFT, DK_PRACTICE];
