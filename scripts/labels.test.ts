// Where the words on the chart stand (src/ui/labels.ts).
import assert from 'node:assert/strict';
import { Room, around, hullBoxes, settle, shorten, stacked, type Box } from '../src/ui/labels';

let n = 0;
const test = (name: string, f: () => void) => { f(); n++; console.log(`  ok  ${name}`); };
const AREA: Box = [0, 100, 400, 500];

test('a word takes its best place, the next one the best that is left', () => {
  const room = new Room(), at = stacked(200, 300, 20);
  assert.deepEqual(settle(room, AREA, at, 60, 16), { i: 0, x: 200, y: 300 });
  assert.deepEqual(settle(room, AREA, at, 60, 16), { i: 1, x: 200, y: 280 });
  assert.deepEqual(settle(room, AREA, at, 60, 16), { i: 2, x: 200, y: 320 });
});
test('one with no place is left out, or stands at its best where it must be read', () => {
  const room = new Room(); room.hold([150, 250, 250, 350]);
  assert.equal(settle(room, AREA, [[200, 300]], 60, 16), null);
  const p = settle(room, AREA, [[200, 300]], 60, 16, true)!; assert.ok(p.y <= 242 || p.y >= 358 || p.x <= 120 || p.x >= 280, `beside what is there: ${p.x}, ${p.y}`);
  // the foot of a small chart, with the scale, the handle, the north arrow and three lines of note under the forecast: there is one gap, to the right
  const foot = new Room(); for (const b of [[6, 419, 157, 440], [159, 437, 231, 461], [356, 408, 382, 452], [16, 318, 204, 371], [5, 373, 330, 389], [5, 387, 210, 403], [5, 401, 143, 417], [266, 246, 382, 370]] as Box[]) foot.hold(b);
  const q = settle(foot, [0, 146, 390, 452], [[84, 460]], 91, 17, true)!, c: Box = [q.x - 45.5, q.y - 8.5, q.x + 45.5, q.y + 8.5];
  assert.ok(c[0] >= 143 && c[1] >= 389 && c[3] <= 452, `in the gap: ${c}`);
  const full = new Room(); full.hold(AREA); assert.deepEqual(settle(full, AREA, [[200, 300]], 60, 16, true), { i: 0, x: 200, y: 300 });
});
test('one that must be read is brought out from under the readouts, another is not shown there', () => {
  assert.equal(settle(new Room(), AREA, [[200, 40]], 60, 16), null);
  assert.deepEqual(settle(new Room(), AREA, [[200, 40]], 60, 16, true), { i: 0, x: 200, y: 108 });
  assert.deepEqual(settle(new Room(), AREA, [[395, 498]], 60, 16, true), { i: 0, x: 370, y: 492 });
});
test('a word keeps the place it had for as long as that will do', () => {
  const at = around(200, 300, 50, 8, 24), room = new Room();
  assert.equal(settle(room, AREA, at, 60, 14, false, 3)!.i, 3); room.hold([100, 250, 300, 350]);
  assert.equal(settle(room, AREA, [...at, [350, 400]], 60, 14, false, 3)!.i, 6); assert.equal(settle(new Room(), AREA, at, 60, 14, false, 99)!.i, 0);
});
test('her hull is covered whichever way she lies, and not much more than her hull', () => {
  for (const th of [0, 0.4, Math.PI / 4, 1.5, 3, -2.2]) {
    const boxes = hullBoxes(200, 300, 180, 24, th), covers = (x: number, y: number) => boxes.some(b => x >= b[0] - 0.01 && x <= b[2] + 0.01 && y >= b[1] - 0.01 && y <= b[3] + 0.01);
    for (let d = -90; d <= 90; d += 5) for (const s of [-12, 0, 12]) assert.ok(covers(200 + Math.sin(th) * d + Math.cos(th) * s * 0.7, 300 - Math.cos(th) * d + Math.sin(th) * s * 0.7), `${th} ${d} ${s}`);
    const side = 40; assert.ok(!covers(200 + Math.cos(th) * side, 300 + Math.sin(th) * side), `${th}: ${side} px off her side is free`);
  }
  assert.equal(hullBoxes(0, 0, 3, 1, 0).length, 1); assert.equal(hullBoxes(0, 0, 4000, 20, 0).length, 24);
});
test('names are cut with an ellipsis, never in the middle of a space or a dot', () => {
  assert.equal(shorten('SIROCCO', 9), 'SIROCCO'); assert.equal(shorten('Lummus Island Turning Basin', 26), 'Lummus Island Turning Basi…'.slice(0, 25) + '…');
  assert.equal(shorten('STELLA MARIS', 8), 'STELLA…'); assert.ok(shorten('A · B · C · D · E', 9).length <= 9);
});
console.log(`${n} tests passed`);
