// Where the levers stand when a run begins: what holds the speed she starts at, as near as her engines allow.
import type { ShipSpec } from './ship';

/** Initial lever settings for a ship starting at a given speed. */
export function initialOrders(spec: ShipSpec, kn: number) {
  return spec.pods.map((p): { rpm: number; pitch?: number; bucket?: number } | null => {
    if (p.kind === 'waterjet') {
      // impeller speed for a speed, through the resistance hump (fractions of full speed → rpm, from trials)
      const f = Math.min(1, kn / spec.vmaxKn), idle = p.jet!.idle;
      if (f <= 0) return { rpm: idle, bucket: 0 };
      const pts: [number, number][] = [[0, idle], [0.42, 0.4], [0.51, 0.55], [0.59, 0.7], [0.7, 0.85], [1, 1]];
      let k = 1; while (k < pts.length - 1 && pts[k][0] < f) k++;
      const [a, b] = [pts[k - 1], pts[k]];
      return { rpm: a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0]), bucket: 1 };
    }
    if (p.kind !== 'shaft') return null;
    const sh = p.shaft!, f = Math.min(1, kn / spec.vmaxKn);
    if (sh.prop.cpp) return { rpm: 1, pitch: f };
    // a boat's clutch: in gear she never runs below idle. Neutral, unless that is the farther from the speed she starts at
    const e = sh.engine; if (e.type === 'geared' && e.clutch && f < e.nMin / 2) return { rpm: 0 };
    if (e.type !== 'direct2s') return { rpm: f };
    if (f <= 0) return { rpm: 0 };
    // nearest telegraph step
    return { rpm: sh.telegraph.ahead.reduce((b, v) => (Math.abs(v - f) < Math.abs(b - f) ? v : b), sh.telegraph.ahead[0]) };
  });
}
