import { MAP } from '../config.js';

const SQRT2 = Math.SQRT2;

class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(node) {
    const a = this.a;
    a.push(node);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

// Grid A* over a 100x100 m map with rotated-rect obstacles
export class NavGrid {
  constructor({ size = MAP.size, cell = 0.5 } = {}) {
    this.size = size;
    this.half = size / 2;
    this.cell = cell;
    this.w = Math.ceil(size / cell);
    this.h = this.w;
    this.blocked = new Uint8Array(this.w * this.h);
    this.rects = [];
    this.version = 0;
  }

  addObstacle(rect) {
    this.rects.push(rect);
  }

  build() {
    this.blocked.fill(0);
    for (const r of this.rects) this.rasterize(r);
    this.version++;
  }

  rasterize(r) {
    const cos = Math.cos(-r.rot), sin = Math.sin(-r.rot);
    const ext = Math.hypot(r.hx, r.hz);
    const x0 = this.worldToCellX(r.x - ext);
    const x1 = this.worldToCellX(r.x + ext);
    const z0 = this.worldToCellZ(r.z - ext);
    const z1 = this.worldToCellZ(r.z + ext);
    for (let cz = Math.max(0, z0); cz <= Math.min(this.h - 1, z1); cz++) {
      for (let cx = Math.max(0, x0); cx <= Math.min(this.w - 1, x1); cx++) {
        const p = this.cellCenter(cx, cz);
        const dx = p.x - r.x, dz = p.z - r.z;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= r.hx && Math.abs(lz) <= r.hz) {
          this.blocked[cz * this.w + cx] = 1;
        }
      }
    }
  }

  worldToCellX(x) { return Math.floor((x + this.half) / this.cell); }
  worldToCellZ(z) { return Math.floor((z + this.half) / this.cell); }
  cellCenter(cx, cz) {
    return { x: cx * this.cell - this.half + this.cell / 2, z: cz * this.cell - this.half + this.cell / 2 };
  }

  idx(cx, cz) { return cz * this.w + cx; }

  inBounds(cx, cz) { return cx >= 0 && cz >= 0 && cx < this.w && cz < this.h; }

  isWalkableCell(cx, cz) {
    if (!this.inBounds(cx, cz)) return false;
    return this.blocked[this.idx(cx, cz)] === 0;
  }

  isWalkable(x, z) {
    return this.isWalkableCell(this.worldToCellX(x), this.worldToCellZ(z));
  }

  nearestWalkable(x, z, maxRadius = 6) {
    if (this.isWalkable(x, z)) return { x, z };
    const cx0 = this.worldToCellX(x), cz0 = this.worldToCellZ(z);
    const maxR = Math.ceil(maxRadius / this.cell);
    for (let r = 1; r <= maxR; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const cx = cx0 + dx, cz = cz0 + dz;
          if (this.isWalkableCell(cx, cz)) {
            const p = this.cellCenter(cx, cz);
            return p;
          }
        }
      }
    }
    return null;
  }

  // true when a straight line stays on walkable cells
  lineWalkable(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(2, Math.ceil(dist / (this.cell * 0.75)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (!this.isWalkable(x0 + dx * t, z0 + dz * t)) return false;
    }
    return true;
  }

  findPath(sx, sz, tx, tz, { maxNodes = 20000 } = {}) {
    const start = this.nearestWalkable(sx, sz, 4);
    const goal = this.nearestWalkable(tx, tz, 6);
    if (!start || !goal) return null;

    const scx = this.worldToCellX(start.x), scz = this.worldToCellZ(start.z);
    const gcx = this.worldToCellX(goal.x), gcz = this.worldToCellZ(goal.z);
    if (scx === gcx && scz === gcz) return [{ x: goal.x, z: goal.z }];

    const W = this.w, H = this.h;
    const gScore = new Float32Array(W * H).fill(Infinity);
    const cameFrom = new Int32Array(W * H).fill(-1);
    const closed = new Uint8Array(W * H);
    const heap = new MinHeap();
    const startIdx = scz * W + scx;
    const goalIdx = gcz * W + gcx;
    gScore[startIdx] = 0;
    const hDist = (cx, cz) => {
      const dx = Math.abs(cx - gcx), dz = Math.abs(cz - gcz);
      return (dx + dz) + (SQRT2 - 2) * Math.min(dx, dz);
    };
    heap.push({ idx: startIdx, cx: scx, cz: scz, f: hDist(scx, scz) });

    let expanded = 0;
    let found = false;
    while (heap.size && expanded < maxNodes) {
      const node = heap.pop();
      if (node.idx === goalIdx) { found = true; break; }
      if (closed[node.idx]) continue;
      closed[node.idx] = 1;
      expanded++;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = node.cx + dx, nz = node.cz + dz;
          if (!this.isWalkableCell(nx, nz)) continue;
          // no corner cutting through diagonal gaps
          if (dx && dz && (!this.isWalkableCell(node.cx + dx, node.cz) || !this.isWalkableCell(node.cx, node.cz + dz))) continue;
          const nIdx = nz * W + nx;
          if (closed[nIdx]) continue;
          const step = (dx && dz) ? SQRT2 : 1;
          const tentative = gScore[node.idx] + step;
          if (tentative < gScore[nIdx]) {
            gScore[nIdx] = tentative;
            cameFrom[nIdx] = node.idx;
            heap.push({ idx: nIdx, cx: nx, cz: nz, f: tentative + hDist(nx, nz) });
          }
        }
      }
    }
    if (!found) return null;

    // reconstruct
    const cells = [];
    let cur = goalIdx;
    while (cur !== -1) {
      cells.push(cur);
      if (cur === startIdx) break;
      cur = cameFrom[cur];
    }
    cells.reverse();
    const pts = cells.map((idx) => {
      const cx = idx % W, cz = (idx - cx) / W;
      return this.cellCenter(cx, cz);
    });
    pts[pts.length - 1] = { x: goal.x, z: goal.z };

    // string-pull smoothing
    const out = [];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      for (; j > i + 1; j--) {
        if (this.lineWalkable(pts[i].x, pts[i].z, pts[j].x, pts[j].z)) break;
      }
      out.push(pts[j]);
      i = j;
    }
    if (!out.length) out.push(pts[pts.length - 1]);
    return out;
  }
}
