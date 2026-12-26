// Chart rendering: ECDIS-style harbour, own ship at the sensed position, predictions,
// docking aids (quay distance lines), mooring lines, tugs.
import { calm } from './motion';
import { Density } from './density';
import { landing, onHerLines } from '../outcome';
import { fmtDeg, fmtKn } from './fmt';
import { envWatch } from './telemetry';
import { tideAt } from '../physics/levels';
import { DEG, KN, SHIP } from '../physics/ship';
import type { PodSpec } from '../physics/ship';
import { HULL } from '../physics/contact';
import type { Fender, Obstacle } from '../physics/contact';
import { unitAxis } from '../physics/units/kinds';
import { nearestStructure } from '../physics/harbour';
import { fenIndexed } from '../physics/spatial';
import { lineMBL, tugEngaged } from '../physics/mooring';
import type { Alt, Track } from '../physics/predict';
import type { Traffic } from '../physics/traffic';
import { S, SPEEDS, full, ghostTimes } from './state';
import { emptyBreakdown, wrap } from '../physics/sim';
import { Room, around, hullBoxes, settle, shorten, stacked, type Box } from './labels';
import { closingSpeed, guideSpeed } from '../guide/align';
import { pivotPoint } from '../guide/vectors';
import { Layer, Rest, chartOf, drawChartBase, drawMarks, fit, marginOf, placeMarks, settleAids, settleNames, settleSoundings, type ChartModel, type Marks, type Mat, type Picture } from './chart';

export const C: Record<string, string> = {};
/** The berth editor is open: fenders and bollards are ringed on the chart. */
export let editing = false;
export function setEditing(v: boolean) { editing = v; gear = null; }
export let podColors = ['#c00', '#0a0'];
export function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  for (const k of ['water', 'water-2', 'grid', 'land', 'land-edge', 'shoal', 'ink', 'muted', 'own', 'hull', 'port', 'stbd', 'predict', 'warn', 'ok', 'rule', 'panel-solid', 'alt-crash', 'alt-coast', 'mark-white', 'mark-yellow', 'dep-dw', 'dep-md', 'dep-ms', 'dep-vs', 'dep-it', 'sound', 'sound-sh', 'contour', 'safety', 'aid-light', 'guide'])
    C[k] = cs.getPropertyValue('--' + k).trim();
  C.fontNum = cs.getPropertyValue('--font-num');
  C.fontLabel = cs.getPropertyValue('--font-label');
  podColors = [C.port, C.stbd];
  readConsole(); looks++;
}
/** Console palette, read from the tray, where the console tokens are set: dark by day and dusk, amber on black by night,
 *  light by day when that is asked for. Read once each time the palette changes. */
export const K: Record<string, string> = {};
export let kPod = ['#ef4452', '#33c46a'];
function readConsole() {
  const el = document.querySelector('.tray'); if (!el) return;
  const cs = getComputedStyle(el);
  for (const k of ['ink', 'muted', 'own', 'port', 'stbd', 'warn', 'ok', 'rule', 'panel-solid', 'face', 'face-2', 'cur', 'guide'])
    K[k] = cs.getPropertyValue('--' + k).trim();
  for (const k of ['card', 'card-rule', 'land', 'shoal', 'amber', 'lock-water']) K[k] = cs.getPropertyValue('--color-' + k).trim();
  K.fontNum = C.fontNum; K.fontLabel = C.fontLabel;
  kPod = [K.port, K.stbd];
}
const touch = matchMedia('(pointer: coarse)');
/** The smallest text on an instrument, in px; tokens.css has the same for the page. */
/** Text on the chart, after its setting: 1 = 11 px, the least it is drawn at. */
const textK = () => ({ s: 1, m: 12 / 11, l: 15 / 11 })[S.disp.text];
const chartPx = (base = 11) => `${base * textK()}px`;
export const smallText = () => (touch.matches ? 12.5 : 12);
/** Each track's own pattern of dashes, in px, on the chart and in the legend: port and starboard are not told apart by red and green alone. */
export const ALT_DASH: Record<Alt, number[]> = { current: [], port: [9, 4], stbd: [2, 4], crash: [10, 3, 2, 3], coast: [18, 5] };
/** What stands at the end of each. */
export const ALT_END: Record<Alt, string> = { current: 'AS SET', port: 'PORT', stbd: 'STBD', crash: 'CRASH', coast: 'STOP' };
export const altColor = (a: Alt) => ({ current: C.predict, port: C.port, stbd: C.stbd, crash: C['alt-crash'], coast: C['alt-coast'] })[a];

export const cv = document.getElementById('map') as HTMLCanvasElement;
export const ctx = cv.getContext('2d')!;
export let W = 0, H = 0, DPR = 1;
/** How finely the chart is drawn here, and how finely at best. */
export const density = new Density();
export const bestDpr = () => Math.min(2, devicePixelRatio || 1);
export function resizeCanvas() {
  DPR = density.ratio(bestDpr());
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
}
/** `panelTop`, `panelLeft`: where a panel across the whole width, or over the right half, begins (0: none is up): the chart keeps to what it leaves. */
/** Layout read once per resize (not per frame): reading layout every frame stalls phones. */
/** `alertsBottom`: how far down the alerts under the chips reach (the chips' own lower edge when there are none). */
export const LAY = { hudBottom: 0, chipsBottom: 0, alertsBottom: 0, trayTop: 0, padL: 16, padR: 16, overlayTray: false, split: null as null | 'top' | 'left', splitAt: 0, panelTop: 0, panelLeft: 0 };
export function refreshLayout() {
  const hud = document.getElementById('hud')!, tray = document.querySelector('.tray') as HTMLElement;
  const chips = document.querySelector('.mapbtns') as HTMLElement;
  LAY.hudBottom = hud.getBoundingClientRect().bottom;
  document.getElementById('app')!.style.setProperty('--hudH', `${LAY.hudBottom}px`);
  document.getElementById('app')!.style.setProperty('--trayH', `${Math.max(0, innerHeight - tray.getBoundingClientRect().top)}px`);
  const alerts = Math.max(0, LAY.alertsBottom - LAY.chipsBottom);
  LAY.chipsBottom = chips.getBoundingClientRect().bottom; LAY.alertsBottom = LAY.chipsBottom + alerts;
  document.getElementById('app')!.style.setProperty('--chipsB', `${LAY.chipsBottom}px`);
  document.getElementById('app')!.style.setProperty('--alertsB', `${LAY.alertsBottom}px`);
  const tcs = getComputedStyle(tray);
  // the tray floats over the chart when it has no backdrop of its own (phone held sideways); a gradient
  // backdrop leaves background-color transparent, so look at the image too
  LAY.overlayTray = (tcs.backgroundColor === 'rgba(0, 0, 0, 0)' || tcs.backgroundColor === 'transparent') && tcs.backgroundImage === 'none';
  // its visible boxes: a display:contents wrapper has none of its own, so look through it
  const boxes = (el: Element): Element[] => (getComputedStyle(el).display === 'contents' ? [...el.children].flatMap(boxes) : [el]);
  const folded = tray.classList.contains('folded');
  const kids = [...tray.children].filter(c => folded || c.id !== 'tray-fold').flatMap(boxes).map(c => c.getBoundingClientRect()).filter(r => r.height > 0).map(r => r.top);
  LAY.trayTop = LAY.overlayTray && kids.length ? Math.min(...kids) : tray.getBoundingClientRect().top;
  LAY.padL = parseFloat(tcs.paddingLeft); LAY.padR = parseFloat(tcs.paddingRight);
}
/** The lower edge of the chart that can be seen: the console's top, also where it floats over the chart, as its controls
 *  hide what is under them. All of it when the console is hidden. */
const chartBottom = () => (LAY.trayTop > H * 0.3 ? LAY.trayTop : H);
export function chartCentre() {
  const top = LAY.split === 'top' ? LAY.splitAt : LAY.chipsBottom, bot = LAY.panelTop - top >= 90 ? Math.min(chartBottom(), LAY.panelTop) : chartBottom();
  if (LAY.split === 'top') return [W / 2, (LAY.splitAt + bot) / 2] as const;
  if (LAY.split === 'left') return [(LAY.splitAt + W) / 2, (LAY.chipsBottom + bot) / 2] as const;
  return [(LAY.panelLeft || W) / 2, (LAY.chipsBottom + bot) / 2] as const;
}
let M: Mat = [1, 0, 0, 1, 0, 0];
export function setWorld() {
  const s = S.view.scale, th = S.view.rot, [ox, oy] = chartCentre();
  const a = s * Math.cos(th), c = -s * Math.sin(th), b = -s * Math.sin(th), d = -s * Math.cos(th);
  M = [a, b, c, d, ox - (a * S.view.cE + c * S.view.cN), oy - (b * S.view.cE + d * S.view.cN)];
  world(ctx);
}
const world = (g: CanvasRenderingContext2D) => g.setTransform(M[0] * DPR, M[1] * DPR, M[2] * DPR, M[3] * DPR, M[4] * DPR, M[5] * DPR);
export const toScr = (n: number, e: number): [number, number] => [M[0] * e + M[2] * n + M[4], M[1] * e + M[3] * n + M[5]];
export function fromScr(x: number, y: number): [number, number] {
  const det = M[0] * M[3] - M[1] * M[2], dx = x - M[4], dy = y - M[5];
  return [(-M[1] * dx + M[0] * dy) / det, (M[3] * dx - M[2] * dy) / det];
}
/** Put the point (n, e) of the world at (x, y) on the screen. */
export function pin(n: number, e: number, x: number, y: number) {
  setWorld(); const [n1, e1] = fromScr(x, y);
  S.view.cN += n - n1; S.view.cE += e - e1; setWorld();
}
/** The chart follows her: she stays where she is on it. */
export function followShip(n: number, e: number) { const [ox, oy] = chartCentre(); pin(n, e, ox + S.view.at[0], oy + S.view.at[1]); }
/** Go on following her from where she is now on the chart; false when that is off it. */
export function keepFollowing(n: number, e: number) {
  const [x, y] = toScr(n, e), [ox, oy] = chartCentre();
  S.view.at = [x - ox, y - oy];
  return x > 0 && x < W && y > LAY.hudBottom && y < chartBottom();
}
const px = (p: number) => p / S.view.scale;
type Pose = { n: number; e: number; psi: number };
export function bodyTransform(p: Pose) {
  const s = Math.sin(p.psi), c = Math.cos(p.psi);
  ctx.transform(s, c, c, -s, p.e, p.n);
}
const bodyToWorld = (p: Pose, x: number, y: number): [number, number] =>
  [p.n + x * Math.cos(p.psi) - y * Math.sin(p.psi), p.e + x * Math.sin(p.psi) + y * Math.cos(p.psi)];

function hullPath() {
  ctx.beginPath();
  HULL.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}
function polyPath(poly: [number, number][]) {
  ctx.beginPath();
  poly.forEach(([n, e], i) => (i ? ctx.lineTo(e, n) : ctx.moveTo(e, n)));
  ctx.closePath();
}
function arrow(x0: number, y0: number, x1: number, y1: number, head: number) {
  const ang = Math.atan2(y1 - y0, x1 - x0);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - head * Math.cos(ang - 0.45), y1 - head * Math.sin(ang - 0.45));
  ctx.lineTo(x1 - head * Math.cos(ang + 0.45), y1 - head * Math.sin(ang + 0.45));
  ctx.closePath(); ctx.fill();
}

/** Pose the captain sees (sensor estimate), or truth in the instructor view. */
export function shownPose(): Pose & { u: number; v: number; r: number } {
  return S.rt.sensors.out.est;
}

// ---------------------------------------------------------------- chart
type Bounds = Box;
let viewBounds: Bounds = [0, 0, 0, 0];
/** The world seen in the view and `m` px beyond it. */
function boundsOf(m = 0): Bounds {
  const c = [fromScr(-m, -m), fromScr(W + m, H + m), fromScr(W + m, -m), fromScr(-m, H + m)], n = c.map(p => p[0]), e = c.map(p => p[1]);
  return [Math.min(...n), Math.min(...e), Math.max(...n), Math.max(...e)];
}
/** The still part of the chart, kept as pictures (./chart/kept). `looks`: counts what changes them all, the palette and the fonts. */
const base = new Layer(true), rest = new Rest();
let pic: Picture | null = null, picBounds: Bounds = viewBounds, picOf: ChartModel | null = null, picKey = '', marks: Marks | null = null, looks = 0;
document.fonts?.addEventListener?.('loadingdone', () => { looks++; });
const chartView = (g = ctx, bounds = viewBounds) => ({ ctx: g, px, scale: S.view.scale, C, bounds, toScr, rot: S.view.rot, text: textK() });
/** Depth shades, contours, land and quays: the picture of them, moved to where the view is; or a new one. */
function layBase(model: ChartModel, now: number) {
  const key = [W, H, DPR, SHIP.T, textK(), looks].join(), rests = rest.step(S.view.scale, S.view.rot, now);
  const at = pic && picOf === model && picKey === key ? fit(pic, M, rests) : null;
  if (!at) {
    pic = { M, w: W, h: H, dpr: DPR, margin: marginOf(W, H, DPR) }; picOf = model; picKey = key;
    const all = picBounds = boundsOf(pic.margin);
    base.draw(pic, g => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = C.water; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); drawChartBase(model, chartView(g, all)); });
    marks = placeMarks(model, chartView(ctx, all)); world(ctx);
  } else if (at !== 'bent') { M = at; world(ctx); }
  base.lay(ctx, M);
}
/** Real-chart soundings, aids and names: screen-space marks above the depth shades. `now`: the frame's clock [ms]. */
export function drawChartMarks(now: number) {
  const here = marks && picOf === chartOf(S.sc) ? marks : null;
  placeWords(now, here); if (!here) return;
  ctx.save(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawMarks(here, chartView());
  ctx.restore();
}
const DISCLAIMER = 'NOT FOR NAVIGATION';
/** How far up from the console the note reaches [px]. */
export let noteTop = 49;
let noteBoxes: Box[] = [];
/** How far the row of the scale is taken from the right: the north arrow, and the disclaimer where it lies there. */
export let rowEnd = 26;
/** Where the chart is from, always on screen. Where it does not fit on one line it is broken between its parts, and the
 *  disclaimer has the last line to itself. */
function drawNote() {
  const model = chartOf(S.sc); if (!model) return;
  const m = model.meta;
  // a tide that runs through the scenario (one water, no lock): the height now, and whether it is falling
  const live = S.water && S.sc.levels?.tide && !S.sc.lockDef ? S.water.level('outer') : null;
  const fall = live !== null && S.sc.levels!.tide ? tideAt(S.sc.levels!.tide, S.rt.state.t + (S.sc.levels!.tideT0 ?? 0) + 60) < live : false;
  const h = (v: number, k: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(k)} m`, lk = S.sc.lockDef;
  const tide = lk && S.water ? [`SEA ${h(S.water.level(lk.outer), 2)}`, `CANAL ${h(S.water.level(lk.inner), 2)}`]          // two waters, one either side of the lock
    : live !== null ? [`TIDE ${h(live, 2)} ${fall ? 'FALLING' : 'RISING'}`] : S.sc.tide ? [`TIDE ${h(S.sc.tide, 1)}`] : [];
  const parts = [m.synthetic ? 'SCHEMATIC CHART' : `CHART ${m.source.toUpperCase()}`, `DEPTHS m ${m.datum.toUpperCase()}`, ...tide, `IALA ${m.iala}`];
  ctx.save(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const row = Math.round(13 * textK()); ctx.font = `500 ${chartPx()} ${C.fontNum}`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  // Its last line is clear of the north arrow at the right end. A phone on its side has little height: the note stays
  // left of the own ship there, who lies in the middle.
  const x = LAY.split === 'left' ? LAY.splitAt + 12 : LAY.padL, y = LAY.trayTop - 23 - row;
  const full = W - LAY.padR - x, room = H <= 520 && W > H && !LAY.split ? W / 2 - 60 - x : full;
  const w = (t: string) => ctx.measureText(t).width, one = [...parts, DISCLAIMER].join(' · ');
  const lines = [one];
  if (w(one) > Math.min(room, full - 24)) {
    lines.length = 0;
    for (const p of parts) {
      const l = lines.at(-1);
      if (l !== undefined && w(`${l} · ${p}`) <= room) lines[lines.length - 1] = `${l} · ${p}`;
      else for (const [i, q] of p.split(' + ').entries()) if (i && w(`${lines.at(-1)} + ${q}`) <= room) lines[lines.length - 1] += ` + ${q}`; else lines.push(i ? `+ ${q}` : q);
    }
    lines.push(DISCLAIMER);
  }
  // a console that leaves only a strip of chart: what would lie under the chips is left out, never the disclaimer, which
  // goes down beside the north arrow when there is no room for it above the scale, or an alarm stands there
  const alarm = H <= 520 ? Math.max(0, LAY.alertsBottom - LAY.chipsBottom) : 0;
  const low = y - row < LAY.chipsBottom + alarm, fits = Math.max(1, Math.floor((y - LAY.chipsBottom - alarm) / row));
  if (low) lines.splice(0, lines.length, DISCLAIMER); else lines.splice(0, lines.length - fits);
  noteTop = 23 + row * (lines.length + 1); rowEnd = 26 + (low ? w(DISCLAIMER) + 10 : 0);
  noteBoxes = lines.map((l, i): Box => { const yl = low ? LAY.trayTop - 2 : y - row * (lines.length - 1 - i), xl = low ? W - LAY.padR - 26 - w(l) : x; return [xl - 3, yl - row, xl + w(l) + 3, yl + 2]; });
  lines.forEach((l, i) => {
    const yl = low ? LAY.trayTop - 2 : y - row * (lines.length - 1 - i), xl = low ? W - LAY.padR - 26 - w(l) : x;
    ctx.fillStyle = C['panel-solid']; ctx.globalAlpha = 0.8; ctx.fillRect(xl - 3, yl - row, w(l) + 6, i < lines.length - 1 ? row : row + 2); ctx.globalAlpha = 1;
    ctx.fillStyle = C.muted; ctx.fillText(l, xl, yl);
  });
  ctx.restore();
}
/** `now`: the frame's clock [ms]. */
export function drawChart(now: number) {
  // real chart: ENC depth shades, contours, land and structures replace the plain water and grid
  const model = chartOf(S.sc);
  if (model) { layBase(model, now); viewBounds = boundsOf(); return; }
  ctx.save(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = C.water; ctx.fillRect(0, 0, W, H); ctx.restore();
  const [nMin, eMin, nMax, eMax] = viewBounds = boundsOf();
  // shoal areas (depth areas shallower than the charted base)
  for (const sh of S.sc.shoals) { polyPath(sh.poly); ctx.fillStyle = C.shoal; ctx.fill(); ctx.strokeStyle = C.muted; ctx.lineWidth = px(1); ctx.setLineDash([px(4), px(3)]); ctx.stroke(); ctx.setLineDash([]); }
  const step = S.view.scale > 1.5 ? 50 : S.view.scale > 0.4 ? 100 : 500;
  ctx.strokeStyle = C.grid; ctx.lineWidth = px(1);
  ctx.beginPath();
  for (let n = Math.floor(nMin / step) * step; n <= nMax; n += step) { ctx.moveTo(eMin, n); ctx.lineTo(eMax, n); }
  for (let e = Math.floor(eMin / step) * step; e <= eMax; e += step) { ctx.moveTo(e, nMin); ctx.lineTo(e, nMax); }
  ctx.stroke();
}

/** What the berths carry, gathered once for the ground the chart's picture covers: the structures the chart does not draw,
 *  the fenders nothing leans on, and the bollards. */
interface Gear { of: Picture | null; list: Fender[]; bolls: unknown; n: string; loaded: string; r: number; solids: Obstacle[]; idle: Path2D; bollards: Path2D }
let gear: Gear | null = null;
const fenderPath = (P: Path2D, f: Fender, d: number) => {
  const tN = -f.ne, tE = f.nn, hw = f.width / 2, fn = f.n - f.nn * d, fe = f.e - f.ne * d, bn = f.n - f.nn * f.height, be = f.e - f.ne * f.height;
  P.moveTo(fe + tE * hw, fn + tN * hw); P.lineTo(fe - tE * hw, fn - tN * hw);
  P.lineTo(be - tE * hw * 0.6, bn - tN * hw * 0.6); P.lineTo(be + tE * hw * 0.6, bn + tN * hw * 0.6);
  P.closePath();
};
function gearNow(charted: boolean, loaded: Map<number, number>): Gear {
  const { fenders, bollards, obstacles } = S.sc, r = Math.max(0.9, px(1.6)), n = [fenders.length, bollards.length, obstacles.length].join(), key = [...loaded.keys()].join();
  if (gear && charted && pic && !editing && gear.of === pic && gear.list === fenders && gear.bolls === bollards && gear.n === n && gear.loaded === key && gear.r === r) return gear;
  const [n0, e0, n1, e1] = charted && pic ? picBounds : viewBounds, inView = (a: number, b: number, m = 6) => a > n0 - m && a < n1 + m && b > e0 - m && b < e1 + m;
  // the chart draws the land; structures the berth rules put up (a jetty's dolphins and platform) are drawn here
  const solids = obstacles.filter(o => (!charted || o.name === 'dolphin' || o.name === 'lock gate' || o.name === 'pontoon' || o.name === 'finger')
    && (!o.bbox || (o.bbox[2] > n0 && o.bbox[0] < n1 && o.bbox[3] > e0 && o.bbox[1] < e1)));
  const idle = new Path2D(), bol = new Path2D();
  fenders.forEach((f, i) => { if (!loaded.has(i) && inView(f.n, f.e)) fenderPath(idle, f, 0); });
  // bollards: drawn once they are big enough to see
  // (a real-chart area has thousands, its quays would read as dotted lines: there, only once close enough to berth)
  if (S.view.scale > (charted ? 0.7 : 0.25) || editing) for (const [a, b] of bollards) if (inView(a, b)) { bol.moveTo(b + r, a); bol.arc(b, a, r, 0, Math.PI * 2); }
  return gear = { of: pic, list: fenders, bolls: bollards, n, loaded: key, r, solids, idle, bollards: bol };
}
export function drawStructures() {
  const rt = S.rt, charted = !!chartOf(S.sc);
  // fender units at their live compression
  const defl = new Map<number, number>();
  for (const f of rt.ci.fenders) if (f.defl > 0) defl.set(f.i, Math.max(defl.get(f.i) ?? 0, f.defl));
  const g = gearNow(charted, defl), [vn0, ve0, vn1, ve1] = viewBounds, inView = (n: number, e: number, m = 6) => n > vn0 - m && n < vn1 + m && e > ve0 - m && e < ve1 + m;
  for (const o of g.solids) {
    polyPath(o.poly); ctx.fillStyle = C.land; ctx.fill();
    ctx.strokeStyle = C['land-edge']; ctx.lineWidth = px(1.5); ctx.stroke();
  }
  drawLock();
  drawBridges();
  ctx.fillStyle = C.ink; ctx.fill(g.idle);
  const paths = [new Path2D(), new Path2D()];                    // loaded, over rated deflection
  for (const [i, by] of defl) { const f = S.sc.fenders[i]; if (f) { const d = Math.min(by, f.height); fenderPath(paths[d > f.dRated * f.height ? 1 : 0], f, d); } }
  [C.own, C.warn].forEach((c, k) => { ctx.fillStyle = c; ctx.fill(paths[k]); });
  ctx.strokeStyle = C['land-edge']; ctx.lineWidth = px(1.2);
  ctx.stroke(g.bollards);
  if (editing) {
    // berth editor: every bollard and fender ringed, so they can be found and tapped at any zoom
    ctx.strokeStyle = C.own; ctx.lineWidth = px(2);
    const rb = new Path2D(), rf = new Path2D();
    for (const [n, e] of S.sc.bollards) if (inView(n, e, 20)) { rb.moveTo(e + px(7), n); rb.arc(e, n, px(7), 0, Math.PI * 2); }
    ctx.stroke(rb);
    ctx.setLineDash([px(3), px(3)]);
    for (const f of S.sc.fenders) if (inView(f.n, f.e, 20)) { rf.moveTo(f.e + px(9), f.n); rf.arc(f.e, f.n, px(9), 0, Math.PI * 2); }
    ctx.stroke(rf);
    ctx.setLineDash([]);
  }
  const tg = S.berth.target;
  if (tg) {
    ctx.save(); bodyTransform({ ...tg, psi: tg.psi * DEG });
    hullPath(); ctx.fillStyle = ctx.strokeStyle = C.guide; ctx.globalAlpha = 0.15; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = px(2); ctx.stroke();
    const k = Math.min(6, SHIP.B / 4);
    ctx.beginPath(); ctx.moveTo(-k, 0); ctx.lineTo(k, 0); ctx.moveTo(0, -k); ctx.lineTo(0, k); ctx.lineWidth = px(1.3); ctx.stroke();
    ctx.restore();
  }
}

/** A worked lock: its gates where they stand (running into their recesses), the chamber's water when it is not
 *  at the level outside, and the CEVNI lights on the wall heads at each end. */
function drawLock() {
  const lock = S.water?.lock; if (!lock) return;
  const d = lock.def, P = (s: number, w: number): [number, number] => [d.a[0] + lock.u[0] * s + lock.w[0] * w, d.a[1] + lock.u[1] * s + lock.w[1] * w];
  // the chamber: tinted while its level differs from the water beyond the open (or the nearer) gate
  const off = Math.abs(lock.eta - S.water!.level(d.outer)) > 0.05 && Math.abs(lock.eta - S.water!.level(d.inner)) > 0.05;
  if (off) {
    polyPath([P(0, -d.width / 2), P(lock.L, -d.width / 2), P(lock.L, d.width / 2), P(0, d.width / 2)]);
    ctx.fillStyle = C.own; ctx.globalAlpha = 0.08; ctx.fill(); ctx.globalAlpha = 1;
  }
  for (const o of lock.obstacles()) {
    polyPath(o.poly); ctx.fillStyle = C.ink; ctx.fill();
    ctx.strokeStyle = C['land-edge']; ctx.lineWidth = px(1); ctx.stroke();
  }
  // lights: on the wall head on the entering side of each end, red over green
  const sg = lock.signals(), r = Math.max(2.2, px(4));
  for (const [end, s0, s1] of [['a', 0, -6], ['b', lock.L, lock.L + 6]] as const) {
    const sig = sg[end], [n, e] = P(s1, -d.recess * (d.width / 2 + 4)), [n2, e2] = P(s0 + (s1 - s0) * 2.2, -d.recess * (d.width / 2 + 4));
    for (const [on, col, pn, pe] of [[sig !== 'green', '#e5342b', n, e], [sig !== 'red', '#1fbf5b', n2, e2]] as const) {
      ctx.beginPath(); ctx.arc(pe, pn, r, 0, Math.PI * 2);
      ctx.fillStyle = on ? col : C['panel-solid']; ctx.fill();
      ctx.strokeStyle = on ? col : C.muted; ctx.lineWidth = px(1); ctx.stroke();
    }
  }
}

/** Bridges: fixed spans as a hatched deck, movable ones as their deck down or their leaves (a bascule's) or span
 *  (a swing bridge's) as far open as they are; in the warning colour where she is too tall to pass under, with
 *  the clearance at this tide on a tag once close enough to read. */
let clearances: [number, number, string, boolean][] = [];
function drawBridges() {
  const rt = S.rt; clearances = []; if (!rt?.bridges.length) return;
  const level = rt.bridgeLevel(), [vn0, ve0, vn1, ve1] = viewBounds, tags = clearances;
  for (const b of rt.bridges) {
    const [a0, a1, a2, a3] = b.obstacle.bbox!;
    if (a2 < vn0 - 20 || a0 > vn1 + 20 || a3 < ve0 - 20 || a1 > ve1 + 20) continue;
    const d = b.def, blocks = b.blocks(rt.air, level), low = rt.air > b.closedClearance(level);
    const col = blocks ? C.warn : C.muted;
    if (d.kind === 'fixed' || !d.a || !d.b) {
      polyPath(d.poly); ctx.fillStyle = col; ctx.globalAlpha = blocks ? 0.28 : 0.16; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = col; ctx.lineWidth = px(1.2); ctx.stroke();
    } else {
      const w = d.width ?? 10, mid: [number, number] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
      const leaves: [number, number][][] = [];
      if (d.kind === 'swing') {
        // the span turns on its pivot pier in the middle, to lie along the channel when open
        const th = b.p * Math.PI / 2, c = Math.cos(th), sn = Math.sin(th);
        const rot = ([n, e]: [number, number]): [number, number] => { const dn = n - mid[0], de = e - mid[1]; return [mid[0] + dn * c - de * sn, mid[1] + dn * sn + de * c]; };
        leaves.push(spanPolyAt(d.a, d.b, w).map(rot));
        ctx.beginPath(); ctx.arc(mid[1], mid[0], Math.max(w * 0.6, px(3)), 0, Math.PI * 2); ctx.fillStyle = C.land; ctx.fill();
      } else {
        // bascule leaves lift on their hinges at the banks: seen from above they shorten
        const k = Math.cos(b.p * 80 * Math.PI / 180);
        for (const h of [d.a, d.b]) leaves.push(spanPolyAt(h, [h[0] + (mid[0] - h[0]) * k, h[1] + (mid[1] - h[1]) * k], w));
      }
      for (const lf of leaves) {
        polyPath(lf); ctx.fillStyle = b.p >= 1 ? C.ok : col; ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = b.p >= 1 ? C.ok : col; ctx.lineWidth = px(1.2); ctx.stroke();
      }
    }
    if (S.view.scale > 0.35) {
      const c = b.clearance(level), [n, e] = d.a && d.b ? [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2] : [(a0 + a2) / 2, (a1 + a3) / 2];
      tags.push([n, e, isFinite(c) ? `${c.toFixed(1)} m${d.kind !== 'fixed' && b.p > 0 ? ' ▲' : ''}` : 'OPEN', low && isFinite(c)]);
    }
  }
}
function spanPolyAt(a: [number, number], b: [number, number], width: number): [number, number][] {
  const un = b[0] - a[0], ue = b[1] - a[1], L = Math.hypot(un, ue) || 1, vn = -ue / L * width / 2, ve = un / L * width / 2;
  return [[a[0] + vn, a[1] + ve], [b[0] + vn, b[1] + ve], [b[0] - vn, b[1] - ve], [a[0] - vn, a[1] - ve]];
}

// ---------------------------------------------------------------- current streaks
type Part = { n: number; e: number; age: number };
let parts: Part[] = [];
const COARSE = matchMedia('(pointer: coarse)').matches;
export function initParticles() { parts = []; for (let i = 0; i < (COARSE ? 130 : 240); i++) parts.push(spawn(Math.random() * 6)); }
function spawn(age = 0): Part { const [n, e] = fromScr(Math.random() * W, Math.random() * H); return { n, e, age }; }
export function drawParticles(dtReal: number) {
  const k = calm.matches ? 0 : dtReal * SPEEDS[S.speedIdx] * (S.paused ? 0 : 1) * 6;
  ctx.strokeStyle = C.muted; ctx.lineWidth = px(1); ctx.globalAlpha = full() ? 0.5 : 0.28;
  ctx.beginPath();
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const [cN, cE] = S.rt.env.current(p.n, p.e), sp = Math.hypot(cN, cE);
    p.age += calm.matches ? dtReal / 10 : dtReal;
    if (sp < 0.02 || p.age > 6) { parts[i] = spawn(); continue; }
    const len = 6 + sp * 14;
    ctx.moveTo(p.e, p.n); ctx.lineTo(p.e - cE / sp * len, p.n - cN / sp * len);
    p.n += cN * k; p.e += cE * k;
    const [x, y] = toScr(p.n, p.e);
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) parts[i] = spawn();
  }
  ctx.stroke(); ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- wind streaks
// Screen-space streaks blowing downwind at a pace that follows the wind (gusts and shifts included), so the
// wind reads at a glance without covering the chart. The current keeps its own streaks on the water.
type Gust = { x: number; y: number; age: number; life: number };
let gusts: Gust[] = [];
const respawn = (age = 0): Gust => ({ x: Math.random() * W, y: Math.random() * H, age, life: 2.5 + Math.random() * 2.5 });
export function drawWindStreaks(dtReal: number) {
  const w = S.rt.wind();
  if (w.V < 0.5) { gusts = []; return; }
  if (!gusts.length) gusts = Array.from({ length: COARSE ? 45 : 80 }, () => respawn(Math.random() * 4));
  const th = w.from + Math.PI - S.view.rot, ux = Math.sin(th), uy = -Math.cos(th);   // downwind on screen
  const run = S.paused || calm.matches ? 0 : Math.min(3, SPEEDS[S.speedIdx]);
  const pace = (14 + w.V * 5) * run * dtReal, len = 8 + w.V * 2.2;
  ctx.save(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.strokeStyle = C.ink; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
  const a0 = (full() ? 0.3 : 0.22) * Math.min(1, 0.35 + w.V / 12);
  for (let i = 0; i < gusts.length; i++) {
    const g = gusts[i];
    g.age += dtReal * (run ? 1 : 0); g.x += ux * pace; g.y += uy * pace;
    if (g.age > g.life || g.x < -40 || g.y < -40 || g.x > W + 40 || g.y > H + 40) { gusts[i] = respawn(); continue; }
    const f = Math.min(1, g.age / 0.6, (g.life - g.age) / 0.6);                    // fade in and out
    ctx.globalAlpha = a0 * f;
    ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(g.x - ux * len, g.y - uy * len); ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- wind and current instrument
// A small console dial in the chart's corner: wind arrow from where it blows, current arrow where it sets,
// own heading and north, turning with the chart in head-up. Written from the same snapshot as the readouts (telemetry.ts).
const GAUGE_R = 34, GAUGE_W = 116, GAUGE_H = 2 * GAUGE_R + 56, gauge = { on: false, x: 0, y: 0 };
const gaugeBox = (): Box => [gauge.x, gauge.y, gauge.x + GAUGE_W, gauge.y + GAUGE_H];
function placeGauge() {
  gauge.x = W - LAY.padR - GAUGE_W; gauge.y = LAY.trayTop - 3 - noteTop - GAUGE_H;
  // the AIS mini map hangs down the same side: step left of it when they would overlap
  if (aisCard && aisCard[3] > gauge.y - 6) gauge.x = Math.min(gauge.x, aisCard[0] - 8 - GAUGE_W);
  gauge.on = gauge.y >= LAY.chipsBottom + 8 && W >= 300;   // no room: the readouts still show it
}
/** What lies over the chart, looked up four times a second (reading the layout on every frame stalls phones). */
let cards: Box[] = [], aisCard: Box | null = null, cardsAt = -Infinity;
function lookAtCards(now: number) {
  if (Math.abs(now - cardsAt) < 250) return;
  cardsAt = now; aisCard = null; cards = [];
  for (const el of document.querySelectorAll<HTMLElement>('#ais, #alerts-shown > *, #legend, #toast, #app > .edit-bar, #app > .panel, #app > .goal, #tray-fold')) {
    if (el.hidden) continue;
    const r = el.getBoundingClientRect(); if (!r.width) continue;
    const c: Box = [r.left, r.top, r.right, r.bottom]; cards.push(c); if (el.id === 'ais') aisCard = c;
  }
}
export function drawEnvGauge() {
  if (!gauge.on) return;
  const w = envWatch.now, hdg = S.rt.sensors.out.hdg;
  const Rg = GAUGE_R, cw = GAUGE_W, ch = GAUGE_H, cx0 = gauge.x, cy0 = gauge.y;
  const cx = cx0 + cw / 2, cy = cy0 + Rg + 15, rot = S.view.rot;
  const g = ctx; g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0);
  // card
  g.fillStyle = K.card; g.strokeStyle = K['card-rule']; g.lineWidth = 1;
  g.beginPath(); g.roundRect(cx0, cy0, cw, ch, 12); g.fill(); g.stroke();
  // face, ticks every 30°, north
  const gr = g.createRadialGradient(cx, cy - Rg * 0.4, Rg * 0.1, cx, cy, Rg); gr.addColorStop(0, K.face); gr.addColorStop(1, K['face-2']);
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, Rg, 0, Math.PI * 2); g.fill();
  const at = (b: number, rr: number): [number, number] => [cx + Math.sin(b - rot) * rr, cy - Math.cos(b - rot) * rr];
  g.strokeStyle = K.muted; g.lineWidth = 1;
  for (let d = 0; d < 360; d += 30) { const [x0, y0] = at(d * DEG, Rg - 1), [x1, y1] = at(d * DEG, Rg - (d % 90 ? 4 : 7)); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  const [nx, ny] = at(0, Rg + 7);
  g.font = `600 ${smallText()}px ${K.fontLabel}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = K.own; g.fillText('N', nx, ny);
  // own ship, by heading
  g.save(); g.translate(cx, cy); g.rotate(hdg - rot); g.fillStyle = K.muted; g.globalAlpha = 0.8;
  g.beginPath(); g.moveTo(0, -10); g.lineTo(4, -4); g.lineTo(4, 9); g.lineTo(-4, 9); g.lineTo(-4, -4); g.closePath(); g.fill(); g.restore();
  const head = (x0: number, y0: number, x1: number, y1: number, col: string, wdt: number) => {
    const a = Math.atan2(y1 - y0, x1 - x0);
    g.strokeStyle = g.fillStyle = col; g.lineWidth = wdt; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - Math.cos(a) * 4, y1 - Math.sin(a) * 4); g.stroke();
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - 8 * Math.cos(a - 0.45), y1 - 8 * Math.sin(a - 0.45)); g.lineTo(x1 - 8 * Math.cos(a + 0.45), y1 - 8 * Math.sin(a + 0.45)); g.closePath(); g.fill();
  };
  // current: from the centre toward where it sets, longer when stronger
  if (w.cur > 0.03) { const [x1, y1] = at(w.set, Rg * (0.35 + 0.55 * Math.min(1, w.cur / 1.5))); head(cx, cy, x1, y1, K.cur, 2.5); }
  // wind: in from the rim on the side it blows from, with a second barb behind the first while it gusts
  if (w.wind > 0.5) {
    const [x0, y0] = at(w.from, Rg + 2), [x1, y1] = at(w.from, Rg * 0.3); head(x0, y0, x1, y1, K.ink, 3);
    if (w.gusting) {
      const a = Math.atan2(y1 - y0, x1 - x0), [cx1, cy1] = at(w.from, Rg * 0.62), arm = (d: number) => [cx1 - 9 * Math.cos(a + d), cy1 - 9 * Math.sin(a + d)] as const;
      g.lineWidth = 2; g.beginPath(); g.moveTo(...arm(0.7)); g.lineTo(cx1, cy1); g.lineTo(...arm(-0.7)); g.stroke();
    }
  }
  // figures
  g.font = `500 ${smallText()}px ${K.fontNum}`; g.textAlign = 'left'; g.textBaseline = 'middle';
  const ty = cy + Rg + 14, tx = cx0 + 10;
  g.fillStyle = K.muted; g.fillText('W', tx, ty); g.fillText('C', tx, ty + 15);
  g.fillStyle = K.ink;
  g.fillText(w.wind > 0.5 ? `${fmtDeg(w.from / DEG)} ${(w.wind / KN).toFixed(0)}${w.gusting ? ` G${(w.gust / KN).toFixed(0)}` : ' kn'}` : 'calm', tx + 16, ty);
  g.fillStyle = K.cur; g.fillText(w.cur > 0.03 ? `${fmtDeg(w.set / DEG)} ${fmtKn(w.cur)}` : 'nil', tx + 16, ty + 15);
  g.restore();
}

export function drawTrail() {
  const tr = S.rt.trail; if (tr.length < 2) return;
  ctx.strokeStyle = C.muted; ctx.lineWidth = px(1.2); ctx.setLineDash([px(2), px(5)]);
  ctx.beginPath(); tr.forEach(([n, e], i) => (i ? ctx.lineTo(e, n) : ctx.moveTo(e, n)));
  ctx.stroke(); ctx.setLineDash([]);
}

// ---------------------------------------------------------------- predictions
const REF = () => {
  const xb = SHIP.L / 2 + 4 - SHIP.xg, xs = -SHIP.L / 2 - 1 - SHIP.xg, h = SHIP.B / 2;
  return [[xb, 0, 1.6], [xs, 0, 1.6], [-SHIP.xg, -h, 0.9], [-SHIP.xg, h, 0.9]] as [number, number, number][];
};
export function drawPredictions() {
  if (S.pred.mode === 0) return;
  const tracks = S.pred.tracks;
  const cur = tracks.find(t => t.alt === 'current');
  // what-if fan: CG track + end ghost + outcome marker
  if (S.pred.mode === 2) for (const t of tracks) {
    if (t.alt === 'current' || !S.pred.alts.has(t.alt) || t.poses.length < 2) continue;
    const col = altColor(t.alt);
    ctx.strokeStyle = col; ctx.lineWidth = px(1.8); ctx.setLineDash(ALT_DASH[t.alt].map(px)); ctx.globalAlpha = 0.9;
    ctx.beginPath(); t.poses.forEach((p, i) => (i ? ctx.lineTo(p.e, p.n) : ctx.moveTo(p.e, p.n))); ctx.stroke();
    ctx.setLineDash([]);
    const end = t.poses[t.poses.length - 1];
    ctx.save(); bodyTransform(end); hullPath(); ctx.lineWidth = px(1.2); ctx.globalAlpha = 0.6; ctx.stroke(); ctx.restore();
    ctx.globalAlpha = 1;
    if (t.stopT !== null) {
      const p = t.poses[Math.min(t.poses.length - 1, Math.round(t.stopT))];
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.e, p.n, px(4), 0, Math.PI * 2); ctx.fill();
    }
  }
  if (!cur || cur.poses.length < 2) return;
  if (S.layers.margin) drawMargin(cur);
  if (S.layers.swept) { ctx.fillStyle = C.predict; ctx.globalAlpha = 0.14; ctx.fill(sweptPath(cur)); ctx.globalAlpha = 1; }
  // current settings: tracks from bow, stern and both shoulders
  ctx.strokeStyle = C.predict;
  for (const [x, y, w] of REF().filter(r => full() || r[1] === 0)) {
    ctx.lineWidth = px(w); ctx.globalAlpha = w > 1 ? 0.95 : 0.55;
    ctx.beginPath();
    cur.poses.forEach((p, i) => { const [n, e] = bodyToWorld(p, x, y); i ? ctx.lineTo(e, n) : ctx.moveTo(e, n); });
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // time-stepped ghost hulls
  if (S.layers.ghosts) for (const [k, t] of ghostTimes().entries()) {
    if (t >= cur.poses.length) break;
    ctx.save(); bodyTransform(cur.poses[t]); hullPath();
    ctx.lineWidth = px(k === 0 ? 1.6 : 1.2); ctx.globalAlpha = 1 - k * 0.13; ctx.stroke(); ctx.restore();
  }
  ctx.globalAlpha = 1;
  const stop = stopOf(cur);
  if (stop) { ctx.save(); bodyTransform(stop.at); hullPath(); ctx.strokeStyle = stop.col; ctx.lineWidth = px(2); ctx.setLineDash([px(5), px(3)]); ctx.stroke(); ctx.restore(); }
}
/** Round each ghost hull, or the last of them if they are off, as far out as she may be from there. */
function drawMargin(cur: Track) {
  const m = S.pred.margin, times = ghostTimes().filter(t => t < cur.poses.length && t < m.length);
  if (!times.length) return;
  ctx.save(); ctx.fillStyle = ctx.strokeStyle = C.predict; ctx.lineWidth = px(1); ctx.lineJoin = 'round';
  for (const t of S.layers.ghosts ? times : times.slice(-1)) {
    const path = wider(m[t]);
    ctx.save(); bodyTransform(cur.poses[t]);
    ctx.globalAlpha = 0.1; ctx.fill(path); ctx.globalAlpha = 0.75; ctx.setLineDash([px(2), px(3)]); ctx.stroke(path); ctx.restore();
  }
  ctx.restore();
}
/** Her outline moved out by r metres all round, in her own axes. */
function wider(r: number) {
  const path = new Path2D(), n = HULL.length, dir = Math.sign(HULL.reduce((a, [x, y], i) => { const [u, v] = HULL[(i + 1) % n]; return a + x * v - u * y; }, 0));
  const side = (i: number) => { const [x, y] = HULL[i % n], [u, v] = HULL[(i + 1) % n]; return Math.atan2(-(u - x) * dir, (v - y) * dir); };        // the way out from this side
  for (let i = 0; i < n; i++) { const [x, y] = HULL[i], a = side(i + n - 1), b = side(i); path.arc(x, y, r, a, b, dir < 0); }
  path.closePath(); return path;
}
/** Where the prediction ends against something: contact, the bottom, or her berth. */
/** The water she covers along a track: her outline at one pose after another, close enough together to leave no gaps, in one
 *  path in chart metres. All of them run the same way round, so that filled it is one shape. Kept until the next track. */
let swept: { of: Track; path: Path2D } | null = null;
export function sweptPath(track: Track) {
  if (swept?.of === track) return swept.path;
  const path = new Path2D(), L = SHIP.L; let at = track.poses[0] as Pose;
  const lay = (p: Pose) => { HULL.forEach(([x, y], i) => { const [n, e] = bodyToWorld(p, x, y); i ? path.lineTo(e, n) : path.moveTo(e, n); }); path.closePath(); at = p; };
  for (const [i, p] of track.poses.entries()) {
    const was = at; if (!i) { lay(p); continue; }
    const dn = p.n - was.n, de = p.e - was.e, a = wrap(p.psi - was.psi), far = Math.hypot(dn, de) / (0.2 * L), round = Math.abs(a) / (4 * DEG);
    if (far < 0.2 && round < 0.25 && i < track.poses.length - 1) continue;
    for (let k = Math.max(1, Math.ceil(Math.max(far, round))), j = 1; j <= k; j++) lay({ n: was.n + dn * j / k, e: was.e + de * j / k, psi: was.psi + a * j / k });
  }
  swept = { of: track, path }; return path;
}

function stopOf(cur: Track) {
  const t = cur.contactT ?? (S.rt.aground ? null : cur.groundT); if (t === null || onHerLines(cur, S.rt)) return null;          // on the bottom already, or moored: nothing to predict
  const land = landing(cur, S.berth.target, SHIP);
  return { at: cur.poses[cur.poses.length - 1], col: land ? C.guide : C.warn, text: `${land ? 'LANDING' : cur.contactT !== null ? 'CONTACT' : 'AGROUND'} ${t.toFixed(0)} s` };
}
/** What is written along the predicted tracks. `end`: at the end of a what-if track; `stop`: where she would strike or land. */
function trackWords(): { n: number; e: number; text: string; col: string; kind: 'stop' | 'end' | 'time' }[] {
  if (S.pred.mode === 0) return [];
  const out: ReturnType<typeof trackWords> = [], tracks = S.pred.tracks, last = (t: Track) => t.poses[t.poses.length - 1];
  const cur = tracks.find(t => t.alt === 'current' && t.poses.length > 1), stop = cur && stopOf(cur);
  if (stop) out.push({ ...stop.at, text: stop.text, col: stop.col, kind: 'stop' });
  if (S.pred.mode === 2) {
    const fan = tracks.filter(t => t.alt !== 'current' && S.pred.alts.has(t.alt) && t.poses.length > 1);
    for (const t of cur && fan.length ? [...fan, cur] : fan) out.push({ ...last(t), text: ALT_END[t.alt], col: altColor(t.alt), kind: 'end' });
  }
  // uneven steps have to say which is which
  if (cur && S.layers.ghosts && (full() || S.pred.steps === 'fixed')) for (const t of ghostTimes()) if (t < cur.poses.length) out.push({ ...cur.poses[t], text: `+${t} s`, col: C.predict, kind: 'time' });
  if (S.pred.staticArc) { const [n, e] = staticArc().at(-1)!; out.push({ n, e, text: 'ROT arc', col: C.predict, kind: 'time' }); }
  return out;
}

/** Static prediction: today's SOG and ROT held constant → circular arc (the classic ECDIS/PPU predictor). */
function staticArc(): [number, number][] {
  const r = S.rt.sensors.out, out = [bodyToWorld(r.est, SHIP.bridgeX, 0)];
  let [n, e] = out[0], cog = r.cog;
  for (let t = 0; t < S.pred.horizon; t += 2) { n += r.sog * Math.cos(cog) * 2; e += r.sog * Math.sin(cog) * 2; cog += r.rot * 2; out.push([n, e]); }
  return out;
}
export function drawStaticArc() {
  if (!S.pred.staticArc || S.pred.mode === 0) return;
  ctx.strokeStyle = C.predict; ctx.lineWidth = px(1.4); ctx.setLineDash([px(1.5), px(4)]);
  ctx.beginPath(); staticArc().forEach(([n, e], i) => (i ? ctx.lineTo(e, n) : ctx.moveTo(e, n))); ctx.stroke(); ctx.setLineDash([]);
}

// ---------------------------------------------------------------- lines, tugs, ship
export function drawLines() {
  const rt = S.rt, est = shownPose();
  for (const l of rt.lines) {
    if (l.state !== 'fast') continue;
    const [fn, fe] = bodyToWorld(est, l.fair[0], l.fair[1]), [bn, be] = S.sc.bollards[l.bollard];
    const k = l.T / lineMBL(l);
    ctx.strokeStyle = k > 0.8 ? C.warn : k > 0.3 ? C.own : C.ink;
    ctx.lineWidth = px(k > 0.01 ? 1.8 : 1.2);
    ctx.setLineDash(k > 0.005 ? [] : [px(3), px(3)]);
    ctx.beginPath(); ctx.moveTo(fe, fn); ctx.lineTo(be, bn); ctx.stroke(); ctx.setLineDash([]);
  }
  // anchors on the bottom: the anchor, and its chain from the hawse (dashed where it lies on the bottom)
  for (const a of rt.anchors) {
    if (a.state !== 'down' || !a.pos) continue;
    const [hn, he] = bodyToWorld(est, a.hawse[0], a.hawse[1]), [an, ae] = a.pos;
    const d = Math.hypot(an - hn, ae - he) || 1, lie = Math.min(d, a.onBottom) / d;
    const mn = an + (hn - an) * lie, me = ae + (he - ae) * lie;            // where the chain leaves the bottom
    const col = a.dragV > 0.05 ? C.warn : a.T > 0.3 * a.MBL ? C.own : C.ink;
    ctx.strokeStyle = col; ctx.lineWidth = px(1.6);
    ctx.beginPath(); ctx.moveTo(he, hn); ctx.lineTo(me, mn); ctx.stroke();
    ctx.setLineDash([px(4), px(3)]); ctx.beginPath(); ctx.moveTo(me, mn); ctx.lineTo(ae, an); ctx.stroke(); ctx.setLineDash([]);
    // the anchor: ring, shank and arms, drawn to a fixed size on screen
    const r = px(7), ux = (ae - he) / d, uy = (an - hn) / d;                // along the chain, away from the ship
    ctx.lineWidth = px(1.8);
    ctx.beginPath(); ctx.arc(ae - ux * r, an - uy * r, px(2), 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ae - ux * r * 0.7, an - uy * r * 0.7); ctx.lineTo(ae + ux * r, an + uy * r);
    ctx.moveTo(ae + ux * r * 0.3 - uy * r, an + uy * r * 0.3 + ux * r); ctx.quadraticCurveTo(ae + ux * r * 1.2, an + uy * r * 1.2, ae + ux * r * 0.3 + uy * r, an + uy * r * 0.3 - ux * r); ctx.stroke();
  }
}

/** The ship a tug is working, and the towline (ink when slack, own colour loaded, warn near the brake). */
export function drawEscort() {
  const esc = S.rt.escort; if (!esc) return;
  const st = esc.st, me = S.rt.state;
  ctx.save(); bodyTransform(st);
  ctx.beginPath(); esc.hull.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  ctx.fillStyle = C.hull; ctx.fill(); ctx.strokeStyle = esc.failed ? C.warn : C.ink; ctx.lineWidth = px(1.6); ctx.stroke();
  const rd = esc.spec.pods[0]?.shaft?.rudder;
  if (rd) { ctx.save(); ctx.translate(rd.xR, 0); ctx.rotate(-st.pods[0].alpha); ctx.strokeStyle = esc.failed ? C.warn : C.ink; ctx.lineWidth = px(2.5); ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-10, 0); ctx.stroke(); ctx.restore(); }
  ctx.restore();
  const l = esc.line;
  if (l.parted || l.mode === 'released') return;
  const [a, b] = bodyToWorld(me, l.fairTug[0], l.fairTug[1]), [c, d] = bodyToWorld(st, l.fairShip[0], l.fairShip[1]);
  const load = l.T / l.brake;
  ctx.strokeStyle = load > 0.85 ? C.warn : load > 0.05 ? C.own : C.ink; ctx.lineWidth = px(load > 0.05 ? 2 : 1.2);
  if (load <= 0.05) ctx.setLineDash([px(4), px(3)]);
  ctx.beginPath(); ctx.moveTo(b, a); ctx.lineTo(d, c); ctx.stroke(); ctx.setLineDash([]);
}

/** Level ice: the sheet, thicker bands, and the channel the ship has broken. */
export function drawIce() {
  const ice = S.rt.ice; if (!ice) return;
  ctx.save();
  for (let k = ice.fields.length - 1; k >= 0; k--) {
    const f = ice.fields[k];
    ctx.beginPath(); f.poly.forEach(([n, e], i) => (i ? ctx.lineTo(e, n) : ctx.moveTo(e, n))); ctx.closePath();
    ctx.fillStyle = C['panel-solid']; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1;
    // hatching: closer for the thicker ice
    ctx.save(); ctx.clip();
    let mn = Infinity, mx = -Infinity, en = Infinity, ex = -Infinity;
    for (const [n, e] of f.poly) { mn = Math.min(mn, n); mx = Math.max(mx, n); en = Math.min(en, e); ex = Math.max(ex, e); }
    const step = f.h > 1 ? 25 : 60;
    ctx.strokeStyle = C.muted; ctx.globalAlpha = 0.35; ctx.lineWidth = px(1); ctx.beginPath();
    for (let d = en - (mx - mn); d < ex; d += step) { ctx.moveTo(d, mn); ctx.lineTo(d + (mx - mn), mx); }
    ctx.stroke(); ctx.restore(); ctx.globalAlpha = 1;
    ctx.strokeStyle = C.muted; ctx.lineWidth = px(1.2); ctx.stroke();
  }
  // broken channel: brash, the colour of open water flecked with ice
  ctx.fillStyle = C.water;
  const r = SHIP.B * 0.55;
  ctx.beginPath();
  for (const [n, e] of ice.channel) { ctx.moveTo(e + r, n); ctx.arc(e, n, r, 0, Math.PI * 2); }
  ctx.globalAlpha = 0.75; ctx.fill(); ctx.globalAlpha = 1;
  ctx.restore();
}

type Known = Traffic & { name?: string; anchor?: [number, number] | null; status?: string };
/** The ring around a dangerous target [px], 0 for another. */
const ringOf = (tr: Traffic) => (tr.ais.danger ? Math.max(16, tr.spec.L * S.view.scale < 18 ? 0 : tr.spec.L * S.view.scale / 2 + 9) : 0);
/** Other ships: hull (or an AIS triangle when she is too small to see), course and speed vector.
 *  Dangerous targets (CPA and TCPA inside the limits) in the warning colour, in a ring and with a "!"; the selected one framed. */
export function drawTraffic() {
  const vecS = S.disp.vecMin * 60;
  for (const tr of S.rt.traffic) {
    const st = tr.st, a = tr.ais, col = a.danger ? C.warn : C.ink, sel = S.traffic.sel === tr;
    const ai = tr as Known, small = tr.spec.L * S.view.scale < 18;
    if (!small) {
      ctx.save(); bodyTransform(st as Parameters<typeof bodyTransform>[0]);
      ctx.beginPath(); tr.hull.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      ctx.fillStyle = C.hull; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = px(a.danger ? 2.4 : 1.6); ctx.stroke();
      ctx.restore();
    }
    if (tr.setup.moored) continue;                  // a boat in her berth: the hull only, no AIS label or vector
    ctx.save(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const [sx, sy] = toScr(st.n, st.e);
    // course and speed over the ground, as long as the own ship's vector setting
    if (a.sog > 0.2) {
      const [vx, vy] = toScr(st.n + Math.cos(a.cog) * a.sog * vecS, st.e + Math.sin(a.cog) * a.sog * vecS);
      ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(vx, vy); ctx.stroke(); ctx.setLineDash([]);
    }
    if (small) {
      // AIS target: a triangle along her heading
      const th = st.psi - S.view.rot, ux = Math.sin(th), uy = -Math.cos(th);
      ctx.beginPath(); ctx.moveTo(sx + ux * 10, sy + uy * 10); ctx.lineTo(sx - ux * 6 - uy * 6, sy - uy * 6 + ux * 6); ctx.lineTo(sx - ux * 6 + uy * 6, sy - uy * 6 - ux * 6); ctx.closePath();
      ctx.fillStyle = C['panel-solid']; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke();
    }
    if (ai.anchor) {
      // anchored: a small anchor mark where her cable goes down
      const [ax, ay] = toScr(ai.anchor[0], ai.anchor[1]);
      ctx.strokeStyle = C.muted; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(ax, ay - 6); ctx.lineTo(ax, ay + 5); ctx.moveTo(ax - 4, ay - 3); ctx.lineTo(ax + 4, ay - 3);
      ctx.moveTo(ax - 5, ay + 2); ctx.quadraticCurveTo(ax, ay + 8, ax + 5, ay + 2); ctx.stroke();
    }
    const ring = ringOf(tr);
    if (ring) { ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, ring, 0, Math.PI * 2); ctx.stroke(); }
    if (sel) { ctx.strokeStyle = C.own; ctx.lineWidth = 2; const r = small ? 14 : Math.max(14, tr.spec.L * S.view.scale / 2 + 6); ctx.strokeRect(sx - r, sy - r, 2 * r, 2 * r); }
    ctx.restore();
  }
}

/** Metres of arrow to a newton, one scale for every force on the chart: her strongest unit flat out is 0.4 of her length. */
const forceScale = () => 0.4 * SHIP.L / Math.max(...SHIP.pods.map(p => p.Tb * p.thrustMul), SHIP.bowThruster.Tmax, 1e3);
/** Less than this is not drawn [N]. */
const SMALL = 0.01;
/** How hard a tug works, as a share of her bollard pull: up to the first of these she is green, up to the second amber,
 *  above it in the warning colour. This simulator's choice, not a published limit. */
export const TUG_LOAD = [0.5, 0.8];
/** The three steps a load or a speed is shown in. */
const step3 = () => [C.ok, C['alt-crash'], C.warn];
const stepOf = (v: number, [lo, hi]: readonly number[]) => (v < lo ? 0 : v <= hi ? 1 : 2);
const fmtT = (N: number) => `${(Math.abs(N) / 9.81e3).toFixed(Math.abs(N) < 98.1e3 ? 1 : 0)} t`;
const still = (): [number, number] => [0, 0], NO_WIND = { V: 0, from: 0 };
let push = { wet: emptyBreakdown(0), calm: emptyBreakdown(0) };
/** What the current does to her hull: the water's force on it as she moves now, less what it would be if the water stood
 *  still. In her own axes [N]; `x`: where along her it acts. Null without a current. */
export function currentPush() {
  const { model, state: st, env } = S.rt; if (Math.hypot(...env.current(st.n, st.e)) < 0.03) return null;
  if (push.wet.pods.length !== SHIP.pods.length) push = { wet: emptyBreakdown(SHIP.pods.length), calm: emptyBreakdown(SHIP.pods.length) };
  model.accel(st, env, NO_WIND, null, push.wet); model.accel(st, { ...env, current: still }, NO_WIND, null, push.calm);
  const a = push.wet.hull, b = push.calm.hull, Y = a.Y - b.Y, half = SHIP.L / 2;
  return { X: a.X - b.X, Y, x: Math.abs(Y) > 1 ? Math.max(-half - SHIP.xg, Math.min(half - SHIP.xg, (a.N - b.N) / Y)) : 0 };
}
/** What the wind, the current and the tugs do to her: where in her axes each acts, and for a tug where her figure stands (`at`),
 *  on her far side, as the arrow ends in the hull. */
function outerForces() {
  const rt = S.rt, k = forceScale(), least = SMALL / k * SHIP.L, w = rt.bd.wind, cur = currentPush(), out: { id: string; x: number; y: number; X: number; Y: number; text: string; col: string; at?: number }[] = [];
  if (Math.hypot(w.X, w.Y) > least) out.push({ id: 'wind', x: SHIP.windage.xw, y: 0, X: w.X, Y: w.Y, text: `WIND ${fmtT(Math.hypot(w.X, w.Y))}`, col: C.muted });
  if (cur && Math.hypot(cur.X, cur.Y) > least) out.push({ id: 'current', x: cur.x, y: 0, X: cur.X, Y: cur.Y, text: `CURRENT ${fmtT(Math.hypot(cur.X, cur.Y))}`, col: C.guide });
  for (const t of rt.tugs) if (tugEngaged(t) && Math.abs(t.F) > 5e3) out.push({ id: t.name, x: t.x, y: -Math.sign(t.F) * (SHIP.B / 2 + 2), X: 0, Y: t.F, at: t.side * (SHIP.B / 2 + (t.F * t.side > 0 ? 64 : 24)), text: `${t.F * t.side < 0 ? 'PUSH' : 'PULL'} ${fmtT(t.F)}`, col: step3()[stepOf(Math.abs(t.F) / t.Fmax, TUG_LOAD)] });
  return out;
}

export function drawTugs() {
  const rt = S.rt, est = shownPose();
  for (const t of rt.tugs) {
    if (!tugEngaged(t)) continue;                         // standing by out of sight until called
    const pulling = t.F * t.side > 1e3;
    const off = pulling ? 45 : SHIP.B / 2 + 6;
    ctx.save(); bodyTransform(est); ctx.translate(t.x, t.side * off);
    if (pulling) { ctx.strokeStyle = C.ink; ctx.lineWidth = px(1); ctx.beginPath(); ctx.moveTo(0, -t.side * 6); ctx.lineTo(0, -t.side * (off - SHIP.B / 2)); ctx.stroke(); }
    ctx.rotate(t.side > 0 ? Math.PI / 2 : -Math.PI / 2); // tug's bow toward the ship
    if (pulling) ctx.rotate(Math.PI);
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(6, 5); ctx.lineTo(-14, 5); ctx.lineTo(-14, -5); ctx.lineTo(6, -5); ctx.closePath();
    ctx.fillStyle = C.hull; ctx.fill(); ctx.strokeStyle = t.repos > 0 ? C.muted : C.ink; ctx.lineWidth = px(1.4); ctx.stroke();
    ctx.restore();
    if (Math.abs(t.F) > 5e3 && !S.layers.forces) {           // with the forces on, drawShip puts it with the others
      ctx.save(); bodyTransform(est);
      ctx.strokeStyle = ctx.fillStyle = C.ink; ctx.lineWidth = px(2);
      const Fs = SHIP.L * 0.25 / t.Fmax, y0 = -Math.sign(t.F) * (SHIP.B / 2 + 2);
      arrow(t.x, y0, t.x, y0 + t.F * Fs, Math.max(4, px(9)));
      ctx.restore();
    }
  }
}

export function drawShip() {
  const rt = S.rt, bd = rt.bd, st = rt.state, est = shownPose();
  if (S.disp.truth) { ctx.save(); bodyTransform(st); hullPath(); ctx.strokeStyle = C.muted; ctx.lineWidth = px(1); ctx.setLineDash([px(2), px(2)]); ctx.stroke(); ctx.restore(); }
  ctx.save(); bodyTransform(est);
  hullPath(); ctx.fillStyle = C.hull; ctx.fill(); ctx.strokeStyle = C.own; ctx.lineWidth = px(2); ctx.stroke();
  { const d0 = SHIP.look.decks[0], hw = SHIP.B / 2 - d0.inset - 1.5; ctx.fillStyle = C.own; ctx.globalAlpha = 0.16; ctx.fillRect(d0.x0 * 0.85, -hw * 0.75, (d0.x1 - d0.x0) * 0.85, hw * 1.5); ctx.globalAlpha = 1; }
  ctx.strokeStyle = C.own; ctx.lineWidth = px(1);
  ctx.strokeRect(SHIP.bridgeX - 4, -SHIP.B / 2 + 0.5, 8, SHIP.B - 1);            // bridge / conning position
  ctx.beginPath(); ctx.arc(SHIP.bridgeX, 0, px(3), 0, Math.PI * 2); ctx.stroke(); // CCRP
  ctx.beginPath(); ctx.moveTo(-SHIP.L / 2 - SHIP.xg, 0); ctx.lineTo(SHIP.L / 2 + 4 - SHIP.xg, 0);
  ctx.setLineDash([px(4), px(4)]); ctx.stroke(); ctx.setLineDash([]);
  // damage: dented plating amber, breaches red along the side (or the keel line for the bottom)
  if (rt.damageOn && rt.damage.any) {
    const B = SHIP.B;
    for (const z of rt.damage.zones) {
      if (!z.dent) continue;
      const c = rt.damage.comp[z.section], x0 = c.x - c.len / 2 + 1, x1 = c.x + c.len / 2 - 1;
      ctx.strokeStyle = z.hole > 0 ? C.warn : '#d89a2a'; ctx.lineWidth = px(z.hole > 0 ? 5 : 3);
      if (z.side === 0) ctx.setLineDash([px(5), px(4)]);
      const y = z.side * B * 0.44;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  // her own fenders, hung over the side: squeezed by the load on them, coloured as the quay's are
  const sf = rt.world.shipFenders;
  if (sf?.length) {
    const defl = new Map<number, number>();
    for (const f of rt.ci.shipFenders ?? []) defl.set(f.i, f.defl);
    for (let i = 0; i < sf.length; i++) {
      const f = sf[i], d = Math.min(defl.get(i) ?? 0, f.height), over = d > f.dRated * f.height, h = Math.max(0.3, f.height - d);
      ctx.save(); ctx.translate(f.x + f.nx * h / 2, f.y + f.ny * h / 2); ctx.rotate(Math.atan2(f.ny, f.nx) + Math.PI / 2);
      ctx.beginPath(); ctx.roundRect(-f.width / 2, -h / 2, f.width, h, h / 2);
      ctx.fillStyle = over ? C.warn : d > 0 ? C.own : C.ink; ctx.fill();
      ctx.restore();
    }
  }
  // fairleads
  if (full()) for (const l of rt.lines) { ctx.fillStyle = C.muted; ctx.fillRect(l.fair[0] - 0.8, l.fair[1] - 0.8, 1.6, 1.6); }
  const btx = SHIP.bowThruster.x, Fs = forceScale(), least = SMALL / Fs * SHIP.L;
  const thrust = (x: number, y: number, X: number, Y: number, col: string, w = 2.4) => { if (Math.hypot(X, Y) < least) return; ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = px(w); arrow(x, y, x + X * Fs, y + Y * Fs, px(9)); };
  if (SHIP.bowThruster.Tmax > 0) { ctx.strokeStyle = C.muted; ctx.strokeRect(btx - 1.5, -7, 3, 14); }
  if (SHIP.sternThruster) {
    const sx = SHIP.sternThruster.x; ctx.strokeStyle = C.muted; ctx.strokeRect(sx - 1.5, -5, 3, 10);
    const sb = bd.sbt;
    if (S.layers.forces && sb) thrust(sx, 0, 0, sb.Y, C.own);
  }
  if (S.layers.forces) thrust(btx, 0, 0, bd.bt.Y, C.own);
  SHIP.pods.forEach((p, i) => {
    const ps = st.pods[i], b = bd.pods[i];
    if (p.kind === 'shaft') { drawShaft(p, ps, b, i); if (S.layers.forces) thrust(p.x, p.y, b.X, b.Y, SHIP.pods.length > 1 ? podColors[i] : C.own); return; }
    // the unit's thrust axis: a waterjet pushes against its jet, so its glyph points opposite the nozzle
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(unitAxis(p, ps));
    const T = b.T, wl = Math.min(90, Math.abs(T) / 400e3 * 60);
    if (wl > 2) {
      const sg = T >= 0 ? -1 : 1;
      ctx.fillStyle = podColors[i]; ctx.globalAlpha = 0.16;
      ctx.beginPath(); ctx.moveTo(sg * 3, -2.2); ctx.lineTo(sg * (3 + wl), -2.2 - wl * 0.18); ctx.lineTo(sg * (3 + wl), 2.2 + wl * 0.18); ctx.lineTo(sg * 3, 2.2); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = podColors[i];
    ctx.beginPath(); ctx.ellipse(0, 0, 4.2, 1.7, 0, 0, Math.PI * 2); ctx.fill();
    // propeller: ahead of the pod on a pulling Azipod, behind the leg on a pushing Z-drive
    if (p.kind !== 'waterjet' && p.kind !== 'vsp') ctx.fillRect(p.azimuth?.pusher ? -4.2 : 3.4, -2.6, 0.8, 5.2);
    ctx.restore();
    if (S.layers.forces) thrust(p.x, p.y, b.X, b.Y, podColors[i]);
  });
  if (S.layers.forces) for (const f of outerForces()) thrust(f.x, f.y, f.X, f.Y, f.col, 2);
  ctx.restore();
  // wash striking a wall
  ctx.strokeStyle = C.own; ctx.lineWidth = px(1.2);
  if (full()) for (const h of rt.wash.hits) { ctx.globalAlpha = Math.min(0.9, h.f / 60e3); ctx.beginPath(); ctx.arc(h.e, h.n, 4 + h.f / 20e3, 0, Math.PI * 2); ctx.stroke(); }
  ctx.globalAlpha = 1;
  if (rt.ci.active) { ctx.fillStyle = C.warn; for (const p of rt.ci.points) { ctx.beginPath(); ctx.arc(p.e, p.n, px(5), 0, Math.PI * 2); ctx.fill(); } }
  // heading line and speed vector from the CCRP (ECDIS convention)
  const r = rt.sensors.out;
  const [cn, ce] = bodyToWorld(est, SHIP.bridgeX, 0);
  ctx.strokeStyle = C.ink; ctx.lineWidth = px(1);
  ctx.beginPath(); ctx.moveTo(ce, cn); ctx.lineTo(ce + Math.sin(est.psi) * SHIP.L * 1.5, cn + Math.cos(est.psi) * SHIP.L * 1.5); ctx.stroke();
  if (r.sog > 0.05) {
    const T = S.disp.vecMin * 60;
    ctx.strokeStyle = ctx.fillStyle = C.ink; ctx.lineWidth = px(2);
    arrow(ce, cn, ce + Math.sin(r.cog) * r.sog * T, cn + Math.cos(r.cog) * r.sog * T, px(9));
  }
}

/** Propeller (with its wash) and the rudder behind it, in body coordinates. */
function drawShaft(p: PodSpec, ps: { alpha: number; rpm: number }, b: { T: number }, i: number) {
  const sh = p.shaft!, col = SHIP.pods.length > 1 ? podColors[i] : C.own, D = sh.prop.D;
  const T = b.T, wl = Math.min(90, Math.abs(T) / 400e3 * 50);
  if (wl > 2) {
    const sg = T >= 0 ? -1 : 1;
    ctx.fillStyle = col; ctx.globalAlpha = 0.16;
    ctx.beginPath(); ctx.moveTo(p.x + sg * 1, p.y - D / 2); ctx.lineTo(p.x + sg * (1 + wl), p.y - D / 2 - wl * 0.15); ctx.lineTo(p.x + sg * (1 + wl), p.y + D / 2 + wl * 0.15); ctx.lineTo(p.x + sg * 1, p.y + D / 2); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = col; ctx.fillRect(p.x - 0.7, p.y - D / 2, 1.4, D);
  if (sh.rudder) {
    const rd = sh.rudder, chord = rd.A / rd.H;
    ctx.save(); ctx.translate(rd.xR, p.y); ctx.rotate(-ps.alpha);
    ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(px(2.5), 1.2); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(chord * 0.3, 0); ctx.lineTo(-chord * 0.7, 0); ctx.stroke();
    ctx.restore();
  }
}

/** How far the fenders by this point of a quay stand off it (0 where there are none within 25 m). */
function fenderStandoff(n: number, e: number) {
  const F = S.sc.fenders, idx = S.rt.index;
  let best = 25, h = 0;
  const visit = (f: (typeof F)[number]) => { const d = Math.hypot(f.n - n, f.e - e); if (d < best) { best = d; h = Math.max(0, (f.n - n) * f.nn + (f.e - e) * f.ne); } };
  if (fenIndexed(idx, F)) for (const i of idx.fen.query(n - 25, e - 25, n + 25, e + 25)) visit(F[i]);
  else F.forEach(visit);
  return h;
}
/** Distance from bow and stern shoulders to the nearest structure, with closing speed. */
/** Choosing a start on the chart: a ghost of her hull where she would lie, green with water enough under her, red without. */
/** The ring to turn the ghost by: how far ahead of her middle [m]. Clear of the bow, but never off a small chart. */
function handleAt() {
  const bow = Math.max(...HULL.map(q => q[0])), clear = Math.min(W, chartBottom() - (LAY.split === 'top' ? LAY.splitAt : LAY.chipsBottom));
  return Math.max(px(44), Math.min(bow + px(34), px(0.38 * clear)));
}
/** Where that ring is on the screen. */
export function startHandle(p: { n: number; e: number; psi: number }) {
  const a = p.psi * Math.PI / 180, r = handleAt();
  return toScr(p.n + r * Math.cos(a), p.e + r * Math.sin(a));
}
export function drawStartGhost(p: { n: number; e: number; psi: number; kn: number } | null, ok: boolean) {
  if (!p) return;
  ctx.save(); bodyTransform({ n: p.n, e: p.e, psi: p.psi * Math.PI / 180 } as Pose);
  hullPath();
  ctx.globalAlpha = 0.28; ctx.fillStyle = ok ? C.stbd : C.warn; ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = ok ? C.stbd : C.warn; ctx.lineWidth = px(2); ctx.setLineDash([px(5), px(4)]); ctx.stroke(); ctx.setLineDash([]);
  // her head: a line out ahead of the bow, to the ring that turns her
  const bow = Math.max(...HULL.map(q => q[0])), r = handleAt();
  ctx.beginPath(); ctx.moveTo(Math.min(bow, r), 0); ctx.lineTo(r, 0); ctx.stroke();
  ctx.beginPath(); ctx.arc(r, 0, px(11), 0, 2 * Math.PI); ctx.fillStyle = C.water; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(r, 0, px(4), 0, 2 * Math.PI); ctx.fillStyle = ok ? C.stbd : C.warn; ctx.fill();
  ctx.restore();
}
export function updateQuayLines(dt: number) {
  const est = shownPose();
  const refs = [SHIP.L * 0.35 - SHIP.xg, -SHIP.L * 0.4 - SHIP.xg];
  refs.forEach((x, k) => {
    let best: { d: number; n: number; e: number; pn: number; pe: number } | null = null;
    for (const side of [-1, 1]) {
      const [pn, pe] = bodyToWorld(est, x, side * SHIP.B / 2);
      const r = nearestStructure(pn, pe, S.sc.obstacles, 300, S.rt.index);
      if (!r) continue;
      let d = r[2];
      d -= fenderStandoff(r[0], r[1]);                    // to the fender face, where the quay has fenders
      if (!best || d < best.d) best = { d, n: r[0], e: r[1], pn, pe };
    }
    const q = S.quay[k];
    if (!best) { q.d = Infinity; return; }
    if (isFinite(q.d) && dt > 0) { const raw = (best.d - q.d) / dt; q.rate += (raw - q.rate) * Math.min(1, dt / 1.5); }
    else q.rate = 0;
    Object.assign(q, best);
  });
}
/** Closing on the quay [kn]: green below the first, amber up to the second, in the warning colour above it. */
export const CLOSING = [0.15, 0.3];
const near3 = [0, 0];
/** How fast this end of her closes on the quay, and the step that is; null while it does not, or the layer is off. With the
 *  training guide's marks on, the speed is held against the guide's own figure instead. */
function closingCue(k: number) {
  if (!S.layers.closing || S.guide.on && S.guide.vectors) return null;
  const v = closingSpeed(shownPose(), S.quay[k]), kn = v / KN; if (kn < 0.02) { near3[k] = 0; return null; }
  const step = Math.max(stepOf(kn, CLOSING), Math.min(near3[k], stepOf(kn + 0.02, CLOSING))); near3[k] = step;      // up at once, down a little later: it does not flicker
  return { v, step, col: step3()[step] };
}
export function drawQuayLines() {
  for (const [k, q] of S.quay.entries()) {
    if (!isFinite(q.d) || q.d > (full() ? 250 : 60)) continue;
    const c = closingCue(k); ctx.strokeStyle = c ? c.col : C.ink; ctx.lineWidth = px(c ? 2 + c.step : 1); if (!c) ctx.setLineDash([px(3), px(3)]);
    ctx.beginPath(); ctx.moveTo(q.pe, q.pn); ctx.lineTo(q.e, q.n); ctx.stroke(); ctx.setLineDash([]);
  }
}

// ---------------------------------------------------------------- screen overlay
export function latFmt(v: number) {
  const u = S.disp.unit;
  return u === 'cm' ? (Math.abs(v) * 100).toFixed(0) : u === 'kn' ? (Math.abs(v) / KN).toFixed(2) : Math.abs(v).toFixed(2);
}
export const latUnit = () => ({ cm: 'cm/s', ms: 'm/s', kn: 'kn' })[S.disp.unit];

/** Training guide, VECTORS on: the pivot point, where her sideways speed is zero. Drawn only while she turns. */
/** The pivot point, when it is asked for: as a layer, or among the training guide's marks. */
const pivotNow = (est: { v: number; r: number }) => (S.layers.pivot || S.guide.on && S.guide.vectors ? pivotPoint(SHIP, est.v, est.r) : null);
function drawPivot() {
  const est = shownPose(), pv = pivotNow(est); if (!pv) return;
  const [x, y] = toScr(...bodyToWorld(est, pv.x, 0));
  ctx.save();
  ctx.strokeStyle = C.guide; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.moveTo(x - 10, y); ctx.lineTo(x + 10, y); ctx.moveTo(x, y - 10); ctx.lineTo(x, y + 10); ctx.stroke();
  ctx.restore();
}

export const rangeText = (m: number) => (m >= 1852 ? `${(m / 1852).toFixed(1)} nm` : `${Math.round(m)} m`);
export const bearingText = (dn: number, de: number) => fmtDeg(Math.atan2(de, dn) / DEG);
// ---------------------------------------------------------------- the words on the chart
/** One of them: its middle and size [CSS px]. `plate`: on a ground of its own. */
export interface Word { text: string; x: number; y: number; w: number; h: number; font: string; col: string; plate: boolean }
/** This frame's, in the order they were given their places. */
export const words: Word[] = [];
/** The aids, names and soundings of the chart as they stand this frame, for the test handle. */
export const marksNow = () => marks;
/** The arrow at the edge towards a berth that is off the chart, and how it points. */
export let edge: { x: number; y: number; a: number } | null = null;
/** Which of its places a word had the last time. */
const held = new Map<string, number>();
/** The part of the chart that can be seen. */
const chartArea = (): Box => [LAY.split === 'left' ? LAY.splitAt : 0, LAY.split === 'top' ? LAY.splitAt : LAY.chipsBottom, W, chartBottom()];

/** Give them their places, what matters most first: her own hull is left clear, then what is about to happen to her, the aids
 *  to navigation, the berths, other ships, the names of places, and last the soundings. */
function placeWords(now: number, m: Marks | null) {
  words.length = 0; lookAtCards(now); placeGauge();
  const k = textK(), H16 = 16 * k, est = shownPose(), room = new Room(), area = chartArea(), [l, t, r, b] = area;
  const num = `500 ${chartPx()} ${C.fontNum}`, name = `600 ${chartPx()} ${C.fontLabel}`;
  const onIt = (x: number, y: number) => x > l && x < r && y > t && y < b;
  /** `texts`: the whole of it, then a shorter one for where that does not fit. */
  const put = (texts: string[], font: string, col: string, at: (w: number) => [number, number][], o: { must?: boolean; bare?: boolean; id?: string; h?: number } = {}) => {
    ctx.font = font;
    for (const [i, text] of texts.entries()) {
      const w = ctx.measureText(text).width + (o.bare ? 0 : 8), h = o.h ?? H16;
      const p = settle(room, area, at(w), w, h, o.must && i === texts.length - 1, o.id ? held.get(o.id) : 0);
      if (!p) continue;
      if (o.id) held.set(o.id, p.i);
      words.push({ text, x: p.x, y: p.y, w, h, font, col, plate: !o.bare }); return;
    }
    if (o.id) held.delete(o.id);
  };
  if (held.size > 200) held.clear();
  // what lies over the chart, and the scale and north arrow at its foot
  for (const c of cards) room.hold(c);
  if (gauge.on) room.hold(gaugeBox());
  for (const c of noteBoxes) room.hold(c);
  room.hold(scaleBox); room.hold([W - LAY.padR - 26, LAY.trayTop - 44, W - LAY.padR, LAY.trayTop]);
  // her
  const [ox, oy] = toScr(...bodyToWorld(est, hullMid(), 0));
  for (const c of hullBoxes(ox, oy, SHIP.LOA * S.view.scale, SHIP.B * S.view.scale, est.psi - S.view.rot)) room.hold(c);
  // what is about to happen
  const tracks = trackWords(), step = 18 * k, targets = S.rt.traffic.filter(q => !q.setup.moored);
  const track = (q: (typeof tracks)[number]) => { const [x, y] = toScr(q.n, q.e); if (x > 0 && x < W && y > 0 && y < H) put([q.text], num, q.col, w => (q.kind === 'time' ? [[x, y], ...around(x, y, 10 + w / 2, 4, step)] : stacked(x, y, step)), { must: q.kind === 'stop', id: q.kind === 'stop' ? 'stop' : q.text }); };
  for (const q of tracks) if (q.kind === 'stop') track(q);
  const ship = (q: Traffic) => {
    const ai = q as Known, [x, y] = toScr(q.st.n, q.st.e), a = q.ais; if (!onIt(x, y)) return;
    const full = ai.name ?? q.setup.label, tail = ai.anchor ? ' · at anchor' : ` · ${fmtKn(a.sog, 0)}`, dx = Math.max(12, ringOf(q) + 4), said = (n: number) => `${a.danger ? '! ' : ''}${shorten(full, n)}${tail}`;
    put([...new Set([said(24), said(9)])], name, a.danger ? C.warn : C.ink, w => around(x, y, dx + w / 2, 8, dx + 10 * k), { must: a.danger, bare: true, id: `ais ${S.rt.traffic.indexOf(q)}` });
  };
  for (const q of targets) if (q.ais.danger) ship(q);
  const tow = S.rt.escort?.line;
  if (tow && !tow.parted && tow.mode !== 'released' && tow.T > 5e3) {
    const [a, c] = bodyToWorld(S.rt.state, tow.fairTug[0], tow.fairTug[1]), [d, e] = bodyToWorld(S.rt.escort!.st, tow.fairShip[0], tow.fairShip[1]), [x, y] = toScr((a + d) / 2, (c + e) / 2);
    put([`LINE ${(tow.T / 9.81e3).toFixed(0)} t`], `600 ${chartPx(12)} ${C.fontLabel}`, tow.T / tow.brake > 0.85 ? C.warn : C.own, w => around(x, y, 8 + w / 2, 6, 16 * k), { must: true, bare: true, id: 'tow' });
  }
  for (const q of tracks) if (q.kind !== 'stop') track(q);
  const pv = pivotNow(est);
  if (pv) { const [x, y] = toScr(...bodyToWorld(est, pv.x, 0)); put([`PIVOT ${pv.fromBow.toFixed(2)} L`], num, C.guide, w => around(x, y, Math.max(34, 12 + w / 2), 14, 24 * k), { must: true, id: 'pivot' }); }
  if (S.layers.forces) for (const f of outerForces()) {
    const k1 = forceScale(), [x, y] = toScr(...bodyToWorld(est, f.x + f.X * k1, f.at ?? f.y + f.Y * k1));
    if (onIt(x, y)) put([f.text], num, f.col, w => around(x, y, 8 + w / 2, 8, 16 * k), { id: `force ${f.id}` });
  }
  // aids to navigation; the depth over a shoal and the height under a bridge belong with them
  if (m) settleAids(m, toScr, room);
  for (const sh of S.sc.shoals) if (sh.label) {
    const [x, y] = toScr(sh.poly.reduce((a, p) => a + p[0], 0) / sh.poly.length, sh.poly.reduce((a, p) => a + p[1], 0) / sh.poly.length);
    if (onIt(x, y)) put([sh.label], `italic 500 ${chartPx(12)} ${C.fontNum}`, C.ink, () => stacked(x, y, 22 * k, 1), { must: true, bare: true });
  }
  for (const [n, e, text, warn] of clearances) { const [x, y] = toScr(n, e); if (onIt(x, y)) put([text], num, warn ? C.warn : C.ink, () => stacked(x, y, step, 1), { must: true, h: 14 * k }); }
  // berths: hers, how far off the quay is, and the ones the chart names
  edge = null; placeTarget(put, room, area, est);
  quayWords(put, est);
  if (m) settleNames(m, toScr, room, true, k);
  for (const q of targets) { const [x, y] = toScr(q.st.n, q.st.e); if (onIt(x, y)) room.hold([x - 8, y - 8, x + 8, y + 8]); }
  for (const q of targets) if (!q.ais.danger) ship(q);
  if (m) { settleNames(m, toScr, room, false, k); settleSoundings(m, toScr, room, k); }
}
/** The middle of her hull, from her reference point. */
const hullMid = () => (Math.max(...HULL.map(q => q[0])) + Math.min(...HULL.map(q => q[0]))) / 2;
type Put = (texts: string[], font: string, col: string, at: (w: number) => [number, number][], o?: { must?: boolean; bare?: boolean; id?: string; h?: number }) => void;

/** The berth to make for: its name at the mark, or, while that is off the chart, an arrow at the edge towards it with
 *  the range and true bearing from her. */
function placeTarget(put: Put, room: Room, area: Box, est: Pose) {
  const tg = S.berth.target; if (!tg) return;
  const [x, y] = toScr(tg.n, tg.e), d = Math.hypot(tg.n - est.n, tg.e - est.e), [l, t, r, b] = area, num = `500 ${chartPx()} ${C.fontNum}`;
  if (x > l + 6 && x < r - 6 && y > t + 6 && y < b - 6) {
    const a = tg.psi * DEG - S.view.rot, reach = (p: number, q: number) => (S.view.scale * (Math.abs(p) * SHIP.LOA + Math.abs(q) * SHIP.B)) / 2;
    const up = reach(Math.cos(a), Math.sin(a)) + 14, side = reach(Math.sin(a), Math.cos(a)) + 8;
    // not over her once she is nearly in
    if (d > SHIP.LOA / 2) put([tg.name, shorten(tg.name, 18)], num, C.guide, w => { const cx = Math.max(l + 4 + w / 2, Math.min(r - 4 - w / 2, x)); return [[cx, y + up], [cx, y - up], [x + side + w / 2, y], [x - side - w / 2, y]]; }, { must: true, id: 'berth' });
    return;
  }
  // where the line towards it from the middle of the chart leaves it, clear of the note and of what lies over the chart
  const [ox, oy] = chartCentre(), dx = x - ox, dy = y - oy, low = b - t > 190 ? 92 : 22;
  const k = Math.min(dx > 0 ? (r - 20 - ox) / dx : dx < 0 ? (l + 20 - ox) / dx : Infinity, dy > 0 ? (b - low - oy) / dy : dy < 0 ? (t + 20 - oy) / dy : Infinity);
  let ax = ox + dx * k, ay = oy + dy * k;
  const over = [...cards, ...(gauge.on ? [gaugeBox()] : [])], on = (x: number, y: number) => over.find(c => x > c[0] - 16 && x < c[2] + 16 && y > c[1] - 16 && y < c[3] + 16);
  for (let c = on(ax, ay), i = 0; c && i < 4; c = on(ax, ay), i++) {
    const [x0, y0, x1, y1] = c, ways = ([[ax, y1 + 17], [ax, y0 - 17], [x0 - 17, ay], [x1 + 17, ay]] as [number, number][]).filter(([x, y]) => x > l + 14 && x < r - 14 && y > t + 14 && y < b - 14);
    const clear = ways.filter(p => !on(...p)), best = (clear.length ? clear : ways).sort((p, q) => Math.hypot(p[0] - ax, p[1] - ay) - Math.hypot(q[0] - ax, q[1] - ay))[0];
    if (!best) break; [ax, ay] = best;
  }
  edge = { x: ax, y: ay, a: Math.atan2(dy, dx) }; room.hold([ax - 13, ay - 13, ax + 13, ay + 13]);
  const s = ax > (l + r) / 2 ? -1 : 1;
  put([`${rangeText(d)} ${bearingText(tg.n - est.n, tg.e - est.e)}`], num, C.guide, w => [[ax + s * (w / 2 + 19), ay], [ax + s * (w / 2 - 12), ay - 24], [ax + s * (w / 2 - 12), ay + 24], [ax + s * (w / 2 - 12), ay + 49], [ax + s * (w / 2 - 12), ay - 49]], { must: true, id: 'arrow' });
}
/** How far bow and stern are off the quay, and how fast that changes. */
function quayWords(put: Put, est: ReturnType<typeof shownPose>) {
  const gv = S.guide.on && S.guide.vectors;
  for (const [k, q] of S.quay.entries()) {
    if (!isFinite(q.d) || q.d > (full() ? 250 : 60)) continue;  // clean: only once you are close in
    const [x0, y0] = toScr(q.pn, q.pe), [x1, y1] = toScr(q.n, q.e);
    const closing = q.rate < -0.005;
    let txt = full() ? `${k ? 'AFT' : 'FWD'} ${q.d.toFixed(1)} m ${closing ? '▾' : q.rate > 0.005 ? '▴' : ''}${latFmt(q.rate)}` : `${q.d.toFixed(1)} m`;
    let col = closing && q.d < 15 && -q.rate > 0.15 ? C.warn : C.muted;
    const cl = gv ? closingSpeed(est, q) : 0, cue = closingCue(k);
    if (cue) { txt = `${full() ? `${k ? 'AFT' : 'FWD'} ` : ''}${q.d.toFixed(1)} m ${'▾'.repeat(cue.step + 1)} ${latFmt(cue.v)} ${latUnit()}`; col = cue.col; }
    if (gv && cl > 0.005) {                   // training guide: the closing speed against the guideline for this distance
      const g = guideSpeed(SHIP, q.d);
      txt = full() ? `${k ? 'AFT' : 'FWD'} ${q.d.toFixed(1)} m ▾${latFmt(cl)} / ${latFmt(g)}` : `${q.d.toFixed(1)} m ▾${latFmt(cl)} / ${latFmt(g)}`;
      col = cl > 1.5 * g ? C.warn : C.guide;
    }
    // on the line between them; where that is too short, beyond the quay, clear of her side
    const D0 = Math.hypot(x1 - x0, y1 - y0), a = est.psi - S.view.rot, side = Math.sign((q.pe - est.e) * Math.cos(est.psi) - (q.pn - est.n) * Math.sin(est.psi));
    const [ux, uy] = D0 > 1 ? [(x1 - x0) / D0, (y1 - y0) / D0] : [Math.cos(a) * side, Math.sin(a) * side];
    put([txt], `500 ${chartPx()} ${C.fontNum}`, col, w => { const far = Math.abs(ux) * w / 2 + Math.abs(uy) * 8 * textK() + 4; return [[(x0 + x1) / 2, (y0 + y1) / 2], ...[0, 18, 36].map((m): [number, number] => [x1 + ux * (far + m), y1 + uy * (far + m)])]; }, { must: true, id: `quay ${k}` });
  }
}
/** Where the scale stands. */
let scaleBox: Box = [0, 0, 0, 0];

export function drawOverlay() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawPivot();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const o of words) {
    if (o.plate) { ctx.fillStyle = C['panel-solid']; ctx.globalAlpha = 0.85; ctx.fillRect(o.x - o.w / 2, o.y - o.h / 2, o.w, o.h); ctx.globalAlpha = 1; }
    ctx.font = o.font; ctx.fillStyle = o.col; ctx.fillText(o.text, o.x, o.y);
  }
  if (edge) {
    ctx.save(); ctx.translate(edge.x, edge.y); ctx.rotate(edge.a);
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-7, -9); ctx.lineTo(-3, 0); ctx.lineTo(-7, 9); ctx.closePath();
    ctx.fillStyle = C.guide; ctx.fill(); ctx.strokeStyle = C['panel-solid']; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }
  // scale bar + north arrow
  const trayTop = LAY.trayTop;
  const target = 110 / S.view.scale;
  const nice = [10, 20, 25, 50, 100, 200, 250, 500, 1000].find(v => v >= target * 0.6) ?? 1000;
  const L = nice * S.view.scale, x0 = LAY.split === 'left' ? LAY.splitAt + 12 : LAY.padL, y0 = trayTop - 14;
  ctx.font = `500 ${chartPx()} ${C.fontNum}`;
  ctx.strokeStyle = ctx.fillStyle = C.ink; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x0, y0 - 4); ctx.lineTo(x0, y0); ctx.lineTo(x0 + L, y0); ctx.lineTo(x0 + L, y0 - 4); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillText(`${nice} m`, x0 + 4, y0 - 4);
  const inL = `${(nice / SHIP.L).toFixed(2)} L`; ctx.fillText(inL, x0 + L + 6, y0 + 2);
  scaleBox = [x0 - 2, y0 - 4 - 13 * textK(), x0 + L + 8 + ctx.measureText(inL).width, y0 + 2];
  const nx = W - 14 - LAY.padR, ny = trayTop - 30;
  ctx.save(); ctx.translate(nx, ny); ctx.rotate(-S.view.rot);
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(5, 7); ctx.lineTo(0, 3); ctx.lineTo(-5, 7); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('N', nx, ny + 10);
  drawNote();
}

export const ALT_SHORT: Record<Alt, string> = { current: 'AS SET', port: 'TURN PORT', stbd: 'TURN STBD', crash: 'CRASH STOP', coast: 'STOP RPM' };
export function trackOutcome(t: Track): { text: string; bad: boolean } {
  if (landing(t, S.berth.target, SHIP)) return { text: `lands in ${t.contactT!.toFixed(0)} s`, bad: false };
  if (onHerLines(t, S.rt)) return { text: 'lies on her lines', bad: false };
  if (t.contactT !== null) return { text: `contact in ${t.contactT.toFixed(0)} s`, bad: true };
  if (S.rt.aground) return { text: 'aground', bad: true };
  if (t.groundT !== null) return { text: `aground in ${t.groundT.toFixed(0)} s`, bad: true };
  if (t.stopT !== null) return { text: `stops ${(t.stopDist / SHIP.L).toFixed(1)} L · ${t.stopT.toFixed(0)} s`, bad: false };
  const p = t.poses[t.poses.length - 1];
  return { text: `clear · ${fmtKn(Math.hypot(p.u, p.v))} at ${p.t.toFixed(0)} s`, bad: false };
}
