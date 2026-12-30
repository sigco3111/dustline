import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { RENDER } from '../config.js';
import { mergeByMaterial } from '../world/props.js';

const UNIFORM = {
  player: 0xa8b57e, // olive
  enemy: 0xcf9f6a,  // desert tan
};
// the Quaternius body materials are very dark; lift them so soldiers read at iso scale
const LIFT = 0.3;

// Which way each model's front points, in its own local space. `yaw` already points along the
// direction of travel (world forward = sin(yaw), cos(yaw)), so a model whose front is +z needs
// no offset and one whose front is -z needs a half turn. Measured in the running build, not
// assumed: Swat.gltf's ankle -> toe bones point +z at rotation 0, and the low-poly stand-in
// below is built with its rifle at +z, so the two LODs agree. heavy_tank00.glb's turret barrel
// reaches -z, so the hull front is -z. One offset for all of them turned every soldier to walk
// backwards, since only the tank is a -z model.
const SOLDIER_MODEL_YAW = 0;
const TANK_MODEL_YAW = Math.PI;

/* ---------- merge the Quaternius SWAT parts + gear into one skinned mesh ---------- */
// Gear (helmet / vest / rifle) is baked into the skinned geometry with weight 1 on the
// matching bone, so a soldier costs exactly one draw call instead of four.
function mergeSkinned(root, tintHex) {
  const skinned = [];
  root.traverse((n) => { if (n.isSkinnedMesh) skinned.push(n); });
  if (!skinned.length) return null;

  root.updateMatrixWorld(true);
  const first = skinned[0];
  const skeleton = first.skeleton;
  const meshWorldInv = new THREE.Matrix4().copy(first.matrixWorld).invert();
  const tint = new THREE.Color(tintHex);

  const geos = [];
  for (const sm of skinned) {
    let g = sm.geometry.clone();
    for (const key of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(key)) g.deleteAttribute(key);
    }
    if (g.index) g = g.toNonIndexed();
    // normalise skin attribute types so every part can merge
    const si = g.attributes.skinIndex;
    const sw = g.attributes.skinWeight;
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(si.array), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(sw.array), 4));
    const mat = Array.isArray(sm.material) ? sm.material[0] : sm.material;
    const base = new THREE.Color(mat && mat.color ? mat.color : 0xffffff).lerp(new THREE.Color(0xffffff), LIFT);
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = base.r * tint.r;
      colors[i * 3 + 1] = base.g * tint.g;
      colors[i * 3 + 2] = base.b * tint.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geos.push(g);
  }

  const gearMat = new THREE.Color(0x3d4230);
  const rifleMat = new THREE.Color(0x24231f);
  const gearSpecs = [
    {
      geo: new THREE.SphereGeometry(0.165, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      bone: /head/i,
      local: new THREE.Matrix4().compose(new THREE.Vector3(0, 0.14, 0.01), new THREE.Quaternion(), new THREE.Vector3(1.05, 1.0, 1.15)),
      color: gearMat,
    },
    {
      geo: new THREE.BoxGeometry(0.42, 0.42, 0.3),
      bone: /spine|chest|torso/i,
      local: new THREE.Matrix4().compose(new THREE.Vector3(0, 0.16, 0.02), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)),
      color: gearMat,
    },
    {
      geo: new THREE.BoxGeometry(0.07, 0.1, 0.95),
      bone: /hand_r|righthand|hand\.r|hand_r/i,
      fallback: /hand/i,
      local: new THREE.Matrix4().compose(new THREE.Vector3(0, 0.02, 0.18), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)),
      color: rifleMat,
    },
  ];

  for (const spec of gearSpecs) {
    let bone = findBone(root, spec.bone);
    if (!bone && spec.fallback) bone = findBone(root, spec.fallback);
    if (!bone) continue;
    const boneIdx = skeleton.bones.indexOf(bone);
    if (boneIdx < 0) continue;
    let g = spec.geo.index ? spec.geo.toNonIndexed() : spec.geo.clone();
    const m = new THREE.Matrix4()
      .multiplyMatrices(meshWorldInv, bone.matrixWorld)
      .multiply(spec.local);
    g.applyMatrix4(m);
    for (const key of Object.keys(g.attributes)) {
      if (!['position', 'normal'].includes(key)) g.deleteAttribute(key);
    }
    const n = g.attributes.position.count;
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      si[i * 4] = boneIdx;
      sw[i * 4] = 1;
      colors[i * 3] = spec.color.r * tint.r;
      colors[i * 3 + 1] = spec.color.g * tint.g;
      colors[i * 3 + 2] = spec.color.b * tint.b;
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geos.push(g);
  }

  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  if (!merged) return null;

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.0,
  });

  const mesh = new THREE.SkinnedMesh(merged, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'soldier-body';
  mesh.frustumCulled = false;
  mesh.bind(skeleton, first.bindMatrix);

  const parent = first.parent;
  for (const sm of skinned) sm.parent.remove(sm);
  parent.add(mesh);
  return mesh;
}

function findBone(root, re) {
  let found = null;
  root.traverse((n) => { if (!found && n.isBone && re.test(n.name)) found = n; });
  return found;
}

/* ---------- low-poly soldier for the mass LOD (merged primitives) ---------- */
function buildLowPolySoldier(tintHex) {
  const parts = [];
  const push = (geo, color, x, y, z, rx = 0, ry = 0, rz = 0) => {
    geo.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1),
    ));
    const c = new THREE.Color(color);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    for (const key of Object.keys(geo.attributes)) {
      if (!['position', 'normal', 'color'].includes(key)) geo.deleteAttribute(key);
    }
    parts.push(geo);
  };
  const uniform = new THREE.Color(tintHex);
  const dark = uniform.clone().multiplyScalar(0.55);
  const skin = new THREE.Color(0xb98d68);

  // legs
  push(new THREE.BoxGeometry(0.17, 0.78, 0.2), dark.getHex(), -0.11, 0.39, 0);
  push(new THREE.BoxGeometry(0.17, 0.78, 0.2), dark.getHex(), 0.11, 0.39, 0);
  // torso + vest
  push(new THREE.BoxGeometry(0.44, 0.6, 0.28), uniform.getHex(), 0, 1.06, 0);
  push(new THREE.BoxGeometry(0.46, 0.36, 0.31), 0x3d4230, 0, 1.1, 0.01);
  // arms
  push(new THREE.BoxGeometry(0.13, 0.5, 0.15), uniform.getHex(), -0.28, 1.06, 0.02);
  push(new THREE.BoxGeometry(0.13, 0.5, 0.15), uniform.getHex(), 0.28, 1.06, 0.02);
  // head + helmet
  push(new THREE.SphereGeometry(0.13, 8, 6), skin.getHex(), 0, 1.5, 0);
  push(new THREE.SphereGeometry(0.165, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), 0x35392b, 0, 1.52, 0.01);
  // rifle
  push(new THREE.BoxGeometry(0.07, 0.1, 0.85), 0x24231f, 0.17, 1.16, 0.32);

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/* ---------- the unit renderer ---------- */
export class UnitView {
  constructor({ scene, world, swatGltf, tankGltf, rnd }) {
    this.scene = scene;
    this.world = world;
    this.rnd = rnd;

    // ---- templates: one per team (tinted) ----
    this.templates = {};
    this.lowGeo = {};
    this.lowMat = {};
    for (const team of ['player', 'enemy']) {
      const root = skeletonClone(swatGltf.scene);
      mergeSkinned(root, UNIFORM[team]);
      root.traverse((n) => {
        if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; }
      });
      this.templates[team] = root;

      const geo = buildLowPolySoldier(UNIFORM[team]);
      this.lowGeo[team] = geo;
      this.lowMat[team] = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    }

    // ---- low LOD: one instanced mesh per team ----
    this.low = {};
    for (const team of ['player', 'enemy']) {
      const count = world.units.filter((u) => u.team === team && !u.type.vehicle).length || 1;
      const inst = new THREE.InstancedMesh(this.lowGeo[team], this.lowMat[team], Math.max(count, 8));
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.count = 0;
      inst.frustumCulled = false;
      scene.add(inst);
      this.low[team] = inst;
    }

    // ---- high LOD pools: fixed slots per team so a slot never swaps model ----
    this.pools = { player: [], enemy: [] };
    const perTeam = Math.max(4, Math.floor(RENDER.maxHighLodUnits / 2));
    for (const team of ['player', 'enemy']) {
      for (let i = 0; i < perTeam; i++) {
        const clone = skeletonClone(this.templates[team]);
        clone.visible = false;
        clone.scale.setScalar(1.12);
        scene.add(clone);
        const mixer = new THREE.AnimationMixer(clone);
        const actions = {};
        for (const clip of swatGltf.animations) actions[clip.name] = mixer.clipAction(clip);
        this.pools[team].push({ team, obj: clone, mixer, actions, current: null, unit: null });
      }
    }

    // ---- tanks ----
    this.tankMeshes = new Map();
    for (const u of world.units) {
      if (!u.type.vehicle) continue;
      const o = tankGltf.scene.clone(true);
      o.traverse((n) => {
        if (n.isMesh) {
          n.material = new THREE.MeshStandardMaterial({
            color: u.team === 'player' ? 0x4c5240 : 0x6a5b45,
            roughness: 1.0,
            metalness: 0.0,
          });
          n.castShadow = true;
          n.receiveShadow = true;
        }
      });
      mergeByMaterial(o);
      scene.add(o);
      this.tankMeshes.set(u.id, o);
    }

    // ---- entrenchment ridges (one per entrenched squad) ----
    const ridgeGeo = new THREE.BoxGeometry(2.6, 0.42, 0.62);
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x9a8a63, roughness: 0.98 });
    this.ridges = new THREE.InstancedMesh(ridgeGeo, ridgeMat, 32);
    this.ridges.castShadow = true;
    this.ridges.receiveShadow = true;
    this.ridges.count = 0;
    this.ridges.frustumCulled = false;
    scene.add(this.ridges);

    // ---- selection rings ----
    const ringGeo = new THREE.RingGeometry(0.42, 0.56, 20);
    ringGeo.rotateX(-Math.PI / 2);
    this.ring = new THREE.InstancedMesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.85, depthWrite: false }),
      Math.max(world.units.length, 8),
    );
    this.ring.count = 0;
    this.ring.frustumCulled = false;
    this.ring.renderOrder = 1;
    scene.add(this.ring);

    // ---- squad health bars (billboarded, shown only while damaged) ----
    const barGeo = new THREE.PlaneGeometry(0.9, 0.14);
    const barCount = Math.max(world.squads.length, 8);
    this.hpBg = new THREE.InstancedMesh(
      barGeo,
      new THREE.MeshBasicMaterial({ color: 0x100e0b, transparent: true, opacity: 0.5, depthWrite: false }),
      barCount,
    );
    this.hpFill = new THREE.InstancedMesh(
      barGeo.clone(),
      new THREE.MeshBasicMaterial({ depthWrite: false }),
      barCount,
    );
    for (const m of [this.hpBg, this.hpFill]) {
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = 3;
      scene.add(m);
    }
    this.hpRight = new THREE.Vector3();
    this.hpColP = new THREE.Color(0x8fc0ff);
    this.hpColE = new THREE.Color(0xff8a66);

    // ---- squad selection band ----
    this.tmpM = new THREE.Matrix4();
    this.tmpQ = new THREE.Quaternion();
    this.tmpV = new THREE.Vector3();
    this.tmpS = new THREE.Vector3();
  }

  update(dt, camera, camTarget) {
    const world = this.world;
    const alive = world.units.filter((u) => u.alive);

    // high LOD: units nearest the camera target, per team, up to the pool size.
    // A slot whose unit just died keeps playing the death clip for a few seconds.
    const highSet = new Set();
    for (const team of ['player', 'enemy']) {
      const pool = this.pools[team];
      const free = [];
      for (const slot of pool) {
        const u = slot.unit;
        if (u && !u.alive) {
          if ((u.deathT ?? 0) < 3.2) {
            slot.obj.visible = true;
            slot.obj.position.set(u.x, 0, u.z);
            if (slot.current !== 'Death') {
              const prev = slot.actions[slot.current];
              const death = slot.actions.Death;
              if (death) {
                death.reset();
                death.setLoop(THREE.LoopOnce, 1);
                death.clampWhenFinished = true;
                death.play();
                if (prev) prev.fadeOut(0.12);
              }
              slot.current = 'Death';
            }
            slot.mixer.update(dt);
            continue;
          }
          slot.obj.visible = false;
          slot.unit = null;
          slot.current = null;
        }
        free.push(slot);
      }

      const ranked = alive
        .filter((u) => !u.type.vehicle && u.team === team)
        .map((u) => ({ u, d: (u.x - camTarget.x) ** 2 + (u.z - camTarget.y) ** 2 }))
        .sort((a, b) => a.d - b.d)
        .slice(0, free.length);
      for (let i = 0; i < free.length; i++) {
        const slot = free[i];
        const unit = ranked[i]?.u ?? null;
        if (!unit) {
          if (slot.obj.visible) slot.obj.visible = false;
          slot.unit = null;
          continue;
        }
        highSet.add(unit.id);
        slot.unit = unit;
        slot.obj.visible = true;
        slot.obj.position.set(unit.x, 0, unit.z);
        slot.obj.rotation.y = unit.yaw + SOLDIER_MODEL_YAW;
        const moving = (unit.speedNow ?? 0) > 0.35;
        // while walking the run cycle wins; the fire clip is for a settled unit
        const wanted = moving ? 'Run_Shoot' : unit.firing ? 'Idle_Gun_Shoot' : 'Idle_Gun_Pointing';
        if (slot.current !== wanted) {
          const prev = slot.actions[slot.current];
          const next = slot.actions[wanted];
          if (next) {
            next.reset().fadeIn(0.15).play();
            if (prev) prev.fadeOut(0.15);
          }
          slot.current = wanted;
        }
        slot.mixer.update(dt);
      }
    }

    // low LOD for everyone else
    const counts = { player: 0, enemy: 0 };
    for (const u of alive) {
      if (u.type.vehicle || highSet.has(u.id)) continue;
      const inst = this.low[u.team];
      const i = counts[u.team];
      if (i >= inst.instanceMatrix.count) continue;
      const bob = (u.speedNow ?? 0) > 0.35 ? Math.sin(u.animT * 11 + u.animPhase) * 0.045 : 0;
      this.tmpQ.setFromEuler(new THREE.Euler(0, u.yaw + SOLDIER_MODEL_YAW, 0));
      this.tmpV.set(u.x, bob, u.z);
      this.tmpS.set(1, 1, 1);
      this.tmpM.compose(this.tmpV, this.tmpQ, this.tmpS);
      inst.setMatrixAt(i, this.tmpM);
      counts[u.team] = i + 1;
    }
    for (const team of ['player', 'enemy']) {
      const inst = this.low[team];
      inst.count = counts[team];
      inst.instanceMatrix.needsUpdate = true;
    }

    // tanks
    for (const [id, obj] of this.tankMeshes) {
      const u = world.units.find((x) => x.id === id);
      if (!u) continue;
      obj.visible = u.alive;
      obj.position.set(u.x, 0, u.z);
      obj.rotation.y = u.yaw + TANK_MODEL_YAW;
    }

    // entrenchment ridges
    let ridges = 0;
    for (const squad of world.squads) {
      const men = squad.alive;
      if (!men.length || !men[0].entrenched) continue;
      if (ridges >= 32) break;
      const c = squad.center;
      let yaw = 0;
      for (const u of men) yaw += u.yaw;
      yaw /= men.length;
      this.tmpV.set(c.x, 0.2, c.z);
      this.tmpQ.setFromEuler(new THREE.Euler(0, yaw, 0));
      this.tmpS.set(1, 1, 1);
      this.tmpM.compose(this.tmpV, this.tmpQ, this.tmpS);
      this.ridges.setMatrixAt(ridges++, this.tmpM);
    }
    this.ridges.count = ridges;
    this.ridges.instanceMatrix.needsUpdate = true;

    // selection rings
    let rc = 0;
    for (const u of alive) {
      if (!u.selected) continue;
      this.tmpV.set(u.x, 0.06, u.z);
      this.tmpQ.setFromEuler(new THREE.Euler(0, 0, 0));
      this.tmpS.set(1, 1, 1);
      this.tmpM.compose(this.tmpV, this.tmpQ, this.tmpS);
      this.ring.setMatrixAt(rc++, this.tmpM);
    }
    this.ring.count = rc;
    this.ring.instanceMatrix.needsUpdate = true;

    // squad health bars: only damaged squads, billboarded to the camera
    let bc = 0;
    this.hpRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    for (const s of world.squads) {
      if (!s.alive.length) continue;
      let hp = 0, max = 0;
      for (const u of s.alive) { hp += u.hp; max += u.maxHp; }
      if (max <= 0) continue;
      const frac = Math.max(0, Math.min(1, hp / max));
      if (frac > 0.995 && !s.selected) continue;
      const c = s.center;
      const y = 2.35;
      this.tmpQ.copy(camera.quaternion);
      this.tmpV.set(c.x, y, c.z);
      this.tmpS.set(1, 1, 1);
      this.tmpM.compose(this.tmpV, this.tmpQ, this.tmpS);
      this.hpBg.setMatrixAt(bc, this.tmpM);
      const w = Math.max(0.02, frac);
      const off = (1 - frac) * 0.45;
      this.tmpV.set(c.x - this.hpRight.x * off, y, c.z - this.hpRight.z * off);
      this.tmpS.set(w, 1, 1);
      this.tmpM.compose(this.tmpV, this.tmpQ, this.tmpS);
      this.hpFill.setMatrixAt(bc, this.tmpM);
      this.hpFill.setColorAt(bc, s.team === 'player' ? this.hpColP : this.hpColE);
      bc++;
    }
    this.hpBg.count = bc;
    this.hpFill.count = bc;
    this.hpBg.instanceMatrix.needsUpdate = true;
    this.hpFill.instanceMatrix.needsUpdate = true;
    if (this.hpFill.instanceColor) this.hpFill.instanceColor.needsUpdate = true;
  }
}
