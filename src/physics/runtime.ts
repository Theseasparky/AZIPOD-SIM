import { DEG, KN, ShipSpec, wrapAngle } from './ship';
import {
  ActStatus, Command, Env, Gust, Model, ShipState, World, Breakdown, emptyBreakdown, emptyStatus, rk4, updateActuators, thrusterEff,
} from './sim';
import { ContactInfo, Fender, Obstacle, Pt } from './contact';
import { DepthField, bankEffect, groundingForces, squat, washReflection } from './harbour';
import { Damage, Hit } from './damage';
import type { WinchMode } from './mooring';
import { MooringLine, Tug, LINE, byHand, lineMBL, linePull, lineSide, makeLines, makeTugs, offBollards, passLine, tugEngaged, tugForces, updateTugs, updateWinches } from './mooring';
import { type Anchor, type Seabed, type WindlassMode, anchorGear, orderAnchor, stepAnchor } from './anchor';
import { DPState, Est, JOY_RATE_DEAD, JoyInput, allocate, calmEst, deadzone, dpForces, joyFilterT, joyLimits, steadyOrders } from './allocation';
import { Sensors } from './sensors';
import { isPod } from './units/kinds';
import { Escort, EscortSetup } from './escort';
import { RollState, deckEdge, rollInit, stepRoll } from './roll';
import { makeTowline, pointWorld, towForce, updateTowWinch } from './towline';
import { DpSystem } from './dp';
import { Traffic, hullsTouch, interaction } from './traffic';
import { IceState } from './ice';
import { FNH_ADVISE, depthFroude } from './shallow';
import { HULL, hullWorld } from './contact';
import { HarbourIndex, harbourIndex } from './spatial';
import type { LockSim } from './lock';
import { BridgeSim, airDraftOf, type BridgeDef } from './bridges';

export const DT = 0.05;
/** Joystick auto heading (HDG HOLD), rate gain × ship length in m/s: 1.7 /s on the 47 m yacht, 0.32 /s on a
 *  250 m cruise ship, whose slower pods and thruster would otherwise chase the swing round and round. */
export const JOY_RATE_GAIN = 80;
/** …and its heading stiffness, rad/s: soft, as the bow thruster takes seconds to spin up. */
export const JOY_HDG_W = 0.12;

export interface ContactEvent {
  t: number; vn: number; F: number;
  hard: boolean;          // steel on concrete/bank rather than fenders
  energy: number;         // energy put into fenders/structure during loading [J]
  maxDefl: number;        // peak fender deflection, fraction of rated
  fenders: number;        // number of fender units loaded
  hits: Touch[];          // what she touched while this contact lasted, each at its hardest
}
/** One thing she touched ('fender': a fender doing its job): when it was hardest, and the closing speed then [m/s]. */
export interface Touch { with: string; t: number; vn: number }
export interface Alert { t: number; text: string; cls: '' | 'good' | 'heavy' }
export type LeverMode = 'twin' | 'indep' | 'joy';

export interface HarbourSetup {
  obstacles: Obstacle[]; fenders: Fender[]; bollards: Pt[]; depthAt: DepthField;
  mooringSide?: -1 | 1; tugSide?: -1 | 1; tugBP?: number; confined?: number;
  /** A lock worked by a lock master (its gates are moving obstacles, its levelling pulls on the ship). */
  lock?: LockSim;
  /** Where water levels change: the fairlead and bollard heights, for three-dimensional mooring lines. */
  lineZ?: (st: ShipState) => { fair: number; bol: (i: number) => number };
  /** Bridges over the water (fixed and movable), and the level of the water under them now [m above datum]. */
  bridges?: BridgeDef[]; bridgeLevel?: () => number;
}

const copyState = (s: ShipState): ShipState => ({ ...s, pods: s.pods.map(p => ({ ...p, ...(p.eng ? { eng: { ...p.eng } } : {}) })) });
/** Every figure of the ship's state is a number (a sum of them is finite only when each of them is). */
function finiteState(s: ShipState) {
  let sum = s.t + s.n + s.e + s.psi + s.u + s.v + s.r + s.bt + (s.sbt ?? 0);
  for (const p of s.pods) sum += p.alpha + p.rpm + (p.pitch ?? 0) + (p.bucket ?? 0);
  return Number.isFinite(sum);
}

export class Runtime {
  model: Model;
  gust = new Gust();
  bd: Breakdown;
  ci: ContactInfo = { active: false, points: [], fenders: [], shipFenders: [] };
  status: ActStatus;
  sensors: Sensors;
  world: World;
  lines: MooringLine[] = [];
  anchors: Anchor[] = [];                  // bow anchors (and a stern anchor where carried)
  seabed: Seabed = 'good';
  tugs: Tug[] = [];
  lever: LeverMode = 'twin';
  joy: JoyInput = { x: 0, y: 0, r: 0 };
  private hdgLatched = false;                     // auto heading: the heading to keep has been taken
  private joyEst: Est | null = null;              // the state estimate the joystick's loops work on, filtered
  dp: DPState = { hdgHold: false, posHold: false, psiRef: 0, nRef: 0, eRef: 0 };
  bank = { X: 0, Y: 0, N: 0, side: 0, clear: Infinity };
  wash: ReturnType<typeof washReflection> = { X: 0, Y: 0, N: 0, hits: [] };
  sq = 0; depthHere = Infinity; ukc = Infinity;
  fnh = 0;                                 // depth Froude number: speed through the water over the critical speed here
  private critSaid = false;
  /** Near enough the critical speed for the depth that resistance and squat climb steeply (a fast craft past it is clear). */
  get nearCritical() { return this.fnh > FNH_ADVISE && this.fnh < 1; }
  wasInContact = false; wasAground = false;
  contactLog: ContactEvent[] = [];
  /** Hull and propulsion damage, flooding and its consequences (off in the test harness and the regression runs). */
  damage: Damage;
  damageOn = false;
  private hits: Hit[] = []; private gpts: { x: number; F: number; v: number }[] = [];
  alerts: Alert[] = [];
  trail: [number, number][] = [];
  escort: Escort | null = null;            // the ship this tug is working, with the towline
  roll: RollState | null = null;           // heel, for ships with roll data
  capsized = false;
  dps: DpSystem | null = null;             // DP system for ships with a DP console
  traffic: Traffic[] = [];                 // other ships under way in the scenario
  ice: IceState | null = null;             // level ice in the scenario
  iceF = { X: 0, Y: 0, N: 0 };
  inter = { X: 0, Y: 0, N: 0 };            // ship-ship interaction on own ship, this step
  private touching = new Set<Traffic>();
  dpScript: { t: number; kind: string; unit?: number; ref?: string; dir?: number; done?: boolean }[] = [];
  private trailT = 0; private hydroT = 0; private hydroDepth = NaN; private lockSaid = 0;
  /** The bridges, their tenders, and her height above the water (air draft). */
  bridges: BridgeSim[] = [];
  air: number;
  private home: ShipState;                 // where and how she started, for a reset when the numbers go bad
  private bridgeWarned = new Set<BridgeSim>(); private bridgeNear = new Map<BridgeSim, number>(); private bridgeHit = new Set<BridgeSim>();

  constructor(public spec: ShipSpec, public state: ShipState, public cmd: Command,
              public env: Env, public harbour: HarbourSetup) {
    this.home = copyState(state);
    this.model = new Model(spec, env.depth);
    this.bd = emptyBreakdown(spec.pods.length);
    this.status = emptyStatus(spec.pods.length);
    this.sensors = new Sensors(spec);
    if (harbour.mooringSide) this.lines = makeLines(spec.L, spec.B, spec.xg, harbour.mooringSide);
    if (harbour.tugSide) this.tugs = makeTugs(spec.L, spec.xg, harbour.tugSide, harbour.tugBP);
    this.damage = new Damage(spec);
    this.anchors = anchorGear(spec);
    this.bridges = (harbour.bridges ?? []).map(d => new BridgeSim(d));
    this.air = airDraftOf(spec);
    this.world = {
      obstacles: harbour.obstacles, fenders: harbour.fenders, lines: this.lines, bollards: harbour.bollards,
      lineT: this.lines.map(() => 0), ext: { X: 0, Y: 0, N: 0 }, depthAt: harbour.depthAt, squat: 0, aground: 0,
      anchors: this.anchors,
    };
    this.reindex();
    this.sensors.step(state, 0, env.current(state.n, state.e), this.wind());
    if (spec.roll) this.roll = rollInit();
    this.fitDp();
  }
  /** Her heel as the inclinometer shows it: from the forces on her, and the list of any water in her [rad, + to starboard]. */
  get heel() { return (this.roll?.phi ?? 0) + (this.damageOn ? this.damage.list : 0); }
  private fitDp() {
    if (this.spec.station !== 'dp') return;
    const M = this.model.h.M;
    this.dps = new DpSystem(this.spec, [M[0], M[4], M[8]]);
    this.dps.hold(this.sensors.out.est);
  }

  wind() {
    return { V: this.env.windSpeed * (1 + this.gust.f), from: this.env.windFrom + this.gust.d };
  }
  alert(text: string, cls: Alert['cls'] = '') {
    this.alerts.unshift({ t: this.state.t, text, cls });
    this.alerts.length = Math.min(this.alerts.length, 12);
  }

  /** Make the tug fast to a ship: she steams `setup.L0` + both half-lengths ahead on the tug's heading. */
  attachEscort(setup: EscortSetup, ship: ShipSpec) {
    const tp = this.spec.towPoints?.[setup.tugPoint];
    if (!tp) return;
    const st = this.state, c = Math.cos(st.psi), s = Math.sin(st.psi);
    const fairShip: [number, number] = setup.fair === 'aft' ? [-ship.L / 2 + 3 - ship.xg, 0] : [ship.L / 2 - 4 - ship.xg, 0];
    const d = tp.x + setup.L0 - fairShip[0];                       // tug origin → ship origin, along the heading
    const bp = this.spec.pods.reduce((a, p) => a + p.Tb, 0);
    const line = makeTowline([tp.x, 0], fairShip, tp.h, setup.L0, bp);
    this.escort = new Escort(ship, setup, line, st.n + d * c, st.e + d * s, this.env);
  }
  /** The joystick allocator drives two azimuthing pods and a bow thruster (the tugs have their own console). */
  get canJoy() { return this.spec.pods.length === 2 && this.spec.pods.every(isPod) && this.spec.bowThruster.Tmax > 0; }
  setLever(m: LeverMode) {
    this.lever = m;
    if (m !== 'joy') { this.dp.hdgHold = this.dp.posHold = false; this.joy = { x: 0, y: 0, r: 0 }; }
    else if (!this.dp.hdgHold) this.setHdgHold(true);   // joystick starts in auto heading; HDG HOLD off is the plain joystick
  }
  /** The bridge instruments read again with no time passing, after the wind or the current was set. At the start the
   *  filters begin from there. */
  look() { const st = this.state; if (!st.t) this.sensors.reset(); this.sensors.step(st, 0, this.env.current(st.n, st.e), this.wind()); }
  /** Auto heading: stops any swing, then keeps the heading she settles on (the twist still turns her). */
  setHdgHold(on: boolean) { this.dp.hdgHold = on; this.dp.psiRef = this.sensors.out.est.psi; this.hdgLatched = false; }
  setPosHold(on: boolean) { const e = this.sensors.out.est; this.dp.posHold = on; this.dp.nRef = e.n; this.dp.eRef = e.e; }

  /** Rebuild the spatial index over the harbour's obstacles, fenders and bollards (after a berth edit). */
  reindex() { this.index = this.world.index = harbourIndex(this.harbour.obstacles, this.harbour.fenders, this.harbour.bollards); }
  index!: HarbourIndex;

  passLine(i: number) {
    const ok = passLine(this.state, this.lines[i], this.harbour.bollards, this.index, this.harbour.lineZ?.(this.state));
    this.alert(ok ? `${this.lines[i].name} ashore` : `${this.lines[i].name}: no bollard within ${Math.round(this.lines[i].reach ?? LINE.reach)} m`, ok ? 'good' : '');
    return ok;
  }
  /** Send one line ashore; it lies slack until its winch is given an order. A boat hands hers over: she must be near a cleat. */
  sendLine(i: number) {
    if (this.tooFar()) { this.alert(this.far(), ''); return false; }
    return this.passLine(i);
  }
  private tooFar() { return byHand(this.spec.L) && offBollards(this.state, this.lines, this.harbour.bollards) > LINE.toss; }
  private far() { return `Too far from the dock: ${byHand(this.spec.L) ? `come within ${LINE.toss} m of a cleat` : `her lines reach ${Math.round(this.lines[0]?.reach ?? LINE.reach)} m`}`; }
  letGo(i: number) { const l = this.lines[i]; l.state = 'stowed'; l.T = 0; }
  /** An order to an anchor's windlass: let go, walk out, hold on the brake or heave in. */
  anchor(i: number, mode: WindlassMode) {
    const a = this.anchors[i]; if (!a) return;
    const no = orderAnchor(a, mode, this.state, this.harbour.depthAt);
    if (no) this.alert(no, '');
    else if (mode === 'letgo' && !a.pos) this.alert(`${a.name} anchor let go`, '');
  }
  /** Rig the mooring lines on one side, or on both at once (0): for a Mediterranean moor with lines from both
   *  quarters, or a ship centred in a slip. A side whose lines are fast keeps them; lines that are fast on a side
   *  being given up stop it. Returns whether it was done. */
  setMooringSide(side: -1 | 0 | 1) {
    const want = side === 0 ? [-1, 1] : [side];
    if (this.lines.some(l => l.state === 'fast' && !want.includes(lineSide(l)))) return false;
    const keep = this.lines.filter(l => want.includes(lineSide(l)));
    const has = new Set(keep.map(lineSide));
    const both = want.length === 2;
    const next: MooringLine[] = [];
    for (const sd of want as (-1 | 1)[]) {
      const fresh = makeLines(this.spec.L, this.spec.B, this.spec.xg, sd, both);
      const old = keep.filter(l => lineSide(l) === sd);
      // a side already rigged keeps its lines as they stand (fast ones stay fast); its names follow the rig
      next.push(...(has.has(sd) ? old.map((l, k) => ({ ...l, name: fresh[k]?.name ?? l.name })) : fresh));
    }
    if (side !== 0) this.harbour.mooringSide = side;
    this.lines.splice(0, this.lines.length, ...next);
    this.world.lineT = this.lines.map(l => l.T);
    return true;
  }
  /** She lies moored where she is: every line that reaches something is fast to it, with no slack, on the brake. */
  moor() { for (const l of this.lines) if (l.state === 'stowed' && passLine(this.state, l, this.harbour.bollards, this.index, this.harbour.lineZ?.(this.state), 0)) l.mode = 'brake'; }
  /** Which sides are rigged: −1, +1, or 0 for both. */
  get linesRigged(): -1 | 0 | 1 { const s = new Set(this.lines.map(lineSide)); return s.size === 2 ? 0 : (s.has(-1) ? -1 : 1); }
  /** One order to every line on a side (or on both, side 0): send them all ashore, set every winch, or let them all go.
   *  Lines sent ashore together are taken up gently (automatic tension). Returns how many lines it was carried out for. */
  allLines(side: -1 | 0 | 1, order: 'pass' | 'go' | WinchMode) {
    if (order === 'pass' && this.tooFar()) { this.alert(this.far(), ''); return 0; }
    let n = 0, missed = 0;
    this.lines.forEach((l, i) => {
      if (side !== 0 && lineSide(l) !== side) return;
      if (order === 'pass') {
        if (l.state === 'fast') return;
        if (passLine(this.state, l, this.harbour.bollards, this.index, this.harbour.lineZ?.(this.state))) { l.mode = 'auto'; n++; } else missed++;
      } else if (order === 'go') { if (l.state === 'fast') { this.letGo(i); n++; } }
      else if (l.state === 'fast') { l.mode = order; n++; }
    });
    const where = side === 0 ? 'both sides' : side < 0 ? 'port side' : 'starboard side';
    if (order === 'pass') this.alert(n ? `${n} line${n > 1 ? 's' : ''} ashore, ${where}${missed ? `; ${missed} with no bollard within ${Math.round(this.lines[0]?.reach ?? LINE.reach)} m` : ''}` : this.far(), n ? 'good' : '');
    else if (order === 'go' && n) this.alert(`All lines let go, ${where}`, '');
    return n;
  }
  /** Lift her out and put her down somewhere else, as an instructor would: every line let go, the anchors back
   *  in their pipes, the tugs back on station, and her heading and speed ahead [m/s] as given. The clock, the
   *  wind, the tide and the traffic carry on. False for a tug working a ship on her towline. */
  placeAt(n: number, e: number, psi: number, u: number) {
    if (this.escort) return false;
    const st = this.state;
    this.lines.forEach((l, i) => { if (l.state !== 'stowed') this.letGo(i); });
    this.world.lineT = this.lines.map(() => 0);
    this.anchors = this.world.anchors = anchorGear(this.spec);
    if (this.harbour.tugSide) this.tugs = makeTugs(this.spec.L, this.spec.xg, this.harbour.tugSide, this.harbour.tugBP);
    Object.assign(st, { n, e, psi, u, v: 0, r: 0 });
    if (this.roll) this.roll = rollInit();
    this.capsized = false; this.trail = []; this.trailT = 0; this.hydroT = 0; this.hydroDepth = NaN;
    this.wasAground = this.wasInContact = false; this.world.aground = 0; this.touching.clear();
    this.bridgeNear.clear(); this.bridgeWarned.clear(); this.bridgeHit.clear();
    this.sensors.reset(); this.sensors.step(st, 0, this.env.current(n, e), this.wind());
    if (this.dp.posHold) this.setPosHold(true);
    if (this.dp.hdgHold) this.setHdgHold(true);
    this.dps?.hold(this.sensors.out.est);
    return true;
  }
  /** The bridge tenders at work; the spans in her way (down, and lower than she is tall) near her, as solids. */
  private stepBridges(dt: number): Obstacle[] {
    if (!this.bridges.length) return [];
    const st = this.state, level = this.bridgeLevel(), out: Obstacle[] = [], half = this.spec.LOA / 2;
    for (const b of this.bridges) {
      const near = b.distance(st.n, st.e, half), was = this.bridgeNear.get(b) ?? near;
      this.bridgeNear.set(b, near);
      b.step(dt, st.t, near);
      if (!b.blocks(this.air, level)) { this.bridgeWarned.delete(b); continue; }
      if (near < 60) out.push(b.obstacle);
      // coming up on a span she cannot pass under (closing on it, not just lying near one): say so once
      if (near > 200) this.bridgeWarned.delete(b);
      if (near < 150 && near < was - 0.05 * dt && !this.bridgeWarned.has(b)) {
        this.bridgeWarned.add(b);
        const c = b.closedClearance(level);
        this.alert(b.def.kind === 'fixed'
          ? `${b.def.name}: ${c.toFixed(1)} m under it, she is ${this.air.toFixed(1)} m tall. She cannot pass.`
          : `${b.def.name} is ${b.state === 'closed' ? 'down' : b.state}: ${c.toFixed(1)} m under it, she is ${this.air.toFixed(1)} m tall. Call the bridge (BRIDGES).`, 'heavy');
      }
    }
    // a strike: her mast or arch against the span (the hull at the span's footprint: the contact itself is over in a
    // step, her bow stopped dead against it)
    if (out.length) {
      const hw = hullWorld(st);
      for (const o of out) {
        const b = this.bridges.find(x => x.obstacle === o)!, touch = hw.some(([n, e]) => b.footDist(n, e) < 0.3);
        if (touch && !this.bridgeHit.has(b)) { this.bridgeHit.add(b); this.alert(`Bridge strike: ${b.def.name}. Her ${this.air.toFixed(1)} m air draft against ${b.closedClearance(level).toFixed(1)} m of clearance.`, 'heavy'); }
        else if (!touch && b.distance(st.n, st.e, half) > 5) this.bridgeHit.delete(b);
      }
    }
    return out;
  }
  /** The water's height above chart datum where the bridges are. */
  bridgeLevel() { return this.harbour.bridgeLevel?.() ?? 0; }
  /** Call a bridge tender for an opening: the answer goes up as an alert. */
  callBridge(i: number) {
    const b = this.bridges[i]; if (!b) return;
    this.alert(`VHF · ${this.spec.name}: ${b.def.name}, request an opening.`, '');
    this.alert(`VHF · ${b.def.name}: ${b.request(this.state.t).replace(`${b.def.name}: `, '')}`, 'good');
  }

  /** Send the tugs round to the other side (only while none is working). */
  setTugSide(side: -1 | 1) {
    if (!this.tugs.length || this.tugs.some(tugEngaged)) return false;
    this.harbour.tugSide = side;
    this.tugs = makeTugs(this.spec.L, this.spec.xg, side, this.harbour.tugBP);
    return true;
  }

  /** The state holds a number that is not one (a bad order, a bad saved value, a runaway force): back to the start. */
  private restore() {
    const st = this.state, h = this.home, t = Number.isFinite(st.t) ? st.t : 0;
    Object.assign(st, copyState(h), { t });
    this.cmd.pods.forEach((c, i) => {
      if (!Number.isFinite(c.alpha)) c.alpha = 0;
      if (!Number.isFinite(c.rpm)) c.rpm = h.pods[i].rpm;
      if (c.pitch !== undefined && !Number.isFinite(c.pitch)) c.pitch = h.pods[i].pitch ?? 0;
      if (c.bucket !== undefined && !Number.isFinite(c.bucket)) c.bucket = h.pods[i].bucket ?? 0;
    });
    if (!Number.isFinite(this.cmd.bt)) this.cmd.bt = 0;
    if (this.cmd.sbt !== undefined && !Number.isFinite(this.cmd.sbt)) this.cmd.sbt = 0;
    this.joy = { x: 0, y: 0, r: 0 };
    this.damage = new Damage(this.spec);
    this.bd = emptyBreakdown(this.spec.pods.length);
    this.gust = new Gust();
    this.world.dmgDraught = undefined; this.world.squat = this.sq = 0; this.world.ext = { X: 0, Y: 0, N: 0 };
    const tow = this.escort;
    this.escort = null; this.world.tow = undefined;
    this.placeAt(h.n, h.e, h.psi, h.u);
    st.v = h.v; st.r = h.r;
    this.fitDp();
    if (tow) this.attachEscort(tow.setup, tow.spec);
    this.alert('Simulation reset: invalid state', 'heavy');
  }

  /** Bow and stern thruster have their power (a boat's switch): without it their orders go nowhere. */
  thrusters = true;

  step(dt = DT) {
    const st = this.state, spec = this.spec;
    if (!finiteState(st)) this.restore();
    if (!this.thrusters) { this.cmd.bt = 0; if (this.cmd.sbt) this.cmd.sbt = 0; }
    const cur = this.env.current(st.n, st.e);
    const wind = this.wind();
    this.sensors.step(st, dt, cur, wind);

    // joystick / DP → lever orders (on sensor estimates, like the real system)
    if (this.lever === 'joy' && this.canJoy) {
      const uc = Math.cos(st.psi) * cur[0] + Math.sin(st.psi) * cur[1];
      const btEff = thrusterEff(st.u - uc, spec);
      const lim = joyLimits(spec, btEff);
      // sensor noise is filtered out of the loops and out of the orders; ideal sensors have none
      const noisy = this.sensors.mode !== 'ideal';
      const est = this.joyEst = noisy ? calmEst(this.joyEst, this.sensors.out.est, dt, joyFilterT(spec.L)) : this.sensors.out.est;
      const was: Command | null = noisy ? { pods: this.cmd.pods.map(p => ({ alpha: p.alpha, rpm: p.rpm })), bt: this.cmd.bt } : null;
      const d = dpForces(spec, this.model.h.M[0], this.model.h.M[8], est, { ...this.dp, hdgHold: false }, lim);   // position; heading below
      const j = this.joy;
      // touching the stick moves the DP reference: the operator is in charge
      if (this.dp.posHold && (Math.abs(j.x) > 0.05 || Math.abs(j.y) > 0.05)) this.setPosHold(true);
      const c = (a: number) => Math.max(-1, Math.min(1, a));
      // auto heading (HDG HOLD): with the twist centred the gyro stops any swing the stick or the hull causes
      // (pushing sideways under way turns the bow against the push), then keeps the heading she settles on.
      // Off, the stick is a plain force order and she swings as the hull and thrusters dictate.
      let yaw = j.r;
      if (this.dp.hdgHold) {
        if (Math.abs(j.r) > 0.05) this.hdgLatched = false;
        else {
          if (!this.hdgLatched && Math.abs(est.r) < 0.2 * DEG) { this.dp.psiRef = est.psi; this.hdgLatched = true; }
          const k = JOY_RATE_GAIN / spec.L, dPsi = this.hdgLatched ? wrapAngle(est.psi - this.dp.psiRef) : 0;
          yaw = -this.model.h.M[8] * (k * (noisy ? deadzone(est.r, JOY_RATE_DEAD) : est.r) + JOY_HDG_W * JOY_HDG_W * dPsi) / lim.N;
        }
      }
      // in auto heading, heading comes before sway: the sideways push gives way when the bow thruster cannot balance it
      allocate(spec, st, { x: c(j.x + d.Y), y: c(j.y + d.X), r: c(yaw) }, btEff, this.cmd, this.dp.hdgHold);
      if (was) steadyOrders(was, this.cmd, dt);
      this.cmd.mode = 'twin';
    } else { this.joyEst = null; this.cmd.mode = this.lever === 'joy' ? 'twin' : this.lever; }
    if (this.dps) {
      const uc = Math.cos(st.psi) * cur[0] + Math.sin(st.psi) * cur[1];
      const btEff = thrusterEff(st.u - uc, spec);
      const d = this.dps;
      for (const x of this.dpScript) if (!x.done && st.t >= x.t) {
        x.done = true;
        if (x.kind === 'unit') d.fail(x.unit ?? 0);
        else if (x.kind === 'blackout') d.blackout();
        else d.drift(x.kind === 'common' ? 'common' : (x.ref ?? 'DGNSS 1') as 'DGNSS 1', 0.25, (x.dir ?? 60) * Math.PI / 180);
      }
      d.update(st, this.sensors.out.est, { V: this.env.windSpeed, from: this.env.windFrom }, this.cmd, btEff, dt);
      for (const m of d.msgs) this.alert(m, 'heavy');
      d.msgs.length = 0;
      // a tripped unit, or every unit in a blackout, spins down at once rather than at its ramp rate
      const av = d.avail(), k = Math.exp(-dt / 1.2);
      d.acts.forEach((a, j) => { if (av[j]) return; if (a.unit >= 0) { st.pods[a.unit].rpm *= k; if (st.pods[a.unit].pitch !== undefined) st.pods[a.unit].pitch! *= k; } else if (a.unit === -1) st.bt *= k; else if (st.sbt) st.sbt *= k; });
    }

    updateActuators(spec, st, this.cmd, dt, this.status, cur);
    // the lock: gates, levelling and the lock master; what he says goes up as an alert
    const lock = this.harbour.lock;
    if (lock) {
      lock.step(dt, st.t, st, spec, this.lines.filter(l => l.state === 'fast').length);
      const nNew = lock.said - this.lockSaid;
      for (const m of lock.log.slice(Math.max(0, lock.log.length - nNew))) this.alert(`VHF · ${m.from}: ${m.text}`, m.from === spec.name ? '' : 'good');
      this.lockSaid = lock.said;
    }
    if (this.harbour.lineZ) this.world.lineZ = this.harbour.lineZ(st);
    const bridgeObs = this.stepBridges(dt);
    this.gust.step(dt, this.env.gusts && this.env.windSpeed > 0.1);

    // harbour effects held over the step
    updateTugs(this.tugs, st.u, dt);
    const tug = tugForces(this.tugs);
    this.depthHere = this.harbour.depthAt(st.n, st.e);
    const stw = Math.hypot(st.u - (Math.cos(st.psi) * cur[0] + Math.sin(st.psi) * cur[1]), st.v);
    this.bank = bankEffect(spec, st, this.harbour.obstacles, this.depthHere, this.index);
    const confined = this.bank.clear < 2 * spec.B ? 1 : 0;
    this.sq = squat(spec, stw, this.depthHere, confined);
    this.fnh = depthFroude(stw, this.depthHere);
    if (this.nearCritical !== this.critSaid && (this.nearCritical || this.fnh < FNH_ADVISE - 0.05 || this.fnh >= 1)) {
      this.critSaid = this.nearCritical;
      if (this.critSaid) this.alert('Approaching critical speed for this depth', 'heavy');
    }
    // flooding takes what is left under her and no more: then she rests on the bottom
    const dmgT = this.damageOn ? Math.max(this.damage.draughtAt(spec.L / 2), this.damage.draughtAt(-spec.L / 2)) : 0;
    const afloat = this.depthHere - spec.T - this.sq;
    this.ukc = afloat - Math.min(dmgT, Math.max(0, afloat));
    this.wash = washReflection(spec, st, this.bd.pods.map(p => p.T), this.harbour.obstacles, this.index);
    const ext = this.world.ext!;
    // passing ships
    const it = this.inter; it.X = it.Y = it.N = 0;
    for (const tr of this.traffic) {
      const f = interaction(spec, st, tr.spec, tr.st, this.depthHere);
      it.X += f.X; it.Y += f.Y; it.N += f.N;
      const touch = Math.abs(f.gap) < spec.B && hullsTouch(HULL, st, tr.spec, tr.st);
      if (touch && !this.touching.has(tr)) this.alert(`COLLISION · ${tr.setup.label}`, 'heavy');
      if (touch) this.touching.add(tr); else this.touching.delete(tr);
    }
    const ice = this.ice ? this.ice.force(spec, st) : this.iceF;
    this.iceF = ice;
    // other ships are hard: their hulls are obstacles moving with them, so a collision pushes, stops and damages
    const near = this.traffic.filter(t => Math.hypot(t.st.n - st.n, t.st.e - st.e) < (spec.LOA + t.spec.LOA) / 2 + 30);
    const base0 = lock ? this.harbour.obstacles.concat(lock.obstacles()) : this.harbour.obstacles;
    const base = bridgeObs.length ? base0.concat(bridgeObs) : base0;
    this.world.obstacles = near.length ? base.concat(near.map(t => {
      const c = Math.cos(t.st.psi), sn = Math.sin(t.st.psi);
      return { poly: t.hull.map(([x, y]) => [t.st.n + x * c - y * sn, t.st.e + x * sn + y * c] as Pt), k: 4e6, c: 1.2e6, mu: 0.3, unload: 0.05, kind: 'ship' as const,
        vel: [t.st.u * c, t.st.u * sn] as Pt, name: `collision with ${t.setup.label}` };
    })) : base;
    // damage: thrust lost on hit units, flooding sinks and trims her (grounding sees it), and drags
    const dmg = this.damage, dmgX = this.damageOn ? dmg.resistance(st.u) : 0;
    if (this.damageOn) { this.model.health = dmg.health; this.model.btHealth = dmg.btHealth; this.world.dmgDraught = dmg.water > 0 ? (x: number) => dmg.draughtAt(x) : undefined; dmg.room = dmg.water > 0 ? this.roomAt : () => Infinity; }
    ext.X = tug.X + this.bank.X + this.wash.X + it.X + ice.X + dmgX;
    ext.Y = tug.Y + this.bank.Y + this.wash.Y + it.Y + ice.Y;
    ext.N = tug.N + this.bank.N + this.wash.N + it.N + ice.N;
    if (lock) { ext.X += lock.force.X; ext.Y += lock.force.Y; }
    this.world.squat = this.sq;
    // hydrodynamics follow the water under the keel (1 Hz)
    this.hydroT -= dt;
    if (this.hydroT <= 0) {
      this.hydroT = 1;
      const hEff = isFinite(this.depthHere) ? Math.max(spec.T * 1.05, this.depthHere - this.sq) : Infinity;
      if (!(Math.abs(hEff - this.hydroDepth) < 0.02 * (hEff || 1))) { this.model.setDepth(hEff); this.hydroDepth = hEff; }
    }

    if (this.traffic.length) {
      const tw = { current: this.env.current, wind: this.wind(), own: { st, spec }, traffic: this.traffic };
      for (const tr of this.traffic) tr.step(dt, tw);
    }
    const esc = this.escort;
    // towline tension with both ends at the same instant (end of the last step): the ship takes it
    // as her reaction over this step, as the tug takes the line force inside its own integrator
    const T0 = esc ? esc.line.T : 0;
    if (esc) this.world.tow = { line: esc.line, anchor: esc.anchor() };
    rk4(this.model, st, this.env, wind, this.world, dt);
    // diagnostics at end-of-step state
    this.model.accel(st, this.env, wind, this.world, this.bd, this.ci);
    if (esc) {
      const tp = pointWorld(st, esc.line.fairTug);
      esc.line.T = T0;
      esc.step(dt, this.env, [tp[0], tp[1]]);
      // the stiff line's tension is only meaningful with the ship's fairlead where she is now; with it
      // held at the start of the step the tug has already closed the gap and the line reads slack
      this.world.tow!.anchor = esc.anchor();
      esc.line.T = towForce(st, esc.line, this.world.tow!.anchor).T;
      const ev = updateTowWinch(esc.line, dt);
      if (ev) this.alert(ev, 'heavy');
    }
    if (this.roll && !this.capsized) {
      const tow = esc && this.world.tow ? towForce(st, esc.line, this.world.tow.anchor) : null;
      stepRoll(spec, this.roll, this.bd, tow ? [{ Y: tow.Y, h: esc!.line.hTug }] : [], dt);
      const phi = Math.abs(this.roll.phi), r = spec.roll!;
      if (phi > r.vanish) { this.capsized = true; this.alert('CAPSIZED', 'heavy'); }
      else if (phi > deckEdge(spec) && st.t % 2 < dt) this.alert(`DECK EDGE UNDER · HEEL ${(phi * 180 / Math.PI).toFixed(0)}°${tow && tow.T > 0 ? ' · GIRTING' : ''}`, 'heavy');
    }
    for (const a of this.anchors) for (const m of stepAnchor(a, st, this.harbour.depthAt, dt, this.seabed)) this.alert(m, /DRAGGING|PARTED/.test(m) ? 'heavy' : '');
    this.lines.forEach((l, i) => (l.T = this.world.lineT![i]));
    for (const name of updateWinches(this.lines, dt, this.state, this.harbour.bollards)) this.alert(`${name} PARTED`, 'heavy');
    for (const l of this.lines) if (l.state === 'fast' && l.T > 0.8 * lineMBL(l) && st.t % 2 < dt) this.alert(`${l.name} ${linePull(l, l.T)} — near breaking`, 'heavy');

    this.logContact(dt);
    if (this.damageOn) this.stepDamage(dt);
    const ag = this.aground;
    if (ag && !this.wasAground) this.alert(`AGROUND · ${(st.u / KN).toFixed(1)} kn`, 'heavy');
    this.wasAground = ag;

    this.trailT += dt;
    if (this.trailT >= 2) {
      this.trailT = 0;
      this.trail.push([st.n, st.e]);
      if (this.trail.length > 900) this.trail.shift();
    }
  }

  /** Water under her keel at a body-x, at her own draught [m]. */
  private roomAt = (x: number) => Math.max(0, this.harbour.depthAt(this.state.n + x * Math.cos(this.state.psi), this.state.e + x * Math.sin(this.state.psi)) - this.spec.T);
  /** Has she taken the ground? */
  get aground() { return (this.world.aground ?? 0) > 0.02; }

  /** Hard contact and grounding this step → hull and unit damage, then flooding and its settling. */
  private stepDamage(dt: number) {
    const st = this.state, spec = this.spec, c = Math.cos(st.psi), s = Math.sin(st.psi), hits = this.hits;
    hits.length = 0;
    if (this.ci.active) for (const p of this.ci.points) {
      // fenders doing their job, the hull moving off, or just lying (or pushing) against it: only an impact damages
      // (and raking: sliding along it under load tears the plating, the friction work counts too)
      const dE = (p.vn < -0.05 ? p.F * -p.vn : 0) + (p.slide ?? 0);
      if (!p.with || dE <= 0) continue;
      if (this.bridges.length && this.bridges.some(b => b.obstacle.name === p.with)) continue;   // her mast or arch, not her hull
      const dn = p.n - st.n, de = p.e - st.e;
      hits.push({ x: c * dn + s * de, y: -s * dn + c * de, dE: dE * dt, bottom: false, with: p.with });
    }
    if ((this.world.aground ?? 0) > 0) {
      this.gpts.length = 0;
      groundingForces(spec, st, this.harbour.depthAt, this.sq, this.world.dmgDraught, this.gpts);
      for (const g of this.gpts) if (g.v > 0.05) hits.push({ x: g.x, y: 0, dE: g.F * g.v * dt, bottom: true, with: 'grounding' });   // sliding over the bottom tears it
    }
    this.damage.aground = (this.world.aground ?? 0) > 0.05;
    for (const e of this.damage.step(dt, st, hits)) this.alert(e.text, e.level === 'heavy' ? 'heavy' : '');
  }

  private logContact(dt: number) {
    const ci = this.ci;
    if (ci.active) {
      const vin = Math.max(0, ...ci.points.map(p => -p.vn));
      const F = ci.points.reduce((a, p) => a + p.F, 0);
      const nShip = ci.shipFenders?.length ?? 0;
      const hard = ci.points.length > ci.fenders.length + nShip;
      let maxDefl = 0;
      for (const f of ci.fenders) {
        const fd = this.harbour.fenders[f.i];
        maxDefl = Math.max(maxDefl, f.defl / (fd.dRated * fd.height));
      }
      for (const f of ci.shipFenders ?? []) {
        const fd = this.world.shipFenders?.[f.i];
        if (fd) maxDefl = Math.max(maxDefl, f.defl / (fd.dRated * fd.height));
      }
      const dE = ci.points.reduce((a, p) => a + p.F * Math.max(0, -p.vn), 0) * dt;
      if (!this.wasInContact) {
        this.contactLog.unshift({ t: this.state.t, vn: vin, F, hard, energy: 0, maxDefl, fenders: 0, hits: [] });
        this.contactLog.length = Math.min(this.contactLog.length, 8);
      }
      const ev = this.contactLog[0];
      ev.vn = Math.max(ev.vn, vin); ev.F = Math.max(ev.F, F); ev.hard ||= hard;
      ev.energy += dE; ev.maxDefl = Math.max(ev.maxDefl, maxDefl);
      ev.fenders = Math.max(ev.fenders, ci.fenders.length + nShip);
      for (const p of ci.points) {
        const what = !p.with || p.with === 'fender bottomed out' ? 'fender' : p.with, vn = Math.max(0, -p.vn), h = ev.hits.find(x => x.with === what);
        if (!h) ev.hits.push({ with: what, t: this.state.t, vn }); else if (vn > h.vn) { h.vn = vn; h.t = this.state.t; }
      }
    }
    this.wasInContact = ci.active;
  }
}
