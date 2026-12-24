// The number of ships and places in text that cannot count for itself: the page's own words, its search description, the
// installed app's description and the read-me. The welcome in the app counts them live.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHIPS } from '../src/physics/ship';
import { SCENARIOS } from '../src/scenarios';

const ships = Object.keys(SHIPS).length, places = SCENARIOS.length;
let pass = 0;
for (const f of ['index.html', 'vite.config.ts', 'README.md']) {
  const text = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), said = [...text.matchAll(/\b(\d+) (?!more )(?:[a-z]+ )?ships\b/g)].map(m => +m[1]);
  assert.ok(said.length, `${f} names no number of ships`);
  assert.deepEqual([...new Set(said)], [ships], `${f} says ${said.join(', ')} ships; there are ${ships}`);
  pass++; console.log(`  ok   ${f}: ${ships} ships`);
}
assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), new RegExp(`id="gate-ships">${ships}<.*id="gate-places">${places}<`));
pass++; console.log(`  ok   the welcome starts from ${ships} ships and ${places} places`);
assert.match(readFileSync(new URL('../README.md', import.meta.url), 'utf8'), new RegExp(`^${places} scenarios`, 'm'));
pass++; console.log(`  ok   README.md: ${places} scenarios`);
console.log(`${pass} passed`);
