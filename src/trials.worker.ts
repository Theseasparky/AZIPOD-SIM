import { SHIP, setShip } from './physics/ship';
import { runTrials } from './physics/trials';
import { buildPoster } from './physics/poster';
import { runValidation } from './physics/validation';
import { mmgComparable, runMmgValidation } from './physics/validation-mmg';
self.onmessage = (e: MessageEvent<{ shipId: string }>) => {
  setShip(e.data.shipId);
  // each section by itself: one that fails for a ship says so, and the others still come
  const stage = (kind: string, work: () => object) => {
    let m: object;
    try { m = work(); } catch (err) { console.error(err); m = { failed: true }; }
    (self as unknown as Worker).postMessage({ kind, ...m });
  };
  stage('poster', () => ({ poster: buildPoster(SHIP) }));
  stage('trials', () => ({ deep: runTrials(SHIP, Infinity).rows, shallow: runTrials(SHIP, 1.2 * SHIP.T).rows, depth: 1.2 * SHIP.T }));
  stage('validation', () => ({ v: runValidation(), mmg: mmgComparable(SHIP) ? runMmgValidation(SHIP).rows : null }));
};
