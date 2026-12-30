import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MAP, CAMERA, RNG_SEED, CAPTURE_POINTS, DIFFICULTY } from './config.js';
import { makeRng } from './rng.js';
import { createRenderer, createScene, createLighting, createComposer } from './render/stage.js';
import { CameraRig } from './render/cameraRig.js';
import { createGround, createOuterSand } from './world/terrain.js';
import { buildCity } from './world/city.js';
import { Effects } from './world/effects.js';
import {
  StaticBatch, createSandbagAssets, makeFacadeTextures, setShadows,
  finalizeInstancedProps, finalizeDecals,
} from './world/props.js';
import { NavGrid } from './sim/nav.js';
import { SightGrid, Combat } from './sim/combat.js';
import { Match } from './sim/match.js';
import { SquadAI } from './sim/delegate.js';
import { Abilities } from './sim/abilities.js';
import { Audio } from './audio/audio.js';
import { World, spawnRoster } from './sim/world.js';
import { OrderLines } from './render/orderLines.js';
import { UnitView } from './units/unitView.js';
import { Input } from './input/input.js';
import { Hud } from './ui/hud.js';

const q = new URLSearchParams(location.search);
const SHOW_HUD = q.get('hud') !== '0';

async function boot() {
  const canvas = document.querySelector('#view');
  const renderer = createRenderer(canvas);
  const scene = createScene(renderer);
  const rig = new CameraRig(window.innerWidth / window.innerHeight);
  const lighting = createLighting(scene, { x: 0, z: 0 });
  const { composer, grade } = createComposer(renderer, scene, rig.camera);

  let match = null;
  const startDiff = DIFFICULTY[q.get('diff')] || DIFFICULTY.normal;
  // freeze=1 keeps the frame loop from stepping the sim, so test harnesses control every tick
  const FROZEN = q.get('freeze') === '1';
  let started = q.get('skipintro') === '1' && !FROZEN;
  const hud = new Hud(null, {
    showHud: SHOW_HUD,
    debug: q.get('debug') === '1',
    onQueue: (typeId) => { match?.queue('player', typeId); hud.tutorialEvent('produce'); },
    onStart: () => {
      started = true; audio.init(); audio.resume();
      // first visit only: walk a new player through select, move, capture, produce, ability
      let done = false;
      try { done = localStorage.getItem('dustline.tutdone') === '1'; } catch {}
      if (!done && q.get('tutorial') !== '1') hud.startTutorial();
    },
    onAbility: (id) => {
      abilities?.beginTargeting(id);
      if (id === 'strike') {
        const _confirm = abilities.confirm.bind(abilities);
        abilities.confirm = (x, z) => {
          const r = _confirm(x, z);
          if (r !== false) hud.tutorialEvent('ability');
          return r;
        };
      }
    },
    onMinimapClick: (x, z) => { rig.setTarget(x, z); },
    onPause: () => togglePause(),
    onMute: () => toggleMute(),
    // tapping a squad card on a phone selects that squad and brings the camera to it (the touch Tab key)
    onCardClick: (id) => {
      const sq = world.squads.find((q) => q.team === 'player' && String(q.id) === String(id) && q.alive.length);
      if (!sq) return;
      input.clearSelection();
      input.selectSquad(sq);
      rig.setTarget(sq.center.x, sq.center.z);
      input.onSelectChange?.();
    },
    // phones have no F/G key, so the HUD delegation buttons call the same toggles
    onDelegate: (kind) => (kind === 'all' ? input?.toggleGlobalDelegation() : input?.toggleDelegation()),
    skipIntro: q.get('skipintro') === '1',
    forceTouch: q.get('touch') === '1',
    difficulty: startDiff.id,
    onDifficulty: (id) => {
      if (!DIFFICULTY[id]) return;
      squadAI.difficulty = DIFFICULTY[id];
      if (match) match.incomeMult.enemy = DIFFICULTY[id].incomeMult ?? 1;
    },
  });
  hud.setLoading(0.05, 'loading assets');
  if (q.get('tutorial') === '1') hud.startTutorial();

  // ---- asset loading ----
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => hud.setLoading(0.05 + 0.7 * (loaded / total), 'loading assets');
  const gltfLoader = new GLTFLoader(manager);
  const loadGLTF = (url) => gltfLoader.loadAsync(url);

  const rnd = makeRng(RNG_SEED);
  const audio = new Audio();

  scene.add(createGround(rnd));
  scene.add(createOuterSand());

  // cosmetic effects get their own stream so particles never shift gameplay randomness
  const effects = new Effects(scene, makeRng(RNG_SEED ^ 0x5bd1e995));

  const ctx = {
    scene,
    rnd,
    loadGLTF,
    effects,
    cover: [],
    obstacles: [],
    sightBlockers: [],
    buildings: [],
    hqs: [],
    sandbagAssets: createSandbagAssets(rnd),
    facadeTex: makeFacadeTextures(rnd),
    sandbagList: [],
    rubbleList: [],
    decalGeos: [],
    scorchGeos: [],
    stats: {},
    buckets: {},
    materials: {
      concrete: new THREE.MeshStandardMaterial({ color: 0x847d6f, roughness: 0.95 }),
      concreteDark: new THREE.MeshStandardMaterial({ color: 0x5f5b51, roughness: 0.98 }),
    },
  };
  const staticBatch = new StaticBatch();
  ctx.staticBatch = staticBatch;
  ctx.rubbleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  // one shared vertex-coloured mesh for all static props
  ctx.buckets.slab = staticBatch.bucket(0x6b665a);
  ctx.buckets.rail = staticBatch.bucket(0x3b3833);
  ctx.buckets.ac = staticBatch.bucket(0x8b877b);
  ctx.buckets.core = staticBatch.bucket(0x4a3f30);
  ctx.buckets.ruin = staticBatch.bucket(0x847d6f);
  ctx.buckets.rebar = staticBatch.bucket(0x5b4a3a);
  ctx.buckets.metal = staticBatch.bucket(0x5b564c);
  ctx.buckets.drum = staticBatch.bucket(0x7d5b39);
  ctx.buckets.drumGreen = staticBatch.bucket(0x4d5a4a);
  ctx.buckets.crate = staticBatch.bucket(0x8d6f47);
  ctx.buckets.barrier = staticBatch.bucket(0xb9ae95);
  ctx.buckets.pole = staticBatch.bucket(0x6a6053);
  ctx.buckets.shrub = staticBatch.bucket(0x6b6a4a);
  ctx.buckets.sandbox = staticBatch.bucket(0x9c9483);

  hud.setLoading(0.78, 'building the district');
  await buildCity(ctx);

  // finalize merged static geometry: one draw call for all static props
  finalizeInstancedProps(ctx);
  finalizeDecals(ctx);
  staticBatch.build(scene, 'static-props');

  // ---- nav ----
  const nav = new NavGrid({ size: MAP.size, cell: 0.5 });
  for (const o of ctx.obstacles) nav.addObstacle(o);
  nav.build();

  // ---- world + units ----
  const sight = new SightGrid(nav);
  for (const o of ctx.sightBlockers) sight.addRect(o);

  const world = new World({ nav, cover: ctx.cover, hqs: ctx.hqs, buildings: ctx.buildings });
  const abilities = new Abilities({ world, effects, audio, scene, rnd });
  world.combat = new Combat({ world, effects, sight, rnd, audio, abilities });
  const playerSquads = spawnRoster(world, 'player', -34, 0, 5);
  // easy sends fewer tanks, so the opening fight is not a wall for new players
  const enemyTrim = startDiff.id === 'easy' ? { tank: 2 } : null;
  const enemySquads = spawnRoster(world, 'enemy', 34, 0, 5, enemyTrim);

  const swatGltf = await loadGLTF('assets/umm/Individual%20Characters/glTF/Swat.gltf');
  const tankGltf = await loadGLTF('assets/heavy-tank/heavy_tank00.glb');
  hud.setLoading(0.95, 'spawning units');

  const unitView = new UnitView({ scene, world, swatGltf, tankGltf, rnd });
  const orderLines = new OrderLines(scene);

  match = new Match({ world, effects, rnd, scene, audio });
  {
    const _matchUpdate = match.update.bind(match);
    match.update = (dt) => {
      _matchUpdate(dt);
      if (hud.tutStep() === 'capture') {
        const p = match.points.find((p) => p.id === 'A');
        if (p && (p.owner === 'player' || p.progress > 0.02)) hud.tutorialEvent('capture');
      }
    };
    const _issueMove = world.issueMove.bind(world);
    world.issueMove = (s, x, z) => {
      if (s && s.team === 'player') hud.tutorialEvent('move');
      return _issueMove(s, x, z);
    };
  }
  const squadAI = new SquadAI({ world, match, nav, rnd });
  hud.groupsFn = () => input.groups || {};
  squadAI.difficulty = startDiff;
  match.incomeMult.enemy = startDiff.incomeMult ?? 1;
  for (const s of world.squads) if (s.team === 'enemy') s.delegated = true;
  match.autoDelegate = (team) => team === 'enemy' || squadAI.global;
  match.onCapture = (p, team) => hud.flashCapture(p, team);

  hud.world = world;
  hud.setLoading(1, 'ready');

  const input = new Input({
    canvas,
    rig,
    world,
    hud,
    effects,
    onSelectChange: () => { hud.renderSelection(); hud.tutorialEvent('select'); },
    onGroupChange: (n, count, saved) => {
      hud.showToast(saved ? `그룹 ${n}에 ${count}분대 저장` : count ? `그룹 ${n} · ${count}분대` : `그룹 ${n} 비어 있음`, 1.6);
    },
    onDelegationChange: (on) => hud.flashDelegation?.(on),
    onGlobalDelegation: (on) => { squadAI.global = on; },
    abilities,
  });

  // ---- camera start ----
  const startTx = parseFloat(q.get('tx') ?? '-26');
  const startTz = parseFloat(q.get('tz') ?? '0');
  rig.setTarget(startTx, startTz);
  if (q.get('vh')) {
    rig.viewHeight = parseFloat(q.get('vh'));
    rig.apply();
  }
  if (q.get('yaw')) {
    rig.yaw = parseFloat(q.get('yaw'));
    rig.apply();
  }

  // ---- resize ----
  // audio needs a user gesture
  const unlockAudio = () => { audio.init(); audio.resume(); };
  window.addEventListener('pointerdown', unlockAudio, { once: false });
  window.addEventListener('keydown', (e) => {
    unlockAudio();
    if (e.code === 'KeyM') toggleMute();
  });

  const onResize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    rig.setAspect(w / h);
  };
  window.addEventListener('resize', onResize);
  onResize();

  // ---- loop ----
  let last = performance.now();
  let acc = 0;
  const clock = { fps: 60 };
  const stats = { calls: 0, triangles: 0 };

  renderer.info.autoReset = false;
  let paused = false;
  let endCam = false;
  function toggleMute() {
    audio.setMuted(!audio.muted);
    hud.setMuted?.(audio.muted);
  }
  function togglePause() {
    if (!started) return;
    paused = !paused;
    hud.setPaused(paused);
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'p') togglePause();
    if (k === 'r') location.reload();
  });

  // footsteps: one tick per moving infantry squad, throttled and distance-weighted
  let stepTimer = 0;
  const stepNext = new Map();
  function footstepTick(dt) {
    stepTimer -= dt;
    if (stepTimer > 0) return;
    stepTimer = 0.18;
    const focusX = rig.target.x;
    const focusZ = rig.target.y;
    let played = 0;
    for (const s of world.squads) {
      if (played >= 1) break;
      if (!s.alive.length || s.type.vehicle) continue;
      const next = stepNext.get(s) || 0;
      if (performance.now() < next) continue;
      let moving = 0;
      for (const u of s.alive) if (u.moving) moving++;
      if (moving < 2) continue;
      const d = Math.hypot(s.center.x - focusX, s.center.z - focusZ);
      if (d > 46) continue;
      const near = 1 - d / 46;
      stepNext.set(s, performance.now() + 340 + Math.random() * 260);
      audio.step(0.25 + near * 0.75);
      played++;
    }
  }

  // contact watcher: one stinger and toast when shooting starts, re-armed after a lull
  let lastShots = 0, engaged = false, lastCombatAt = -1e9;
  function contactWatch(now) {
    const c = world.combat;
    if (!c) return;
    if (c.shots > lastShots) { lastShots = c.shots; lastCombatAt = now; }
    const hot = now - lastCombatAt < 1200;
    if (hot && !engaged) {
      engaged = true;
      audio.engagement?.();
      if (match && match.time > 6) hud.showToast?.('교전 시작 — 적과 접촉했습니다', 1.8);
    } else if (!hot && engaged && now - lastCombatAt > 8000) {
      engaged = false;
    }
  }

  let frameCount = 0;
  // presentation-only per-frame work: end camera pull-back, tank engine rumble
  function presentation(dt) {
    const over = !!match && match.state !== 'playing';
    if (over && !endCam) endCam = true;
    if (over && endCam) rig.viewHeight += (Math.max(52, rig.viewHeight) - rig.viewHeight) * Math.min(1, dt * 1.6);
    if (audio.ctx) {
      // nearest live tank drives the engine rumble, with a soft falloff so it fades instead of cutting out
      let best = 1e9;
      for (const u of world.units) {
        if (!u.alive || !u.type.vehicle) continue;
        const d = Math.hypot(u.x - rig.target.x, u.z - rig.target.y);
        if (d < best) best = d;
      }
      const range = 90;
      const near = Math.max(0, 1 - Math.min(1, best / range));
      audio.setEngine(Math.pow(near, 1.6));
      audio.ambientTick(dt);
      footstepTick(dt);
    }
  }

  // full delegation also fires commander abilities at dense enemy clusters
  let cmdTimer = 10;
  function commanderAI(dt) {
    if (!squadAI.global) return;
    cmdTimer -= dt;
    if (cmdTimer > 0) return;
    cmdTimer = 13;
    if (!abilities.ready('strike')) return;
    let best = null;
    for (const u of world.units) {
      if (!u.alive || u.team !== 'enemy') continue;
      let n = 0, sx = 0, sz = 0;
      for (const o of world.units) {
        if (!o.alive || o.team !== 'enemy') continue;
        if (Math.hypot(o.x - u.x, o.z - u.z) <= 6) { n++; sx += o.x; sz += o.z; }
      }
      if (n >= 4 && (!best || n > best.n)) best = { n, x: sx / n, z: sz / n };
    }
    if (!best) return;
    const near = world.squads.some((s) => s.team === 'player' && s.alive.length &&
      Math.hypot(s.alive[0].x - best.x, s.alive[0].z - best.z) < 45);
    if (!near) return;
    if (abilities.beginTargeting('strike')) abilities.confirm(best.x, best.z);
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    frameCount++;
    contactWatch(performance.now());
    if (window.__game) window.__game.frames = frameCount;
    renderer.info.reset();

    input.update(dt);
    const over = !!match && match.state !== 'playing';
    if (started && !paused && !over) {
      world.update(dt);
      match.update(dt);
      squadAI.update(dt);
      abilities.update(dt);
      commanderAI(dt);
    }
    presentation(dt);
    unitView.update(dt, rig.camera, rig.target);
    orderLines.update(world);
    effects.update(dt);

    grade.uniforms.time.value = now / 1000;
    composer.render();

    stats.calls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    hud.drawSelectionRect(input.selectionRect);
    hud.update(dt, stats);
    hud.renderMatch(match);
    hud.threatWatch(match, dt);
    hud.renderAbilities(abilities);
    hud.renderMinimap(world, match, rig, dt);

    window.__ready = true;
    requestAnimationFrame(frame);
  }
  // gameplay randomness starts from a fixed point so a load is reproducible.
  // (Reseeding inside frame() reset the stream every frame, which repeated the
  // same draws - hit rolls and effect jitter - at the start of each frame.)
  rnd.reseed(RNG_SEED);
  requestAnimationFrame(frame);
  window.__frameErrors = [];
  window.addEventListener('error', (e) => window.__frameErrors.push(String(e.message)));

  window.__game = {
    rig, world, unitView, renderer, scene, camera: rig.camera, input, hud, nav, effects, stats,
    get match() { return match; },
    squadAI, audio, abilities, rnd, presentation, commanderAI,
    // test hook: a fixed start for the commander's ability timer, so a seeded run replays identically
    resetCommander() { cmdTimer = 10; },
    squadCount: { player: playerSquads.length, enemy: enemySquads.length },
    moveAll(x, z) {
      for (const s of world.squads.filter((s) => s.team === 'player')) world.issueMove(s, x, z);
    },
    selectAll() {
      for (const s of world.squads.filter((s) => s.team === 'player')) input.selectSquad(s, true);
    },
    setShot(tx, tz, vh, yaw) {
      if (tx !== undefined) rig.target.x = tx;
      if (tz !== undefined) rig.target.y = tz;
      if (vh !== undefined) rig.viewHeight = vh;
      if (yaw !== undefined) rig.yaw = yaw;
      rig.clamp();
      rig.apply();
    },
    frames: 0,
    statsNow: () => ({ fps: hud.fpsAvg, calls: stats.calls, triangles: stats.triangles, units: world.units.length, frames: window.__game ? window.__game.frames : 0 }),
  };
}

boot().catch((e) => {
  console.error(e);
  const el = document.querySelector('#loading .lbl');
  if (el) el.textContent = `error: ${e.message}`;
  window.__error = String(e);
});
