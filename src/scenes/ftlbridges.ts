// Fort Lauderdale's bridges: where the spans lie, from the NOAA cell's bridge areas (BRIDGE); the kind, the
// clearance with the span down and the opening rules, from the published bridge regulations and the Coast Pilot
// (rounded to the foot; the cell carries the vertical clearance of the fixed bridges only). Clearances are above
// mean high water. A simulator's reading of them, not for navigation.
import type { Pt } from '../physics/contact';
import { spanPoly, type BridgeDef } from '../physics/bridges';
import { FLORIDA_HW } from '../physics/levels';

const ft = (x: number) => Math.round(x * 0.3048 * 10) / 10;
const mhw = FLORIDA_HW;
const movable = (d: Omit<BridgeDef, 'poly' | 'mhw'> & { a: Pt; b: Pt; width: number }): BridgeDef => ({ ...d, mhw, poly: spanPoly(d.a, d.b, d.width) });
const fixed = (id: string, name: string, clr: number, poly: Pt[]): BridgeDef => ({ id, name, kind: 'fixed', clr, mhw, poly });

const CANAL_BRIDGES: [number, Pt[]][] = [
  [4.2, [[-2622, 1866], [-2611, 1872], [-2605, 1863], [-2616, 1857]]],
  [2.4, [[926, 306], [937, 308], [944, 281], [932, 280]]],
  [2.1, [[-242, 1682], [-242, 1692], [-204, 1689], [-204, 1680]]],
  [2.4, [[717, 14], [728, 17], [729, 48], [718, 43]]],
  [1.5, [[1064, 307], [1058, 331], [1068, 336], [1074, 310]]],
  [2.1, [[-508, 2101], [-486, 2108], [-482, 2096], [-505, 2089]]],
  [2.4, [[-454, 1736], [-476, 1753], [-471, 1795], [-452, 1776]]],
  [2.1, [[721, 228], [734, 235], [726, 263], [716, 258]]],
];
const ON_SIGNAL = 'Opens on signal (weekday rush hours excepted); call the tender on VHF 9.';
export const FTL_BRIDGES: BridgeDef[] = [
  // the New River, up from the Intracoastal
  movable({ id: 'nr-3rd', name: 'SE 3rd Avenue bridge', kind: 'bascule', a: [1366, -1034.5], b: [1320, -1033.5], width: 19, clr: ft(16), moveSec: 60, callSec: 45, vhf: 'VHF 9', rule: ON_SIGNAL }),
  movable({ id: 'nr-andrews', name: 'Andrews Avenue bridge', kind: 'bascule', a: [1464, -1336], b: [1426, -1335], width: 19, clr: ft(21), moveSec: 60, callSec: 45, vhf: 'VHF 9', rule: ON_SIGNAL }),
  movable({ id: 'nr-fec', name: 'FEC Railway bridge', kind: 'bascule', a: [1533, -1541], b: [1474, -1540], width: 7.5, clr: ft(4), moveSec: 90,
    trains: { first: 900, every: 2400, down: 360 }, rule: 'Left open. Lowered for trains: eight blasts of the horn and the lights to red, down until the train has passed, then raised again.' }),
  movable({ id: 'nr-marshall', name: 'William H. Marshall (SW 7th Avenue) bridge', kind: 'bascule', a: [1398, -1902], b: [1355, -1850], width: 20, clr: ft(20), moveSec: 60, callSec: 45, vhf: 'VHF 9', rule: ON_SIGNAL }),
  // the North Fork: an old hand-worked swing span, the tender called out to it
  movable({ id: 'nf-11th', name: 'SW 11th Avenue swing bridge', kind: 'swing', a: [1171, -2591], b: [1221, -2599], width: 9, clr: ft(4), moveSec: 90, callSec: 180, vhf: 'VHF 9',
    rule: 'A swing span, opened on request: the tender has to be called out to it, a few minutes before it starts to turn.' }),
  // the South Fork: the lifting span over the channel, its fixed approach east of it
  movable({ id: 'sf-davie', name: 'Davie Boulevard bridge', kind: 'bascule', a: [244, -2919], b: [243.5, -2947], width: 18, clr: ft(21), moveSec: 60, callSec: 45, vhf: 'VHF 9', rule: ON_SIGNAL }),
  fixed('sf-davie-e', 'Davie Boulevard bridge (fixed span)', ft(21), [[234.8, -2919.9], [236.4, -2851.7], [249.9, -2844.9], [254.4, -2845.5], [252.7, -2920.8]]),
  fixed('sf-i95', 'Interstate I-95 bridge', 16.7, [[-1004, -3850], [-1004, -3838], [-782, -3843], [-787, -3858], [-800, -3874], [-835, -3900], [-878, -3926], [-920, -3940], [-991, -3938], [-993, -3910], [-1003, -3865]]),
  // the Intracoastal: Las Olas Boulevard, a double-leaf bascule on a schedule, its fixed approaches either side
  movable({ id: 'icw-lasolas', name: 'East Las Olas Boulevard bridge', kind: 'bascule', a: [1641, 2076], b: [1632, 2120], width: 18, clr: ft(31), moveSec: 75, callSec: 30, vhf: 'VHF 9',
    schedule: { at: 900, every: 1800 }, rule: 'Opens on the quarter and three-quarter hour only (the run starts on the hour); call the tender on VHF 9 to be expected.' }),
  fixed('icw-lasolas-w', 'East Las Olas Boulevard bridge (west approach)', ft(31), [[1655.2, 1960], [1659.4, 1959.1], [1673.2, 1962.2], [1650.4, 2077.9], [1632.1, 2074.1]]),
  fixed('icw-lasolas-e', 'East Las Olas Boulevard bridge (east approach)', ft(31), [[1623.2, 2117.8], [1612, 2174.3], [1620.8, 2174.3], [1630.4, 2177.5], [1641.3, 2121.4]]),
  // fixed bridges over the residential canals, their clearance as charted
  ...CANAL_BRIDGES.map(([clr, poly], k) => ({ ...fixed(`canal-${k + 1}`, `Canal bridge, ${clr.toFixed(1)} m`, clr, poly), side: true })),
];
