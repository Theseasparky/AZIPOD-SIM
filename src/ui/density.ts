// How finely a view is drawn. The chart and the 3D view each have their own: a slow one is drawn at fewer pixels, and at
// more again once there has been time to spare for a while.

/** The longest that drawing a frame may take on average [ms], and what is time to spare. */
const SLOW = 14, SPARE = 8;
/** For how long before it is acted on [s]. A step up that proves too much makes the next wait twice as long. */
const SLOW_FOR = 2, SPARE_FOR = 10, LONGEST = 320;
const STEP = 0.5;

export class Density {
  /** Steps below the best. */
  level = 0;
  private own = 0; private all = 0; private slow = 0; private spare = 0; private wait = SPARE_FOR; private up = Infinity;
  /** Device pixels to a CSS pixel, `best` the most this view uses here; never under one (or `best`). */
  ratio(best: number) { return Math.min(best, Math.max(1, best - this.level * STEP)); }
  /** One frame: ms spent on this view and on the whole frame, seconds since the last. True when the level has changed. */
  step(own: number, all: number, dt: number, best: number): boolean {
    this.own += (own - this.own) * 0.05; this.all += (all - this.all) * 0.05; this.up += dt;
    // where two views are open, the one that takes more of the time gives way
    this.slow = this.all > SLOW && this.own >= this.all / 2 ? this.slow + dt : 0;
    this.spare = this.all < SPARE ? this.spare + dt : 0;
    if (this.slow >= SLOW_FOR) {
      this.slow = 0; if (this.ratio(best) <= 1) return false;
      if (this.up < 2 * SPARE_FOR) this.wait = Math.min(LONGEST, this.wait * 2);
      this.level++; this.up = Infinity; return true;
    }
    if (this.spare >= this.wait) { this.spare = 0; if (!this.level) return false; this.level--; this.up = 0; return true; }
    return false;
  }
}
