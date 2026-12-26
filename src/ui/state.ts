import type { TideStage } from '../physics/levels';
import type { Traffic } from '../physics/traffic';
import type { Scenario, Water } from '../scenarios';
import type { Runtime } from '../physics/runtime';
import { AZ_LIMIT_DEFAULT, type Command } from '../physics/sim';
import type { Alt, Track } from '../physics/predict';
import type { SensorMode } from '../physics/sensors';
import type { Ghost, Level } from '../guide/types';

export type Unit = 'cm' | 'ms' | 'kn';
export type Palette = 'auto' | 'day' | 'dusk' | 'night';

/** What holds the simulator: the PAUSE button, the menu, placing the ship, the first-run card, a chart being fetched.
 *  Each takes its own hold and lets go of its own only, in any order; she runs when nobody holds her. */
export type PauseReason = 'user' | 'menu' | 'place' | 'gate' | 'load' | 'replay' | 'help';
const held = new Set<PauseReason>();
export const pause = {
  add: (r: PauseReason) => { held.add(r); },
  drop: (r: PauseReason) => { held.delete(r); },
  has: (r: PauseReason) => held.has(r),
};

/** The console on the day chart, as the app comes: the owner's to choose. At dusk and by night it is always dark. */
const DAY_CONSOLE = 'dark';

/** How much the readouts say, as the app comes: the owner's to choose (ui/readouts.ts). */
const HUD_PRESET = 'standard';

/** Where the ghost hulls stand along the track [s], and whether it is there or at even steps, as the app comes. */
export const GHOSTS_AT = [30, 60, 120, 180];
const GHOST_STEPS = 'fixed';
/** What the LAYERS strip puts on the chart, as the app comes (ui/layers.ts). */
const LAYERS = { ghosts: true, margin: false, swept: false, pivot: false, forces: false, closing: true };

export const S = {
  sc: null as unknown as Scenario,
  shipId: null as string | null,          // chosen ship; null = the scenario's own
  rt: null as unknown as Runtime,
  /** Where water levels change (tide, a canal, a lock): the scenario's water, else null. */
  water: null as Water | null,
  cmd: { pods: [{ alpha: 0, rpm: 0 }, { alpha: 0, rpm: 0 }], bt: 0, mode: 'twin' } as Command,
  env: { windKn: 0, windFrom: 0, curKn: 0, curSet: 0, gusts: false, tide: 'hw' as TideStage },
  /** `at`: while the chart follows her, where she is kept, off the middle of it [px]. */
  view: { cN: 0, cE: 0, scale: 1, headUp: false, follow: true, at: [0, 0] as [number, number], rot: 0 },
  /** Random traffic: how much, the seed it was drawn with, the AIS target picked, and whether the AIS card is open. */
  traffic: { level: 'off' as 'off' | 'light' | 'busy', seed: 1, sel: null as Traffic | null, open: true },
  pred: {
    mode: 1 as 0 | 1 | 2,                 // off / track / track + what-if
    steps: GHOST_STEPS as 'fixed' | 'even',
    count: 2, intervalIdx: 0,             // at even steps: how many, and how far apart (0 = auto, else ×10 s)
    alts: new Set<Alt>(['port', 'stbd', 'crash', 'coast']),
    source: 'onboard' as 'ideal' | 'onboard',
    staticArc: false,
    tracks: [] as Track[], margin: [] as number[], jobId: 0, pending: false, lastSend: 0,
    interval: 30, horizon: 150,
  },
  disp: { vecMin: 1, unit: 'ms' as Unit, palette: 'auto' as Palette, bright: 1, dayConsole: DAY_CONSOLE as 'dark' | 'light', text: 'm' as 's' | 'm' | 'l', truth: false, detail: 'clean' as 'clean' | 'full', view: '2d' as '2d' | 'split' | '3d', sound: true, vol: 0.6, haptics: true, gfx: 'auto' as 'auto' | 'low' | 'high', cam: 'bridge' as 'bridge' | 'port' | 'stbd' | 'chase' | 'pods', damage: 'on' as 'on' | 'off', latSpd: false, azLimit: AZ_LIMIT_DEFAULT, keys: true, hud: HUD_PRESET as 'trainee' | 'standard' | 'pro', hudOpen: false },
  layers: { ...LAYERS },
  sensMode: 'real' as SensorMode,
  speedIdx: 0,
  get paused() { return held.size > 0; },
  set paused(on: boolean) { if (on) held.add('user'); else held.delete('user'); },     // the test handle's pause is the player's
  quay: [{ d: Infinity, rate: 0, n: 0, e: 0, pn: 0, pe: 0 }, { d: Infinity, rate: 0, n: 0, e: 0, pn: 0, pe: 0 }],
  /** The optional training guide: off until the player turns it on. `seen` holds the tips they have marked as seen. */
  guide: {
    on: false, tips: true, steps: true, vectors: false, level: 'brief' as Level,
    seen: new Set<string>(),
    /** Suggested control settings, drawn as faint outlines on the dials and levers while VECTORS is on. */
    ghost: null as Ghost | null,
    /** Suggested orders for the two assist tugs while VECTORS is on, from the docking rule. */
    tugs: null as null | { name: string; order: number; cut: boolean }[],
  },
  /** The berth to make for: picked in the menu (per scenario), and the CG pose it gives the ship in use. */
  berth: {
    pick: null as null | { sc: string; id: string; side: -1 | 1 },
    target: null as null | { n: number; e: number; psi: number; name: string; id?: string; side?: -1 | 1 },
  },
};
export const full = () => S.disp.detail === 'full';
export const SPEEDS = [1, 2, 4, 8];

/** The times of the ghost hulls [s]; the last is how far ahead the track goes. */
export const ghostTimes = () => (S.pred.steps === 'fixed' ? GHOSTS_AT : Array.from({ length: S.pred.count }, (_, k) => (k + 1) * S.pred.interval));
/** Auto ghost spacing: tighter in the berth, longer in transit (PPU/docking-display practice). */
export function ghostInterval(sogKn: number) {
  return S.pred.intervalIdx > 0 ? S.pred.intervalIdx * 10 : autoInterval(sogKn);
}
const autoInterval = (sogKn: number) => (sogKn < 3 ? 30 : sogKn < 8 ? 45 : 60);
/** How far ahead a contact or a grounding on the track is called out [s]. The ghost hulls may stand further off than that:
 *  three minutes ahead, any bend in a channel ends on its bank. */
export const calledWithin = (sogKn: number) => (S.pred.steps === 'fixed' ? 2 * autoInterval(sogKn) : Infinity);
