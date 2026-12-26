import './style.css';
import { afterWelcome, answer, answered, forget, forgetAll, initApp, notLoaded, persist, placeToast, toast } from './app';
import { tabRow } from './ui/tabs';
addEventListener('azb-model-failed', e => toast(`Couldn't download the 3D model of ${(e as CustomEvent<string>).detail}, so it is drawn in plain shapes. Check the connection${location.hostname === 'volartech.github.io' ? ', and open SHIPSHAPE from its new address' : ''}.`,
  location.hostname === 'volartech.github.io' ? { label: 'Open', run: () => location.assign('https://shipshape.skipjack.app/') } : undefined, 9000));
import type { View3D } from './view3d/view';
import { DEG, KN, SHIP, SHIPS, propulsionKind, propulsionSummary, setShip, type ShipSpec } from './physics/ship';
import { Traffic } from './physics/traffic';
import { TrafficAI, groundVel, makeTraffic } from './physics/aitraffic';
import { AisMap, computeAis } from './ui/ais';
import { initChips, restartUpFront } from './ui/chips';
import { helmKeyed, initAlerts, updateAlerts } from './ui/alerts';
import { drawFold, folded, initFold } from './ui/fold';
import { calm } from './ui/motion';
import { initEndCard, resetEnd, runScore, updateEnd } from './ui/endcard';
import { keepOwn, linkTo, readLink, savedLast, saveLast, shipOf, type Weather } from './link';
import { askOpen, askPlace } from './ui/suit';
import { consoleUp, helpOpen, initHelp, nameChip, nameChips, openHelp, tickHints } from './ui/help';
import { canSee, cancelReplay, clearTape, initReplay, openReplay, record, rewind, runNo } from './ui/replay';
import { drawGoal, hideGoal, initGoal, showGoal } from './ui/goal';
import { initLayers, showLayers } from './ui/layers';
import { initReadouts, setPreset, showReadouts } from './ui/readouts';
import { beside, initPanels, openPanel, refill, shutPanel, syncPanels } from './ui/panels';
import { across, actual, ahead, along, asSlider, lever, refreshSliders, sayValue, turned } from './ui/slider';
import { EASY, setWelcomeSkipped, showWelcome, welcomeOpen, welcomeSkipped } from './ui/welcome';
import { drawDamagePlan, renderDamage } from './ui/dmgpanel';
import { EditMode, editAt, loadBerth, resetBerth } from './ui/berthedit';
import { initBerthPicker, renderBerthPicker, targetFor } from './ui/berthpicker';
import { addShipFenderAt, clearShipFenders, cycleShipFenderSize, loadShipFenders, removeShipFenderNear, shipFenderCount } from './ui/shipfenders';
import { SPEEDS_KN, pick as startPick, saveStart, savedStart } from './ui/startpick';
import { initLockPanel, lockLine, updateLockPanel } from './ui/lockpanel';
import { initBridgePanel, updateBridgePanel } from './ui/bridgepanel';
import { exerciseMarks, exerciseOn, initGuide, resetGuide, updateGuide } from './ui/guide';
import type { Exercise } from './guide/types';
import { small, takesTugs } from './guide/families';
import { berthFits, berthPose, displacement, type BerthSpec } from './physics/berths';
import { IceState } from './physics/ice';
import { HeelGauge, buildDpStation, buildJetStation, buildStation, buildTugStation, Station, POD_ROWS, thrusterSaid } from './ui/stations';
import { HULL, buildHull, setHull } from './physics/contact';
import { AZ_LIMIT, makeState, thrusterWeak, wrap } from './physics/sim';
import { DT, LeverMode, Runtime } from './physics/runtime';
import { byHand, LINE, WinchMode, lineMBL, linePull, lineSide } from './physics/mooring';
import { forecastJob } from './forecast';
import type { Alt, Track } from './physics/predict';
import { SCENARIOS, OPEN_WATER, safeStart, startDepthOk, Scenario, berthFor, currentField, currentNow, streamFactor, depthAt, canStart, homeOf, placeFor, suits, navDepthAt, waterOf, type Water } from './scenarios';
import { TIDE_STAGES, type TideStage } from './physics/levels';
import { ensureScenario } from './scenes/loaders';
import { areaProgress, prefetchArea } from './scenes/areafetch';
import { AREAS } from './scenes/areas';
import { loadChart } from './ui/chart';
import { haptic, suspendAudio, uiTick, unlockAudio, updateAudio } from './ui/audio';
import { fmtDeg, fmtKn, fmtPct, fmtPowerOf, pad3, pad3d, sgn, signed } from './ui/fmt';
import { AngleDetent, LinearDetent, detentSlider, dragControl, holdOnTouch, stepBack, nudgeAngle, nudgeLinear, onFeel } from './ui/controls';
import { icon } from './ui/icons';
import { caption, nudgeButton, nudgeSlider } from './ui/nudge';
import { countUse } from './stats';
import { ANCHOR, SHACKLE } from './physics/anchor';
onFeel(uiTick);
import { FRAME_BACK, FRAME_MAX, Pace, speedText } from './ui/pace';
import { pause, S, SPEEDS, ghostInterval, ghostTimes } from './ui/state';
import { sanitizeSettings, type Settings } from './ui/settings-schema';
import * as D from './ui/draw';
import { renderModel, renderNone, renderPoster, renderTrials, renderValidation, drawPosterPlots } from './ui/sheet';
import { predictWorker, trialsWorker } from './workers';
import { Helper, neverCame } from './helper';
import { envWatch } from './ui/telemetry';
import { initialOrders } from './physics/startorders';

setHull(buildHull(SHIP.L, SHIP.B, SHIP.xg, SHIP.LOA));
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------------------------------------------------------- scenario
function applyEnv() {
  const rt = S.rt;
  rt.env.windSpeed = S.env.windKn * KN;
  rt.env.windFrom = S.env.windFrom * DEG;
  rt.env.gusts = S.env.gusts;
  const base = currentField(S.sc, S.env.curKn, S.env.curSet), sc = S.sc;
  // a tidal stream floods and ebbs with the tide: slack at high and low water, strongest half-way
  rt.env.current = sc.tidalStream ? (n, e) => { const f = streamFactor(sc, rt.state.t), c = base(n, e); return [c[0] * f, c[1] * f]; } : base;
  rt.look(); envWatch.afresh();
  syncEnvUI();
}

/** Under 500 t: too small for harbour tugs, and she starts stopped in a place laid out for big ships. */

/** Load a scenario: at its start, or (practice off a berth) at a given pose. */
function loadScenario(sc: Scenario, at?: { n: number; e: number; psi: number; kn: number }) {
  clearTape();
  S.sc = sc; ff.left = 0;
  loadBerth();                                            // this device's own fenders and bollards, if any
  postHarbour();                                          // …and the predictor worker sees the same ones
  setEdit(null); closeStartPick();
  const shipChanged = setShip(S.shipId ?? sc.ship ?? 'becancour') !== S.rt?.spec;
  if (sc.berthFace) sc.berth = berthFor(sc, SHIP.B, 0);
  else if (sc.pose) { const p = sc.pose(SHIP); sc.berth = { n: p.n, e: p.e, psi: p.psi }; sc.mooringSide = p.side; }
  S.berth.target = targetFor(sc);
  if (shipChanged) {
    setHull(buildHull(SHIP.L, SHIP.B, SHIP.xg, SHIP.LOA));
    sheetStarted = false; sheetWorker?.terminate(); sheetWorker = null;      // pilot card, trials: recompute for this ship
  }
  // the player's own start for this scenario, if they chose one on the chart
  const mine = at ? null : savedStart(sc);
  $('b-own').hidden = !mine;
  if (mine) {
    const w = startDepthOk(sc, mine, SHIP.LOA, SHIP.B, SHIP.T);
    setTimeout(() => toast(w.ok ? 'Starting where you chose. To undo it: PLACE, then Back to normal start.'
      : `Starting where you chose, but ${isFinite(w.least) ? `there is only ${w.least.toFixed(1)} m there for the ${SHIP.name}'s ${SHIP.T} m draught` : 'she lies in a quay there'}.`), 300);
  }
  // a ship that draws too much for the start spot starts on the nearest deep-enough water instead
  const s0 = at || mine ? { ...(at ?? mine!), moved: 0, floats: true, room: true } : safeStart(sc, SHIP.LOA, SHIP.B, SHIP.T);
  if (s0.moved > 1 && s0.floats) setTimeout(() => toast(s0.room ? `Too shallow for the ${SHIP.name} at the usual start: she starts ${s0.moved.toFixed(0)} m away, in deeper water.`
    : `No room for the ${SHIP.name} at the usual start: she starts ${s0.moved.toFixed(0)} m away.`), 300);
  const kn0 = at ? at.kn : mine ? mine.kn : small(SHIP) && !suits(sc, SHIP) ? 0 : sc.start.kn, rpm0 = Math.min(1, kn0 / SHIP.vmaxKn);
  const st = makeState(SHIP, s0.n, s0.e, s0.psi, kn0);
  st.pods.forEach(p => (p.rpm = rpm0));
  S.cmd = { pods: SHIP.pods.map(() => ({ alpha: 0, rpm: rpm0 })), bt: 0, mode: 'twin' };
  // shaft ships start on the nearest telegraph step (or pitch), engine running
  initialOrders(SHIP, kn0).forEach((o, i) => {
    if (!o) return;
    Object.assign(S.cmd.pods[i], o); st.pods[i].rpm = o.rpm; if (o.pitch !== undefined) st.pods[i].pitch = o.pitch; if (o.bucket !== undefined) st.pods[i].bucket = o.bucket;
  });
  if (SHIP.sternThruster) S.cmd.sbt = 0;
  Object.assign(S.env, { windKn: sc.windKn, windFrom: sc.windFrom, curKn: sc.currentKn, curSet: sc.currentSet, gusts: sc.gusts }, asLinked);
  // the tide where the player last put it (high water unless they chose otherwise)
  if (sc.tidalStream && sc.levels) sc.levels.tideT0 = TIDE_STAGES.find(x => x.id === S.env.tide)?.t0 ?? 0;
  // tide, canal and lock: the level where the ship is, and the lock master
  const water = S.water = waterOf(sc, () => st.t);
  S.rt = new Runtime(SHIP, st, S.cmd,
    { windSpeed: 0, windFrom: 0, gusts: false, current: () => [0, 0], depth: sc.depth },
    { obstacles: sc.obstacles, fenders: sc.fenders, bollards: sc.bollards, depthAt: water?.depthAt ?? depthAt(sc), tugBP: sc.tugBP,
      bridges: sc.bridges, bridgeLevel: () => water?.level('outer') ?? sc.tide ?? 0,
      ...(water ? { lock: water.lock ?? undefined, lineZ: lineHeights(sc, water, SHIP) } : {}),
      // lines on the side she lies to at the berth she makes for; any berth with bollards can take them
      mooringSide: S.berth.target?.side ?? sc.mooringSide ?? (sc.bollards.length ? -1 : undefined),
      tugSide: !takesTugs(SHIP) || !sc.tugSide ? undefined : S.berth.pick?.sc === sc.id ? (-S.berth.pick.side as -1 | 1) : sc.tugSide });
  if (sc.linesBoth) S.rt.setMooringSide(0);
  if (sc.moored && !at && !mine && s0.moved < 1) S.rt.moor();
  if (sc.thrusters === false && SHIP.station === 'yacht') S.rt.thrusters = false;
  S.rt.sensors.mode = S.sensMode;
  loadShipFenders();                                      // the fenders this device hangs over her side
  if (sc.escort) S.rt.attachEscort(sc.escort, SHIPS[sc.escort.ship]);
  if (sc.dpScript) S.rt.dpScript = sc.dpScript.map(x => ({ ...x }));
  if (sc.traffic) S.rt.traffic = sc.traffic.map(t => new Traffic(SHIPS[t.ship], t));
  S.traffic.seed = (Math.random() * 2 ** 31) >>> 0;
  setRandomTraffic(false);
  S.rt.damageOn = S.disp.damage === 'on';
  if (lostShown) { lostShown = false; pause.drop('user'); }                // stopped when the last ship was lost: this one runs
  if (sc.ice) S.rt.ice = new IceState(sc.ice);
  applyEnv();
  S.view.follow = true; S.view.at = [0, 0]; S.view.cN = st.n; S.view.cE = st.e;
  S.view.scale = (Math.min(innerWidth, Math.max(300, innerHeight - 380)) / 520) * sc.zoom;
  S.pred.tracks = []; S.pred.margin = []; marginAt = -Infinity;
  S.quay.forEach(q => { q.d = Infinity; q.rate = 0; });
  $('b-lines').hidden = !S.rt.lines.length; $('b-tugs').hidden = !S.rt.tugs.length;     // a tug as own ship does not call tugs
  openPanel(null);
  initLockPanel(); initBridgePanel();
  resetGuide();
  ($('bt') as HTMLInputElement).value = '0';
  setLever('twin');
  mountStation(); consoleUp(); crashStop = false; setAzLimit();
  buildLines(); buildTugs(); renderBerthPicker();
  D.initParticles();
  if (shipChanged) renderModel(S.rt.model.h);
  onScenarioLoaded();
  if (!CAPTURE) showGoal();
  renderScenarioList();
  renderShipList();
  syncButtons();
}

/** Heights above datum of the fairleads (the level she floats at plus her freeboard) and of each bollard (the
 *  quay's, given above the scenario's still level; a floating bollard rides with the water it is in). */
function lineHeights(sc: Scenario, w: Water, sp: ShipSpec) {
  const still = sc.tide ?? 0, lock = w.lock;
  const levelBy = (n: number, e: number) => {
    if (lock) { const [s, x] = lock.local(n, e); if (s >= 0 && s <= lock.L && Math.abs(x) <= lock.def.width / 2 + 3) return lock.eta; }
    return w.level(w.zoneAt(n, e));
  };
  return (st: { n: number; e: number }) => ({
    fair: levelBy(st.n, st.e) + sp.look.freeboard,
    bol: (i: number) => {
      const inf = sc.bollardInfo?.[i], p = sc.bollards[i];
      if (!inf || !p) return still + (sc.landHeight ?? 2) + 0.5;
      return inf.kind === 'floating' || inf.float ? levelBy(p[0], p[1]) + inf.z : still + inf.z;
    },
  });
}

let sheetStarted = false;
const postedData = new Set<string>();
let openSeq = 0;
let loading: Scenario | null = null;                      // the place being fetched
/** While a place is being fetched: how far it is, on its row in the menu, or over the chart when the menu is closed. */
let loadShow = 0;
function showLoading() {
  clearTimeout(loadShow);
  const c = loading?.area ? areaProgress(loading.area) : null, mb = (x: number) => (x / 1e6).toFixed(1), far = c ? `${mb(c.got)} / ${mb(c.all)} MB` : '';
  document.querySelectorAll<HTMLElement>('#scenarios .row').forEach(r => {
    const on = !!loading && r.dataset.place === loading.id, b = r.querySelector('button')!, w = r.querySelector<HTMLElement>('.who')!;
    if (on) { b.setAttribute('aria-busy', 'true'); w.dataset.was ??= w.textContent!; w.textContent = `Loading chart… ${far}`; }
    else if (w.dataset.was !== undefined) { b.removeAttribute('aria-busy'); w.textContent = w.dataset.was; delete w.dataset.was; }
  });
  const box = $('loading'); box.hidden = !loading || !sheet.hidden;
  if (loading) { const t = `Loading the chart: ${loading.name}`; if ($('loading-what').textContent !== t) $('loading-what').textContent = t; $('loading-far').textContent = far; loadShow = window.setTimeout(showLoading, 120); }
}
/** Give up on a place still being fetched, if there is one on screen to stay in. */
function cancelLoad() {
  if (!loading || !S.rt) return;
  openSeq++; toast(`Loading ${loading.name} was cancelled`);
  loading = null; showLoading(); pause.drop('load'); syncButtons();
}
/** Weather from the link she was opened with, for as long as she stays in its place; and the player's own ship meanwhile. */
let asLinked: Partial<Weather> | null = null, linkedShip: { own: string | null } | undefined;
/** The address says where she is. (Some browsers refuse it in a page opened from a file.) */
const address = (q: string) => { if (location.protocol !== 'file:') try { history.replaceState(null, '', q); } catch { /* it stays as it was */ } };
const tooShallow = (sp: ShipSpec, at: Scenario) => (at.tugsOnly && !sp.towPoints ? `${at.name} needs a tug` : at.dpOnly && sp.station !== 'dp' ? `${at.name} needs a ship with a DP system` : `The ${sp.name} needs ${sp.T} m; ${at.name} is too shallow`);
/**
 * Load a scenario, fetching its chart and depth data first if it has any. `ship`: the ship to take (null: the
 * scenario's own; left out: the one in use). A ship that cannot float there goes to a place of her own instead;
 * with `keep: 'place'` (the player picked the place) she stays behind and the scenario's own ship is taken.
 * `pick: false`: not chosen now (the first place, a restart), so the address and what is saved stay as they are.
 * False when nothing was loaded: the chart did not come, or a later pick took over.
 */
async function openScenario(sc: Scenario, { at, ship: shipId = S.shipId, keep = 'ship', pick = true }: { at?: { n: number; e: number; psi: number; kn: number }; ship?: string | null; keep?: 'ship' | 'place'; pick?: boolean } = {}) {
  const seq = ++openSeq;                                  // a later pick wins over a download still in flight
  const done = () => { if (seq === openSeq) { loading = null; showLoading(); pause.drop('load'); syncButtons(); } };
  let said = '';
  for (;;) {
    const sp = SHIPS[shipId ?? sc.ship ?? 'becancour'];
    // a hand-built place too shallow for her is known before anything is loaded: its own ship instead
    if (shipId && !sc.needsData && !canStart(sc, sp)) { said = `${tooShallow(sp, sc)}. Loaded with the ${SHIPS[sc.ship ?? 'becancour'].name}.`; shipId = null; continue; }
    if (sc.needsData || sc.chart) {
      loading = sc; pause.add('load'); clearTimeout(loadShow); loadShow = window.setTimeout(showLoading, 150);      // nothing to say about one that is here already
      try {
        const [data] = await Promise.all([ensureScenario(sc), sc.chart ? loadChart(sc.chart) : null]);
        // the worker installs the same pack with the berths the main thread settled on (no checking twice)
        if (data && !postedData.has(data.area)) { predictor.tell(`area ${data.area}`, { kind: 'area', id: data.area, pack: data.pack.slice(0), specs: sc.berthSpecs?.map(({ match: _m, ...b }: BerthSpec & { match?: unknown }) => b) }); postedData.add(data.area); }
      } catch (err) {
        if (seq !== openSeq) return false;
        console.error(err);
        said = `Could not load the chart for ${sc.name} (${navigator.onLine ? (err as Error)?.message ?? err : 'no connection'}). Check the connection and pick it again.`;
        answer(said, 12000);
        if (S.rt) { done(); return false; }
        sc = SCENARIOS.find(s => !s.needsData && canStart(s, sp)) ?? homeOf(sp);     // nothing on screen yet: somewhere that needs no download
        break;
      }
      if (seq !== openSeq) return false;
    }
    // the chart is here: is there water for her?
    if (at || !shipId || canStart(sc, sp)) break;
    if (keep === 'place') { said = `${tooShallow(sp, sc)}. Loaded with the ${SHIPS[sc.ship ?? 'becancour'].name}.`; shipId = null; break; }
    const to = homeOf(sp);
    said = `${tooShallow(sp, sc)}, so she opens at ${to.name}.`;
    sc = to;
  }
  done();
  S.shipId = shipId;
  if (pick) { asLinked = null; linkedShip = undefined; saveLast(sc, shipId); address(linkTo(sc, shipOf(sc, shipId).id)); }
  loadScenario(sc, at);
  if (said) setTimeout(() => toast(said, undefined, 9000), 320);          // after what loading has to say
  countUse(SHIP.id, sc.id);
  return true;
}
/** The training guide starts an exercise: her scenario, her ship, her speed and the weather the exercise asks for. */
async function startExercise(ex: Exercise) {
  const sc = SCENARIOS.find(s => s.id === ex.scenario)!;
  closeSheet();
  if (!await openScenario(sc, { ship: ex.ship, at: ex.kn !== undefined ? { n: sc.start.n, e: sc.start.e, psi: sc.start.psi, kn: ex.kn } : undefined })) return;
  const w = ex.env;
  hideGoal();                                             // the exercise has its own card
  if (w) { if (w.windKn !== undefined) S.env.windKn = w.windKn; if (w.windFrom !== undefined) S.env.windFrom = w.windFrom; if (w.curKn !== undefined) S.env.curKn = w.curKn; if (w.curSet !== undefined) S.env.curSet = w.curSet; applyEnv(); }
  pause.drop('user'); syncButtons();
}
let onScenarioLoaded = () => { build3d(); set3dTag(); };
let creditFn: ((id: string) => string) | null = null;
function set3dTag() { if (v3) $('v3d-tag').textContent = [v3.backend, creditFn?.(S.sc.id)].filter(Boolean).join(' · '); }

// ---------------------------------------------------------------- 3D view (lazy)
let v3: View3D | null = null, v3Loading = false;
/** Behind the chart nothing is built: what has changed meanwhile waits until the 3D view is looked at again. */
function build3d() { if (S.disp.view !== '2d') v3?.build(); }
(globalThis as unknown as { __azb: unknown }).__azb = { S, D, get v3() { return v3; }, tick(ms: number) { capT += ms; frame(capT); } };   // console / test handle
const CAMS: [typeof S.disp.cam, string][] = [['bridge', 'BRIDGE'], ['port', 'PORT WING'], ['stbd', 'STBD WING'], ['chase', 'CHASE'], ['pods', 'PODS']];
function timeOfDay(): 'day' | 'dusk' | 'night' {
  const p = S.disp.palette;
  if (p !== 'auto') return p;
  const t = document.documentElement.getAttribute('data-theme');
  if (t) return t === 'dark' ? 'night' : 'day';
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
}
/** The night dimmer: how dark the sheet over the screen is. */
function dimmer() {
  const b = S.disp.bright, e = document.documentElement; $('dim').hidden = b >= 1;
  if (b < 1) { e.dataset.dim = ''; e.style.setProperty('--dark', String(+(1 - b).toFixed(2))); } else { delete e.dataset.dim; e.style.removeProperty('--dark'); }
}
/** Puts the palette on the page, the console's dress by day with it, and has the canvases read their colours again. */
function dress() {
  const e = document.documentElement, set = (k: string, v: string | null) => (v ? e.setAttribute(k, v) : e.removeAttribute(k));
  set('data-palette', S.disp.palette === 'auto' ? null : S.disp.palette);
  set('data-console', S.disp.dayConsole === 'light' && timeOfDay() === 'day' ? 'light' : null);
  D.readTheme(); drawPosterPlots();
}
function layout3d() {
  const pane = $('v3d'), mode = S.disp.view;
  pane.hidden = mode === '2d';
  $('map').style.visibility = mode === '3d' ? 'hidden' : '';
  D.LAY.split = null;
  pane.className = '';
  if (mode === '2d') return;
  let bot = D.LAY.overlayTray ? innerHeight : D.LAY.trayTop;
  if (bot < innerHeight * 0.3) bot = innerHeight;          // tray hidden (kiosk / capture)
  const portrait = innerHeight > innerWidth * 1.05;
  let x = 0, y = 0, w = innerWidth, h = Math.round(bot);
  if (mode === 'split' && portrait) {
    y = D.LAY.chipsBottom + 4; h = Math.round((bot - y) * 0.52);
    D.LAY.split = 'top'; D.LAY.splitAt = y + h; pane.className = 'split-top';
  } else if (mode === 'split') {
    y = D.LAY.hudBottom; h = bot - y; w = Math.round(innerWidth * 0.5);
    D.LAY.split = 'left'; D.LAY.splitAt = w; pane.className = 'split-left';
  }
  Object.assign(pane.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  v3?.resize(w, h);
}
$('b-cam').onclick = () => {
  const i = CAMS.findIndex(c => c[0] === S.disp.cam);
  S.disp.cam = CAMS[(i + 1) % CAMS.length][0];
  if (v3) v3.cam = S.disp.cam;
  syncButtons();
};
/** Auto: High (reflections, ambient occlusion) on desktops, Low on phones and tablets. */
function gfxQuality(backend: string): 'low' | 'high' {
  if (S.disp.gfx !== 'auto') return S.disp.gfx;
  return matchMedia('(pointer: coarse)').matches || !backend ? 'low' : 'high';
}
/** Some browsers remember that a script did not come and fail it again without asking: from the second try on it is then
 *  asked for at an address of its own. */
let tries3d = 0;
async function load3d() {
  try { return await import('./view3d/view'); } catch (err) {
    const url = tries3d++ ? /https?:\S+/.exec((err as Error).message)?.[0] : null; if (!url) throw err;
    return await import(/* @vite-ignore */ `${url}?try=${tries3d}`) as typeof import('./view3d/view');
  }
}
/** `reset`: made anew after the driver took it away; false when it would not start. */
async function ensure3d(reset = false): Promise<boolean> {
  if (v3 || v3Loading) return !!v3;
  v3Loading = true; const wait = (on: boolean) => { $('v3d-wait').hidden = !on; }; wait(true);
  let got = false;
  try {
    const m = await load3d(); got = true;
    const v = await m.createView($<HTMLCanvasElement>('c3d'));
    v.cam = S.disp.cam;
    v.setQuality(gfxQuality(v.backend));
    if (v.lost) throw new Error('graphics context lost');
    v.onBusy = b => { if (v === v3) wait(b); }; v.onLost = () => { if (v === v3) lost3d(); };
    v3 = v; v.setTime(timeOfDay()); layout3d(); v.build();
    creditFn = m.sceneryCredit; set3dTag();
    return true;
  } catch (err) {
    console.error(err);
    if (reset) return false;
    if (got) leave3d(`3D view could not start on this device (${(err as Error).message || err}). Staying on the chart.`);
    else { leave3d(); void notLoaded(!navigator.onLine ? '3D needs a connection the first time. Try again when online.' : '3D could not be loaded. Try again; if it still fails, reload the page.'); }
    return false;
  } finally { v3Loading = false; }
}
/** Back to the chart, and why. */
function leave3d(why?: string) { S.disp.view = '2d'; layout3d(); syncButtons(); $('v3d-wait').hidden = true; if (why) toast(why); }
let lostAt = -Infinity;
/** The driver has taken the 3D view away. A new one takes its place on a new canvas (the old one may never be given back);
 *  where that will not start, or is taken away again within a minute, the chart does. */
async function lost3d() {
  const again = performance.now() - lostAt < 60000; lostAt = performance.now(); v3 = null;
  const c = $('c3d'); c.replaceWith(c.cloneNode());
  if (S.disp.view === '2d') return;                        // made when it is looked at again
  for (const ms of again ? [] : [0, 700, 1500]) {
    if (ms) await new Promise(r => setTimeout(r, ms));     // the driver may need a moment itself
    if (await ensure3d(true)) return;
    const c = $('c3d'); c.replaceWith(c.cloneNode());
    if ((S.disp.view as string) === '2d') return;
  }
  leave3d('3D was reset by the graphics driver. Tap 3D to restart.');
}
function set3d(mode: typeof S.disp.view) {
  S.disp.view = mode;
  if (mode !== '2d') { ensure3d(); build3d(); }
  layout3d(); syncButtons();
  if (mode !== '2d') $('b-cam').scrollIntoView({ block: 'nearest', inline: 'nearest' });    // the chip that comes with the view
  requestAnimationFrame(() => { D.refreshLayout(); layout3d(); placePanels(); });
}
// look around: drag; zoom (binoculars) with wheel or pinch
{
  const c = $('v3d'), pts = new Map<number, [number, number]>();       // not on the canvas: that can be replaced
  let pinch0 = 0;
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch0 = 0; });
  c.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p || !v3) return;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      const [a2, b2] = [...pts.values()], d1 = Math.hypot(a2[0] - b2[0], a2[1] - b2[1]);
      if (pinch0 && d0 > 0) v3.zoomBy(d1 / d0);
      pinch0 = d1; return;
    }
    v3.drag(e.clientX - p[0], e.clientY - p[1], c.clientHeight);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
  });
  const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch0 = 0; };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => { e.preventDefault(); v3?.zoomBy(Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  c.addEventListener('dblclick', () => v3?.resetLook());
}

// ---------------------------------------------------------------- predictor worker
const predictor = new Helper<object, { id: number; tracks: Track[]; error?: string }>(predictWorker, a => {
  S.pred.pending = false;
  if (a.error) console.warn('prediction failed:', a.error);
  if (a.id === S.pred.jobId) { S.pred.tracks = a.tracks; const m = a.tracks.find(t => t.margin)?.margin; if (m) S.pred.margin = m; }
}, why => { S.pred.pending = false; console.warn('prediction worker error', why); },
n => { S.pred.pending = false; if (n === 1) void notLoaded('The predictor could not be loaded. Trying again.'); });
/** Tell the worker the berth's fenders and bollards (after the berth editor, or a saved layout, changed them). */
function postHarbour() { predictor.tell(`harbour ${S.sc.id}`, { kind: 'harbour', id: S.sc.id, fenders: S.sc.fenders, bollards: S.sc.bollards }); }
/** The margin takes six tracks more to work out: once a second is enough. */
let marginAt = -Infinity;
function requestPrediction(now: number) {
  // a reply that never came (worker busy for seconds, or lost): send again rather than wait forever
  if (S.pred.pending && now - S.pred.lastSend > 2000) S.pred.pending = false;
  if (S.pred.mode === 0 || S.pred.pending || now - S.pred.lastSend < 250) return;
  const rt = S.rt, r = rt.sensors.out;
  S.pred.interval = ghostInterval(r.sog / KN);
  S.pred.horizon = ghostTimes().at(-1)!;
  const onboard = S.pred.source === 'onboard';
  const job = forecastJob(rt, S.sc, { id: ++S.pred.jobId, onboard, horizon: S.pred.horizon, alts: ['current', ...(S.pred.mode === 2 ? S.pred.alts : [])], curKn: S.env.curKn, curSet: S.env.curSet, water: S.water?.snap(), margin: S.layers.margin && now - marginAt > 900 });
  if (job.unsure) marginAt = now;
  S.pred.pending = true; S.pred.lastSend = now;
  predictor.ask(job);
}

// ---------------------------------------------------------------- HUD
function setLat(id: string, v: number) {
  const el = $(id);
  el.textContent = (v < -0.005 ? '◂ ' : v > 0.005 ? '▸ ' : '') + D.latFmt(v);
  el.className = 'val ' + (v < -0.005 ? 'port' : v > 0.005 ? 'stbd' : '');
}
function updateHud() {
  const rt = S.rt, r = rt.sensors.out, est = r.est;
  $('r-hdg').textContent = pad3d(r.hdg / DEG);
  $('r-sog').textContent = (r.sog / KN).toFixed(1);
  $('r-stw').textContent = (r.stw / KN).toFixed(1);
  $('r-cog').textContent = r.sog > 0.1 ? pad3(r.cog / DEG) : '—'; $('r-cog').classList.toggle('none', r.sog <= 0.1);
  $('r-rot').textContent = sgn(r.rot / DEG * 60);
  $('hud').classList.toggle('no-lat', !S.disp.latSpd);        // switched off: no empty readouts
  setLat('r-bow', est.v + est.r * (SHIP.L * 0.42 - SHIP.xg));
  setLat('r-stern', est.v + est.r * (-SHIP.L * 0.42 - SHIP.xg));
  $('r-long').textContent = signed(est.u, D.latFmt(est.u));
  document.querySelectorAll('.u-lat').forEach(el => (el.textContent = D.latUnit()));
  const ukc = rt.ukc;
  const ukcEl = $('r-ukc');
  ukcEl.textContent = rt.aground ? 'AGROUND' : isFinite(ukc) ? Math.max(0, ukc).toFixed(1) : '—';
  ukcEl.className = 'val' + (rt.aground ? ' ground' : !isFinite(ukc) ? ' none' : ukc < 0.5 ? ' port' : '');
  restartUpFront(rt.aground || !!rt.damage.lost);
  const w = envWatch.now;
  $('r-wind').textContent = w.wind > 0.5 ? `Wind ${fmtDeg(w.from / DEG)} ${fmtKn(w.wind, 0)}, ${w.gusting ? `gusts ${(w.gust / KN).toFixed(0)}, ` : ''}rel ${sgn(w.rel / DEG)}°` : 'Wind calm';
  $('r-cur').textContent = w.cur > 0.03 ? `Current est ${fmtDeg(w.set / DEG)} ${fmtKn(w.cur)}` : 'Current est nil';
  const d = rt.depthHere;
  $('r-depth').textContent = isFinite(d) ? `Depth ${d.toFixed(1)} m, squat ${rt.sq.toFixed(2)} m` : 'Depth deep';
  $('r-heel').textContent = rt.roll ? `Heel ${heelText(rt.heel)}` : '';
  const st = rt.status, used = st.podPower.reduce((a, b) => a + b, 0) + st.btPower;
  // independent diesels (tugs, two-strokes): show the installed power, not a switchboard
  const avail = st.avail > 1e8 || !SHIP.pods.some(p => !p.kind || p.kind === 'azipod' || p.shaft?.engine.type === 'electric')
    ? SHIP.pods.reduce((a, p) => a + p.P, 0) + SHIP.bowThruster.P + (SHIP.sternThruster?.P ?? 0) : st.avail;
  $('r-pwr').textContent = `Power ${fmtPowerOf(used, avail)}${st.limited ? ' limited' : ''}`;
  const t = Math.floor(rt.state.t);
  $('r-time').textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')} ${speedText(SPEEDS[S.speedIdx], pace.slow)}`;
  showHeld();
  updateAlerts();
  if (station) station.update(); else { updateTray(); heelAz.draw(); }
  if (folded()) drawFold();
  updateLegend();
}

const heelText = (phi: number) => { const a = Math.round(Math.abs(phi / DEG)); return a ? `${a}° to ${phi < 0 ? 'port' : 'starboard'}` : 'nil'; };

/** While she is held, PAUSED stands beside the clock and on the chart (in the row of the scale, or over the 3D view). */
function showHeld() {
  const on = S.paused && !sheetOpen(), el = $('held'), only3d = S.disp.view === '3d'; $('r-held').hidden = !on;
  if (!!el.textContent !== on) el.textContent = on ? 'PAUSED' : '';
  if (on) { el.style.right = `${D.LAY.padR + (only3d ? 0 : D.rowEnd)}px`; el.style.bottom = `${innerHeight - D.LAY.trayTop + (only3d ? 26 : 9)}px`; }
}
let legendOpen = !matchMedia('(max-width: 600px), (max-height: 520px)').matches;
let legendHtml = '', legendOf = '', legendH = 0;
function updateLegend() {
  const lg = $('legend'), rt = S.rt;
  const rows: string[] = [];
  const fx: string[] = [];
  if (Math.abs(rt.bank.Y) > 15e3) fx.push(`Bank ${(Math.abs(rt.bank.Y) / 9.81e3).toFixed(0)} t, stern to ${rt.bank.Y < 0 ? 'port' : 'stbd'}`);
  if (Math.hypot(rt.wash.X, rt.wash.Y) > 15e3) fx.push(`Wash off the wall ${(Math.hypot(rt.wash.X, rt.wash.Y) / 9.81e3).toFixed(0)} t`);
  if (rt.roll && Math.abs(rt.heel) > 3 * DEG) fx.push(`Heel ${heelText(rt.heel)}`);
  if (rt.sq > 0.15) fx.push(`Squat ${rt.sq.toFixed(2)} m, UKC ${Math.max(0, rt.ukc).toFixed(2)} m`);
  if (rt.nearCritical) fx.push(`Approaching critical speed for this depth: ${fmtPct(rt.fnh)}`);
  const shown = S.pred.mode ? S.pred.tracks.filter(t => t.alt === 'current' || (S.pred.mode === 2 && S.pred.alts.has(t.alt))) : [];
  const row = (t: Track) => { const o = D.trackOutcome(t); return `<span class="row"><svg class="sw" viewBox="0 0 30 4" aria-hidden="true"><path d="M0 2h30" style="stroke:${D.altColor(t.alt)}" stroke-dasharray="${D.ALT_DASH[t.alt].join(' ')}"/></svg><span class="nm">${D.ALT_SHORT[t.alt]}</span><span class="oc${o.bad ? ' bad' : ''}">${o.text}</span></span>`; };
  if (legendOpen) {
    if (S.pred.mode) { rows.push(`<span class="hd">Prediction ${S.pred.steps === 'fixed' ? `${S.pred.horizon} s` : `${S.pred.count} × ${S.pred.interval} s`}, ${S.pred.source === 'onboard' ? 'onboard' : 'ideal'} ${icon('up')}</span>`); shown.forEach(t => rows.push(row(t))); }
    if (fx.length) rows.push(`<span class="hd">Effects</span>` + fx.map(t => `<span class="row"><span class="oc">${t}</span></span>`).join(''));
  } else if (S.pred.mode || fx.length) {
    // collapsed: the as-set track plus anything that ends badly. Up before the first track is worked out too, or the focus would fall off it
    const bad = shown.filter(t => t.alt !== 'current' && D.trackOutcome(t).bad).length;
    const cur = shown.find(t => t.alt === 'current');
    rows.push(`<span class="hd">Prediction ${S.pred.horizon} s${bad ? `, ${bad} what-if ${icon('warn', 'warning')}` : ''}${fx.length ? `, ${fx.length} effect${fx.length > 1 ? 's' : ''}` : ''} ${icon('down')}</span>`);
    if (cur) rows.push(row(cur));
  }
  const html = rows.join('');
  if (html !== legendHtml) { legendHtml = html; lg.innerHTML = html; }
  lg.hidden = rows.length === 0 || (S.disp.detail === 'clean' && S.pred.mode !== 2);
  lg.setAttribute('aria-expanded', String(legendOpen));
  // above the chart's note, or over it where there is no room for both
  const of = `${innerWidth} ${innerHeight} ${lg.hidden} ${html}`; if (of !== legendOf) { legendOf = of; legendH = lg.offsetHeight; }
  const clear = D.noteTop + 2, room = D.LAY.trayTop - clear - legendH > Math.max(D.LAY.chipsBottom, D.LAY.alertsBottom) + 8;
  lg.style.bottom = `${innerHeight - D.LAY.trayTop + (room && S.disp.view !== '3d' ? clear : 36)}px`;
}

// ---------------------------------------------------------------- tray: levers / joystick
/** One lever works both pods. */
const linked = () => (S.rt.lever === 'twin' ? ', linked' : '');
/** The joystick and its twist stay where they are let go of (STICK STAYS). */
let stays = false;
class Dial {
  c: HTMLCanvasElement; g: CanvasRenderingContext2D; size = 120;
  dragging = false;
  ang = new AngleDetent();                               // 5° detents, snap to dead ahead / astern
  constructor(public i: number) {
    this.c = $('dial-' + i) as HTMLCanvasElement;
    this.g = this.c.getContext('2d')!;
    const joy = () => S.rt.lever === 'joy';
    // the joystick: on the left pad, for as long as it is held
    this.c.addEventListener('pointerdown', e => { if (joy() && this.i === 0) { this.c.setPointerCapture(e.pointerId); this.dragging = true; this.joyFrom(e); } });
    this.c.addEventListener('pointermove', e => { if (joy() && this.dragging && this.c.hasPointerCapture(e.pointerId)) this.joyFrom(e); });
    const let_go = () => { this.dragging = false; if (!joy() || this.i) return; if (stays) this.dragging = !!(S.rt.joy.x || S.rt.joy.y); else { S.rt.joy.x = 0; S.rt.joy.y = 0; } };
    this.c.addEventListener('pointerup', let_go); this.c.addEventListener('pointercancel', let_go);
    // the azimuth handle
    let from = 0;
    dragControl(this.c, {
      off: joy,
      handle: () => { const { cx, cy, R } = this.geom(), a = S.cmd.pods[this.i].alpha; return [cx + Math.sin(a) * R * 0.86, cy - Math.cos(a) * R * 0.86]; },
      begin: () => { from = S.cmd.pods[this.i].alpha; this.ang.begin(from); },
      to: (x, y) => { const a = this.bearing(x, y); if (a !== null) this.write(this.ang.update(a)); },
      by: (x0, y0, x, y) => { const a0 = this.bearing(x0, y0), a = this.bearing(x, y); if (a0 !== null && a !== null) this.write(this.ang.update(from + a - a0)); },
      end: () => this.write(this.ang.release()),           // stays exactly where it was let go
      zero: () => { this.write(0); uiTick('zero'); },
    });
    const side = this.i ? 'Starboard' : 'Port', c = () => S.cmd.pods[this.i], ps = () => S.rt.state.pods[this.i], stick = () => joy() && this.i === 0, push = () => { this.dragging = !!(S.rt.joy.x || S.rt.joy.y); };
    asSlider(this.c, {
      label: () => (stick() ? 'Joystick' : joy() ? 'Pods, worked by the joystick' : `${side} pod azimuth${linked()}`), min: -180, max: 180, now: () => (stick() ? S.rt.joy.y * 100 : wrap(c().alpha) / DEG),
      text: () => (stick() ? [ahead(S.rt.joy.y, ''), across(S.rt.joy.x, '%', '')].filter(Boolean).join(', ') || 'centred'
        : joy() ? S.rt.state.pods.map(p => fmtDeg(p.alpha / DEG)).join(' and ')
        : `${fmtDeg(c().alpha / DEG)}${Math.cos(c().alpha - ps().alpha) > Math.cos(3 * DEG) ? '' : `, actual ${fmtDeg(Math.round(ps().alpha / DEG / 5) * 5)}`}, rpm ${ahead(c().rpm)}${actual(c().rpm, ps().rpm)}`),
      off: () => joy() && this.i === 1,
      // the joystick stays where the keys put it for as long as it has the focus
      step: (a, dir, size) => { const j = S.rt.joy; if (!stick()) this.write(turned(c().alpha, dir, size)); else { if (a === 'x') j.x = along(j.x, dir, size); else j.y = along(j.y, dir, size); push(); } },
      home: () => { if (!stick()) this.write(0); }, end: () => { if (!stick()) this.write(Math.PI); },
      zero: () => { if (stick()) { S.rt.joy.x = S.rt.joy.y = 0; push(); } else this.write(0); },
      left: () => { if (stick() && !stays) this.dragging = false; },
    });
  }
  resize() { this.size = this.c.clientWidth; this.c.width = this.c.height = Math.round(this.size * D.DPR); }
  /** Centre and radius of the dial [client px]. */
  geom() {
    const r = this.c.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: r.width / 2 - 14 };
  }
  joyFrom(e: PointerEvent) {
    const { cx, cy, R } = this.geom(), dx = e.clientX - cx, dy = e.clientY - cy;
    const k = Math.min(1, Math.hypot(dx, dy) / R) / (Math.hypot(dx, dy) / R || 1);
    S.rt.joy.x = Math.max(-1, Math.min(1, dx / R * k));
    S.rt.joy.y = Math.max(-1, Math.min(1, -dy / R * k));
  }
  /** The direction of a point from the centre; none in the middle. Azimuth only: rpm lives on its own lever. */
  bearing(x: number, y: number) {
    const { cx, cy, R } = this.geom(), dx = x - cx, dy = y - cy;
    return Math.hypot(dx, dy) < R * 0.18 ? null : Math.atan2(dx, -dy);
  }
  write(a: number) { for (const j of S.rt.lever === 'twin' ? [0, 1] : [this.i]) S.cmd.pods[j].alpha = a; }
  draw() {
    const g = this.g, Sz = this.size, R = Sz / 2 - 14;
    if (R < 8) return;                                   // tray hidden / not laid out yet
    g.setTransform(D.DPR, 0, 0, D.DPR, 0, 0); g.clearRect(0, 0, Sz, Sz); g.translate(Sz / 2, Sz / 2);
    const joy = S.rt.lever === 'joy';
    if (joy && this.i === 0) return this.drawPad(R);
    if (joy && this.i === 1) return this.drawPodsIndicator(R);
    const col = D.kPod[this.i];
    this.face(R);
    this.ring(R);
    const ps = S.rt.state.pods[this.i];
    // actual: needle in the direction of pull (reversed rpm pulls the other way)
    const pull = ps.alpha + (ps.rpm < 0 ? Math.PI : 0), ra = (0.14 + 0.86 * Math.abs(ps.rpm)) * R;
    g.strokeStyle = col; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(pull) * ra, -Math.cos(pull) * ra); g.stroke();
    // pod body orientation
    g.save(); g.rotate(ps.alpha); g.fillStyle = col; g.globalAlpha = 0.35; g.fillRect(-3, -R * 0.12, 6, R * 0.24); g.restore(); g.globalAlpha = 1;
    // ordered azimuth: handle on the rim (where the pod is told to point)
    const c = S.cmd.pods[this.i], rc = R * 0.86;
    const hx = Math.sin(c.alpha) * rc, hy = -Math.cos(c.alpha) * rc;
    g.fillStyle = D.K['panel-solid']; g.strokeStyle = col; g.lineWidth = 2;
    g.beginPath(); g.arc(hx, hy, 9, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = col; g.beginPath(); g.arc(hx, hy, 3.5, 0, Math.PI * 2); g.fill();
    this.extras(R);
    const gh = S.guide.vectors ? S.guide.ghost?.units?.[this.i] : undefined;      // the training guide's suggested azimuth
    if (gh?.alpha !== undefined) {
      const gx = Math.sin(gh.alpha) * rc, gy = -Math.cos(gh.alpha) * rc;
      g.save(); g.strokeStyle = g.fillStyle = D.K.guide; g.lineWidth = 2; g.setLineDash([3, 3]);
      g.beginPath(); g.arc(gx, gy, 12, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(gx, gy, 2.5, 0, Math.PI * 2); g.fill(); g.restore();
    }
  }
  /** Power arc outside the ticks and control-system warnings inside the dial. */
  extras(R: number) {
    const g = this.g, st = S.rt.status, i = this.i;
    const frac = Math.min(1, st.podPower[i] / SHIP.pods[i].P);
    const a0 = Math.PI * 0.75, span = Math.PI * 1.5, col = D.kPod[i];
    // bezel: the pod's colour, dim for the whole range, bright for the power drawn, orange tip
    g.lineCap = 'round'; g.lineWidth = 5;
    g.strokeStyle = col; g.globalAlpha = 0.22; g.beginPath(); g.arc(0, 0, R + 12, a0, a0 + span); g.stroke(); g.globalAlpha = 1;
    if (frac > 0.005) {
      g.strokeStyle = st.rpmLimit[i] < 0.999 ? D.K.warn : col; g.shadowColor = col; g.shadowBlur = 8;
      g.beginPath(); g.arc(0, 0, R + 12, a0, a0 + span * frac); g.stroke(); g.shadowBlur = 0;
    }
    const ae = a0 + span * frac;
    g.fillStyle = D.K.own; g.beginPath(); g.arc(Math.cos(ae) * (R + 12), Math.sin(ae) * (R + 12), 3, 0, Math.PI * 2); g.fill();
    const w = st.revBlocked[i] ? 'REV BLOCKED' : st.revTaking[i] ? 'TAKING RPM OFF' : st.azLimited[i] ? `LIMIT ${Math.round(AZ_LIMIT.angle / DEG)}°` : st.split[i] ? `SPLIT ${fmtPct(0.7)}` : st.rpmLimit[i] < 0.999 ? 'PWR LIMIT' : '';
    if (w) {
      g.font = `600 ${Math.max(D.smallText(), R * 0.17).toFixed(1)}px ${D.K.fontLabel}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      // on a phone's small dial the longer ones take two lines, to stay clear of the scale
      const wide = (t: string) => g.measureText(t).width + 8, cut = wide(w) > 1.7 * R ? w.indexOf(' ') : -1;
      const rows = cut > 0 ? [w.slice(0, cut), w.slice(cut + 1)] : [w], tw = Math.max(...rows.map(wide)), y0 = R * 0.55 - (rows.length - 1) * 5;
      g.fillStyle = D.K['panel-solid']; g.fillRect(-tw / 2, y0 - 8, tw, 6 + 10 * rows.length);
      g.fillStyle = D.K.warn; rows.forEach((t, k) => g.fillText(t, 0, y0 + 10 * k));
    }
  }
  /** Dark dial face with a soft top light. */
  face(R: number) {
    const g = this.g, gr = g.createRadialGradient(0, -R * 0.4, R * 0.1, 0, 0, R + 4);
    gr.addColorStop(0, D.K.face); gr.addColorStop(1, D.K['face-2']);
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R + 4, 0, Math.PI * 2); g.fill();
  }
  ring(R: number) {
    const g = this.g;
    g.strokeStyle = D.K.rule; g.lineWidth = 1;
    for (const f of [0.14, 0.57, 1]) { g.beginPath(); g.arc(0, 0, R * f, 0, Math.PI * 2); g.stroke(); }
    for (let k = 0; k < 36; k++) {
      const a = k * 10 * DEG, big = k % 9 === 0, mid = k % 3 === 0;
      const r0 = R + 2, r1 = R + (big ? 9 : mid ? 6 : 3.5);
      g.strokeStyle = big ? D.K.ink : D.K.muted; g.lineWidth = big ? 1.5 : 1;
      g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * r1, -Math.cos(a) * r1); g.stroke();
    }
    g.strokeStyle = D.K.rule; g.beginPath(); g.moveTo(0, -R * 0.35); g.lineTo(R * 0.12, -R * 0.15); g.lineTo(R * 0.12, R * 0.3); g.lineTo(-R * 0.12, R * 0.3); g.lineTo(-R * 0.12, -R * 0.15); g.closePath(); g.stroke();
  }
  drawPad(R: number) {
    const g = this.g, j = S.rt.joy;
    this.face(R);
    g.strokeStyle = D.K.rule; g.lineWidth = 1;
    g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(-R, 0); g.lineTo(R, 0); g.moveTo(0, -R); g.lineTo(0, R); g.stroke();
    g.fillStyle = D.K.muted; g.font = `600 ${D.smallText()}px ${D.K.fontLabel}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (R > 24) { g.fillText('AHEAD', 0, -R + 10); g.fillText('ASTERN', 0, R - 10); } g.fillText('P', -R + 8, 0); g.fillText('S', R - 8, 0);
    const x = j.x * R, y = -j.y * R;
    g.fillStyle = D.K['panel-solid']; g.strokeStyle = D.K.own; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = D.K.own; g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
  }
  drawPodsIndicator(R: number) {
    const g = this.g;
    this.face(R);
    this.ring(R);
    S.rt.state.pods.forEach((ps, i) => {
      const pull = ps.alpha + (ps.rpm < 0 ? Math.PI : 0), ra = (0.14 + 0.86 * Math.abs(ps.rpm)) * R;
      g.strokeStyle = D.kPod[i]; g.lineWidth = 3; g.lineCap = 'round';
      const ox = (i ? 1 : -1) * 6;
      g.beginPath(); g.moveTo(ox, R * 0.2); g.lineTo(ox + Math.sin(pull) * ra, R * 0.2 - Math.cos(pull) * ra); g.stroke();
    });
    const bt = S.rt.state.bt;
    if (Math.abs(bt) > 0.02) { g.strokeStyle = D.K.own; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -R * 0.3); g.lineTo(bt * R * 0.6, -R * 0.3); g.stroke(); }
  }
}

/** RPM lever, one per pod: ahead up, astern down, detent at zero. Linked pods move together. */
class RpmLever {
  c: HTMLCanvasElement; g: CanvasRenderingContext2D; w = 34; h = 120;
  lin = new LinearDetent(); raw = 0;                     // zero deadband and stop, a tick every 10 %
  constructor(public i: number) {
    this.c = $('rpm-' + i) as HTMLCanvasElement;
    this.g = this.c.getContext('2d')!;
    let from = 0;
    dragControl(this.c, {
      off: () => S.rt.lever === 'joy',
      handle: () => { const r = this.c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + this.y(S.cmd.pods[this.i].rpm)]; },
      begin: () => { from = this.raw = S.cmd.pods[this.i].rpm; this.lin.begin(from); },
      to: (_x, y) => { const r = this.c.getBoundingClientRect(); this.pull((r.height / 2 - (y - r.top)) / this.half()); },
      by: (_x0, y0, _x, y) => this.pull(from + (y0 - y) / this.half()),
      end: () => this.set(this.lin.release(this.raw)),
      zero: () => { this.set(0); uiTick('zero'); },
    });
    const c = () => S.cmd.pods[this.i], ps = () => S.rt.state.pods[this.i];
    asSlider(this.c, {
      ...lever(() => c().rpm, v => this.set(v)), label: () => `${this.i ? 'Starboard' : 'Port'} pod rpm${linked()}`,
      text: () => `${ahead(c().rpm)}${actual(c().rpm, ps().rpm)}`, off: () => S.rt.lever === 'joy',
    });
  }
  resize() {
    this.w = this.c.clientWidth; this.h = this.c.clientHeight;
    this.c.width = Math.round(this.w * D.DPR); this.c.height = Math.round(this.h * D.DPR);
  }
  get pad() { return 10; }
  y(v: number) { const H = this.h - 2 * this.pad; return this.pad + H / 2 - v * H / 2; }
  /** Travel each way [px]. */
  half() { return this.c.clientHeight / 2 - this.pad; }
  pull(raw: number) { this.raw = raw; this.set(this.lin.update(raw)); }      // raw drag → clean rpm order
  set(v: number) { for (const j of S.rt.lever === 'twin' ? [0, 1] : [this.i]) S.cmd.pods[j].rpm = v; }
  draw() {
    const g = this.g, w = this.w, joy = S.rt.lever === 'joy', col = D.kPod[this.i];
    if (w < 8 || this.h < 40) return;
    g.setTransform(D.DPR, 0, 0, D.DPR, 0, 0); g.clearRect(0, 0, w, this.h);
    const x0 = w / 2, y0 = this.y(0);
    // slot
    g.fillStyle = D.K.rule; g.fillRect(x0 - 3, this.y(1), 6, this.y(-1) - this.y(1));
    // scale: ticks every 25 %, zero heavy
    g.strokeStyle = D.K.muted; g.lineWidth = 1;
    for (let k = -4; k <= 4; k++) {
      const yy = Math.round(this.y(k / 4)) + 0.5, big = k === 0;
      g.strokeStyle = big ? D.K.ink : D.K.muted; g.lineWidth = big ? 1.5 : 1;
      g.beginPath(); g.moveTo(2, yy); g.lineTo(big ? 9 : 6, yy); g.moveTo(w - 2, yy); g.lineTo(w - (big ? 9 : 6), yy); g.stroke();
    }
    g.fillStyle = D.K.muted; g.font = `600 ${D.smallText()}px ${D.K.fontLabel}`; g.textAlign = 'center';
    g.textBaseline = 'top'; g.fillText('AH', x0, 0);
    g.textBaseline = 'bottom'; g.fillText('AS', x0, this.h);
    // control-system ceiling (power / berthing split / astern limit)
    const lim = S.rt.status.rpmLimit[this.i], am = SHIP.asternMax * lim;
    g.strokeStyle = D.K.warn; g.setLineDash([3, 2]); g.lineWidth = 1.5;
    for (const v of [lim < 0.999 ? lim : NaN, -am]) if (isFinite(v)) { const yy = this.y(v); g.beginPath(); g.moveTo(3, yy); g.lineTo(w - 3, yy); g.stroke(); }
    g.setLineDash([]);
    // actual rpm: bar from zero (lags the order: 30 s run-up, 60 s through a reversal)
    const a = S.rt.state.pods[this.i].rpm;
    g.fillStyle = col; g.globalAlpha = 0.85;
    g.fillRect(x0 - 3, Math.min(y0, this.y(a)), 6, Math.abs(this.y(a) - y0)); g.globalAlpha = 1;
    if (joy) return;
    // ordered rpm: handle
    const yc = this.y(S.cmd.pods[this.i].rpm), hw = Math.min(w - 4, 30);
    g.fillStyle = D.K['panel-solid']; g.strokeStyle = S.cmd.pods[this.i].rpm < 0 ? D.K.warn : col; g.lineWidth = 2;
    g.beginPath(); g.roundRect(x0 - hw / 2, yc - 7, hw, 14, 3); g.fill(); g.stroke();
    g.strokeStyle = g.fillStyle = col; g.beginPath(); g.moveTo(x0 - hw / 2 + 4, yc); g.lineTo(x0 + hw / 2 - 4, yc); g.lineWidth = 1.5; g.stroke();
    const gh = S.guide.vectors ? S.guide.ghost?.units?.[this.i] : undefined;      // the training guide's suggested rpm
    if (gh?.rpm !== undefined) {
      const yg = this.y(gh.rpm);
      g.save(); g.strokeStyle = D.K.guide; g.lineWidth = 2; g.setLineDash([3, 3]);
      g.beginPath(); g.roundRect(x0 - hw / 2 - 2, yg - 9, hw + 4, 18, 4); g.stroke(); g.restore();
    }
  }
}
const dials = [new Dial(0), new Dial(1)];
/** Heel beside the pods, where the console has room for it; elsewhere the heel is in the readouts. */
const heelAz = new HeelGauge(); $('heel-az').appendChild(heelAz.c);
const levers = [new RpmLever(0), new RpmLever(1)];
// fine control under each pod: azimuth by 5°, rpm by 2 % (both pods together while LINKED; not in joystick mode)
[0, 1].forEach(i => {
  const side = i ? 'Starboard' : 'Port', row = document.createElement('div'); row.className = 'nudge ends podnudge';
  const az = (d: number) => { if (S.rt.lever !== 'joy') dials[i].write(nudgeAngle(S.cmd.pods[i].alpha, d)); };
  const rpm = (d: number) => { if (S.rt.lever !== 'joy') levers[i].set(nudgeLinear(S.cmd.pods[i].rpm, d)); };
  row.append(nudgeButton(icon('ccw'), `${side} pod azimuth 5° anticlockwise`, () => az(-1)), nudgeButton(icon('cw'), `${side} pod azimuth 5° clockwise`, () => az(1)),
    nudgeButton('−', `${side} pod rpm down`, () => rpm(-1)), nudgeButton('+', `${side} pod rpm up`, () => rpm(1)), caption('AZ ±5°'), caption('RPM'));
  $('pr-' + i).closest('.pod')!.appendChild(row);
});

function updateTray() {
  const rt = S.rt, joy = rt.lever === 'joy';
  for (let i = 0; i < 2; i++) {
    const p = rt.state.pods[i], st = rt.status;
    if (joy) {
      $('pt-' + i).textContent = i ? 'PODS' : 'STICK';
      $('pr-' + i).textContent = i
        ? rt.state.pods.map(q => pad3(q.alpha / DEG)).join(' ')
        : `${sgn(rt.joy.y * 100)} ${sgn(rt.joy.x * 100)}`;
    } else {
      $('pt-' + i).textContent = i ? 'STBD' : 'PORT';
      $('pr-' + i).textContent = `${fmtDeg(p.alpha / DEG)} ${p.rpm < -0.005 ? 'R' : ''}${fmtPct(Math.abs(p.rpm))}`;
    }
    void st;
  }
  $('bt-label').dataset.v = $('bt-val').textContent = joy ? sgn(rt.joy.r, 2) : `${Math.round(rt.state.bt * 100)}`;
  sayBt();
}
/** The slider's name; above the speed where the thruster has next to nothing left, that instead. */
let btSay = '';
function sayBt() {
  const weak = S.rt.lever !== 'joy' && thrusterWeak(S.rt.spec, S.rt.sensors.out.stw);
  const say = S.rt.lever === 'joy' ? 'Yaw' : weak ? 'BT INEFFECTIVE' : 'Bow thruster';
  if (say === btSay) return;
  btSay = say; $('bt-label').textContent = say; $('bt-label').classList.toggle('warn', weak);
}

// ---------------------------------------------------------------- station: Azipod levers or a built station
let station: Station | null = null;
function mountStation() {
  const az = (SHIP.station ?? 'azipod') === 'azipod';
  $('st-az').hidden = !az; $('st-gen').hidden = az;
  $('heel-az').hidden = !(az && SHIP.roll);
  const kind = SHIP.station ?? 'azipod'; (document.querySelector('.tray') as HTMLElement).dataset.station = kind;
  station = az ? null : kind === 'asd' || kind === 'vsp' ? buildTugStation($('st-gen'), kind === 'vsp') : kind === 'waterjet' ? buildJetStation($('st-gen')) : kind === 'dp' ? buildDpStation($('st-gen')) : buildStation($('st-gen'));
  requestAnimationFrame(() => { refreshSliders(); station?.resize(); heelAz.resize(); D.refreshLayout(); layout3d(); placePanels(); });
}

function setLever(m: LeverMode) {
  if (m === 'joy' && !S.rt.canJoy) m = 'twin';
  const was = S.rt.lever, pods = S.cmd.pods;
  S.rt.setLever(m);
  // The joystick leaves the pods wherever it was pushing last, sideways as often as not: whoever takes the levers
  // takes them at zero. Linking levers that were set apart is the same: nobody ordered both pods what one of them does.
  let stopped = was === 'joy' && m !== 'joy';
  if (m === 'twin' && was === 'indep' && pods.length > 1) {
    if (Math.abs(wrap(pods[1].alpha - pods[0].alpha)) > 5 * DEG || Math.abs(pods[1].rpm - pods[0].rpm) > 0.02) stopped = true;
    else pods[1].rpm = pods[0].rpm;
    pods[1].alpha = pods[0].alpha;
  }
  if (stopped) { pods.forEach(p => (p.rpm = 0)); toast('Levers taken over: rpm 0'); }
  if (m !== 'joy') S.cmd.bt = 0;
  showLever();
}
/** The console as the lever mode and the orders have it. */
function showLever() {
  const m = S.rt.lever, joy = m === 'joy';
  $('b-mode').textContent = { twin: 'LINKED', indep: 'INDEP', joy: 'JOY' }[m];
  $('b-mode').setAttribute('aria-pressed', String(m === 'twin'));
  document.querySelectorAll<HTMLElement>('.joyonly').forEach(b => (b.hidden = !joy));
  // the joystick has the pods and the thruster: the buttons that step their levers are dead, and look it
  document.querySelectorAll<HTMLButtonElement>('.st-az .nb').forEach(b => { b.disabled = joy; b.setAttribute('aria-disabled', String(joy)); });
  (document.querySelector('.tray') as HTMLElement).dataset.lever = m;
  btSay = ''; sayBt();
  btIn.value = joy ? '0' : String(Math.round(S.cmd.bt * 100));
  syncButtons();
  requestAnimationFrame(refreshSliders);                   // not now: on the way to another ship the console is still the old one
}
/** She has been put back to an earlier moment: everything on the screen that keeps something of its own follows. */
function onRewound(kept: unknown) {
  const rt = S.rt;
  rt.sensors.mode = S.sensMode; rt.damageOn = S.disp.damage === 'on';      // the player's settings are not part of the run
  crashStop = S.disp.azLimit && !S.cmd.azLimit; setAzLimit();
  showLever(); station?.load?.(kept);
  if (lostShown && !rt.damage.lost) { lostShown = false; pause.drop('user'); $('toast').hidden = true; }
  S.pred.tracks = []; S.quay.forEach(q => { q.d = Infinity; q.rate = 0; });
  buildLines(); buildTugs(); anchorSig = ''; if (!$('p-anchor').hidden) buildAnchors();
  const fleet = rt.traffic.map(t => t.setup.label).join(); if (fleet !== fleetDrawn) { fleetDrawn = fleet; build3d(); }
  if (S.traffic.sel && !rt.traffic.includes(S.traffic.sel)) S.traffic.sel = null;
  syncAis(); syncEnvUI(); uiSyncs.forEach(f => f());
  updateHud();
}
let fleetDrawn = '';
const btIn = $('bt') as HTMLInputElement;
// bow thruster (or yaw, on the joystick): zero deadband and stop; the yaw twist springs back to centre
detentSlider(btIn, v => { if (S.rt.lever === 'joy') S.rt.joy.r = v; else S.cmd.bt = v; }, () => (S.rt.lever === 'joy' ? S.rt.joy.r : S.cmd.bt));
nudgeSlider(btIn, 'Bow thruster', v => { if (S.rt.lever !== 'joy') S.cmd.bt = v; }, () => S.cmd.bt);
const btRelease = () => { if (S.rt.lever === 'joy' && !stays) { btIn.value = '0'; S.rt.joy.r = 0; } };
// both hands free for something else: the stick stays where it was let go of, until ZERO or the button puts it back
$('b-stay').onclick = () => { stays = !stays; $('b-stay').setAttribute('aria-pressed', String(stays)); if (!stays) centreStick(); };
function centreStick() { S.rt.joy = { x: 0, y: 0, r: 0 }; dials[0].dragging = false; btIn.value = '0'; refreshSliders(); }
btIn.addEventListener('pointerup', btRelease); btIn.addEventListener('pointercancel', btRelease); btIn.addEventListener('change', btRelease); btIn.addEventListener('blur', btRelease);
sayValue(btIn, () => (S.rt.lever === 'joy' ? `turning ${across(S.rt.joy.r, '%', 'nowhere')}`.replace('turning nowhere', 'centred') : thrusterSaid(S.cmd.bt, S.rt.state.bt)));
// ---------------------------------------------------------------- panels: lines & tugs
const MODES: [WinchMode, string][] = [['heave', 'HEAVE'], ['brake', 'BRAKE'], ['slack', 'SLACK'], ['auto', 'AUTO-T']];
let linesSig = '';
function buildLines() {
  const box = $('lines'), rt = S.rt;
  linesSig = rt.lines.map(l => l.state + l.mode + l.name).join();
  const rig = rt.linesRigged, fastOn = (sd: -1 | 1) => rt.lines.some(l => l.state === 'fast' && lineSide(l) === sd);
  // side: one side or both; a side with lines fast cannot be given up
  const sideRow = rt.lines.length ? `<div class="lrow" role="group" aria-labelledby="ln-side"><span class="nm" id="ln-side">Rig lines on:</span><span class="t"></span>
      <div class="btns">${([[-1, 'PORT'], [1, 'STBD'], [0, 'BOTH']] as const).map(([v, lab]) => {
        const blocked = v !== 0 && fastOn(-v as -1 | 1);
        return `<button data-side="${v}" aria-pressed="${rig === v}"${blocked && rig !== v ? ' disabled' : ''}>${lab}</button>`;
      }).join('')}</div></div>` : '';
  // the whole side at once (or both sides): all ashore, every winch the same way, all let go
  const groups = (rig === 0 ? [[-1, 'All port lines'], [1, 'All starboard lines'], [0, 'All lines, both sides']] : [[rig, 'All lines']]) as [-1 | 0 | 1, string][];
  // pressed: every line of that side that is fast is worked that way
  const allIn = (sd: number, m: WinchMode) => { const ls = rt.lines.filter(l => l.state === 'fast' && (!sd || lineSide(l) === sd)); return ls.length > 0 && ls.every(l => l.mode === m); };
  const allRows = rt.lines.length ? groups.map(([sd, lab]) => `<div class="lrow all" role="group" aria-labelledby="ln-all${sd}"><span class="nm" id="ln-all${sd}">${lab}</span><span class="t"></span>
      <div class="btns"><button data-all="${sd}" data-m="pass">ALL ASHORE</button>${rig !== 0 || sd === 0 ? MODES.map(([m, t]) => `<button data-all="${sd}" data-m="${m}" aria-pressed="${allIn(sd, m)}">${t}</button>`).join('') : ''}<button data-all="${sd}" data-m="go">LET GO ALL</button></div></div>`).join('') : '';
  refill(box, sideRow + allRows + rt.lines.map((l, i) => `
    <div class="lrow" role="group" aria-labelledby="ln-${i}" aria-describedby="lt-${i}"><span class="nm" id="ln-${i}">${l.name}</span><span class="t" id="lt-${i}">${l.state.toUpperCase()}</span>
      <div class="btns">${l.state === 'fast'
        ? MODES.map(([m, lab]) => `<button data-l="${i}" data-m="${m}" aria-pressed="${l.mode === m}">${lab}</button>`).join('') + `<button data-l="${i}" data-m="go">LET GO</button>`
        : `<button data-l="${i}" data-m="pass">${l.state === 'parted' ? 'SEND NEW LINE' : 'SEND ASHORE'}</button>`}</div></div>`).join(''));
  const l0 = rt.lines[0];
  if (l0) $('lines-hint').textContent = `${byHand(SHIP.L) ? `Hand the lines over within ${LINE.toss} m of a cleat.` : `Lines go ashore when the fairlead is within ${Math.round(l0.reach ?? LINE.reach)} m of a bollard.`} AUTO-T takes them up gently and keeps a light pull, HEAVE stalls at ${linePull(l0, LINE.stall * (l0.pull ?? 1))}, the brake renders above ${linePull(l0, LINE.brake * (l0.k ?? 1))}, lines part at ${linePull(l0, lineMBL(l0))}.`;
  box.querySelectorAll<HTMLButtonElement>('button[data-side]').forEach(b => b.onclick = () => {
    if (!S.rt.setMooringSide(+b.dataset.side! as -1 | 0 | 1)) toast('Lines are fast on the other side: let them go first.');
    build3d(); buildLines();
  });
  box.querySelectorAll<HTMLButtonElement>('button[data-all]').forEach(b => b.onclick = () => {
    const n = S.rt.allLines(+b.dataset.all! as -1 | 0 | 1, b.dataset.m as 'pass'); uiTick('step'); buildLines();
    if (b.dataset.m === 'pass' && (n || !S.rt.lines.some(l => l.state === 'fast'))) toast(!n ? S.rt.alerts[0].text : 'Lines ashore, and being taken up gently. HEAVE / SLACK to adjust, BRAKE to hold her there.');
  });
  box.querySelectorAll<HTMLButtonElement>('button[data-l]').forEach(b => b.onclick = () => {
    const i = +b.dataset.l!, m = b.dataset.m!;
    if (m === 'pass') { if (!S.rt.sendLine(i)) toast(S.rt.alerts[0].text); } else if (m === 'go') S.rt.letGo(i); else S.rt.lines[i].mode = m as WinchMode;
    buildLines();
  });
}
function updateLinesPanel() {
  if ($('p-lines').hidden) return;
  const lk = lockLine(), row = $('lines-lock'); row.hidden = !lk; if (lk && row.textContent !== lk.text) row.textContent = lk.text; row.classList.toggle('hi', !!lk?.hi);
  const sig = S.rt.lines.map(l => l.state + l.mode + l.name).join();
  if (sig !== linesSig) buildLines();
  S.rt.lines.forEach((l, i) => {
    const el = document.getElementById('lt-' + i); if (!el) return;
    el.textContent = l.state === 'fast' ? `${linePull(l, l.T, 1)} · peak ${linePull(l, l.peakT)} · ${l.L0.toFixed(0)} m` : l.state.toUpperCase();
    el.className = 't' + (l.T > 0.6 * lineMBL(l) || l.state === 'parted' ? ' hi' : '');
  });
}
function buildTugs() {
  const box = $('tugs');
  $('tug-head').textContent = `Tugs, ${Math.round((S.rt.tugs[0]?.Fmax ?? 0) / 9.81e3)} t bollard pull`;
  box.innerHTML = S.rt.tugs.map((t, i) => `
    <div class="tugrow"><span class="tag">${t.name}</span>
      <span class="btslide"><input type="range" id="tg-${i}" min="-100" max="100" step="25" value="0" aria-label="${t.name} order: pull to push" /><i class="btghost" id="tgg-${i}" hidden></i></span>
      <span class="t" id="tt-${i}">IDLE</span></div>
    <div class="btscale"><span></span><span>PULL ← → PUSH (${t.side > 0 ? 'toward port' : 'toward stbd'})</span><span></span></div>
    <div class="tugsug" id="tgs-${i}" hidden></div>`).join('');
  S.rt.tugs.forEach((t, i) => { ($('tg-' + i) as HTMLInputElement).oninput = e => (t.order = +(e.target as HTMLInputElement).value / 100); });
}
function updateTugsPanel() {
  if ($('p-tugs').hidden) return;
  S.rt.tugs.forEach((t, i) => {
    const el = document.getElementById('tt-' + i); if (!el) return;
    el.textContent = t.repos > 0 ? `REPOS ${t.repos.toFixed(0)} s` : Math.abs(t.F) < 5e3 ? 'IDLE' : `${t.F * t.side < 0 ? 'PUSH' : 'PULL'} ${(Math.abs(t.F) / 9.81e3).toFixed(0)} t`;
  });
}
/** The anchor panel: one row per anchor, with the windlass orders. */
let anchorSig = '';
function buildAnchors() {
  const box = $('anchors'), rt = S.rt;
  const orders: [string, string][] = [['letgo', 'LET GO'], ['walk', 'WALK OUT'], ['brake', 'HOLD'], ['heave', 'HEAVE']];
  refill(box, rt.anchors.map((a, i) => `<div class="lrow" role="group" aria-labelledby="as-${i}" aria-describedby="an-${i}"><span class="nm" id="as-${i}">${a.name}</span><span class="t" id="an-${i}"></span>
    <div class="btns">${orders.map(([m, t]) => `<button data-a="${i}" data-m="${m}" aria-pressed="false">${t}</button>`).join('')}</div></div>`).join(''));
  box.querySelectorAll<HTMLButtonElement>('button').forEach(b => (b.onclick = () => { S.rt.anchor(+b.dataset.a!, b.dataset.m as 'letgo'); uiTick('step'); anchorSig = ''; updateAnchorPanel(); }));
  anchorSig = '';
}
function updateAnchorPanel() {
  const rt = S.rt, on = rt.anchors.some(a => a.state === 'down');
  $('b-anchor').classList.toggle('on', on); nameChip('b-anchor');
  if ($('p-anchor').hidden) return;
  if (!document.getElementById('an-0')) buildAnchors();
  rt.anchors.forEach((a, i) => {
    const el = document.getElementById('an-' + i); if (!el) return;
    const sh = (a.out / SHACKLE).toFixed(1), water = Math.max(0, a.depth - ANCHOR.hawseH);
    el.textContent = a.state === 'lost' ? 'LOST' : a.state === 'stowed' ? 'HOME'
      : !a.pos ? `${{ heave: 'AWEIGH', letgo: 'RUNNING OUT', walk: 'WALKING OUT', brake: 'HELD' }[a.mode]}, ${a.out.toFixed(0)} m`
      : `${sh} shackles (${a.out.toFixed(0)} m) in ${water.toFixed(0)} m, scope ${(a.out / Math.max(1, water)).toFixed(1)}, ${(a.T / 9.81e3).toFixed(0)} t${a.dragV > 0.05 ? `, DRAGGING ${fmtKn(a.dragV)}` : a.onBottom > 1 ? ', HOLDING' : ', chain off the bottom'}`;
    el.className = 't' + (a.dragV > 0.05 || a.state === 'lost' || a.T > 0.4 * a.MBL ? ' hi' : '');
  });
  const sig = rt.anchors.map(a => a.state + a.mode).join();
  if (sig !== anchorSig) {
    anchorSig = sig;
    $('anchors').querySelectorAll<HTMLButtonElement>('button').forEach(b => { const a = rt.anchors[+b.dataset.a!]; b.setAttribute('aria-pressed', String(a.state === 'down' && a.mode === b.dataset.m)); });
  }
}
$('b-anchor').onclick = () => { openPanel('p-anchor'); buildAnchors(); updateAnchorPanel(); };
/** The strip kept clear for one alert, in two lines at most, above a panel that fills the width there is. */
const STRIP = 54;
function placePanels() {
  const strip = innerWidth < 824 && innerHeight > 520 && D.LAY.trayTop - 24 - D.LAY.chipsBottom >= 140 + STRIP ? STRIP : 0;
  const gap = strip ? 16 : 8;                              // on a phone also clear of the console's handle, which stands 15 px out over the chart
  $('app').classList.toggle('strip', !!strip);
  for (const id of ['p-lines', 'p-tugs', 'p-dmg', 'p-lock', 'p-bridge', 'p-coach', 'p-anchor', 'p-replay', 'p-layers']) {
    const el = $(id);
    el.style.bottom = `${innerHeight - D.LAY.trayTop + gap}px`;
    // A phone on its side has little room between the chips and the controls. The panels stand in the right half there
    // and may go over that end of the chips; MENU and PAUSE are at the other. The guide's panel, which only grows as
    // far as its content, may cover the readouts too rather than hide its buttons.
    const side = innerHeight <= 520 && innerWidth > innerHeight && innerWidth >= 480, coach = id === 'p-coach', room = D.LAY.trayTop - 8 - gap;
    let most = Math.max(side && !coach ? Math.min(140, room - D.LAY.hudBottom) : 140, room - (coach && innerHeight <= 520 ? 0 : D.LAY.chipsBottom + strip));
    // across the width of a phone, those she is worked from leave her the upper half of the chart
    if (innerWidth <= 600 && !side && ['p-lines', 'p-tugs', 'p-lock', 'p-bridge', 'p-anchor', 'p-layers'].includes(id)) most = Math.max(170, Math.min(most, (room - D.LAY.chipsBottom) * 0.55));
    el.style.maxHeight = `${most}px`;
  }
  beside();
}
initPanels({ place: placePanels, leaving: next => { if (next !== 'p-replay') cancelReplay(); }, covers: (top, left) => { D.LAY.panelTop = top; D.LAY.panelLeft = left; } });
$('b-lines').onclick = () => { openPanel('p-lines'); buildLines(); updateLinesPanel(); };
$('b-layers').onclick = () => { openPanel('p-layers'); };
initLayers(() => { S.pred.mode = 1; syncButtons(); });
$('b-bridge').onclick = () => { openPanel('p-bridge'); updateBridgePanel(true); };
$('b-lock').onclick = () => { openPanel('p-lock'); updateLockPanel(true); };
$('lock-joyon').onclick = () => { setLever('joy'); updateLockPanel(true); toast('The joystick has her, and HDG HOLD keeps her heading.'); };
// ---------------------------------------------------------------- random traffic and the AIS card
/** (Re)draw the random traffic for this scenario round own ship; scripted scenario traffic stays. */
function setRandomTraffic(rebuild3d = true) {
  const rt = S.rt, st = rt.state, g = groundVel(st);
  rt.traffic = rt.traffic.filter(t => !(t instanceof TrafficAI));
  if (S.traffic.level !== 'off')
    rt.traffic.push(...makeTraffic(S.sc.id, { obstacles: S.sc.obstacles, depthAt: navDepthAt(S.sc) }, { n: st.n, e: st.e, vn: g.vn, ve: g.ve, spec: SHIP }, S.traffic.level, S.traffic.seed));
  if (S.traffic.sel && !rt.traffic.includes(S.traffic.sel)) S.traffic.sel = null;
  fleetDrawn = rt.traffic.map(t => t.setup.label).join();
  syncAis();
  if (rebuild3d) build3d();
}
function syncAis() {
  const any = S.rt.traffic.some(t => !t.setup.moored);
  $('b-ais').hidden = !any;
  $('ais').hidden = !any || !S.traffic.open; syncPanels();
}
$('b-ais').onclick = () => { S.traffic.open = !S.traffic.open; syncAis(); uiTick('detent'); };
const aisMap = new AisMap($('ais-map') as HTMLCanvasElement, $('ais-info'), $('ais-rng'));
$('ais-head').onclick = () => { const h = $('ais-head'); h.setAttribute('aria-expanded', String(h.getAttribute('aria-expanded') !== 'true')); };
$('ais-rng').onclick = () => { aisMap.cycle(); uiTick('step'); };
$('ais-map').addEventListener('pointerdown', e => {
  const r = (e.target as HTMLElement).getBoundingClientRect(), t = aisMap.pick(e.clientX - r.left, e.clientY - r.top);
  S.traffic.sel = t && S.traffic.sel !== t ? t : null; uiTick('step');
});
$('b-retraffic').onclick = () => {
  if (S.traffic.level === 'off') { S.traffic.level = 'light'; uiSyncs.forEach(f => f()); }
  S.traffic.seed = (Math.random() * 2 ** 31) >>> 0; setRandomTraffic(); answer('New traffic.');
};
// ---------------------------------------------------------------- berth editor
type AnyEdit = EditMode | 'shipfender';
let editMode: AnyEdit | null = null;
function setEdit(m: AnyEdit | null) {
  if (m) closeStartPick();
  const was = editMode; editMode = m; D.setEditing(!!m);
  if (m) openPanel(null);   // the chart clear to tap on
  $('edit-bar').hidden = !m;
  document.querySelectorAll<HTMLButtonElement>('[data-em]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.em === m)));
  if (m) $('edit-hint').textContent = m === 'remove' ? 'Tap a bollard or fender (on the quay or on her side) to take it away.'
    : m === 'shipfender' ? `Tap close to her side to hang a fender there (${shipFenderCount()} on board).` : `Tap near a quay edge to put a ${m} there.`;
  if (was && !m) { v3?.harbourChanged(); build3d(); S.rt.reindex(); postHarbour(); clearTape(); }
}
document.querySelectorAll<HTMLButtonElement>('[data-em]').forEach(b => (b.onclick = () => setEdit(b.dataset.em as AnyEdit)));
$('edit-fsize').onclick = () => { $('edit-fsize').textContent = cycleShipFenderSize(); setEdit('shipfender'); };
$('edit-sfclear').onclick = () => { clearShipFenders(); $('edit-hint').textContent = 'Her own fenders are all taken in.'; };
/** A tap on the chart while editing: the berth's gear, or her own fenders. */
function editTap(n: number, e: number) {
  if (editMode === 'shipfender') return addShipFenderAt(n, e);
  if (editMode === 'remove') { const r = removeShipFenderNear(n, e); if (r) return r; }
  return editAt(editMode as EditMode, n, e);
}

// ---------------------------------------------------------------- start chosen on the chart
function startHint() {
  const p = startPick.pose; if (!p) return;
  const w = startDepthOk(S.sc, p, SHIP.LOA, SHIP.B, SHIP.T);
  startPick.ok = w.ok; startPick.least = w.least;
  $('st-speed').textContent = `${p.kn} kn`;
  $('st-hint').textContent = !isFinite(w.least) && w.least < 0 ? 'She would lie in a quay there: tap open water.'
    : `Heading ${pad3(p.psi)}°, ${p.kn} kn. Least water under her ${isFinite(w.least) ? `${w.least.toFixed(1)} m` : 'deep'} for a ${SHIP.T} m draught${w.ok ? '.' : ': she would take the ground here.'} Tap the chart to move her, drag the ring ahead of her to turn her.`;
}
/** She is held while she is being placed. */
function openStartPick() {
  setEdit(null);
  const st = S.rt.state;
  startPick.on = true;
  startPick.pose = { n: st.n, e: st.e, psi: Math.round(((st.psi / DEG) % 360 + 360) % 360), kn: 0 };
  $('start-bar').hidden = false; $('st-clear').hidden = !savedStart(S.sc); listPlaces();
  if (S.disp.view === '3d') set3d('split');               // the chart, to tap on
  pause.add('place'); S.view.follow = false; syncButtons();
  openPanel(null);
  startHint();
}
function closeStartPick() {
  startPick.on = false; startPick.pose = null; $('start-bar').hidden = true;
  pause.drop('place'); syncButtons();
}
/** Where on this chart she may want to be: off its berths, where its other places start, at its bridges. */
function listPlaces() {
  const sc = S.sc, sel = $('st-to') as HTMLSelectElement, group = (name: string, of: [string, string][]) => (of.length ? `<optgroup label="${name}">${of.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</optgroup>` : '');
  const others = sc.area ? SCENARIOS.filter(s => s !== sc && s.area === sc.area) : [], tg = S.berth.target;
  sel.innerHTML = `<option value="">Go to…</option>${tg ? `<option value="target">Off ${tg.name}, her berth</option>` : ''}`
    + group('Where these start', others.map(s => [`s:${s.id}`, s.name])) + group('Bridges', S.rt.bridges.flatMap((b, i): [string, string][] => (b.def.side ? [] : [[`r:${i}`, b.def.name]])))
    + group('Berths', (sc.berths ?? []).filter(b => !/face \d+$/.test(b.name) && !berthFits(b, SHIP)).map(b => [`b:${b.id}`, b.name]));     // those of a chart's quays with a name of their own
  sel.value = ''; sel.hidden = sel.options.length < 2;
}
($('st-to') as HTMLSelectElement).onchange = e => {
  const v = (e.target as HTMLSelectElement).value, p = startPick.pose; if (!v || !p) return;
  const id = v.slice(2), berth = v === 'target' ? S.berth.target : v.startsWith('b:') ? berthPose(S.sc.berths!.find(b => b.id === id)!, S.sc.mooringSide ?? -1, SHIP) : null;
  if (berth) Object.assign(p, offBerth({ ...berth, side: v === 'target' ? S.berth.target!.side : S.sc.mooringSide }), { kn: 0 });
  else if (v.startsWith('s:')) { const s = SCENARIOS.find(s => s.id === id)!.start; Object.assign(p, { n: s.n, e: s.e, psi: Math.round(s.psi) }); }
  else { const [a, b] = S.rt.bridges[+id].def.poly; lookAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); return; }      // she is not put under it: the chart goes there
  p.psi = ((p.psi % 360) + 360) % 360; lookAt(p.n, p.e); startHint();
};
const turnStart = (d: number) => { const p = startPick.pose; if (!p) return; p.psi = ((p.psi + d) % 360 + 360) % 360; startHint(); };
$('start-bar').querySelectorAll<HTMLButtonElement>('[data-turn]').forEach(b => (b.onclick = () => turnStart(+b.dataset.turn!)));
$('st-speed').onclick = () => { const p = startPick.pose; if (!p) return; p.kn = SPEEDS_KN[(SPEEDS_KN.indexOf(p.kn) + 1) % SPEEDS_KN.length]; startHint(); };
$('st-go').onclick = () => {
  const p = startPick.pose; if (!p) return;
  if (!saveStart(S.sc, { ...p })) { toast('That is off the chart: tap nearer the port.'); return; }
  closeStartPick();
  loadScenario(S.sc);                                   // takes the saved start, and says if it is shallow
};
// put her there now: the run carries on (clock, tide, wind and traffic), her lines and anchors in
$('st-now').onclick = () => {
  const p = startPick.pose; if (!p) return;
  const w = startDepthOk(S.sc, p, SHIP.LOA, SHIP.B, SHIP.T);
  if (!isFinite(w.least) && w.least < 0) { toast('She would lie in a quay there: tap open water.'); return; }
  if (!S.rt.placeAt(p.n, p.e, p.psi * DEG, p.kn * 0.514444)) { toast('A tug on her towline cannot be lifted out: use Always start here.'); return; }
  // the orders she would start a run on at that speed: engines running, on the nearest telegraph step
  const st = S.rt.state, rpm0 = Math.min(1, p.kn / SHIP.vmaxKn);
  st.pods.forEach((q, i) => { q.rpm = rpm0; S.cmd.pods[i].rpm = rpm0; S.cmd.pods[i].alpha = q.alpha = 0; });
  initialOrders(SHIP, p.kn).forEach((o, i) => {
    if (!o) return;
    Object.assign(S.cmd.pods[i], o); st.pods[i].rpm = o.rpm; if (o.pitch !== undefined) st.pods[i].pitch = o.pitch; if (o.bucket !== undefined) st.pods[i].bucket = o.bucket;
  });
  S.pred.tracks = []; S.view.cN = p.n; S.view.cE = p.e;
  closeStartPick(); S.view.follow = true; S.view.at = [0, 0]; syncButtons();
  toast(w.ok ? 'She is where you put her.' : `She is where you put her, but ${w.least.toFixed(1)} m is not enough for her ${SHIP.T} m draught.`);
};
$('b-place').onclick = () => (startPick.on ? closeStartPick() : openStartPick());
const normalStart = () => { saveStart(S.sc, null); closeStartPick(); loadScenario(S.sc); toast('Back to the normal start.'); };
$('st-clear').onclick = normalStart;
// a run under way is not thrown away for it
$('b-own').onclick = () => {
  if (S.rt.state.t < 30) { normalStart(); return; }
  saveStart(S.sc, null); $('b-own').hidden = true; toast('The normal start is back, from the next restart on.', { label: 'Restart', run: restart });
};
$('st-cancel').onclick = closeStartPick;
$('b-startpick').onclick = () => { closeSheet(); openStartPick(); };
$('edit-done').onclick = () => setEdit(null);
$('edit-reset').onclick = () => { resetBerth(); $('edit-hint').textContent = "The scenario's own fenders and bollards are back."; };
$('b-editberth').onclick = () => { closeSheet(); setEdit('bollard'); };

// ---------------------------------------------------------------- berth picker
/** Make for another berth (or the scenario's own): new mark, lines and tugs rigged for the side she lies to. */
function pickBerth(id: string | null, side: -1 | 1) {
  S.berth.pick = id ? { sc: S.sc.id, id, side } : null;
  S.berth.target = targetFor(S.sc);
  const ms = (S.berth.target?.side ?? side) as -1 | 1;
  if (S.rt.lines.length && S.rt.linesRigged !== 0 && S.rt.lines[0].fair[1] * ms < 0 && !S.rt.setMooringSide(ms)) answer('Lines are fast on the other side: let them go to rig them on this side.');
  if (!S.rt.lines.length && S.sc.bollards.length) S.rt.setMooringSide(ms);
  if (S.rt.tugs.length && S.rt.tugs[0].side !== -ms && !S.rt.setTugSide(-ms as -1 | 1)) answer('The tugs are working: stop them to send them round to the other side.');
  $('b-lines').hidden = !S.rt.lines.length;
  buildLines(); buildTugs();
}
/** Parallel to a berth, a beam and a half off it. */
function offBerth(tg: { n: number; e: number; psi: number; side?: -1 | 1 }) {
  const p = tg.psi * DEG, d = 1.5 * SHIP.B, k = -(tg.side ?? -1);        // away from the quay: to starboard when port side to
  return { n: tg.n - Math.sin(p) * d * k, e: tg.e + Math.cos(p) * d * k, psi: tg.psi };
}
initBerthPicker({
  pick: pickBerth,
  startOff() {
    const tg = S.berth.target; if (!tg) return;
    loadScenario(S.sc, { ...offBerth(tg), kn: 0 });
    closeSheet();
    toast(`Lying off ${tg.name}, stopped. Put her alongside.`);
  },
});

// ---------------------------------------------------------------- damage control
let lostShown = false;
$('b-dmg').onclick = () => { openPanel('p-dmg'); updateDamage(); };
function updateDamage() {
  const d = S.rt.damage;
  $('b-dmg').hidden = !S.rt.damageOn || !d.any;
  $('b-dmg').classList.toggle('alarm', d.inflow > d.pumping + 1e-3 || !!d.lost);
  if (!$('p-dmg').hidden) { drawDamagePlan($('dmg-plan') as HTMLCanvasElement); renderDamage($('dmg-stat'), $('dmg-log')); }
  if (d.lost && !lostShown) {
    lostShown = true; pause.add('user'); syncButtons();
    toast(`Ship lost: ${d.lost === 'capsized' ? 'she capsized' : 'she foundered'}. Damage control has the story.`, { label: 'Restart', run: restart }, 30000, undefined, { label: 'Rewind 30 s', run: () => rewind() });
    $('p-dmg').hidden = false; placePanels();
  }
}
$('b-tugs').onclick = () => { openPanel('p-tugs'); };

// ---------------------------------------------------------------- map gestures
const ptrs = new Map<number, { x: number; y: number }>();
/** Two fingers on the chart: the point of the world between them stays there. */
let pinch: { d0: number; s0: number; n: number; e: number } | null = null, pinched = false;
const between = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }; };
/** The ring ahead of the ship being placed is held: she turns with it. */
let turning = false;
const onRing = (x: number, y: number) => { const h = startPick.on && startPick.pose ? D.startHandle(startPick.pose) : null; return !!h && Math.hypot(x - h[0], y - h[1]) < 24; };
D.cv.addEventListener('pointerdown', e => {
  if (ptrs.size === 0) turning = onRing(e.clientX, e.clientY);
  D.cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) pinched = false;
  if (ptrs.size === 2) { const m = between(), [n, ee] = D.fromScr(m.x, m.y); pinch = { d0: m.d, s0: S.view.scale, n, e: ee }; pinched = true; }
});
D.cv.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId), q = startPick.pose; if (!p) { if (startPick.on) D.cv.style.cursor = onRing(e.clientX, e.clientY) ? 'grab' : ''; return; }
  if (turning && q && ptrs.size === 1) {
    const [n, ee] = D.fromScr(e.clientX, e.clientY), a = (Math.round(Math.atan2(ee - q.e, n - q.n) / DEG) + 360) % 360;
    if (a !== q.psi) { q.psi = a; startHint(); }
    return;
  }
  if (ptrs.size === 1 && !pinched) {                       // the finger left over from a pinch does not drag
    const [n0, e0] = D.fromScr(p.x, p.y), [n1, e1] = D.fromScr(e.clientX, e.clientY);
    S.view.cN -= n1 - n0; S.view.cE -= e1 - e0;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 0.5 && S.view.follow) { S.view.follow = false; syncButtons(); }
  }
  p.x = e.clientX; p.y = e.clientY;
  if (pinch && ptrs.size === 2) { const m = between(); zoomTo(pinch.s0 * m.d / pinch.d0); D.pin(pinch.n, pinch.e, m.x, m.y); }
});
/** After a zoom about some other point than the ship: go on following her from there, if she is still on the chart. */
function refollow() {
  const at = D.shownPose();
  if (S.view.follow && !D.keepFollowing(at.n, at.e)) { S.view.follow = false; syncButtons(); }
}
// berth editor: a tap (not a drag) on the chart adds or removes a fender or bollard there
let downAt: { x: number; y: number } | null = null;
D.cv.addEventListener('pointerdown', e => { downAt = ptrs.size === 1 && !turning ? { x: e.clientX, y: e.clientY } : null; });
const up = (e: PointerEvent) => {
  if (editMode && downAt && ptrs.size === 1 && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6) {
    const [n, ee] = D.fromScr(e.clientX, e.clientY);
    $('edit-hint').textContent = editTap(n, ee); uiTick('step');
  } else if (startPick.on && startPick.pose && downAt && ptrs.size === 1 && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6) {
    const [n, ee] = D.fromScr(e.clientX, e.clientY);
    startPick.pose.n = n; startPick.pose.e = ee; startHint(); uiTick('step');
  }
  ptrs.delete(e.pointerId);
  if (pinch && ptrs.size < 2) { pinch = null; refollow(); }
};
D.cv.addEventListener('pointerup', up); D.cv.addEventListener('pointercancel', up);
D.cv.addEventListener('wheel', e => {                      // about the cursor
  e.preventDefault(); const [n, ee] = D.fromScr(e.clientX, e.clientY);
  zoomTo(S.view.scale * Math.exp(-e.deltaY * 0.0015)); D.pin(n, ee, e.clientX, e.clientY); refollow();
}, { passive: false });
// a small craft in a marina is worked at a few pixels to the decimetre
function zoomTo(s: number) { S.view.scale = Math.max(0.1, Math.min(SHIP.L < 40 ? 30 : 8, s)); }

// ---------------------------------------------------------------- buttons & keys
/** The speed chip: the speed chosen, and the one she really makes when this device cannot keep up. */
const pace = new Pace();
function showSpeed() {
  const b = $('b-speed'), v = SPEEDS[S.speedIdx];
  b.textContent = speedText(v, pace.slow);
  b.classList.toggle('slow', pace.slow !== null);
  nameChip('b-speed', pace.slow === null ? '' : 'This device cannot run it faster');
}
function syncButtons() {
  const tog = (id: string, on: boolean) => { const b = $(id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
  showLayers();
  $('b-pred').textContent = ['PRED OFF', 'PRED', 'PRED+IF'][S.pred.mode];
  tog('b-pred', S.pred.mode > 0); tog('b-follow', S.view.follow); $('b-target').hidden = !S.berth.target;
  $('b-view').textContent = S.view.headUp ? 'HEAD-UP' : 'N-UP';
  $('b-3d').textContent = ({ '2d': '2D', split: 'SPLIT', '3d': '3D' })[S.disp.view];
  $('b-3d').classList.toggle('on', S.disp.view !== '2d');
  $('b-cam').hidden = S.disp.view === '2d';
  $('b-cam').textContent = CAMS.find(c => c[0] === S.disp.cam)?.[1] ?? 'BRIDGE';
  // the button is the player's own hold; while she is being placed there is nothing for it to do
  tog('b-pause', pause.has('user') || pause.has('place') || pause.has('replay'));
  ($('b-pause') as HTMLButtonElement).disabled = pause.has('place') || pause.has('replay');
  showSpeed();
  $('b-hdg').setAttribute('aria-pressed', String(S.rt?.dp.hdgHold ?? false));
  $('b-pos').setAttribute('aria-pressed', String(S.rt?.dp.posHold ?? false));
  nameChips();
}
$('b-pred').onclick = () => { S.pred.mode = ((S.pred.mode + 1) % 3) as 0 | 1 | 2; S.pred.tracks = []; syncButtons(); };
// following her somewhere off the middle, after a zoom: the first press brings her back to it
/** Put the chart on the berth to make for; FOLLOW brings it back to her. */
function toTarget() { const tg = S.berth.target; if (tg) lookAt(tg.n, tg.e); }
/** Put the chart on a place. */
function lookAt(n: number, e: number) { S.view.follow = false; S.view.at = [0, 0]; S.view.cN = n; S.view.cE = e; syncButtons(); }
initAlerts(lookAt);
$('b-target').onclick = toTarget;
initEndCard({ restart: () => restart(), rewind: () => rewind(), open: sc => { void openScenario(sc, { keep: 'place' }); }, hull: () => HULL });
initGoal({ showBerth: toTarget, changed: () => syncButtons() });
$('b-follow').onclick = () => { S.view.follow = !S.view.follow || Math.hypot(...S.view.at) > 40; S.view.at = [0, 0]; syncButtons(); };
$('b-view').onclick = () => { S.view.headUp = !S.view.headUp; syncButtons(); };
$('b-3d').onclick = () => set3d(({ '2d': 'split', split: '3d', '3d': '2d' } as const)[S.disp.view]);
$('b-zin').onclick = () => zoomTo(S.view.scale * 1.4);
$('b-zout').onclick = () => zoomTo(S.view.scale / 1.4);
const togglePause = () => { if (pause.has('place') || pause.has('replay')) return; if (pause.has('user')) pause.drop('user'); else pause.add('user'); syncButtons(); };
$('b-pause').onclick = togglePause;
/** Start this place again, with the levers worked the way they were. */
const restart = () => { void (async () => {
  const { lever, dp } = S.rt, hold = dp.hdgHold;
  if (!await openScenario(S.sc, { pick: false }) || station || lever === 'twin') return;
  setLever(lever); if (S.rt.lever === 'joy') { S.rt.setHdgHold(hold); syncButtons(); }
})(); };
$('b-restart').onclick = restart;
$('b-rewind').onclick = () => openReplay();
initHelp({ rows: () => station?.rows ?? POD_ROWS, changed: () => syncButtons() });
initReplay({ console: () => station?.save?.() ?? null, restored: onRewound, opened: () => { openPanel(null); syncButtons(); }, closed: syncButtons, wentOn: resetEnd, score: runScore, marks: () => [...runScore().marks(), ...exerciseMarks()] });
let askedAt = -Infinity;
/** The key sits among the keys that steer: with a run worth keeping behind her, a slip only asks. */
function restartKey() {
  const over = S.rt.aground || !!S.rt.damage.lost || !$('end').hidden || S.rt.state.t < 30;
  if (over || performance.now() - askedAt < 6000) { askedAt = -Infinity; $('toast').hidden = true; restart(); return; }
  askedAt = performance.now(); toast('Start this place again? Press R once more.', { label: 'Restart', run: restart });
}
stepBack($('b-speed'), () => { S.speedIdx = (S.speedIdx + 1) % SPEEDS.length; syncButtons(); }, () => setSpeed(S.speedIdx - 1));
$('b-mode').onclick = () => setLever(({ twin: 'indep', indep: 'joy', joy: 'twin' } as const)[S.rt.lever]);
$('b-hdg').onclick = () => { S.rt.setHdgHold(!S.rt.dp.hdgHold); syncButtons(); };
$('b-pos').onclick = () => { S.rt.setPosHold(!S.rt.dp.posHold); syncButtons(); };
holdOnTouch($('b-zero'), zeroAll, () => toast('Hold ZERO to take all power off.'));
/** The transit limit on azimuth, for ships with pods; CRASH STOP lifts it until it is pressed again. */
let crashStop = false;
function setAzLimit() {
  const on = S.disp.azLimit && (SHIP.station ?? 'azipod') === 'azipod', b = $('b-crash');
  if (!on) crashStop = false;
  S.cmd.azLimit = on && !crashStop;
  b.hidden = !on; b.classList.toggle('on', crashStop); b.setAttribute('aria-pressed', String(crashStop));
}
$('b-crash').onclick = () => {
  crashStop = !crashStop; setAzLimit(); uiTick('detent');
  toast(crashStop ? 'Azimuth limit lifted: the pods may be turned all the way round.' : `Azimuth limit back: ${Math.round(AZ_LIMIT.angle / DEG)}° above ${Math.round(AZ_LIMIT.above / KN)} kn.`);
};
function zeroAll() {
  if (station) { station.zero(); return; }
  S.cmd.pods.forEach(p => (p.rpm = 0)); S.cmd.bt = 0;
  centreStick();
}
initChips();
initFold(relayout);
initReadouts(() => { D.refreshLayout(); placePanels(); });
$('legend').onclick = () => { legendOpen = !legendOpen; updateLegend(); };
const sheet = $<HTMLDialogElement>('sheet');
$('b-menu').onclick = () => {
  if (sheet.open) return;
  sheet.hidden = false; sheet.showModal(); $('mt-' + menu.tab).focus({ preventScroll: true }); sheet.scrollTop = menu.top[menu.tab] ?? 0;
  pause.add('menu'); syncButtons(); startSheetWork(); setTimeout(drawPosterPlots, 30);
};
// A slider in the menu jumps to a finger as it lands. When that turns out to be the start of a scroll, it goes back.
let landed: { el: HTMLInputElement; was: string } | null = null;
document.addEventListener('pointerdown', e => {
  const el = e.target; landed = el instanceof HTMLInputElement && el.type === 'range' && el.closest('.sheet, .panel') ? { el, was: el.value } : null;
}, true);
document.addEventListener('pointercancel', () => {
  if (!landed || landed.el.value === landed.was) return;
  landed.el.value = landed.was; landed.el.dispatchEvent(new Event('input', { bubbles: true }));
}, true);
// the menu may be enlarged with two fingers; while the page is, the readouts and the tray let it be made smaller again
visualViewport?.addEventListener('resize', () => $('app').classList.toggle('zoomed', visualViewport!.scale > 1.01));
/** Shut it. The focus goes to MENU when it was closed by hand, and to the chart when it opened a place or a ship. */
function closeSheet(byHand = false) {
  if (sheet.hidden) return;
  menu.top[menu.tab] = sheet.scrollTop; answered();
  sheet.close(); sheet.hidden = true; pause.drop('menu'); syncButtons();
  $(byHand ? 'b-menu' : 'map').focus({ preventScroll: true });
}
// closed by hand while a place is still being fetched: she stays where she is
const dismissSheet = () => { cancelLoad(); closeSheet(true); };
$('b-close').onclick = dismissSheet;
sheet.oncancel = e => { if (e.target === sheet) { e.preventDefault(); dismissSheet(); } };      // Back on a phone
sheet.onclose = e => { if (e.target === sheet && !sheet.open) dismissSheet(); };                // the browser shut it (told a little later: it can be open again by then)

const keys = new Set<string>();
/** What the focused element does with keys itself. A click leaves the focus on a button, so letters must still work there. */
type KeyClass = 'text' | 'activator' | 'slider' | 'none';
const keyClass = (t: EventTarget | null): KeyClass => {
  if (!(t instanceof Element) || !t.getClientRects().length) return 'none';               // …or it went with the menu that has just closed
  if (t.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable=""], [contenteditable="true"]')) return 'text';
  if (t.closest('input[type=range], [role=slider]')) return 'slider';
  if (t.closest('button, summary, a[href], [role=button], [role=tab], input[type=checkbox], input[type=radio]')) return 'activator';
  return 'none';
};
/** Something is open over the bridge: the keys belong to it. */
const sheetOpen = () => welcomeOpen() || helpOpen() || askOpen() || !sheet.hidden, modalOpen = () => sheetOpen() || !$('start-bar').hidden;
/** Esc: the topmost thing that can be closed. The first-run card has to be answered. */
function closeTopmost() {
  if (helpOpen() || askOpen()) return;                                 // the browser closes it
  if (welcomeOpen()) return;                              // it closes itself, for those who have read it before
  if (!sheet.hidden) dismissSheet();
  else if (startPick.on) closeStartPick();
  else shutPanel();
}
const setSpeed = (i: number) => { S.speedIdx = Math.max(0, Math.min(SPEEDS.length - 1, i)); syncButtons(); };
/** Keys that do one thing at a press, however long they are held. */
const ONE_SHOT: Record<string, () => void> = {
  ' ': togglePause, x: zeroAll, m: () => { if (!station) $('b-mode').click(); },
  p: () => $('b-pred').click(), h: () => $('b-view').click(), v: () => $('b-3d').click(), f: () => $('b-follow').click(),
  c: () => { if (S.disp.view !== '2d') $('b-cam').click(); },
  r: restartKey, '?': openHelp, '[': () => setSpeed(S.speedIdx - 1), ']': () => setSpeed(S.speedIdx + 1),
};
/** Keys that work the Azipod levers for as long as they are held; the other consoles have their own. */
const HELD = new Set(['w', 'a', 's', 'd', 'i', 'j', 'k', 'l', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
addEventListener('keydown', e => {
  if (e.metaKey || ((e.ctrlKey || e.altKey) && !e.getModifierState('AltGraph'))) return;   // the browser's and the system's; AltGr types [ and ] on many keyboards
  const k = e.key.toLowerCase(), cls = keyClass(e.target);
  if (k === 'escape') { closeTopmost(); return; }
  if (modalOpen()) return;                                // native keys go on working inside it
  if (cls === 'text') return;
  if (cls === 'activator' && (k === ' ' || k === 'enter')) return;
  if (cls === 'slider' && /^(arrow|page|home|end)/.test(k)) return;
  if (!S.disp.keys && k.length === 1 && k !== ' ') return;                                 // single-key shortcuts switched off
  const shifted = e.shiftKey && (k === 'c' || k === 'f' || k === 'r');                     // camera, follow and restart on a console that has its own C, F or R
  if (station?.owns(k) && !shifted || !station && HELD.has(k)) { hideGoal(); helmKeyed(); }      // she is being handled
  else if (k === 'x') helmKeyed();
  if (station?.owns(k) && !shifted) { if (!e.repeat) station.keydown(k); keys.add(k); e.preventDefault(); }
  else if (ONE_SHOT[k]) { if (!e.repeat) ONE_SHOT[k](); e.preventDefault(); }
  else if (!station && HELD.has(k)) { keys.add(k); e.preventDefault(); }
});
// a Mac sends no release for a key let go while Cmd is down
addEventListener('keyup', e => { if (e.key === 'Meta') keys.clear(); else keys.delete(e.key.toLowerCase()); });
// the release of a held key goes to whatever has the focus by then: let go of everything when the page loses it
const releaseAll = () => keys.clear();
addEventListener('blur', releaseAll);
addEventListener('pagehide', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
function keyControl(dt: number) {
  const rt = S.rt;
  if (keys.size && modalOpen()) keys.clear();
  if (keys.size) helmKeyed();
  if (station) { station.keys(keys, dt); return; }
  if (rt.lever === 'joy') {
    const ax = (a: string, b: string) => (keys.has(b) ? 1 : 0) - (keys.has(a) ? 1 : 0);
    const kx = ax('arrowleft', 'arrowright'), ky = ax('arrowdown', 'arrowup'), kr = ax('q', 'e');
    if (kx || ky || keys.has('arrowleft') || keys.has('arrowright') || keys.has('arrowup') || keys.has('arrowdown')) { rt.joy.x = kx; rt.joy.y = ky; }
    else if (!dials[0].dragging) { rt.joy.x = 0; rt.joy.y = 0; }
    if (kr) rt.joy.r = kr; else if (btIn.value === '0') rt.joy.r = 0;
    return;
  }
  const map: [string, string, string, string, number][] = [['a', 'd', 'w', 's', 0], ['j', 'l', 'i', 'k', 1]];
  for (const [l, r, u, d, i] of map) {
    for (const j of rt.lever === 'twin' ? [0, 1] : [i]) {
      const p = S.cmd.pods[j];
      if (keys.has(l)) p.alpha = wrap(p.alpha - 45 * DEG * dt);
      if (keys.has(r)) p.alpha = wrap(p.alpha + 45 * DEG * dt);
      if (keys.has(u)) p.rpm = Math.min(1, p.rpm + 0.4 * dt);
      if (keys.has(d)) p.rpm = Math.max(-1, p.rpm - 0.4 * dt);
    }
  }
  // the arrows turn both pods and set both rpm, whatever the lever mode
  const turn = +keys.has('arrowright') - +keys.has('arrowleft'), more = +keys.has('arrowup') - +keys.has('arrowdown');
  if (turn || more) for (const p of S.cmd.pods) { p.alpha = wrap(p.alpha + turn * 45 * DEG * dt); p.rpm = Math.max(-1, Math.min(1, p.rpm + more * 0.4 * dt)); }
  if (keys.has('q') || keys.has('e')) {
    S.cmd.bt = Math.max(-1, Math.min(1, S.cmd.bt + (keys.has('e') ? 1 : -1) * 0.8 * dt));
    btIn.value = String(Math.round(S.cmd.bt * 100));
  }
}

// ---------------------------------------------------------------- sheet
/** The menu: three tabs (Ships, Places, Settings), collapsible groups and a search box over the two lists. */
const menu = { tab: 'ships' as 'ships' | 'places' | 'settings', open: {} as Record<string, boolean>, q: '', top: {} as Record<string, number> };
const SHIP_GROUPS = ['Cruise ships and yachts', 'Ferries', 'Cargo ships', 'Tugs', 'Offshore', 'Special ships'];
const shipGroup = (sp: ShipSpec) => { const t = sp.type ?? 'cruise'; return /cruise|yacht/.test(t) ? 0 : /ferry|ropax/.test(t) ? 1 : /tanker|container|bulk|gas/.test(t) ? 2 : /tug/.test(t) ? 3 : /psv|ahts/.test(t) ? 4 : 5; };
/** A collapsible group in a list; it opens by itself when it holds the current choice, until the player says otherwise. */
function menuGroup(box: HTMLElement, key: string, title: string, count: number, hasCur: boolean) {
  const d = document.createElement('details'); d.className = 'grp'; d.dataset.key = key;
  d.open = menu.open[key] ?? hasCur;
  d.innerHTML = `<summary><span>${title}</span><span class="n">${count || ''}</span></summary><div class="grp-body"></div>`;
  d.addEventListener('toggle', () => { if (!menu.q) menu.open[key] = d.open; });
  box.appendChild(d);
  return d.lastElementChild as HTMLElement;
}
const markMenuTab = tabRow($('menu-tabs'), t => setMenuTab(t as typeof menu.tab));
function setMenuTab(t: typeof menu.tab) {
  const was = menu.tab; if (sheet.open) menu.top[was] = sheet.scrollTop;
  menu.tab = t; sheet.dataset.tab = t;
  for (const id of ['ships', 'places', 'settings']) $('pane-' + id).hidden = id !== t;
  markMenuTab(t, $('pane-' + t));
  const q = $<HTMLInputElement>('menu-q'); q.placeholder = t === 'places' ? 'Search places' : 'Search ships';
  filterMenu();
  if (t !== was) sheet.scrollTop = menu.top[t] ?? 0;      // each tab where it was left
}
/** The search box: hide what does not match, open every group that still has something in it. */
function filterMenu() {
  const q = menu.q.trim().toLowerCase(), found: number[] = [];
  for (const id of ['ships', 'scenarios']) {
    const box = $(id);
    box.querySelectorAll<HTMLElement>('.row').forEach(b => { b.hidden = !!q && !b.textContent!.toLowerCase().includes(q); });
    box.querySelectorAll<HTMLDetailsElement>('details.grp').forEach(d => {
      const any = !!d.querySelector('.row:not([hidden])'), twice = d.dataset.key === START;          // those are in their own groups too
      d.hidden = !any || !!q && twice; d.open = q ? any : menu.open[d.dataset.key!] ?? (twice || !!d.querySelector('.cur'));
    });
    found.push(box.querySelectorAll(`details.grp:not([data-key="${START}"]) .row:not([hidden])`).length);
    let none = box.querySelector<HTMLElement>('.none');
    if (!none) { none = document.createElement('p'); none.className = 'note none'; box.appendChild(none); }
    none.hidden = !q || !!found.at(-1);
    none.textContent = `Nothing matches “${menu.q.trim()}”.`;
  }
  const of = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
  $('menu-n').textContent = q ? `${of(found[0], 'ship')} · ${of(found[1], 'place')}` : '';
  $('menu-qx').hidden = !menu.q;
}
const clearSearch = () => { const q = $<HTMLInputElement>('menu-q'); q.value = menu.q = ''; filterMenu(); q.focus(); };
$('menu-qx').onclick = clearSearch;
$('menu-q').onkeydown = e => { if (e.key === 'Escape' && menu.q) { e.preventDefault(); e.stopPropagation(); clearSearch(); } };     // the first Esc empties it, the next shuts the menu
/** The places to begin with, and the ship each opens with; they stand in their own groups too. */
const START = 'place:start', START_HERE: [string, string][] = [[EASY.scenario, EASY.ship], ['mbm-practice', 'my50'], ['swing', 'spirit']];
let rowId = 0;
/** One ship or place: its title is a button that takes in the whole row (see .row in the styles), described by the line and chips
    under it; `more` goes behind More, beside it. */
function menuRow(o: { title: string; line: string; chips: string[]; who?: string; more?: string; cur: boolean; place?: Scenario; go(): void }) {
  const row = document.createElement('div'), b = document.createElement('button'), id = `row${++rowId}`;
  row.className = 'row'; b.textContent = o.title; b.className = o.cur ? 'cur' : ''; if (o.cur) b.setAttribute('aria-current', 'true');
  b.setAttribute('aria-describedby', `${id}l ${id}c${o.who ? ` ${id}w` : ''}`);
  row.innerHTML = `<span id="${id}l">${o.line}</span><span class="tags" id="${id}c">${o.chips.map(c => `<i>${c}</i>`).join(' ')}</span>${o.who ? `<span class="who" id="${id}w">${o.who}</span>` : ''}`;
  b.onclick = o.go; row.prepend(b);
  const at = o.place;
  if (at) {
    row.dataset.place = at.id;
    // about to be picked: start fetching it, unless this connection counts its bytes
    let t = 0; const soon = (ms: number) => { clearTimeout(t); if (at.area && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) t = window.setTimeout(() => prefetchArea(at.area!), ms); };
    b.onpointerenter = e => { if (e.pointerType === 'mouse') soon(150); }; b.onfocus = () => soon(300); b.onpointerleave = b.onblur = () => clearTimeout(t);
  }
  if (o.more) { const d = document.createElement('details'); d.className = 'more-of'; d.innerHTML = `<summary aria-label="More about ${o.title}">More</summary><p>${o.more}</p>`; row.append(d); }
  return row;
}
$('ship-more').onclick = () => { const b = $('ship-more'); b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true')); };
$<HTMLInputElement>('menu-q').oninput = e => { menu.q = (e.target as HTMLInputElement).value; filterMenu(); };

const writtenFor = (sc: Scenario) => `This place was written for the ${SHIPS[sc.ship ?? 'becancour'].name}.`;
function renderShipList() {
  const box = $('ships'); box.innerHTML = '';
  const def = SHIPS[S.sc.ship ?? 'becancour'];
  const add = (to: HTMLElement, id: string | null, name: string, line: string) => {
    const sp = SHIPS[id ?? S.sc.ship ?? 'becancour'], ok = id === null || canStart(S.sc, sp);
    to.append(menuRow({
      title: name, line, cur: (S.shipId ?? null) === id, chips: [propulsionKind(sp), `${Math.round(displacement(sp) / 1e3).toLocaleString('en').replace(/,/g, '\u00a0')} t`],
      who: ok ? (id && !suits(S.sc, sp) ? 'Not the size this place was written for' : '') : `${S.sc.tugsOnly && !sp.towPoints ? 'This place needs a tug' : 'Too deep for this place'}: opens another`,
      go: async () => {
        // the wrong size for this place: does she want one that suits her?
        if (ok && id && !suits(S.sc, sp)) {
          const sc = S.sc, there = placeFor(sp, sc), way = await askPlace(sp, sc, there);
          if (way && await openScenario(way === 'go' ? there : sc, { ship: id })) { closeSheet(); if (way === 'stay') setTimeout(() => toast(writtenFor(sc), undefined, 9000), 330); }
          return;
        }
        // stay in this scenario if she fits, otherwise go to one of her own
        const target = ok ? S.sc : homeOf(sp), why = ok ? '' : `${tooShallow(sp, S.sc)}, so she opens at ${target.name}.`;
        openScenario(target, { ship: id }).then(done => { if (done && why) setTimeout(() => toast(why, undefined, 9000), 330); if (done) closeSheet(); });
      },
    }));
  };
  const top = document.createElement('div'); top.className = 'grp-body'; box.appendChild(top);
  add(top, null, `Scenario's ship · ${def.name}`, 'The ship this place was written for.');
  // within a group those set up from one real ship lead (the expedition yacht, the 38 000 dwt tanker laden and in ballast); the rest follow in fleet order
  const lead = ['expedition-yacht', 'tanker-38k', 'tanker-38k-ballast'];
  const all = [...lead.map(id => SHIPS[id]), ...Object.values(SHIPS).filter(sp => !lead.includes(sp.id))];
  SHIP_GROUPS.forEach((title, g) => {
    const list = all.filter(sp => shipGroup(sp) === g); if (!list.length) return;
    const body = menuGroup(box, 'ship:' + g, title, list.length, list.some(sp => sp.id === S.shipId));
    for (const sp of list) add(body, sp.id, sp.name, `LOA ${sp.LOA} m · B ${sp.B} m · T ${sp.T} m · ${propulsionSummary(sp)}`);
  });
  filterMenu();
}
/** Which group a scenario is listed under: its real-chart area, else schematic harbours or open water. */
const groupOf = (s: Scenario) => s.area ? AREAS[s.area].meta.name : OPEN_WATER.has(s.id) ? 'Open water and special operations' : 'Practice harbours and channels';
const LEVEL = { easy: 'Easy', medium: 'Medium', expert: 'Expert' };
function renderScenarioList() {
  const box = $('scenarios'); box.innerHTML = '';
  const row = (s: Scenario, ship?: string) => {
    const sp = SHIPS[ship ?? S.shipId ?? ''], own = SHIPS[s.ship ?? 'becancour'], shallow = sp && !canStart(s, sp);
    const with_ = shallow ? `${s.tugsOnly && !sp.towPoints ? 'Needs a tug' : `Too shallow for the ${sp.name}`} · opens with the ${own.name}` : `With the ${(sp ?? own).name}${sp && !suits(s, sp) ? `, though written for the ${own.name}` : ''}`;
    return menuRow({
      title: s.name, line: s.goal ?? '', more: s.brief, who: with_, place: s, cur: s === S.sc && (!ship || ship === SHIP.id),
      chips: [s.level && LEVEL[s.level], s.mins && `About ${s.mins} min`, s.lockDef && 'Lock', s.bridges?.length && 'Bridges', s.ice?.length && 'Ice', s.traffic?.some(t => !t.moored) && 'Traffic'].filter(Boolean) as string[],
      go: () => { openScenario(s, ship ? { ship } : { keep: 'place' }).then(done => {
        if (!done) return; closeSheet();
        if (!ship && S.shipId && !suits(s, SHIP)) setTimeout(() => toast(writtenFor(s), { label: 'Take her', run: () => { void openScenario(s, { ship: null }); } }, 9000), 330);
      }); },
    });
  };
  const first = menuGroup(box, START, 'Start here', 0, true);
  for (const [id, ship] of START_HERE) first.append(row(SCENARIOS.find(s => s.id === id)!, ship));
  const groups = new Map<string, Scenario[]>();
  for (const s of SCENARIOS) { const g = groupOf(s); groups.set(g, [...(groups.get(g) ?? []), s]); }
  for (const [g, list] of groups) {
    const body = menuGroup(box, 'place:' + g, g, list.length, list.includes(S.sc));
    for (const s of list) body.append(row(s));
  }
  filterMenu();
}
const bindRange = (id: string, get: () => number, set: (v: number) => void, after = applyEnv) => {
  const el = $(id) as HTMLInputElement;
  el.oninput = () => { set(+el.value); after(); };
  return () => { el.value = String(get()); };
};
const syncers = [
  bindRange('s-ws', () => S.env.windKn, v => (S.env.windKn = v)),
  bindRange('s-wd', () => S.env.windFrom, v => (S.env.windFrom = v)),
  bindRange('s-cs', () => S.env.curKn, v => (S.env.curKn = v)),
  bindRange('s-cd', () => S.env.curSet, v => (S.env.curSet = v)),
  bindRange('s-gc', () => S.pred.count, v => (S.pred.count = v), syncEnvUI),
  bindRange('s-gi', () => S.pred.intervalIdx, v => (S.pred.intervalIdx = v), syncEnvUI),
  bindRange('s-bright', () => S.disp.bright * 100, v => { S.disp.bright = v / 100; dimmer(); }, syncEnvUI),
  bindRange('s-vec', () => S.disp.vecMin, v => (S.disp.vecMin = v), syncEnvUI),
];
$('b-link').hidden = location.protocol === 'file:';
$('b-link').onclick = async () => {
  const url = new URL(linkTo(S.sc, SHIP.id, S.env), location.href).href;
  try { await navigator.clipboard.writeText(url); answer('Link copied. Whoever opens it starts here, with this ship and this weather.'); }
  catch { answer(`Copy this link: ${url}`, 0); }
};
// where the tide is now: it moves the tide (and its stream) on to that point at once
for (const id of ['s-tide', 'br-tidenow']) ($(id) as HTMLSelectElement).onchange = e => {
  const id = (e.target as HTMLSelectElement).value as TideStage, st = TIDE_STAGES.find(x => x.id === id);
  if (!st || !S.sc.levels) return;
  S.env.tide = id; S.sc.levels.tideT0 = st.t0 - S.rt.state.t;
  applyEnv(); updateBridgePanel(); answer(`Tide: ${st.name.toLowerCase()}.`);
};
($('s-gu') as HTMLInputElement).onchange = e => { S.env.gusts = (e.target as HTMLInputElement).checked; applyEnv(); };
($('s-static') as HTMLInputElement).onchange = e => { S.pred.staticArc = (e.target as HTMLInputElement).checked; };
($('s-truth') as HTMLInputElement).onchange = e => { S.disp.truth = (e.target as HTMLInputElement).checked; };
($('s-welcome') as HTMLInputElement).onchange = e => setWelcomeSkipped(!(e.target as HTMLInputElement).checked);
($('s-keys') as HTMLInputElement).onchange = e => { S.disp.keys = (e.target as HTMLInputElement).checked; };
($('s-azlim') as HTMLInputElement).onchange = e => { S.disp.azLimit = (e.target as HTMLInputElement).checked; setAzLimit(); D.refreshLayout(); };
($('s-latspd') as HTMLInputElement).onchange = e => { S.disp.latSpd = (e.target as HTMLInputElement).checked; };
$('b-forget').onclick = () => {
  if (!confirm('Reset all settings? Your ship, display choices, own starting places, berth edits and fenders on this device go back to how the app comes.')) return;
  forgetAll(); address(location.pathname); location.reload();
};
// sound & haptics
const sndIn = $<HTMLInputElement>('s-sound'), volIn = $<HTMLInputElement>('s-vol'), hapIn = $<HTMLInputElement>('s-hap');
const canVibrate = 'vibrate' in navigator;
$('l-hap').hidden = !canVibrate; $('hap-note').hidden = canVibrate;
sndIn.onchange = () => { S.disp.sound = sndIn.checked; if (S.disp.sound) unlockAudio(); };
volIn.oninput = () => { S.disp.vol = +volIn.value / 100; $('o-vol').textContent = fmtPct(S.disp.vol); };
hapIn.onchange = () => { S.disp.haptics = hapIn.checked; if (hapIn.checked) haptic(30, 0); };
const syncSound = () => { sndIn.checked = S.disp.sound; volIn.value = String(Math.round(S.disp.vol * 100)); $('o-vol').textContent = fmtPct(S.disp.vol); hapIn.checked = S.disp.haptics && canVibrate; };
// browsers only start audio from a user gesture
addEventListener('pointerdown', unlockAudio, { capture: true });
addEventListener('keydown', unlockAudio, { capture: true });
const uiSyncs: (() => void)[] = [syncSound];
function seg(id: string, get: () => string, set: (v: string) => void) {
  const box = $(id);
  const sync = () => box.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === get())));
  box.querySelectorAll<HTMLButtonElement>('button').forEach(b => (b.onclick = () => { set(b.dataset.v!); sync(); }));
  sync(); uiSyncs.push(sync);
}
seg('seg-steps', () => S.pred.steps, v => { S.pred.steps = v as typeof S.pred.steps; syncEnvUI(); });
seg('seg-src', () => S.pred.source, v => (S.pred.source = v as 'ideal' | 'onboard'));
seg('seg-sens', () => S.sensMode, v => { S.sensMode = v as typeof S.sensMode; S.rt.sensors.mode = S.sensMode; });
seg('seg-detail', () => S.disp.detail, v => { S.disp.detail = v as 'clean' | 'full'; S.layers.forces = v === 'full'; showLayers(); });
seg('seg-dmg', () => S.disp.damage, v => { S.disp.damage = v as 'on' | 'off'; S.rt.damageOn = v === 'on'; });
seg('seg-traffic', () => S.traffic.level, v => { S.traffic.level = v as typeof S.traffic.level; setRandomTraffic(); });
seg('seg-unit', () => S.disp.unit, v => (S.disp.unit = v as typeof S.disp.unit));
seg('seg-gfx', () => S.disp.gfx, v => { S.disp.gfx = v as typeof S.disp.gfx; v3?.setQuality(gfxQuality(v3.backend)); });
seg('seg-pal', () => S.disp.palette, v => {
  S.disp.palette = v as typeof S.disp.palette; dress();
});
seg('seg-hud', () => S.disp.hud, v => setPreset(v as typeof S.disp.hud));
seg('seg-text', () => S.disp.text, v => (S.disp.text = v as typeof S.disp.text));
seg('seg-con', () => S.disp.dayConsole, v => { S.disp.dayConsole = v as typeof S.disp.dayConsole; dress(); });
const altBox = $('alts');
(['port', 'stbd', 'crash', 'coast'] as Alt[]).forEach(a => {
  const b = document.createElement('button');
  b.textContent = D.ALT_SHORT[a];
  const sync = () => b.setAttribute('aria-pressed', String(S.pred.alts.has(a)));
  b.onclick = () => { S.pred.alts.has(a) ? S.pred.alts.delete(a) : S.pred.alts.add(a); sync(); };
  sync(); uiSyncs.push(sync); altBox.appendChild(b);
});
function syncEnvUI() {
  syncers.forEach(f => f());
  ($('s-gu') as HTMLInputElement).checked = S.env.gusts;
  $('o-ws').textContent = `${S.env.windKn} kn (${(S.env.windKn * KN).toFixed(1)} m/s)`;
  $('o-wd').textContent = fmtDeg(S.env.windFrom);
  $('o-bright').textContent = fmtPct(S.disp.bright);
  $('o-cs').textContent = `${S.env.curKn.toFixed(1)} kn`;
  $('o-cd').textContent = fmtDeg(S.env.curSet);
  // a tidal stream: the sliders set its strongest ebb; the tide selector says where in the tide she is
  const tidal = !!S.sc.tidalStream;
  $('l-cs').textContent = tidal ? 'Tidal stream at its strongest' : 'Current rate';
  $('l-cd').textContent = tidal ? 'The ebb sets to' : 'Current sets to';
  document.querySelectorAll<HTMLElement>('.tide-row').forEach(el => (el.hidden = !tidal));
  if (tidal && S.rt) {
    for (const id of ['s-tide', 'br-tidenow']) ($(id) as HTMLSelectElement).value = S.env.tide;
    const c = currentNow(S.sc, S.env.curKn, S.env.curSet, S.rt.state.t), h = S.water?.level('outer') ?? S.sc.tide ?? 0;
    $('o-tide').textContent = `+${h.toFixed(2)} m · ${c.kn < 0.05 ? 'slack' : `${c.f > 0 ? 'ebb' : 'flood'} ${c.kn.toFixed(1)} kn to ${fmtDeg(c.set)}`}`;
  }
  for (const e of document.querySelectorAll<HTMLElement>('.even')) e.hidden = S.pred.steps !== 'even';
  $('o-gc').textContent = `${S.pred.count}`;
  $('o-gi').textContent = S.pred.intervalIdx ? `${S.pred.intervalIdx * 10} s` : 'auto (30 / 45 / 60 s by speed)';
  $('o-vec').textContent = `${S.disp.vecMin} min`;
}


let sheetWorker: Worker | null = null;
function startSheetWork() {
  if (sheetStarted) return;
  sheetStarted = true;
  sheetWorker?.terminate();                               // still at the last ship's: not for this one
  const SECTIONS = ['poster', 'trials', 'validation'] as const, left = new Set<string>(SECTIONS), w = sheetWorker = trialsWorker();
  for (const id of SECTIONS) $(id).innerHTML = id === 'trials' ? '<tbody><tr><td>Computing…</td></tr></tbody>' : '<p class="note">Computing…</p>';
  const end = () => { w.terminate(); if (sheetWorker === w) sheetWorker = null; };
  w.onmessage = (e: MessageEvent) => {
    const d = e.data, id = d.kind as (typeof SECTIONS)[number];
    try {
      if (d.failed) renderNone(id);
      else if (id === 'poster') renderPoster(d.poster);
      else if (id === 'trials') renderTrials(d.deep, d.shallow, d.depth);
      else renderValidation(d.v, d.mmg);
    } catch (err) { console.error(err); renderNone(id); }
    left.delete(id);
    if (!left.size) end();
  };
  w.onerror = e => {
    const lost = neverCame(e); if (lost) sheetStarted = false;      // asked for again when the menu is next opened
    left.forEach(id => renderNone(id as (typeof SECTIONS)[number], lost ? 'Could not be loaded. Close the menu and open it again to retry.' : undefined)); end();
  };
  w.postMessage({ shipId: SHIP.id });
}

// ---------------------------------------------------------------- loop
let last = performance.now(), acc = 0, slowT = 0, sayT = 0, drawT = 0;
// ?capture: no animation loop; a recorder advances time with __azb.tick(ms) and grabs each frame
const CAPTURE = new URLSearchParams(location.search).has('capture');
let capT = 0;
// ?t=<s>: run on that far before handing over, a slice at a time so that the page stays alive
let ff = { left: 0, total: 0 };
let back = false;                                         // the first frame since the page came back into view
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function fastForward(seconds: number) {
  ff.left = ff.total = Math.round(seconds / DT);
  if (CAPTURE) while (ff.left > 0) { S.rt.step(DT); record(); ff.left--; }      // a recorder drives the clock itself: there first, then the frames
}
function stepFastForward() {
  for (let i = 0; i < 200 && ff.left > 0; i++) { S.rt.step(DT); record(); ff.left--; }
  if (ff.left > 0) toast(`Fast-forwarding ${mmss((ff.total - ff.left) * DT)} / ${mmss(ff.total * DT)}`, undefined, 0);
  else { $('toast').hidden = true; acc = 0; }
}
let swinging = false;                                     // the chart is turning to its heading
function frame(now: number) {
  if (!CAPTURE) requestAnimationFrame(frame);
  if (!S.rt) return;                                      // no place could be opened: the toast says why
  const wall = Math.max(0, (now - last) / 1000), dtReal = Math.min(back ? FRAME_BACK : FRAME_MAX, wall); last = now;
  keyControl(dtReal);
  const measured = !S.paused && ff.left <= 0 && !back;
  back = false;
  if (!S.paused && ff.left > 0) stepFastForward();
  else if (!S.paused) {
    acc += dtReal * SPEEDS[S.speedIdx];
    let n = 0;
    while (acc >= DT && n < 200) { S.rt.step(DT); record(); acc -= DT; n++; }
    if (n >= 200) acc = 0;
    if (measured && pace.step(wall, n * DT, SPEEDS[S.speedIdx])) showSpeed();
  }
  if (!measured && pace.slow !== null) { pace.reset(); showSpeed(); }
  updateAudio(dtReal);
  // sheet open: nothing on the chart is visible, save the battery
  if (!sheet.hidden) return;
  // paused: redraw at ~12 fps (pan/zoom still responsive enough)
  drawT -= dtReal;
  if (S.paused && drawT > 0) return;
  drawT = 0.08;
  const t0 = performance.now();
  envWatch.step(S.rt, S.rt.state.t, now, S.rt.sensors.out);
  requestPrediction(now);
  const est = D.shownPose();
  // the chart swings round, or is round at once; head-up it stands still while she holds her heading, or all of it would tremble with the gyro
  const up = S.view.headUp ? est.psi : 0, off = wrap(up - S.view.rot);
  if (Math.abs(off) > 0.25 * DEG || (S.view.headUp && Math.abs(est.r) > 0.05 * DEG)) swinging = true;
  else if (Math.abs(off) < 0.02 * DEG) { swinging = false; if (off) S.view.rot = up; }
  if (swinging) S.view.rot += off * (calm.matches ? 1 : Math.min(1, dtReal * 6));
  if (S.view.follow && !pinch) D.followShip(est.n, est.e);
  D.updateQuayLines(S.paused ? 0 : dtReal * SPEEDS[S.speedIdx]);

  const t1 = performance.now();
  if (S.disp.view !== '3d') {
    D.setWorld();
    D.drawChart(now);
    D.drawIce();
    D.drawParticles(dtReal);
    D.drawWindStreaks(dtReal);
    D.drawStructures();
    D.drawChartMarks(now);
    D.drawTrail();
    D.drawPredictions();
    D.drawStaticArc();
    D.drawQuayLines();
    D.drawLines();
    D.drawTugs();
    D.drawEscort();
    D.drawTraffic();
    D.drawShip();
    D.drawStartGhost(startPick.on ? startPick.pose : null, startPick.ok);
    D.drawOverlay();
    D.drawEnvGauge();
  }
  const t2 = performance.now(), in3d = v3 && S.disp.view !== '2d' ? v3 : null;
  if (in3d) { in3d.setTime(timeOfDay()); in3d.render(); }
  const t3 = performance.now();
  if (station && !folded()) station.draw();
  else { for (const d of dials) d.draw(); for (const l of levers) l.draw(); }
  slowT -= dtReal; sayT -= dtReal;
  if (sayT <= 0) { sayT = 0.5; refreshSliders(); }
  if (slowT <= 0) { slowT = 0.1; updateEnd(); updateHud(); syncPanels(); drawGoal(); placeToast(); tickHints(CAPTURE || modalOpen() || !!editMode || exerciseOn() || ff.left > 0); updateLinesPanel(); updateTugsPanel(); updateAnchorPanel(); updateLockPanel(); updateBridgePanel(); updateGuide(); updateDamage(); if (S.rt.traffic.length) computeAis(); }
  if (S.rt.traffic.length && !$('ais').hidden && $('ais-head').getAttribute('aria-expanded') === 'true') aisMap.draw();
  if (CAPTURE) return;                                    // a recorder takes its time
  const all = performance.now() - t0;
  if (S.disp.view !== '3d' && D.density.step(t2 - t1, all, dtReal, D.bestDpr())) { D.resizeCanvas(); for (const d of [...dials, ...levers, heelAz]) d.resize(); station?.resize(); }
  if (in3d?.ready && in3d.density.step(t3 - t2, all, dtReal, in3d.bestDpr)) in3d.refine();
}

// keep the screen on while the ship is moving
let wakeLock: { release(): Promise<void> } | null = null;
async function syncWakeLock() {
  const want = !S.paused && !document.hidden;
  try {
    const wl = (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock;
    if (want && !wakeLock && wl) wakeLock = await wl.request('screen');
    if (!want && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
setInterval(syncWakeLock, 2000);

function resize() { D.resizeCanvas(); for (const d of [...dials, ...levers, heelAz]) d.resize(); station?.resize(); D.refreshLayout(); layout3d(); placePanels(); }
function relayout() { D.refreshLayout(); layout3d(); placePanels(); for (const d of [...dials, ...levers, heelAz]) d.resize(); station?.resize(); }
const ro = new ResizeObserver(relayout);
for (const el of [$('hud'), document.querySelector('.tray')!, document.querySelector('.mapbtns')!, $('rpm-0'), $('rpm-1')]) ro.observe(el);
// no long-press menus or text selection on the controls
$('app').addEventListener('contextmenu', e => { if (!(e.target as HTMLElement).closest('.sheet')) e.preventDefault(); });
document.querySelectorAll('details.sec, details.part').forEach(d => d.addEventListener('toggle', () => setTimeout(drawPosterPlots, 20)));
addEventListener('orientationchange', () => setTimeout(resize, 250));
for (const q of ['(prefers-color-scheme: dark)', '(prefers-contrast: more)']) matchMedia(q).addEventListener('change', dress);
new MutationObserver(dress).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
document.addEventListener('visibilitychange', () => { if (document.hidden) { last = performance.now(); suspendAudio(); } else back = true; syncWakeLock(); });
addEventListener('resize', resize);
const settingsNow = (): Settings => ({ ship: S.shipId, headUp: S.view.headUp, traffic: S.traffic.level, aisOpen: S.traffic.open, disp: { ...S.disp }, sens: S.sensMode, layers: { ...S.layers }, pred: { mode: S.pred.mode, steps: S.pred.steps, count: S.pred.count, intervalIdx: S.pred.intervalIdx, source: S.pred.source, staticArc: S.pred.staticArc, alts: [...S.pred.alts] } });
function applySettings(v: Partial<Settings>) {
  if (v.ship !== undefined) S.shipId = v.ship;
  if (v.headUp !== undefined) S.view.headUp = v.headUp;
  if (v.traffic) S.traffic.level = v.traffic;
  if (v.aisOpen !== undefined) S.traffic.open = v.aisOpen;
  Object.assign(S.disp, v.disp);
  S.disp.view = '2d';                                     // always opens on the chart (?view= can still ask for another)
  if (v.sens) S.sensMode = v.sens;
  Object.assign(S.layers, v.layers);
  if (v.pred) { const { alts, ...rest } = v.pred; Object.assign(S.pred, rest); if (alts) S.pred.alts = new Set(alts); }
  dress(); dimmer();
  showReadouts();
}
const factorySettings = settingsNow();                    // as the app comes, before anything saved is read
let ownDisp = (d: Settings['disp']) => d;                  // see `lent` below
persist('azb-settings', () => { const s = settingsNow(); return { ...s, ship: linkedShip ? linkedShip.own : s.ship, disp: ownDisp(s.disp) }; }, v => applySettings(sanitizeSettings(v)));
persist('azb-menu', () => ({ tab: menu.tab, open: menu.open }),
  v => {
    if (typeof v.open === 'object' && v.open) for (const [k, o] of Object.entries(v.open)) if (typeof o === 'boolean') menu.open[k] = o;
    if (v.tab === 'places' || v.tab === 'settings') menu.tab = v.tab;
  });
setMenuTab(menu.tab);                                     // also when nothing was saved yet
const guideNow = () => ({ on: S.guide.on, tips: S.guide.tips, steps: S.guide.steps, vectors: S.guide.vectors, level: S.guide.level, seen: [...S.guide.seen] });
let ownGuide = (g: ReturnType<typeof guideNow>) => g;
persist('azb-guide',
  () => ownGuide(guideNow()),
  v => {
    const g = S.guide;
    if (typeof v.on === 'boolean') g.on = v.on;
    if (typeof v.tips === 'boolean') g.tips = v.tips;
    if (typeof v.steps === 'boolean') g.steps = v.steps;
    if (typeof v.vectors === 'boolean') g.vectors = v.vectors;
    if (v.level === 'brief' || v.level === 'explain') g.level = v.level;
    if (Array.isArray(v.seen)) g.seen = new Set(v.seen.filter((x): x is string => typeof x === 'string'));
  });
dress();
resize();
// deep links: ?scenario=<id>&ship=<id>&wind=<kn>@<from>&current=<kn>@<set>&gusts=on|off&tide=hw|ebb|lw|flood
// &view=2d|split|3d&cam=bridge|port|stbd|chase|pods&tod=day|dusk|night&t=<s to run on>&zoom=<× the scenario's>
const link = readLink(location.search);
// &guide=on[,vectors][,explain][,notips][,nosteps] turns the training guide on for this visit
const qGuide = new URLSearchParams(location.search).get('guide'), mine = { ship: S.shipId, disp: { ...S.disp }, guide: guideNow() };
if (qGuide) {
  const f = new Set(qGuide.split(',')), g = S.guide;
  g.on = true; g.seen.add('intro');
  if (f.has('vectors')) g.vectors = true;
  if (f.has('explain')) g.level = 'explain';
  if (f.has('notips')) g.tips = false;
  if (f.has('nosteps')) g.steps = false;
}
initGuide({
  placePanels,
  closeOthers: () => { openPanel(null); },
  openMenu: () => { setMenuTab('settings'); if (sheet.hidden) $('b-menu').click(); },
  startExercise, runNo, canSee, see: openReplay,
});
// nothing asked for in the address: on where she was last time
const lastTime = link.scenario || link.ship || CAPTURE ? null : savedLast();
const asked = link.scenario ?? lastTime?.sc ?? SCENARIOS[0];
if (lastTime) S.shipId = lastTime.ship;
// a place's own ship in a link is only that: the next place brings its own again
if (link.ship) S.shipId = S.shipId === null && link.ship === shipOf(asked, null).id ? null : link.ship;
if (link.view) S.disp.view = link.view;
if (link.cam) S.disp.cam = link.cam;
if (link.tod) { S.disp.palette = link.tod; dress(); }
// lent: none of it is saved over what the player had
asLinked = link.weather;
if (S.shipId !== mine.ship && !lastTime) linkedShip = { own: mine.ship };
ownDisp = keepOwn<Settings['disp']>(mine.disp, { ...S.disp }); ownGuide = keepOwn(mine.guide, guideNow());
/** The controls and the menu show what was read back, or asked for in the address. */
function syncSettingsUI() {
  uiSyncs.forEach(f => f());
  ($('s-static') as HTMLInputElement).checked = S.pred.staticArc;
  ($('s-truth') as HTMLInputElement).checked = S.disp.truth;
  ($('s-latspd') as HTMLInputElement).checked = S.disp.latSpd;
  ($('s-keys') as HTMLInputElement).checked = S.disp.keys;
  ($('s-welcome') as HTMLInputElement).checked = !welcomeSkipped();
  ($('s-azlim') as HTMLInputElement).checked = S.disp.azLimit; setAzLimit();
  renderModel(S.rt.model.h);
  syncEnvUI();
}
/** As for somebody new: the first place, with its own ship. */
const startFresh = () => openScenario(SCENARIOS[0], { ship: null });
async function start() {
  try {
    const came = await openScenario(asked, { pick: false });
    while (!S.rt) await new Promise(r => setTimeout(r, 50));                  // another place was picked meanwhile: it is on its way
    // the address had not said this place and ship (she went on at the last place, or could not float in the one asked for)
    const from = link.scenario ?? SCENARIOS[0];
    if (came && linkTo(S.sc, SHIP.id) !== linkTo(from, link.ship ?? shipOf(from, null).id)) { const q = new URLSearchParams(location.search); q.set('scenario', S.sc.id); q.set('ship', SHIP.id); address(`?${q}`); }
    if (came && link.t) fastForward(link.t);
    if (came && link.zoom) zoomTo(S.view.scale * link.zoom);
    if (came && lastTime && welcomeSkipped()) setTimeout(() => toast(`Back at ${asked.name}, with the ${SHIP.name}.`, { label: 'Start fresh', run: () => { void startFresh(); } }, 9000), 400);
    syncSettingsUI();
  } catch (err) {
    // whatever it was, it must not come back on every reload: start again as the app comes
    console.error(err);
    forget('azb-settings'); forget('azb-last'); applySettings(factorySettings);
    await startFresh();
    syncSettingsUI();
    toast('Your saved settings could not be read and were reset.');
  }
}
if (welcomeSkipped()) afterWelcome();
else {
  pause.add('gate');                                      // nothing moves until it is answered
  showWelcome(`${asked.name}, ${shipOf(asked, S.shipId).name}`, lastTime && (lastTime.sc !== SCENARIOS[0] || lastTime.ship) ? SCENARIOS[0].name : null, (way, paused) => {
    if (paused) pause.add('user'); else pause.drop('user');
    const go = () => { pause.drop('gate'); last = performance.now(); acc = 0; syncButtons(); afterWelcome(); };
    if (way === 'free') go();
    else if (way === 'fresh') startFresh().then(syncSettingsUI).finally(go);
    else openScenario(SCENARIOS.find(s => s.id === EASY.scenario)!, { ship: EASY.ship }).then(syncSettingsUI).finally(go);
  });
}
start().catch(err => console.error(err)).finally(() => {
  if (!CAPTURE) requestAnimationFrame(t => { last = t; frame(t); }); else last = 0;
  if (S.rt && S.disp.view !== '2d') set3d(S.disp.view);
});
syncWakeLock();
initApp();
