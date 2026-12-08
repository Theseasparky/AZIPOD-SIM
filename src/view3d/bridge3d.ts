// Bridges in 3D: fixed decks at their charted height, bascule leaves that lift on their hinges at the banks, and
// swing spans that turn on the pier in the middle of the channel. Heights from the clearance above mean high
// water; y = 0 is the scene's still level.
import * as THREE from 'three/webgpu';
import type { BridgeSim } from '../physics/bridges';

const DECK = 1.4;                                   // deck depth: the clearance is to its underside

export class Bridge3D {
  readonly group = new THREE.Group();
  private moving: { i: number; swing: boolean; parts: THREE.Object3D[] }[] = [];

  constructor(bridges: BridgeSim[], still: number, deck: THREE.Material, steel: THREE.Material, pier: THREE.Material) {
    bridges.forEach((b, i) => {
      const d = b.def, y0 = d.mhw + d.clr - still;      // underside of the deck
      if (d.kind === 'fixed' || !d.a || !d.b) {
        const sh = new THREE.Shape(d.poly.map(([n, e]) => new THREE.Vector2(e, n)));
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: DECK, bevelEnabled: false }), deck);
        m.rotation.x = -Math.PI / 2; m.position.y = y0; m.castShadow = m.receiveShadow = true;
        this.group.add(m);
        return;
      }
      const w = d.width ?? 10, mid: [number, number] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
      const parts: THREE.Object3D[] = [];
      const pierAt = (n: number, e: number, r: number) => {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.1, y0 + 4, 12), pier);
        p.position.set(e, (y0 - 4) / 2, -n); p.castShadow = p.receiveShadow = true; this.group.add(p);
      };
      if (d.kind === 'swing') {
        const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), th = Math.atan2(d.b[0] - d.a[0], d.b[1] - d.a[1]);
        const g = new THREE.Group(); g.position.set(mid[1], y0, -mid[0]); g.rotation.y = th; g.userData.th = th;
        const box = new THREE.Mesh(new THREE.BoxGeometry(L + 2, DECK, w), steel);
        box.position.y = DECK / 2; box.castShadow = box.receiveShadow = true; g.add(box);
        // the truss over it
        for (const s of [-1, 1]) {
          const t = new THREE.Mesh(new THREE.BoxGeometry(L, 2.2, 0.3), steel);
          t.position.set(0, DECK + 1.1, s * (w / 2 - 0.2)); t.castShadow = true; g.add(t);
        }
        this.group.add(g); parts.push(g);
        pierAt(mid[0], mid[1], Math.max(2, w * 0.45));
      } else {
        for (const h of [d.a, d.b]) {
          const L = Math.hypot(mid[0] - h[0], mid[1] - h[1]), th = Math.atan2(mid[0] - h[0], mid[1] - h[1]);
          const g = new THREE.Group(); g.position.set(h[1], y0 + DECK, -h[0]); g.rotation.y = th;
          const lift = new THREE.Group(); g.add(lift);
          const box = new THREE.Mesh(new THREE.BoxGeometry(L - 0.15, DECK, w), steel);
          box.position.set(L / 2, -DECK / 2, 0); box.castShadow = box.receiveShadow = true; lift.add(box);
          this.group.add(g); parts.push(lift);
          // the bascule pier the leaf hinges on
          const p = new THREE.Mesh(new THREE.BoxGeometry(6, y0 + 4, w + 3), pier);
          p.position.set(h[1], (y0 - 4) / 2, -h[0]); p.rotation.y = th; p.castShadow = p.receiveShadow = true; this.group.add(p);
        }
      }
      this.moving.push({ i, swing: d.kind === 'swing', parts });
    });
  }

  /** The leaves and spans as far open as the tenders have them. */
  update(bridges: BridgeSim[]) {
    for (const { i, swing, parts } of this.moving) {
      const p = bridges[i]?.p ?? 0;
      if (swing) parts[0].rotation.y = parts[0].userData.th + p * Math.PI / 2;
      else for (const l of parts) l.rotation.z = p * 80 * Math.PI / 180;
    }
  }
}
