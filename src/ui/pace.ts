// How fast the simulation really runs against the clock.

/** The longest frame made up for [s]. After a longer one the ship runs slow, and the speed chip says so. */
export const FRAME_MAX = 0.25;
/** The same for the first frame after the page comes back into view: what went by unseen is not made up. */
export const FRAME_BACK = 0.1;

const SPAN = 2, SLOW = 0.9;

/** Measures simulated against real time over 2 s, and gives the achieved speed when it falls under 90 % of the chosen one. */
export class Pace {
  /** The achieved speed, or null while she keeps up. */
  slow: number | null = null;
  private wall = 0; private sim = 0; private speed = 0;
  reset() { this.wall = this.sim = 0; this.slow = null; }
  /** One frame: real seconds since the last, simulated seconds run in it, the speed chosen. True when `slow` changed. */
  step(wall: number, sim: number, speed: number): boolean {
    const was = this.slow;
    if (speed !== this.speed) { this.speed = speed; this.reset(); }
    this.wall += wall; this.sim += sim;
    if (this.wall >= SPAN) {
      const got = this.sim / this.wall;
      this.slow = got < SLOW * speed ? got : null;
      this.wall = this.sim = 0;
    }
    return this.slow !== was;
  }
}

/** "4×", or "8×→6×" and "1×→0.6×" when she does not keep up. */
export function speedText(speed: number, slow: number | null) {
  if (slow === null) return `${speed}×`;
  return `${speed}×→${slow < 2.95 ? String(+slow.toFixed(1)) : Math.round(slow)}×`;
}
