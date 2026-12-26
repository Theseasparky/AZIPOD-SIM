// Ship particulars and derived hydrodynamic coefficients.
// Axes: body x forward, y starboard, z down; yaw r positive = bow to starboard.
// Hull derivatives from Clarke, Gedling & Hine (1983) regression, split into
// ideal-fluid (added-mass, handled by C_A incl. Munk moment) and viscous remainder (D).

import { depthFroude, depthFroudeRise } from './shallow';
import { RHO, NU_W, G, DEG } from './consts';
import { DEEP, crossFlowRegression, kijimaLinear, shallowFactors, type CrossFlow } from './hull/unified';
import { KVLCC2 } from '../ships/kvlcc2';
import { KCS, PANAMAX, KVLCC2_BALLAST } from '../ships/cargo';
import { TANKER_38K, TANKER_38K_BALLAST } from '../ships/tanker38k';
import { ROPAX, CRUISE_CONV, LNG, ULCV } from '../ships/twin';
import { ASD_TUG, VSP_TUG, ROTOR_TUG } from '../ships/tugs';
import { HSC_CAT } from '../ships/fast';
import { AHTS, PSV } from '../ships/offshore';
import { MY40, MY50, MY90, GB42 } from '../ships/motoryacht';
import { FRIGATE, ICEBREAKER, PANAMAX_ROTOR, EXPEDITION_YACHT, PUSH_CONVOY, SUPERYACHT } from '../ships/special';
export { RHO, RHO_AIR, NU_W, G, KN, DEG } from './consts';

export interface PodSpec {
  label: string;
  x: number; y: number;       // position rel. CG [m]
  Tb: number;                 // thrust ahead at 100 % rpm with no way on [N] (a pod's power may not allow it: podBollard)
  asternFrac: number;         // astern thrust at equal |rpm|, fraction of ahead
  strutArea: number;          // lateral area of strut + pod body [m^2]
  D: number;                  // propeller diameter [m]
  P: number;                  // rated shaft power [W]
  ratedKn?: number;           // pods: the ship's speed at which 100 % rpm takes rated power [kn] (default: service speed; Z-drives 0)
  // build tolerances: real units are never identical
  slewMul: number; thrustMul: number; alphaOffset: number;
  /** What this unit is (default: a pulling Azipod). Meaning of the unit state by kind:
   *  azipod / azimuth: alpha = azimuth, rpm = shaft speed (signed, fraction of max)
   *  shaft:            alpha = rudder angle (+ = rudder to starboard, turns the ship to starboard),
   *                    rpm = shaft speed (signed, fraction of MCR rpm), pitch = CPP pitch (signed)
   *  vsp:              alpha = thrust direction, rpm = blade eccentricity 0..1
   *  waterjet:         alpha = nozzle angle, rpm = impeller speed 0..1, bucket −1 (astern) .. 1 (up) */
  kind?: UnitKind;
  shaft?: ShaftSpec;          // kind 'shaft': propeller, engine and the rudder behind it
  azimuth?: AzimuthSpec;      // kind 'azimuth': Z-drive / azimuth thruster particulars
  vsp?: VspSpec;              // kind 'vsp'
  jet?: JetSpec;              // kind 'waterjet'
  dpForbid?: [number, number][]; // DP: thrust directions the allocator must not use (wash on another unit or the hull) [rad]
}
export type UnitKind = 'azipod' | 'azimuth' | 'shaft' | 'vsp' | 'waterjet';

/** A ship's own bridge control programme for a CPP: shaft speed (fraction of MCR rpm) and pitch for each order,
 *  dead slow → navigation full ahead and dead slow → emergency astern. With it the lever is the order, not the pitch. */
export interface CppProgram { ahead: [number, number][]; astern: [number, number][] }
/** Propeller on a shaft. Thrust K_T(J) = k0 + k1 J + k2 J² ahead (MMG standard method form). */
export interface PropellerSpec {
  D: number;                  // diameter [m]
  k0: number; k1: number; k2: number;
  KQ0: number;                // torque coefficient at J = 0
  asternFrac: number;         // astern K_T at J = 0, fraction of k0
  tP: number;                 // thrust deduction
  wP0: number;                // wake fraction, straight ahead
  xP: number;                 // propeller x rel. CG [m]
  hand: 1 | -1;               // 1 = right-handed (clockwise seen from astern, turning ahead)
  kTTah: number;              // transverse thrust ahead, fraction of thrust (felt at low J only)
  kTTas: number;              // transverse thrust astern, fraction of thrust
  cpp?: { pitchTime: number; asternPitch: number; program?: CppProgram };   // controllable pitch: s for 0 → full, astern pitch limit
}
export type RudderType = 'conventional' | 'flap' | 'schilling';
/** Rudder behind a propeller, MMG standard method (Yasukawa & Yoshimura 2015) interaction model. */
export interface RudderSpec {
  type: RudderType;
  A: number; H: number;       // movable area [m²], span [m]
  xR: number;                 // x rel. CG [m]
  fa: number;                 // normal-force gradient f_α (per rad)
  max: number;                // hard over [rad]
  rate: number;               // steering gear rate, one pump unit [rad/s]
  tR: number; aH: number; xH: number;   // steering resistance deduction, hull force increase, its x rel. CG [m]
  gammaP: number; gammaM: number;       // flow straightening for β_R > 0 / < 0
  lR: number;                 // effective x of the rudder for flow straightening, ÷ Lpp
  eps: number; kappa: number; // wake ratio rudder/propeller, slipstream constant
  /** Flanking rudders ahead of the propeller (pushboats): area, x rel. CG, hard over. Work in the astern slipstream. */
  flank?: { A: number; xF: number; max: number };
}
/** Engine driving a shaft. */
export interface EngineSpec {
  type: 'direct2s' | 'geared' | 'electric' | 'turbine';
  P: number;                  // MCR power [W]
  n: number;                  // MCR shaft speed [rps]
  nMin: number;               // minimum stable running speed, fraction of n (dead slow)
  barred?: [number, number];  // barred speed range, fractions of n
  loadTime: number;           // s from dead slow to MCR (load programme)
  /** Direct-reversing: time to reverse the camshaft (fuel pumps and starting-air distributor) before a
   *  start the other way [s]; default 20. */
  reverseTime?: number;
  I: number;                  // shaft line + engine rotating inertia incl. entrained water [kg m²]
  air?: AirStart;             // direct-reversing engines start (and reverse) on compressed air
  clutch?: boolean;           // geared: clutch in / out instead of reversing
}
export interface AirStart {
  pMax: number; pMin: number; // receiver pressure full / below which a start fails [bar]
  dpAhead: number;            // pressure used per start ahead [bar]
  dpAstern: number;           // …astern (bigger: the propeller fights it while the ship has way)
  refill: number;             // compressor [bar/min]
  firing: number;             // shaft speed at which fuel is admitted, fraction of n
  torque: number;             // air-motor torque, fraction of MCR torque
  maxT: number;               // longest air kick before giving up [s]
}
export interface ShaftSpec {
  prop: PropellerSpec;
  engine: EngineSpec;
  rudder?: RudderSpec;
  /** Telegraph: shaft speed (fraction of MCR rpm) per order, from dead slow up. */
  telegraph: { ahead: number[]; astern: number[] };
}
export interface AzimuthSpec { nozzle: boolean; pusher: boolean; rpmTime: number; slew: number }
export interface VspSpec { R: number; rpmTime: number; respT: number }
/** Waterjet: nozzle deflection limit, nozzle area, s from midships to hard over, s for the bucket's full travel,
 *  impeller idle speed (fraction), s from idle to full rpm (load programme). */
export interface JetSpec { nozzleMax: number; Anoz: number; respT: number; bucketTime: number; idle: number; rpmTime: number }

/** Which control station the bridge shows for this ship. */
export type StationKind = 'azipod' | 'telegraph' | 'cpp' | 'asd' | 'vsp' | 'waterjet' | 'dp' | 'yacht';

export interface ShipSpec {
  name: string;
  L: number; B: number; T: number; Cb: number; xg: number;
  pods: PodSpec[];
  /** onOff: a small electric tunnel thruster with a contactor (full thrust or none), not proportional. */
  bowThruster: { x: number; Tmax: number; P: number; onOff?: boolean };
  windage: { AF: number; AL: number; cx: number; cy: number; cn: number; xw: number };
  wake: number;               // Taylor wake fraction at pods
  tded: number;               // thrust deduction
  Vzero: number;              // advance speed where full-rpm thrust vanishes [m/s]
  Cd: number;                 // deep-water cross-flow drag coefficient (Hoerner, B/2T≈1.9)
  formFactor: number;         // (1+k)
  podSlew: number;            // azimuth slew rate [rad/s]
  podRpmTime: number;         // 0 → 100 % rpm [s]; full ahead → full astern takes 2×
  asternMax: number;          // astern rpm limit, fraction of ahead max
  revInterlock: number;       // reverse order held off above this |rpm| fraction…
  revDelay?: number;          // …for this long, and then the rpm is taken off [s] (default REV_DELAY)
  btRpmTime: number;          // bow thruster 0 → 100 % [s]
  btFloor?: number;           // tunnel thrusters: share of the push left at speed (default BT_FLOOR)…
  btU0?: number;              // …the speed scale it falls away with [m/s] (default BT_U0)…
  btIneffKn?: number;         // …and the speed above which the readout says INEFFECTIVE [kn] (default BT_INEFF_KN)
  powerAvail: number;         // electrical power available for propulsion + thrusters [W]
  rpmKept?: boolean;          // model tests: the motors keep the ordered rpm whatever the load
  bridgeX: number;            // GNSS antenna / conning position, x rel. CG [m]
  ramK: number;               // propeller cross-flow momentum recovery (calibrated on 277 m stopping tests)
  id: string;
  vmaxKn: number;             // steady speed at 100 % rpm, deep water (from trials)
  LOA: number;                // length overall [m] (L is between perpendiculars)
  look: ShipLook;             // 3D appearance
  airDraft?: number;          // highest point above the waterline (mast, arch, antennas) [m]; else from her look
  note?: string;              // provenance shown in the app
  sternThruster?: { x: number; Tmax: number; P: number; onOff?: boolean };
  station?: StationKind;      // default 'azipod'
  mmg?: MmgHull;              // published MMG hull derivatives (replace Clarke at manoeuvring speeds)
  /** The unified hull model (Yoshimura et al. 2009) and where its coefficients come from; ships without it
   *  keep the Clarke + cross-flow strip model. */
  hull?: HullModelSpec;
  type?: string;              // ship type for the fleet picker (cruise, tanker, container…)
  hullForm?: 'ship' | 'tug' | 'cat' | 'barge';
  /** Catamaran demi-hulls: beam and block coefficient of one hull, centreline offset of each hull [m]. */
  demi?: { B: number; Cb: number; y: number };
  /** Roll for heel and girting: metacentric height, CG height above keel, roll radius of gyration,
   *  height of the windage centroid above the waterline, angle of vanishing stability. */
  roll?: { GM: number; KG: number; kxx: number; zWind: number; vanish: number };
  /** Lifting skeg or fin: x rel. origin, lateral area [m²]. hullTurn: share of the hull's own lift damping in yaw
   *  that is left when the fin is the trailing edge that lift needs (Voith tractor); 1 where it is left out. */
  skeg?: { x: number; A: number; hullTurn?: number };
  towPoints?: { name: string; x: number; h: number }[];   // tug towing points: x on the centreline, height above WL
  load?: string;              // load case shown with the particulars
  cwMul?: number;             // residuary resistance factor for hulls fuller and shorter than the simple wave term assumes (default 1)
  /** Flettner rotor sails: position, diameter, height, height of their centre above the waterline, top surface speed ωR [m/s]. */
  rotors?: { x: number; y: number; D: number; H: number; zc: number; vMax: number }[];
  /** Icebreaking bow for Lindqvist's level-ice resistance: stem angle φ, waterline entrance half-angle α [rad]. */
  iceBow?: { phi: number; alpha: number };
  /** Draught of the hull itself, when propulsors or fins reach deeper (Voith tractor: flat hull, the
   *  propellers, guard plate and fin below it). Mass and hull derivatives use it; depth and grounding use T. */
  hullT?: number;
}

/** How a ship's hull forces are modelled, and how good the data behind them is. */
export interface HullModelSpec {
  model: 'unified';
  /** captive: published captive-test coefficients for this hull; scaled: taken from a near-sister hull;
   *  empirical: published regression formulas from the main dimensions. */
  class: 'captive' | 'scaled' | 'empirical';
  /** Cross-flow coefficients measured on this or a sister hull; default: the Yoshimura (2009) regressions. */
  cross?: CrossFlow;
  /** Shallow-water factors: the published set of Taimuri et al. (2020) (default; checked on VLCC, container and
   *  frigate hulls, Cb·B/T about 2–3.5), or the older power laws for hulls far outside that range (barges). */
  shallow?: 'published' | 'power-law';
  source: string;
}

/** MMG standard-method hull: non-dimensional derivatives about midship, ÷ ½ρ L d U² (forces), ÷ ½ρ L² d U² (moment). */
export interface MmgHull {
  xG: number;                 // CG ahead of midship [m]
  /** Added masses ÷ ½ρL²d, ½ρL²d, ½ρL⁴d; left out where the source's are not trusted (the Clarke values stay). */
  mx?: number; my?: number; Jz?: number;
  /** Length the coefficients are made non-dimensional with, where it is not Lpp (pusher–barge systems: overall length). */
  Lref?: number;
  /** Where the tests reached, as fade-out windows [from, to] in forward speed u [m/s], |v′| = |sin β| and |r′|;
   *  outside them the low-speed model takes over (default: u 0.6–1.8, |v′| 0.55–0.85, |r′| 0.9–1.4). */
  range?: { u?: [number, number]; v?: [number, number]; r?: [number, number] };
  /** Bare-hull resistance ÷ ½ρLdU²; left out where the source gives none (the simulator's own resistance stays). */
  R0?: number; Xvv: number; Xvr: number; Xrr: number; Xvvvv: number;
  Yv: number; Yr: number; Yvvv: number; Yvvr: number; Yvrr: number; Yrrr: number;
  Nv: number; Nr: number; Nvvv: number; Nvvr: number; Nvrr: number; Nrrr: number;
  /** Quadratic |v|v and |r|r damping terms, for sources that fit those instead of the cubics (all default 0). */
  Yvav?: number; Yrar?: number; Nvav?: number; Nrar?: number;
  kzz?: number;               // yaw radius of gyration ÷ L (default 0.25)
  source: string;
}

/** What the 3D view needs to draw the ship (heights above the waterline, x rel. CG). */
export interface ShipLook {
  freeboard: number;          // main/mooring deck height above WL
  decks: { x0: number; x1: number; h: number; inset: number }[]; // superstructure tiers, top height
  bridgeH: number;            // bridge deck height above WL (eye = +1.7)
  bridgeLen: number;          // fore-aft depth of the bridge block
  wingOut: number;            // how far the wings reach past the hull side
  funnel: { x: number; h: number; w: number; l: number };
  hull: string; topsides: string; super: string; glass: string; accent: string;
  /** Livery for a detailed model that has no colours of its own: painted by where each surface sits
   *  (boot-top and bottom, hull sides, cargo deck and its piping, forecastle, accommodation). */
  paint?: {
    boot: string; hull: string; deck: string; fcle: string; house: string;
    bootH?: number;           // boot-top line above this waterline [m] (the summer mark, so it shows in ballast); default 0.6
    houseDeck?: string;       // the decks and roofs of the accommodation
    funnel?: string; funnelTop?: string;   // a funnel casing drawn on the house at look.funnel (models without one)
    lifeboat?: string;        // where the model's zone marks it (models.json)
  };
  /** Detailed mesh (tools/ship/stl_to_ship.py) used instead of the procedural blocks. */
  model?: { id: string; mast: [number, number]; stern: [number, number] };
}

// Fictional 130 m twin-Azipod expedition/ro-pax vessel.
// Azipod figures follow published practice: 7.5°/s azimuth, 60 s full reversal,
// astern rpm ≈ 150/180 of ahead, reversal blocked above ≈ 50/180 rpm (IMPA/TransNav).
/**
 * Roll data for ships whose stability is not published (no reference found for these three; estimates throughout).
 * GM: in proportion to beam from the one cruise-ship figure found, 1.45 m on Pacific Sun (MAIB report 14/2009), whose
 * 17.3 s roll period puts her beam at about 28 m by the IMO formula. Roll radius: the same formula, T = 2 C B / √GM with
 * C = 0.373 + 0.023 B/T − 0.043 L/100 (2008 IS Code, 2.3). KG: the hull form's estimated KM less GM. Wind: half the mean
 * height of the side area. Vanishing angle: set for a greatest righting arm near 32°, as the US Coast Guard found for
 * Crown Princess (NTSB/MAR-08/01).
 */
const passengerRoll = (L: number, B: number, T: number, KM: number, zWind: number) => {
  const GM = 1.45 / 28 * B;
  return { GM, KG: KM - GM, kxx: (0.373 + 0.023 * B / T - 0.043 * L / 100) * B / Math.sqrt(1.2), zWind, vanish: 53 * DEG };
};
export const BECANCOUR: ShipSpec = {
  id: 'becancour', LOA: 135, vmaxKn: 16.6,
  name: 'MV Bécancour',
  note: 'Fictional 130 m expedition / ro-pax ship.',
  L: 130, B: 21, T: 5.5, Cb: 0.62, xg: -1.5,
  pods: [
    { label: 'PORT', x: -56, y: -5.2, Tb: 400e3, asternFrac: 0.75, strutArea: 16, D: 3.8, P: 3.4e6, slewMul: 1, thrustMul: 1, alphaOffset: 0 },
    { label: 'STBD', x: -56, y: 5.2, Tb: 400e3, asternFrac: 0.75, strutArea: 16, D: 3.8, P: 3.4e6, slewMul: 1.05, thrustMul: 0.975, alphaOffset: 0.5 * DEG },
  ],
  bowThruster: { x: 56, Tmax: 2 * 140e3, P: 2 * 1.1e6 },
  windage: { AF: 380, AL: 2150, cx: 0.65, cy: 0.9, cn: 0.08, xw: 6 },
  wake: 0.12, tded: 0.1, Vzero: 15, Cd: 0.8, formFactor: 1.2,
  podSlew: 7.5 * DEG,
  podRpmTime: 30,
  asternMax: 0.83,
  revInterlock: 0.28,
  btRpmTime: 8,
  powerAvail: 7.6e6,
  bridgeX: 30,
  roll: passengerRoll(130, 21, 5.5, 9.7, 8),
  ramK: 0.85,
  look: {
    freeboard: 6.5, bridgeH: 18, bridgeLen: 8, wingOut: 1.2,
    decks: [{ x0: -48, x1: 30, h: 12, inset: 0.5 }, { x0: -38, x1: 30, h: 15.5, inset: 1 }, { x0: -20, x1: 34, h: 18, inset: 1.5 }],
    funnel: { x: -30, h: 25, w: 6, l: 9 },
    hull: '#1f2a33', topsides: '#e9ecee', super: '#f4f5f6', glass: '#2b3b48', accent: '#c9541a',
  },
};

/** Kim, Yoon, Kim & Son (2013), J. Soc. Nav. Archit. Korea 50(6):429–435, Table 4: captive tests (KRISO towing tank, 1:52)
 *  of a 243 × 36 × 8.3 m twin-pod cruise ship, drift to 20°, circular motion to r′ 1.0, pure yaw to r′ 2.2, at 8 kn.
 *  The paper non-dimensionalises with ½ρL²U² (and ½ρL³U²), the table values times L/T (4.673/0.160 = 29.2) give the MMG
 *  form used here. Its hull model has |v|v and |r|r damping instead of cubics. The cross-flow coefficients
 *  (C_D0 0.695, C_rY 1.134, C_rN 1.316) are the paper's own, from crabbing and still-turn tests. Applied to the
 *  278 m cruise ship's hull (L/B 6.6 and B/T 4.7 against 6.75 and 4.3) as a scaled model, not as measured on this ship.
 *  No resistance is tabulated: the simulator's stays. Added mass: Y′v̇ and N′ṙ; mass and X added mass stay Clarke's. */
const LADY_MMG: MmgHull = {
  xG: -4, my: 0.14428, Jz: 0.00371, kzz: 0.25,
  Xvv: -0.01592, Xvr: 0.09288, Xrr: 0.00318, Xvvvv: 0,
  Yv: -0.13905, Yr: 0.02699, Yvvv: 0, Yvvr: 0.07839, Yvrr: -0.10292, Yrrr: 0,
  Nv: -0.0896, Nr: -0.029, Nvvv: 0, Nvvr: -0.01393, Nvrr: 0.00686, Nrrr: 0,
  Yvav: -0.6758, Yrar: -0.04171, Nvav: -0.06785, Nrar: -0.03756,
  range: { u: [2, 4], v: [0.34, 0.55], r: [1, 1.6] },
  source: 'Kim et al. (2013) twin-pod cruise ship captive tests (Table 4)',
};

/**
 * Cruise ship of 278 m, modelled on the published particulars of a real one
 * (which: docs/PHYSICS_AUDIT.md, "Where the figures come from"): 278 m LOA, 38 m beam, 8.05 m draught, 110,000 GT, 2 × 16 MW ABB Azipod XO,
 * 4 Wärtsilä 46F gensets totalling 48 MW, 20 kn service / 22 kn max.
 * Not published, so assumed: Lpp, Cb, bow thrusters (3 × 3 MW), windage, slew rate, pod geometry.
 */
export const LADY: ShipSpec = {
  id: 'lady', LOA: 278, vmaxKn: 22.4,
  name: 'Cruise ship 278 m · twin Azipod',
  note: 'Modelled on the published particulars of a 278 m Azipod cruise ship (278 m, 38 m beam, 8.05 m draught, 2 × 16 MW Azipods). Bow thrusters, hull form and windage are estimates; this is not the real ship\'s manoeuvring data.',
  L: 250, B: 38, T: 8.05, Cb: 0.68, xg: 0,       // body origin at midship, the CG 4 m aft of it
  mmg: LADY_MMG,
  hull: { model: 'unified', class: 'scaled', cross: { CD: 0.69537, CrY: 1.13405, CrN: 1.3155, source: 'Kim et al. (2013) crabbing and still-turn tests' }, source: 'Kim et al. (2013) twin-pod cruise ship captive tests, scaled to this hull' },
  pods: [
    { label: 'PORT', x: -117, y: -9.5, Tb: 1.9e6, asternFrac: 0.75, strutArea: 55, D: 6.0, P: 16e6, slewMul: 1, thrustMul: 1, alphaOffset: 0 },
    { label: 'STBD', x: -117, y: 9.5, Tb: 1.9e6, asternFrac: 0.75, strutArea: 55, D: 6.0, P: 16e6, slewMul: 1.04, thrustMul: 0.98, alphaOffset: 0.4 * DEG },
  ],
  bowThruster: { x: 108, Tmax: 3 * 330e3, P: 3 * 3e6 },
  windage: { AF: 1650, AL: 10200, cx: 0.7, cy: 0.9, cn: 0.1, xw: 0 },
  wake: 0.1, tded: 0.1, Vzero: 20, Cd: 0.72, formFactor: 1.2,
  podSlew: 6 * DEG,
  podRpmTime: 30,
  asternMax: 0.83,
  revInterlock: 0.28,
  btRpmTime: 10,
  powerAvail: 38e6,
  bridgeX: 94,
  roll: passengerRoll(250, 38, 8.05, 19.2, 18.3),
  ramK: 0.85,
  look: {
    freeboard: 11, bridgeH: 36, bridgeLen: 10, wingOut: 1.5,
    decks: [
      // stepped forward face: tiers ahead of the wheelhouse stay well below the eye (36 m)
      { x0: -132, x1: 116, h: 20, inset: 0.2 }, { x0: -126, x1: 104, h: 27, inset: 0.6 }, { x0: -118, x1: 97, h: 33, inset: 1 },
      { x0: -112, x1: 92, h: 44, inset: 1.2 }, { x0: -90, x1: 86, h: 50, inset: 2.5 }, { x0: -40, x1: 60, h: 56, inset: 5 },
    ],
    funnel: { x: -70, h: 66, w: 10, l: 20 },
    hull: '#232c34', topsides: '#eef0f1', super: '#f6f7f8', glass: '#28394a', accent: '#b8202f',
  },
};

/**
 * Cruise ship of 293 m, modelled on the published particulars of a real one
 * (which: docs/PHYSICS_AUDIT.md, "Where the figures come from"): 292.5 m LOA, 260.6 m Lpp,
 * 32.2 m beam (38.8 m over the bridge wings), 7.8 m draught, 85,700 GT, 2 × 17.6 MW ABB Azipods,
 * 3 × 1.91 MW Brunvoll bow thrusters, 6 × Wärtsilä 9L46 (62.4 MW), 22 kn service.
 * Assumed: Cb, windage, slew rate; pod positions taken from the 3D model. 3D model: 1:300 hobby model (3D Warehouse, via iconic3dmodels).
 */
export const SPIRIT: ShipSpec = {
  id: 'spirit', LOA: 292.5, vmaxKn: 23.6,
  name: 'Cruise ship 293 m · twin Azipod',
  note: 'Modelled on the published particulars of a 293 m Azipod cruise ship (292.5 m, 32.2 m beam, 7.8 m draught, 2 × 17.6 MW Azipods, 3 × 1.91 MW bow thrusters). Hull form, windage and pod geometry are estimates; this is not the real ship\'s manoeuvring data.',
  L: 260.6, B: 32.2, T: 7.8, Cb: 0.66, xg: -4,
  pods: [
    { label: 'PORT', x: -125, y: -7.6, Tb: 2.03e6, asternFrac: 0.75, strutArea: 58, D: 6.2, P: 17.6e6, slewMul: 1, thrustMul: 1, alphaOffset: 0 },
    { label: 'STBD', x: -125, y: 7.6, Tb: 2.03e6, asternFrac: 0.75, strutArea: 58, D: 6.2, P: 17.6e6, slewMul: 1.04, thrustMul: 0.98, alphaOffset: 0.4 * DEG },
  ],
  bowThruster: { x: 128, Tmax: 3 * 210e3, P: 3 * 1.91e6 },
  windage: { AF: 1350, AL: 10500, cx: 0.7, cy: 0.9, cn: 0.1, xw: 4 },
  wake: 0.1, tded: 0.1, Vzero: 20.5, Cd: 0.72, formFactor: 1.2,
  podSlew: 6 * DEG,
  podRpmTime: 30,
  asternMax: 0.83,
  revInterlock: 0.28,
  btRpmTime: 10,
  powerAvail: 49e6,
  bridgeX: 118.7,
  roll: passengerRoll(260.6, 32.2, 7.8, 15.3, 17.9),
  ramK: 0.85,
  look: {
    freeboard: 7, bridgeH: 29, bridgeLen: 16.8, wingOut: 3.3,
    decks: [{ x0: -130, x1: 118, h: 20, inset: 0.3 }],
    funnel: { x: -40, h: 52, w: 10, l: 20 },
    hull: '#a3161c', topsides: '#f3f3f0', super: '#f3f3f0', glass: '#1d242c', accent: '#c8102e',
    model: { id: 'spirit', mast: [74.3, 45.9], stern: [-136, 12] },
  },
};

export const SHIPS: Record<string, ShipSpec> = { becancour: BECANCOUR, lady: LADY, spirit: SPIRIT, kvlcc2: KVLCC2, 'kvlcc2-ballast': KVLCC2_BALLAST, kcs: KCS, panamax: PANAMAX, ulcv: ULCV, lng: LNG, ropax: ROPAX, 'cruise-shaft': CRUISE_CONV, 'asd-tug': ASD_TUG, 'vsp-tug': VSP_TUG, 'rotor-tug': ROTOR_TUG, 'hsc-cat': HSC_CAT, psv: PSV, ahts: AHTS, icebreaker: ICEBREAKER, 'push-convoy': PUSH_CONVOY, frigate: FRIGATE, superyacht: SUPERYACHT, 'panamax-rotor': PANAMAX_ROTOR, 'expedition-yacht': EXPEDITION_YACHT, 'tanker-38k': TANKER_38K, 'tanker-38k-ballast': TANKER_38K_BALLAST, my40: MY40, my50: MY50, my90: MY90, gb42: GB42 };
/** Is this one of the fleet? For ids that come from outside: the page's address, saved settings (SHIPS['__proto__'] is not a ship). */
export const hasShip = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(SHIPS, id);
/** What three of them were called before; links already given out and choices already saved still say so. */
export const FORMER_IDS: Record<string, string> = { 'paspaley-pearl': 'expedition-yacht', 'cb-baltic': 'tanker-38k', 'cb-baltic-ballast': 'tanker-38k-ballast' };
/** The fleet's id for one that comes from outside, an old one included; undefined where there is no such ship. */
export const shipIdOf = (id: unknown): string | undefined => hasShip(id) ? id : typeof id === 'string' && Object.hasOwn(FORMER_IDS, id) ? FORMER_IDS[id] : undefined;
/** Small craft (the motor yachts under 40 m) lie in marinas: they are no design ship for a quay, a pier or a jetty. */
export const isSmallCraft = (s: ShipSpec) => s.type === 'yacht' && s.LOA < 40;
/** The fleet that commercial berths are fitted out for. */
export const berthFleet = () => Object.values(SHIPS).filter(s => !isSmallCraft(s));
/** The ship in use. A live binding: importers see the new ship after setShip(). */
export let SHIP: ShipSpec = BECANCOUR;
export function setShip(id: string) { SHIP = hasShip(id) ? SHIPS[id] : BECANCOUR; return SHIP; }

export interface Hydro {
  m: number; Iz: number; xg: number;
  Xud: number; Yvd: number; Yrd: number; Nvd: number; Nrd: number;
  M: number[]; Minv: number[];
  kYv: number; kYr: number; kNv: number; kNr: number;   // viscous lift, × speed
  Xlin: number; Ylin: number; Nlin: number;
  S: number; strips: { x: number; dx: number }[]; cfK: number;
  fsh: number; fam: number; hT: number; rShallow: number;
  catY: number;                // catamaran: offset of each demi-hull (yaw damping from their resistance)
  /** Unified hull (Yoshimura 2009): cross-flow yaw factors, and the x of midship rel. the reference point. */
  unified: boolean; CrY: number; CrN: number; xMid: number; Xvr: number;
  /** Published shallow-water multipliers (unified hulls; all 1 otherwise). */
  sh: import('./hull/unified').Shallow;
  prime: Record<string, number>;
}

export function inv3(a: number[]): number[] {
  const [a0, a1, a2, a3, a4, a5, a6, a7, a8] = a;
  const c0 = a4 * a8 - a5 * a7, c1 = a5 * a6 - a3 * a8, c2 = a3 * a7 - a4 * a6;
  const det = a0 * c0 + a1 * c1 + a2 * c2;
  return [
    c0 / det, (a2 * a7 - a1 * a8) / det, (a1 * a5 - a2 * a4) / det,
    c1 / det, (a0 * a8 - a2 * a6) / det, (a2 * a3 - a0 * a5) / det,
    c2 / det, (a1 * a6 - a0 * a7) / det, (a0 * a4 - a1 * a3) / det,
  ];
}

export function deriveHydro(s: ShipSpec, depth: number): Hydro {
  // the canoe body sets mass and hull derivatives; appendages below it (tractor-tug propellers, guard
  // plate and fin) add their own forces and only count for the navigational draught T
  const { L, B, Cb } = s, T = s.hullT ?? s.T;
  const m = RHO * Cb * L * B * T;
  const k = Math.PI * (T / L) ** 2;
  const BL = B / L, BT = B / T;

  // Shallow-water amplification (h/T → 1): lateral damping and added mass grow.
  const hT = isFinite(depth) ? depth / T : Infinity;
  const rr = isFinite(hT) ? Math.min(1 / hT, 0.92) : 0;
  const fsh = Math.pow(1 - rr, -0.65);
  const fam = Math.pow(1 - rr, -0.35);

  // Clarke added mass (prime, normalised by ½ρL³, ½ρL⁴, ½ρL⁵)
  let Yvd_p = -k * (1 + 0.16 * Cb * BT - 5.1 * BL ** 2);
  let Yrd_p = -k * (0.67 * BL - 0.0033 * BT ** 2);
  let Nvd_p = -k * (1.1 * BL - 0.041 * BT);
  let Nrd_p = -k * (1 / 12 + 0.017 * Cb * BT - 0.33 * BL);
  // Clarke total linear derivatives (prime, normalised by ½ρL²U, ½ρL³U, ½ρL³U, ½ρL⁴U)
  let Yv_p = -k * (1 + 0.4 * Cb * BT);
  let Yr_p = -k * (-0.5 + 2.2 * BL - 0.08 * BT);
  let Nv_p = -k * (0.5 + 2.4 * T / L);
  let Nr_p = -k * (0.25 + 0.039 * BT - 0.56 * BL);
  // Clarke's regression was fitted to ship hulls (L/B ≳ 4); on short beamy hulls (tugs) it returns
  // non-physical added masses. Fall back to strip theory there: sway ≈ −k, yaw ≈ −k/12.
  if (Yvd_p > -0.8 * k) Yvd_p = -k;
  if (Nrd_p > -0.03 * k) Nrd_p = -k / 12;
  if (BL > 0.3) {
    // tug-like hulls: no sway–yaw added-mass coupling for a hull this short and symmetric, and yaw
    // damping from low-aspect-ratio lifting-surface theory (N'_r ≈ −k/4) where the regression runs out
    Yrd_p = 0; Nvd_p = 0;
    Nr_p = Math.min(Nr_p, -k / 4);
  }
  let Iz = m * (0.25 * L) ** 2, xgDyn = s.xg, XudM = -0.05 * m;
  if (s.demi) {
    // catamaran: Clarke for one slender demi-hull, twice over (hulls far enough apart that their
    // sway interaction is small); half the mass sits out at each hull, which adds to the yaw inertia
    const d = s.demi, bl = d.B / L, bt = d.B / T, cb = d.Cb;
    Yvd_p = -2 * k * (1 + 0.16 * cb * bt - 5.1 * bl ** 2);
    Yrd_p = -2 * k * (0.67 * bl - 0.0033 * bt ** 2);
    Nvd_p = -2 * k * (1.1 * bl - 0.041 * bt);
    Nrd_p = -2 * k * (1 / 12 + 0.017 * cb * bt - 0.33 * bl);
    Yv_p = -2 * k * (1 + 0.4 * cb * bt);
    Yr_p = -2 * k * (-0.5 + 2.2 * bl - 0.08 * bt);
    Nv_p = -2 * k * (0.5 + 2.4 * T / L);
    Nr_p = -2 * k * (0.25 + 0.039 * bt - 0.56 * bl);
    Iz += 0.8 * m * d.y * d.y;
  }
  if (s.mmg) {
    // published captive-test values: MMG non-dimensionals (÷ ½ρLd·U², ½ρL²d) → Clarke primes (× d/L).
    // Body origin is midship; the CG sits xG ahead of it, as in the MMG equations of motion.
    const c = s.mmg, dL = T / L, rl = (c.Lref ?? L) / L;      // coefficients may be made non-dimensional with another length
    if (c.my !== undefined && c.Jz !== undefined) { Yvd_p = -c.my * dL; Yrd_p = 0; Nvd_p = 0; Nrd_p = -c.Jz * dL; }
    Yv_p = c.Yv * rl * dL; Yr_p = c.Yr * rl * rl * dL; Nv_p = c.Nv * rl * rl * dL; Nr_p = c.Nr * rl ** 3 * dL;
    xgDyn = c.xG;
    Iz = m * ((c.kzz ?? 0.25) * L) ** 2 + m * c.xG ** 2;
    if (c.mx !== undefined) XudM = -c.mx * 0.5 * RHO * L * L * T;
  }

  // Unified hull: linear derivatives from captive tests or Kijima's regression, shallow water from the
  // published factors (replacing the fsh/fam power laws), cross-flow drag from Yoshimura (2009).
  const uni = s.hull?.model === 'unified';
  const sh = uni ? shallowFactors(s, depth, s.hull!.shallow) : DEEP;
  let cross: CrossFlow | null = null, XvrP = 0;
  if (uni) {
    const dL = T / L;
    if (s.mmg) {
      // captive derivatives (already in Yv_p … Nr_p above), now with the published shallow-water factors
      Yv_p *= sh.Yv; Yr_p *= sh.Yr; Nv_p *= sh.Nv; Nr_p *= sh.Nr;
      XvrP = s.mmg.Xvr * 0.5 * RHO * (s.mmg.Lref ?? L) * T * (s.mmg.Lref ?? L);
    } else {
      const lin = kijimaLinear(s, -Yvd_p / dL);
      Yv_p = lin.Yv * sh.Yv * dL; Yr_p = lin.Yr * sh.Yr * dL; Nv_p = lin.Nv * sh.Nv * dL; Nr_p = lin.Nr * sh.Nr * dL;
      XvrP = lin.Xvr * 0.5 * RHO * L * T * L;
    }
    cross = s.hull!.cross ?? crossFlowRegression(s);
  }
  const famY = uni ? sh.gv : fam, famN = uni ? sh.gnr : fam;
  const q3 = 0.5 * RHO * L ** 3, q4 = q3 * L, q5 = q4 * L;
  const Xud = XudM;
  const Yvd = Yvd_p * q3 * famY;
  const Ycross = 0.5 * (Yrd_p + Nvd_p) * q4 * famY; // symmetric M
  const Nrd = Nrd_p * q5 * famN;
  const Xud_p = Xud / q3;
  const symX_p = 0.5 * (Yrd_p + Nvd_p);

  // Viscous remainder = Clarke total − ideal-fluid part already in C_A(ν_r)ν_r:
  //   C_A gives  Y_r = X_u̇·U,  N_v = (Y_v̇ − X_u̇)·U  (Munk),  N_r = Y_ṙ·U,  Y_v = 0
  const YvD = Yv_p;
  const YrD = Yr_p - Xud_p;
  const NvD = Nv_p - (Yvd_p - Xud_p);
  const NrD = Nr_p - symX_p;

  const q2 = 0.5 * RHO * L ** 2;
  const M = [
    m - Xud, 0, 0,
    0, m - Yvd, m * xgDyn - Ycross,
    0, m * xgDyn - Ycross, Iz - Nrd,
  ];

  const S = s.demi ? 2 * L * (1.7 * T + s.demi.Cb * s.demi.B) : L * (1.7 * T + Cb * B); // Mumford wetted surface
  const NS = 26, strips: { x: number; dx: number }[] = [];
  for (let i = 0; i < NS; i++) {
    const x = -L / 2 + (i + 0.5) * (L / NS) - s.xg;
    strips.push({ x, dx: L / NS });
  }

  return {
    m, Iz, xg: xgDyn, Xud, Yvd, Yrd: Ycross, Nvd: Ycross, Nrd,
    M, Minv: inv3(M),
    kYv: q2 * YvD * (uni ? 1 : fsh), kYr: q3 * YrD, kNv: q3 * NvD, kNr: q4 * NrD * (uni ? 1 : fsh) * (s.skeg?.hullTurn ?? 1),
    // Tiny residual linear damping (wave radiation / laminar creep). Kept an order of
    // magnitude below the quadratic terms at berthing speeds; surge term fades out above 1 m/s.
    Xlin: m / 4000, Ylin: (m - Yvd) / 3000, Nlin: (Iz - Nrd) / 3000,
    S, strips, cfK: cross ? 0.5 * RHO * T * cross.CD * sh.CD : 0.5 * RHO * T * s.Cd * fsh,
    fsh, fam, hT, rShallow: isFinite(hT) ? 1 + 0.6 / (hT * hT) : 1, catY: s.demi?.y ?? 0,
    unified: uni, CrY: cross?.CrY ?? 1, CrN: cross?.CrN ?? 1, xMid: -s.xg, Xvr: XvrP, sh,
    prime: { Yvd_p, Yrd_p, Nvd_p, Nrd_p, Yv_p, Yr_p, Nv_p, Nr_p, YvD, YrD, NvD, NrD, munk: Yvd_p - Xud_p },
  };
}

// ITTC-57 frictional + simple wave term; total resistance coefficient.
export function resistanceCt(s: ShipSpec, u: number, hT: number): number {
  const Re = Math.max(Math.abs(u) * s.L / NU_W, 2e6);
  const Cf = 0.075 / (Math.log10(Re) - 2) ** 2;
  const Fn = Math.abs(u) / Math.sqrt(G * s.L);
  // fast slender hulls (catamaran demi-hulls): residuary hump near Fn 0.5, easing off beyond it as
  // the hull rises out of its own wave system: the shape of the Southampton catamaran series
  // (Molland, Wellicome & Couser 1994), not a fit to it
  const Cw = s.hullForm === 'cat'
    ? 0.0046 * Math.exp(-(((Fn - 0.48) / 0.19) ** 2)) + 0.0026 * smooth(0.28, 0.62, Fn)
    : 0.0007 * Math.min((Fn / 0.25) ** 4, 6) * (s.cwMul ?? 1);
  const shallow = isFinite(hT) ? 1 + 0.6 / (hT * hT) : 1;
  return (Cf * s.formFactor + Cw) * shallow * depthFroudeRise(depthFroude(u, hT * (s.hullT ?? s.T)));
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** One-line propulsion summary for lists and the pilot card. */
/** What drives her, in a word or two. */
export function propulsionKind(s: ShipSpec) {
  const n = s.pods.length, k = s.pods[0].kind ?? 'azipod', many = n > 1 ? 's' : '';
  return k === 'azipod' ? `Azipod${many}` : k === 'azimuth' ? `Azimuth thruster${many}` : k === 'vsp' ? 'Voith Schneider' : k === 'waterjet' ? `Waterjet${many}` : n > 2 ? `${n} screws` : n > 1 ? 'Twin screw' : 'Single screw';
}
export function propulsionSummary(s: ShipSpec) {
  const parts: string[] = [];
  const by = (k: string) => s.pods.filter(p => (p.kind ?? 'azipod') === k);
  const mw = (w: number) => (w < 1e6 ? `${Math.round(w / 1e3)} kW` : `${(w / 1e6).toFixed(w < 10e6 ? 1 : 0)} MW`);
  const pods = by('azipod'), az = by('azimuth'), sh = by('shaft'), vsp = by('vsp'), jet = by('waterjet');
  if (pods.length) parts.push(`${pods.length} × Azipod ${mw(pods[0].P)}`);
  if (az.length) parts.push(`${az.length} × azimuth ${mw(az[0].P)}`);
  if (sh.length) {
    const p = sh[0].shaft!, e = p.engine;
    const eng = e.type === 'direct2s' ? '2-stroke' : e.type === 'electric' ? 'electric' : e.type === 'turbine' ? 'gas turbine' : 'geared diesel';
    parts.push(`${sh.length} × ${p.prop.cpp ? 'CPP' : 'FPP'} ${mw(e.P)} ${eng}`);
    const r = sh.filter(u => u.shaft!.rudder);
    if (r.length) parts.push(`${r.length} × ${r[0].shaft!.rudder!.type === 'conventional' ? '' : r[0].shaft!.rudder!.type + ' '}rudder`);
  }
  if (vsp.length) parts.push(`${vsp.length} × Voith Schneider ${mw(vsp[0].P)}`);
  if (jet.length) parts.push(`${jet.length} × waterjet ${mw(jet[0].P)}`);
  if (s.bowThruster.Tmax > 0) parts.push(`bow thrusters ${mw(s.bowThruster.P)}`);
  if (s.sternThruster) parts.push(`stern thruster ${mw(s.sternThruster.P)}`);
  return parts.join(' · ');
}
