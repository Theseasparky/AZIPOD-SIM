// The fleet's trials in docs/PHYSICS_AUDIT.md, worked out by the code that works them out for the menu.
//   npm run fleet-table              writes the table between its two marks
//   npm run fleet-table -- --check   fails if what stands there is not what the ships do now
import { readFileSync, writeFileSync } from 'node:fs';
import { SHIPS } from '../src/physics/ship';
import { runTrials } from '../src/physics/trials';

const FILE = new URL('../docs/PHYSICS_AUDIT.md', import.meta.url), MARKS = ['<!-- fleet: npm run fleet-table -->', '<!-- /fleet -->'];
/** The figure a trial begins with, with its unit: "2.64 L · 687 m" is 2.64 L. */
const first = (v: string | undefined) => (v?.match(/^−?-?[\d.]+(?: ?°| ?L| ?kn)?/)?.[0] ?? '–').trim();
const rows = Object.values(SHIPS).map(sp => {
  const { rows } = runTrials(sp, Infinity), r = (k: string) => first(rows.find(x => x.key === k)?.value);
  return `| ${sp.name} | ${sp.L} | ${r('vmax')} | ${r('adv')} | ${r('tact')} | ${r('zz')} | ${r('crash')} | ${r('pivot')} |`;
});
const table = ['| Ship | L (m) | Speed | Advance | Tactical diam. | 10/10 1st overshoot | Crash stop (track reach) | Pivot point (from bow) |', '| --- | --- | --- | --- | --- | --- | --- | --- |', ...rows].join('\n');
const text = readFileSync(FILE, 'utf8'), [i, j] = MARKS.map(m => text.indexOf(m));
if (i < 0 || j < i) throw new Error('docs/PHYSICS_AUDIT.md has lost the marks round the fleet table');
const now = `${text.slice(0, i + MARKS[0].length)}\n${table}\n${text.slice(j)}`;
if (process.argv.includes('--check')) {
  if (now !== text) { console.error('The fleet table in docs/PHYSICS_AUDIT.md is not what the ships do now: npm run fleet-table'); process.exit(1); }
  console.log(`  ok   docs/PHYSICS_AUDIT.md: the trials of ${rows.length} ships are the ones the code gives`);
} else { writeFileSync(FILE, now); console.log(`docs/PHYSICS_AUDIT.md: ${rows.length} ships`); }
