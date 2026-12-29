import { UNIT_TYPES } from '../config.js';

const CSS = `
  #hud { position: fixed; inset: 0; pointer-events: none; font-family: 'Inter', 'Pretendard', system-ui, sans-serif;
         color: #f2ece0; text-shadow: 0 1px 2px rgba(0,0,0,0.6); user-select: none; }
  #hud .panel { position: absolute; background: linear-gradient(180deg, rgba(24,22,18,0.78), rgba(18,17,14,0.86));
                border: 1px solid rgba(226,206,166,0.22); border-radius: 6px; padding: 8px 10px;
                box-shadow: 0 6px 22px rgba(0,0,0,0.35); backdrop-filter: blur(3px); }
  #stats { top: 12px; right: 12px; font-size: 11px; line-height: 1.55; letter-spacing: 0.02em; color: #d8cfbd; min-width: 132px; }
  #stats b { color: #f6eeda; font-weight: 600; }
  #title { top: 12px; left: 12px; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #e6d9bd; }
  #title small { display: block; font-size: 10px; letter-spacing: 0.04em; color: #a89d88; text-transform: none; margin-top: 3px; }
  #title .en { color: #9d937c; font-weight: 400; letter-spacing: 0.12em; }
  #title .credit { font-size: 9px; color: #7f7768; margin-top: 4px; max-width: 320px; line-height: 1.35; }
  #selection { bottom: 14px; left: 14px; display: flex; gap: 8px; align-items: flex-end; }
  #selection .card { background: linear-gradient(180deg, rgba(30,28,23,0.9), rgba(20,19,16,0.92));
                     border: 1px solid rgba(226,206,166,0.26); border-radius: 5px; padding: 6px 9px; min-width: 96px; }
  #selection .card .t { font-size: 12px; font-weight: 600; color: #f6eeda; }
  #selection .card .s { font-size: 10px; color: #b6ab95; margin-top: 2px; }
  #selection .card .bar { height: 3px; background: rgba(255,255,255,0.12); border-radius: 2px; margin-top: 5px; overflow: hidden; }
  #selection .card .bar i { display: block; height: 100%; background: #9fd0ff; }
  #selection .cov0 { color: #e08a6a; }
  #selection .cov2 { color: #d8cf9a; }
  #selection .cov3 { color: #9fd0a0; }
  #hint { bottom: 14px; right: 14px; font-size: 11px; line-height: 1.6; color: #cbc1ad; text-align: right; }
  #hint kbd { display: inline-block; min-width: 15px; padding: 1px 4px; margin: 0 1px; font-size: 10px; text-align: center;
              background: rgba(255,255,255,0.09); border: 1px solid rgba(255,255,255,0.16); border-radius: 3px; color: #efe6d2; }
  #selrect { position: fixed; border: 1px solid rgba(159,208,255,0.9); background: rgba(159,208,255,0.12);
             pointer-events: none; display: none; }
  #loading { position: fixed; inset: 0; background: #14120f; display: flex; align-items: center; justify-content: center;
             flex-direction: column; gap: 14px; color: #e8dcc2; font-family: 'Inter', system-ui, sans-serif; z-index: 10; }
  #loading .bar { width: 220px; height: 3px; background: rgba(255,255,255,0.1); border-radius: 2px; overflow: hidden; }
  #loading .bar i { display: block; height: 100%; width: 0%; background: #e2c88a; transition: width 0.2s; }
  #loading .lbl { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: #b6a988; }
`;

export class Hud {
  constructor(world, opts = {}) {
    this.world = world;
    this.showHud = opts.showHud !== false;
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.id = 'hud';
    root.innerHTML = `
      <div id="title" class="panel">더스트라인 <span class="en">DUSTLINE</span><small>M1 전투 프로토타입</small>
        <small class="credit">3D 건물·차량 Polyfork (CC BY 4.0) · 병사 Quaternius (CC0) · 전차 32kda (CC0)</small></div>
      <div id="stats" class="panel"></div>
      <div id="selection"></div>
      <div id="hint" class="panel">
        <kbd>LMB</kbd> select / drag box &nbsp; <kbd>RMB</kbd> move<br>
        <kbd>WASD</kbd> pan &nbsp; <kbd>wheel</kbd> zoom &nbsp; <kbd>Z</kbd><kbd>X</kbd> rotate &nbsp; <kbd>Space</kbd> focus
      </div>
      <div id="selrect"></div>
    `;
    if (!this.showHud) root.style.display = 'none';
    document.body.appendChild(root);
    this.root = root;
    this.statsEl = root.querySelector('#stats');
    this.selEl = root.querySelector('#selection');
    this.rectEl = root.querySelector('#selrect');
    this.fpsAvg = 60;
    this.lastSelKey = '';
  }

  setLoading(progress, label) {
    const el = document.querySelector('#loading');
    if (!el) return;
    el.querySelector('.bar i').style.width = `${Math.round(progress * 100)}%`;
    if (label) el.querySelector('.lbl').textContent = label;
    if (progress >= 1) {
      el.style.transition = 'opacity 0.35s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 400);
    }
  }

  drawSelectionRect(rect) {
    if (!rect) {
      this.rectEl.style.display = 'none';
      return;
    }
    this.rectEl.style.display = 'block';
    this.rectEl.style.left = `${rect.x0}px`;
    this.rectEl.style.top = `${rect.y0}px`;
    this.rectEl.style.width = `${rect.x1 - rect.x0}px`;
    this.rectEl.style.height = `${rect.y1 - rect.y0}px`;
  }

  update(dt, stats = {}) {
    this.fpsAvg = this.fpsAvg * 0.92 + (1 / Math.max(dt, 0.0001)) * 0.08;
    const alive = this.world.units.filter((u) => u.alive);
    const playerUnits = alive.filter((u) => u.team === 'player');
    this.statsEl.innerHTML = `
      <b>${this.fpsAvg.toFixed(0)}</b> fps<br>
      units <b>${alive.length}</b> / ${this.world.units.length}<br>
      player <b>${playerUnits.length}</b><br>
      draws <b>${stats.calls ?? '-'}</b><br>
      tris <b>${stats.triangles ? (stats.triangles / 1000).toFixed(0) + 'k' : '-'}</b>`;
    this.renderSelection();
  }

  renderSelection() {
    const selected = this.world.squads.filter((s) => s.selected && s.alive.length);
    const key = selected.map((s) => `${s.id}:${s.alive.length}:${Math.round((s.alive[0]?.coverNow ?? 0) * 2)}:${s.alive[0]?.entrenched ? 1 : 0}`).join(',');
    if (key === this.lastSelKey) return;
    this.lastSelKey = key;
    if (!selected.length) {
      this.selEl.innerHTML = '';
      return;
    }
    this.selEl.innerHTML = selected.slice(0, 8).map((s) => {
      const men = s.alive.length;
      const total = s.type.men;
      const hp = s.alive.reduce((a, u) => a + u.hp, 0) / Math.max(1, s.alive.reduce((a, u) => a + u.maxHp, 0));
      const cover = s.alive.reduce((a, u) => a + (u.coverNow ?? 0), 0) / Math.max(1, men);
      const entrenched = s.alive.some((u) => u.entrenched);
      const coverTxt = entrenched ? '진지' : cover > 1.4 ? '완전 엄폐' : cover > 0.6 ? '부분 엄폐' : '엄폐 없음';
      const coverCls = entrenched || cover > 1.4 ? 'cov3' : cover > 0.6 ? 'cov2' : 'cov0';
      return `<div class="card">
        <div class="t">${s.type.name}</div>
        <div class="s">${men}/${total} · <span class="${coverCls}">${coverTxt}</span></div>
        <div class="bar"><i style="width:${(hp * 100).toFixed(0)}%"></i></div>
      </div>`;
    }).join('');
  }
}
