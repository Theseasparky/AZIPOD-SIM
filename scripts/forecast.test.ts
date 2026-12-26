// The forecast against the simulation it forecasts, with what the app itself hands the forecast (src/forecast.ts): every
// ship and every order, shallow water, and the boats lying in their berths. An order left out, or a step too coarse for
// a small craft's shafts, shows here as metres.
import assert from 'node:assert/strict';
import { forecastJob } from '../src/forecast';
import { buildHull, setHull } from '../src/physics/contact';
import { engines, helm, isHelmShip } from '../src/physics/pilot';
import { margin, runPrediction, type ScenarioWorld } from '../src/physics/predict';
import { DT, Runtime } from '../src/physics/runtime';
import { DEG, KN, SHIPS, setShip } from '../src/physics/ship';
import { makeState, type Command } from '../src/physics/sim';
import { initialOrders } from '../src/physics/startorders';
import { Traffic } from '../src/physics/traffic';
import { SCENARIOS } from '../src/scenarios';

let pass = 0;
const test = (name: string, f: () => void) => { f(); pass++; console.log(`  ok   ${name}`); };
const trials = SCENARIOS.find(s => s.id === 'trials')!;
function run(id: string, kn: number, depth: number | ((n: number) => number) = Infinity, boat?: Traffic, held?: (rt: Runtime) => void) {
  const sp = setShip(id); setHull(buildHull(sp.L, sp.B, sp.xg, sp.LOA));
  const st = makeState(sp, 0, 0, 0, kn), rpm = Math.min(1, kn / sp.vmaxKn), cmd: Command = { pods: sp.pods.map(() => ({ alpha: 0, rpm })), bt: 0, ...(sp.sternThruster ? { sbt: 0 } : {}), mode: 'twin' };
  st.pods.forEach(p => (p.rpm = rpm));
  initialOrders(sp, kn).forEach((o, i) => { if (o) { Object.assign(cmd.pods[i], o); st.pods[i].rpm = o.rpm; if (o.pitch !== undefined) st.pods[i].pitch = o.pitch; if (o.bucket !== undefined) st.pods[i].bucket = o.bucket; } });
  const sw: ScenarioWorld = { obstacles: [], fenders: [], bollards: [], depthAt: typeof depth === 'number' ? () => depth : depth, current: () => () => [0, 0] };
  const rt = new Runtime(sp, st, cmd, { windSpeed: held ? 20 * KN : 0, windFrom: 90 * DEG, gusts: false, current: () => [0, 0], depth: sw.depthAt(0, 0) }, { obstacles: [], fenders: [], bollards: [], depthAt: sw.depthAt });
  if (held) held(rt); else rt.dps = null;   // orders by hand: a DP ship's computer would give its own
  if (boat) rt.traffic = [boat];
  while (rt.state.t < 5 - 1e-6) rt.step(DT);
  return { rt, sw };
}
/** How far the forecast is out after H seconds [m, °], and how far she went and turned [m, °]. */
function out(id: string, kn: number, H: number, order: (c: Command) => void, depth?: number) {
  const { rt, sw } = run(id, kn, depth); order(rt.cmd);
  const [t] = runPrediction(rt.spec, forecastJob(rt, trials, { id: 1, onboard: false, horizon: H, alts: ['current'], curKn: 0, curSet: 0 }), sw), p = t.poses.at(-1)!, t0 = rt.state.t, psi0 = rt.state.psi;
  while (rt.state.t < t0 + H - 1e-6) rt.step(DT);
  return { m: Math.hypot(p.n - rt.state.n, p.e - rt.state.e), deg: Math.abs(p.psi - rt.state.psi) / DEG, run: t.dist, swung: Math.abs(rt.state.psi - psi0) / DEG };
}
type Order = [string, number, (id: string) => (c: Command) => void];
const ORDERS: Order[] = [
  ['as she goes', 0.4, () => () => {}],
  ['a turn', 0.4, id => c => { if (isHelmShip(SHIPS[id])) helm(SHIPS[id], c, 20 * DEG); else c.pods.forEach(p => (p.alpha = -20 * DEG)); }],
  ['faster', 0.3, id => c => engines(SHIPS[id], c, 0.8)], ['astern', 0.4, id => c => engines(SHIPS[id], c, -0.5)],
  ['every thruster', 0, () => c => { c.bt = 1; if (c.sbt !== undefined) c.sbt = 1; }],
];
test('every ship, every kind of order: a minute ahead the forecast is within 3 m and 3 % of the way she makes, and 3° and 3 % of the angle she turns', () => {
  const bad: string[] = [];
  for (const id of Object.keys(SHIPS)) for (const [name, k, order] of ORDERS) { const e = out(id, k * SHIPS[id].vmaxKn, 60, order(id)); if (e.m > 3 + 0.03 * e.run || e.deg > 3 + 0.03 * e.swung) bad.push(`${id}, ${name}: ${e.m.toFixed(1)} m of ${e.run.toFixed(0)}, ${e.deg.toFixed(1)}° of ${e.swung.toFixed(0)}`); }
  assert.deepEqual(bad, []);
});
test('a ship being held: with 20 kn of wind abeam, on the joystick or her DP system, she is within 3 m and 1° of the forecast two minutes ahead', () => {
  const HELD: [string, (rt: Runtime) => boolean, (rt: Runtime) => void][] = [
    ['POS HOLD', rt => rt.canJoy, rt => { rt.setLever('joy'); rt.setPosHold(true); }],
    ['pushed sideways on HDG HOLD', rt => rt.canJoy, rt => { rt.setLever('joy'); rt.joy = { x: 0.5, y: 0, r: 0 }; }],
    ['DP', rt => !!rt.dps, rt => rt.dps!.setMode('auto', rt.sensors.out.est)],
    ['DP, sent 20 m ahead', rt => !!rt.dps, rt => { rt.dps!.setMode('auto', rt.sensors.out.est); rt.dps!.move(20, 0, 0); }],
  ];
  const bad: string[] = []; let n = 0;
  for (const id of Object.keys(SHIPS)) for (const [name, can, order] of HELD) {
    let fits = true; const { rt, sw } = run(id, 0, Infinity, undefined, r => { fits = can(r); if (fits) order(r); }); if (!fits) continue; n++;
    while (rt.state.t < 20 - 1e-6) rt.step(DT);
    const [t] = runPrediction(rt.spec, forecastJob(rt, trials, { id: 1, onboard: false, horizon: 120, alts: ['current'], curKn: 0, curSet: 0 }), sw), p = t.poses[120];
    while (rt.state.t < 140 - 1e-6) rt.step(DT);
    const m = Math.hypot(p.n - rt.state.n, p.e - rt.state.e), deg = Math.abs(p.psi - rt.state.psi) / DEG; if (m > 3 || deg > 1) bad.push(`${id}, ${name}: ${m.toFixed(1)} m, ${deg.toFixed(1)}°`);
  }
  assert.deepEqual(bad, []); assert.ok(n >= 12, `${n} held`);
});
test('a small craft’s light shaft runs steadily at the speed ordered: it does not jump to and fro from step to step', () => {
  const bad: string[] = [];
  for (const id of ['my40', 'my50', 'gb42', 'my90', 'superyacht']) for (const k of [0.35, 0.6, 1]) {
    const { rt } = run(id, k * SHIPS[id].vmaxKn); engines(SHIPS[id], rt.cmd, k); while (rt.state.t < 60 - 1e-6) rt.step(DT);
    let was = rt.state.pods[0].rpm, most = 0; for (let i = 0; i < 40; i++) { rt.step(DT); most = Math.max(most, Math.abs(rt.state.pods[0].rpm - was)); was = rt.state.pods[0].rpm; }
    if (most > 1e-3) bad.push(`${id} at ${k}: ${most.toFixed(3)} a step`);
  }
  assert.deepEqual(bad, []);
});
test('the margin: in gusts, with the sensors and the model the bridge has, she ends inside it 19 times out of 20 or better, and nine times of ten in any one case', () => {
  const at = [60, 120], bad: string[] = []; let inside = 0, all = 0;
  for (const id of ['spirit', 'my50', 'ropax']) for (const onboard of [true, false]) for (const [name, kn, angle] of [['drifting', 0, 0], ['turning', 0.35, 20]] as const) {
    let ok = 0, n = 0;
    for (let s = 0; s < 8; s++) {
      const { rt, sw } = run(id, kn * SHIPS[id].vmaxKn); Object.assign(rt.env, { windSpeed: 20 * KN, windFrom: (40 + 50 * s) * DEG, gusts: true }); Object.assign(rt.gust, { seed: 1000 + 7919 * s });
      if (isHelmShip(rt.spec)) helm(rt.spec, rt.cmd, angle * DEG); else rt.cmd.pods.forEach(p => (p.alpha = angle * DEG));
      while (rt.state.t < 40 - 1e-6) rt.step(DT);
      const job = forecastJob(rt, trials, { id: 1, onboard, horizon: 120, alts: ['current'], curKn: 0, curSet: 0, margin: true }), [t] = runPrediction(rt.spec, job, sw), m = margin(rt.spec, job, sw, t);
      for (const h of at) { while (rt.state.t < 40 + h - 1e-6) rt.step(DT); const p = t.poses[h], end = (q: { n: number; e: number; psi: number }, k: number) => { const x = k * rt.spec.L - rt.spec.xg; return [q.n + x * Math.cos(q.psi), q.e + x * Math.sin(q.psi)]; };
        const off = Math.max(...[0.5, -0.5].map(k => { const a = end(p, k), b = end(rt.state, k); return Math.hypot(a[0] - b[0], a[1] - b[1]); })); n++; if (off <= m[h]) ok++; }
    }
    inside += ok; all += n; if (ok < 0.875 * n) bad.push(`${id}, ${name}, ${onboard ? 'on-board' : 'ideal'}: ${ok} of ${n}`);
  }
  assert.deepEqual(bad, []); assert.ok(inside >= 0.95 * all, `${inside} of ${all}`);
});
test('the margin is next to nothing in still air with a perfect forecast, and wider the further ahead', () => {
  const { rt, sw } = run('spirit', 0), job = forecastJob(rt, trials, { id: 1, onboard: false, horizon: 120, alts: ['current'], curKn: 0, curSet: 0, margin: true }), [t] = runPrediction(rt.spec, job, sw), m = margin(rt.spec, job, sw, t);
  assert.ok(m.at(-1)! < 1.5, `${m.at(-1)}`); rt.env.windSpeed = 20 * KN; rt.env.gusts = true;
  const g = margin(rt.spec, { ...job, wind: { V: 20 * KN, from: 1 }, unsure: { gusts: true, sensors: 'real' } }, sw, t); assert.ok(g.every((x, i) => !i || x >= g[i - 1]) && g[120] > 5 * g[10], `${g[10]} ${g[120]}`);
});
test('shallow water: with 20, 30 and 50 % of her draught under her, a turn three minutes ahead is within 2 m and 0.5 % of the way she makes, and 1°', () => {
  const bad: string[] = [];
  for (const id of ['spirit', 'lady', 'becancour', 'kvlcc2', 'ropax']) for (const k of [1.2, 1.3, 1.5]) { const e = out(id, 0.45 * SHIPS[id].vmaxKn, 180, ORDERS[1][2](id), k * SHIPS[id].T); if (e.m > 2 + 0.005 * e.run || e.deg > 1) bad.push(`${id} at ${k} draughts: ${e.m.toFixed(1)} m of ${e.run.toFixed(0)}, ${e.deg.toFixed(1)}°`); }
  assert.deepEqual(bad, []);
});
test('squat counts for the grounding warning: a shoal she would clear stopped is under her at speed', () => {
  for (const id of ['spirit', 'kvlcc2']) {
    const T = SHIPS[id].T, { rt, sw } = run(id, 9, n => (n > 400 ? T + 0.15 : 3 * T));
    const [t] = runPrediction(rt.spec, forecastJob(rt, trials, { id: 1, onboard: false, horizon: 150, alts: ['current'], curKn: 0, curSet: 0 }), sw), t0 = rt.state.t;
    while (rt.state.t < t0 + 150 && !rt.aground) rt.step(DT);
    assert.ok(t.groundT !== null && rt.aground, `${id}: forecast ${t.groundT}, simulated ${rt.aground}`); assert.ok(Math.abs(t.groundT - (rt.state.t - t0)) < 4, `${id}: forecast ${t.groundT} s, simulated ${(rt.state.t - t0).toFixed(1)} s`);
  }
});
test('a boat lying in her berth is in the way: the forecast says when, and what', () => {
  for (const id of ['my40', 'my50', 'my90']) {
    const boat = new Traffic(SHIPS.my50, { ship: 'my50', label: 'Moored yacht 1', start: { n: 70, e: 1, psi: 90, kn: 0 }, moored: true }), { rt, sw } = run(id, 3, Infinity, boat), t0 = rt.state.t;
    const [t] = runPrediction(rt.spec, forecastJob(rt, trials, { id: 1, onboard: false, horizon: 60, alts: ['current'], curKn: 0, curSet: 0 }), sw);
    while (rt.state.t < t0 + 60 && !rt.contactLog.length) rt.step(DT);
    assert.ok(t.contactT !== null && rt.contactLog.length, `${id}: forecast ${t.contactT}, simulated ${rt.contactLog.length} touches`);
    assert.ok(Math.abs(t.contactT - (rt.state.t - t0)) <= 2.5, `${id}: forecast ${t.contactT} s, simulated ${(rt.state.t - t0).toFixed(1)} s`); assert.equal(t.hit?.with, 'collision with Moored yacht 1');
  }
});
test('a ship under way is not in it: her track is not known (the AIS list warns of her)', () => {
  const { rt } = run('my50', 3, Infinity, new Traffic(SHIPS.my50, { ship: 'my50', label: 'OTHER', start: { n: 70, e: 0, psi: 90, kn: 3 } }));
  assert.equal(forecastJob(rt, trials, { id: 1, onboard: false, horizon: 60, alts: ['current'], curKn: 0, curSet: 0 }).boats, undefined);
});
console.log(`${pass} passed`);
