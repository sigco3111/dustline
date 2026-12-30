import * as THREE from 'three';
import { MAP, TEAMS, CAPTURE_POINTS, RNG_SEED } from '../config.js';
import {
  setShadows, tint, fitTo, sandbagWall, rubblePile, barbedWire, debrisScatter,
  decorateFacade, buildSkyline, buildStreetProps, mergeByMaterial,
} from './props.js';

const P = 'assets/pf2';
const BUILDING_FILES = {
  cairo: `${P}/cairo-red-brick-and-sand-stucco-urban-apartment-block/cairo-red-brick-and-sand-stucco-urban-apartment-block.glb`,
  party: `${P}/party-wall-apartment-block/party-wall-apartment-block.glb`,
  mumbai: `${P}/mumbai-bazaar-shops-with-flats-above/mumbai-bazaar-shops-with-flats-above.glb`,
  sp: `${P}/s-o-paulo-shops-with-flats-above/s-o-paulo-shops-with-flats-above.glb`,
  providencia: `${P}/providencia-mid-rise-office-block/providencia-mid-rise-office-block.glb`,
  dmgwall: `${P}/battle-damaged-wall-module/battle-damaged-wall-module.glb`,
  sedan: `${P}/boxy-sedan-70s/boxy-sedan-70s.glb`,
  van: `${P}/delivery-van/delivery-van.glb`,
  taxi: `${P}/city-taxi/city-taxi.glb`,
  tank: 'assets/heavy-tank/heavy_tank00.glb',
};

// City block layout: streets are the painted cross (main road z ±5.5, cross road x -6.5..2)
// Player base west, enemy base east, capture points A (junction), B (north), C (south).
const BUILDINGS = [
  // north-east block
  { key: 'mumbai', x: 11.5, z: -26.0, rot: -Math.PI / 2 - 0.03, sc: 0.82, signs: [['MART', '#c8452f', '#f6efe2'], ['CAFE', '#2f4f6e', '#f2ead8']] },
  { key: 'cairo', x: 25.0, z: -18.5, rot: -Math.PI / 2 + 0.04, sc: 0.72, signs: [['PHARMACY', '#3f7a4a', '#f7f1e0']] },
  { key: 'providencia', x: 38.0, z: -33.0, rot: -Math.PI / 2 + 0.1, sc: 0.72 },
  { key: 'sp', x: 14.0, z: -44.0, rot: -Math.PI / 2 - 0.02, sc: 0.84, signs: [['ALMACEN', '#7a3d2a', '#f4ecdc']] },
  // north-west block
  { key: 'sp', x: -19.0, z: -23.0, rot: Math.PI / 2 + 0.03, sc: 0.84, signs: [['CAFE', '#2f4f6e', '#f2ead8']] },
  { key: 'party', x: -26.0, z: -13.0, rot: Math.PI / 2 + 0.05, sc: 0.72 },
  { key: 'providencia', x: -37.5, z: -33.5, rot: Math.PI / 2 - 0.1, sc: 0.72 },
  { key: 'cairo', x: -42.0, z: -14.0, rot: Math.PI / 2 + 0.02, sc: 0.72 },
  // south-east block
  { key: 'party', x: 13.5, z: 22.0, rot: -Math.PI / 2 + 0.04, sc: 0.72 },
  { key: 'mumbai', x: 29.0, z: 15.5, rot: -Math.PI / 2 - 0.04, sc: 0.82, signs: [['HOTEL', '#2a3b52', '#f0e6d2']] },
  { key: 'providencia', x: 22.0, z: 40.0, rot: -Math.PI / 2 + 0.06, sc: 0.72 },
  { key: 'sp', x: 40.0, z: 28.0, rot: -Math.PI / 2 - 0.05, sc: 0.84 },
  // south-west block
  { key: 'party', x: -24.0, z: 14.0, rot: Math.PI / 2 + 0.05, sc: 0.72 },
  { key: 'cairo', x: -40.0, z: 22.0, rot: Math.PI / 2 - 0.03, sc: 0.72 },
  { key: 'sp', x: -15.0, z: 31.0, rot: Math.PI / 2 + 0.02, sc: 0.84 },
  { key: 'providencia', x: -33.0, z: 41.0, rot: 0.06, sc: 0.72 },
];

// battle damage scattered across the map (GDD §12: damage spread, not one blast site)
const BLASTS = [
  { x: 13.6, z: -2.6, r: 1.0, walls: 3 },
  { x: -22.0, z: 6.0, r: 0.9, walls: 2 },
  { x: 6.0, z: -14.0, r: 0.85, walls: 2 },
];

function localFootprint(obj, scale) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return {
    cx: center.x * scale,
    cz: center.z * scale,
    hx: (size.x * scale) / 2,
    hz: (size.z * scale) / 2,
  };
}

function pushObstacle(ctx, cx, cz, hx, hz, rot, pad = 0.35, sight = true) {
  const rect = { x: cx, z: cz, hx: hx + pad, hz: hz + pad, rot };
  ctx.obstacles.push(rect);
  if (sight) ctx.sightBlockers.push(rect);
}

export async function buildCity(ctx) {
  const { scene, rnd } = ctx;

  /* ---------------- buildings ---------------- */
  const cache = new Map();
  const loadModel = async (key) => {
    if (!cache.has(key)) cache.set(key, await ctx.loadGLTF(BUILDING_FILES[key]));
    return cache.get(key);
  };

  // each building draws from its own sub-stream: the map must not depend on the order in
  // which the GLB loads resolve, or two loads of the same seed get different cities
  for (const [bi, b] of BUILDINGS.entries()) {
    rnd.reseed((RNG_SEED ^ Math.imul(bi + 1, 0x9e3779b9)) >>> 0);
    const gltf = await loadModel(b.key);
    const o = gltf.scene.clone(true);
    o.traverse((n) => {
      if (n.isMesh && n.material) n.material = n.material.clone();
    });
    const fp = localFootprint(o, b.sc);
    o.scale.setScalar(b.sc);
    o.position.set(b.x, 0, b.z);
    o.rotation.y = b.rot;
    ctx.staticBatch.addObject(o);

    // world-space footprint centre after rotation
    const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
    const wcx = b.x + fp.cx * cos + fp.cz * sin;
    const wcz = b.z - fp.cx * sin + fp.cz * cos;
    pushObstacle(ctx, wcx, wcz, fp.hx, fp.hz, b.rot);
    ctx.buildings.push({ x: wcx, z: wcz, hx: fp.hx, hz: fp.hz, rot: b.rot, key: b.key });

    if (b.signs) decorateFacade(ctx, o, b.signs);
    rubblePile(ctx, b.x + rnd.range(-5, 5), b.z + rnd.range(-5, 5), 3.2, 26, 0x877f72);
  }

  /* ---------------- battle-damaged wall modules + blast sites ---------------- */
  const dmg = await loadModel('dmgwall');
  for (const [xi, blast] of BLASTS.entries()) {
    rnd.reseed((RNG_SEED ^ Math.imul(xi + 1, 0x85ebca6b)) >>> 0);
    for (let i = 0; i < blast.walls; i++) {
      const o = dmg.scene.clone(true);
      o.traverse((n) => {
        if (n.isMesh && n.material) {
          n.material = n.material.clone();
          if (n.material.color) n.material.color.multiplyScalar(0.66);
          n.material.roughness = 1.0;
        }
      });
      const ang = rnd() * Math.PI * 2;
      const rad = 2.2 + i * 2.4;
      o.position.set(blast.x + Math.cos(ang) * rad, 0, blast.z + Math.sin(ang) * rad);
      o.rotation.y = rnd() * Math.PI;
      o.scale.setScalar(rnd.range(1.4, 2.1));
      ctx.staticBatch.addObject(o, 0.7);
      const fp = localFootprint(o, 1);
      pushObstacle(ctx, o.position.x, o.position.z, fp.hx, fp.hz, o.rotation.y, 0.2);
    }
    rubblePile(ctx, blast.x + 1.2, blast.z + 0.8, 3.6, 60, 0x6f685c);
    rubblePile(ctx, blast.x - 2.0, blast.z - 1.2, 2.6, 36, 0x635c51);
    ctx.effects.smokeColumn(blast.x, blast.z, { h: 30, base: 1.4, dx: 8, dz: 4.0, n: 13, r0: 1.8, r1: 6.4, per: 6, op: 0.78 });
  }

  /* ---------------- ruined building (code-built, walkable interior) ---------------- */
  buildRuin(ctx, 9.0, -11.0, 0.05);

  /* ---------------- trench line across the junction ---------------- */
  {
    const trenchX = 7.6, z0 = -7, z1 = 7;
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a2f24, roughness: 1 });
    const pit = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.7, z1 - z0), dark);
    pit.position.set(trenchX, -0.86, 0);
    pit.receiveShadow = true;
    scene.add(pit);
    // parapet faces east (towards the enemy base) so the west side, where the player starts, is the defended side
    sandbagWall(ctx, trenchX + 1.25, 0, z1 - z0, false, 7, -0.62);
    sandbagWall(ctx, trenchX - 0.15, 0, (z1 - z0) * 0.72, false, 3, -0.3);
    barbedWire(ctx, trenchX + 2.6, -6.5, trenchX + 2.6, -1.6, 4);
    barbedWire(ctx, trenchX + 2.6, 1.6, trenchX + 2.6, 6.5, 4);
  }

  /* ---------------- abandoned vehicles in the street ---------------- */
  const placeVehicle = (gltf, x, z, rot, dark = 0.85) => {
    const o = gltf.scene.clone(true);
    o.position.set(x, 0, z);
    o.rotation.y = rot;
    o.traverse((n) => {
      if (n.isMesh && n.material) {
        n.material = n.material.clone();
        if (n.material.color) n.material.color.multiplyScalar(dark);
        n.material.roughness = Math.min(1, (n.material.roughness ?? 0.8) + 0.15);
      }
    });
    ctx.staticBatch.addObject(o, dark);
    const fp = localFootprint(o, 1);
    pushObstacle(ctx, x, z, fp.hx, fp.hz, rot, 0.25, false);
    ctx.cover.push({ x, z, dirX: Math.abs(Math.cos(rot)) > 0.5, len: fp.hx * 2, level: 2, vehicle: true });
    return o;
  };
  placeVehicle(await loadModel('sedan'), 1.9, 8.6, 0.16, 0.78);
  placeVehicle(await loadModel('van'), -3.4, -9.5, Math.PI / 2 + 0.08, 0.9);
  placeVehicle(await loadModel('taxi'), -6.2, 12.6, 0.42, 0.8);
  placeVehicle(await loadModel('van'), 4.2, -20.0, Math.PI / 2 - 0.1, 0.82);
  placeVehicle(await loadModel('taxi'), 18.0, 6.4, 0.05, 0.85);

  /* ---------------- player / enemy HQs ---------------- */
  buildHQ(ctx, TEAMS.player, -40, 0);
  buildHQ(ctx, TEAMS.enemy, 40, 0);

  /* ---------------- capture point cover ---------------- */
  for (const cp of CAPTURE_POINTS) buildCapturePoint(ctx, cp);

  /* ---------------- scenery ---------------- */
  debrisScatter(ctx, 220, 30);
  buildSkyline(ctx);
  buildStreetProps(ctx);

  // atmosphere: distant smoke columns + a burning truck
  for (const [bx, bz, h] of [[-36, -30, 34], [30, -32, 30], [4, -38, 26], [44, 22, 24], [-44, 28, 22]]) {
    ctx.effects.smokeColumn(bx, bz, { h, base: 2, dx: h * 0.22, dz: h * 0.12, n: 10, r0: 2.4, r1: 7.0, per: 5, op: 0.42 });
  }
  ctx.effects.smokeColumn(13.5, 3.4, { h: 13, base: 1.0, dx: 3.0, dz: 1.4, n: 7, r0: 1.1, r1: 3.0, per: 5, op: 0.7 });
  ctx.effects.firePuffs(13.5, 0.8, 3.4, 5, 1.4);

  return { buildings: ctx.buildings, obstacles: ctx.obstacles, cover: ctx.cover };
}

/* ---------------- ruined building ---------------- */
function buildRuin(ctx, cx, cz, rot) {
  const { rnd } = ctx;
  const W = 9, D = 8, FH = 3.2, T = 0.36;
  const concrete = ctx.materials.concrete;
  const concreteDark = ctx.materials.concreteDark;
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  g.rotation.y = rot;
  ctx.scene.add(g);

  const bucket = ctx.buckets.ruin;

  function wall(len, height, openings, axis, offset, mat, broken = 0) {
    const segs = [];
    const segH = height;
    const ops = openings.slice().sort((a, b) => a.c - b.c);
    let cursor = -len / 2;
    const parts = [];
    for (const o of ops) {
      const oStart = o.c - o.w / 2, oEnd = o.c + o.w / 2;
      if (oStart > cursor) parts.push({ x0: cursor, x1: oStart, y0: 0, y1: segH });
      if (o.y0 > 0) parts.push({ x0: oStart, x1: oEnd, y0: 0, y1: o.y0 });
      if (o.y1 < segH) parts.push({ x0: oStart, x1: oEnd, y0: o.y1, y1: segH });
      cursor = oEnd;
    }
    if (cursor < len / 2) parts.push({ x0: cursor, x1: len / 2, y0: 0, y1: segH });
    for (const pt of parts) {
      if (broken > 0 && rnd() < broken) continue;
      const w = pt.x1 - pt.x0, h = pt.y1 - pt.y0;
      if (w <= 0.01 || h <= 0.01) continue;
      const geo = new THREE.BoxGeometry(axis === 'x' ? w : T, h, axis === 'x' ? T : w);
      const lx = axis === 'x' ? (pt.x0 + pt.x1) / 2 : offset;
      const lz = axis === 'x' ? offset : (pt.x0 + pt.x1) / 2;
      // rotate local offset into world
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const wx = cx + lx * cos + lz * sin;
      const wz = cz - lx * sin + lz * cos;
      geo.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(wx, (pt.y0 + pt.y1) / 2, wz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)),
        new THREE.Vector3(1, 1, 1),
      ));
      bucket.add(geo);
      geo.dispose();
      // walls with openings below 1m are still obstacles
      if (pt.y0 < 0.9) {
        pushObstacle(ctx, wx, wz, axis === 'x' ? w / 2 : T / 2, axis === 'x' ? T / 2 : w / 2, rot, 0.15);
      }
    }
  }
  const win = (c, w = 1.5, y0 = 1.0, y1 = 2.5) => ({ c, w, y0, y1 });

  wall(W, FH * 2, [win(-2.6), win(0), win(2.6), win(-2.6, 1.5, 4.2, 5.7), win(0.4, 1.5, 4.2, 5.7)], 'x', -D / 2, concrete, 0.15);
  wall(D, FH * 2, [win(-2.2), win(0.6), win(-2.2, 1.5, 4.2, 5.7)], 'z', -W / 2, concrete, 0.35);
  wall(D * 0.55, FH, [win(0)], 'z', W / 2, concreteDark, 0.25);

  // front stub
  {
    const geo = new THREE.BoxGeometry(2.6, 1.9, T);
    const lx = -W / 2 + 1.6, lz = D / 2;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    geo.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(cx + lx * cos + lz * sin, 0.95, cz - lx * sin + lz * cos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0.02)),
      new THREE.Vector3(1, 1, 1),
    ));
    bucket.add(geo);
    geo.dispose();
  }
  // second floor slab fragment + hanging chunk + roof fragment
  const addRot = (geo, lx, ly, lz) => {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    geo.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(cx + lx * cos + lz * sin, ly, cz - lx * sin + lz * cos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)),
      new THREE.Vector3(1, 1, 1),
    ));
    bucket.add(geo);
    geo.dispose();
  };
  addRot(new THREE.BoxGeometry(W * 0.62, 0.32, D * 0.9), -W * 0.18, FH, 0.2);
  addRot(new THREE.BoxGeometry(2.2, 0.32, 2.4), W * 0.22, FH - 0.1, -1.4);
  addRot(new THREE.BoxGeometry(W * 0.4, 0.3, D * 0.45), -W * 0.28, FH * 2 + 0.1, -D * 0.28);

  // exposed rebar
  for (let i = 0; i < 14; i++) {
    const geo = new THREE.CylinderGeometry(0.035, 0.035, rnd.range(0.8, 2.2), 4);
    geo.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(cx + rnd.range(-W / 2, W / 2), rnd.range(0.4, FH * 2), cz + rnd.range(-D / 2, D / 2)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd.range(-1.2, 1.2), rnd() * 3, rnd.range(-1.2, 1.2))),
      new THREE.Vector3(1, 1, 1),
    ));
    ctx.buckets.rebar.add(geo);
    geo.dispose();
  }

  rubblePile(ctx, cx + 2, cz + 4, 5.5, 110, 0x8a8276);
  rubblePile(ctx, cx - 3, cz + 3, 3.6, 60, 0x82796c);
  rubblePile(ctx, cx + 5, cz + 1, 3, 50, 0x7b7367);
  ctx.effects.smokeColumn(cx, cz, { h: 20, base: 1.6, dx: 4.2, dz: 2.2, n: 9, r0: 1.7, r1: 4.4, per: 5, op: 0.5 });
}

/* ---------------- forward operating base / HQ ---------------- */
function buildHQ(ctx, team, x, z) {
  const facing = team.id === 'player' ? 1 : -1; // faces the map centre
  const { buckets, materials } = ctx;

  // bunker block
  buckets.sandbox.addBox(7.0, 2.6, 5.0, x, 1.3, z);
  buckets.sandbox.addBox(7.4, 0.4, 5.4, x, 2.75, z);
  pushObstacle(ctx, x, z, 3.5, 2.5, 0, 0.4);

  // sandbag apron facing the enemy
  sandbagWall(ctx, x + facing * 6.0, z, 12, false, 4, 0);
  sandbagWall(ctx, x, z - 5.2, 9, true, 3, 0);
  sandbagWall(ctx, x, z + 5.2, 9, true, 3, 0);

  // antenna mast + dish
  const mast = new THREE.CylinderGeometry(0.06, 0.09, 7.0, 6);
  mast.applyMatrix4(new THREE.Matrix4().makeTranslation(x - 1.6, 3.5, z + 1.2));
  buckets.metal.add(mast);
  mast.dispose();
  const dish = new THREE.SphereGeometry(0.62, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  dish.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x - 1.6, 6.6, z + 1.2),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI * 0.55, facing * 0.6, 0)),
    new THREE.Vector3(1, 1, 1),
  ));
  buckets.metal.add(dish);
  dish.dispose();

  // fuel drums + crates behind the bunker
  for (let i = 0; i < 5; i++) {
    const geo = new THREE.CylinderGeometry(0.31, 0.31, 0.88, 10);
    geo.applyMatrix4(new THREE.Matrix4().makeTranslation(
      x - facing * 5.0 + ctx.rnd.range(-1.6, 1.6), 0.44, z + ctx.rnd.range(-2.6, 2.6),
    ));
    buckets.drum.add(geo);
    geo.dispose();
  }
  for (let i = 0; i < 4; i++) {
    const w = ctx.rnd.range(0.7, 1.1), h = ctx.rnd.range(0.5, 0.9);
    buckets.crate.addBox(w, h, w, x - facing * 6.4 + ctx.rnd.range(-1.2, 1.2), h / 2, z + ctx.rnd.range(-2.4, 2.4), ctx.rnd() * 3);
  }

  // flag pole (team colour) — visual anchor for the HQ
  const pole = new THREE.CylinderGeometry(0.07, 0.07, 8.0, 6);
  pole.applyMatrix4(new THREE.Matrix4().makeTranslation(x + facing * 2.4, 4.0, z - 3.4));
  buckets.metal.add(pole);
  pole.dispose();
  const flag = new THREE.PlaneGeometry(2.4, 1.4, 6, 3);
  flag.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x + facing * 3.65, 7.1, z - 3.4),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, facing > 0 ? 0 : Math.PI, 0)),
    new THREE.Vector3(1, 1, 1),
  ));
  const flagMesh = new THREE.Mesh(flag, new THREE.MeshStandardMaterial({
    color: team.color, roughness: 0.9, side: THREE.DoubleSide,
  }));
  flagMesh.castShadow = true;
  ctx.scene.add(flagMesh);

  ctx.hqs.push({ team: team.id, x, z, hp: 2000, maxHp: 2000 });
}

/* ---------------- capture point ---------------- */
function buildCapturePoint(ctx, cp) {
  const { rnd } = ctx;
  // cover ring with 4 gaps so it is contestable from every side
  const R = cp.radius * 0.62;
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2 + 0.12;
    const ax = cp.x + Math.cos(a0) * R, az = cp.z + Math.sin(a0) * R;
    const dirX = Math.abs(Math.cos(a0)) > 0.5;
    sandbagWall(ctx, ax, az, 3.2, dirX, 3, 0);
  }
  // crates + drums as extra hard cover
  ctx.buckets.crate.addBox(1.0, 0.9, 0.8, cp.x + 2.4, 0.45, cp.z - 1.8, rnd() * 3);
  ctx.buckets.crate.addBox(0.9, 0.7, 0.9, cp.x - 2.6, 0.35, cp.z + 1.9, rnd() * 3);

  // ground ring decal
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(232,222,196,0.5)';
  g.lineWidth = 14;
  g.setLineDash([46, 34]);
  g.beginPath(); g.arc(256, 256, 226, 0, Math.PI * 2); g.stroke();
  g.setLineDash([]);
  g.lineWidth = 8;
  g.beginPath(); g.arc(256, 256, 168, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(232,222,196,0.75)';
  g.font = 'bold 150px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(cp.name, 256, 262);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(cp.radius * 2, cp.radius * 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.75, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(cp.x, 0.05, cp.z);
  ring.renderOrder = 1;
  ctx.scene.add(ring);
}
