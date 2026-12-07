// Berth equipment in 3D, instanced (a harbour has thousands of fenders and bollards): cone fenders on the
// faces, squeezed live as the contact model loads them; bollards; and quay lamps along every berth, set back
// from its edge on the quay, that glow at night.
import * as THREE from 'three/webgpu';
import type { Scenario } from '../scenarios';
import { solidTest } from '../physics/berths';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PONTOON_DECK } from '../scenes/marinas';

const tp = (n: number, e: number, h = 0) => new THREE.Vector3(e, h, -n);
const UP = new THREE.Vector3(0, 1, 0);

export class HarbourKit {
  readonly group = new THREE.Group();
  /** The lamp heads, one object, shown only at dusk and night. */
  readonly lampHeads: THREE.InstancedMesh | null = null;
  private fenders: THREE.InstancedMesh | null = null;
  private squeezed = new Set<number>();
  private floatIdx: number[] = []; private floating: THREE.InstancedMesh | null = null; private floatY: number[] = [];
  /** Gear that rides the water (pontoon cleats, lazy-line buoys): mesh, bollard indices, height above the water. */
  private riders: { mesh: THREE.InstancedMesh; idx: number[]; off: number; y: number[] }[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private s = new THREE.Vector3();

  constructor(private sc: Scenario, private LH: number, mats: { fender: THREE.Material; bollard: THREE.Material; pole: THREE.Material; lamp: THREE.Material; floating?: THREE.Material; piling?: THREE.Material; buoy?: THREE.Material; cap?: THREE.Material }) {
    const F = sc.fenders;
    if (F.length) {
      const fm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mats.fender, F.length);
      fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.fenders = fm;
      for (let i = 0; i < F.length; i++) this.place(i, 0);
      fm.computeBoundingSphere();
      this.group.add(fm);
    }
    const B = sc.bollards;
    if (B.length) {
      const bm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.4, 0.9, 10), mats.bollard, B.length);
      const cleats: number[] = [], floatCleats: number[] = [], lazy: number[] = [], pilings: number[] = [];
      B.forEach(([n, e], i) => {
        const inf = sc.bollardInfo?.[i];
        // floating bollards (in a lock wall's slots) are drawn on their own, riding the water; a marina's gear too
        const own = inf?.kind === 'cleat' ? (inf.float ? floatCleats : cleats) : inf?.kind === 'lazy' ? lazy : inf?.kind === 'piling' ? pilings : null;
        if (own) own.push(i);
        if (inf?.kind === 'floating') this.floatIdx.push(i);
        if (own || inf?.kind === 'floating') this.m.makeScale(0, 0, 0); else this.m.makeTranslation(tp(n, e, LH + 0.45));
        bm.setMatrixAt(i, this.m);
      });
      bm.computeBoundingSphere();
      this.group.add(bm);
      this.marinaGear(cleats, floatCleats, lazy, pilings, mats);
      if (this.floatIdx.length) {
        const fm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.35, 1.0, 10), mats.floating ?? mats.bollard, this.floatIdx.length);
        fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fm.frustumCulled = false;
        this.floating = fm; this.ride(() => 0);
        this.group.add(fm);
      }
    }
    // quay lamps: every 45 m along each berth, on the quay 9 m back from the edge (4 m on small-craft berths)
    const solid = solidTest(sc.obstacles), lamps: [number, number, number][] = [];
    for (const b of sc.berths ?? []) {
      const small = b.kind === 'tug' || b.kind === 'pontoon' || b.kind === 'yacht', back = small ? 4 : 9, h = small ? 6 : 10;
      const k = Math.max(1, Math.round(b.len / 45));
      for (let j = 0; j < k; j++) {
        const s = b.len * (j + 0.5) / k, n = b.a[0] + b.dir[0] * s - b.nrm[0] * back, e = b.a[1] + b.dir[1] * s - b.nrm[1] * back;
        if (solid(n, e) && !lamps.some(p => Math.abs(p[0] - n) < 8 && Math.abs(p[1] - e) < 8)) lamps.push([n, e, h]);
      }
    }
    if (lamps.length) {
      const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.15, 1, 6), mats.pole, lamps.length);
      const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 8, 6), mats.lamp, lamps.length);
      lamps.forEach(([n, e, h], i) => {
        this.m.compose(tp(n, e, LH + h / 2), this.q.identity(), this.s.set(1, h, 1)); poles.setMatrixAt(i, this.m);
        this.m.makeTranslation(tp(n, e, LH + h)); heads.setMatrixAt(i, this.m);
      });
      poles.computeBoundingSphere(); heads.computeBoundingSphere();
      heads.castShadow = heads.receiveShadow = false; heads.userData.noShadow = true;
      this.group.add(poles, heads);
      this.lampHeads = heads;
    }
  }

  /** A marina's small gear: horn cleats on the piers and pontoons, timber pilings with white caps, lazy-line buoys. */
  private marinaGear(cleats: number[], floatCleats: number[], lazy: number[], pilings: number[], mats: { bollard: THREE.Material; piling?: THREE.Material; buoy?: THREE.Material; cap?: THREE.Material }) {
    const B = this.sc.bollards, LH = this.LH;
    // horn cleat: a waisted base and a bar across it, 0.38 m long (along the edge it stands on)
    const base = new THREE.BoxGeometry(0.1, 0.09, 0.14); base.translate(0, 0.045, 0);
    const horn = new THREE.CylinderGeometry(0.03, 0.03, 0.38, 8); horn.rotateX(Math.PI / 2); horn.translate(0, 0.11, 0);
    const cleatG = mergeGeometries([base.toNonIndexed(), horn.toNonIndexed()]);
    // turned along the nearest neighbour cleat (the edge it stands on)
    const along = (i: number, set: number[]) => {
      const [n, e] = B[i]; let best = Infinity, ang = 0;
      for (const j of set) if (j !== i) { const d = Math.hypot(B[j][0] - n, B[j][1] - e); if (d < best && d > 0.3) { best = d; ang = Math.atan2(B[j][1] - e, B[j][0] - n); } }
      return ang;
    };
    if (cleats.length) {
      const m = new THREE.InstancedMesh(cleatG, mats.bollard, cleats.length);
      cleats.forEach((i, k) => { this.q.setFromAxisAngle(UP, -along(i, cleats)); this.m.compose(tp(B[i][0], B[i][1], LH), this.q, this.s.set(1, 1, 1)); m.setMatrixAt(k, this.m); });
      m.computeBoundingSphere(); this.group.add(m);
    }
    const ride = (idx: number[], geo: THREE.BufferGeometry, mat: THREE.Material, off: number) => {
      if (!idx.length) return;
      const m = new THREE.InstancedMesh(geo, mat, idx.length);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false;
      const r = { mesh: m, idx, off, y: [] as number[] };
      // turned once, here (riding changes only the height)
      m.userData.rot = idx.map(i => -along(i, idx));
      this.riders.push(r); this.group.add(m);
    };
    ride(floatCleats, cleatG, mats.bollard, PONTOON_DECK);
    const buoy = new THREE.SphereGeometry(0.2, 12, 8); buoy.scale(1, 0.8, 1);
    ride(lazy, buoy, mats.buoy ?? mats.bollard, 0.06);
    for (const r of this.riders) this.rideOne(r, () => 0);
    if (pilings.length) {
      const top = LH + 1.1, bot = -3;
      const pg = new THREE.CylinderGeometry(0.17, 0.19, top - bot, 10); pg.translate(0, (top + bot) / 2, 0);
      const cg = new THREE.ConeGeometry(0.2, 0.18, 10); cg.translate(0, top + 0.09, 0);
      const pm = new THREE.InstancedMesh(pg, mats.piling ?? mats.bollard, pilings.length), cm = new THREE.InstancedMesh(cg, mats.cap ?? mats.bollard, pilings.length);
      pilings.forEach((i, k) => { this.m.makeTranslation(tp(B[i][0], B[i][1], 0)); pm.setMatrixAt(k, this.m); cm.setMatrixAt(k, this.m); });
      pm.computeBoundingSphere(); cm.computeBoundingSphere(); this.group.add(pm, cm);
    }
  }
  private rideOne(r: { mesh: THREE.InstancedMesh; idx: number[]; off: number; y: number[] }, y: (n: number, e: number) => number) {
    const B = this.sc.bollards, rot = r.mesh.userData.rot as number[];
    let dirty = false;
    r.idx.forEach((i, k) => {
      const [n, e] = B[i], h = y(n, e);
      if (Math.abs(h - (r.y[k] ?? NaN)) < 0.005) return;
      r.y[k] = h; dirty = true;
      this.q.setFromAxisAngle(UP, rot[k]); this.m.compose(tp(n, e, h + r.off), this.q, this.s.set(1, 1, 1)); r.mesh.setMatrixAt(k, this.m);
    });
    if (dirty) r.mesh.instanceMatrix.needsUpdate = true;
  }

  /** One fender, its cone squeezed by `d` metres: body from the face out to the (pushed-back) panel. */
  private place(i: number, d: number) {
    const f = this.sc.fenders[i], dd = Math.min(f.height * 0.85, d), len = f.height - dd, tall = Math.max(1.2, 1.6 * f.height + 1.0);
    this.q.setFromAxisAngle(UP, Math.atan2(f.ne, -f.nn));
    this.m.compose(tp(f.n - f.nn * (dd + len / 2), f.e - f.ne * (dd + len / 2), this.LH - 0.3 - tall / 2), this.q, this.s.set(f.width, tall, len));
    this.fenders!.setMatrixAt(i, this.m);
  }

  /** Floating bollards at the water where they are (`y`: the water's height there in scene units). */
  ride(y: (n: number, e: number) => number) {
    for (const r of this.riders) this.rideOne(r, y);
    const fm = this.floating; if (!fm) return;
    const B = this.sc.bollards;
    let dirty = false;
    this.floatIdx.forEach((i, k) => {
      const [n, e] = B[i], h = y(n, e);
      if (Math.abs(h - (this.floatY[k] ?? NaN)) < 0.005) return;
      this.floatY[k] = h; dirty = true;
      this.m.makeTranslation(tp(n, e, h + 0.9)); fm.setMatrixAt(k, this.m);
    });
    if (dirty) fm.instanceMatrix.needsUpdate = true;
  }

  /** Squeeze the fenders the hull is loading this step (and let go of the ones it no longer does). */
  update(loaded: { i: number; defl: number }[]) {
    const fm = this.fenders; if (!fm) return;
    let dirty = false;
    const now = new Set<number>();
    for (const l of loaded) if (l.i < this.sc.fenders.length) { now.add(l.i); this.place(l.i, l.defl); dirty = true; }
    for (const i of this.squeezed) if (!now.has(i) && i < this.sc.fenders.length) { this.place(i, 0); dirty = true; }
    this.squeezed = now;
    if (dirty) fm.instanceMatrix.needsUpdate = true;
  }
}
