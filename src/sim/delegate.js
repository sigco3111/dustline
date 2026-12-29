// Squad-level delegation (위임): a delegated squad holds ground, finds cover, engages,
// and takes or defends capture points. Any manual order clears delegation instantly.
export class SquadAI {
  constructor({ world, match, nav, rnd }) {
    this.world = world;
    this.match = match;
    this.nav = nav;
    this.rnd = rnd;
    this.enabled = { player: true, enemy: true };
    this.global = false;      // full delegation: AI also runs production
    this.prodTimer = 6;
    this.difficulty = { reserve: 360, prodInterval: 6, aggro: 34, reaction: 1.6, reinforceCap: 2 };
  }

  update(dt) {
    this.manageProduction(dt, 'enemy', true);
    if (this.global) this.manageProduction(dt, 'player', false);
    for (const squad of this.world.squads) {
      if (!squad.delegated) continue;
      if (!this.enabled[squad.team]) continue;
      if (!squad.alive.length) continue;
      squad.aiTimer = (squad.aiTimer ?? 0) - dt;
      if (squad.aiTimer > 0) continue;
      squad.aiTimer = this.difficulty.reaction * (0.8 + this.rnd() * 0.5);
      this.decide(squad);
    }
  }

  // keeps an army reinforced without anyone touching production
  manageProduction(dt, team, always) {
    const match = this.match;
    if (!match) return;
    if (!always && !this.global) return;
    // the AI opponent gets its economy going a little later, so the player can take first tempo
    if (team === 'enemy' && (match.time ?? 0) < 25) return;
    this.prodTimer = (this.prodTimer ?? 0) - dt;
    if (this.prodTimer > 0) return;
    this.prodTimer = this.difficulty.prodInterval * (0.8 + this.rnd() * 0.4);
    if (match.queues[team].length >= (team === 'enemy' ? this.difficulty.reinforceCap : 2)) return;
    const pop = match.pop[team];
    // the AI opponent reinforces more slowly than the player's delegated economy
    const reserve = team === 'enemy' ? this.difficulty.reserve : 210;
    const order = pop > 95 ? ['at', 'rifle'] : pop > 70 ? ['mg', 'rifle', 'at'] : ['rifle', 'rifle', 'mg', 'mortar'];
    for (const typeId of order) {
      if (match.canQueue(team, typeId) && match.supply[team] > reserve) {
        match.queue(team, typeId);
        return;
      }
    }
  }

  nearestEnemyOf(team, center, radius) {
    const other = team === 'player' ? 'enemy' : 'player';
    let best = null, bestD = radius * radius;
    for (const u of this.world.units) {
      if (!u.alive || u.team !== other) continue;
      const d = (u.x - center.x) ** 2 + (u.z - center.z) ** 2;
      if (d < bestD) { bestD = d; best = u; }
    }
    return best;
  }

  // best sandbag / vehicle position near the squad that sits between it and the threat
  findCoverPosition(squad, threat, center) {
    const type = squad.type;
    let best = null, bestScore = -Infinity;
    for (const c of this.world.cover) {
      const dSquad = Math.hypot(c.x - center.x, c.z - center.z);
      if (dSquad > 16) continue;
      const dThreat = Math.hypot(c.x - threat.x, c.z - threat.z);
      if (dThreat > type.range * 0.95) continue;
      if (dThreat < (type.minRange ?? 0) + 2) continue;
      const score = -dSquad * 0.6 - Math.abs(dThreat - type.range * 0.7) * 0.5 + (c.level ?? 1) * 2;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  moveToCover(squad, threat, center) {
    const cover = this.findCoverPosition(squad, threat, center);
    if (!cover) return false;
    const dx = threat.x - cover.x, dz = threat.z - cover.z;
    const len = Math.hypot(dx, dz) || 1;
    this.world.issueMove(squad, cover.x + (dx / len) * 1.2, cover.z + (dz / len) * 1.2);
    return true;
  }

  chooseObjective(squad, center) {
    const points = this.match?.points ?? [];
    if (!points.length) return null;
    let objective = null, bestD = Infinity;
    // shut out of every point: concentrate the whole force on one objective instead of splitting up
    let ownedByUs = 0;
    for (const p of points) if (p.owner === squad.team) ownedByUs++;
    if (ownedByUs === 0) {
      let cx = 0, cz = 0, n = 0;
      for (const u of this.world.units) {
        if (!u.alive || u.team !== squad.team) continue;
        cx += u.x; cz += u.z; n++;
      }
      if (n) { cx /= n; cz /= n; }
      for (const p of points) {
        const d = Math.hypot(p.x - cx, p.z - cz);
        if (d < bestD) { bestD = d; objective = p; }
      }
      return objective;
    }
    for (const p of points) {
      if (p.owner === squad.team) continue;
      const d = Math.hypot(p.x - center.x, p.z - center.z);
      if (d < bestD) { bestD = d; objective = p; }
    }
    if (!objective) {
      // all owned: reinforce the point with the fewest friendly units
      let fewest = Infinity;
      for (const p of points) {
        let n = 0;
        for (const u of this.world.units) {
          if (u.alive && u.team === squad.team && Math.hypot(u.x - p.x, u.z - p.z) <= p.radius) n++;
        }
        if (n < fewest) { fewest = n; objective = p; }
      }
    }
    return objective;
  }

  decide(squad) {
    const center = squad.center;
    const type = squad.type;
    const enemy = this.nearestEnemyOf(squad.team, center, squad.team === 'enemy' ? this.difficulty.aggro : 34);
    const objective = this.chooseObjective(squad, center);
    const dPoint = objective ? Math.hypot(objective.x - center.x, objective.z - center.z) : Infinity;
    const stationary = squad.alive.filter((u) => (u.speedNow ?? 0) < 0.3).length >= squad.alive.length * 0.6;

    if (enemy) {
      const d = Math.hypot(enemy.x - center.x, enemy.z - center.z);

      // knife range: settle behind cover and fight
      if (d < 12) {
        if (!stationary) this.moveToCover(squad, enemy, center);
        return;
      }
      // objective still not ours: push onto it while firing
      if (objective && dPoint > objective.radius * 0.5) {
        this.world.issueMove(squad, objective.x + this.rnd.range(-2.5, 2.5), objective.z + this.rnd.range(-2.5, 2.5));
        return;
      }
      // holding the point: settle and shoot only from cover (or once entrenched)
      const lead = squad.alive[0];
      const sheltered = !!lead && ((lead.coverNow ?? 0) > 0 || lead.entrenched);
      if (d <= type.range * 0.95 && stationary && sheltered) return;
      this.moveToCover(squad, enemy, center);
      return;
    }

    if (objective && dPoint > objective.radius * 0.45) {
      this.world.issueMove(squad, objective.x + this.rnd.range(-2.5, 2.5), objective.z + this.rnd.range(-2.5, 2.5));
    }
  }
}
