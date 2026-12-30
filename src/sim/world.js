import * as THREE from 'three';
import { UNIT_TYPES, TEAMS, COVER_MULT, CAPTURE_POINTS } from '../config.js';

let NEXT_ID = 1;

export class Unit {
  constructor({ team, type, x, z, squad }) {
    this.id = NEXT_ID++;
    this.team = team;
    this.type = type;
    this.squad = squad;
    this.x = x;
    this.z = z;
    this.yaw = team === 'player' ? 0 : Math.PI;
    this.hp = type.hp;
    this.maxHp = type.hp;
    this.alive = true;
    this.path = [];
    this.pathIdx = 0;
    this.dest = { x, z };
    this.moving = false;
    // derived from the spawn position, not Math.random: the sim must replay identically for a fixed seed
    this.animT = Math.abs(x * 0.37 + z * 0.11) % 10;
    this.animPhase = Math.abs(x * 0.71 + z * 0.29) % 6.28;
    this.speed = type.speed;
    this.coverLevel = 0;
    this.selected = false;
    this.hitFlash = 0;
    this.target = null;
    this.cooldown = 0;
    this.setup = 0;
    this.firing = false;
    this.deathT = 0;
    this.speedNow = 0;
    this.still = 0;          // seconds stationary
    this.entrenched = false; // 15s stationary -> sandbag position, +1 cover
    this.coverNow = 0;
  }
}

export class Squad {
  constructor({ id, team, type, units }) {
    this.id = id;
    this.team = team;
    this.type = type;
    this.units = units;
    this.order = null; // { kind:'move'|'hold', x, z }
    this.selected = false;
    this.delegated = false;
    this.aiTimer = 0;
    this.name = `${type.name} #${id}`;
  }
  get alive() { return this.units.filter((u) => u.alive); }
  get center() {
    const a = this.alive;
    if (!a.length) return { x: 0, z: 0 };
    let x = 0, z = 0;
    for (const u of a) { x += u.x; z += u.z; }
    return { x: x / a.length, z: z / a.length };
  }
}

function formationSlots(count, cx, cz, facing, spacing = 1.15) {
  const cols = count <= 2 ? count : 2;
  const rows = Math.ceil(count / cols);
  const slots = [];
  const fx = Math.sin(facing), fz = Math.cos(facing);
  const rx = fz, rz = -fx;
  for (let i = 0; i < count; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const lx = (c - (cols - 1) / 2) * spacing;
    const lz = (r - (rows - 1) / 2) * spacing;
    slots.push({ x: cx + rx * lx + fx * lz, z: cz + rz * lx + fz * lz });
  }
  return slots;
}

export class World {
  constructor({ nav, cover, hqs, buildings = [] }) {
    this.nav = nav;
    this.cover = cover;
    this.hqs = hqs;
    this.buildings = buildings;
    this.combat = null;
    this.units = [];
    this.squads = [];
    this.squadSeq = { player: 0, enemy: 0 };
    this.hashCell = 2.0;
    this.hash = new Map();
    this.time = 0;
  }

  spawnSquad(team, typeId, x, z, facing = team === 'player' ? Math.PI / 2 : -Math.PI / 2) {
    const type = UNIT_TYPES[typeId];
    this.squadSeq[team] += 1;
    const id = this.squadSeq[team];
    const slots = formationSlots(type.men, x, z, facing, type.vehicle ? 0 : 1.2);
    const units = [];
    for (let i = 0; i < type.men; i++) {
      const s = slots[i];
      const p = this.nav.nearestWalkable(s.x, s.z, 4) ?? { x, z };
      const u = new Unit({ team, type, x: p.x, z: p.z, squad: null });
      units.push(u);
      this.units.push(u);
    }
    const squad = new Squad({ id, team, type, units });
    units.forEach((u) => { u.squad = squad; });
    this.squads.push(squad);
    return squad;
  }

  issueMove(squad, x, z) {
    const units = squad.alive;
    if (!units.length) return;
    const c = squad.center;
    const facing = Math.atan2(x - c.x, z - c.z);
    const slots = formationSlots(units.length, x, z, facing, squad.type.vehicle ? 0 : 1.2);
    units.forEach((u, i) => {
      const slot = slots[i] ?? { x, z };
      const goal = this.nav.nearestWalkable(slot.x, slot.z, 5) ?? { x, z };
      u.dest = { x: goal.x, z: goal.z };
      u.path = this.nav.findPath(u.x, u.z, goal.x, goal.z) ?? [];
      u.pathIdx = 0;
      u.moving = true;
    });
    squad.order = { kind: 'move', x, z };
  }

  issueStop(squad) {
    for (const u of squad.alive) {
      u.path = [];
      u.pathIdx = 0;
      u.dest = { x: u.x, z: u.z };
      u.moving = false;
    }
    squad.order = { kind: 'hold', x: squad.center.x, z: squad.center.z };
  }

  unitsInRect(minX, minZ, maxX, maxZ, team = null) {
    const out = [];
    for (const u of this.units) {
      if (!u.alive) continue;
      if (team && u.team !== team) continue;
      if (u.x >= minX && u.x <= maxX && u.z >= minZ && u.z <= maxZ) out.push(u);
    }
    return out;
  }

  unitAt(x, z, radius = 0.9) {
    let best = null, bestD = radius * radius;
    for (const u of this.units) {
      if (!u.alive) continue;
      const d = (u.x - x) ** 2 + (u.z - z) ** 2;
      if (d < bestD) { bestD = d; best = u; }
    }
    return best;
  }

  update(dt) {
    this.time += dt;
    this.buildHash();
    for (const u of this.units) {
      if (!u.alive) { u.deathT = (u.deathT ?? 0) + dt; continue; }
      this.updateUnit(u, dt);
    }
    if (this.combat) this.combat.update(dt);
  }

  buildHash() {
    this.hash.clear();
    const cs = this.hashCell;
    for (const u of this.units) {
      if (!u.alive) continue;
      const cx = Math.floor(u.x / cs), cz = Math.floor(u.z / cs);
      const key = cx * 10000 + cz;
      let bucket = this.hash.get(key);
      if (!bucket) { bucket = []; this.hash.set(key, bucket); }
      bucket.push(u);
    }
  }

  neighbors(u, radius = 1.3) {
    const cs = this.hashCell;
    const cx = Math.floor(u.x / cs), cz = Math.floor(u.z / cs);
    const out = [];
    const r2 = radius * radius;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = this.hash.get((cx + dx) * 10000 + (cz + dz));
        if (!bucket) continue;
        for (const o of bucket) {
          if (o === u) continue;
          const d2 = (o.x - u.x) ** 2 + (o.z - u.z) ** 2;
          if (d2 < r2) out.push({ o, d2 });
        }
      }
    }
    return out;
  }

  updateUnit(u, dt) {
    u.animT += dt;
    let vx = 0, vz = 0;
    // heading to the next waypoint, kept separately from the steering vector below: squad
    // neighbours shove each other around, and facing that shove would spin men on the spot
    let hx = 0, hz = 0;

    if (u.path.length && u.pathIdx < u.path.length) {
      const wp = u.path[u.pathIdx];
      const dx = wp.x - u.x, dz = wp.z - u.z;
      const dist = Math.hypot(dx, dz);
      const arrive = u.pathIdx === u.path.length - 1 ? 0.55 : 0.7;
      if (dist < arrive) {
        u.pathIdx++;
        if (u.pathIdx >= u.path.length) {
          u.path = [];
          u.pathIdx = 0;
          u.moving = false;
        }
      } else {
        const sp = u.speed;
        vx = (dx / dist) * sp;
        vz = (dz / dist) * sp;
        hx = dx; hz = dz;
      }
    }

    // separation from neighbours (soft, same team only keeps formations from stacking)
    let sx = 0, sz = 0;
    const minDist = u.type.vehicle ? 2.6 : 0.78;
    for (const { o, d2 } of this.neighbors(u, minDist + 0.6)) {
      if (o.type.vehicle && !u.type.vehicle) continue;
      const d = Math.sqrt(d2) || 0.001;
      if (d < minDist) {
        const push = (minDist - d) / minDist;
        sx += ((u.x - o.x) / d) * push;
        sz += ((u.z - o.z) / d) * push;
      }
    }
    const sepStrength = 2.4;
    vx += sx * sepStrength;
    vz += sz * sepStrength;

    if (vx || vz) {
      const nx = u.x + vx * dt;
      const nz = u.z + vz * dt;
      let moved = false;
      if (this.nav.isWalkable(nx, nz)) {
        u.x = nx; u.z = nz; moved = true;
      } else if (this.nav.isWalkable(nx, u.z)) {
        u.x = nx; moved = true;
      } else if (this.nav.isWalkable(u.x, nz)) {
        u.z = nz; moved = true;
      }
      if (!moved) {
        // stuck: re-path once toward the current waypoint
        const wp = u.path[u.pathIdx];
        if (wp) {
          const p = this.nav.findPath(u.x, u.z, u.dest.x, u.dest.z);
          if (p) { u.path = p; u.pathIdx = 0; }
          else { u.path = []; u.pathIdx = 0; u.moving = false; }
        }
      }
      const speed = Math.hypot(vx, vz);
      if (speed > 0.05) {
        const targetYaw = Math.atan2(hx || vx, hz || vz);
        // turning round on the spot beats backpedalling while the yaw catches up: past about
        // 135 degrees the unit snaps to the new heading instead of easing through the turn
        const turn = angleDelta(u.yaw, targetYaw);
        u.yaw = Math.abs(turn) > 2.4
          ? targetYaw
          : lerpAngle(u.yaw, targetYaw, Math.min(1, dt * 9));
      }
      u.speedNow = speed;
    } else {
      u.speedNow = 0;
    }

    // entrenchment: 15 s stationary builds a sandbag position (+1 cover until you move)
    if ((u.speedNow ?? 0) < 0.25) {
      u.still += dt;
      if (u.still >= 15 && !u.entrenched) u.entrenched = true;
    } else {
      u.still = 0;
      u.entrenched = false;
    }

    // map bounds
    const lim = 49;
    u.x = Math.max(-lim, Math.min(lim, u.x));
    u.z = Math.max(-lim, Math.min(lim, u.z));
  }
}

export function angleDelta(a, b) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function lerpAngle(a, b, t) {
  return a + angleDelta(a, b) * t;
}

// roster used for the M0 stress scene: 60 units per side, 120 total
export const M0_ROSTER = [
  ['rifle', 7],
  ['mg', 4],
  ['at', 4],
  ['mortar', 3],
  ['tank', 3],
];

export function spawnRoster(world, team, originX, originZ, rows = 5, trim = null) {
  const squads = [];
  let i = 0;
  const perRow = Math.ceil(M0_ROSTER.length / rows);
  for (const [typeId, count] of M0_ROSTER) {
    const skip = trim?.[typeId] ?? 0;
    for (let k = 0; k < count; k++) {
      if (k < skip) continue;
      const col = Math.floor(i / rows);
      const row = i % rows;
      // a compact starting formation around the base: the old 7 m column spacing pushed a
      // dozen men of each side past the map edge, where they could not path at all
      const x = Math.max(-44, Math.min(44, originX + (team === 'player' ? 1 : -1) * col * 3.2));
      const z = originZ + (row - (rows - 1) / 2) * 5.2;
      squads.push(world.spawnSquad(team, typeId, x, z));
      i++;
    }
  }
  return squads;
}
