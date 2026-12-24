// What comes back from a saved setting or start can be anything: fuzz the checks that stand between it and the app.
import assert from 'node:assert/strict';
import { SHIPS, hasShip, setShip } from '../src/physics/ship';
import { CAM_IDS, sanitizeSettings } from '../src/ui/settings-schema';
import { S } from '../src/ui/state';
import { SPEEDS_KN, startOk } from '../src/ui/startpick';
import { SCENARIOS } from '../src/scenarios';

let pass = 0;
const test = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log('  ok  ', name); }
  catch (e) { console.log('  FAIL', name, '\n       ', (e as Error).message); process.exitCode = 1; }
};
// repeatable random numbers
let seed = 20261224;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];

/** Everything the app reads from the result must be a value it knows. */
function usable(v: ReturnType<typeof sanitizeSettings>) {
  const inR = (x: number | undefined, lo: number, hi: number) => x === undefined || (Number.isFinite(x) && x >= lo && x <= hi);
  if (v.ship !== undefined) assert.ok(v.ship !== null && Object.keys(SHIPS).includes(v.ship), `ship ${v.ship}`);
  assert.ok(v.traffic === undefined || ['off', 'light', 'busy'].includes(v.traffic));
  assert.ok(v.sens === undefined || ['ideal', 'real', 'ais'].includes(v.sens));
  const d = v.disp ?? {}, p = v.pred ?? {};
  for (const k of Object.keys(d)) assert.ok(k in S.disp, `unknown display key ${k}`);
  for (const [k, x] of Object.entries(d)) assert.equal(typeof x, typeof S.disp[k as keyof typeof S.disp], `disp.${k}`);
  for (const [k, x] of Object.entries(v.layers ?? {})) assert.ok(k in S.layers && typeof x === 'boolean', `layers.${k}`);
  assert.ok(p.steps === undefined || ['fixed', 'even'].includes(p.steps));
  assert.ok(d.cam === undefined || CAM_IDS.includes(d.cam), `cam ${d.cam}`);
  assert.ok(inR(d.vol, 0, 1) && inR(d.bright, 0.2, 1) && inR(d.vecMin, 0, 6));
  for (const k of Object.keys(p)) assert.ok(['mode', 'count', 'steps', 'intervalIdx', 'source', 'staticArc', 'alts'].includes(k), `unknown predictor key ${k}`);
  assert.ok(inR(p.mode, 0, 2) && inR(p.count, 1, 5) && inR(p.intervalIdx, 0, 12));
  for (const x of [p.mode, p.count, p.intervalIdx]) assert.ok(x === undefined || Number.isInteger(x));
  assert.ok(p.alts === undefined || p.alts.every(a => ['port', 'stbd', 'crash', 'coast'].includes(a)));
}

console.log('saved settings');
test('known bad values are dropped or brought into range', () => {
  assert.deepEqual(sanitizeSettings({ disp: { cam: 'moon' } }), { disp: {} });
  assert.deepEqual(sanitizeSettings({ speedIdx: 2 }), {});                 // saved by older versions: she always starts at 1×
  assert.deepEqual(sanitizeSettings({ ship: '__proto__' }), {});
  assert.deepEqual(sanitizeSettings({ ship: 'constructor' }), {});
  assert.deepEqual(sanitizeSettings(JSON.parse('{"__proto__":{"ship":"spirit"},"disp":{"__proto__":{"cam":"chase"}}}')), { disp: {} });
  assert.deepEqual(sanitizeSettings({ pred: { count: 2.6, mode: -4, alts: ['port', 'moon', 7] } }), { pred: { count: 3, mode: 0, steps: 'even', alts: ['port'] } });
  for (const x of [null, undefined, 3, 'x', [], [{ ship: 'spirit' }], true]) assert.deepEqual(sanitizeSettings(x), {});
});
test('settings from before the layers and the ghost steps keep what the player had chosen', () => {
  assert.deepEqual(sanitizeSettings({ disp: { detail: 'full' } }).layers, { forces: true });
  assert.equal(sanitizeSettings({ disp: { detail: 'full' }, layers: { forces: false } }).layers?.forces, false);
  assert.equal(sanitizeSettings({ pred: { mode: 1, count: 4, intervalIdx: 0 } }).pred?.steps, 'even');
  assert.equal(sanitizeSettings({ pred: { mode: 1, count: 2, intervalIdx: 6 } }).pred?.steps, 'even');
  assert.equal(sanitizeSettings({ pred: { mode: 1, count: 2, intervalIdx: 0 } }).pred?.steps, undefined);        // as it came: the new default is hers
});
test('what the app saves comes back unchanged', () => {
  const v = { ship: 'spirit', traffic: 'busy', aisOpen: false, disp: { ...S.disp, cam: 'chase', palette: 'night', bright: 0.4, vol: 0.3 }, sens: 'ais', layers: { ...S.layers, swept: true, closing: false }, pred: { mode: 2, steps: 'even', count: 4, intervalIdx: 3, source: 'ideal', staticArc: true, alts: ['port', 'coast'] } };
  assert.deepEqual(sanitizeSettings(JSON.parse(JSON.stringify(v))), v);
});
test('500 random objects: nothing unusable gets through', () => {
  const leaf = () => pick<unknown>([null, true, false, 0, -1, 1.5, 99, 1e300, -1e300, '', 'on', 'moon', 'spirit', '2d', '__proto__', 'constructor', 'toString', [], ['port'], [null, {}], {}, { a: 1 }]);
  const obj = (keys: readonly string[], sub?: (k: string) => unknown) => Object.fromEntries(keys.filter(() => rnd() < 0.7).map(k => [k, sub && rnd() < 0.8 ? sub(k) : leaf()]));
  const disp = [...Object.keys(S.disp), 'zoom', 'valueOf'], pred = ['mode', 'steps', 'count', 'intervalIdx', 'source', 'staticArc', 'alts', 'jobId', 'tracks'];
  for (let i = 0; i < 500; i++) {
    const raw = obj(['ship', 'traffic', 'aisOpen', 'disp', 'sens', 'layers', 'pred', 'speedIdx', 'hasOwnProperty', 'extra'],
      k => k === 'disp' ? obj(disp) : k === 'layers' ? obj(Object.keys(S.layers)) : k === 'pred' ? obj(pred) : leaf());
    usable(sanitizeSettings(JSON.parse(JSON.stringify(raw))));
  }
});
test('a ship id from outside is one of the fleet or nothing', () => {
  assert.ok(hasShip('spirit') && !hasShip('__proto__') && !hasShip('constructor') && !hasShip(null) && !hasShip(3));
  assert.equal(setShip('toString').id, 'becancour');
});

console.log('saved starts');
test('only a start the picker could have made is used', () => {
  const miami = SCENARIOS.find(s => s.id === 'miami-terminal-v')!, open = SCENARIOS.find(s => s.id === 'trials')!;
  const at = (sc: typeof miami, more = {}) => ({ n: sc.start.n, e: sc.start.e, psi: 90, kn: 4, ...more });
  for (const sc of SCENARIOS) assert.ok(startOk(sc, at(sc)), `${sc.id}: her own start is on her chart`);
  for (const kn of SPEEDS_KN) assert.ok(startOk(miami, at(miami, { kn })));
  for (const bad of [{ kn: 1e6 }, { kn: 5 }, { psi: 360 }, { psi: -1 }, { psi: NaN }, { n: 1e7 }, { e: null }, { n: '0' }]) assert.ok(!startOk(miami, at(miami, bad)), JSON.stringify(bad));
  assert.ok(!startOk(open, at(open, { n: 1e6 })) && !startOk(open, null) && !startOk(open, 'x') && !startOk(open, {}));
});

console.log(`\n${pass} passed${process.exitCode ? ', some failed' : ''}`);
