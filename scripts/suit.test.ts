// Which ships suit which places, and where a ship that does not is offered to go (src/scenarios.ts).
import assert from 'node:assert/strict';
import { OPEN_WATER, SCENARIOS, canStart, placeFor, suits } from '../src/scenarios';
import { SHIPS } from '../src/physics/ship';

let pass = 0;
const test = (name: string, f: () => void) => { f(); pass++; console.log(`  ok   ${name}`); };
const at = (id: string) => SCENARIOS.find(s => s.id === id)!, marina = (id: string) => /^(aci|mbm|dk|ftl)-/.test(id);

test('a ship suits a place written for her, and any ship suits open water', () => {
  for (const s of SCENARIOS) assert.ok(suits(s, SHIPS[s.ship ?? 'becancour']), s.id);
  for (const id of OPEN_WATER) for (const sp of Object.values(SHIPS)) assert.ok(suits(at(id), sp), `${id} ${sp.id}`);
  assert.ok(!suits(at('miami-terminal-v'), SHIPS.my40)); assert.ok(!suits(at('mbm-bowin'), SHIPS.spirit)); assert.ok(suits(at('miami-terminal-v'), SHIPS.kcs));
});
test('the place offered suits her and has water for her; a yacht is sent to a marina, near by first', () => {
  for (const s of SCENARIOS) for (const sp of Object.values(SHIPS)) { const to = placeFor(sp, s); assert.ok(to !== s && canStart(to, sp), `${sp.id} from ${s.id}: ${to.id}`); assert.ok(suits(to, sp), `${sp.id} from ${s.id}: ${to.id}`); if (/^(my\d+|gb42)$/.test(sp.id)) assert.ok(marina(to.id), `${sp.id} from ${s.id}: ${to.id}`); }
  assert.match(placeFor(SHIPS.my40, at('miami-terminal-v')).id, /^mbm-/); assert.equal(placeFor(SHIPS['asd-tug'], at('miami-terminal-v')).id, 'escort'); assert.equal(placeFor(SHIPS.psv, at('miami-terminal-v')).id, 'dp');
});
console.log(`${pass} passed`);
