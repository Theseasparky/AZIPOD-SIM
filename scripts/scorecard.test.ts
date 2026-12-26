// The scorecard of a free run (src/guide/scorecard.ts): what it measures, when, and that a run taken back takes it back too.
import assert from 'node:assert/strict';
import { HULL, buildHull, setHull } from '../src/physics/contact';
import { DEG } from '../src/physics/consts';
import { SHIPS, setShip } from '../src/physics/ship';
import { makeState, type Command } from '../src/physics/sim';
import { Runtime } from '../src/physics/runtime';
import { Recorder } from '../src/physics/snapshot';
import { SCENARIOS, currentField, depthAt } from '../src/scenarios';
import { guideCtx } from '../src/guide/context';
import { overall } from '../src/guide/exercises';
import { Score, hullGap } from '../src/guide/scorecard';

let pass = 0;
const test = (name: string, f: () => void) => { f(); pass++; console.log(`  ok   ${name}`); };
function start(id = 'quai27', ship = 'spirit') {
  const sc = SCENARIOS.find(s => s.id === id)!, sp = setShip(ship); setHull(buildHull(sp.L, sp.B, sp.xg, sp.LOA));
  const st = makeState(sp, sc.start.n, sc.start.e, sc.start.psi, 0), cmd: Command = { pods: sp.pods.map(() => ({ alpha: 0, rpm: 0 })), bt: 0, mode: 'twin' };
  return new Runtime(sp, st, cmd, { windSpeed: 0, windFrom: 0, gusts: false, current: currentField(sc, 0, 0), depth: sc.depth },
    { obstacles: sc.obstacles, fenders: sc.fenders, bollards: sc.bollards, depthAt: depthAt(sc), bridges: sc.bridges });
}
const line = (s: Score, rt: Runtime, label: string, lies = false) => s.rows(guideCtx(rt), rt, lies).find(r => r.label === label);

test('the first touch, the hardest and when each was, judged by what she touched, after more touches than the log holds', () => {
  const rt = start(), s = new Score(), hit = (t: number, w: string, vn: number) => { rt.state.t = t; rt.contactLog.unshift({ t, vn, F: 1, hard: false, energy: 0, maxDefl: vn * 3, fenders: 1, hits: [{ with: w, t, vn }] }); rt.contactLog.length = Math.min(8, rt.contactLog.length); s.step(guideCtx(rt), rt, HULL); };
  assert.equal(line(s, rt, 'Contact')?.you, 'none');
  hit(20, 'fender', 0.05); for (let i = 0; i < 12; i++) hit(40 + i, 'fender', 0.01); hit(90, 'quay', 0.35);
  const a = line(s, rt, 'First touch')!, b = line(s, rt, 'Hardest touch')!; assert.equal(a.you, '5 cm/s on the fenders'); assert.equal(a.at, 20); assert.equal(a.verdict, 'OK'); assert.equal(b.you, '35 cm/s on quay'); assert.equal(b.at, 90); assert.equal(b.verdict, 'too fast');
  assert.equal(line(s, rt, 'Fender squeeze')!.verdict, 'overloaded'); assert.equal(overall(s.rows(guideCtx(rt), rt, false)), 'too fast'); assert.ok([20, 90].every(t => s.marks().includes(t)));
});
test('a landing in the model itself: the touch, the way in and the water, each at its time', () => {
  const rt = start(), sc = SCENARIOS.find(s => s.id === 'quai27')!, side = sc.mooringSide ?? -1, psi = 90 * DEG, s = new Score(); Object.assign(rt.state, { n: -22 + sc.fenders[0].n - 16, e: -200, psi, u: 0, v: side * 0.12, r: 0 });
  const tg = { n: rt.state.n + 22, e: -200, psi: 90, name: 'B' }; let t0 = NaN;
  for (let i = 0; i < 20 * 400 && !(rt.state.t > t0 + 10); i++) { rt.step(); if (Number.isNaN(t0) && rt.contactLog.length) t0 = rt.state.t; if (i % 2 === 0) { const d = Math.max(0.1, sc.fenders[0].n - rt.state.n - 16.1); s.step(guideCtx(rt, tg, [{ d, n: rt.state.n + 16.1, e: -200, pn: sc.fenders[0].n, pe: -200 }]), rt, HULL); } }
  assert.ok(Number.isFinite(t0), 'she never touched'); const f = line(s, rt, 'First touch')!; assert.ok(Math.abs(f.at! - t0) < 3 && /^\d+ cm\/s on the fenders$/.test(f.you), JSON.stringify(f));
  const c = line(s, rt, 'Closing speed on the way in')!; assert.ok(c.at! < t0 && c.verdict === undefined && /^\d+ cm\/s, \d+ m off$/.test(c.you), JSON.stringify(c)); assert.match(line(s, rt, 'Least water under her')!.you, /^\d+\.\d m$/); assert.equal(line(s, rt, 'Time')!.at, undefined);
});
test('taken back to an earlier moment, it knows nothing of what came after', () => {
  const rt = start('canal'), s = new Score(), rec = new Recorder(), go = (n: number) => { for (let i = 0; i < n; i++) { rt.step(); s.step(guideCtx(rt), rt, HULL); } }; go(100);
  const then = JSON.stringify(s.rows(guideCtx(rt), rt, false)), snap = rec.take(rt.state.t, [rt, s]); Object.assign(rt.state, { n: 600, e: 112, u: 1 }); go(200);
  assert.equal(line(s, rt, 'Took the ground')?.verdict, 'aground'); assert.equal(overall(s.rows(guideCtx(rt), rt, false)), 'aground'); assert.notEqual(JSON.stringify(s.rows(guideCtx(rt), rt, false)), then);
  Recorder.restore(snap); assert.equal(JSON.stringify(s.rows(guideCtx(rt), rt, false)), then); assert.equal(s.touches().length, 0);
});
test('the hardest line and the nearest ship, by name; moored ones and those far off do not count', () => {
  const rt = start(), s = new Score(); rt.state.psi = Math.PI / 2; const at = (n: number, label: string, moored = false) => ({ st: { ...rt.state, n: rt.state.n + n }, spec: SHIPS.spirit, hull: HULL, setup: { label, moored } });
  rt.traffic = [at(60, 'MOORED', true), at(150, 'FERRY'), at(3000, 'FAR')] as unknown as Runtime['traffic']; rt.lines = [{ state: 'fast', name: 'Head line 1', peakT: 0.9e6 }, { state: 'stowed', name: 'Spring', peakT: 5e6 }] as unknown as Runtime['lines']; s.step(guideCtx(rt), rt, HULL);
  const gap = 150 - SHIPS.spirit.B; assert.equal(line(s, rt, 'Nearest ship under way')!.you, `${gap.toFixed(0)} m, FERRY`); const l = line(s, rt, 'Hardest line')!; assert.equal(l.you, '90 % of its breaking load, Head line 1'); assert.equal(l.verdict, 'borderline');
});
test('the clear water between two hulls: side by side, end to end, and at an angle', () => {
  const box: [number, number][] = [[50, 0], [30, 10], [-50, 10], [-50, -10], [30, -10]], p = (n: number, e: number, psi = 0) => ({ n, e, psi, u: 0, v: 0, r: 0, t: 0, pods: [] }) as unknown as Parameters<typeof hullGap>[0];
  assert.ok(Math.abs(hullGap(p(0, 0), box, p(0, 50), box) - 30) < 1e-9); assert.ok(Math.abs(hullGap(p(0, 0), box, p(130, 0), box) - 30) < 1e-9); assert.ok(Math.abs(hullGap(p(0, 0), box, p(0, 100, -Math.PI / 2), box) - 40) < 1e-9);
});
console.log(`${pass} passed`);
