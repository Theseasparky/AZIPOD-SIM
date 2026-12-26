// Close-quarters work for twin-screw motor yachts in three real marinas (scenes/marinas.ts): Mediterranean
// mooring at ACI Marina Split; slips with finger piers at Miami Beach Marina and pile slips at Dinner Key,
// the North American way of tying up. Neighbours lie in the other slots; the scenario's own is left empty.
import { MY50, MY90 } from '../ships/motoryacht';
import { FTL_BRIDGES } from './ftlbridges';
import { FLORIDA_HW, FLORIDA_TIDE } from '../physics/levels';
import { ACI, DK, MBM, aciMoored, aciPose, dkMoored, dkPose, mbmMoored, mbmPose, ftlMoored, ftlPose, ACI_TARGET, DK_TARGET, MBM_TARGET, FTL_TARGET } from './marinas';

const at = (p: [number, number], psi: number, kn: number) => ({ n: +p[0].toFixed(1), e: +p[1].toFixed(1), psi: Math.round(psi), kn });
const split = { shoals: [], obstacles: [], fenders: [], bollards: [], landHeight: 1.2, chart: 'split', area: 'split', tide: 0, needsData: true as const, depth: 30, linesBoth: true };
// Florida: the runs start at high water (2.4 ft range) and the tide falls through them; one water everywhere.
const florida = { tide: FLORIDA_HW, levels: { tide: FLORIDA_TIDE, tideT0: 0, inner: FLORIDA_HW, zoneAt: () => 'outer' }, tidalStream: true };
const ftl = { shoals: [], obstacles: [], fenders: [], bollards: [], landHeight: 2.0, chart: 'ftl', area: 'ftl', ...florida, bridges: FTL_BRIDGES, needsData: true as const, depth: 12 };
const miami = { shoals: [], obstacles: [], fenders: [], bollards: [], landHeight: 1.2, chart: 'miami', area: 'miami', ...florida, needsData: true as const, depth: 12 };

// ---------------------------------------------------------------- ACI Marina Split: Mediterranean moor
// Exercises start slow and out of gear, well short of anything she could drift on to; free practice starts stopped.
const aciIn = (s: number, w: number, kn: number) => at(ACI.D.at(s, w), ACI.D.psi(-1, 0), kn);    // in the mouth of the C–D fairway
export const ACI_STERNTO = {
  ...split,
  id: 'aci-sternto', name: 'ACI Marina Split · stern-to between two boats',
  brief: 'Mediterranean moor, the everyday way into a berth here. Bring the 50 ft twin-screw yacht down the fairway between pontoons C and D, turn her in her own length and back into the gap on D, stern-to, 1 m off the pontoon. A 12 kn bura blows down the fairway, across the slot: hold her straight with the engines split and the thrusters, pick up the lazy line forward and the stern lines to the cleats. Water about 3 m (published), 40 m between the rows. Lines from both sides are rigged.',
  ship: 'my50', berthName: 'Pontoon D · stern-to',
  pose: (sp: typeof MY50) => aciPose.dSE(sp, 'stern'),
  start: aciIn(102, -23, 1), windKn: 12, windFrom: 55, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 11,
  traffic: aciMoored({ dSE: ACI_TARGET.dSE }),
};
export const ACI_BOWTO = {
  ...split,
  id: 'aci-bowto', name: 'ACI Marina Split · bow-to on pontoon C',
  brief: 'Bow-to, as boats with a bathing platform aft sometimes lie for privacy, or where the stern would touch a shoal. Go in bow first to the empty slot on pontoon C, among the 40-footers, 1.4 m off the pontoon. Steering going ahead is easy; stopping is not: take the way off early, then a touch astern on both engines. A 10 kn jugo (south-easterly) on the beam of the slot. Lazy line aft, bow lines to the cleats.',
  ship: 'my50', berthName: 'Pontoon C · bow-to',
  pose: (sp: typeof MY50) => aciPose.cNW(sp, 'bow'),
  start: aciIn(108, -26, 1), windKn: 10, windFrom: 140, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 11,
  traffic: aciMoored({ cNW: ACI_TARGET.cNW }),
};
export const ACI_PIER = {
  ...split,
  id: 'aci-pier', name: 'ACI Marina Split · 90 ft stern-to on the outer pier',
  brief: 'The big yachts lie stern-to along the inside of the outer pier. Come in past its head with the 90 ft yacht, swing to put her stern to the gap between two others and back down, 1 m off, with the hydraulic thrusters holding the bow up to a 15 kn maestral (north-westerly) setting her along the pier. About 4.5 m alongside. Lines from both quarters, lazy line forward.',
  ship: 'my90', berthName: 'Outer pier · stern-to',
  pose: (sp: typeof MY90) => aciPose.pier(sp),
  start: at(ACI.PIER.at(-15, -34), ACI.PIER.psi(1, 0), 1.5), windKn: 15, windFrom: 305, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 7,
  traffic: aciMoored({ pier: ACI_TARGET.pier }),
};
export const ACI_PRACTICE = {
  ...split,
  id: 'aci-practice', name: 'ACI Marina Split · free practice',
  brief: 'The marina to yourself: the fairways between the pontoons, the slots along them and the outer pier. Choose the yacht, the wind and the berth (Menu → Settings → Realism and assists), and practise spinning on the engines, walking her sideways and backing in.',
  ship: 'my50',
  start: aciIn(102, -23, 0), windKn: 8, windFrom: 300, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 9,
  traffic: aciMoored({ dSE: ACI_TARGET.dSE, cNW: ACI_TARGET.cNW, pier: ACI_TARGET.pier }),
};

// ---------------------------------------------------------------- Miami Beach Marina: slips with finger piers
const MBM_IN = at(MBM.A.at(-22, 37), MBM.A.psi(1, 0), 1.5);           // off the T-heads, between docks A and B
export const MBM_BOWIN = {
  ...miami,
  id: 'mbm-bowin', name: 'Miami Beach Marina · bow-in to a slip',
  brief: 'Real chart: NOAA ENC. Two boats to a double slip, each tied to a finger pier: the North American way. Bring the 50 ft yacht in between the docks, turn to starboard and go in bow first to the empty half of the slip, port side to the finger, 1 m short of the dock. The ebb begins at high water and builds to 0.4 kn across the fairway and the 12 kn trade wind blows from the south-east: hold up to the finger with the stern thruster, spring line on the midships cleat first. About 12 ft (3.7 m) dockside.',
  ship: 'my50', berthName: 'Dock A · slip, port side to the finger',
  pose: (sp: typeof MY50) => mbmPose.bowIn(sp),
  start: MBM_IN, windKn: 12, windFrom: 130, gusts: true, currentKn: 0.4, currentSet: 150,
  mooringSide: -1 as const, zoom: 10,
  traffic: mbmMoored({ a: [MBM_TARGET.a, 1] }),
};
export const MBM_STERNIN = {
  ...miami,
  id: 'mbm-sternin', name: 'Miami Beach Marina · back into a slip',
  brief: 'Real chart: NOAA ENC. Backing in, the way a sport-fisherman or convertible lies so her cockpit is at the dock. Go up between the docks past the slip, stop, and back her in to the empty half on dock B, port side to the finger: twin screws only, the prop walk astern helping or fighting you. The thrusters are switched off; THRUSTERS on the console puts them back on. 12 kn south-easterly, the ebb building to 0.4 kn across the fairway.',
  ship: 'my50', berthName: 'Dock B · slip, stern-in',
  pose: (sp: typeof MY50) => mbmPose.sternIn(sp),
  start: MBM_IN, windKn: 12, windFrom: 130, gusts: true, currentKn: 0.4, currentSet: 150,
  mooringSide: -1 as const, zoom: 10, thrusters: false as const,
  traffic: mbmMoored({ b: [MBM_TARGET.b, 1] }),
};
export const MBM_THEAD = {
  ...miami,
  id: 'mbm-thead', name: 'Miami Beach Marina · 90 ft to the T-head',
  brief: 'Real chart: NOAA ENC. The 90 ft yacht alongside the T-head at the end of dock A: too long for the slips. Come up the fairway inside the marina wall, stop abreast the T-head and walk her sideways onto it: outboard engine ahead, inboard astern, rudders over, bow thruster to match. The 15 kn trade wind blows her off the face. Spring first, then bow and stern lines.',
  ship: 'my90', berthName: 'Dock A · T-head',
  pose: (sp: typeof MY90) => mbmPose.tHead(sp),
  start: at(MBM.A.at(-15, -58), MBM.A.psi(0, 1), 1.5), windKn: 15, windFrom: 100, gusts: true, currentKn: 0.3, currentSet: 150,
  mooringSide: 1 as const, zoom: 7,
  traffic: mbmMoored({}),
};
export const MBM_PRACTICE = {
  ...miami,
  id: 'mbm-practice', name: 'Miami Beach Marina · free practice',
  brief: 'Real chart: NOAA ENC. The docks, slips and T-heads of the marina, boats in most of the slips. Choose the yacht, the wind and the berth, and practise in a real US marina.',
  ship: 'my50',
  start: { ...MBM_IN, kn: 0 }, windKn: 10, windFrom: 110, gusts: true, currentKn: 0.2, currentSet: 150,
  mooringSide: -1 as const, zoom: 9,
  traffic: mbmMoored({ a: [MBM_TARGET.a, 1], b: [MBM_TARGET.b, 1] }),
};

// ---------------------------------------------------------------- Dinner Key Marina: slips with a finger and pilings
const DK_IN = at(DK.P.at(-30, -26), DK.P.psi(1, 0), 1);             // off the pier heads, between the rows
const dkStart = dkPose.p(MY50);
export const DK_PILE = {
  ...miami,
  id: 'dk-pile', name: 'Dinner Key Marina · back into a slip',
  brief: 'Real chart: NOAA ENC. A Florida slip: a fixed finger pier down one side, a piling at each corner of the mouth and the pier behind. Come up the fairway between the rows, turn and back the 50 ft yacht in between the pilings, 23 ft (7.0 m) apart, with 20 ft (6.2 m) clear between the fingers for her 15 ft (4.6 m) beam: about two feet each side. Catch the windward piling with a line as you pass it, lay her alongside the finger, then stern lines to the pier and a spring from the finger\'s end. The 14 kn south-easterly trade blows across the slip mouth. 6–7 ft (about 2 m) of water: mind the draught.',
  ship: 'my50', berthName: 'Pier P · slip, stern-in', linesBoth: true,
  pose: (sp: typeof MY50) => dkPose.p(sp, 'stern'),
  start: DK_IN, windKn: 14, windFrom: 130, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 10,
  traffic: dkMoored({ p: DK_TARGET.p }),
};
export const DK_SHIFT = {
  ...miami,
  id: 'dk-shift', name: 'Dinner Key Marina · out of a slip in a crosswind',
  brief: 'Real chart: NOAA ENC. She lies stern-in on her lines in a slip between two fixed fingers, the 14 kn trade wind across her. Let go when you are ready (LINES), the windward ones last, for she drifts down at once. Leave without touching the finger to leeward, the pilings or the boat beyond: keep her straight until her stern is clear of the pilings (a line round the windward piling to pivot on, or both engines ahead and the thrusters), turn up the fairway and go in bow first to the slip waiting across it, on pier Q.',
  ship: 'my50', berthName: 'Pier Q · slip, bow-in', linesBoth: true,
  pose: (sp: typeof MY50) => dkPose.q(sp, 'bow'),
  start: at([dkStart.n, dkStart.e], dkStart.psi, 0), moored: true, windKn: 14, windFrom: 130, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 10,
  traffic: dkMoored({ p: DK_TARGET.p, q: DK_TARGET.q }),
};
export const DK_PRACTICE = {
  ...miami,
  id: 'dk-practice', name: 'Dinner Key Marina · free practice',
  brief: 'Real chart: NOAA ENC. Two rows of slips facing each other across a 24 m fairway, fixed fingers between them and pilings at their mouths, 6–7 ft of water. Choose the yacht and the wind and practise backing in between the pilings.',
  ship: 'my50',
  start: { ...DK_IN, kn: 0 }, windKn: 10, windFrom: 130, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 9,
  traffic: dkMoored({ p: DK_TARGET.p, q: DK_TARGET.q }),
};

// ---------------------------------------------------------------- Fort Lauderdale: the Intracoastal, its marinas and the New River
const ICW_N = at([1350, 2110], 190, 3);                                // in the Intracoastal north of Bahia Mar, heading south
export const FTL_WHARF = {
  ...ftl,
  id: 'ftl-bahia-wharf', name: 'Bahia Mar · alongside the outer wharf',
  brief: 'Real chart: NOAA ENC. The superyachts at Bahia Mar lie along the outer wharf, its face on the Intracoastal Waterway itself. Come down the waterway with the 90 ft yacht and lay her port side to the gap between two others, 0.4 m off. Slack at high water, then the ebb builds down the waterway toward the inlet, with you, to 0.6 kn, and a 12 kn easterly blows her off the wharf. Turn and stem it before you close the gap, crab in on the engines and the thrusters, and get a spring on first. 7–14 ft (2–4 m) along the wharf face (Coast Pilot); wakes from passing boats on a weekend.',
  ship: 'my90', berthName: 'Bahia Mar · outer wharf, port side to',
  pose: (sp: typeof MY90) => ftlPose.wharf(sp),
  start: ICW_N, windKn: 12, windFrom: 90, gusts: true, currentKn: 0.6, currentSet: 190,
  mooringSide: -1 as const, zoom: 7,
  traffic: ftlMoored({ wharf: FTL_TARGET.wharf }),
};
export const FTL_BASIN = {
  ...ftl,
  id: 'ftl-bahia-basin', name: 'Bahia Mar · back into a slip in the north basin',
  brief: 'Real chart: NOAA ENC; piers from OpenStreetMap. Leave the Intracoastal by the gap at the north end of the wharf, turn east along the basin and then south down the fairway between the floating piers. The slips on the west face of the second pier lie between floating fingers 36 ft (11 m) long, 22 ft (6.8 m) apart: turn the 50 ft yacht short of the empty one, between two 40-footers, and back her in, 1 m off the pier. Fenders on both sides, stern lines to the pier, then breast lines and springs to the fingers. A 14 kn south-easterly across the slips. 11 to 5½ ft (3.4–1.7 m) at the finger piers (Coast Pilot): watch the depth near the mole.',
  ship: 'my50', berthName: 'Bahia Mar · north basin, pier 2 slip, stern-in', linesBoth: true,
  pose: (sp: typeof MY50) => ftlPose.p2(sp),
  start: at([1250, 2120], 175, 2), windKn: 14, windFrom: 140, gusts: true, currentKn: 0.3, currentSet: 190,
  mooringSide: 1 as const, zoom: 9,
  traffic: ftlMoored({ p2: FTL_TARGET.p2 }),
};
export const FTL_NEWRIVER = {
  ...ftl,
  id: 'ftl-newriver', name: 'New River · up to the downtown docks',
  brief: 'Real chart: NOAA ENC. Take the 50 ft yacht up the New River from below Tarpon Bend, where it is narrow and the current runs hard (Coast Pilot), to the city docks along the Riverwalk downtown, and parallel-park her port side to the south bank between the trawler and the yacht already there: about two lengths between them. The ebb builds to 0.8 kn down the river against you; no wake all the way. The docks lie below the river\'s bridges; go on past them and SE 3rd Avenue is the first, a bascule 16 ft above high water: too low for her down, so call it on VHF 9 (BRIDGES) and wait for it to open.',
  ship: 'my50', berthName: 'New River · Riverwalk, port side to',
  pose: (sp: typeof MY50) => ftlPose.river(sp),
  start: at([1205, 300], 300, 3), windKn: 8, windFrom: 120, gusts: true, currentKn: 0.8, currentSet: 100,
  mooringSide: -1 as const, zoom: 9,
  traffic: ftlMoored({ river: true }),
};
export const FTL_MARINABAY = {
  ...ftl,
  id: 'ftl-marinabay', name: 'Marina Bay Marina · 90 ft side-to between the piers',
  brief: 'Real chart: NOAA ENC. Marina Bay, up the South Fork of the New River: a walled basin open to the river, rows of fixed piers either side of a 45 m fairway, finger slips along most of them. Turn the 90 ft yacht in off the river, come down the fairway and swing her into the slip between the second and third piers on the east side, starboard side to the third, 0.4 m off. The slip is 64 m across and the pier 49 m long: room enough, if she turns where she should. 10 ft (3 m) at the docks (marinas.com). A 10 kn south-easterly across the basin.',
  ship: 'my90', berthName: 'Marina Bay · east row, starboard side to',
  pose: (sp: typeof MY90) => ftlPose.marinaBay(sp),
  start: at([-1080, -4060], 210, 2), windKn: 10, windFrom: 130, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 8,
  traffic: ftlMoored({ marinaBay: true }),
};
export const FTL_MBSLIP = {
  ...ftl,
  id: 'ftl-marinabay-slip', name: 'Marina Bay Marina · back into a finger slip',
  brief: 'Real chart: NOAA ENC. Marina Bay, up the South Fork of the New River. Come down the fairway, turn west between the third and fourth piers of the west row and back the 50 ft yacht into the empty slip on the third pier\'s north face, between fixed fingers 33 ft (10 m) long, 22 ft (6.8 m) apart, a 40-footer either side. About 20 m between the slips\' boats and the next pier: turn her on the engines in little more than her own length. Stern lines to the pier, springs to the fingers. A 10 kn south-easterly across the basin. 10 ft (3 m) at the docks.',
  ship: 'my50', berthName: 'Marina Bay · west row, finger slip, stern-in', linesBoth: true,
  pose: (sp: typeof MY50) => ftlPose.mbSlip(sp),
  start: at([-1080, -4060], 210, 2), windKn: 10, windFrom: 130, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: 1 as const, zoom: 9,
  traffic: ftlMoored({ mbSlip: FTL_TARGET.mbSlip }),
};
export const FTL_CANAL = {
  ...ftl,
  id: 'ftl-canals', name: 'Las Olas Isles · into a canal to a seawall',
  brief: 'Real chart: NOAA ENC. The residential canals off the Intracoastal: 27 m between the seawalls, boats lying at the owners\' docks on both sides, 7 ft (2.1 m) of water. Turn the 50 ft yacht in off the waterway, down the second canal north of the New River, and lay her port side to the south seawall in the gap 250 m in. No room to turn round in here: line her up before you go in.',
  ship: 'my50', berthName: 'Las Olas Isles · canal seawall, port side to',
  pose: (sp: typeof MY50) => ftlPose.canal(sp),
  start: at([1870, 2080], 270, 2), windKn: 10, windFrom: 30, gusts: true, currentKn: 0, currentSet: 0,
  mooringSide: -1 as const, zoom: 10,
  traffic: ftlMoored({ canal: true }),
};
export const FTL_PRACTICE = {
  ...ftl,
  id: 'ftl-practice', name: 'Fort Lauderdale · free practice',
  brief: 'Real chart: NOAA ENC. Port Everglades, the Intracoastal Waterway from Bahia Mar to the Las Olas canals, and the New River up through downtown to the South Fork and Marina Bay. Choose the yacht, the wind and the berth (Menu → Settings → Realism and assists).',
  ship: 'my50',
  start: { ...ICW_N, kn: 0 }, windKn: 10, windFrom: 110, gusts: true, currentKn: 0.4, currentSet: 190,
  mooringSide: -1 as const, zoom: 8,
  traffic: ftlMoored({}),
};

// the Florida runs: say what the water does
for (const s of [MBM_BOWIN, MBM_STERNIN, MBM_THEAD, MBM_PRACTICE, DK_PILE, DK_SHIFT, DK_PRACTICE, FTL_WHARF, FTL_BASIN, FTL_NEWRIVER, FTL_MARINABAY, FTL_MBSLIP, FTL_CANAL, FTL_PRACTICE])
  s.brief += ' High water at the start (depths on the chart are below MLLW, 2.4 ft range): the tide falls through the run, about 2 in (0.05 m) in the first hour, and the ebb builds from slack. Menu → Settings → Realism and assists → Tide now puts her on the ebb, at low water or on the flood.';
export const MARINA_SCENARIOS = [ACI_STERNTO, ACI_BOWTO, ACI_PIER, ACI_PRACTICE, MBM_BOWIN, MBM_STERNIN, MBM_THEAD, MBM_PRACTICE, DK_PILE, DK_SHIFT, DK_PRACTICE, FTL_WHARF, FTL_BASIN, FTL_NEWRIVER, FTL_MARINABAY, FTL_MBSLIP, FTL_CANAL, FTL_PRACTICE];
