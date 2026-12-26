// The one line of orders that is left of the console while it is folded away.
import assert from 'node:assert/strict';
import type { Command, PodCmd } from '../src/physics/sim';
import { DEG, SHIPS } from '../src/physics/ship';
import { leverToJet } from '../src/physics/units/jet';
import { ordersChanged, ordersLine } from '../src/ui/orders';

let pass = 0;
const test = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log('  ok  ', name); }
  catch (e) { console.log('  FAIL', name, '\n       ', (e as Error).message); process.exitCode = 1; }
};
const line = (id: string, pods: Partial<PodCmd> | Partial<PodCmd>[], thr: Partial<Command> = {}, stick: Parameters<typeof ordersLine>[2] = null) =>
  ordersLine(SHIPS[id], { bt: 0, ...thr, pods: SHIPS[id].pods.map((_, i) => ({ alpha: 0, rpm: 0, ...(Array.isArray(pods) ? pods[i] : pods) })) }, stick);

console.log('orders in one line');
test('pods: together, apart, and with the thruster', () => {
  assert.equal(line('spirit', { rpm: 0.21 }), 'BOTH 000° 21 %');
  assert.equal(line('spirit', [{ alpha: 35 * DEG, rpm: 0.4 }, { alpha: -90 * DEG, rpm: -0.1 }], { bt: -0.4 }), 'PORT 035° 40 % · STBD 270° R10 % · BOW P 40 %');
  assert.equal(line('spirit', { rpm: -0.001 }), 'BOTH 000° 0 %');
});
test('the joystick, and what it holds', () => {
  assert.equal(line('spirit', {}, {}, { ahead: 0, stbd: 0 }), 'JOYSTICK 0');
  assert.equal(line('spirit', {}, { bt: 0.2 }, { ahead: 0.3, stbd: -0.12, hold: 'HDG HOLD' }), 'JOYSTICK AHEAD 30 % P 12 % · HDG HOLD · BOW S 20 %');
});
test('a telegraph by its steps, a rudder by its side', () => {
  const tel = SHIPS.kcs.pods[0].shaft!.telegraph, half = tel.ahead[tel.ahead.length - 3];
  assert.equal(line('kcs', {}), 'STOP · RUDDER MID');
  assert.equal(line('kcs', { rpm: half, alpha: 10 * DEG }), 'HALF AHEAD · RUDDER S 10°');
  assert.equal(line('kcs', { rpm: -tel.astern[0], alpha: -35 * DEG }), 'DEAD SLOW ASTERN · RUDDER P 35°');
});
test('pitch, shift and throttle, waterjets', () => {
  assert.equal(line('ropax', { rpm: 1, pitch: 0.5 }), 'BOTH AHEAD 50 % · RUDDER MID');
  assert.equal(line('ropax', [{ rpm: 1, pitch: -0.2 }, { rpm: 1, pitch: 0 }]), 'PORT ASTERN 20 % · STBD STOP · RUDDER MID');
  assert.equal(line('my50', {}).split(' · ')[0], 'BOTH NEUTRAL');
  assert.equal(line('my50', { rpm: SHIPS.my50.pods[0].shaft!.engine.nMin }).split(' · ')[0], 'BOTH AHEAD 20 %');
  const jet = SHIPS['hsc-cat'].pods[0].jet!;
  assert.equal(line('hsc-cat', { ...leverToJet(-0.5, jet.idle), alpha: 4 * DEG }), `${SHIPS['hsc-cat'].pods.length > 2 ? 'ALL' : 'BOTH'} ASTERN 50 % · NOZZLES S 4°`);
});
test('every ship has a line, at rest and with everything ordered', () => {
  for (const id of Object.keys(SHIPS)) for (const v of [0, 0.5, -1]) {
    const s = line(id, { rpm: v, pitch: v, bucket: v, alpha: v }, { bt: v, sbt: v });
    assert.ok(s.length > 3 && !/NaN|undefined|null|−0|-0/.test(s), `${id}: ${s}`);
  }
});
test('read out: what changed, in words', () => {
  assert.equal(ordersChanged('BOTH 000° 0 %', 'BOTH 045° R21 %'), 'Both 045°, reverse 21 %');
  assert.equal(ordersChanged('STOP · RUDDER MID', 'STOP · RUDDER P 10°'), 'Rudder to port 10°');
  assert.equal(ordersChanged('PORT 035° 40 % · STBD 270° R10 %', 'PORT 035° 40 % · STBD 270° 20 %'), 'Starboard 270°, 20 %');
  assert.equal(ordersChanged('HALF AHEAD · RUDDER S 10° · BOW P 40 %', 'HALF AHEAD · RUDDER S 10°'), 'Half ahead, rudder to starboard 10°');
  assert.equal(ordersChanged('NEUTRAL · RUDDER S 5°', 'NEUTRAL · RUDDER MID'), 'Rudder midships');
});
console.log(`${pass} passed`);
