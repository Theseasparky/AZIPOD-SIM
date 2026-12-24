// How a run is put into words, and when a place is done (src/outcome.ts).
import assert from 'node:assert/strict';
import { DONE, Watch, contactText, landing, onHerLines, thing, tolFor, touchText, wayTo, worst, type Target } from '../src/outcome';
import { SCENARIOS } from '../src/scenarios';
import { SHIPS } from '../src/physics/ship';
import type { Track } from '../src/physics/predict';
import type { ContactEvent, Runtime } from '../src/physics/runtime';
import { METRICS, overall } from '../src/guide/exercises';
import type { Ctx } from '../src/guide/context';

let pass = 0;
const test = (name: string, f: () => void) => { f(); pass++; console.log(`  ok   ${name}`); };
const boat = SHIPS.my50, ship = SHIPS.spirit;
const traffic = [{ setup: { label: 'Moored yacht 3', moored: true } }, { setup: { label: 'CATALINA FERRY' } }] as unknown as Runtime['traffic'];
const ev = (hits: [string, number][], energy = 5e3, maxDefl = 0.2): ContactEvent => ({ t: 10, vn: Math.max(...hits.map(h => h[1])), F: 1, hard: true, energy, maxDefl, fenders: 0, hits: hits.map(([w, vn], i) => ({ with: w, t: 10 + i, vn })) });

test('a contact names what was touched; under 10 cm/s she never “struck” it', () => {
  const say = (hits: [string, number][], home = false, e = 5e3) => contactText(ev(hits, e), traffic, home).text;
  assert.equal(say([['collision with Moored yacht 3', 0.5]]), 'Struck moored yacht: 50 cm/s, 5 kJ');
  assert.equal(say([['collision with CATALINA FERRY', 1]]), 'Struck CATALINA FERRY: 100 cm/s, 5 kJ');
  assert.equal(say([['quay', 0.3]]), 'Struck quay: 30 cm/s, 5 kJ');
  assert.equal(say([['finger', 0]], false, 0), 'Alongside finger pier: 0 cm/s');
  assert.equal(say([['pontoon', 0.06]]), 'Alongside pontoon: 6 cm/s');
  assert.equal(say([['quay', 0.05]]), 'Touched quay: 5 cm/s'); assert.equal(say([['quay', 0.05]], true), 'Alongside quay: 5 cm/s');
  assert.equal(say([['collision with Moored yacht 3', 0.05]], true), 'Touched moored yacht: 5 cm/s');
  assert.equal(say([['fender', 0.06]]), 'Landed gently: 6 cm/s, 5 kJ, fender 20 %');
  for (let v = 0; v < 0.0999; v += 0.01) for (const w of ['quay', 'finger', 'bank', 'collision with Moored yacht 3']) assert.doesNotMatch(say([[w, v]]), /struck/i);
  assert.equal(worst(ev([['finger', 0.04], ['collision with Moored yacht 3', 0.5], ['fender', 0.9]]))!.with, 'collision with Moored yacht 3');
  assert.equal(thing('Las Olas Boulevard'), 'Las Olas Boulevard');
});
test('the touches of a run: the first, and the hardest where that was another', () => {
  assert.equal(touchText([], traffic), 'No contact');
  assert.equal(touchText([ev([['finger', 0.03]])], traffic), 'Touched finger pier at 3 cm/s');
  assert.equal(touchText([ev([['finger', 0.03], ['collision with Moored yacht 3', 0.4]])], traffic), 'First touch 3 cm/s on finger pier, hardest 40 cm/s on moored yacht');
  assert.equal(touchText([ev([['finger', 0.03]])], traffic, 20), 'No contact');
});
test('the touch ahead is a landing at her own berth, slowly, and nowhere else', () => {
  const tg: Target = { n: 0, e: 0, psi: 0, name: 'B' }, tr = (n: number, e: number, psi: number, vn: number, w?: string): Track => ({ alt: 'current', poses: [{ t: 20, n, e, psi, u: 0, v: 0, r: 0 }], stopT: null, stopDist: 0, dist: 0, contactT: 20, groundT: null, hit: { with: w, vn } });
  assert.ok(landing(tr(0, 0.3, 0.02, 0.05, 'finger'), tg, boat)); assert.ok(!landing(tr(0, 0.3, 0.02, 0.2, 'finger'), tg, boat));
  assert.ok(landing(tr(20, 1, 0, 0.07), tg, ship)); assert.ok(!landing(tr(20, 1, 0, 0.5), tg, ship));
  assert.ok(!landing(tr(200, 1, 0, 0.05), tg, ship)); assert.ok(!landing(tr(0, 1, 1, 0.05), tg, ship)); assert.ok(!landing(tr(0, 0, 0, 0.05), null, ship));
  assert.ok(!landing(tr(0, 0, 0, 0.05, 'collision with Moored yacht 3'), tg, boat));
});
test('moored, a nudge against the fenders is no contact to warn of; a knock, another ship or one line only still is', () => {
  const tr = (vn: number, w?: string) => ({ alt: 'current', poses: [{ t: 0, n: 0, e: 0, psi: 0, u: 0, v: 0, r: 0 }], contactT: 12, hit: { with: w, vn } }) as unknown as Track;
  const rt = (n: number, v = 0.02) => ({ state: { u: 0, v }, lines: Array.from({ length: 4 }, (_, i) => ({ state: i < n ? 'fast' : 'stowed' })) }) as unknown as Runtime;
  assert.ok(onHerLines(tr(0.04), rt(4))); assert.ok(onHerLines(tr(0.04, 'quay'), rt(2)));
  assert.ok(!onHerLines(tr(0.2), rt(4))); assert.ok(!onHerLines(tr(0.04, 'collision with X'), rt(4))); assert.ok(!onHerLines(tr(0.04), rt(1))); assert.ok(!onHerLines(tr(0.04), rt(4, 0.3)));
});
test('berthed: at the mark and stopped, for five seconds, and only once; lines where they are asked for', () => {
  const tg: Target = { n: 100, e: 50, psi: 90, name: 'B' }, st = { t: 0, n: 100, e: 50.5, psi: Math.PI / 2 + 0.05, u: 0.02, v: 0, r: 0 }, lines = [{ state: 'fast' }, { state: 'stowed' }];
  const rt = { state: st, spec: boat, lines, aground: false } as unknown as Runtime, w = new Watch({}), go = (s: Watch, n: number) => { let k = 0; for (let i = 0; i < n; i++) { st.t += 1; if (s.step(rt, tg, null)) k++; } return k; };
  assert.equal(go(w, 4), 0); assert.equal(go(w, 30), 1); st.u = 0.5; assert.equal(go(new Watch({}), 30), 0); st.u = 0; st.n = 103; assert.equal(go(new Watch({}), 30), 0); st.n = 100;
  assert.equal(go(new Watch({ lines: 2 }), 30), 0); lines[1].state = 'fast'; assert.equal(go(new Watch({ lines: 2 }), 30), 1);
  assert.equal(new Watch({}).step(rt, null, null), false); assert.ok(tolFor(ship).along > tolFor(boat).along && tolFor(ship).hdg < tolFor(boat).hdg);
});
test('every place that promises an end has one', () => {
  for (const id of Object.keys(DONE)) { const s = SCENARIOS.find(x => x.id === id); assert.ok(s, id); assert.ok(!DONE[id].when || DONE[id].said, `${id} says nothing`); }
  const open = SCENARIOS.filter(s => !s.berth && !s.berthRef && !s.berthFace && !s.pose && !DONE[s.id]?.when).map(s => s.id);
  assert.deepEqual(open, ['aci-practice', 'mbm-practice', 'dk-practice', 'ftl-practice', 'rotor', 'trials']);
  for (const s of SCENARIOS) assert.equal(!!s.mins, !open.includes(s.id), `${s.id}: a time and an end go together`);
});
test('the debrief judges only what has a limit; overall is the worst of it', () => {
  const c = (o: object) => ({ t: 0, sog: 1, spec: ship, quay: [], pos: { n: 0, e: 0 }, psi: 0, ...o }) as unknown as Ctx, land = (vn: number) => { const a = METRICS.landing(c({})); a.update(c({ t: 1 }), { contactLog: [{ t: 1, vn, maxDefl: 0 }] } as unknown as Runtime, 1); return a.row(c({})); };
  assert.equal(land(0.05).verdict, 'OK'); assert.equal(land(0.8).verdict, 'too fast'); assert.equal(METRICS.landing(c({})).row(c({})).verdict, undefined); assert.equal(METRICS.time(c({})).row(c({})).verdict, undefined);
  const row = (verdict?: 'OK' | 'borderline' | 'too fast') => ({ label: '', you: '', verdict });
  assert.equal(overall([row(), row('OK')]), 'OK'); assert.equal(overall([row('OK'), row('too fast'), row('borderline')]), 'too fast'); assert.equal(overall([row()]), null);
});
test('the way to the berth in plain words: how far, which side, which way to turn', () => {
  const tg = { n: 100, e: 200, psi: 90, name: 'Berth 3' }, at = (along: number, off: number, turn: number) => wayTo(tg, { n: 100 - off, e: 200 + along, psi: (90 + turn) * Math.PI / 180 });
  assert.equal(at(-30, 17, -68), '30 m to go · 17 m right of the line · turn 68° to starboard');
  assert.equal(at(12, -3.24, 5), 'back 12 m · 3.2 m left of the line · turn 5° to port');
  assert.equal(at(-0.2, 0.1, 0.3), 'at the mark · on the line · lined up');
  assert.match(at(0, 0, 200), /turn 160° to starboard/); assert.match(at(-9.96, 0, 0), /^10 m to go/);
});
console.log(`${pass} passed`);
