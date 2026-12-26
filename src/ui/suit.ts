// A ship of quite another size than the place was written for: offer one that suits her, or stay all the same.
import type { ShipSpec } from '../physics/ship';
import { SHIPS } from '../physics/ship';
import type { Scenario } from '../scenarios';

const $ = (id: string) => document.getElementById(id)!;
const box = () => $('suit') as HTMLDialogElement;
export const askOpen = () => box().open;
const m = (x: number) => `${Math.round(x)} m`;

/** 'go': to the place that suits her; 'stay': here; null: neither (Esc), and nothing changes. */
export function askPlace(sp: ShipSpec, here: Scenario, there: Scenario): Promise<'go' | 'stay' | null> {
  const own = SHIPS[here.ship ?? 'becancour'], d = box();
  $('suit-h').textContent = `${sp.name.split(' · ')[0]} is ${sp.LOA < own.LOA ? 'small' : 'big'} for this place`;
  $('suit-text').textContent = `It was written for a ship ${m(own.LOA)} long. She is ${m(sp.LOA)}.`;
  $('suit-go').textContent = `Try ${there.name}`;
  return new Promise(done => {
    let way: 'go' | 'stay' | null = null;
    const answer = (w: typeof way) => () => { way = w; d.close(); };
    $('suit-go').onclick = answer('go'); $('suit-stay').onclick = answer('stay');
    d.onclick = e => { if (e.target === d) d.close(); };
    d.onclose = () => { if (!d.open) done(way); };           // not the end of the question before
    d.showModal();
  });
}
