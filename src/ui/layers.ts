// The LAYERS strip: what helps her handling, each put on the chart or taken off it by its own button. It is a panel like
// the others (ui/panels.ts); draw.ts draws what is on.
import { S } from './state';

const $ = (id: string) => document.getElementById(id)!;
type Layer = keyof typeof S.layers;
/** What each shows, said under the strip once it is pressed. */
const SAYS: Record<Layer, () => string> = {
  ghosts: () => (S.pred.steps === 'fixed' ? 'Ghost hulls: where she will be in 30, 60, 120 and 180 seconds.' : 'Ghost hulls: where she will be, at the steps set under Settings, Display and sensors.'),
  margin: () => 'Margin: she will be inside these outlines about 19 times out of 20. They widen with gusts, the sensors’ errors and what the forecast has wrong about the ship.',
  swept: () => 'Swept path: the water she will cover, bow and stern, if the orders stay as they are.',
  pivot: () => 'Pivot point: the point she turns about, as a share of her length from the bow. Shown while she turns.',
  forces: () => 'Forces: propellers, thrusters, wind, current and tugs, all to one scale. A tug is green to 50 % of her pull, amber to 80 %, red above.',
  closing: () => 'Closing speed: bow and stern to the quay. ▾ green under 0.15 kn, ▾▾ amber to 0.30 kn, ▾▾▾ red above.',
};
/** These need the prediction. */
const PREDICTED: Layer[] = ['ghosts', 'margin', 'swept'];
const on = (k: Layer) => S.layers[k] && (!PREDICTED.includes(k) || S.pred.mode > 0);

export function showLayers() {
  for (const b of $('layers').querySelectorAll('button')) b.setAttribute('aria-pressed', String(on(b.dataset.v as Layer)));
}
/** `predict`: the prediction has to be switched on for what was pressed. */
export function initLayers(predict: () => void) {
  for (const b of $('layers').querySelectorAll('button')) b.onclick = () => {
    const k = b.dataset.v as Layer, want = !on(k); S.layers[k] = want;
    if (want && PREDICTED.includes(k) && !S.pred.mode) predict();
    showLayers(); $('layer-says').textContent = SAYS[k]();
  };
  showLayers();
}
