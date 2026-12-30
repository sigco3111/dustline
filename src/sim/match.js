import * as THREE from 'three';
import { UNIT_TYPES, ECONOMY, VICTORY, CAPTURE_POINTS, TEAMS } from '../config.js';

// Supply, population, squad production and capture points (GDD §5.1, §5.2, §5.5)
export class Match {
  constructor({ world, effects, rnd, scene, audio }) {
    this.audio = audio;
    this.world = world;
    this.effects = effects;
    this.rnd = rnd;
    this.scene = scene;

    this.supply = { player: 300, enemy: 150 };
    this.incomeMult = { player: 1, enemy: 1 };
    this.pop = { player: 0, enemy: 0 };
    this.score = { player: 0, enemy: 0 };
    this.time = 0;
    this.state = 'playing'; // playing | won | lost | draw
    this.queues = { player: [], enemy: [] };
    this.hq = {
      player: { ...TEAMS.player.base, hp: VICTORY.hqHp },
      enemy: { ...TEAMS.enemy.base, hp: VICTORY.hqHp },
    };

    // capture points
    this.points = CAPTURE_POINTS.map((cp) => ({
      ...cp,
      owner: null,
      progress: 0,     // -1 (enemy) .. +1 (player)
      contested: false,
      markers: null,
      hold: { player: 0, enemy: 0 },   // seconds each side has held this point
    }));
    this.markers = this.buildMarkers();
    this.enemyTimer = 18;
  }

  buildMarkers() {
    // coloured disc under each capture point, recoloured by ownership
    const group = [];
    for (const p of this.points) {
      const geo = new THREE.CircleGeometry(p.radius * 0.94, 32);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xcdbf9c, transparent: true, opacity: 0.16, depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(p.x, 0.04, p.z);
      m.renderOrder = 1;
      this.scene.add(m);
      group.push(m);
    }
    return group;
  }

  // ---- population ----
  recomputePop() {
    const pop = { player: 0, enemy: 0 };
    for (const u of this.world.units) {
      if (!u.alive) continue;
      pop[u.team] += 1;
    }
    // tanks count as 8 slots (GDD §6)
    for (const u of this.world.units) {
      if (u.alive && u.type.vehicle) pop[u.team] += 7;
    }
    this.pop = pop;
  }

  income(team) {
    let owned = 0;
    let theirs = 0;
    for (const p of this.points) {
      if (p.owner === team) owned++;
      else if (p.owner) theirs++;
    }
    const mult = this.incomeMult?.[team] ?? 1;
    // anti-snowball: a side shut out of every point still gets a trickle, so one bad opening is not the whole match
    const comeback = owned === 0 && theirs >= 2 ? ECONOMY.comebackBonus : 0;
    return (ECONOMY.supplyBase + owned * ECONOMY.supplyPerPoint + comeback) * mult;
  }

  canQueue(team, typeId) {
    const t = UNIT_TYPES[typeId];
    if (!t) return false;
    if (this.supply[team] < t.cost) return false;
    if (this.pop[team] + t.pop > ECONOMY.popCap) return false;
    if (this.queues[team].length >= 5) return false;
    return true;
  }

  queue(team, typeId) {
    if (!this.canQueue(team, typeId)) return false;
    const t = UNIT_TYPES[typeId];
    this.supply[team] -= t.cost;
    this.queues[team].push({ typeId, left: t.buildTime, total: t.buildTime });
    return true;
  }

  spawnFromQueue(team, typeId) {
    const base = TEAMS[team].base;
    const dir = team === 'player' ? 1 : -1;
    const jitter = this.rnd.range(-4, 4);
    const squad = this.world.spawnSquad(team, typeId, base.x + dir * 9, base.z + jitter, dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    if (this.autoDelegate && this.autoDelegate(team)) squad.delegated = true;
    return squad;
  }

  update(dt) {
    if (this.state !== 'playing') return;
    this.time += dt;
    this.recomputePop();

    for (const team of ['player', 'enemy']) {
      this.supply[team] += this.income(team) * dt;
      // production
      const q = this.queues[team];
      if (q.length) {
        q[0].left -= dt;
        if (q[0].left <= 0) {
          const item = q.shift();
          this.spawnFromQueue(team, item.typeId);
        }
      }
    }

    this.updateCapture(dt);

    // score: each owned point gives 1 point per second
    for (const team of ['player', 'enemy']) {
      const owned = this.points.filter((p) => p.owner === team).length;
      this.score[team] += owned * VICTORY.pointScorePerSec * dt;
    }
    for (const p of this.points) if (p.owner) p.hold[p.owner] += dt;

    // win / lose
    if (this.score.player >= VICTORY.scoreToWin) this.state = 'won';
    if (this.score.enemy >= VICTORY.scoreToWin) this.state = 'lost';
    if (this.time >= VICTORY.matchSeconds) {
      if (this.score.player > this.score.enemy) this.state = 'won';
      else if (this.score.player < this.score.enemy) this.state = 'lost';
      else this.state = 'draw';
    }
  }

  updateCapture(dt) {
    for (const p of this.points) {
      let pCount = 0, eCount = 0;
      for (const u of this.world.units) {
        if (!u.alive) continue;
        const d = Math.hypot(u.x - p.x, u.z - p.z);
        if (d > p.radius) continue;
        if (u.team === 'player') pCount++; else eCount++;
      }
      const net = pCount - eCount;
      p.contested = pCount > 0 && eCount > 0;
      if (net !== 0) {
        const rate = Math.min(3, Math.abs(net)) / 8; // 8 s for a lone squad (GDD §5.5)
        p.progress = Math.max(-1, Math.min(1, p.progress + Math.sign(net) * rate * dt));
      } else if (!p.contested && p.owner) {
        // decay slowly when nobody stands on it
        p.progress += (p.owner === 'player' ? -1 : 1) * 0.05 * dt;
      }
      if (p.progress >= 1 && p.owner !== 'player') {
        p.owner = 'player';
        p.progress = 1;
        this.effects.explosion(p.x, 1.2, p.z, 1.4);
        this.audio?.capture();
        this.onCapture?.(p, 'player');
      } else if (p.progress <= -1 && p.owner !== 'enemy') {
        p.owner = 'enemy';
        p.progress = -1;
        this.effects.explosion(p.x, 1.2, p.z, 1.4);
        this.audio?.capture();
        this.onCapture?.(p, 'enemy');
      }
      // marker tint
      const m = this.markers[this.points.indexOf(p)];
      if (m) {
        if (p.owner === 'player') m.material.color.setHex(0x6fa8ff);
        else if (p.owner === 'enemy') m.material.color.setHex(0xff7a5a);
        else m.material.color.setHex(0xcdbf9c);
        m.material.opacity = p.contested ? 0.3 : 0.18;
      }
    }
  }

  summary() {
    return {
      supply: Math.floor(this.supply.player),
      income: this.income('player'),
      pop: this.pop.player,
      score: Math.floor(this.score.player),
      enemyScore: Math.floor(this.score.enemy),
      time: this.time,
      points: this.points.map((p) => ({ id: p.id, owner: p.owner, progress: p.progress, hold: p.hold })),
      queue: this.queues.player.map((q) => ({ typeId: q.typeId, left: q.left, total: q.total })),
      state: this.state,
    };
  }
}
