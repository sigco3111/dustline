import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ---------- shared helpers ---------- */

export function setShadows(o, cast = true, receive = true) {
  o.traverse((c) => {
    if (c.isMesh) { c.castShadow = cast; c.receiveShadow = receive; }
  });
}

export function tint(obj, color) {
  const col = new THREE.Color(color);
  obj.traverse((c) => {
    if (!c.isMesh || !c.material) return;
    const apply = (m) => {
      const n = m.clone();
      if (n.color) n.color.multiply(col);
      return n;
    };
    c.material = Array.isArray(c.material) ? c.material.map(apply) : apply(c.material);
  });
}

export function fitTo(obj, targetLen) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  obj.scale.multiplyScalar(targetLen / Math.max(size.x, size.z));
  const b2 = new THREE.Box3().setFromObject(obj);
  obj.position.y -= b2.min.y;
  return obj;
}

// All static geometry (buildings, abandoned vehicles, props, ruin, sandbag cores) is merged
// into ONE vertex-coloured mesh: the whole district costs a single draw call (+1 shadow pass).
export class StaticBatch {
  constructor() {
    this.geos = [];
    this.verts = 0;
  }
  bucket(color) {
    return new StaticBucket(this, color);
  }
  push(geo, matrix, colorOverride = null) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    for (const key of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'color'].includes(key)) g.deleteAttribute(key);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    if (colorOverride) {
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        arr[i * 3] = colorOverride.r;
        arr[i * 3 + 1] = colorOverride.g;
        arr[i * 3 + 2] = colorOverride.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    } else if (!g.attributes.color) {
      const arr = new Float32Array(n * 3).fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    this.verts += n;
    this.geos.push(g);
  }
  // bake a loaded model (already positioned) into the batch
  addObject(obj, mult = null) {
    obj.updateMatrixWorld(true);
    const meshes = [];
    obj.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) meshes.push(o); });
    for (const m of meshes) {
      const geo = m.geometry.clone();
      if (mult && geo.attributes.color) {
        const c = geo.attributes.color;
        for (let i = 0; i < c.count; i++) {
          c.setXYZ(i, c.getX(i) * mult, c.getY(i) * mult, c.getZ(i) * mult);
        }
      }
      this.push(geo, m.matrixWorld, null);
      geo.dispose();
    }
  }
  build(scene, name = 'static-batch') {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos, false);
    this.geos.forEach((g) => g.dispose());
    this.geos = [];
    if (!merged) return null;
    merged.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = name;
    scene.add(mesh);
    return mesh;
  }
}

export class StaticBucket {
  constructor(batch, color) {
    this.batch = batch;
    this.color = new THREE.Color(color);
  }
  add(geo, matrix) {
    this.batch.push(geo, matrix, this.color);
  }
  addBox(w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1),
    );
    g.applyMatrix4(m);
    this.add(g);
    g.dispose();
  }
}

// Merge every mesh of a loaded model that shares a material into one mesh per material.
// Keeps textures/UVs and collapses e.g. a 14-mesh vehicle into 1 draw call.
export function mergeByMaterial(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh) meshes.push(o);
  });
  for (const o of meshes) {
    if (Array.isArray(o.material)) continue;
    let arr = groups.get(o.material);
    if (!arr) { arr = []; groups.set(o.material, arr); }
    arr.push(o);
  }
  const created = [];
  for (const [mat, list] of groups) {
    if (list.length < 2) continue;
    const geos = [];
    for (const o of list) {
      const g = o.geometry.clone();
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      g.applyMatrix4(m);
      geos.push(g);
    }
    // attributes must match across the merged set
    const keys = geos.map((g) => Object.keys(g.attributes).sort().join(','));
    if (new Set(keys).size !== 1) {
      geos.forEach((g) => g.dispose());
      continue;
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    for (const o of list) o.parent.remove(o);
    created.push(mesh);
  }
  for (const mesh of created) root.add(mesh);
  return root;
}

// Global sandbag / rubble instancing: one InstancedMesh for the whole map
export function finalizeInstancedProps(ctx) {
  const { scene } = ctx;
  const sb = ctx.sandbagList;
  if (sb.length) {
    const inst = new THREE.InstancedMesh(ctx.sandbagAssets.geo, ctx.sandbagAssets.mat, sb.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const c = new THREE.Color();
    sb.forEach((item, i) => {
      inst.setMatrixAt(i, item.m);
      c.copy(item.c);
      inst.setColorAt(i, c);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.name = 'sandbags';
    scene.add(inst);
    ctx.stats.sandbagInstances = sb.length;
  }
  const rb = ctx.rubbleList;
  if (rb.length) {
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ctx.rubbleMat, rb.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const c = new THREE.Color();
    rb.forEach((item, i) => {
      inst.setMatrixAt(i, item.m);
      c.copy(item.c);
      inst.setColorAt(i, c);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.name = 'rubble';
    scene.add(inst);
    ctx.stats.rubbleInstances = rb.length;
  }
}

/* ---------- textures ---------- *//* ---------- textures ---------- */

export function makeBurlapTexture(rnd) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#b4a077';
  g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 1400; i++) {
    const v = 120 + rnd() * 80 | 0;
    g.fillStyle = `rgba(${v},${v - 10},${v - 30},${rnd() * 0.5})`;
    g.fillRect(rnd() * 64, rnd() * 64, 1.5, 1.5);
  }
  g.strokeStyle = 'rgba(96,80,54,0.55)';
  g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(0, 32); g.lineTo(64, 32); g.stroke();
  for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(i * 7 + 3, 29); g.lineTo(i * 7 + 5, 35); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grd.addColorStop(0, 'rgba(0,0,0,0.5)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.2)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function signTexture(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, 100, 512, 28);
  g.fillStyle = fg;
  g.font = 'bold 62px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- sandbags ---------- */

export function createSandbagAssets(rnd) {
  const geo = new THREE.SphereGeometry(0.5, 12, 8);
  geo.scale(0.62, 0.30, 0.40);
  const mat = new THREE.MeshStandardMaterial({ map: makeBurlapTexture(rnd), roughness: 0.98 });
  return { geo, mat };
}

// dirX true => wall runs along x, false => along z
export function sandbagWall(ctx, cx, cz, len, dirX, rows = 3, y0 = 0) {
  const { rnd } = ctx;
  const per = Math.ceil(len / 0.40);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 0.17 + rnd.range(-0.015, 0.015);
    for (let k = 0; k < per; k++) {
      if (rnd() < 0.06) continue;
      const t = k * 0.40 - len / 2 + off + rnd.range(-0.018, 0.018);
      const sag = Math.sin(k * 1.7 + r) * 0.02;
      const lean = r * 0.035;
      const px = dirX ? cx + t : cx + rnd.range(-0.04, 0.04) + (r % 2 ? 0.05 : -0.05) - lean;
      const pz = dirX ? cz + rnd.range(-0.04, 0.04) + (r % 2 ? 0.05 : -0.05) - lean : cz + t;
      const v = new THREE.Vector3(px, y0 + 0.12 + r * 0.24 + sag + rnd.range(-0.01, 0.01), pz);
      const qt = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        rnd.range(-0.3, 0.3),
        (dirX ? 0 : Math.PI / 2) + rnd.range(-0.35, 0.35),
        rnd.range(-0.3, 0.3),
      ));
      const mm = new THREE.Matrix4().compose(
        v, qt,
        new THREE.Vector3(rnd.range(0.92, 1.08), rnd.range(0.9, 1.15), rnd.range(0.92, 1.08)),
      );
      c.setHSL(0.1 + rnd() * 0.03, 0.14 + rnd() * 0.12, 0.44 + rnd() * 0.18);
      ctx.sandbagList.push({ m: mm, c: c.clone() });
    }
  }
  // dark core so gaps between bags read as shadow, not sky
  const coreH = rows * 0.24 + 0.08;
  ctx.staticBatch.bucket(0x4a3f30).addBox(dirX ? len : 0.34, coreH, dirX ? 0.34 : len, cx, y0 + coreH / 2 + 0.04, cz);
  // cover entry for the combat layer (M1)
  ctx.cover.push({ x: cx, z: cz, dirX, len, level: 1, rows });
  // obstacle: bags block movement
  ctx.obstacles.push({ x: cx, z: cz, hx: dirX ? len / 2 : 0.28, hz: dirX ? 0.28 : len / 2, rot: 0 });
}

/* ---------- rubble / debris ---------- */

export function rubblePile(ctx, x, z, radius = 3, count = 60, color = 0x9c9484) {
  const { rnd } = ctx;
  const base = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * radius;
    const s = rnd.range(0.13, 0.55) * (1 - r / (radius * 1.6));
    const v = new THREE.Vector3(x + Math.cos(a) * r, s * 0.32 + (1 - r / radius) * 0.3 * rnd(), z + Math.sin(a) * r);
    const qt = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
    const m = new THREE.Matrix4().compose(v, qt, new THREE.Vector3(s, s * rnd.range(0.4, 1), s * rnd.range(0.6, 1.2)));
    ctx.rubbleList.push({ m, c: base.clone().multiplyScalar(rnd.range(0.62, 1.1)) });
  }
}

export function barbedWire(ctx, x0, z0, x1, z1, posts = 5) {
  const pts = [];
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  const ang = Math.atan2(dz, dx);
  for (let p = 0; p <= posts; p++) {
    const t = p / posts;
    ctx.buckets.metal.addBox(0.09, 1.15, 0.09, x0 + dx * t, 0.58, z0 + dz * t);
  }
  for (let lane = 0; lane < 3; lane++) {
    const y = 0.4 + lane * 0.28;
    const n = Math.max(20, Math.floor(len * 16));
    for (let i = 0; i < n; i++) {
      const t = i / n, t2 = (i + 1) / n;
      const s = Math.sin(t * len * 14) * 0.08, s2 = Math.sin(t2 * len * 14) * 0.08;
      pts.push(new THREE.Vector3(x0 + dx * t + Math.cos(ang + Math.PI / 2) * s, y + Math.cos(t * len * 30) * 0.05, z0 + dz * t + Math.sin(ang + Math.PI / 2) * s));
      pts.push(new THREE.Vector3(x0 + dx * t2 + Math.cos(ang + Math.PI / 2) * s2, y + Math.cos(t2 * len * 30) * 0.05, z0 + dz * t2 + Math.sin(ang + Math.PI / 2) * s2));
    }
  }
  const l = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: 0x8a8378 }),
  );
  ctx.scene.add(l);
}

export function debrisScatter(ctx, n = 220, spread = 26) {
  const { rnd } = ctx;
  const inst = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.24, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x5f594e, roughness: 1.0, side: THREE.DoubleSide }),
    n,
  );
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    m.compose(
      new THREE.Vector3(rnd.range(-spread, spread), 0.02, rnd.range(-spread, spread)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + rnd.range(-0.2, 0.2), rnd() * 6.28, 0)),
      new THREE.Vector3(rnd.range(0.6, 1.8), rnd.range(0.6, 1.8), 1),
    );
    inst.setMatrixAt(i, m);
  }
  inst.receiveShadow = true;
  ctx.scene.add(inst);
}

/* ---------- facade decoration (merged into global buckets) ---------- */

export function makeFacadeTextures(rnd) {
  const decal = document.createElement('canvas');
  decal.width = decal.height = 256;
  const g = decal.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = rnd.range(20, 236), y = rnd.range(20, 236), r = rnd.range(1.2, 4.2);
    g.fillStyle = `rgba(${20 + rnd() * 20 | 0},${18 + rnd() * 18 | 0},${16 + rnd() * 16 | 0},${0.35 + rnd() * 0.5})`;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = `rgba(210,205,190,${0.15 + rnd() * 0.25})`;
    g.beginPath(); g.arc(x + r * 0.7, y + r * 0.7, r * 0.6, 0, 7); g.fill();
  }
  const scorch = document.createElement('canvas');
  scorch.width = scorch.height = 256;
  const sg = scorch.getContext('2d');
  const grd = sg.createRadialGradient(128, 128, 8, 128, 128, 126);
  grd.addColorStop(0, 'rgba(18,16,14,0.85)');
  grd.addColorStop(0.55, 'rgba(28,25,22,0.55)');
  grd.addColorStop(1, 'rgba(28,25,22,0)');
  sg.fillStyle = grd;
  sg.fillRect(0, 0, 256, 256);
  return {
    decal: new THREE.CanvasTexture(decal),
    scorch: new THREE.CanvasTexture(scorch),
  };
}

export function decorateFacade(ctx, obj, seedSigns = [], opts = {}) {
  const { rnd } = ctx;
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const floors = Math.max(2, Math.round(size.y / 3.1));
  const density = opts.density ?? 1;

  function faceDecor(axis, sign) {
    const start = axis === 'x' ? box.min.z + 1.6 : box.min.x + 1.6;
    const end = axis === 'x' ? box.max.z - 1.6 : box.max.x - 1.6;
    const facePos = axis === 'x' ? (sign > 0 ? box.max.x : box.min.x) : (sign > 0 ? box.max.z : box.min.z);
    for (let f = 1; f < floors; f++) {
      const y = f * 3.1;
      if (y > size.y - 1) break;
      for (let t = start; t < end; t += 3.4) {
        if (rnd() < 0.55 * density) continue;
        const w = axis === 'x' ? 0.7 : 1.7;
        const d = axis === 'x' ? 1.7 : 0.7;
        ctx.buckets.slab.addBox(w, 0.1, d,
          axis === 'x' ? facePos + sign * 0.28 : t, y - 0.05,
          axis === 'x' ? t : facePos + sign * 0.28);
        ctx.buckets.rail.addBox(axis === 'x' ? 0.04 : 1.7, 0.55, axis === 'x' ? 1.7 : 0.04,
          axis === 'x' ? facePos + sign * 0.58 : t, y + 0.28,
          axis === 'x' ? t : facePos + sign * 0.58);
        if (rnd() < 0.5) {
          ctx.buckets.ac.addBox(0.34, 0.34, 0.52,
            axis === 'x' ? facePos + sign * 0.2 : t + 0.5, y + 0.22,
            axis === 'x' ? t + 0.5 : facePos + sign * 0.2);
        }
      }
    }
    // grime / scorch decals stay as individual quads (few per face)
    const decalCount = opts.decals ?? 2;
    for (let i = 0; i < decalCount; i++) {
      const g = new THREE.PlaneGeometry(axis === 'x' ? 0.01 : rnd.range(3, 6), rnd.range(3, 6));
      const yy = rnd.range(1.5, Math.min(size.y - 1.5, 12));
      const tt = rnd.range(start, end);
      g.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(axis === 'x' ? facePos + sign * 0.05 : tt, yy, axis === 'x' ? tt : facePos + sign * 0.05),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, axis === 'x' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (sign > 0 ? 0 : Math.PI), 0)),
        new THREE.Vector3(1, 1, 1),
      ));
      ctx.decalGeos.push(g);
    }
    {
      const g = new THREE.PlaneGeometry(axis === 'x' ? 0.01 : rnd.range(4, 7), rnd.range(4, 7));
      const sy = rnd.range(2, Math.min(size.y - 2, 10));
      const st = rnd.range(start + 1, end - 1);
      g.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(axis === 'x' ? facePos + sign * 0.06 : st, sy, axis === 'x' ? st : facePos + sign * 0.06),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, axis === 'x' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (sign > 0 ? 0 : Math.PI), 0)),
        new THREE.Vector3(1, 1, 1),
      ));
      ctx.scorchGeos.push(g);
    }

    seedSigns.forEach((sg, i) => {
      const t = start + 1.2 + i * 4.2;
      if (t > end - 1.5) return;
      const tex = signTexture(sg[0], sg[1], sg[2]);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshBasicMaterial({ map: tex }));
      pl.position.set(axis === 'x' ? facePos + sign * 0.08 : t, 2.9, axis === 'x' ? t : facePos + sign * 0.08);
      pl.rotation.y = axis === 'x' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (sign > 0 ? 0 : Math.PI);
      ctx.scene.add(pl);
    });
  }
  faceDecor('x', 1);
  faceDecor('z', 1);
}

export function finalizeDecals(ctx) {
  const mk = (geos, tex, opacity, name) => {
    if (!geos.length) return null;
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) return null;
    const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity, depthWrite: false,
    }));
    mesh.renderOrder = 1;
    mesh.name = name;
    ctx.scene.add(mesh);
    return mesh;
  };
  mk(ctx.decalGeos, ctx.facadeTex.decal, 0.75, 'facade-decals');
  mk(ctx.scorchGeos, ctx.facadeTex.scorch, 0.6, 'facade-scorch');
}

/* ---------- distant skyline (merged, vertex-coloured) ---------- */

export function buildSkyline(ctx) {
  const { rnd } = ctx;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d3c5ab';
  g.fillRect(0, 0, 256, 256);
  for (let y = 10; y < 250; y += 20) {
    for (let x = 8; x < 250; x += 16) {
      if (rnd() < 0.22) continue;
      const v = 58 + rnd() * 40 | 0;
      g.fillStyle = `rgba(${v},${v - 4},${v - 12},${0.6 + rnd() * 0.3})`;
      g.fillRect(x, y, 8, 11);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;

  const geos = [];
  // only outside the playable 100x100 area (|x| or |z| beyond 56) so blocks never sit in the map
  const spots = [];
  for (let i = 0; i < 34; i++) spots.push([rnd.range(-70, 70), rnd.range(-88, -58)]);
  for (let i = 0; i < 20; i++) spots.push([rnd.range(-70, 70), rnd.range(58, 88)]);
  for (let i = 0; i < 16; i++) spots.push([rnd.range(-88, -60), rnd.range(-56, 56)]);
  for (let i = 0; i < 16; i++) spots.push([rnd.range(60, 88), rnd.range(-56, 56)]);
  for (const [x, z] of spots) {
    const h = rnd.range(7, 19), w = rnd.range(6, 14), d = rnd.range(6, 14);
    const geo = new THREE.BoxGeometry(w, h, d);
    geo.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, h / 2, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 3.14, 0)),
      new THREE.Vector3(1, 1, 1),
    ));
    geos.push(geo);
  }
  const merged = mergeGeometries(geos, false);
  geos.forEach((gg) => gg.dispose());
  const mat = new THREE.MeshStandardMaterial({ map: tex, color: 0xd9cbb0, roughness: 1 });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.name = 'skyline';
  ctx.scene.add(mesh);
}

/* ---------- street props (merged) ---------- */

export function buildStreetProps(ctx) {
  const { rnd } = ctx;
  const drumSpots = [[11.6, 6.6], [12.2, 6.9], [10.9, 7.1], [-4.2, 7.4], [-3.6, 7.8], [4.6, -7.2], [5.2, -7.5], [-11.8, -6.6]];
  drumSpots.forEach(([x, z], i) => {
    const geo = new THREE.CylinderGeometry(0.31, 0.31, 0.88, 10);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0.44, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd.range(-0.05, 0.05), rnd() * 3, rnd.range(-0.05, 0.05))),
      new THREE.Vector3(1, 1, 1),
    );
    geo.applyMatrix4(m);
    (i % 3 === 0 ? ctx.buckets.drumGreen : ctx.buckets.drum).add(geo);
    geo.dispose();
  });
  const crateSpots = [[-10.6, 6.2], [-10.1, 6.6], [3.4, 6.8], [12.8, -6.2]];
  crateSpots.forEach(([x, z]) => {
    const w = rnd.range(0.7, 1.1), h = rnd.range(0.5, 0.8);
    ctx.buckets.crate.addBox(w, h, w * rnd.range(0.8, 1.2), x, h / 2, z, rnd() * 3);
  });
  for (let i = 0; i < 5; i++) {
    const x = -14 + i * 7 + rnd.range(-0.6, 0.6), z = i % 2 ? 9.6 : -9.6;
    ctx.buckets.barrier.addBox(2.0, 0.85, 0.55, x, 0.42, z, rnd.range(-0.25, 0.25));
  }
  // telephone poles + sagging wires
  const poles = [[-6.2, -9.4], [-6.2, 9.4], [16.4, 9.4], [16.4, -9.4]];
  poles.forEach(([x, z]) => {
    const geo = new THREE.CylinderGeometry(0.12, 0.17, 8.6, 7);
    geo.applyMatrix4(new THREE.Matrix4().makeTranslation(x, 4.3, z));
    ctx.buckets.pole.add(geo);
    geo.dispose();
    ctx.buckets.pole.addBox(1.5, 0.09, 0.09, x, 7.6, z);
  });
  const wirePts = [];
  for (let i = 0; i < poles.length; i += 2) {
    const [x0, z0] = poles[i], [x1, z1] = poles[i + 1];
    for (let k = 0; k < 2; k++) {
      const y0 = 7.3 - k * 0.28, off = (k - 0.5) * 0.55;
      for (let j = 0; j < 14; j++) {
        const t = j / 14, t2 = (j + 1) / 14;
        const sag = (tt) => Math.sin(tt * Math.PI) * 0.9;
        wirePts.push(new THREE.Vector3(x0 + (x1 - x0) * t, y0 - sag(t), z0 + (z1 - z0) * t + off));
        wirePts.push(new THREE.Vector3(x0 + (x1 - x0) * t2, y0 - sag(t2), z0 + (z1 - z0) * t2 + off));
      }
    }
  }
  ctx.scene.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(wirePts),
    new THREE.LineBasicMaterial({ color: 0x4c463c }),
  ));
  // dry shrubs
  for (let i = 0; i < 26; i++) {
    const x = rnd.range(-20, 20), z = (rnd() < 0.5 ? 1 : -1) * rnd.range(6.6, 11);
    if (Math.abs(x - 7.6) < 2.6 && Math.abs(z) < 8) continue;
    const s = rnd.range(0.16, 0.36);
    const geo = new THREE.IcosahedronGeometry(s, 0);
    geo.scale(1, rnd.range(0.6, 1.1), 1);
    geo.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, s * 0.6, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 3, 0)),
      new THREE.Vector3(1, 1, 1),
    ));
    ctx.buckets.shrub.add(geo);
    geo.dispose();
  }
}
