import * as THREE from 'three';

// Dashed line from each selected squad to the destination of its current move order.
// A 24-slot pool: enough for a full box-select, one draw call.
const SLOTS = 8;
const SEGS = 24;

export class OrderLines {
  constructor(scene) {
    this.geo = new THREE.BufferGeometry();
    const n = SLOTS * SEGS * 2 * 3;
    this.positions = new Float32Array(n);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.mat = new THREE.LineBasicMaterial({
      color: 0x9dc4ff, transparent: true, opacity: 0.42, depthWrite: false,
    });
    this.lines = new THREE.LineSegments(this.geo, this.mat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 3;
    scene.add(this.lines);
    this.active = 0;
  }

  update(world) {
    let slot = 0;
    const p = this.positions;
    const selected = world.squads.filter((s) => s.selected && s.order && s.order.kind === 'move' && s.alive.length);
    for (const s of selected) {
      if (slot >= SLOTS) break;
      const a = s.center, b = s.order;
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist < 1.5) continue;
      // dashed: SEGS short segments with a gap, laid between squad centre and the order point
      for (let i = 0; i < SEGS; i++) {
        const t0 = i / SEGS, t1 = t0 + 0.55 / SEGS;
        const base = (slot * SEGS + i) * 6;
        p[base + 0] = a.x + (b.x - a.x) * t0; p[base + 1] = 1.2; p[base + 2] = a.z + (b.z - a.z) * t0;
        p[base + 3] = a.x + (b.x - a.x) * t1; p[base + 4] = 1.2; p[base + 5] = a.z + (b.z - a.z) * t1;
      }
      slot++;
    }
    this.active = slot;
    // hide unused slots by collapsing them to a point
    for (let s2 = slot; s2 < SLOTS; s2++) {
      for (let i = 0; i < SEGS; i++) {
        const base = (s2 * SEGS + i) * 6;
        for (let k = 0; k < 6; k++) p[base + k] = 0;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.lines.visible = slot > 0;
  }
}
