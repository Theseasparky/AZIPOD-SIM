// The address says where she is: which place, which ship and, in a link made for somebody else, the weather. And the
// last place is kept on the device, to go on there next time. Neither is trusted: what the app does not know is left out.
import { SHIPS, hasShip } from './physics/ship';
import { SCENARIOS, type Scenario } from './scenarios';
import { TIDE_STAGES, type TideStage } from './physics/levels';
import { CAM_IDS } from './ui/settings-schema';

export interface Weather { windKn: number; windFrom: number; curKn: number; curSet: number; gusts: boolean; tide: TideStage }
export interface Link {
  scenario?: Scenario; ship?: string; weather: Partial<Weather>;
  view?: '2d' | 'split' | '3d'; cam?: typeof CAM_IDS[number]; tod?: 'day' | 'dusk' | 'night'; t?: number; zoom?: number;
}
const one = <T extends string>(v: string | null, ...ids: readonly T[]) => ids.find(x => x === v);
const num = (v: string | null | undefined, lo: number, hi: number) => { const x = v ? Number(v) : NaN; return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : undefined; };
/** "14@095": 14 kn, 095°. Both or nothing, within what the sliders can set. */
const flow = (v: string | null, most: number): [kn: number, deg: number] | undefined => {
  const m = /^(\d+(?:\.\d+)?)@(\d{1,3})$/.exec(v ?? '');
  return m ? [num(m[1], 0, most)!, +m[2] % 360] : undefined;
};
export const MOST_WIND = 45, MOST_CURRENT = 3;

export function readLink(search: string): Link {
  const q = new URLSearchParams(search), ship = q.get('ship'), wind = flow(q.get('wind'), MOST_WIND), cur = flow(q.get('current'), MOST_CURRENT), gusts = one(q.get('gusts'), 'on', 'off'), tide = one(q.get('tide'), ...TIDE_STAGES.map(s => s.id));
  return {
    scenario: SCENARIOS.find(s => s.id === q.get('scenario')), ship: hasShip(ship) ? ship : undefined,
    weather: { ...(wind && { windKn: wind[0], windFrom: wind[1] }), ...(cur && { curKn: cur[0], curSet: cur[1] }), ...(gusts && { gusts: gusts === 'on' }), ...(tide && { tide }) },
    view: one(q.get('view'), '2d', 'split', '3d'), cam: one(q.get('cam'), ...CAM_IDS), tod: one(q.get('tod'), 'day', 'dusk', 'night'),
    t: num(q.get('t'), 0, 1800) || undefined, zoom: num(q.get('zoom'), 0.05, 50),
  };
}
/** The address of a place with a ship; with the weather too, where it is not the place's own. */
export function linkTo(sc: Scenario, ship: string, w?: Weather): string {
  const q = [`scenario=${sc.id}`, `ship=${ship}`], n = (x: number) => String(+x.toFixed(1)), deg = (x: number) => String(Math.round(x) % 360).padStart(3, '0');
  if (w) {
    if (w.windKn !== sc.windKn || w.windFrom !== sc.windFrom) q.push(`wind=${n(w.windKn)}@${deg(w.windFrom)}`);
    if (w.curKn !== sc.currentKn || w.curSet !== sc.currentSet) q.push(`current=${n(w.curKn)}@${deg(w.curSet)}`);
    if (w.gusts !== sc.gusts) q.push(`gusts=${w.gusts ? 'on' : 'off'}`);
    if (sc.tidalStream && w.tide !== 'hw') q.push(`tide=${w.tide}`);
  }
  return `?${q.join('&')}`;
}

/** The place she was last taken to. `ship`: null is the place's own. */
export interface Last { sc: Scenario; ship: string | null }
const LAST = 'azb-last';
export function readLast(raw: string | null): Last | null {
  try {
    const v = JSON.parse(raw ?? 'null') as { scenario?: unknown; ship?: unknown } | null, sc = SCENARIOS.find(s => s.id === v?.scenario);
    return sc ? { sc, ship: hasShip(v!.ship) ? v!.ship : null } : null;
  } catch { return null; }
}
export const savedLast = () => { try { return readLast(localStorage.getItem(LAST)); } catch { return null; } };
export const saveLast = (sc: Scenario, ship: string | null) => { try { localStorage.setItem(LAST, JSON.stringify({ scenario: sc.id, ship })); } catch { /* private mode */ } };
export const shipOf = (sc: Scenario, ship: string | null) => SHIPS[ship ?? sc.ship ?? 'becancour'];

/** What a link set is for this visit: until the player changes a value, the one to save is still theirs. */
export function keepOwn<T extends object>(own: T, linked: T) {
  const lent = new Map((Object.keys(linked) as (keyof T)[]).filter(k => linked[k] !== own[k]).map(k => [k, linked[k]]));
  return (now: T): T => {
    const out = { ...now };
    for (const [k, v] of lent) if (now[k] === v) out[k] = own[k]; else lent.delete(k);
    return out;
  };
}
