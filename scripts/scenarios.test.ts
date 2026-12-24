// Every place as it opens, with her own ship, from the chart on disk: she starts where she is put, touches nothing
// for ten seconds with nobody at the levers, is not told of a contact at once, and lies clear at the berth she makes for.
import assert from 'node:assert/strict';
import { berthPose } from '../src/physics/berths';
import { buildHull, contactForces, hullWorld, setHull, type ContactInfo } from '../src/physics/contact';
import { IceState } from '../src/physics/ice';
import { makeLines, pickBollard } from '../src/physics/mooring';
import { runPrediction } from '../src/physics/predict';
import { DT, Runtime } from '../src/physics/runtime';
import { DEG, KN, SHIPS, setShip } from '../src/physics/ship';
import { makeState, type Command } from '../src/physics/sim';
import { initialOrders } from '../src/physics/startorders';
import { Traffic } from '../src/physics/traffic';
import { SCENARIOS, berthFor, currentField, currentNow, depthAt, indexOf, refBerth, safeStart, waterOf, type Scenario } from '../src/scenarios';
import { ensureScenario } from '../src/scenes/loaders';
import { DONE } from '../src/outcome';

let pass = 0;
const test = (name: string, f: () => void) => { f(); pass++; console.log(`  ok   ${name}`); };
const own = (s: Scenario) => SHIPS[s.ship ?? 'becancour'];
/** The run as the app opens it (loadScenario in src/main.ts). */
function open(sc: Scenario) {
  const sp = setShip(sc.ship ?? 'becancour'); setHull(buildHull(sp.L, sp.B, sp.xg, sp.LOA));
  if (sc.berthFace) sc.berth = berthFor(sc, sp.B, 0);
  else if (sc.pose) { const p = sc.pose(sp); sc.berth = { n: p.n, e: p.e, psi: p.psi }; sc.mooringSide = p.side; }
  const { n, e, psi, kn } = sc.start, st = makeState(sp, n, e, psi, kn), rpm = Math.min(1, kn / sp.vmaxKn), cmd: Command = { pods: sp.pods.map(() => ({ alpha: 0, rpm })), bt: 0, mode: 'twin' };
  st.pods.forEach(p => (p.rpm = rpm));
  initialOrders(sp, kn).forEach((o, i) => { if (o) { Object.assign(cmd.pods[i], o); st.pods[i].rpm = o.rpm; if (o.pitch !== undefined) st.pods[i].pitch = o.pitch; if (o.bucket !== undefined) st.pods[i].bucket = o.bucket; } });
  if (sp.sternThruster) cmd.sbt = 0;
  const water = waterOf(sc, () => st.t), base = currentField(sc, sc.currentKn, sc.currentSet), slack = () => { const c = currentNow(sc, sc.currentKn, sc.currentSet, st.t).kn; return sc.currentKn ? c / sc.currentKn : 0; };
  const rt = new Runtime(sp, st, cmd, { windSpeed: sc.windKn * KN, windFrom: sc.windFrom * DEG, gusts: sc.gusts, current: sc.tidalStream ? (a, b) => { const f = slack(), c = base(a, b); return [c[0] * f, c[1] * f]; } : base, depth: sc.depth },
    { obstacles: sc.obstacles, fenders: sc.fenders, bollards: sc.bollards, depthAt: water?.depthAt ?? depthAt(sc), tugBP: sc.tugBP, bridges: sc.bridges, bridgeLevel: () => water?.level('outer') ?? sc.tide ?? 0, ...(water ? { lock: water.lock ?? undefined } : {}),
      mooringSide: sc.berthRef?.side ?? sc.mooringSide ?? (sc.bollards.length ? -1 : undefined), tugSide: sp.towPoints ? undefined : sc.tugSide });
  if (sc.linesBoth) rt.setMooringSide(0);
  if (sc.moored) rt.moor();
  if (sc.escort) rt.attachEscort(sc.escort, SHIPS[sc.escort.ship]);
  if (sc.dpScript) rt.dpScript = sc.dpScript.map(x => ({ ...x }));
  if (sc.traffic) rt.traffic = sc.traffic.map(t => new Traffic(SHIPS[t.ship], t));
  if (sc.ice) rt.ice = new IceState(sc.ice);
  return rt;
}
/** When the predictor sees her touch something, with the levers as they stand [s]. */
function contactAhead(sc: Scenario, rt: Runtime) {
  const c = currentNow(sc, sc.currentKn, sc.currentSet, rt.state.t);
  const job = { id: 1, shipId: rt.spec.id, onboard: false, state: rt.state, cmd: rt.cmd, wind: { V: rt.env.windSpeed, from: rt.env.windFrom }, current: null, scenarioId: sc.id, curKn: c.kn, curSet: c.set, depth: sc.depth,
    lines: rt.lines.map(l => ({ fair: l.fair, bollard: l.bollard, L0: l.L0, state: l.state, bp: l.state === 'fast' ? sc.bollards[l.bollard] : undefined })), ext: { ...rt.world.ext! }, horizon: 60, alts: ['current' as const] };
  return runPrediction(rt.spec, job, { obstacles: sc.obstacles, fenders: sc.fenders, bollards: sc.bollards, depthAt: rt.harbour.depthAt!, current: (kn, set) => currentField(sc, kn, set), index: indexOf(sc) })[0].contactT;
}

for (const s of SCENARIOS) await ensureScenario(s);

test('she starts where the place puts her: water enough, and clear of every quay', () => {
  for (const s of SCENARIOS) { const sp = own(s), r = safeStart(s, sp.LOA, sp.B, sp.T); assert.deepEqual([r.moved, r.floats, r.room], [0, true, true], `${s.id}: moved ${r.moved.toFixed(0)} m`); }
});
test('ten seconds with nobody at the levers, and nothing is touched; no contact within 20 s is predicted at the start', () => {
  const bad: string[] = [];
  for (const s of SCENARIOS) {
    const rt = open(s), c = contactAhead(s, rt); if (c !== null && c < 20) bad.push(`${s.id}: contact predicted in ${c} s`);
    while (rt.state.t < 10 && !rt.contactLog.length && !rt.aground) rt.step(DT);
    if (rt.contactLog.length || rt.aground) bad.push(`${s.id}: ${rt.aground ? 'aground' : `touches ${rt.contactLog[0].hits[0]?.with}`} at ${rt.state.t.toFixed(1)} s`);
  }
  assert.deepEqual(bad, []);
});
test('free practice in a marina starts stopped, out of gear', () => {
  for (const s of SCENARIOS.filter(s => /^(aci|mbm|dk|ftl)-practice$/.test(s.id))) { assert.equal(s.start.kn, 0, s.id); assert.ok(initialOrders(own(s), 0).every(o => o!.rpm === 0), s.id); }
});
test('a boat’s levers start in gear only where idling is nearer her speed than coasting', () => {
  const at = (kn: number) => initialOrders(SHIPS.my50, kn)[0]!.rpm; assert.equal(at(0), 0); assert.equal(at(1.5), 0); assert.ok(at(4) > 0); assert.ok(initialOrders(SHIPS['push-convoy'], 4)[0]!.rpm > 0);
});
test('at the mark of the berth she makes for she lies clear of everything, afloat, and at a quay on the chart all six lines reach', () => {
  const bad: string[] = []; let n = 0;
  for (const s of SCENARIOS) {
    const sp = own(s), b = refBerth(s, sp); if (!b && !s.berth && !s.berthFace && !s.pose) continue;
    setShip(sp.id); setHull(buildHull(sp.L, sp.B, sp.xg, sp.LOA)); n++;
    const p = b ? berthPose(b, s.berthRef!.side, sp, s.berthRef!.along) : s.pose?.(sp) ?? berthFor(s, sp.B, 0)!, st = makeState(sp, p.n, p.e, p.psi, 0), ci: ContactInfo = { active: false, points: [], fenders: [] }, idx = indexOf(s), d = depthAt(s);
    contactForces(st, s.obstacles, s.fenders, ci, idx); for (const q of ci.points) if (q.with) bad.push(`${s.id}: she lies in the ${q.with}`); for (const f of ci.fenders) if (f.defl > 0.05) bad.push(`${s.id}: ${(f.defl * 100).toFixed(0)} cm into a fender`);
    const least = Math.min(d(st.n, st.e), ...hullWorld(st).map(([a, c]) => d(a, c))); if (least < 1.05 * sp.T) bad.push(`${s.id}: ${least.toFixed(1)} m under her`);
    const none = !b ? [] : makeLines(sp.L, sp.B, sp.xg, s.berthRef!.side).filter(l => pickBollard(st, l, s.bollards, idx) < 0); if (none.length) bad.push(`${s.id}: no bollard for ${none.map(l => l.name).join(', ')}`);
  }
  assert.deepEqual(bad, []); assert.ok(n >= 25, `${n} berths`);
});
test('every place says what to do and how hard it is, and every place but free practice and the open water can be done', () => {
  const open = SCENARIOS.filter(s => !s.berth && !s.berthRef && !DONE[s.id]?.when).map(s => s.id);
  for (const s of SCENARIOS) { assert.ok(s.goal, `${s.id}: no goal`); assert.ok(s.level, `${s.id}: no level`); assert.ok(open.includes(s.id) || s.mins, `${s.id}: no time`); }
  assert.deepEqual(open, ['aci-practice', 'mbm-practice', 'dk-practice', 'ftl-practice', 'rotor', 'trials']);
});
console.log(`${pass} passed`);
