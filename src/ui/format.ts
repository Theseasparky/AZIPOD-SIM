// Numbers as the bridge shows them. No DOM here.

/** A bearing in whole degrees, 000 to 359: rounded first, then wrapped, so that 359.7 reads 000 and not 360. */
export const pad3 = (deg: number) => String(((Math.round(deg) % 360) + 360) % 360).padStart(3, '0');
/** The same to a tenth, 000.0 to 359.9. */
export const pad3d = (deg: number) => ((((Math.round(deg * 10) % 3600) + 3600) % 3600) / 10).toFixed(1).padStart(5, '0');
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
