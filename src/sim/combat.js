import * as THREE from 'three';
import { UNIT_TYPES, COVER_MULT } from '../config.js';

// ---- line of sight over a 0.5 m grid (buildings, ruins, wall modules block sight) ----
export class SightGrid {
  constructor(nav) {
    this.nav = nav;
    this.w = nav.w;
    this.h = nav.h;
    this.cell = nav.cell;
    this.half = nav.half;
    this.blocked = new Uint8Array(this.w * this.h);
  }

  addRect(r) {
    const cos = Math.cos(-r.rot), sin = Math.sin(-r.rot);
    const ext = Math.hypot(r.hx, r.hz);
    const x0 = Math.floor((r.x - ext + this.half) / this.cell);
    const x1 = Math.floor((r.x + ext + this.half) / this.cell);
    const z0 = Math.floor((r.z - ext + this.half) / this.cell);
    const z1 = Math.floor((r.z + ext + this.half) / this.cell);
    for (let cz = Math.max(0, z0); cz <= Math.min(this.h - 1, z1); cz++) {
      for (let cx = Math.max(0, x0); cx <= Math.min(this.w - 1, x1); cx++) {
        const px = cx * this.cell - this.half + this.cell / 2;
        const pz = cz * this.cell - this.half + this.cell / 2;
        const dx = px - r.x, dz = pz - r.z;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= r.hx && Math.abs(lz) <= r.hz) this.blocked[cz * this.w + cx] = 1;
      }
    }
  }

  isBlocked(x, z) {
    const cx = Math.floor((x + this.half) / this.cell);
    const cz = Math.floor((z + this.half) / this.cell);
    if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) return false;
    return this.blocked[cz * this.w + cx] === 1;
  }

  // sampled ray; 1.2 m steps are fine for 0.5 m cells at these distances
  visible(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / 1.2));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.isBlocked(x0 + dx * t, z0 + dz * t)) return false;
    }
    return true;
  }
}

// ---- cover: sandbag walls (1), vehicles (2), building faces (2) ----
const COVER_RANGE = 1.7;

export class CoverSystem {
  constructor(world) {
    this.world = world;
    this.cache = new Map();
    this.timer = 0;
  }

  // returns 0 none / 1 partial / 2 full for a unit under fire from `threat`
  evaluate(unit, threat) {
    let level = 0;
    const ux = unit.x, uz = unit.z;

    // sandbag walls and vehicles
    for (const c of this.world.cover) {
      let dist, nx, nz;
      if (c.dirX) {
        const half = c.len / 2;
        const cx = Math.max(c.x - half, Math.min(c.x + half, ux));
        dist = Math.hypot(ux - cx, uz - c.z);
        if (dist > COVER_RANGE) continue;
        if ((uz - c.z) * (threat.z - c.z) >= 0) continue; // threat on the same side
        nx = 0; nz = Math.sign(uz - c.z) || 1;
      } else {
        const half = c.len / 2;
        const cz = Math.max(c.z - half, Math.min(c.z + half, uz));
        dist = Math.hypot(ux - c.x, uz - cz);
        if (dist > COVER_RANGE) continue;
        if ((ux - c.x) * (threat.x - c.x) >= 0) continue;
        nx = Math.sign(ux - c.x) || 1; nz = 0;
      }
      // flank check: firing from more than ~60 degrees off the wall normal halves the benefit
      const tx = threat.x - ux, tz = threat.z - uz;
      const tl = Math.hypot(tx, tz) || 1;
      const dot = Math.abs((tx / tl) * nx + (tz / tl) * nz);
      const eff = dot < 0.5 ? 1 : c.level;
      level = Math.max(level, eff);
    }

    // building faces (full cover)
    for (const b of this.world.buildings) {
      const cos = Math.cos(-b.rot), sin = Math.sin(-b.rot);
      const dx = ux - b.x, dz = uz - b.z;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const outX = Math.abs(lx) - b.hx;
      const outZ = Math.abs(lz) - b.hz;
      if (outX > COVER_RANGE || outZ > COVER_RANGE) continue;
      // nearest face
      const faceX = Math.abs(lx) > Math.abs(lz) ? Math.sign(lx) : 0;
      const faceZ = faceX === 0 ? Math.sign(lz) : 0;
      // threat must be on the far side of that face
      const tdx = threat.x - b.x, tdz = threat.z - b.z;
      const tlx = tdx * cos - tdz * sin;
      const tlz = tdx * sin + tdz * cos;
      if (faceX !== 0) {
        if (Math.sign(tlx) === faceX) continue;
      } else if (Math.sign(tlz) === faceZ) {
        continue;
      }
      level = Math.max(level, 2);
    }
    return level;
  }
}

// ---- combat: target acquisition, firing, damage, death ----
const FIRE_RATE = { rifle: 3.2, mg: 7.0, at: 0.83, mortar: 0.5, tank: 0.35 };

export class Combat {
  constructor({ world, effects, sight, rnd, audio, abilities }) {
    this.abilities = abilities;
    this.audio = audio;
    this.world = world;
    this.effects = effects;
    this.sight = sight;
    this.rnd = rnd;
    this.cover = new CoverSystem(world);
    this.shots = 0;
    this.kills = 0;
    this.killsBy = { player: 0, enemy: 0 };
    this.time = 0;
  }

  update(dt) {
    this.time += dt;
    const world = this.world;
    for (const u of world.units) {
      if (!u.alive) { u.firing = false; continue; }
      const type = u.type;
      u.cooldown = Math.max(0, (u.cooldown ?? 0) - dt);
      u.hitFlash = Math.max(0, (u.hitFlash ?? 0) - dt);

      // target acquisition
      if (!u.target || !u.target.alive) u.target = this.acquire(u);
      const t = u.target;
      if (!t) { u.firing = false; u.setup = 0; continue; }

      const dx = t.x - u.x, dz = t.z - u.z;
      const dist = Math.hypot(dx, dz);
      const maxRange = type.range;
      const minRange = type.minRange ?? 0;
      const inRange = dist <= maxRange && dist >= minRange;
      let los = inRange ? this.sight.visible(u.x, u.z, t.x, t.z) : false;
      if (los && this.abilities?.smokeAt(t.x, t.z) && !this.abilities.droneAt(t.x, t.z)) los = false;
      if (!inRange || !los) {
        u.firing = false;
        u.setup = 0;
        if (!inRange) u.target = null;
        continue;
      }

      // MG / AT / mortar must settle before firing; rifle squads and tanks fire on the move
      const moving = (u.speedNow ?? 0) > 0.4;
      if (moving) {
        u.setup = 0;
        if ((type.setup ?? 0) > 0) { u.firing = false; continue; }
      }
      u.setup = (u.setup ?? 0) + dt;
      u.coverNow = Math.min(2, this.cover.evaluate(u, t) + (u.entrenched ? 1 : 0));
      if (u.setup < (type.setup ?? 0)) { u.firing = false; continue; }

      u.firing = true;
      // aim with the body only when standing; while moving the unit keeps facing its path
      if (!moving) u.yaw = Math.atan2(dx, dz);
      if (u.cooldown > 0) continue;
      u.cooldown = 1 / (FIRE_RATE[type.id] ?? 1);
      this.fire(u, t, dist);
    }
  }

  acquire(u) {
    let best = null;
    let bestD = Infinity;
    const range = u.type.range * 1.05;
    for (const o of this.world.units) {
      if (!o.alive || o.team === u.team) continue;
      const d = (o.x - u.x) ** 2 + (o.z - u.z) ** 2;
      if (d > range * range) continue;
      if (d < bestD) {
        if (!this.sight.visible(u.x, u.z, o.x, o.z)) continue;
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  fire(u, t, dist) {
    const type = u.type;
    let cover = this.cover.evaluate(t, u);
    if (u.entrenched) cover = Math.min(2, cover + 1);
    t.coverNow = cover;
    const coverMult = COVER_MULT[cover];
    // band modifier: closer is more accurate
    const rel = dist / type.range;
    const band = rel < 0.4 ? 1.15 : rel < 0.75 ? 1.0 : 0.8;
    let hitChance = Math.min(0.95, (type.accuracy ?? 0.5) * band);
    if (this.abilities?.droneAt(t.x, t.z)) hitChance = Math.min(0.95, hitChance * 1.18);
    // guided AT rockets: near-certain hit on vehicles (AT is the designed tank counter)
    if (type.id === 'at' && t.type.vehicle) hitChance = 0.95;
    this.shots++;

    const muzzleY = u.type.vehicle ? 2.3 : 1.15;
    const near = Math.max(0, 1 - dist / 60);
    this.audio?.shot(type.id, near);
    this.effects.muzzle(u.x + Math.sin(u.yaw) * 0.4, muzzleY, u.z + Math.cos(u.yaw) * 0.4, u.type.vehicle ? 1.8 : 0.9);
    this.effects.tracer(
      u.x + Math.sin(u.yaw) * 0.5, muzzleY, u.z + Math.cos(u.yaw) * 0.5,
      t.x, 1.0, t.z,
      u.type.vehicle ? 0xffd9a0 : 0xffe2b0,
    );

    if (type.id === 'mortar') {
      // indirect: splash, ignores cover, 60% damage
      this.effects.impact(t.x, 0.6, t.z, 3.0);
      const splash = 3.0;
      for (const o of this.world.units) {
        if (!o.alive || o.team === u.team) continue;
        const d = Math.hypot(o.x - t.x, o.z - t.z);
        if (d > splash) continue;
        const falloff = 1 - d / splash;
        this.damage(o, u, (type.dps / (FIRE_RATE[type.id] ?? 1)) * 0.6 * falloff);
      }
      return;
    }

    const r = this.rnd();
    const hit = r < hitChance;
    if (hit) {
      const base = type.dps / (FIRE_RATE[type.id] ?? 1);
      const vsVehicle = t.type.vehicle ? (type.dpsVsVehicle ?? type.dps) / type.dps : 1;
      this.damage(t, u, base * coverMult * vsVehicle);
      this.effects.impact(t.x, 1.0, t.z, 0.6);
    } else {
      this.effects.impact(t.x + this.rnd.range(-1.2, 1.2), 0.4, t.z + this.rnd.range(-1.2, 1.2), 0.4);
    }
  }

  damage(target, source, amount) {
    if (!target.alive) return;
    target.hp -= amount;
    target.hitFlash = 0.12;
    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      target.deathT = 0;
      target.firing = false;
      this.kills++;
      this.killsBy[source.team] = (this.killsBy[source.team] ?? 0) + 1;
      const squad = target.squad;
      if (squad && squad.alive.length === 0) {
        squad.dead = true;
      }
    }
  }
}
