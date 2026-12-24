// Numbers in guide text are {tokens}, so every figure shown is the ship's own particular or a published
// figure and cannot drift from the model. fill() resolves them for one ship.
import { DEG, KN } from '../physics/consts';
import { BT_FLOOR, REV_DELAY, podBollard, thrusterEff } from '../physics/sim';
import { AIR_BRAKE_N, LOAD_PROG_N, CAMSHAFT_T } from '../physics/units/shaft';
import { PUBLISHED } from '../physics/validation';
import type { ShipSpec } from '../physics/ship';
import { HOW, type Order } from './controls';

const num = (x: number, d = 0) => String(+x.toFixed(d));
/** The speed [kn] at which the cards say what a tunnel thruster still gives (the model tests found about half by 3 to 4 kn). */
const THR_KN = 4;

/** Particulars of the ship in use. */
const SPEC: Record<string, (s: ShipSpec) => string> = {
  L: s => num(s.L),
  B: s => num(s.B, 1),
  T: s => num(s.T, 1),
  /** Reverse order is held off above this share of full rpm [%]. */
  rev: s => num(s.revInterlock * 100),
  revDelay: s => num(s.revDelay ?? REV_DELAY),
  /** Astern rpm limit [% of ahead maximum]. */
  astern: s => num(s.asternMax * 100),
  /** Pod slew rate [°/s]. */
  slew: s => num(s.podSlew / DEG, 1),
  /** Seconds from zero to full pod rpm, and from full ahead to full astern. */
  rpmTime: s => num(s.podRpmTime),
  rpmReverse: s => num(2 * s.podRpmTime),
  /** Seconds for a pod to swing half a turn. */
  slew180: s => num(180 / (s.podSlew / DEG)),
  /** Electrical power for pods and thrusters together [MW]. */
  avail: s => num(s.powerAvail / 1e6, 1),
  /** Bollard thrust of the bow thruster and of one pod [t]. */
  btT: s => num(s.bowThruster.Tmax / 9.81e3),
  podT: s => num(podBollard(s, s.pods[0]) / 9.81e3),
  /** How far a waterjet's steering nozzle turns the jet either way [°]. */
  nozzle: s => num((s.pods.find(p => p.jet)?.jet?.nozzleMax ?? 0) / DEG),
  /** Direct-reversing engines: the shaft speed an astern start waits for [% of MCR rpm] and the camshaft change-over [s]. */
  brakeN: () => num(AIR_BRAKE_N * 100),
  /** Direct-reversing engines: the shaft speed above which the load programme eases her up and down slowly [% of MCR rpm]. */
  loadProgN: () => num(LOAD_PROG_N * 100),
  camshaft: s => num(s.pods.find(p => p.shaft?.engine.reverseTime !== undefined)?.shaft?.engine.reverseTime ?? CAMSHAFT_T),
  /** What a tunnel thruster still gives at {thrKn} kn through the water [% of its bollard push]. */
  thrKn: () => num(THR_KN),
  thrLeft: s => num(thrusterEff(THR_KN * KN, s) * 100),
  /** …and at sea speed [%]. */
  thrFloor: s => num((s.btFloor ?? BT_FLOOR) * 100),
};

/** Published stopping distances for the Azipod model tests, in ship lengths: {pub.swing180}. */
const PUB: Record<string, string> = Object.fromEntries(PUBLISHED.map(p => [`pub.${p.key}`, p.sd.toFixed(1)]));

/** How an order is given on her console: {do.ahead}, {do.stop}. */
const DO = (name: string) => (name.startsWith('do.') && name.slice(3) in HOW ? name.slice(3) as Order : null);

const TOKEN = /\{([A-Za-z][\w.]*)\}/g;

/** Names of the tokens a text uses. */
export function tokensIn(text: string): string[] {
  return [...text.matchAll(TOKEN)].map(m => m[1]);
}

export const isToken = (name: string) => name in SPEC || name in PUB || !!DO(name);

/** The text with its tokens resolved for this ship; unknown tokens are left as written. */
export function fill(text: string, spec: ShipSpec): string {
  return text.replace(TOKEN, (whole, name: string) => { const o = DO(name); return o ? HOW[o](spec) : name in PUB ? PUB[name] : name in SPEC ? SPEC[name](spec) : whole; });
}

/** The text with its tokens removed, for scanning the words around them. */
export const stripTokens = (text: string) => text.replace(TOKEN, '');
