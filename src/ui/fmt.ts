// Numbers as the bridge shows them: every percentage, bearing, speed and power on the screen is written here, so that one
// quantity looks the same on the console, in the readouts, in a panel and in the menu (docs/UI-COPY.md). No DOM here.
import { KN } from '../physics/consts';

/** A bearing in whole degrees, 000 to 359: rounded first, then wrapped, so that 359.7 reads 000 and not 360. */
export const pad3 = (deg: number) => String(((Math.round(deg) % 360) + 360) % 360).padStart(3, '0');
/** The same to a tenth, 000.0 to 359.9. */
export const pad3d = (deg: number) => ((((Math.round(deg * 10) % 3600) + 3600) % 3600) / 10).toFixed(1).padStart(5, '0');
/** A bearing or a direction of a unit, from degrees: "045°". */
export const fmtDeg = (deg: number) => `${pad3(deg)}°`;
/** A share, from a fraction: "21 %"; below nothing with a minus, and a dash for what is not known. */
export const fmtPct = (v: number, d = 0) => { if (!Number.isFinite(v)) return '—'; const t = (Math.abs(v) * 100).toFixed(d); return `${v < 0 && /[1-9]/.test(t) ? '−' : ''}${t} %`; };
/** A speed, from metres a second: "8.0 kn", astern "−0.4 kn". */
export const fmtKn = (ms: number, d = 1) => { const t = (Math.abs(ms) / KN).toFixed(d); return `${ms < 0 && /[1-9]/.test(t) ? '−' : ''}${t} kn`; };
/** A number with its sign; one that rounds to nothing has none. */
export const sgn = (x: number, d = 0) => signOf(+x.toFixed(d)) + Math.abs(x).toFixed(d);
const signOf = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '');
/** The sign in front of a figure already written out. */
export const signed = (v: number, text: string) => (/[1-9]/.test(text) ? signOf(v) : '') + text;

const MW = (w: number) => Math.abs(w) >= 999.5e3;          // what would round to 1000 kW is 1.0 MW
/** Power: kW below 1 MW, MW from there. */
export const fmtPower = (w: number) => (MW(w) ? `${(w / 1e6).toFixed(1)} MW` : `${Math.round(w / 1e3)} kW`);
/** Power out of what there is, both in the unit of the plant: "300/620 kW", "0.4/49.0 MW". */
export const fmtPowerOf = (used: number, avail: number) => (MW(avail) ? `${(used / 1e6).toFixed(1)}/${(avail / 1e6).toFixed(1)} MW` : `${Math.round(used / 1e3)}/${Math.round(avail / 1e3)} kW`);
