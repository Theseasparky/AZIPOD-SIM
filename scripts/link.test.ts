// The address of a set-up, and the place kept for next time (src/link.ts): whatever stands there, only what the app knows comes out.
import assert from 'node:assert/strict';
import { keepOwn, linkTo, readLast, readLink } from '../src/link';
import { SCENARIOS } from '../src/scenarios';

let pass = 0;
const test = (name: string, f: () => void) => { f(); pass++; console.log(`  ok   ${name}`); };
const at = (id: string) => SCENARIOS.find(s => s.id === id)!;

test('a link comes back as it was made; weather only where it is not the place’s own', () => {
  for (const s of SCENARIOS) {
    const own = { windKn: s.windKn, windFrom: s.windFrom, curKn: s.currentKn, curSet: s.currentSet, gusts: s.gusts, tide: 'hw' as const };
    assert.equal(linkTo(s, 'spirit', own), `?scenario=${s.id}&ship=spirit`);
    const w = { windKn: 22, windFrom: 5, curKn: 1.3, curSet: 355, gusts: !s.gusts, tide: 'ebb' as const }, l = readLink(linkTo(s, 'kcs', w));
    assert.equal(l.scenario, s); assert.equal(l.ship, 'kcs'); assert.deepEqual(l.weather, s.tidalStream ? w : (({ tide: _t, ...r }) => r)(w));
  }
});
test('nonsense in the address is left out, and what is out of range is brought into it', () => {
  assert.deepEqual(readLink('?scenario=nowhere&ship=__proto__&view=4d&cam=x&tod=noon&t=-5&zoom=abc&wind=95&current=1@2@3&gusts=1&tide=never'), { scenario: undefined, ship: undefined, weather: {}, view: undefined, cam: undefined, tod: undefined, t: undefined, zoom: undefined });
  const l = readLink('?wind=400@999&current=9@360&t=1e9&zoom=1e9'); assert.deepEqual(l.weather, { windKn: 45, windFrom: 279, curKn: 3, curSet: 0 }); assert.equal(l.t, 1800); assert.equal(l.zoom, 50);
  for (const w of ['NaN@0', '-3@10', 'Infinity@1', '', '@', '5@']) assert.deepEqual(readLink(`?wind=${encodeURIComponent(w)}`).weather, {}, w);
});
test('the last place: read back, or nothing', () => {
  assert.deepEqual(readLast('{"scenario":"canal","ship":"panamax"}'), { sc: at('canal'), ship: 'panamax' });
  assert.deepEqual(readLast('{"scenario":"canal","ship":"titanic"}'), { sc: at('canal'), ship: null });
  for (const raw of [null, '', '{', '[]', '7', 'null', '{"scenario":"atlantis"}', '{"scenario":{}}']) assert.equal(readLast(raw), null, String(raw));
});
test('what a link set is not saved over the player’s own, until the player changes it', () => {
  const f = keepOwn({ cam: 'bridge', palette: 'auto', vol: 1 }, { cam: 'chase', palette: 'night', vol: 1 });
  assert.deepEqual(f({ cam: 'chase', palette: 'night', vol: 0.5 }), { cam: 'bridge', palette: 'auto', vol: 0.5 });
  assert.deepEqual(f({ cam: 'port', palette: 'night', vol: 1 }), { cam: 'port', palette: 'auto', vol: 1 });
  assert.deepEqual(f({ cam: 'chase', palette: 'night', vol: 1 }), { cam: 'chase', palette: 'auto', vol: 1 }, 'chosen again by hand');
});
console.log(`${pass} passed`);
