// Every place says what to do there, in a line, and how hard it is.
import assert from 'node:assert/strict';
import { SCENARIOS } from '../src/scenarios';
import { GOALS } from '../src/goals';

for (const s of SCENARIOS) {
  assert.ok(s.goal && /^[A-Z].*\.$/.test(s.goal), `${s.id} has no goal`);
  assert.ok(s.goal.length <= 100, `${s.id}: ${s.goal.length} characters is more than a line`);
  assert.ok(['easy', 'medium', 'expert'].includes(s.level!), `${s.id} has no difficulty`);
  assert.ok(s.mins === undefined || (s.mins >= 5 && s.mins % 5 === 0), `${s.id}: ${s.mins} min`);
}
assert.deepEqual(Object.keys(GOALS).filter(id => !SCENARIOS.some(s => s.id === id)), [], 'goals for places that are not there');
console.log(`  ok   ${SCENARIOS.length} places, each with a goal and a difficulty\n1 passed`);
