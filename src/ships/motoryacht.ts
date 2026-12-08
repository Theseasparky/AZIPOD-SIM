// Small twin-screw motor yachts for marina work: 50 ft and 90 ft flybridge types. Particulars typical of
// production yachts of these sizes (not one boat's data). Shaft drive through reversing gearboxes: a
// single lever per engine, NEUTRAL in the middle, clutch in at idle, throttle beyond. Bow and stern
// tunnel thrusters. Hull forces from Clarke's regression at manoeuvring speed; planing is not modelled,
// so the top speed is the displacement-mode speed the sim reaches, not the brochure figure.
// Origin at the CG (positions from midship minus xg).
import { DEG } from '../physics/consts';
import type { ShipSpec } from '../physics/ship';
import { POD_DEFAULTS, rudder, shaftUnit } from './base';

/** Shift/throttle: the lever's rpm steps are not used (the lever is continuous), kept for the sheet. */
const SHIFT = { ahead: [0.27, 0.45, 0.65, 0.85, 1], astern: [0.27, 0.45, 0.65, 0.85, 1] };

/** 50 ft flybridge motor yacht, 15.4 m: two 530 kW diesels on shafts, bow and stern thrusters (on/off). */
const M50_L = 13.2, M50_XG = -0.4;
export const MY50: ShipSpec = {
  ...POD_DEFAULTS,
  id: 'my50', name: 'Motor yacht 50 ft · twin shaft', type: 'yacht', station: 'yacht', load: 'half load, 25 t',
  note: 'Typical 50 ft (15.4 m) flybridge motor yacht: two 530 kW diesels through 2:1 reversing gearboxes on shafts, outward-turning propellers, twin spade rudders, 1 kN electric bow and stern tunnel thrusters (on/off). Idle in gear gives about 5 kn; prop walk astern is strong for her size. Hull forces from Clarke\'s regression at manoeuvring speed; planing is not modelled.',
  airDraft: 5.3, LOA: 15.4, vmaxKn: 22.7,
  L: M50_L, B: 4.6, T: 1.25, hullT: 0.95, Cb: 0.42, xg: M50_XG,
  pods: (['PORT', 'STBD'] as const).map((side, k) => shaftUnit(side, k ? 1.05 : -1.05, {
    D: 0.71, k0: 0.5, k1: -0.4, k2: -0.1, KQ0: 0.075, asternFrac: 0.62,
    tP: 0.08, wP0: 0.05, xP: -0.3 * M50_L - M50_XG, hand: k ? 1 : -1, kTTah: 0.02, kTTas: 0.09,
  }, { type: 'geared', P: 530e3, n: 1150 / 60, nMin: 0.26, loadTime: 6, I: 6, clutch: true },
  rudder({ A: 0.36, H: 0.62, xR: -0.42 * M50_L - M50_XG, max: 35 * DEG, rate: 8 * DEG }), SHIFT)),
  bowThruster: { x: 0.43 * M50_L - M50_XG, Tmax: 1.0e3, P: 6e3, onOff: true },
  sternThruster: { x: -0.5 * M50_L - M50_XG, Tmax: 0.8e3, P: 5e3, onOff: true },
  windage: { AF: 17, AL: 52, cx: 0.75, cy: 0.9, cn: 0.09, xw: 0.6 },
  wake: 0.05, tded: 0.08, Vzero: 8, Cd: 0.9, formFactor: 1.15,
  btRpmTime: 1, powerAvail: 1.2e6, bridgeX: 0.6,
  look: {
    freeboard: 1.6, bridgeH: 3.7, bridgeLen: 2, wingOut: 0,
    decks: [{ x0: -3.2, x1: 3.6, h: 2.9, inset: 0.2 }, { x0: -1.8, x1: 2.4, h: 3.7, inset: 0.4 }],
    funnel: { x: -0.4, h: 4.6, w: 0.3, l: 0.5 },
    hull: '#f6f7f5', topsides: '#f6f7f5', super: '#f6f7f5', glass: '#1b232d', accent: '#2a3d55',
  },
};

/** 90 ft flybridge motor yacht, 27.4 m: two 1.4 MW diesels on shafts, hydraulic bow and stern thrusters (proportional). */
const M90_L = 23.5, M90_XG = -0.8;
export const MY90: ShipSpec = {
  ...POD_DEFAULTS,
  id: 'my90', name: 'Motor yacht 90 ft · twin shaft', type: 'yacht', station: 'yacht', load: 'half load, 115 t',
  note: 'Typical 90 ft (27.4 m) flybridge motor yacht: two 1.4 MW diesels through 2.5:1 reversing gearboxes on shafts, outward-turning propellers, twin spade rudders, proportional hydraulic bow (3 kN) and stern (2.4 kN) tunnel thrusters. Idle in gear gives about 6 kn. Hull forces from Clarke\'s regression at manoeuvring speed; planing is not modelled.',
  airDraft: 7.6, LOA: 27.4, vmaxKn: 29,
  L: M90_L, B: 6.6, T: 1.9, hullT: 1.6, Cb: 0.45, xg: M90_XG,
  pods: (['PORT', 'STBD'] as const).map((side, k) => shaftUnit(side, k ? 1.55 : -1.55, {
    D: 1.12, k0: 0.5, k1: -0.4, k2: -0.1, KQ0: 0.075, asternFrac: 0.62,
    tP: 0.08, wP0: 0.06, xP: -0.32 * M90_L - M90_XG, hand: k ? 1 : -1, kTTah: 0.02, kTTas: 0.08,
  }, { type: 'geared', P: 1.4e6, n: 980 / 60, nMin: 0.22, loadTime: 9, I: 40, clutch: true },
  rudder({ A: 0.85, H: 0.95, xR: -0.43 * M90_L - M90_XG, max: 35 * DEG, rate: 7 * DEG }), SHIFT)),
  bowThruster: { x: 0.44 * M90_L - M90_XG, Tmax: 3.0e3, P: 25e3 },
  sternThruster: { x: -0.5 * M90_L - M90_XG, Tmax: 2.4e3, P: 20e3 },
  windage: { AF: 40, AL: 140, cx: 0.75, cy: 0.9, cn: 0.09, xw: 1 },
  wake: 0.06, tded: 0.08, Vzero: 9, Cd: 0.9, formFactor: 1.15,
  btRpmTime: 2, powerAvail: 3e6, bridgeX: 2.5,
  look: {
    freeboard: 2.2, bridgeH: 5.6, bridgeLen: 3, wingOut: 0,
    decks: [{ x0: -7, x1: 6.5, h: 4.4, inset: 0.3 }, { x0: -4, x1: 4.5, h: 5.6, inset: 0.6 }],
    funnel: { x: -1, h: 7, w: 0.4, l: 0.7 },
    hull: '#1d2a3a', topsides: '#1d2a3a', super: '#f4f5f2', glass: '#141c26', accent: '#b89b5e',
  },
};

/** 40 ft flybridge motor yacht, 12.2 m: two 320 kW diesels on shafts, bow and stern thrusters (on/off). */
const M40_L = 10.6, M40_XG = -0.3;
export const MY40: ShipSpec = {
  ...POD_DEFAULTS,
  id: 'my40', name: 'Motor yacht 40 ft · twin shaft', type: 'yacht', station: 'yacht', load: 'half load, 13 t',
  note: 'Typical 40 ft (12.2 m) flybridge motor yacht: two 320 kW diesels through reversing gearboxes on shafts, outward-turning propellers, twin spade rudders, small electric bow and stern thrusters (on/off). Hull forces from Clarke\'s regression at manoeuvring speed; planing is not modelled.',
  airDraft: 4.3, LOA: 12.2, vmaxKn: 20.8,
  L: M40_L, B: 4.0, T: 1.05, hullT: 0.8, Cb: 0.42, xg: M40_XG,
  pods: (['PORT', 'STBD'] as const).map((side, k) => shaftUnit(side, k ? 0.9 : -0.9, {
    D: 0.58, k0: 0.5, k1: -0.4, k2: -0.1, KQ0: 0.075, asternFrac: 0.62,
    tP: 0.08, wP0: 0.05, xP: -0.3 * M40_L - M40_XG, hand: k ? 1 : -1, kTTah: 0.02, kTTas: 0.09,
  }, { type: 'geared', P: 320e3, n: 1300 / 60, nMin: 0.25, loadTime: 5, I: 3, clutch: true },
  rudder({ A: 0.24, H: 0.5, xR: -0.42 * M40_L - M40_XG, max: 35 * DEG, rate: 8 * DEG }), SHIFT)),
  bowThruster: { x: 0.43 * M40_L - M40_XG, Tmax: 0.75e3, P: 4.5e3, onOff: true },
  sternThruster: { x: -0.5 * M40_L - M40_XG, Tmax: 0.6e3, P: 4e3, onOff: true },
  windage: { AF: 12, AL: 36, cx: 0.75, cy: 0.9, cn: 0.09, xw: 0.4 },
  wake: 0.05, tded: 0.08, Vzero: 7, Cd: 0.9, formFactor: 1.15,
  btRpmTime: 1, powerAvail: 0.7e6, bridgeX: 0.4,
  look: {
    freeboard: 1.4, bridgeH: 3.3, bridgeLen: 1.8, wingOut: 0,
    decks: [{ x0: -2.6, x1: 2.8, h: 2.6, inset: 0.2 }, { x0: -1.4, x1: 1.8, h: 3.3, inset: 0.35 }],
    funnel: { x: -0.3, h: 4.1, w: 0.25, l: 0.45 },
    hull: '#f6f7f5', topsides: '#f6f7f5', super: '#f6f7f5', glass: '#1b232d', accent: '#7a2a2a',
  },
};

/** Grand Banks 42 trawler, 12.8 m: a displacement cruiser on two small diesels; here as a moored neighbour in the US marinas. */
const GB_L = 11.6, GB_XG = -0.2;
export const GB42: ShipSpec = {
  ...MY40,
  id: 'gb42', name: 'Trawler 42 ft · twin shaft', load: 'half load, 16 t',
  note: 'Typical 42 ft (12.8 m) displacement trawler yacht (Grand Banks 42 type): two 135 kW diesels on shafts, a full keel, a bow thruster. Used as a moored neighbour; hull forces from Clarke\'s regression.',
  airDraft: 4.9, LOA: 12.8, vmaxKn: 9,
  L: GB_L, B: 4.4, T: 1.3, hullT: 1.2, Cb: 0.5, xg: GB_XG,
  pods: (['PORT', 'STBD'] as const).map((side, k) => shaftUnit(side, k ? 0.8 : -0.8, {
    D: 0.66, k0: 0.5, k1: -0.4, k2: -0.1, KQ0: 0.075, asternFrac: 0.62,
    tP: 0.1, wP0: 0.12, xP: -0.32 * GB_L - GB_XG, hand: k ? 1 : -1, kTTah: 0.02, kTTas: 0.09,
  }, { type: 'geared', P: 135e3, n: 2600 / 60 / 2.5, nMin: 0.3, loadTime: 5, I: 2, clutch: true },
  rudder({ A: 0.3, H: 0.6, xR: -0.43 * GB_L - GB_XG, max: 35 * DEG, rate: 8 * DEG }), SHIFT)),
  sternThruster: undefined,
  look: { ...MY40.look, freeboard: 1.6, hull: '#f2f0ea', topsides: '#f2f0ea', accent: '#1d3557' },
};
