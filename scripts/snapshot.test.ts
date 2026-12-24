// Rewinding puts everything back as it was: from there the same orders give the same run, to the last bit
// (src/physics/snapshot.ts). Every place that needs no download, with whatever lives in it: gusts, tugs, lines,
// traffic, ice, a tow, dynamic positioning, bridges, flooding.
import assert from 'node:assert/strict';
import { makeTraffic } from '../src/physics/aitraffic';
import { buildHull, setHull } from '../src/physics/contact';
import { DEG, KN, SHIPS, setShip } from '../src/physics/ship';
import { makeState, type Command } from '../src/physics/sim';
import { IceState } from '../src/physics/ice';
import { DT, Runtime } from '../src/physics/runtime';
import { Recorder, Tape } from '../src/physics/snapshot';
import { Traffic } from '../src/physics/traffic';
import { SCENARIOS, currentField, depthAt, worldOf, type Scenario } from '../src/scenarios';

let pass = 0;
const test = (name: string, f: () => void) => { f(); pass++; console.log(`  ok   ${name}`); };
function start(sc: Scenario, ship = sc.ship ?? 'becancour') {
  const sp = setShip(ship); setHull(buildHull(sp.L, sp.B, sp.xg, sp.LOA));
  const st = makeState(sp, sc.start.n, sc.start.e, sc.start.psi, sc.start.kn), cmd: Command = { pods: sp.pods.map(() => ({ alpha: 0, rpm: 0.3 })), bt: 0, mode: 'twin' };
  const rt = new Runtime(sp, st, cmd, { windSpeed: 22 * KN, windFrom: sc.windFrom * DEG, gusts: true, current: currentField(sc, sc.currentKn, sc.currentSet), depth: sc.depth },
    { obstacles: sc.obstacles, fenders: sc.fenders, bollards: sc.bollards, depthAt: depthAt(sc), bridges: sc.bridges, mooringSide: sc.mooringSide ?? (sc.bollards.length ? -1 : undefined), tugSide: sp.towPoints ? undefined : sc.tugSide, tugBP: sc.tugBP });
  if (sc.escort) rt.attachEscort(sc.escort, SHIPS[sc.escort.ship]);
  if (sc.dpScript) rt.dpScript = sc.dpScript.map(x => ({ ...x }));
  if (sc.traffic) rt.traffic = sc.traffic.map(t => new Traffic(SHIPS[t.ship], t));
  if (sc.ice) rt.ice = new IceState(sc.ice);
  rt.traffic.push(...makeTraffic(`snap|${sc.id}`, worldOf(sc), { n: st.n, e: st.e, spec: sp }, 'busy', 5));
  rt.damageOn = true;
  return rt;
}
/** Orders by the clock: the same at the same time, however often they are given. */
function watch(rt: Runtime, seconds: number) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const t = rt.state.t, k = Math.floor(t / 7);
    rt.cmd.pods.forEach((p, j) => { p.rpm = Math.sin(k * 1.3 + j) * 0.7; p.alpha = Math.cos(k * 0.7 + j) * 0.5; }); rt.cmd.bt = Math.sin(k * 2.1);
    rt.tugs.forEach((g, j) => (g.order = Math.sin(k + j)));
    if (Math.abs(t - 41) < DT / 2) { rt.allLines(0, 'pass'); rt.anchor(0, 'letgo'); }
    if (Math.abs(t - 48) < DT / 2) rt.allLines(0, 'heave');
    rt.step();
  }
}
const all = (rt: Runtime) => JSON.stringify([rt.state, rt.cmd, rt.lines, rt.anchors, rt.tugs, rt.alerts, rt.contactLog, rt.trail, rt.damage, rt.sensors, rt.gust, rt.roll, rt.traffic.map(t => t.st), rt.dps?.integ, rt.dps?.refs, rt.escort?.st, rt.escort?.line, rt.ice], (_, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));

test('thirty seconds back, and the same orders again, is the same run in every place', () => {
  const places = SCENARIOS.filter(s => !s.needsData); assert.ok(places.length >= 10, `${places.length} places`);
  for (const sc of places) {
    const rt = start(sc), rec = new Recorder(); watch(rt, 30);
    const snap = rec.take(rt.state.t, [rt]), then = all(rt); watch(rt, 30); const once = all(rt); assert.notEqual(once, then, `${sc.id}: nothing happened`);
    Recorder.restore(snap); assert.equal(all(rt), then, `${sc.id}: not put back`);
    watch(rt, 30); assert.equal(all(rt), once, `${sc.id}: it went another way`);
  }
});
test('ten times over from the same moment, and from another in between', () => {
  const rt = start(SCENARIOS.find(s => s.id === 'quai27')!), rec = new Recorder(); watch(rt, 35);
  const a = rec.take(0, [rt]); watch(rt, 10); const b = rec.take(0, [rt]), atB = all(rt); watch(rt, 10); const end = all(rt);
  for (let i = 0; i < 10; i++) { Recorder.restore(i % 2 ? a : b); if (i % 2) { watch(rt, 10); assert.equal(all(rt), atB); } watch(rt, 10); assert.equal(all(rt), end); }
});
test('it writes back into the same objects, new ones and dropped ones included', () => {
  const inner = { x: 1 }, o: Record<string, unknown> = { a: inner, m: new Map([['k', 1]]), s: new Set([inner]), f: new Float64Array([1, 2]), l: [1, 2, 3] }, snap = new Recorder().take(0, [o]), keep = { ...o };
  inner.x = 2; o.a = { x: 9 }; o.extra = 1; delete o.s; (o.m as Map<string, number>).set('j', 2); (o.f as Float64Array)[0] = 7; (o.l as number[]).push(4);
  Recorder.restore(snap); assert.equal(inner.x, 1); assert.deepEqual(Object.keys(o).sort(), ['a', 'f', 'l', 'm', 's']); for (const k in keep) assert.equal(o[k], keep[k]);
  assert.equal((o.m as Map<string, number>).size, 1); assert.equal((o.f as Float64Array)[0], 1); assert.deepEqual(o.l, [1, 2, 3]);
});
test('the tape: twice a second, three minutes, cut where she goes on from', () => {
  const o = { t: 0 }, tape = new Tape(); for (let i = 0; i <= 20 * 400; i++) { o.t = i * 0.05; tape.step(o.t, () => [o]); }
  assert.equal(tape.moments.length, 361); assert.equal(Math.round(tape.reach(400)), 180); assert.equal(Math.round(tape.at(370)!.t * 2) / 2, 370); assert.equal(Math.round(tape.at(0)!.t), 220);
  Recorder.restore(tape.at(370)!); assert.ok(Math.abs(o.t - 370) < 0.51); tape.cut(o.t); assert.equal(tape.moments.at(-1)!.t, o.t); assert.ok(Math.abs(tape.reach(o.t) - 150) < 1);
});
test('what led up to a moment that is spoken of stays, however long ago, and goes when it is no longer', () => {
  const o = { t: 0 }, tape = new Tape(); let marks = [50]; const to = (a: number, b: number) => { for (let i = a * 20; i <= 20 * b; i++) { o.t = i * 0.05; tape.step(o.t, () => [o], () => marks); } };
  to(0, 600); assert.ok(tape.has(50) && tape.has(36) && !tape.has(100) && !tape.has(30)); assert.equal(Math.round(tape.reach(600)), 180); assert.ok(Math.abs(tape.at(50)!.t - 50) < 0.51); assert.ok(tape.moments.length < 361 + 40, `${tape.moments.length}`);
  Recorder.restore(tape.at(50)!); assert.ok(Math.abs(o.t - 50) < 0.51); tape.cut(o.t); assert.ok(!tape.has(60) && tape.has(45)); to(50, 300); assert.ok(tape.has(50)); marks = [300]; to(300, 301); assert.ok(!tape.has(50) && tape.has(300));
});
test('it is light: a few megabytes at the most, and a moment is noted in a millisecond or so', () => {
  const rt = start(SCENARIOS.find(s => s.id === 'quai27')!), tape = new Tape(); let ms = 0;
  for (let i = 0; i < 360; i++) { watch(rt, 0.5); const t0 = performance.now(); tape.step(rt.state.t, () => [rt]); ms += performance.now() - t0; }
  const notes = new Set(tape.moments.flatMap(m => m.notes)), mb = ([...notes].reduce((a, n) => a + 40 + 16 * n.v.length, 0) + 8 * tape.moments.reduce((a, m) => a + m.notes.length, 0)) / 1e6;
  console.log(`       ${tape.moments.length} moments, ${mb.toFixed(1)} MB, ${(ms / 360).toFixed(2)} ms each, ${tape.moments.at(-1)!.notes.length} objects`); assert.ok(mb < 12, `${mb} MB`); assert.ok(ms / 360 < 5, `${ms / 360} ms`);
});
console.log(`${pass} passed`);
