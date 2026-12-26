// What a saved `azb-settings` value may hold. Saved values outlive the version that wrote them (a camera is
// renamed, a ship leaves the fleet) and can be edited by hand, so nothing read back is trusted: a value the app
// does not know is dropped, a number out of range is brought into it, and the default stays for the rest.
import { shipIdOf } from '../physics/ship';
import type { Alt } from '../physics/predict';
import type { SensorMode } from '../physics/sensors';
import { S } from './state';

type Disp = typeof S.disp;
export interface Settings {
  ship: string | null;
  headUp: boolean;
  traffic: typeof S.traffic.level;
  aisOpen: boolean;
  disp: Partial<Disp>;
  sens: SensorMode;
  layers: Partial<typeof S.layers>;
  pred: Partial<Pick<typeof S.pred, 'mode' | 'steps' | 'count' | 'intervalIdx' | 'source' | 'staticArc'>> & { alts?: Alt[] };
}

export const CAM_IDS = ['bridge', 'port', 'stbd', 'chase', 'pods'] as const satisfies readonly Disp['cam'][];
export const ALT_IDS = ['port', 'stbd', 'crash', 'coast'] as const satisfies readonly Alt[];

/** Checks one saved value: the value to use, or undefined to leave the default alone. */
type Check<T> = (v: unknown) => T | undefined;
const oneOf = <T extends string>(...ids: readonly T[]): Check<T> => v => ids.find(x => x === v);
const bool: Check<boolean> = v => (typeof v === 'boolean' ? v : undefined);
const num = (lo: number, hi: number): Check<number> => v => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
const int = (lo: number, hi: number): Check<number> => v => { const x = num(lo, hi)(v); return x === undefined ? undefined : Math.round(x); };

const DISP: { [K in keyof Disp]: Check<Disp[K]> } = {
  vecMin: num(0, 6), unit: oneOf('cm', 'ms', 'kn'), palette: oneOf('auto', 'day', 'dusk', 'night'), bright: num(0.2, 1), dayConsole: oneOf('dark', 'light'), text: oneOf('s', 'm', 'l'), truth: bool,
  detail: oneOf('clean', 'full'), view: oneOf('2d', 'split', '3d'), sound: bool, vol: num(0, 1), haptics: bool,
  gfx: oneOf('auto', 'low', 'high'), cam: oneOf(...CAM_IDS), damage: oneOf('on', 'off'), latSpd: bool, azLimit: bool, keys: bool, hud: oneOf('trainee', 'standard', 'pro'), hudOpen: bool,
};
const LAYERS: { [K in keyof typeof S.layers]: Check<boolean> } = { ghosts: bool, margin: bool, swept: bool, pivot: bool, forces: bool, closing: bool };
const PRED = {
  mode: int(0, 2) as Check<0 | 1 | 2>, steps: oneOf('fixed', 'even'), count: int(1, 5), intervalIdx: int(0, 12), source: oneOf('ideal', 'onboard'), staticArc: bool,
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** The checked fields of a saved object, unknown keys left out. */
function pickFields<T extends object>(raw: unknown, checks: { [K in keyof T]: Check<T[K]> }): Partial<T> {
  const out: Partial<T> = {};
  if (!isObject(raw)) return out;
  for (const k of Object.keys(checks) as (keyof T & string)[]) {
    const v = Object.hasOwn(raw, k) ? checks[k](raw[k]) : undefined;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function sanitizeSettings(raw: unknown): Partial<Settings> {
  if (!isObject(raw)) return {};
  const out: Partial<Settings> = pickFields<Pick<Settings, 'traffic' | 'aisOpen' | 'sens' | 'headUp'>>(raw, {
    traffic: oneOf('off', 'light', 'busy'), aisOpen: bool, headUp: bool, sens: oneOf('ideal', 'real', 'ais'),
  });
  const ship = shipIdOf(raw.ship); if (ship) out.ship = ship;
  if (isObject(raw.disp)) out.disp = pickFields<Disp>(raw.disp, DISP);
  if (isObject(raw.layers)) out.layers = pickFields<typeof S.layers>(raw.layers, LAYERS);
  else if (out.disp?.detail === 'full') out.layers = { forces: true };             // from before the layers: Full had them
  if (isObject(raw.pred)) {
    out.pred = pickFields(raw.pred, PRED);
    // from before there was a choice: whoever had set the steps themselves keeps them
    if (raw.pred.steps === undefined && (out.pred.intervalIdx || (out.pred.count ?? 2) !== 2)) out.pred.steps = 'even';
    if (Array.isArray(raw.pred.alts)) { const a = raw.pred.alts; out.pred.alts = ALT_IDS.filter(x => a.includes(x)); }
  }
  return out;
}
