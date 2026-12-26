// Where the words on the chart stand. What matters most is given its place first; a word whose places are all taken is
// moved, shortened or left out, and nothing is written over another.

/** Left, top, right, bottom [CSS px]. */
export type Box = [number, number, number, number];

/** Screen boxes already taken, hashed in 48 px cells. */
export class Room {
  private g = new Map<number, Box[]>();
  private cells(b: Box, f: (k: number) => boolean | void) {
    for (let i = Math.floor(b[0] / 48); i <= Math.floor(b[2] / 48); i++) for (let j = Math.floor(b[1] / 48); j <= Math.floor(b[3] / 48); j++) if (f(i * 131071 + j)) return true;
    return false;
  }
  free(b: Box) { return !this.cells(b, k => (this.g.get(k) ?? []).some(o => o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1])); }
  hold(b: Box) { this.cells(b, k => { let a = this.g.get(k); if (!a) this.g.set(k, a = []); a.push(b); }); }
  /** Take the box if it is free; false if something is already there. */
  take(b: Box) { if (!this.free(b)) return false; this.hold(b); return true; }
}

const boxAt = ([x, y]: [number, number], w: number, h: number): Box => [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
/** Moved the least it takes to lie inside `area`. */
export const inside = ([x, y]: [number, number], w: number, h: number, [l, t, r, b]: Box): [number, number] =>
  [Math.max(l + w / 2, Math.min(r - w / 2, x)), Math.max(t + h / 2, Math.min(b - h / 2, y))];

/** Steps away from a place [px], the nearest first. */
const NEAR: [number, number][] = Array.from({ length: 29 * 31 }, (_, i) => [(i % 29 - 14) * 12, (Math.floor(i / 29) - 15) * 8] as [number, number]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
/** A place for a word `w` by `h`: the first of `at` (middles, the best first) that is free and inside `area`. One that must
 *  be read is moved inside, then looked for a place near the best of them, and only where there is none stands at the best
 *  all the same; another gets null. `held`: the one it had
 *  the last time, kept for as long as it will do, so that words do not jump about. The place is taken. */
export function settle(room: Room, area: Box, at: [number, number][], w: number, h: number, must = false, held = 0): { i: number; x: number; y: number } | null {
  const spot = (i: number) => (must ? inside(at[i], w, h, area) : at[i]), fits = (b: Box) => b[0] >= area[0] && b[1] >= area[1] && b[2] <= area[2] && b[3] <= area[3];
  for (const i of held > 0 && held < at.length ? [held, ...at.keys()] : at.keys()) {
    const p = spot(i), b = boxAt(p, w, h);
    if (fits(b) && room.take(b)) return { i, x: p[0], y: p[1] };
  }
  if (!must) return null;
  const p = spot(0);
  for (const [dx, dy] of NEAR) {
    const [x, y] = inside([p[0] + dx, p[1] + dy], w, h, area);
    if (room.take(boxAt([x, y], w, h))) return { i: 0, x, y };
  }
  room.hold(boxAt(p, w, h)); return { i: 0, x: p[0], y: p[1] };
}

/** Places around a point, `dx` and `dy` from it to the middle of the word: right and up of it first. */
export const around = (x: number, y: number, dx: number, dy: number, far: number): [number, number][] =>
  [[x + dx, y - dy], [x + dx, y + dy], [x - dx, y - dy], [x - dx, y + dy], [x, y - far], [x, y + far]];
/** At a point, then further up and down from it by turns. */
export const stacked = (x: number, y: number, step: number, n = 3): [number, number][] => [[x, y], ...Array.from({ length: n }, (_, k) => [[x, y - (k + 1) * step], [x, y + (k + 1) * step]] as [number, number][]).flat()];

/** Cut to `n` characters at most, the last of them "…". */
export const shorten = (t: string, n: number) => (t.length <= n ? t : t.slice(0, n - 1).replace(/[\s.,·-]+$/, '') + '…');

/** A hull `l` by `b` with its middle at (x, y), its head `th` clockwise from up, covered by upright boxes. */
export function hullBoxes(x: number, y: number, l: number, b: number, th: number): Box[] {
  const n = Math.max(1, Math.min(24, Math.round(l / Math.max(b, 6)))), ux = Math.sin(th), uy = -Math.cos(th), step = l / n;
  const hx = (Math.abs(ux) * step + Math.abs(uy) * b) / 2, hy = (Math.abs(uy) * step + Math.abs(ux) * b) / 2;
  return Array.from({ length: n }, (_, k) => { const d = (k + 0.5) * step - l / 2, cx = x + ux * d, cy = y + uy * d; return [cx - hx, cy - hy, cx + hx, cy + hy] as Box; });
}
