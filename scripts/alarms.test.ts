// Which alerts are up, in what order, and for how long.
import assert from 'node:assert/strict';
import { Board, Latch, soon, tierOf, type Alarm } from '../src/alarms';

let pass = 0;
const test = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log('  ok  ', name); }
  catch (e) { console.log('  FAIL', name, '\n       ', (e as Error).message); process.exitCode = 1; }
};
const a = (id: string, tier: Alarm['tier'], more: Partial<Alarm> = {}): Alarm => ({ id, tier, text: id, ...more });
const ids = (l: Alarm[]) => l.map(x => x.id).join();

console.log('alerts');
test('the worst first, whatever came first', () => {
  const b = new Board();
  assert.equal(ids(b.step(0, [a('line ashore', 'advisory'), a('grounding ahead', 'caution'), a('aground', 'critical'), a('flooding', 'critical')])), 'aground,flooding,grounding ahead,line ashore');
});
test('a state goes the moment it is over; it is new when it comes back', () => {
  const b = new Board();
  assert.equal(ids(b.step(0, [a('aground', 'critical')])), 'aground');
  assert.equal(ids(b.step(100, [])), '');
  assert.equal(ids(b.step(200, [a('aground', 'critical')])), 'aground');
});
test('a prediction waits before it shows and stays a while after, so one that blinks is steady', () => {
  const b = new Board(), p = a('grounding ahead', 'caution', { enter: 300, leave: 1500 }), seen: boolean[] = [];
  assert.equal(ids(b.step(0, [p])), ''); assert.equal(ids(b.step(200, [p])), ''); assert.equal(ids(b.step(300, [p])), 'grounding ahead');
  for (let t = 400; t < 6000; t += 100) seen.push(b.step(t, Math.floor(t / 700) % 2 ? [p] : []).length > 0);
  assert.ok(seen.every(Boolean));
  for (let t = 6000; t < 7600; t += 100) b.step(t, []);
  assert.equal(ids(b.step(7600, [])), '');
});
test('one that shows once and is gone again never shows', () => {
  const b = new Board(), p = a('contact ahead', 'caution', { enter: 300, leave: 1500 });
  b.step(0, [p]); b.step(100, []); b.step(200, [p]);
  assert.equal(ids(b.step(400, [p])), ''); assert.equal(ids(b.step(500, [p])), 'contact ahead');
});
test('what was predicted has happened: the prediction goes at once', () => {
  const b = new Board(), p = a('landing', 'advisory', { leave: 1500 });
  b.step(0, [p]); b.drop('landing');
  assert.equal(ids(b.step(100, [a('contact', 'advisory')])), 'contact');
});
test('a minute away: caution from 60 s down, and no less until it is over 70 s again', () => {
  const l = new Latch(60, 70);
  assert.deepEqual([80, 61, 59, 62, 69, 71, 65, 59].map(v => l.below(v)), [false, false, true, true, true, false, false, true]);
});
test('a countdown is read out in steps', () => {
  assert.deepEqual([4, 10, 11, 42, 44, 59, 61, 500].map(soon), ['within 10 seconds', 'within 10 seconds', 'within 20 seconds', 'within 45 seconds', 'within 45 seconds', 'within 60 seconds', 'within 90 seconds', 'later']);
});
test('the tier of what the simulator raises', () => {
  const of = (t: string) => tierOf(t, 'heavy');
  assert.equal(of('PORT BOW ANCHOR DRAGGING'), 'critical'); assert.equal(of('Head line PARTED'), 'critical'); assert.equal(of('HULL BREACHED · BOW PORT · FLOODING'), 'critical');
  assert.equal(of('Stern line 48 t — near breaking'), 'caution'); assert.equal(of('Approaching critical speed for this depth'), 'caution');
  assert.equal(tierOf('Head line ashore', 'good'), 'advisory'); assert.equal(tierOf('VHF · Bridge: opening', ''), 'advisory');
});

console.log(`\n${pass} passed`);
