// Text contrast in every palette, worked out from src/tokens.css: the chart by day, dusk and night, and the console in its
// dark, night and light dress. Part of the build: it stops when a pair is below its target. By hand: npm run contrast
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../src/tokens.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** Every rule: [selector, tokens]; one inside a media query as "@media … selector". */
const rules = [];
for (let i = 0, at = ''; i < css.length;) {
  const open = css.indexOf('{', i), close = css.indexOf('}', i);
  if (close >= 0 && (open < 0 || close < open)) { at = ''; i = close + 1; continue; }
  if (open < 0) break;
  const sel = css.slice(i, open).trim(); if (sel.startsWith('@')) { at = sel + ' '; i = open + 1; continue; }
  const end = css.indexOf('}', open);
  rules.push([at + sel, Object.fromEntries(css.slice(open + 1, end).split(';').map(d => d.trim()).filter(d => d.startsWith('--')).map(d => [d.slice(2, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]))]);
  i = end + 1;
}
const block = (...sels) => Object.assign({}, ...rules.filter(([s]) => sels.some(x => s === x)).map(([, t]) => t));
const DAY = ':root', DAY2 = ':root[data-palette="day"]', DUSK = ':root[data-palette="dusk"]', NIGHT = ':root[data-theme="dark"], :root[data-palette="night"]', NIGHT2 = '@media (prefers-color-scheme: dark) :root:not([data-theme="light"])', LIGHT = ':root[data-console="light"]';

const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), clamp = x => Math.min(1, Math.max(0, x));
/** A colour as linear RGB, its lightness, chroma and hue in OKLCH. */
function colour(v) {
  let m = /^#([0-9a-f]{6})$/i.exec(v), rgb;
  if (m) rgb = [0, 2, 4].map(k => lin(parseInt(m[1].slice(k, k + 2), 16) / 255));
  else {
    m = /^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)/.exec(v); if (!m) throw new Error(`cannot read the colour "${v}"`);
    const L = +m[1] / 100, C = +m[2], h = +m[3] * Math.PI / 180, a = C * Math.cos(h), b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, k = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    rgb = [4.0767416621 * l - 3.3077115913 * k + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * k - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * k + 1.707614701 * s].map(clamp);
  }
  const [r, g, b] = rgb, l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), k = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * k + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * k - 0.808675766 * s;
  return { Y: 0.2126 * r + 0.7152 * g + 0.0722 * b, L: 0.2104542553 * l + 0.793617785 * k - 0.0040720468 * s, C: Math.hypot(A, B), h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360 };
}
const ratio = (a, b) => { const [x, y] = [colour(a).Y, colour(b).Y].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

let bad = 0; const show = process.argv.includes('-v');
const say = (ok, text) => { if (!ok) bad++; if (!ok || show) console.log(`${ok ? '  ok ' : 'LOW  '} ${text}`); };
const least = (set, name, texts, grounds, min) => { for (const t of texts) for (const g of grounds) { const r = ratio(set[t], set[g]); say(r >= min, `${name}: ${t} on ${g} ${r.toFixed(2)}, at least ${min}`); } };
/** Amber, never blue-white: the eyes stay used to the dark. */
const amber = (set, name, texts) => { for (const t of texts) { const c = colour(set[t]); say(c.h >= 30 && c.h <= 70 && c.L <= 0.75, `${name}: ${t} hue ${c.h.toFixed(0)}°, lightness ${(c.L * 100).toFixed(0)} %; between 30° and 70°, 75 % at most`); } };

// the chart: its own text over water and over a plate
const DEPTHS = ['water', 'dep-dw', 'dep-md', 'dep-ms', 'dep-vs', 'dep-it'];
const base = block(DAY), charts = [['day', { ...base, ...block(DAY2) }, 8], ['dusk', { ...base, ...block(DUSK) }, 10], ['night', { ...base, ...block(NIGHT) }, 4.8]];
for (const [name, set, min] of charts) {
  least(set, `chart, ${name}`, ['ink'], ['water', 'panel-solid'], min);
  least(set, `chart, ${name}`, ['muted'], ['water', 'panel-solid'], 4.5);
  // a sounding can lie on any shade: an area is shaded by its least depth
  least(set, `chart, ${name}`, ['sound', 'sound-sh'], DEPTHS, 4.5);
}
amber(charts[2][1], 'chart, night', ['ink', 'muted', 'sound', 'sound-sh']);
// the console: the small labels are muted too, so 4.5 there as well, not the 3 that would do for large text
const INKS = ['port', 'stbd', 'warn', 'accent', 'guide', 'current', 'coast', 'crash', 'predict', 'amber'].map(k => `color-${k}`), WELLS = ['color-paper', 'color-paper-2', 'color-paper-3'];
for (const [name, set, min] of [['dark', base, 10], ['night', charts[2][1], 4.8], ['light', { ...base, ...block(LIGHT) }, 8]]) {
  least(set, `console, ${name}`, ['color-ink'], WELLS, min); least(set, `console, ${name}`, ['color-ink-2', 'color-muted', ...INKS], WELLS, 4.5);
  least(set, `console, ${name}`, ['color-ink'], ['color-paper-4'], 4.5); least(set, `console, ${name}`, ['color-accent-ink'], ['color-accent', 'color-accent-hi'], 4.5);
  least(set, `console, ${name}`, ['color-accent', 'color-warn'], ['color-accent-well'], 4.5);
}
amber(charts[2][1], 'console, night', ['color-ink', 'color-ink-2', 'color-muted']);
// the same with more contrast asked for: 7 to 1 for every text, 3 to 1 for the edge of a control; by night as far as amber goes
const MORE = '@media (prefers-contrast: more) ', more = (set, ...sels) => ({ ...set, ...block(...sels.map(s => MORE + s)) }), NIGHT3 = '@media (prefers-contrast: more) and (prefers-color-scheme: dark) :root:not([data-theme="light"])';
const plain = more(base, DAY), night = more(charts[2][1], DAY, NIGHT);
for (const [name, set, a, b] of [['day', plain, 12, 7], ['dusk', more(charts[1][1], DAY, DUSK), 12, 7], ['night', { ...charts[2][1], ...block(MORE + NIGHT) }, 6, 5.5]]) { least(set, `more contrast, chart, ${name}`, ['ink'], ['water', 'panel-solid'], a); least(set, `more contrast, chart, ${name}`, ['muted'], ['water', 'panel-solid'], b); }
for (const [name, set, a, b] of [['dark', plain, 12, 7], ['night', night, 6, 5.5], ['light', more({ ...base, ...block(LIGHT) }, DAY, LIGHT), 12, 7]]) {
  least(set, `more contrast, console, ${name}`, ['color-ink'], WELLS, a); least(set, `more contrast, console, ${name}`, ['color-ink-2', 'color-muted', ...INKS], WELLS, b); least(set, `more contrast, console, ${name}`, ['color-rule-2'], WELLS, 3);
  least(set, `more contrast, console, ${name}`, ['color-accent', 'color-warn'], ['color-accent-well'], b);
}
amber(night, 'more contrast, night', ['ink', 'muted', 'sound-sh', 'color-ink', 'color-ink-2', 'color-muted']);
// written twice, for the setting and for the device's own light or dark: the two must be the same
for (const [name, a, b] of [['night', block(NIGHT), block(NIGHT2)], ['day', block(DAY2), base], ['night, more contrast', block(MORE + NIGHT), block(NIGHT3)], ['day, more contrast', block(MORE + DAY2), block(MORE + DAY)]]) for (const k in a) say(a[k] === b[k], `${name}: --${k} is ${a[k]} in one place and ${b[k]} in the other`);

if (bad) { console.log(`Contrast: ${bad} below target.`); process.exit(1); }
console.log('Contrast: every palette on target.');
