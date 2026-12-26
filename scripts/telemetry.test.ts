// The one snapshot of wind and current behind the readouts and the compass (src/ui/telemetry.ts).
import assert from 'node:assert/strict';
import { EnvWatch } from '../src/ui/telemetry';

let n = 0;
const test = (name: string, f: () => void) => { f(); n++; console.log(`  ok  ${name}`); };
const KN = 0.514444, D = Math.PI / 180, near = (a: number, b: number, tol: number, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not ${b} ± ${tol}`);
const see = (kn: number, from: number, rel = 0, cur: [number, number] = [0, 0]) => ({ windTrueSpeed: kn * KN, windTrueFrom: from * D, windRelAngle: rel * D, curEst: cur });
const RUN = {};
/** Runs for `s` seconds at 20 frames a second from `t0`; how often the snapshot changed. */
function sail(w: EnvWatch, s: number, f: (t: number) => ReturnType<typeof see>, t0 = 0, speed = 1, run: object = RUN) {
  let was = w.now, changes = 0;
  for (let i = 0; i <= s * 20; i++) { const t = t0 + (i / 20) * speed; w.step(run, t, 1e4 + t0 * 1000 + i * 50, f(t)); if (w.now !== was) { was = w.now; changes++; } }
  return changes;
}

test('four figures a second, no more at a faster clock', () => {
  near(sail(new EnvWatch(), 10, () => see(10, 90)), 40, 2); assert.ok(sail(new EnvWatch(), 10, () => see(10, 90), 0, 20) <= 42);
});
test('the mean and the highest second of the last 12 s', () => {
  const w = new EnvWatch(); sail(w, 40, t => see(t >= 30 && t < 32 ? 16 : 10, 110));
  near(w.now.wind / KN, 11, 0.1, 'mean'); near(w.now.gust / KN, 16, 0.01, 'gust'); assert.ok(w.now.gusting); near(w.now.from / D, 110, 0.01, 'from');
  sail(w, 20, () => see(10, 110), 40.05); near(w.now.gust / KN, 10, 0.01, 'the gust has passed'); assert.ok(!w.now.gusting);
});
test('a wind that swings through north has its mean there, not in the south', () => {
  const w = new EnvWatch(); sail(w, 24, t => see(12, 360 + 10 * Math.sin((t / 12) * 2 * Math.PI))); near(Math.cos(w.now.from), 1, 0.001);
});
test('the scatter of the instrument is not called a gust', () => {
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const w = new EnvWatch(); let said = 0; for (let k = 0; k < 30; k++) { sail(w, 9.95, () => see(35 * (1 + 0.04 * gauss()), 200 + 2 * gauss()), k * 10); if (w.now.gusting) said++; }
  assert.equal(said, 0); near(w.now.wind / KN, 35, 0.8); near(((w.now.from / D) + 360) % 360, 200, 1);
});
test('another wind ordered, another run, or back in time: nothing of the old one is left', () => {
  const w = new EnvWatch(); sail(w, 20, () => see(40, 0)); w.afresh();
  w.step(RUN, 20, 3e4, see(10, 180)); near(w.now.wind / KN, 10, 0.01, 'set while she is held'); near(w.now.gust / KN, 10, 0.01);
  sail(w, 1, () => see(5, 90), 3); near(w.now.wind / KN, 5, 0.01, 'rewound'); sail(w, 1, () => see(20, 90), 30, 1, {}); near(w.now.wind / KN, 20, 0.01, 'another run');
});
test('the current and the wind on deck', () => {
  const w = new EnvWatch(); sail(w, 3, () => see(10, 90, -57, [0, 0.3])); near(w.now.cur, 0.3, 1e-9); near(w.now.set / D, 90, 1e-6); near(w.now.rel / D, -57, 1e-6);
});
console.log(`${n} tests passed`);
