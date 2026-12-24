// The parts of the chart that stand still are drawn once, as a picture a margin larger than the view, and laid down on
// each frame: as they are while the view only moves, turned or stretched a little while it turns or is zoomed. A new
// picture is drawn when the view leaves it, or has come to rest at another scale or heading.

/** World to screen, in CSS pixels: x = M[0]·e + M[2]·n + M[4], y = M[1]·e + M[3]·n + M[5]. */
export type Mat = [number, number, number, number, number, number];
/** The view a picture was drawn for, and how far it reaches beyond it on each side [CSS px]. */
export interface Picture { M: Mat; w: number; h: number; dpr: number; margin: number }

const DEG = Math.PI / 180;
/** The same scale and heading: closer than this and no pixel moves by a third. */
const SAME = 0.01 * DEG;
/** Turned or stretched further than this, the picture is drawn anew. */
const TURN = 1.5 * DEG, STRETCH = 1.25;

export const marginOf = (w: number, h: number, dpr: number) => Math.round(Math.max(64, Math.min(128, Math.min(w, h) / 4)) * dpr) / dpr;

/** Where the view M stands on the picture p: the matrix to draw everything with this frame, moved by less than a pixel so
 *  that the picture is laid down pixel for pixel; 'bent' where it will do turned or stretched while the view is moving;
 *  or null: a new one is needed. */
export function fit(p: Picture, M: Mat, rests: boolean): Mat | 'bent' | null {
  const P = p.M, k = Math.hypot(M[0], M[1]) / Math.hypot(P[0], P[1]);
  const turn = Math.atan2(P[0] * M[1] - P[1] * M[0], P[0] * M[0] + P[1] * M[1]);
  const det = M[0] * M[3] - M[1] * M[2];
  const at = (x: number, y: number): [number, number] => {                // a point of the view, on the picture
    const dx = x - M[4], dy = y - M[5], n = (-M[1] * dx + M[0] * dy) / det, e = (M[3] * dx - M[2] * dy) / det;
    return [P[0] * e + P[2] * n + P[4], P[1] * e + P[3] * n + P[5]];
  };
  if (Math.abs(turn) < SAME && Math.abs(k - 1) < 1e-4) {
    const [x, y] = at(p.w / 2, p.h / 2), whole = (v: number) => Math.round(v * p.dpr) / p.dpr;
    const dx = whole(p.w / 2 - x), dy = whole(p.h / 2 - y);
    return Math.abs(dx) <= p.margin && Math.abs(dy) <= p.margin ? [P[0], P[1], P[2], P[3], P[4] + dx, P[5] + dy] : null;
  }
  if (rests || Math.abs(turn) > TURN || k > STRETCH || k < 1 / STRETCH) return null;
  for (const [x, y] of [[0, 0], [p.w, 0], [0, p.h], [p.w, p.h]]) {
    const [px, py] = at(x, y);
    if (px < -p.margin || py < -p.margin || px > p.w + p.margin || py > p.h + p.margin) return null;
  }
  return 'bent';
}

/** Tells when the view has come to rest at a scale and heading. */
export class Rest {
  private s = 0; private th = 0; private since = -Infinity;
  /** `t` [ms]. */
  step(s: number, th: number, t: number): boolean {
    if (Math.abs(s / this.s - 1) > 1e-6 || Math.abs(th - this.th) > SAME / 4) { this.s = s; this.th = th; this.since = t; }
    return t - this.since >= REST;
  }
}
const REST = 120;

/** One still layer. */
export class Layer {
  private c = document.createElement('canvas'); private g: CanvasRenderingContext2D;
  private p: Picture | null = null;
  constructor(opaque: boolean) { this.g = this.c.getContext('2d', { alpha: !opaque })!; }
  /** Draw it for the picture `p`: `work` gets the context in world coordinates. */
  draw(p: Picture, work: (g: CanvasRenderingContext2D) => void) {
    const { c, g } = this, w = Math.round((p.w + 2 * p.margin) * p.dpr), h = Math.round((p.h + 2 * p.margin) * p.dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); }
    const [a, b, k, d, x, y] = p.M, r = p.dpr;
    g.setTransform(a * r, b * r, k * r, d * r, (x + p.margin) * r, (y + p.margin) * r);
    g.save(); work(g); g.restore(); this.p = p;
  }
  /** Lay it down for the view M (`fit` has said that it will do). */
  lay(ctx: CanvasRenderingContext2D, M: Mat) {
    const p = this.p; if (!p) return;
    const P = p.M, r = p.dpr;
    ctx.save();
    if (M[0] === P[0] && M[1] === P[1]) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this.c, Math.round((M[4] - P[4] - p.margin) * r), Math.round((M[5] - P[5] - p.margin) * r)); }
    else {
      // picture → world → screen; both are a turn and a stretch, so one factor (as a complex number) does it
      const det = P[0] * P[3] - P[1] * P[2], a = (M[0] * P[3] - M[2] * P[1]) / det, b = (M[1] * P[3] - M[3] * P[1]) / det;
      const c = (M[2] * P[0] - M[0] * P[2]) / det, d = (M[3] * P[0] - M[1] * P[2]) / det, x = P[4] + p.margin, y = P[5] + p.margin;
      ctx.setTransform(a, b, c, d, (M[4] - a * x - c * y) * r, (M[5] - b * x - d * y) * r); ctx.drawImage(this.c, 0, 0);
    }
    ctx.restore();
  }
}
