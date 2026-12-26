// Control feel shared by every lever, slider and dial in the sim: a zero deadband with a stop you can feel,
// azimuth detents, and a snap onto dead ahead and dead astern. Raw drag positions go in; the clean order
// that reaches the ship comes out. No DOM here: feedback goes through the sink the app plugs in (onFeel).

/** Tuning, shared by every control unless one passes its own. */
export const CONTROL = {
  /** Half-width of the zero deadband on levers and sliders, as a fraction of full travel (±3–5 % is usual). */
  deadzoneThreshold: 0.04,
  /** The deadband is left only this much further out, so resting on its edge does not chatter. */
  deadzoneHysteresis: 0.02,
  /** Lever step felt while moving, as a fraction of full travel. */
  leverStep: 0.1,
  /** Azimuth and helm detent felt while turning, degrees. */
  angleStepDegrees: 5,
  /** Snap window around dead ahead (000°) and dead astern (180°), degrees either side. */
  cardinalSnapDegrees: 3,
  /** The snap is let go only this much further out, degrees. */
  cardinalHysteresisDegrees: 1.5,
  /** Vibrate on detents (the user's haptics setting must also be on). The click sound plays either way. */
  enableHaptics: true,
};

/** zero: the neutral stop (firm). cardinal: dead ahead or astern (pronounced). step: a detent passed (subtle). */
export type Feel = 'zero' | 'cardinal' | 'step';
let sink: (k: Feel, vibrate: boolean) => void = () => {};
/** The app connects sound and vibration here once at start-up. */
export function onFeel(f: (k: Feel, vibrate: boolean) => void) { sink = f; }
const feel = (k: Feel) => sink(k, CONTROL.enableHaptics);

const DEG = Math.PI / 180;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const round2 = (v: number) => Math.round(v * 100) / 100;

/** `onOff`: full one way, nothing, or full the other. */
export interface LinearOpts { min?: number; max?: number; deadzone?: number; step?: number; quiet?: boolean; onOff?: boolean }

/**
 * A lever or slider through zero: −min..max of travel, a deadband at zero that reads exactly 0, one firm
 * click on entering it (not again until the lever has properly left it), a light click every step.
 */
export class LinearDetent {
  private inZero = true;
  private last = 0;
  constructor(private o: LinearOpts = {}) {}
  private get dz() { return this.o.deadzone ?? CONTROL.deadzoneThreshold; }
  /** Start of a drag: take up wherever the order actually is (keys or ZERO may have moved it). */
  begin(current: number) { this.last = current; this.inZero = current === 0; }
  /** Raw position (fraction of travel) → the order to send. */
  update(raw: number): number {
    const lo = -(this.o.min ?? 1), hi = this.o.max ?? 1;
    const x = Math.max(lo, Math.min(hi, raw)), a = Math.abs(x);
    const wasZero = this.inZero;
    this.inZero = this.inZero ? a <= this.dz + CONTROL.deadzoneHysteresis : a <= this.dz;
    const v = this.inZero ? 0 : round2(x);
    const step = this.o.step ?? CONTROL.leverStep;
    if (this.o.quiet) { /* an axis of a 2-D control: the control gives the feedback */ }
    else if (this.inZero && !wasZero) feel('zero');
    else if (!this.inZero && Math.floor(v / step) !== Math.floor(this.last / step)) feel('step');
    this.last = v;
    return v;
  }
  /** End of a drag: inside the deadband it locks to 0, anywhere else it stays where it was let go. */
  release(raw: number): number {
    if (Math.abs(raw) <= this.dz + CONTROL.deadzoneHysteresis) { if (!this.inZero && !this.o.quiet) feel('zero'); this.inZero = true; this.last = 0; }
    return this.last;
  }
}

/** One press of a fine-control button on a lever: a fixed step, held inside the lever's travel. */
export const nudgeLinear = (cur: number, dir: number, lo = -1, hi = 1, step = 0.02) => Math.max(lo, Math.min(hi, round2(cur + dir * step)));
/** One press on a rotary control: to the next multiple of the step (5°), wrapped, or held between limits where it has them. */
export function nudgeAngle(cur: number, dir: number, stepDeg = 5, min?: number, max?: number) {
  const st = stepDeg * DEG, k = cur / st, n = dir > 0 ? Math.floor(k + 1e-6) + 1 : Math.ceil(k - 1e-6) - 1;
  const a = n * st;
  return min !== undefined && max !== undefined ? Math.max(min, Math.min(max, a)) : wrap(a);
}
/** One press on a lever that only takes fixed orders (a telegraph, a bridge programme): the next order up or down. */
export function nudgeOrder(orders: number[], cur: number, dir: number) {
  let k = 0; orders.forEach((o, j) => { if (Math.abs(o - cur) < Math.abs(orders[k] - cur)) k = j; });
  const asc = orders[orders.length - 1] > orders[0];
  return orders[Math.max(0, Math.min(orders.length - 1, k + (asc ? dir : -dir)))];
}

export interface AngleOpts { cardinals?: number[]; step?: number; snap?: number; min?: number; max?: number }

/**
 * An azimuth dial or helm: 1° resolution, a light click every detent step, and a snap onto the cardinal
 * angles (dead ahead and dead astern by default) with a firmer click. Angles in radians.
 */
export class AngleDetent {
  private snapped: number | null = null;
  private last = 0;
  constructor(private o: AngleOpts = {}) {}
  private get cards() { return this.o.cardinals ?? [0, Math.PI]; }
  begin(current: number) {
    this.last = current;
    this.snapped = this.cards.find(c => Math.abs(wrap(current - c)) < 1e-6) ?? null;
  }
  /** Raw angle → the order to send: snapped onto a cardinal, or whole degrees. */
  update(raw: number): number {
    let a = wrap(raw);
    if (this.o.min !== undefined) a = Math.max(this.o.min, a);
    if (this.o.max !== undefined) a = Math.min(this.o.max, a);
    const snap = (this.o.snap ?? CONTROL.cardinalSnapDegrees) * DEG, hold = snap + CONTROL.cardinalHysteresisDegrees * DEG;
    const was = this.snapped;
    if (this.snapped !== null && Math.abs(wrap(a - this.snapped)) > hold) this.snapped = null;
    if (this.snapped === null) this.snapped = this.cards.find(c => Math.abs(wrap(a - c)) <= snap) ?? null;
    const v = this.snapped !== null ? wrap(this.snapped) : Math.round(a / DEG) * DEG;
    const step = (this.o.step ?? CONTROL.angleStepDegrees) * DEG;
    const bin = (x: number) => Math.floor((wrap(x) + Math.PI + 1e-9) / step);
    if (this.snapped !== null && this.snapped !== was) feel('cardinal');
    else if (this.snapped === null && bin(v) !== bin(this.last)) feel('step');
    this.last = v;
    return v;
  }
  /** End of a drag: the order stays exactly where it was, snapped or not. */
  release(): number { return this.last; }
}

/** Fingers on the controls: how near the handle one has to land, how far it moves before that is a drag, how quickly
 *  a second tap follows the first, how long ZERO is held, and what a long press is. */
export const TOUCH = { reach: 24, start: 6, tapMs: 300, holdMs: 400, longMs: 500 };

/** One finger on a control. It takes the handle where that is and moves it by as much as the finger moves; a tap
 *  anywhere, or a drag begun off the handle, changes nothing. */
export class TouchDrag {
  private x0 = 0; private y0 = 0; private on = false; private near = false; private tap = { t: -1e9, x: 0, y: 0 };
  /** Down at (x, y) with the handle at (hx, hy). True: the second of two quick taps on the same spot. */
  down(x: number, y: number, hx: number, hy: number, t: number): boolean {
    const second = t - this.tap.t < TOUCH.tapMs && Math.hypot(x - this.tap.x, y - this.tap.y) < TOUCH.reach;
    this.tap = second ? { t: -1e9, x, y } : { t, x, y };
    this.x0 = x; this.y0 = y; this.on = false;
    this.near = Math.hypot(x - hx, y - hy) <= TOUCH.reach;
    return second;
  }
  /** How far it has moved from where it went down, or null while it is no drag of the handle. */
  move(x: number, y: number): [number, number] | null {
    const dx = x - this.x0, dy = y - this.y0;
    if (!this.on && Math.hypot(dx, dy) >= TOUCH.start) { this.on = true; this.tap.t = -1e9; }
    return this.on && this.near ? [dx, dy] : null;
  }
}

export interface DragOpts {
  /** The pointer is for something else just now (the joystick has the dial). */
  off?: () => boolean;
  /** Where the handle is [client px]; of two, the one nearer (x, y). */
  handle: (x: number, y: number) => [number, number];
  begin: () => void;
  /** Mouse and pen: the order goes to where the pointer is. */
  to: (x: number, y: number) => void;
  /** A finger: from (x0, y0), where it took the handle, to (x, y). */
  by: (x0: number, y0: number, x: number, y: number) => void;
  end: () => void;
  /** A double tap or double click, where there is one. */
  zero?: () => void;
}
/** Dragging a lever or dial, by mouse, pen or finger. */
export function dragControl(el: HTMLElement, o: DragOpts) {
  const touch = new TouchDrag();
  let id = -1, x0 = 0, y0 = 0, finger = false, moved = false;
  el.addEventListener('pointerdown', e => {
    if (o.off?.() || id !== -1) return;
    el.setPointerCapture(e.pointerId); x0 = e.clientX; y0 = e.clientY; finger = e.pointerType === 'touch';
    const h = finger ? o.handle(x0, y0) : [x0, y0];
    if (touch.down(x0, y0, h[0], h[1], e.timeStamp) && o.zero) { o.zero(); return; }
    id = e.pointerId; moved = !finger; o.begin();
    if (!finger) o.to(x0, y0);
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== id || o.off?.()) return;
    const by = touch.move(e.clientX, e.clientY);
    if (!finger) o.to(e.clientX, e.clientY);
    else if (by) { moved = true; o.by(x0, y0, e.clientX, e.clientY); }
  });
  const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; if (moved && !o.off?.()) o.end(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

/** A lever in an upright slot `x` px in: 1 at the top, −1 at the foot, 14 px to spare at either end. */
export function slotLever(c: HTMLElement, lin: LinearDetent, get: () => number, set: (v: number) => void, x: number) {
  let from = 0, raw = 0;
  const half = () => c.clientHeight / 2 - 14, mid = () => { const r = c.getBoundingClientRect(); return r.top + r.height / 2; };
  const go = (v: number) => { raw = v; set(lin.update(v)); };
  dragControl(c, {
    handle: () => [c.getBoundingClientRect().left + x, mid() - get() * half()],
    begin: () => { from = raw = get(); lin.begin(from); },
    to: (_x, y) => go((mid() - y) / half()),
    by: (_x0, y0, _x, y) => go(from + (y0 - y) / half()),
    end: () => set(lin.release(raw)),
  });
}

/** A button that a finger has to hold for a moment, so that a stray tap does nothing; `hint` when it was only tapped.
 *  Mouse, pen and keyboard press it as usual. */
export function holdOnTouch(b: HTMLElement, press: () => void, hint: () => void) {
  let timer = 0, byTouch = false, done = false;
  const stop = () => { clearTimeout(timer); timer = 0; b.classList.remove('holding'); };
  b.addEventListener('pointerdown', e => {
    byTouch = e.pointerType === 'touch'; done = false; if (!byTouch) return;
    b.classList.add('holding');
    timer = window.setTimeout(() => { stop(); done = true; press(); }, TOUCH.holdMs);
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, stop);
  b.addEventListener('click', e => {
    if (byTouch && e.detail !== 0) { byTouch = false; if (!done) hint(); return; }
    press();
  });
}

/** A button that steps on at a press, and back at a right click or a long press. */
export function stepBack(b: HTMLElement, on: () => void, back: () => void) {
  let timer = 0, long = false;
  const stop = () => { clearTimeout(timer); timer = 0; };
  b.addEventListener('pointerdown', e => { long = false; stop(); if (e.pointerType === 'touch') timer = window.setTimeout(() => { long = true; back(); }, TOUCH.longMs); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, stop);
  // a long press is a "right click" on some systems, before or after the timer: once is enough
  b.addEventListener('contextmenu', e => { e.preventDefault(); if (long) return; long = timer !== 0; stop(); back(); });
  b.addEventListener('click', () => { if (long) { long = false; return; } on(); });
}

/** A −100..100 range input (thrusters, yaw) with the zero deadband: the thumb jumps to 0 and stays there. */
export function detentSlider(el: HTMLInputElement, write: (v: number) => void, read: () => number, o: LinearOpts = {}) {
  const d = new LinearDetent(o), THUMB = 30, touch = new TouchDrag();
  let dragging = false, finger = false, v0 = 0;
  const put = (v: number) => { el.value = String(Math.round(v * 100)); write(v); };
  const half = () => (el.clientWidth - THUMB) / 2;       // thumb travel each way [px]
  const zero = () => { dragging = false; d.begin(0); put(0); };
  // a finger must not be given to the browser's own slider, which jumps to it
  el.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  el.addEventListener('pointerdown', e => {
    finger = e.pointerType === 'touch';
    if (!finger) { dragging = true; d.begin(read()); return; }
    const r = el.getBoundingClientRect(); v0 = +el.value / 100;
    el.setPointerCapture(e.pointerId); dragging = false;
    if (touch.down(e.clientX, e.clientY, r.left + r.width / 2 + v0 * half(), r.top + r.height / 2, e.timeStamp)) zero(); else d.begin(v0);
  });
  el.addEventListener('pointermove', e => {
    if (!finger || !el.hasPointerCapture(e.pointerId)) return;
    const by = touch.move(e.clientX, e.clientY); if (by) { dragging = true; put(d.update(v0 + by[0] / half())); }
  });
  el.addEventListener('input', () => {
    if (dragging) { put(d.update(+el.value / 100)); return; }
    const v = +el.value / 100; d.begin(v); put(v);         // stepped from the keyboard: no detent, or 1 % at a time would never leave zero
  });
  // the same keys as on a lever: 5 % at a time, 1 % with Shift, 25 % with the page keys, and 0 for zero
  el.addEventListener('keydown', e => {
    const dir = { ArrowUp: 1, ArrowRight: 1, PageUp: 5, ArrowDown: -1, ArrowLeft: -1, PageDown: -5 }[e.key];
    if (e.ctrlKey || e.altKey || e.metaKey || !dir && e.key !== '0') return;
    e.preventDefault(); e.stopPropagation(); if (!dir) return zero();
    const v = Math.max(-1, Math.min(1, round2(read() + dir * (o.onOff ? 1 : e.shiftKey ? 0.01 : 0.05)))); d.begin(v); put(v);
  });
  const end = () => { if (!dragging) return; dragging = false; put(d.release(+el.value / 100)); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('change', end);
  el.addEventListener('dblclick', zero);
  return d;
}
