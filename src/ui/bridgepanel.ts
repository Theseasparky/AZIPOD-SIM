// The bridge panel (BRIDGES): the bridges nearest her (those over side canals after the others, until she is close), each with what it is (fixed, bascule, swing), what its
// tender is doing, the clearance under it at this tide against her air draft, its VHF channel and opening rule,
// and a button to call for an opening.
import { S } from './state';
import { fmtPct } from './fmt';
import type { BridgeSim } from '../physics/bridges';

const $ = (id: string) => document.getElementById(id)!;
const KIND = { fixed: 'Fixed', bascule: 'Bascule', swing: 'Swing' } as const;
const STATE = { closed: 'DOWN', called: 'OPENING SOON', opening: 'OPENING', open: 'OPEN', closing: 'CLOSING' } as const;

/** Show the BRIDGE button where the scenario has bridges. */
export function initBridgePanel() {
  const n = S.rt?.bridges.length ?? 0;
  $('b-bridge').hidden = !n;
  if (!n) $('p-bridge').hidden = true;
  sig = '';
}
let sig = '';
/** A canal's bridge is out of her way, unless she is up against it. */
const off = ({ b, d }: { b: BridgeSim; d: number }) => +(!!b.def.side && d > 60);
/** Refresh the panel (cheap when closed). */
export function updateBridgePanel(force = false) {
  const rt = S.rt; if (!rt?.bridges.length || ($('p-bridge').hidden && !force)) return;
  const st = rt.state, level = rt.bridgeLevel(), air = rt.air, half = rt.spec.LOA / 2;
  const near = rt.bridges.map((b, i) => ({ b, i, d: b.distance(st.n, st.e, half) })).sort((x, y) => off(x) - off(y) || x.d - y.d).slice(0, 5);
  const rows = near.map(({ b, i, d }) => {
    const c = b.clearance(level), cc = b.closedClearance(level), fits = air <= cc, movable = b.def.kind !== 'fixed';
    const state = movable ? STATE[b.state] + (b.state === 'opening' || b.state === 'closing' ? ` ${fmtPct(b.p)}` : b.due >= 0 ? `, OPENS IN ${Math.max(1, Math.round((b.due - st.t) / 60))} MIN` : '') : 'FIXED';
    const verdict = fits ? 'she fits under it' : movable ? (isFinite(c) ? 'she needs it open' : 'open: she can pass') : 'too low: she cannot pass';
    return `<div class="br-row${!fits && isFinite(c) ? ' hi' : ''}">
      <div class="br-name">${b.def.name} <span class="tag">${KIND[b.def.kind]} · ${d < 1 ? 'here' : d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`}</span></div>
      <div class="lk-stat">${state} · ${cc.toFixed(1)} m under the span down (${b.def.clr.toFixed(1)} m at MHW) · ${verdict}</div>
      ${movable ? `<div class="br-act"><button class="cb" data-br="${i}"${b.state === 'open' || b.state === 'opening' ? ' disabled' : ''}>Request opening${b.def.vhf ? ` · ${b.def.vhf}` : ''}</button></div>
      ${b.def.rule ? `<p class="hint">${b.def.rule}</p>` : ''}` : ''}
    </div>`;
  }).join('');
  const s = rows + level.toFixed(2) + air;
  if (s === sig && !force) return;
  sig = s;
  $('br-head').textContent = `Bridges · her air draft ${air.toFixed(1)} m · tide ${level >= 0 ? '+' : ''}${level.toFixed(2)} m`;
  $('br-list').innerHTML = rows; $('br-tide').hidden = !S.sc.tidalStream;
  $('br-list').querySelectorAll<HTMLButtonElement>('button[data-br]').forEach(btn => (btn.onclick = () => { S.rt.callBridge(+btn.dataset.br!); updateBridgePanel(true); }));
}
