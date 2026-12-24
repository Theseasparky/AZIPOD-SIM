// What the bridge has ordered, in one line: all that is left of the console while it is folded away. No DOM here.
import type { Command, PodCmd } from '../physics/sim';
import { DEG, type PodSpec, type ShipSpec } from '../physics/ship';
import { jetToLever } from '../physics/units/jet';
import { pad3 } from './format';

const AHEAD_NAMES = ['DEAD SLOW', 'SLOW', 'HALF', 'FULL', 'NAV FULL'];
const ASTERN_NAMES = ['DEAD SLOW', 'SLOW', 'HALF', 'FULL', 'EMERG'];
/** The steps of an engine telegraph, full ahead first. */
export function telegraphSteps(tel: { ahead: number[]; astern: number[] }) {
  const a = tel.ahead.map((v, k) => ({ v, name: AHEAD_NAMES[k + AHEAD_NAMES.length - tel.ahead.length] ?? `AH ${k + 1}` }));
  const s = tel.astern.map((v, k) => ({ v: -v, name: ASTERN_NAMES[k] ?? `AS ${k + 1}` }));
  return [...a.reverse(), { v: 0, name: 'STOP' }, ...s];
}

// Shift/throttle (a diesel on a reversing gearbox): NEUTRAL in the middle, the gear detents at ±SHIFT_IN
// (clutch in, engine at idle), throttle from there to the ends. The order sent is the shaft speed.
export const SHIFT_IN = 0.2;
/** Lever position → shaft-speed order. */
export function shiftToRpm(lev: number, nMin: number) {
  const a = Math.abs(lev);
  if (a < 0.005) return 0;
  return Math.sign(lev) * (a <= SHIFT_IN ? nMin : nMin + (a - SHIFT_IN) / (1 - SHIFT_IN) * (1 - nMin));
}
/** Shaft-speed order → lever position. */
export function rpmToShift(rpm: number, nMin: number) {
  const a = Math.abs(rpm);
  if (a < 0.005) return 0;
  return Math.sign(rpm) * (a <= nMin + 1e-6 ? SHIFT_IN : SHIFT_IN + (a - nMin) / (1 - nMin) * (1 - SHIFT_IN));
}

export const sideTag = (p: PodSpec) => (p.y < -0.5 ? 'PORT' : p.y > 0.5 ? 'STBD' : '');
const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
const way = (v: number, none = 'STOP') => (Math.round(v * 100) === 0 ? none : `${v > 0 ? 'AHEAD' : 'ASTERN'} ${pct(v)}`);
const side = (v: number, text: string) => `${v < 0 ? 'P' : 'S'} ${text}`;

/** One propeller, pod or jet: its lever. */
function unit(p: PodSpec, c: PodCmd, yacht: boolean) {
  if (p.kind === 'waterjet') return way(jetToLever(c.bucket ?? 1, c.rpm, p.jet!.idle));
  if (p.kind !== 'shaft') return `${pad3(c.alpha / DEG)}° ${c.rpm < 0 && pct(c.rpm) !== '0%' ? 'R' : ''}${pct(c.rpm)}`;
  const { prop, engine, telegraph } = p.shaft!;
  if (prop.cpp) return way(c.pitch ?? 0);
  if (yacht) return way(rpmToShift(c.rpm, engine.nMin), 'NEUTRAL');
  if (engine.type !== 'direct2s') return way(c.rpm);
  const s = telegraphSteps(telegraph).reduce((a, b) => (Math.abs(b.v - c.rpm) < Math.abs(a.v - c.rpm) ? b : a));
  return s.v ? `${s.name} ${s.v > 0 ? 'AHEAD' : 'ASTERN'}` : s.name;
}

/** `stick`: the joystick, while it has the ship; ahead and to starboard, each −1 to 1; and what it holds. */
export function ordersLine(spec: ShipSpec, cmd: Command, stick: { ahead: number; stbd: number; hold?: string } | null = null) {
  const out: string[] = [];
  if (stick) {
    const a = way(stick.ahead, ''), s = Math.round(stick.stbd * 100) ? side(stick.stbd, pct(stick.stbd)) : '';
    out.push(`JOYSTICK ${[a, s].filter(Boolean).join(' ') || '0'}`, ...(stick.hold ? [stick.hold] : []));
  } else {
    const units = spec.pods.map((p, i) => [sideTag(p), unit(p, cmd.pods[i], spec.station === 'yacht')]);
    const same = units.every(u => u[1] === units[0][1]);
    out.push(...(same ? units.slice(0, 1).map(u => (units.length > 1 ? `${units.length > 2 ? 'ALL' : 'BOTH'} ${u[1]}` : u[1])) : units.map((u, i) => `${u[0] || i + 1} ${u[1]}`)));
    const steered = spec.pods.findIndex(p => p.kind === 'waterjet' || (p.kind === 'shaft' && p.shaft!.rudder));
    if (steered >= 0) {
      const a = Math.round(cmd.pods[steered].alpha / DEG);
      out.push(`${spec.pods[steered].kind === 'waterjet' ? 'NOZZLES' : 'RUDDER'} ${a ? side(a, `${Math.abs(a)}°`) : 'MID'}`);
    }
  }
  for (const [name, v] of [['BOW', cmd.bt], ['STERN', cmd.sbt ?? 0]] as const) if (Math.round(v * 100)) out.push(`${name} ${side(v, pct(v))}`);
  return out.join(' · ');
}

/** What is different in the second line of orders, to be read out: "Port 045°, reverse 21%". */
export function ordersChanged(from: string, to: string) {
  const was = from.split(' · '), now = to.split(' · '), news = now.length === was.length ? now.filter((x, i) => x !== was[i]) : now;
  const t = (news.length ? news : now).join(', ').toLowerCase()
    .replace(/\bstbd\b/g, 'starboard').replace(/° r(?=\d)/g, '°, reverse ').replace(/\bp (?=\d)/g, 'to port ').replace(/\bs (?=\d)/g, 'to starboard ').replace(/\bmid\b/g, 'midships').replace(/° (?=\d)/g, '°, ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
