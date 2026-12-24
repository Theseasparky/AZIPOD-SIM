// The levers, dials, wheels and joysticks drawn on a canvas, for the keyboard and for a screen reader. Each is a slider:
// Tab comes to it, the arrows move it (Shift: finely; Page Up and Page Down: by a lot; 0: to zero), and what it is set to
// and what the machinery is really doing stand in its value text.
import { DEG } from '../physics/ship';
import { uiTick } from './audio';
import { fmtPct } from './fmt';

export type Size = 'fine' | 'step' | 'page';
export interface SliderSpec {
  label: string | (() => string);
  min: number; max: number;
  upright?: boolean;
  now(): number;
  text(): string;
  /** An arrow or a page key: along (x) or up and down (y). */
  step(axis: 'x' | 'y', dir: 1 | -1, size: Size): void;
  home(): void; end(): void; zero(): void;
  /** Not a control just now: it shows something, or something else has the ship. */
  off?(): boolean;
  /** The focus has gone elsewhere. */
  left?(): void;
}

const all = new Map<HTMLElement, () => void>();
const put = (el: HTMLElement, k: string, v: string) => { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
function refresh(el: HTMLElement, s: SliderSpec) {
  const off = !!s.off?.();
  el.tabIndex = off ? -1 : 0; put(el, 'aria-disabled', String(off));
  put(el, 'aria-label', typeof s.label === 'string' ? s.label : s.label());
  put(el, 'aria-valuenow', String(Math.round(s.now()))); put(el, 'aria-valuetext', s.text());
}
/** Twice a second. A console that has been taken down takes its controls with it. */
export function refreshSliders() { for (const [el, up] of all) if (!el.isConnected) all.delete(el); else if (el.getClientRects().length) up(); }
/** A browser's own slider: only what it is set to, in words. (Its keys come first: see detentSlider.) */
export function sayValue(el: HTMLElement, text: () => string) { const up = () => put(el, 'aria-valuetext', text()); all.set(el, up); el.addEventListener('keydown', up); }

const ARROWS: Record<string, ['x' | 'y', 1 | -1, boolean]> = {
  ArrowUp: ['y', 1, false], ArrowDown: ['y', -1, false], ArrowRight: ['x', 1, false], ArrowLeft: ['x', -1, false], PageUp: ['y', 1, true], PageDown: ['y', -1, true],
};
/** Make this canvas a slider. */
export function asSlider(el: HTMLElement, s: SliderSpec) {
  el.removeAttribute('aria-hidden'); el.setAttribute('role', 'slider'); el.setAttribute('aria-valuemin', String(s.min)); el.setAttribute('aria-valuemax', String(s.max)); el.setAttribute('aria-orientation', s.upright ? 'vertical' : 'horizontal');
  el.tabIndex = 0; all.set(el, () => refresh(el, s));           // the rest at the next look round: there may be no ship yet
  el.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || s.off?.()) return;
    const a = ARROWS[e.key];
    if (a) { s.step(a[0], a[1], a[2] ? 'page' : e.shiftKey ? 'fine' : 'step'); uiTick('step'); }
    else if (e.key === 'Home') { s.home(); uiTick('step'); } else if (e.key === 'End') { s.end(); uiTick('step'); }
    else if (e.key === '0') { s.zero(); uiTick('zero'); } else return;
    e.preventDefault(); e.stopPropagation(); refresh(el, s);
  });
  if (s.left) el.addEventListener('blur', () => s.left!());
  // The mouse and a finger do not take the focus with them, or the arrows would then be this control's and not the
  // console's: only the Tab key does. What had it lets go, as it does when anything else on the page is pressed.
  el.addEventListener('mousedown', e => { e.preventDefault(); const f = document.activeElement; if (f instanceof HTMLElement && f !== el) f.blur(); });
}

// ---------------------------------------------------------------- the usual shapes of control
const FRACTION: Record<Size, number> = { fine: 0.01, step: 0.05, page: 0.25 };
const r2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** One size of step on a lever, in fractions of its travel. */
export const along = (v: number, dir: number, size: Size, lo = -1, hi = 1) => clamp(r2(v + dir * FRACTION[size]), lo, hi);
/** A lever from lo to hi (fractions of its travel, zero in between or at the end). */
export const lever = (get: () => number, set: (v: number) => void, lo = -1, hi = 1): Pick<SliderSpec, 'min' | 'max' | 'upright' | 'now' | 'step' | 'home' | 'end' | 'zero'> => ({
  min: Math.round(lo * 100), max: Math.round(hi * 100), upright: true, now: () => get() * 100,
  step: (_a, dir, size) => set(along(get(), dir, size, lo, hi)), home: () => set(lo), end: () => set(hi), zero: () => set(0),
});
const TURN: Record<Size, number> = { fine: 1, step: 5, page: 45 };
/** An azimuth turned by one size of step: whole degrees, and round. */
export const turned = (a: number, dir: number, size: Size) => { const b = (Math.round(a / DEG) + dir * TURN[size]) * DEG; return Math.atan2(Math.sin(b), Math.cos(b)); };
/** A wheel between −max and max: 1°, 5° and 15°. */
export const wheeled = (a: number, dir: number, size: Size, max: number) => clamp((Math.round(a / DEG) + dir * (size === 'page' ? 15 : TURN[size])) * DEG, -max, max);

// ---------------------------------------------------------------- words
const pc = (v: number) => fmtPct(Math.abs(v));
/** "21 % ahead". */
export const ahead = (v: number, none = 'zero') => (Math.round(v * 100) === 0 ? none : `${pc(v)} ${v > 0 ? 'ahead' : 'astern'}`);
/** "10° to starboard", "10 % to port". */
export const across = (v: number, unit: '%' | '°', none: string) => { const n = Math.round(Math.abs(unit === '%' ? v * 100 : v / DEG)); return n ? `${n}${unit === '%' ? ' %' : '°'} to ${v < 0 ? 'port' : 'starboard'}` : none; };
/** What the machinery is doing, once it is not what was ordered: in steps of 5, or a reader would hear every one of them. */
export const actual = (order: number, now: number, say = (v: number) => (Math.sign(v) === Math.sign(order) || !order || !v ? pc(v) : ahead(v))) => (Math.abs(order - now) < 0.02 ? '' : `, actual ${say(Math.round(now * 20) / 20)}`);
