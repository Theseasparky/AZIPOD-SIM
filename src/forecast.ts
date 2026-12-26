// What the forecast is given of a run as it stands: one place, used by the app and by the tests that hold the
// forecast against the simulation, so an order or a danger the forecast must know of cannot be left out of one of them.
import type { Alt, PredictJob } from './physics/predict';
import type { Runtime } from './physics/runtime';
import { hullObstacle } from './physics/traffic';
import { currentNow, type Scenario, type WaterSnap } from './scenarios';

export interface Ask { id: number; onboard: boolean; horizon: number; alts: Alt[]; curKn: number; curSet: number; water?: WaterSnap }

/** Boats lying in their berths within this of her can be reached within any forecast [m]. */
const NEAR = 600;

export function forecastJob(rt: Runtime, sc: Scenario, o: Ask): PredictJob {
  const r = rt.sensors.out, st = rt.state, base = o.onboard ? { ...st, ...r.est } : st, c = currentNow(sc, o.curKn, o.curSet, st.t), z = rt.harbour.lineZ?.(st);
  const boats = rt.traffic.filter(t => t.setup.moored && Math.hypot(t.st.n - st.n, t.st.e - st.e) < NEAR);
  return {
    id: o.id, shipId: rt.spec.id, onboard: o.onboard,
    state: { ...base, pods: st.pods.map(p => ({ ...p })) },
    cmd: { ...rt.cmd, pods: rt.cmd.pods.map(p => ({ ...p })) },
    wind: o.onboard ? { V: r.windTrueSpeed, from: r.windTrueFrom } : { V: rt.env.windSpeed, from: rt.env.windFrom },
    current: o.onboard ? r.curEst : null,
    scenarioId: sc.id, curKn: c.kn, curSet: c.set,
    depth: rt.depthHere, confined: rt.confined,
    lines: rt.lines.map(l => ({ fair: l.fair, bollard: l.bollard, L0: l.L0, state: l.state, bp: l.state === 'fast' ? rt.harbour.bollards[l.bollard] : undefined })),
    ext: { ...rt.world.ext! },
    ...(rt.anchors.some(a => a.pos) ? { anchors: rt.anchors.filter(a => a.pos).map(a => ({ ...a, pos: [...a.pos!] as [number, number], mode: 'brake' as const })) } : {}),
    horizon: o.horizon, alts: o.alts,
    ...(rt.world.shipFenders?.length ? { shipFenders: rt.world.shipFenders } : {}),
    ...(boats.length ? { boats: boats.map(hullObstacle) } : {}),
    ...(o.water ? { water: o.water } : {}),
    ...(z ? { lineZ: { fair: z.fair, bol: rt.lines.map(l => (l.state === 'fast' ? z.bol(l.bollard) : z.fair)) } } : {}),
  };
}
