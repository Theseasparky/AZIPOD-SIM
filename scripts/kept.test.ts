// The chart's kept picture and how finely a view is drawn (src/ui/chart/kept.ts, src/ui/density.ts).
import assert from 'node:assert/strict';
import { fit, marginOf, Rest, type Mat, type Picture } from '../src/ui/chart/kept';
import { Density } from '../src/ui/density';

let n = 0;
const test = (name: string, f: () => void) => { f(); n++; console.log(`  ok  ${name}`); };
const DEG = Math.PI / 180;
/** The view of draw.ts: `s` px to the metre, turned by `th`, the point (cN, cE) at (ox, oy). */
const view = (s: number, th: number, cN: number, cE: number, ox = 400, oy = 300): Mat => {
  const a = s * Math.cos(th), c = -s * Math.sin(th), b = -s * Math.sin(th), d = -s * Math.cos(th);
  return [a, b, c, d, ox - (a * cE + c * cN), oy - (b * cE + d * cN)];
};
const at = (M: Mat, no: number, e: number) => [M[0] * e + M[2] * no + M[4], M[1] * e + M[3] * no + M[5]];
const picture = (M: Mat, dpr = 1): Picture => ({ M, w: 800, h: 600, dpr, margin: marginOf(800, 600, dpr) });

test('a view that has only moved is laid down on whole pixels, less than one from where it was', () => {
  for (const dpr of [1, 1.5, 2]) for (const th of [0, 0.7, -2.9]) for (const [dn, de] of [[3.3, -7.1], [-20.04, 11.9], [0, 0]]) {
    const p = picture(view(1.7, th, 5000, -3000), dpr), M = view(1.7, th, 5000 + dn, -3000 + de), F = fit(p, M, true) as Mat;
    assert.ok(Array.isArray(F));
    for (const k of [4, 5]) { const px = (F[k] - p.M[k]) * dpr; assert.ok(Math.abs(px - Math.round(px)) < 1e-6, `${px} device px`); }
    const [x, y] = at(M, 5010, -3010), [u, v] = at(F, 5010, -3010); assert.ok(Math.hypot(x - u, y - v) <= Math.SQRT1_2 / dpr + 0.02, `${x - u}, ${y - v}`);
  }
});
test('a view that has left the picture needs a new one, and one no margin away does not', () => {
  const p = picture(view(2, 0, 0, 0)), m = p.margin / 2;                    // [m of ground] at 2 px to the metre
  assert.ok(Array.isArray(fit(p, view(2, 0, 0, m - 0.5), true))); assert.equal(fit(p, view(2, 0, 0, m + 1), true), null); assert.equal(fit(p, view(2, 0, -m - 1, 0), false), null);
});
test('turned or stretched a little it will do while the view is moving, not once it rests, nor beyond', () => {
  const p = picture(view(2, 0.4, 100, 100)), v = (s: number, th: number) => view(s, th, 100, 100);
  assert.equal(fit(p, v(2, 0.4 + 1 * DEG), false), 'bent'); assert.equal(fit(p, v(2, 0.4 + 1 * DEG), true), null); assert.equal(fit(p, v(2, 0.4 - 2 * DEG), false), null);
  assert.equal(fit(p, v(2.3, 0.4), false), 'bent'); assert.equal(fit(p, v(2.6, 0.4), false), null);
  assert.equal(fit(p, v(1.9, 0.4), false), 'bent'); assert.equal(fit(p, v(1.2, 0.4), false), null, 'the corners are off it');
  assert.ok(Array.isArray(fit(p, v(2, 0.4 + 0.005 * DEG), true)), 'a hundredth of a degree is the same heading'); assert.ok(Array.isArray(fit(p, v(2, 0.4 + 2 * Math.PI), true)), 'and so is a full turn');
});
test('the view rests once scale and heading have stood for a moment', () => {
  const r = new Rest(); assert.equal(r.step(2, 0, 0), false); assert.equal(r.step(2, 0, 100), false); assert.equal(r.step(2, 0, 130), true);
  assert.equal(r.step(2.1, 0, 140), false); assert.equal(r.step(2.1, 0.01, 300), false); assert.equal(r.step(2.1, 0.01, 430), true);
});
const run = (d: Density, ms: number, s: number, best = 2, all = ms) => { let k = 0; for (let t = 0; t < s; t += 1 / 60) if (d.step(ms, all, 1 / 60, best)) k++; return k; };
test('a view that is slow for two seconds is drawn at fewer pixels, never at less than one to a CSS pixel', () => {
  const d = new Density(); assert.equal(run(d, 30, 1.5), 0); assert.equal(run(d, 30, 1.5), 1); assert.equal(d.ratio(2), 1.5);
  run(d, 30, 60); assert.equal(d.ratio(2), 1); assert.equal(d.level, 2); assert.equal(d.ratio(1), 1); assert.equal(run(new Density(), 30, 10, 1), 0);
});
test('and at more again after ten seconds with time to spare; a step up that proves too much is tried half as often', () => {
  const d = new Density(); run(d, 30, 3); assert.equal(d.level, 1); assert.equal(run(d, 5, 9), 0); assert.equal(run(d, 5, 4), 1); assert.equal(d.level, 0);
  run(d, 30, 3); assert.equal(d.level, 1); assert.equal(run(d, 5, 15), 0); assert.equal(run(d, 5, 7), 1);
});
test('side by side, only the view that takes the time gives way', () => {
  const chart = new Density(), three = new Density();
  for (let t = 0; t < 4; t += 1 / 60) { chart.step(3, 40, 1 / 60, 2); three.step(35, 40, 1 / 60, 1.75); }
  assert.equal(chart.level, 0); assert.equal(three.level, 1); assert.equal(three.ratio(1.75), 1.25);
});
console.log(`${n} tests passed`);
