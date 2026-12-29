import * as THREE from 'three';

// Commander abilities (GDD §5.4): Q mortar strike, W smoke, E recon drone
export class Abilities {
  constructor({ world, effects, audio, scene, rnd }) {
    this.world = world;
    this.effects = effects;
    this.audio = audio;
    this.scene = scene;
    this.rnd = rnd;

    this.defs = {
      strike: { id: 'strike', key: 'Q', name: '박격포 지원', cd: 90, radius: 6, damage: 60, shells: 3 },
      smoke: { id: 'smoke', key: 'W', name: '연막', cd: 60, radius: 8, life: 12 },
      drone: { id: 'drone', key: 'E', name: '정찰 드론', cd: 75, radius: 12, life: 20 },
    };
    this.cd = { strike: 0, smoke: 0, drone: 0 };
    this.targeting = null;
    this.smokes = [];     // { x, z, r, until }
    this.drones = [];     // { x, z, r, until }
    this.pending = [];    // scheduled shells
    this.time = 0;

    // smoke volume marker (soft cylinder) and drone marker ring
    const smokeGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
    this.smokeMat = new THREE.MeshBasicMaterial({ color: 0xbdb3a3, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
    this.smokeMesh = new THREE.Mesh(smokeGeo, this.smokeMat);
    this.smokeMesh.visible = false;
    scene.add(this.smokeMesh);

    const ringGeo = new THREE.RingGeometry(0.94, 1, 40);
    ringGeo.rotateX(-Math.PI / 2);
    this.droneRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.5, depthWrite: false }));
    this.droneRing.visible = false;
    this.droneRing.renderOrder = 2;
    scene.add(this.droneRing);

    this.targetRing = new THREE.Mesh(ringGeo.clone(), new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.7, depthWrite: false }));
    this.targetRing.visible = false;
    this.targetRing.renderOrder = 2;
    scene.add(this.targetRing);
  }

  ready(id) {
    return this.cd[id] <= 0;
  }

  beginTargeting(id) {
    if (!this.ready(id)) return false;
    this.targeting = id;
    return true;
  }

  cancelTargeting() {
    this.targeting = null;
    this.targetRing.visible = false;
  }

  // called by input when the player clicks the ground while targeting
  confirm(x, z) {
    const id = this.targeting;
    if (!id) return false;
    this.cancelTargeting();
    const def = this.defs[id];
    this.cd[id] = def.cd;
    if (id === 'strike') {
      for (let i = 0; i < def.shells; i++) {
        this.pending.push({ at: this.time + i * 2.6, x: x + this.rnd.range(-2, 2), z: z + this.rnd.range(-2, 2), r: def.radius });
      }
    } else if (id === 'smoke') {
      this.smokes.push({ x, z, r: def.radius, until: this.time + def.life });
      this.audio?.boom?.(0.4);
    } else if (id === 'drone') {
      this.drones.push({ x, z, r: def.radius, until: this.time + def.life });
      this.audio?.click?.();
    }
    return true;
  }

  // is a point covered by smoke (used by sight + accuracy)
  smokeAt(x, z) {
    for (const s of this.smokes) {
      if (this.time > s.until) continue;
      if (Math.hypot(x - s.x, z - s.z) <= s.r) return s;
    }
    return null;
  }

  droneAt(x, z) {
    for (const d of this.drones) {
      if (this.time > d.until) continue;
      if (Math.hypot(x - d.x, z - d.z) <= d.r) return d;
    }
    return null;
  }

  update(dt) {
    this.time += dt;
    for (const id of Object.keys(this.cd)) this.cd[id] = Math.max(0, this.cd[id] - dt);
    this.smokes = this.smokes.filter((s) => this.time <= s.until);
    this.drones = this.drones.filter((d) => this.time <= d.until);

    // mortar shells
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if (this.time < p.at) continue;
      this.pending.splice(i, 1);
      this.effects.explosion(p.x, 1.0, p.z, 2.6);
      this.effects.smokeColumn(p.x, p.z, { h: 10, base: 1, dx: 2.4, dz: 1.2, n: 4, r0: 1.4, r1: 3.0, per: 3, op: 0.35 });
      this.audio?.boom?.(0.7);
      for (const u of this.world.units) {
        if (!u.alive || u.team !== 'enemy') continue;
        const d = Math.hypot(u.x - p.x, u.z - p.z);
        if (d > p.r) continue;
        u.hp -= 60 * (1 - d / p.r) + 20;
        u.entrenched = false;      // entrenchments are destroyed
        u.hitFlash = 0.12;
        if (u.hp <= 0) { u.hp = 0; u.alive = false; u.deathT = 0; }
      }
    }

    // visuals
    const smoke = this.smokes[0];
    if (smoke) {
      this.smokeMesh.visible = true;
      this.smokeMesh.position.set(smoke.x, 3.2, smoke.z);
      this.smokeMesh.scale.set(smoke.r, 6.4, smoke.r);
    } else {
      this.smokeMesh.visible = false;
    }
    const drone = this.drones[0];
    if (drone) {
      this.droneRing.visible = true;
      this.droneRing.position.set(drone.x, 0.08, drone.z);
      this.droneRing.scale.setScalar(drone.r);
      this.droneRing.material.opacity = 0.35 + 0.15 * Math.sin(this.time * 3);
    } else {
      this.droneRing.visible = false;
    }
  }

  // targeting preview follows the cursor
  updatePreview(x, z) {
    if (!this.targeting) { this.targetRing.visible = false; return; }
    const def = this.defs[this.targeting];
    this.targetRing.visible = true;
    this.targetRing.position.set(x, 0.08, z);
    this.targetRing.scale.setScalar(def.radius);
  }

  summary() {
    return Object.values(this.defs).map((d) => ({
      id: d.id, key: d.key, name: d.name, cd: Math.ceil(this.cd[d.id]), cdMax: d.cd,
    }));
  }
}
