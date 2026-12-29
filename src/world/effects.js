import * as THREE from 'three';
import { BillboardBatch, makeBillowTexture, makeSoftTexture } from '../render/billboards.js';

// All smoke / dust / fire in three instanced batches (3 draw calls total).
export class Effects {
  constructor(scene, rnd) {
    this.rnd = rnd;
    this.smokeTex = makeBillowTexture(rnd);
    this.softTex = makeSoftTexture(0.95, 128, rnd);
    this.fireTex = makeSoftTexture(1.0, 128, rnd);

    this.smoke = new BillboardBatch({ texture: this.smokeTex, capacity: 1400, additive: false, renderOrder: 3 });
    this.dust = new BillboardBatch({ texture: this.softTex, capacity: 400, additive: false, renderOrder: 2 });
    this.fire = new BillboardBatch({ texture: this.fireTex, capacity: 300, additive: true, renderOrder: 4 });
    scene.add(this.smoke.mesh, this.dust.mesh, this.fire.mesh);

    this.persistent = [];   // slow ambient smoke, re-emitted every frame
    this.dynamic = [];      // short-lived: muzzle flashes, impacts, explosions
    this.t = 0;

    // tracer pool: one LineSegments, degenerate segments for unused slots
    this.tracerCount = 96;
    const pos = new Float32Array(this.tracerCount * 6);
    this.tracerGeo = new THREE.BufferGeometry();
    this.tracerGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerMat = new THREE.LineBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.85 });
    this.tracerLines = new THREE.LineSegments(this.tracerGeo, this.tracerMat);
    this.tracerLines.frustumCulled = false;
    this.tracerLines.renderOrder = 4;
    scene.add(this.tracerLines);
    this.tracers = [];

    // order ping: a few flat rings that expand and fade where the player ordered a move
    this.pingGeo = new THREE.RingGeometry(0.62, 0.92, 30);
    this.pingMat = new THREE.MeshBasicMaterial({
      color: 0x9fd8ff, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    });
    this.pings = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.pingGeo, this.pingMat.clone());
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 3;
      scene.add(m);
      this.pings.push({ mesh: m, life: 0 });
    }
    this.pingIdx = 0;
  }

  orderPing(x, z, color = 0x9fd8ff) {
    const p = this.pings[this.pingIdx];
    this.pingIdx = (this.pingIdx + 1) % this.pings.length;
    p.life = 0.65;
    p.mesh.position.set(x, 0.09, z);
    p.mesh.visible = true;
    p.mesh.material.color.setHex(color);
    p.mesh.scale.setScalar(1);
    p.mesh.material.opacity = 0.9;
  }

  addDynamic(p) {
    this.dynamic.push(p);
  }

  muzzle(x, y, z, s = 1) {
    this.addDynamic({
      x, y, z, size: 0.55 * s, alpha: 0.95, color: 0xffe6b8, life: 0.07, maxLife: 0.07,
      additive: true, flicker: true, rot: Math.random() * 6.28, rise: 0,
    });
    this.addDynamic({
      x, y, z, size: 0.3 * s, alpha: 0.6, color: 0xfff6dc, life: 0.05, maxLife: 0.05,
      additive: true, rot: Math.random() * 6.28, rise: 0,
    });
  }

  tracer(x0, y0, z0, x1, y1, z1, color = 0xffe2b0) {
    if (this.tracers.length >= this.tracerCount) this.tracers.shift();
    this.tracers.push({ x0, y0, z0, x1, y1, z1, life: 0.06 });
    this.tracerMat.color.setHex(color);
  }

  impact(x, y, z, size = 0.6) {
    const rnd = this.rnd;
    for (let i = 0; i < 2; i++) {
      this.addDynamic({
        x: x + rnd.range(-0.3, 0.3), y: y + rnd.range(-0.1, 0.3), z: z + rnd.range(-0.3, 0.3),
        vx: rnd.range(-0.6, 0.6), vy: rnd.range(0.4, 1.2), vz: rnd.range(-0.6, 0.6),
        size: size * rnd.range(0.5, 1.1), alpha: 0.5, color: 0xbfae92,
        life: 0.5, maxLife: 0.5, rot: rnd() * 6.28,
      });
    }
  }

  explosion(x, y, z, size = 3) {
    const rnd = this.rnd;
    for (let i = 0; i < 10; i++) {
      this.addDynamic({
        x: x + rnd.range(-0.8, 0.8), y: y + rnd.range(0, 1.2), z: z + rnd.range(-0.8, 0.8),
        vx: rnd.range(-1.5, 1.5), vy: rnd.range(1, 4), vz: rnd.range(-1.5, 1.5),
        size: size * rnd.range(0.4, 0.9), alpha: 0.85, color: 0xffb44a,
        life: 0.5, maxLife: 0.5, additive: true, rot: rnd() * 6.28,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.addDynamic({
        x: x + rnd.range(-1.4, 1.4), y: y + rnd.range(0.2, 2.2), z: z + rnd.range(-1.4, 1.4),
        vx: rnd.range(-0.8, 0.8), vy: rnd.range(0.8, 2.2), vz: rnd.range(-0.8, 0.8),
        size: size * rnd.range(0.5, 1.1), alpha: 0.6, color: 0x3a3733,
        life: 2.2, maxLife: 2.2, rot: rnd() * 6.28,
      });
    }
  }

  smokeColumn(x, z, opt = {}) {
    const rnd = this.rnd;
    const H = opt.h ?? 26, base = opt.base ?? 1.2;
    const dx = opt.dx ?? 5, dz = opt.dz ?? 2.4;
    const clusters = opt.n ?? 11, r0 = opt.r0 ?? 1.6, r1 = opt.r1 ?? 5.2;
    const per = opt.per ?? 6, op0 = opt.op ?? 0.62;
    for (let i = 0; i < clusters; i++) {
      const t = clusters === 1 ? 0 : i / (clusters - 1);
      const cy = base + Math.pow(t, 0.9) * H;
      const cx = x + dx * Math.pow(t, 1.3);
      const cz = z + dz * Math.pow(t, 1.3);
      const rad = r0 + (r1 - r0) * Math.pow(t, 0.8);
      const op = op0 * Math.pow(1 - t, 1.1);
      const light = 0.07 + Math.pow(t, 0.55) * 0.42;
      for (let k = 0; k < per; k++) {
        const a = rnd() * 6.283, r = Math.pow(rnd(), 0.6) * rad;
        const col = new THREE.Color().setHSL(0.07, 0.06, light + rnd.range(-0.035, 0.035));
        this.persistent.push({
          x: cx + Math.cos(a) * r,
          y: cy + rnd.range(-0.3, 0.3) * rad * 0.7,
          z: cz + Math.sin(a) * r,
          size: rad * rnd.range(1.0, 1.7),
          alpha: op * rnd.range(0.75, 1.0),
          color: col.getHex(),
          rot: rnd() * 6.283,
          phase: rnd() * 6.283,
          rise: 0.12 + t * 0.5,
          drift: rnd.range(0.1, 0.35),
        });
      }
    }
  }

  firePuffs(x, y, z, count = 5, size = 1.4) {
    const rnd = this.rnd;
    for (let i = 0; i < count; i++) {
      this.persistent.push({
        x: x + rnd.range(-0.7, 0.7),
        y: y + rnd.range(0, 1.2),
        z: z + rnd.range(-0.7, 0.7),
        size: size * rnd.range(0.7, 1.3),
        alpha: 0.22,
        color: 0xff6a18,
        rot: rnd() * 6.283,
        phase: rnd() * 6.283,
        rise: 0.9,
        drift: 0.1,
        additive: true,
        flicker: true,
      });
    }
  }

  update(dt) {
    this.t += dt;
    const t = this.t;
    for (const p of this.persistent) {
      const wob = Math.sin(t * 0.5 + p.phase);
      const rise = p.y + (t * p.rise) % 6;
      const alpha = p.alpha * (p.flicker ? (0.65 + 0.35 * Math.sin(t * 9 + p.phase)) : 1);
      const size = p.size * (p.flicker ? (0.85 + 0.15 * Math.sin(t * 7 + p.phase)) : 1);
      const batch = p.additive ? this.fire : this.smoke;
      batch.add(
        p.x + wob * p.drift,
        rise,
        p.z + Math.cos(t * 0.4 + p.phase) * p.drift,
        size,
        alpha,
        p.color,
        p.rot + t * 0.05,
      );
    }
    // short-lived effects
    for (let i = this.dynamic.length - 1; i >= 0; i--) {
      const p = this.dynamic[i];
      p.life -= dt;
      if (p.life <= 0) { this.dynamic.splice(i, 1); continue; }
      const k = p.life / p.maxLife;
      if (p.vx) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 2.5 * dt; }
      const alpha = p.alpha * (p.flicker ? k : Math.min(1, k * 1.6));
      const batch = p.additive ? this.fire : this.smoke;
      batch.add(p.x, p.y, p.z, p.size * (p.grow ? 1 + (1 - k) * p.grow : 1), alpha, p.color, p.rot);
    }

    // order pings: expand outward and fade
    for (const p of this.pings) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.mesh.visible = false; continue; }
      const k = p.life / 0.65;           // 1 -> 0
      const grow = 1 + (1 - k) * 2.6;
      p.mesh.scale.setScalar(grow);
      p.mesh.material.opacity = 0.9 * k * k;
    }

    // tracers
    const arr = this.tracerGeo.attributes.position.array;
    for (let i = 0; i < this.tracerCount; i++) {
      const tr = this.tracers[i];
      const o = i * 6;
      if (!tr || tr.life <= 0) {
        arr[o] = 0; arr[o + 1] = -50; arr[o + 2] = 0;
        arr[o + 3] = 0; arr[o + 4] = -50; arr[o + 5] = 0;
        continue;
      }
      tr.life -= dt;
      arr[o] = tr.x0; arr[o + 1] = tr.y0; arr[o + 2] = tr.z0;
      arr[o + 3] = tr.x1; arr[o + 4] = tr.y1; arr[o + 5] = tr.z1;
    }
    this.tracerGeo.attributes.position.needsUpdate = true;

    this.smoke.commit();
    this.fire.commit();
    this.dust.commit();
  }
}
