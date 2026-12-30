import * as THREE from 'three';
import { CAMERA } from '../config.js';

export class Input {
  constructor({ canvas, rig, world, hud, abilities, effects, onSelectChange, onDelegationChange, onGlobalDelegation }) {
    this.canvas = canvas;
    this.rig = rig;
    this.world = world;
    this.hud = hud;
    this.abilities = abilities;
    this.effects = effects;
    this.onSelectChange = onSelectChange;
    this.onDelegationChange = onDelegationChange;
    this.onGlobalDelegation = onGlobalDelegation;
    this.keys = new Set();
    this.drag = null;
    this.panning = null;
    this.attackMove = false;
    this.pointer = { x: 0, y: 0 };
    this.selectionRect = null;
    this.pointers = new Map();
    this.pinch = null;
    this.longPress = null;
    this.longPressed = false;

    canvas.style.touchAction = 'none';

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', this.onPointerDown.bind(this));
    window.addEventListener('pointermove', this.onPointerMove.bind(this));
    window.addEventListener('pointerup', this.onPointerUp.bind(this));
    canvas.addEventListener('wheel', this.onWheel.bind(this), { passive: false });
    window.addEventListener('keydown', this.onKeyDown.bind(this));
    window.addEventListener('keyup', this.onKeyUp.bind(this));
  }

  ndc(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 2 - 1,
      y: -((e.clientY - r.top) / r.height) * 2 + 1,
    };
  }

  ground(e) {
    return this.rig.screenToGround(this.ndc(e), 0);
  }

  onPointerDown(e) {
    const g = this.ground(e);
    if (e.pointerType === 'touch') {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
      if (this.pointers.size === 2) {
        // two fingers: pinch zoom + pan, and drop any one-finger gesture in progress
        this.cancelLongPress();
        this.drag = null;
        this.selectionRect = null;
        const pts = [...this.pointers.values()];
        this.pinch = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
          cx: (pts[0].x + pts[1].x) / 2,
          cy: (pts[0].y + pts[1].y) / 2,
          vh: this.rig.viewHeight,
          target: { x: this.rig.target.x, z: this.rig.target.y },
        };
        e.preventDefault();
        return;
      }
      if (this.pointers.size === 1 && !this.abilities?.targeting) {
        // one finger held still = move order (touch stand-in for right click)
        const gp = g ? { x: g.x, z: g.z } : null;
        const px = e.clientX, py = e.clientY;
        this.hud?.holdStart?.(px, py);
        this.longPress = setTimeout(() => {
          this.longPress = null;
          this.longPressed = true;
          this.drag = null;
          this.selectionRect = null;
          if (gp) this.issueMove(gp);
          this.hud?.holdEnd?.(!!gp);
        }, 550);
      }
    }
    if (e.button === 1) {
      this.panning = { x: e.clientX, y: e.clientY, target: { x: this.rig.target.x, z: this.rig.target.y } };
      e.preventDefault();
      return;
    }
    if (e.button === 2) {
      if (g) this.issueMove(g);
      return;
    }
    if (e.button === 0) {
      if (this.abilities?.targeting) {
        if (g) this.abilities.confirm(g.x, g.z);
        return;
      }
      this.drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, shift: e.shiftKey, moved: false };
    }
  }

  onPointerMove(e) {
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
    if (e.pointerType === 'touch' && this.pointers.has(e.pointerId)) {
      const p = this.pointers.get(e.pointerId);
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.longPress && Math.hypot(p.x - p.x0, p.y - p.y0) > 10) this.cancelLongPress();
    }
    if (this.pinch && this.pointers.size >= 2) {
      const pts = [...this.pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const cx = (pts[0].x + pts[1].x) / 2;
      const cy = (pts[0].y + pts[1].y) / 2;
      if (dist > 1 && this.pinch.dist > 1) {
        this.rig.viewHeight = Math.max(CAMERA.minViewHeight, Math.min(CAMERA.maxViewHeight,
          this.pinch.vh * (this.pinch.dist / dist)));
      }
      const scale = this.rig.viewHeight / this.canvas.clientHeight;
      const right = this.rig.groundRight;
      const fwd = this.rig.groundForward;
      const dx = cx - this.pinch.cx;
      const dy = cy - this.pinch.cy;
      this.rig.setTarget(
        this.pinch.target.x - (right.x * dx + fwd.x * -dy) * scale,
        this.pinch.target.z - (right.y * dx + fwd.y * -dy) * scale,
      );
      return;
    }
    if (this.abilities?.targeting) {
      const g = this.ground(e);
      if (g) this.abilities.updatePreview(g.x, g.z);
    }
    if (this.panning) {
      const dx = e.clientX - this.panning.x;
      const dy = e.clientY - this.panning.y;
      const scale = this.rig.viewHeight / this.canvas.clientHeight;
      const right = this.rig.groundRight;
      const fwd = this.rig.groundForward;
      this.rig.setTarget(
        this.panning.target.x - (right.x * dx + fwd.x * -dy) * scale,
        this.panning.target.z - (right.y * dx + fwd.y * -dy) * scale,
      );
      return;
    }
    if (this.drag) {
      this.drag.x1 = e.clientX;
      this.drag.y1 = e.clientY;
      const dist = Math.hypot(this.drag.x1 - this.drag.x0, this.drag.y1 - this.drag.y0);
      if (dist > 6) this.drag.moved = true;
      if (this.drag.moved) this.selectionRect = this.dragRect();
    }
  }

  onPointerUp(e) {
    if (e.pointerType === 'touch') {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      this.cancelLongPress();
      if (this.longPressed) {
        this.longPressed = false;
        this.drag = null;
        this.selectionRect = null;
        return;
      }
    }
    if (this.panning && (e.button === 1 || e.buttons === 0)) {
      this.panning = null;
      return;
    }
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    this.selectionRect = null;
    if (e.button !== 0) return;

    if (!d.moved) {
      const g = this.ground(e);
      if (!g) return;
      // generous pick radius: an isometric click on a soldier's body lands ~1.5 m behind his feet
      const unit = this.world.unitAt(g.x, g.z, 2.0);
      if (unit) {
        this.selectSquad(unit.squad, d.shift);
      } else if (!d.shift) {
        this.clearSelection();
      }
      return;
    }
    // box select
    const rect = this.dragRect(d);
    const team = 'player';
    const corners = [
      this.rig.screenToGround(this.ndcPoint(rect.x0, rect.y0), 0),
      this.rig.screenToGround(this.ndcPoint(rect.x1, rect.y0), 0),
      this.rig.screenToGround(this.ndcPoint(rect.x0, rect.y1), 0),
      this.rig.screenToGround(this.ndcPoint(rect.x1, rect.y1), 0),
    ].filter(Boolean);
    if (!corners.length) return;
    const minX = Math.min(...corners.map((c) => c.x));
    const maxX = Math.max(...corners.map((c) => c.x));
    const minZ = Math.min(...corners.map((c) => c.z));
    const maxZ = Math.max(...corners.map((c) => c.z));
    const units = this.world.unitsInRect(minX, minZ, maxX, maxZ, team);
    if (!d.shift) this.clearSelection();
    const squads = new Set(units.map((u) => u.squad));
    for (const s of squads) this.selectSquad(s, true);
  }

  ndcPoint(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * 2 - 1,
      y: -((clientY - r.top) / r.height) * 2 + 1,
    };
  }

  dragRect(d = this.drag) {
    return {
      x0: Math.min(d.x0, d.x1),
      y0: Math.min(d.y0, d.y1),
      x1: Math.max(d.x0, d.x1),
      y1: Math.max(d.y0, d.y1),
    };
  }

  selectSquad(squad, additive = false) {
    if (!additive) this.clearSelection();
    squad.selected = true;
    for (const u of squad.units) u.selected = u.alive;
    this.onSelectChange?.();
  }

  clearSelection() {
    for (const s of this.world.squads) {
      s.selected = false;
      for (const u of s.units) u.selected = false;
    }
    this.onSelectChange?.();
  }

  issueMove(g) {
    const selected = this.world.squads.filter((s) => s.selected);
    if (!selected.length) return;
    // any manual order takes the squad back from delegation immediately
    for (const s of selected) if (s.delegated) { s.delegated = false; this.onSelectChange?.(); }
    // spread multiple squads around the click point
    this.effects?.orderPing(g.x, g.z, 0x9fd8ff);
    const n = selected.length;
    const cols = Math.ceil(Math.sqrt(n));
    selected.forEach((s, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const ox = (c - (cols - 1) / 2) * 6.5;
      const oz = (r - Math.ceil(n / cols) / 2 + 0.5) * 6.5;
      this.world.issueMove(s, g.x + ox, g.z + oz);
    });
  }

  cancelLongPress() {
    if (this.longPress) this.hud?.holdEnd?.(false);
    if (this.longPress) {
      clearTimeout(this.longPress);
      this.longPress = null;
    }
  }

  onWheel(e) {
    e.preventDefault();
    const g = this.ground(e);
    const factor = e.deltaY > 0 ? 1 / CAMERA.zoomStep : CAMERA.zoomStep;
    this.rig.zoomAt(factor, g);
  }

  onKeyDown(e) {
    this.keys.add(e.code);
    if (e.code === 'Space') {
      e.preventDefault();
      const sel = this.world.squads.filter((s) => s.selected);
      if (sel.length) {
        const c = sel[0].center;
        this.rig.setTarget(c.x, c.z);
      } else {
        this.rig.setTarget(-40, 0);
      }
    }
    if (e.code === 'Escape') this.clearSelection();
    if (e.code === 'KeyQ') this.abilities?.beginTargeting('strike');
    if (e.code === 'KeyW') this.abilities?.beginTargeting('smoke');
    if (e.code === 'KeyE') this.abilities?.beginTargeting('drone');
    if (e.code === 'Escape') this.abilities?.cancelTargeting();
    // F delegates: D is the camera-pan key (WASD), so it cannot also toggle delegation
    if (e.code === 'KeyF') this.toggleDelegation();
    if (e.code === 'KeyG') this.toggleGlobalDelegation();
    if (e.code === 'Tab') {
      // cycle through player squads one at a time: the fastest way to visit 21 squads
      e.preventDefault();
      const squads = this.world.squads.filter((q) => q.team === 'player' && q.alive.length);
      if (squads.length) {
        const selectedCount = squads.filter((x) => x.selected).length;
        const cur = selectedCount === 1 ? squads.findIndex((q) => q.selected) : -1;
        const step = e.shiftKey ? -1 : 1;
        const next = cur < 0 ? (step > 0 ? 0 : squads.length - 1) : (cur + step + squads.length) % squads.length;
        this.selectSquad(squads[next]);
        this.rig.setTarget(squads[next].center.x, squads[next].center.z);
      }
    }
    // control groups: Ctrl+1~5 stores the current selection, 1~5 recalls it
    const digit = /^Digit([1-5])$/.exec(e.code);
    if (digit) {
      const n = digit[1];
      this.groups = this.groups || {};
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const sel = this.world.squads.filter((s) => s.selected);
        this.groups[n] = sel;
        this.onGroupChange?.(n, sel.length, true);
      } else {
        const grp = (this.groups[n] ?? []).filter((s) => s.alive.length);
        this.clearSelection();
        for (const sq of grp) this.selectSquad(sq, true);
        if (grp.length) this.rig.setTarget(grp[0].center.x, grp[0].center.z);
        this.onGroupChange?.(n, grp.length, false);
        this.onSelectChange?.();
      }
    }
    if (e.code === 'KeyZ') this.rig.rotate(1);
    if (e.code === 'KeyX') this.rig.rotate(-1);
  }

  // the same two toggles the F and G keys use, callable from the on-screen buttons phones need
  toggleDelegation() {
    const sel = this.world.squads.filter((s) => s.selected);
    if (!sel.length) return false;
    const on = sel.some((s) => !s.delegated);
    for (const s of sel) s.delegated = on;
    this.onDelegationChange?.(on);
    this.onSelectChange?.();
    return on;
  }

  toggleGlobalDelegation() {
    const all = this.world.squads.filter((s) => s.team === 'player');
    const on = all.some((s) => !s.delegated);
    for (const s of all) s.delegated = on;
    this.onGlobalDelegation?.(on);
    this.onDelegationChange?.(on);
    this.onSelectChange?.();
    return on;
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
  }

  update(dt) {
    let px = 0, py = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) py += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) py -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) px += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) px -= 1;
    if (px || py) {
      const len = Math.hypot(px, py) || 1;
      this.rig.panScreen(px / len, py / len, dt);
    }
  }
}
