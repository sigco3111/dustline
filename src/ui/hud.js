import { UNIT_TYPES, VICTORY } from '../config.js';

// one-letter type marks on the squad cards, so a mixed selection is scannable without reading names
const TYPE_GLYPH = { rifle: '소', mg: '기', at: '대', mortar: '박', tank: '전' };
// hover hint on the production buttons: what the unit is for, not just its price
// phones get the short unit names, so the five production buttons still fit one row
// phones get short ability labels; the full names stay on desktop
const ABILITY_SHORT = { strike: '지원', smoke: '연막', drone: '전차' };
const TYPE_SHORT = { rifle: '소총', mg: '기관총', at: '대전차', mortar: '박격포', tank: '전차' };
const TYPE_ROLE = {
  rifle: '근거리 주력 · 엄폐를 활용합니다',
  mg: '원거리 제압 · 자리 잡는 데 1.2초',
  at: '대전차 · 차량에 강함 · 자리 잡는 데 1.2초',
  mortar: '곡사 지원 · 엄폐를 무시 · 자리 잡는 데 2.5초',
  tank: '차량 · 체력 900 · 인구 8',
};

const CSS = `
  #hud { position: fixed; inset: 0; pointer-events: none; font-family: 'Inter', 'Pretendard', system-ui, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif;
         /* Korean breaks between words, not inside them: keep-all stops one syllable from landing alone on a line */
         word-break: keep-all; overflow-wrap: break-word;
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
  #selection { position: absolute; bottom: 152px; left: 14px; display: flex; flex-wrap: wrap; gap: 8px;
               align-items: flex-end; z-index: 5; max-width: calc(100vw - 28px); }
  #selection .card { background: linear-gradient(180deg, rgba(30,28,23,0.9), rgba(20,19,16,0.92));
                     border: 1px solid rgba(226,206,166,0.26); border-radius: 5px; padding: 6px 9px; min-width: 96px; }
  #selection .card .t { font-size: 12px; font-weight: 600; color: #f6eeda; }
  #selection .card .s { font-size: 10px; color: #b6ab95; margin-top: 2px; }
  #selection .card .bar { height: 3px; background: rgba(255,255,255,0.12); border-radius: 2px; margin-top: 5px; overflow: hidden; }
  #selection .card .bar i { display: block; height: 100%; background: #9fd0a0; transition: width 0.15s linear; }
  #selection .card .bar.mid i { background: #e0c07a; }
  #selection .card .bar.low i { background: #e08a6a; }
  /* one colour per unit type, shared by the squad cards and the production row so the two read as one system */
  #hud .tchip { display: inline-flex; align-items: center; justify-content: center; width: 17px; height: 17px;
                margin-right: 5px; border-radius: 3px; font-size: 11px; font-weight: 700; color: #14120d;
                vertical-align: -3px; border: 1px solid rgba(0,0,0,0.4); flex: 0 0 auto; }
  #hud .tchip.rifle { background: #5f8fd6; }
  #hud .tchip.mg { background: #d99a4a; }
  #hud .tchip.at { background: #cf6f57; }
  #hud .tchip.mortar { background: #9b78d4; }
  #hud .tchip.tank { background: #56bfa6; }
  /* narrow phones: tighter cards so the row never runs under the minimap */
  #selection .cov0 { color: #e08a6a; }
  #selection .cov2 { color: #d8cf9a; }
  #selection .cov3 { color: #9fd0a0; }
  #selection .grp { display: inline-block; margin-right: 4px; padding: 0 4px; border-radius: 3px;
                    font-size: 9px; font-weight: 700; color: #f4ead4; background: rgba(226,200,138,0.26);
                    border: 1px solid rgba(226,200,138,0.45); }
  #selection .ord { display: inline-block; margin-left: 4px; padding: 0 4px; border-radius: 3px;
                  font-size: 9px; font-weight: 600; color: #cfe3ff; background: rgba(110,150,210,0.22);
                  border: 1px solid rgba(140,180,235,0.35); }
  #selection .ord.fight { color: #ffd7b0; background: rgba(220,120,70,0.28); border-color: rgba(255,160,110,0.5); }
  #selection .deleg { display: inline-block; margin-left: 4px; padding: 0 4px; border-radius: 3px;
                      background: rgba(226,200,138,0.22); border: 1px solid rgba(226,200,138,0.45);
                      color: #e8d7a4; font-size: 9px; }
  #toast { position: absolute; top: 62px; left: 50%; transform: translateX(-50%); padding: 5px 12px;
           background: rgba(24,22,18,0.86); border: 1px solid rgba(226,206,166,0.3); border-radius: 4px;
           font-size: 11px; color: #efe6d2; opacity: 0; transition: opacity 0.25s; }
  #hint { bottom: 14px; right: 14px; font-size: 11px; line-height: 1.6; color: #cbc1ad; text-align: right; }
  #hint kbd { display: inline-block; min-width: 15px; padding: 1px 4px; margin: 0 1px; font-size: 10px; text-align: center;
              background: rgba(255,255,255,0.09); border: 1px solid rgba(255,255,255,0.16); border-radius: 3px; color: #efe6d2; }
  #top { top: 12px; left: 50%; transform: translateX(-50%); display: flex; gap: 16px; font-size: 12px; align-items: center; }
  #top span { white-space: nowrap; }
  #top .lbl { color: #a89d88; font-size: 10px; letter-spacing: 0.08em; margin-right: 3px; }
  #top b { color: #f6eeda; font-size: 13px; }
  #top .inc { color: #9fd0a0; font-size: 10px; margin-left: 3px; }
  #top .mode { white-space: nowrap; }
  #top .mode b { color: #ffd9a0; font-size: 12px; }
  #top .mode .inc { color: #a89d88; }
  #top .score { color: #e6d9bd; }
  #top .inc.e { color: #e6a07a; }
  #top .pts { display: flex; gap: 4px; margin-left: 6px; }
  #top .pt { width: 18px; height: 18px; border-radius: 3px; border: 1px solid rgba(226,206,166,0.3);
             font-size: 10px; display: flex; align-items: center; justify-content: center; color: #1a1815; background: #8c8272; }
  #top .pt.player { background: #6fa8ff; }
  #top .pt.enemy { background: #ff7a5a; }
  #top .timer { color: #cbc1ad; font-variant-numeric: tabular-nums; }
  #abilities { position: absolute; bottom: 92px; left: 14px; display: flex; gap: 6px; pointer-events: auto; }
  #abilities button { background: linear-gradient(180deg, rgba(40,36,30,0.94), rgba(22,20,17,0.94));
                      border: 1px solid rgba(226,206,166,0.3); border-radius: 5px; color: #efe6d2;
                      font-family: inherit; font-size: 11px; padding: 6px 10px; cursor: pointer; min-width: 96px; text-align: left; }
  #abilities button .k { display: inline-block; margin-right: 5px; padding: 0 4px; border-radius: 3px;
                         background: rgba(255,255,255,0.1); font-size: 10px; color: #e8dcc2; }
  #abilities button.cool { opacity: 0.45; cursor: default; }
  /* phones have no F/G key, so delegation gets its own two buttons next to the abilities */
  #touchcmd { position: absolute; bottom: 92px; right: 14px; display: none; gap: 6px; pointer-events: auto; }
  #touchcmd button { background: linear-gradient(180deg, rgba(40,36,30,0.94), rgba(22,20,17,0.94));
                     border: 1px solid rgba(226,206,166,0.35); border-radius: 5px; color: #efe6d2;
                     font-family: inherit; font-size: 11px; padding: 7px 12px; cursor: pointer; }
  #touchcmd button.on { background: rgba(226,200,138,0.9); color: #1b1915; border-color: #e2c88a; }
  body.touch #touchcmd { display: flex; }
  /* phones have no P key either: a small pause button in the corner, and tapping the overlay resumes */
  #pausebtn { position: absolute; top: 10px; right: 10px; display: none; padding: 5px 9px; border-radius: 5px;
              font-family: inherit; font-size: 10.5px; color: #efe6d2; background: rgba(24,22,18,0.86);
              border: 1px solid rgba(226,206,166,0.35); pointer-events: auto; cursor: pointer; }
  #mutebtn { position: absolute; top: 46px; right: 10px; display: none; padding: 4px 9px; border-radius: 5px;
             font-family: inherit; font-size: 11px; color: #efe6d2; background: rgba(24,22,18,0.86);
             border: 1px solid rgba(226,206,166,0.35); pointer-events: auto; cursor: pointer; }
  #mutebtn.off { color: #e08a6a; text-decoration: line-through; border-color: rgba(224,138,106,0.6); }
  body.touch #selection .card { pointer-events: auto; cursor: pointer; }
  /* touch targets are sized for a thumb on every touch device, not just narrow ones */
  body.touch #pausebtn, body.touch #mutebtn { padding: 8px 10px; font-size: 11px; }
  body.touch #touchcmd button { padding: 10px 14px; font-size: 11px; }
  body.touch #end button { min-height: 44px; padding: 12px 18px; }
  body.touch #pausebtn { display: block; }
  body.touch #mutebtn { display: block; }
  #pause { cursor: pointer; }
  /* touch move order: a ring fills while the finger is held, then flashes where the order landed */
  #holdring { position: absolute; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%;
              border: 2px solid rgba(226,200,138,0.9); opacity: 0; pointer-events: none; }
  #holdring.on { animation: holdgrow 0.55s linear forwards; }
  #holdring.flash { animation: holdflash 0.4s ease-out forwards; }
  @keyframes holdgrow { from { transform: scale(0.35); opacity: 0.8; } to { transform: scale(1); opacity: 1; } }
  @keyframes holdflash {
    from { transform: scale(1); opacity: 0.9; background: rgba(226,200,138,0.30); }
    to { transform: scale(1.6); opacity: 0; background: rgba(226,200,138,0); }
  }
  #abilities button .cd { color: #d8c88f; font-size: 10px; }
  #prod { bottom: 14px; left: 50%; transform: translateX(-50%); display: flex; gap: 6px; pointer-events: auto; }
  #prod button { flex: 0 0 auto; white-space: nowrap; background: linear-gradient(180deg, rgba(44,40,33,0.95), rgba(26,24,20,0.95));
                 border: 1px solid rgba(226,206,166,0.3); border-radius: 5px; color: #efe6d2;
                 font-family: inherit; font-size: 11px; padding: 5px 9px; cursor: pointer; min-width: 74px; text-align: left; }
  #prod button:hover { border-color: rgba(240,220,180,0.6); background: rgba(60,54,44,0.95); }
  #prod button:disabled { opacity: 0.42; cursor: default; }
  #prod button .cost { color: #d8c88f; font-size: 10px; }
  #prod button .pop { color: #9c9382; font-size: 10px; }
  #prod .queue { display: flex; gap: 3px; align-items: center; margin-left: 6px; }
  #prod .qi { width: 26px; height: 26px; border: 1px solid rgba(226,206,166,0.35); border-radius: 4px;
              font-size: 9px; display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden; color: #e6d9bd; }
  #prod .qi i { position: absolute; bottom: 0; left: 0; height: 3px; background: #e2c88a; }
  #prod button { display: flex; align-items: center; gap: 5px; }
  #prod button .txt { display: flex; flex-direction: column; line-height: 1.35; }
  #prod button .nm-s { display: none; }
  #prod .qi.rifle { border-color: #5f8fd6; } #prod .qi.rifle i { background: #5f8fd6; }
  #prod .qi.mg { border-color: #d99a4a; } #prod .qi.mg i { background: #d99a4a; }
  #prod .qi.at { border-color: #cf6f57; } #prod .qi.at i { background: #cf6f57; }
  #prod .qi.mortar { border-color: #9b78d4; } #prod .qi.mortar i { background: #9b78d4; }
  #prod .qi.tank { border-color: #56bfa6; } #prod .qi.tank i { background: #56bfa6; }
  #intro { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
           background: radial-gradient(ellipse at center, rgba(12,10,8,0.72), rgba(8,7,6,0.92)); pointer-events: auto; }
  #intro .box { width: 520px; padding: 26px 30px 24px; background: linear-gradient(180deg, rgba(30,27,22,0.96), rgba(18,17,14,0.97));
                border: 1px solid rgba(226,206,166,0.28); border-radius: 8px; box-shadow: 0 20px 60px rgba(0,0,0,0.55); }
  #intro h1 { margin: 0 0 2px; font-size: 26px; letter-spacing: 0.16em; color: #f4ead4; font-weight: 600; }
  #intro h1 span { font-size: 12px; letter-spacing: 0.24em; color: #9d937c; margin-left: 8px; }
  #intro p { margin: 10px 0 0; font-size: 12.5px; line-height: 1.75; color: #d3c8b2; }
  #intro .keys { display: grid; grid-template-columns: auto 1fr; gap: 5px 12px; margin-top: 14px; font-size: 11.5px; color: #c2b7a1; }
  #intro .keys b { color: #efe6d2; font-weight: 600; white-space: nowrap; }
  #intro .diff { display: flex; gap: 6px; margin-top: 14px; }
  #intro .diff button { flex: 1; padding: 7px; font-family: inherit; font-size: 11.5px; color: #d3c8b2;
                        background: rgba(255,255,255,0.06); border: 1px solid rgba(226,206,166,0.28);
                        border-radius: 4px; cursor: pointer; }
  #intro .diff button.on { background: #e2c88a; color: #1b1915; border-color: #e2c88a; }
  #intro button { margin-top: 18px; width: 100%; padding: 11px; font-family: inherit; font-size: 13.5px;
                  letter-spacing: 0.1em; color: #1b1915; background: #e2c88a; border: none; border-radius: 5px; cursor: pointer; }
  #intro button:hover { background: #f0d99f; }
  #end { position: absolute; inset: 0; display: none; align-items: center; justify-content: center;
         flex-direction: column; gap: 14px; background: rgba(10,9,7,0.62); pointer-events: auto; }
  #end.show { display: flex; }
  /* the match is over: the play HUD (cards, production, touch buttons, tutorial, toast) would only clutter the result */
  body.ended #selection, body.ended #prod, body.ended #abilities, body.ended #touchcmd,
  body.ended #touchhint, body.ended #tut, body.ended #toast,
  body.ended #pausebtn, body.ended #mutebtn { display: none !important; }
  #end .title { font-size: 34px; letter-spacing: 0.14em; color: #f4ead4; text-transform: uppercase; }
  #end .sub { font-size: 13px; color: #cfc4ac; text-align: center; line-height: 1.85;
              background: rgba(18,16,12,0.88); border: 1px solid rgba(226,206,166,0.24);
              border-radius: 10px; padding: 14px 26px; min-width: 340px;
              box-shadow: 0 8px 28px rgba(0,0,0,0.45); }
  #end .cause { color: #e8c98f; }
  #end .rec { color: #a9d2a9; }
  #end .bars { display: flex; flex-direction: column; gap: 3px; margin: 4px 0 2px; }
  #end .bars .row { display: flex; align-items: center; gap: 6px; }
  #end .bars .id { width: 12px; font-size: 10px; color: #bdb29b; }
  #end .bars .track { position: relative; flex: 1; height: 6px; background: rgba(255,255,255,0.10);
                       border-radius: 3px; overflow: hidden; display: flex; }
  #end .bars .me { background: #6fa8ff; height: 100%; }
  #end .bars .en { background: #ff7a5a; height: 100%; }
  #end button { margin-top: 6px; padding: 9px 20px; font-family: inherit; font-size: 13px; color: #1b1915;
                background: #e2c88a; border: none; border-radius: 5px; cursor: pointer; }
  #end button:hover { background: #f0d99f; }
  #end .btns { display: flex; gap: 8px; align-items: center; }
  #end button.alt { background: rgba(38,34,28,0.92); color: #e8dcc2; border: 1px solid rgba(226,206,166,0.4); }
  #end button.alt:hover { background: rgba(54,48,39,0.95); }
  @media (max-width: 1000px), (max-height: 560px) {
    #hint { display: none; }
    #stats { display: none; }
    #intro .box { width: calc(100% - 20px); max-height: calc(100vh - 24px); overflow-y: auto; }
    #title { display: none; }
    #top { top: 8px; gap: 6px; font-size: 10.5px; max-width: calc(100vw - 16px); }
    #top .mode { display: none; }
    /* phones: the per-second rates pushed the timer off the right edge, so drop them and keep the numbers */
    #top .inc { display: none; }
    #top .pts { gap: 3px; margin-left: 2px; }
    #top .pt { width: 16px; height: 16px; font-size: 9px; }
    #top b { font-size: 12px; }
    /* leave the top-right column free for the toast, so the tutorial card never covers it */
    #tut { max-width: calc(100vw - 16px); box-sizing: border-box; }
    body #touchhint { bottom: 212px; left: 8px; transform: none; max-width: calc(100vw - 226px); }
    #minimap { width: 104px; height: 104px; right: 8px; bottom: 8px; }
    #abilities { left: 8px; bottom: 86px; gap: 4px; }
    #touchcmd { right: 8px; bottom: 86px; }
    body.touch #abilities button { min-width: 0; }
    #touchcmd button { padding: 6px 8px; font-size: 10.5px; }
    #abilities button { padding: 6px 8px; font-size: 10.5px; }
    #prod { bottom: 6px; gap: 4px; }
    #prod button { padding: 6px 8px; font-size: 10.5px; }
    #selection { bottom: 148px; left: 8px; max-width: calc(100vw - 128px); }
    #tut { left: 8px; top: 58px; width: 224px; font-size: 11px; }
    /* narrow: the tutorial sits top-left, so the toast moves to the free space on the right */
    #toast { top: 56px; left: 8px; right: auto; transform: none; max-width: calc(100vw - 64px);
             font-size: 10.5px; line-height: 1.45; text-align: left; }
    body.touch #touchhint { display: block; }
  }
  @media (max-height: 560px) {
    /* short landscape: no room under the tutorial card, so the toast moves to the top-right band
       between the top bar and the minimap, and the static help line is dropped */
    body.touch #touchhint { display: none; }
    #toast { top: 46px; left: 290px; right: auto; max-width: calc(100vw - 480px); text-align: center; }
  }
  #touchhint { display: none; position: absolute; bottom: 58px; left: 50%; transform: translateX(-50%);
    padding: 4px 10px; border-radius: 5px; background: rgba(20,18,15,0.72); font-size: 10.5px;
    color: #cbc1ad; letter-spacing: 0.02em; pointer-events: none; }
  #pause { position: absolute; inset: 0; display: none; align-items: center; justify-content: center;
    flex-direction: column; gap: 6px; background: rgba(12,11,9,0.55); z-index: 7; color: #f0e6d0;
    font-size: 22px; letter-spacing: 0.18em; }
  #pause.on { display: flex; }
  #pause small { font-size: 11px; letter-spacing: 0.1em; color: #bdb29b; }
  #tut { position: absolute; left: 14px; top: 72px; width: 272px; padding: 11px 13px 12px;
    background: linear-gradient(180deg, rgba(30,27,22,0.94), rgba(18,17,14,0.95));
    border: 1px solid rgba(226,200,138,0.5); border-radius: 8px; font-size: 12px; color: #ece3cd; display: none; z-index: 6; }
  #tut.on { display: block; }
  #tut .step { font-size: 10px; letter-spacing: 0.16em; color: #e2c88a; margin-bottom: 5px; }
  #tut .txt { line-height: 1.6; }
  #tut .bar { margin-top: 8px; height: 3px; background: rgba(255,255,255,0.12); border-radius: 2px; overflow: hidden; }
  #tut .bar i { display: block; height: 100%; width: 0; background: #e2c88a; transition: width 0.25s; }
  #tut .skip { margin-top: 7px; font-size: 10px; color: #9d937c; }
  #minimap { position: absolute; right: 14px; bottom: 134px; width: 168px; height: 168px;
             border: 1px solid rgba(226,206,166,0.3); border-radius: 4px; background: rgba(20,18,15,0.8);
             pointer-events: auto; cursor: crosshair; }
  #selrect { position: fixed; border: 1px solid rgba(159,208,255,0.9); background: rgba(159,208,255,0.12);
             pointer-events: none; display: none; }
  #loading { position: fixed; inset: 0; background: #14120f; display: flex; align-items: center; justify-content: center;
             flex-direction: column; gap: 14px; color: #e8dcc2; font-family: 'Inter', system-ui, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif; z-index: 10; }
  #loading .bar { width: 220px; height: 3px; background: rgba(255,255,255,0.1); border-radius: 2px; overflow: hidden; }
  #loading .bar i { display: block; height: 100%; width: 0%; background: #e2c88a; transition: width 0.2s; }
  #loading .lbl { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: #b6a988; }

  /* phone layout overrides live at the end so they win over the desktop rules above */
  @media (max-width: 700px) {
    #selection .card { min-width: 0; padding: 5px 7px; }
    #selection .card .t { font-size: 11px; }
    #selection .card .s { font-size: 9px; }
    #selection .card .tchip { width: 15px; height: 15px; font-size: 10px; margin-right: 4px; }
    /* the production row has to stay inside the viewport on phones */
    #prod { gap: 4px; }
    #prod button { min-width: 0; padding: 4px 6px; font-size: 10px; gap: 4px; }
    #prod button .txt { white-space: nowrap; }
    #prod button .nm { display: none; }
    #prod button .nm-s { display: inline; }
    #prod button .tchip { width: 15px; height: 15px; font-size: 10px; margin-right: 0; }
    #prod .qi { width: 22px; height: 22px; }
  }
  @media (max-width: 700px) {
    #intro .box { width: auto; max-width: calc(100vw - 24px); padding: 20px 18px 18px; }
    /* the end card had a 340px min-width that overflowed a 390px phone */
    #end .title { font-size: 26px; }
    #end .sub { min-width: 0; box-sizing: border-box; width: calc(100vw - 24px); max-width: 420px; padding: 12px 16px; font-size: 12px; }
    #end .bars .id { width: 10px; font-size: 9px; }
    /* phone touch targets: 40px+ tall so a thumb can hit them */
    #end button { padding: 12px 18px; font-size: 13px; min-height: 44px; }
    #touchcmd button { padding: 10px 14px; font-size: 11px; }
    #pausebtn, #mutebtn { padding: 8px 10px; font-size: 11px; }
    #intro h1 { font-size: 22px; }
    #intro p { font-size: 12px; }
    #intro .keys { font-size: 11px; }
  }
  @media (max-width: 380px) {
    #prod button { padding: 4px 5px; font-size: 9px; gap: 3px; }
    #prod button .tchip { display: none; }
    #prod .qi { width: 16px; height: 16px; font-size: 8px; }
    /* phones: the pause/mute column owns the top-right, so the centered top bar and the tutorial
       card stop short of it instead of running underneath */
    body.touch #top { left: 8px; transform: none; max-width: calc(100vw - 84px); }
    body #tut { left: 8px; top: 58px; width: calc(100vw - 78px); max-width: 224px; box-sizing: border-box; }
  }
  @media (max-width: 430px) {
    /* phones: no width left for the static control hint once the minimap takes the middle band */
    body.touch #touchhint { display: none; }
    #prod .pop { display: none; }
    #prod button { font-size: 9px; padding: 4px 5px; }
    #prod .qi { width: 18px; height: 18px; font-size: 8px; }
  }
`;

function mmss(sec) {
  const m = Math.floor(sec / 60), t = Math.floor(sec % 60);
  return `${m}:${String(t).padStart(2, '0')}`;
}

export class Hud {
  constructor(world, opts = {}) {
    this.world = world;
    this.showHud = opts.showHud !== false;
    // the fps / draws / tris readout is a developer overlay: off unless ?debug=1
    this.debug = opts.debug === true;
    this.forceTouch = opts.forceTouch === true;
    this.difficulty = opts.difficulty || 'normal';
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.id = 'hud';
    root.innerHTML = `
      <div id="title" class="panel">더스트라인 <span class="en">DUSTLINE</span><small>현대전 RTS · 1맵 · 5병종 · 3난이도</small>
        <small class="credit">3D 건물·차량 Polyfork (CC BY 4.0) · 병사 Quaternius (CC0) · 전차 32kda (CC0)</small></div>
      <div id="stats" class="panel"></div>
      <div id="top" class="panel"></div>
      <canvas id="minimap" width="336" height="336"></canvas>
      <div id="abilities"></div>
      <div id="touchcmd"></div>
      <button id="pausebtn" title="일시정지" aria-label="일시정지">일시</button>
      <button id="mutebtn" title="소리 끄기" aria-label="소리 끄기">소리</button>
      <div id="prod" class="panel"></div>
      <div id="selection"></div>
      <div id="hint" class="panel">
        <kbd>좌클릭</kbd> 선택 · 박스 선택 &nbsp; <kbd>우클릭</kbd> 이동<br>
        <kbd>WASD</kbd> 화면 이동 &nbsp; <kbd>휠</kbd> 확대·축소 &nbsp; <kbd>Z</kbd><kbd>X</kbd> 회전 &nbsp; <kbd>Space</kbd> 시점 집중<br>
        <kbd>Tab</kbd> 다음 분대 &nbsp; <kbd>F</kbd> 분대 위임 &nbsp; <kbd>G</kbd> 전체 위임 (수동 명령 시 즉시 복귀)<br>
        <kbd>Ctrl</kbd>+<kbd>1</kbd>~<kbd>5</kbd> 그룹 저장 &nbsp; <kbd>1</kbd>~<kbd>5</kbd> 소환<br>
        <kbd>P</kbd> 일시정지 &nbsp; <kbd>R</kbd> 재시작 &nbsp; <kbd>M</kbd> 소리
      </div>
      <div id="tut"><div class="step"></div><div class="txt"></div><div class="bar"><i></i></div>
        <div class="skip">실제 조작으로 자동 진행 · Esc 로 닫기</div></div>
      <div id="touchhint">탭 선택 · 길게 눌러 이동 · 두 손가락 확대 · 카드 탭으로 분대 전환</div>
      <div id="pause">일시정지<small>P 로 계속 · R 로 다시 시작</small></div>
      <div id="toast"></div>
      <div id="intro"><div class="box">
        <h1>더스트라인 <span>DUSTLINE</span></h1>
        <p>도심 외곽, 8~10분의 소규모 전술전. 분대를 엄폐물에 붙여 화력을 만들고 거점 A·B·C를 밀어붙여
        <b>점수 ${VICTORY.scoreToWin}</b>을 먼저 채우거나 <b>적 지휘소</b>를 부수면 승리합니다.</p>
        <div class="keys"></div>
        <div class="diff"><button data-diff="easy">쉬움</button><button data-diff="normal" class="on">보통</button><button data-diff="hard">어려움</button></div>
        <button id="startBtn">전투 시작</button>
        <button id="tutBtn">튜토리얼부터</button>
      </div></div>
      <div id="end"><div class="title"></div><div class="sub"></div>
        <div class="btns"><button data-act="again">다시 하기</button><button data-act="harder" class="alt">난이도 바꿔 다시</button></div></div>
      <div id="selrect"></div>
      <div id="holdring"></div>
    `;
    const keyRows = this.isTouch()
      ? [['탭 · 드래그', '분대 선택 · 박스 선택'], ['길게 누르기', '이동 (분대 단위)'],
         ['두 손가락', '확대 · 화면 이동'], ['분대 카드 탭', '그 분대만 선택하고 화면 이동'],
         ['위임 버튼', '선택 분대 위임'], ['전체 위임 버튼', '생산까지 AI가 지휘'],
         ['일시 · 소리', '일시정지(탭하면 재개) · 음소거']]
      : [['좌클릭 / 드래그', '분대 선택 · 박스 선택'], ['우클릭', '이동 (분대 단위)'],
         ['WASD · 휠 · Z/X', '카메라 이동 · 줌 · 회전'], ['Tab', '다음 분대로 선택 이동 (Shift+Tab 이전)'],
         ['F', '선택 분대 위임 (AI가 알아서 싸우고 점령)'], ['G', '전체 위임 (생산까지 AI가 지휘)'],
         ['M', '소리 끄기'], ['P · R', '일시정지 · 재시작']];
    root.querySelector('#intro .keys').innerHTML = keyRows.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('');
    if (this.isTouch()) document.body.classList.add('touch');
    if (!this.showHud) root.style.display = 'none';
    document.body.appendChild(root);
    this.root = root;
    this.statsEl = root.querySelector('#stats');
    if (!this.debug) this.statsEl.style.display = 'none';
    this.topEl = root.querySelector('#top');
    this.prodEl = root.querySelector('#prod');
    this.abilEl = root.querySelector('#abilities');
    this.minimap = root.querySelector('#minimap');
    this.mmCtx = this.minimap.getContext('2d');
    this.mmTimer = 0;
    this.mmOnClick = opts.onMinimapClick || null;
    this.cmdEl = root.querySelector('#touchcmd');
    this.cmdEl.innerHTML = '<button data-deleg="squad">분대 위임</button><button data-deleg="all">전체 위임</button>';
    this.cmdEl.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        const on = b.dataset.deleg === 'all' ? this.onDelegate?.('all') : this.onDelegate?.('squad');
        if (typeof on === 'boolean') b.classList.toggle('on', on);
        if (b.dataset.deleg === 'squad' && typeof on === 'boolean') {
          this.cmdEl.querySelector('[data-deleg="all"]').classList.toggle('on', false);
        }
      });
    });
    this.minimap.addEventListener('pointerdown', (e) => {
      const r = this.minimap.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width;
      const ny = (e.clientY - r.top) / r.height;
      this.mmOnClick?.(nx * 100 - 50, ny * 100 - 50);
    });
    this.abilKey = '';
    this.onAbility = opts.onAbility || null;
    this.onDelegate = opts.onDelegate || null;
    this.onPause = opts.onPause || null;
    this.onMute = opts.onMute || null;
    this.onCardClick = opts.onCardClick || null;
    this.tutEl = root.querySelector('#tut');
    window.addEventListener('resize', () => { if (this.tutActive) this.layoutTut(); });
    this.tutIndex = 0;
    this.tutActive = false;
    this.tutStepsMouse = [
      { id: 'select', text: '좌클릭 또는 드래그로 아군 분대를 선택하세요.' },
      { id: 'move', text: '우클릭으로 이동 명령. 분대는 진형을 유지한 채 이동합니다.' },
      { id: 'capture', text: '거점 A로 이동해 점령하세요. 파란 링이 점령 진행도입니다.' },
      { id: 'produce', text: '하단 소총분대 버튼으로 증원을 생산하세요.' },
      { id: 'ability', text: 'Q 로 박격포 지원을 지도에 찍어 사용하세요.' },
    ];
    this.tutStepsTouch = [
      { id: 'select', text: '분대를 탭해 선택하세요. 여러 부대는 드래그로 한 번에 선택합니다.' },
      { id: 'move', text: '선택한 뒤 이동할 지점을 길게 누르면 이동합니다.' },
      { id: 'capture', text: '거점 A로 이동해 점령하세요. 파란 링이 점령 진행도입니다.' },
      { id: 'produce', text: '하단 소총분대 버튼을 눌러 증원을 생산하세요.' },
      { id: 'ability', text: '박격포 지원 버튼을 누른 뒤 지도를 탭해 사용하세요.' },
    ];
    this.tutSteps = this.tutStepsMouse;
    this.toastEl = root.querySelector('#toast');
    this.endEl = root.querySelector('#end');
    this.pauseEl = root.querySelector('#pause');
    if (this.isTouch()) {
      // no keyboard on a phone: tapping the overlay is the way back into the match
      const small = this.pauseEl.querySelector('small');
      if (small) small.textContent = '화면을 탭하면 계속';
    }
    this.holdEl = root.querySelector('#holdring');
    this.muteBtn = root.querySelector('#mutebtn');
    this.muteBtn.addEventListener('click', () => this.onMute?.());
    this.pauseBtn = root.querySelector('#pausebtn');
    this.pauseBtn.addEventListener('click', () => this.onPause?.());
    this.pauseEl.addEventListener('click', () => this.onPause?.());
    this.endShown = false;
    this.endEl.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.dataset.act === 'harder') {
          // cycle easy -> normal -> hard and keep the rest of the url (seed, touch mode)
          const order = ['easy', 'normal', 'hard'];
          const u = new URL(location.href);
          const cur = u.searchParams.get('diff') || this.difficulty || 'normal';
          u.searchParams.set('diff', order[(order.indexOf(cur) + 1) % order.length]);
          location.href = u.toString();
          return;
        }
        document.body.classList.remove('ended');
        location.reload();
      });
    });
    this.introEl = root.querySelector('#intro');
    this.startBtn = root.querySelector('#startBtn');
    this.startBtn.addEventListener('click', () => document.body.classList.remove('ended'));
    this.started = false;
    if (opts.skipIntro) {
      this.started = true;
      this.introEl.style.display = 'none';
    }
    const diffBtns = root.querySelectorAll('#intro .diff button');
    diffBtns.forEach((b) => {
      if (b.dataset.diff === (opts.difficulty || 'normal')) {
        diffBtns.forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
      }
      b.addEventListener('click', () => {
        diffBtns.forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        opts.onDifficulty?.(b.dataset.diff);
      });
    });
    this.startBtn.addEventListener('click', () => {
      this.started = true;
      this.introEl.style.display = 'none';
      this.flashStart();
      this.onStart?.();
    });
    this.tutBtn = root.querySelector('#tutBtn');
    this.tutBtn?.addEventListener('click', () => {
      this.startTutorial();
      this.started = true;
      this.introEl.style.display = 'none';
      this.flashStart();
      this.onStart?.();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.tutActive) {
        this.tutActive = false; this.tutEl.classList.remove('on');
        try { localStorage.setItem('dustline.tutdone', '1'); } catch {}
      }
    });
    this.toastTimer = 0;
    this.topKey = '';
    this.prodKey = '';
    this.onQueue = opts.onQueue || null;
    this.onStart = opts.onStart || null;
    this.mutedFlag = false;
    this.selEl = root.querySelector('#selection');
    this.selEl.addEventListener('click', (e) => {
      const card = e.target.closest?.('.card');
      if (card && card.dataset.squad) this.onCardClick?.(card.dataset.squad);
    });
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

  // top-down minimap: buildings, capture points, units, camera footprint
  renderMinimap(world, match, rig, dt) {
    this.mmTimer -= dt;
    if (this.mmTimer > 0) return;
    this.mmTimer = 0.1;
    const g = this.mmCtx;
    const S = this.minimap.width;
    const toX = (x) => ((x + 50) / 100) * S;
    const toY = (z) => ((z + 50) / 100) * S;
    g.clearRect(0, 0, S, S);
    g.fillStyle = '#6a5f4b';
    g.fillRect(0, 0, S, S);
    // roads
    g.fillStyle = '#4a463d';
    g.fillRect(0, toY(-5.5), S, (11 / 100) * S);
    g.fillRect(toX(-6.5), 0, (8.5 / 100) * S, S);
    // buildings
    g.fillStyle = 'rgba(38,33,27,0.85)';
    for (const b of world.buildings) {
      g.save();
      g.translate(toX(b.x), toY(b.z));
      g.rotate(-b.rot);
      g.fillRect(-(b.hx / 100) * S, -(b.hz / 100) * S, (b.hx / 50) * S, (b.hz / 50) * S);
      g.restore();
    }
    // capture points
    if (match) {
      for (const p of match.points) {
        const r = (p.radius / 100) * S;
        g.beginPath();
        g.arc(toX(p.x), toY(p.z), r, 0, Math.PI * 2);
        g.fillStyle = p.owner === 'player' ? 'rgba(111,168,255,0.35)' : p.owner === 'enemy' ? 'rgba(255,122,90,0.35)' : 'rgba(205,191,156,0.25)';
        g.fill();
        g.strokeStyle = p.contested ? '#ffd08a' : 'rgba(240,232,212,0.5)';
        g.lineWidth = 2;
        g.stroke();
        // capture progress arc
        const pr = Math.abs(p.progress);
        if (pr > 0.02) {
          g.beginPath();
          g.arc(toX(p.x), toY(p.z), r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pr);
          g.strokeStyle = p.progress > 0 ? '#6fa8ff' : '#ff7a5a';
          g.lineWidth = 3;
          g.stroke();
        }
        g.fillStyle = '#f0e8d4';
        g.font = 'bold 18px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(p.id, toX(p.x), toY(p.z));
      }
    }
    // incoming pressure: enemy squads marching on a point get a pulsing dashed ring
    if (match) {
      const tsec = performance.now() / 1000;
      const pulse = 0.5 + 0.5 * Math.sin(tsec * 5);
      for (const p of match.points) {
        if (p.owner === 'enemy') continue;
        let n = 0;
        for (const u of world.units) {
          if (!u.alive || u.team === 'player' || !u.moving || !u.dest) continue;
          if (Math.hypot(u.dest.x - p.x, u.dest.z - p.z) < p.radius + 7) n++;
        }
        if (n < 2) continue;
        g.save();
        g.setLineDash([5, 4]);
        g.beginPath();
        g.arc(toX(p.x), toY(p.z), (p.radius / 100) * S + 7, 0, Math.PI * 2);
        g.strokeStyle = `rgba(255,138,90,${0.4 + 0.5 * pulse})`;
        g.lineWidth = 3;
        g.stroke();
        g.restore();
      }
    }
    // units
    for (const u of world.units) {
      if (!u.alive) continue;
      g.fillStyle = u.team === 'player' ? '#9fd0ff' : '#ff8a6a';
      const s = u.type.vehicle ? 5 : 3;
      g.fillRect(toX(u.x) - s / 2, toY(u.z) - s / 2, s, s);
      // firing units get a warm ring so a firefight is visible on the minimap
      if (u.firing) {
        g.beginPath();
        g.arc(toX(u.x), toY(u.z), u.type.vehicle ? 5 : 4, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(255,196,120,0.85)';
        g.lineWidth = 1.5;
        g.stroke();
      }
    }
    // camera footprint
    if (rig) {
      const h = rig.viewHeight / 2, w = h * rig.aspect;
      const pts = [
        [rig.target.x - w, rig.target.y - h], [rig.target.x + w, rig.target.y - h],
        [rig.target.x + w, rig.target.y + h], [rig.target.x - w, rig.target.y + h],
      ];
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = 2;
      g.beginPath();
      pts.forEach(([x, z], i) => (i ? g.lineTo(toX(x), toY(z)) : g.moveTo(toX(x), toY(z))));
      g.closePath();
      g.stroke();
    }
  }

  renderAbilities(abilities) {
    if (!abilities) return;
    const list = abilities.summary();
    const key = list.map((a) => `${a.id}${a.cd}`).join(',');
    if (key === this.abilKey) return;
    this.abilKey = key;
    if (!this.abilBuilt) {
      // no keyboard on a phone: drop the Q/W/E chips and use short labels, so the row leaves room for
      // the delegation buttons on the right
      const touch = this.isTouch();
      this.abilEl.innerHTML = list.map((a) => `<button data-id="${a.id}">${touch ? '' : `<span class="k">${a.key}</span>`}${touch ? (ABILITY_SHORT[a.id] || a.name) : a.name}<br><span class="cd"></span></button>`).join('');
      this.abilEl.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => this.onAbility?.(b.dataset.id));
      });
      this.abilBuilt = true;
    }
    this.abilEl.querySelectorAll('button').forEach((b) => {
      const a = list.find((x) => x.id === b.dataset.id);
      if (!a) return;
      const cdEl = b.querySelector('.cd');
      if (a.cd > 0) {
        b.classList.add('cool');
        cdEl.textContent = `${a.cd}초`;
      } else {
        b.classList.remove('cool');
        cdEl.textContent = '준비';
      }
    });
  }

  // touch stand-in for a right click: show the hold filling, then flash where the move order went
  holdStart(x, y) {
    if (!this.holdEl) return;
    this.holdEl.style.left = `${x}px`;
    this.holdEl.style.top = `${y}px`;
    this.holdEl.classList.remove('flash');
    this.holdEl.classList.remove('on');
    // a quick tap is a selection, not a move: only show the ring once the finger has stayed put a moment
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => {
      this.holdEl.classList.remove('on');
      void this.holdEl.offsetWidth; // restart the animation
      this.holdEl.classList.add('on');
    }, 140);
  }

  holdEnd(fired) {
    if (!this.holdEl) return;
    clearTimeout(this.holdTimer);
    this.holdEl.classList.remove('on');
    if (!fired) { this.holdEl.classList.remove('flash'); return; }
    this.holdEl.classList.remove('flash');
    void this.holdEl.offsetWidth;
    this.holdEl.classList.add('flash');
  }

  setPaused(on) {
    this.pauseEl.classList.toggle('on', !!on);
  }

  diffLabel() {
    const on = this.root?.querySelector('.diff button.on');
    return on ? on.textContent.trim() : '보통';
  }

  usedDelegation(match) {
    return (match?.world?.squads ?? []).some((s) => s.team === 'player' && s.delegated);
  }

  // a toast the first time an owned point comes under pressure, so the minimap ring is not the only cue
  threatWatch(match, dt) {
    this.threatTimer = (this.threatTimer ?? 0) - dt;
    if (this.threatTimer > 0) return;
    this.threatTimer = 0.5;
    if (!match || match.state !== 'playing') return;
    this.threatSeen = this.threatSeen || new Map();
    const now = performance.now();
    for (const p of match.points) {
      if (p.owner !== 'player') continue;
      let n = 0;
      for (const u of this.world.units) {
        if (!u.alive || u.team === 'player' || !u.moving || !u.dest) continue;
        if (Math.hypot(u.dest.x - p.x, u.dest.z - p.z) < p.radius + 7) n++;
      }
      if (n < 2) continue;
      const last = this.threatSeen.get(p.id) ?? -1e9;
      if (now - last < 25000) continue;
      this.threatSeen.set(p.id, now);
      this.showToast(`거점 ${p.id} 방어 필요 — 적 접근`, 2.2);
    }
  }

  renderMatch(match) {
    if (!match) return;
    if (match.state !== 'playing' && !this.endShown) {
      this.endShown = true;
      const win = match.state === 'won';
      const k = match.world?.combat?.killsBy ?? {};
      const owned = match.points.filter((p) => p.owner === 'player').map((p) => p.id);
      const mm2 = Math.floor(match.time / 60);
      const ss2 = Math.floor(match.time % 60);
      const pts = match.summary().points;
      const best = (team) => pts.slice().sort((a, b) => (b.hold[team] || 0) - (a.hold[team] || 0))[0];
      const mine = best('player'), theirs = best('enemy');
      const topHold = Math.max(0, ...pts.flatMap((p) => [p.hold.player || 0, p.hold.enemy || 0]));
      // a side that never held a point gets no "0:00" clause
      const mineT = mine ? (mine.hold.player || 0) : 0, theirsT = theirs ? (theirs.hold.enemy || 0) : 0;
      let cause = '';
      if (topHold >= 30 && pts.length && mine && theirs) {
        cause = win
          ? `결정적 거점: ${mine.id} (${mmss(mine.hold.player)})` + (theirsT > 0 ? ` · 적 최다 ${theirs.id} (${mmss(theirsT)})` : '')
          : `적 주력 거점: ${theirs.id} (${mmss(theirs.hold.enemy)})` + (mineT > 0 ? ` · 내 최다 ${mine.id} (${mmss(mineT)})` : '');
      }
      // one bar per point: share of the match each side held it
      const total = match.time || 1;
      const bars = pts.length ? `<div class="bars">${pts.map((p) => {
        const a = p.hold.player || 0, b = p.hold.enemy || 0;
        const wa = Math.max(0, Math.min(100, (a / total) * 100));
        const wb = Math.max(0, Math.min(100 - wa, (b / total) * 100));
        return `<div class="row"><span class="id">${p.id}</span><span class="track">` +
          `<i class="me" style="width:${wa}%"></i><i class="en" style="width:${wb}%"></i></span></div>`;
      }).join('')}</div>` : '';
      // one step up after a win, one step down after a loss, so the next game stays close
      const order = ['easy', 'normal', 'hard'];
      const curIdx = Math.max(0, order.indexOf(this.difficulty));
      const nextIdx = match.state === 'draw' ? curIdx : Math.max(0, Math.min(order.length - 1, curIdx + (win ? 1 : -1)));
      const nextId = order[nextIdx];
      const nextName = { easy: '쉬움', normal: '보통', hard: '어려움' }[nextId];
      const recLine = nextId === this.difficulty
        ? ''
        : `<span class="rec">다음 판 추천 난이도: ${nextName}</span><br>`;
      this.endEl.querySelector('.title').textContent = win ? '승리' : match.state === 'draw' ? '무승부' : '패배';
      const holdLine = '점유 ' + (match.summary().points
        .map((p) => `${p.id} ${mmss(p.hold.player)}`)
        .join(' · '));
      this.endEl.querySelector('.sub').innerHTML =
        `점수 ${Math.floor(match.score.player)} : ${Math.floor(match.score.enemy)} · ${mm2}분 ${ss2}초<br>` +
        `격파 ${k.player ?? 0} · 손실 ${k.enemy ?? 0} · 거점 ${owned.length ? owned.join(' · ') : '없음'}<br>` +
        `${holdLine}<br>` +
        bars +
        (cause ? `<span class="cause">${cause}</span><br>` : '') +
        recLine +
        `<span class="meta">${this.diffLabel()} · ${this.usedDelegation(match) ? '위임 지휘' : '직접 지휘'}</span>`;
      this.endEl.classList.add('show');
      this.tutActive = false;
      this.tutEl.classList.remove('on');
      if (this.toastEl) this.toastEl.style.opacity = '0';
      document.body.classList.add('ended');
    }
    const s = match.summary();
    const shownTime = Math.max(0, s.time);
    const mm = Math.floor(shownTime / 60), ss = Math.floor(shownTime % 60);
    const myPts = s.points.filter((p) => p.owner === 'player').length;
    const enPts = s.points.filter((p) => p.owner === 'enemy').length;
    const rate = myPts * VICTORY.pointScorePerSec, erate = enPts * VICTORY.pointScorePerSec;
    const topKey = `${s.supply}|${Math.round(s.income)}|${s.pop}|${s.score}|${s.enemyScore}|${mm}:${ss}|${s.points.map((p) => p.owner).join('')}`;
    if (topKey !== this.topKey) {
      this.topKey = topKey;
      this.topEl.innerHTML = `
        <span><span class="lbl">보급</span><b>${s.supply}</b><span class="inc">+${s.income.toFixed(1)}/s</span></span>
        <span><span class="lbl">인구</span><b>${s.pop}</b><span class="inc">/120</span></span>
        <span class="score"><span class="lbl">점수</span><b>${s.score}</b><span class="inc">+${rate.toFixed(1)}/s</span> : <b>${s.enemyScore}</b><span class="inc e">+${erate.toFixed(1)}/s</span></span>
        <span class="pts">${s.points.map((p) => `<span class="pt ${p.owner || ''}">${p.id}</span>`).join('')}</span>
        <span class="timer">${mm}:${String(ss).padStart(2, '0')}</span>
        <span class="mode"><span class="lbl">난이도</span><b>${this.diffLabel()}</b><span class="inc">${this.usedDelegation(match) ? '위임' : '직접'}</span></span>`;
    }
    const prodKey = `${Math.floor(s.supply)}|${s.pop}|${s.queue.map((q) => q.typeId + Math.round(q.left)).join(',')}`;
    if (prodKey !== this.prodKey) {
      this.prodKey = prodKey;
      const types = ['rifle', 'mg', 'at', 'mortar', 'tank'];
      if (!this.prodBuilt) {
        this.prodEl.innerHTML = types.map((id) => {
          const t = UNIT_TYPES[id];
          return `<button data-type="${id}" title="${TYPE_ROLE[id] || ''}"><span class="tchip ${id}">${TYPE_GLYPH[id]}</span>
            <span class="txt"><span class="nm">${t.name}</span><span class="nm-s">${TYPE_SHORT[id] || t.name}</span>
            <span><span class="cost">${t.cost}</span> <span class="pop">· 인구 ${t.pop}</span></span></span></button>`;
        }).join('') + '<div class="queue"></div>';
        this.prodEl.querySelectorAll('button').forEach((b) => {
          b.addEventListener('click', () => this.onQueue?.(b.dataset.type));
        });
        this.prodBuilt = true;
      }
      this.prodEl.querySelectorAll('button').forEach((b) => {
        const t = UNIT_TYPES[b.dataset.type];
        b.disabled = !(match.supply.player >= t.cost && match.pop.player + t.pop <= 120 && match.queues.player.length < 5);
      });
      const qEl = this.prodEl.querySelector('.queue');
      qEl.innerHTML = match.queues.player.map((q) => {
        const t = UNIT_TYPES[q.typeId];
        const pct = Math.max(0, 100 - (q.left / q.total) * 100);
        return `<div class="qi ${q.typeId}" title="${t.name}">${TYPE_GLYPH[q.typeId] || t.name.slice(0, 1)}<i style="width:${pct}%"></i></div>`;
      }).join('');
    }
  }

  showToast(text, secs = 2.2) {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    // the tutorial card grows and shrinks with its text, so place the toast again each time
    this.layoutNarrowToast();
    this.toastEl.style.opacity = '1';
    this.toastTimer = secs;
  }

  setMuted(m) {
    this.mutedFlag = m;
    if (this.muteBtn) {
      this.muteBtn.classList.toggle('off', !!m);
      this.muteBtn.textContent = '소리';
      this.muteBtn.title = m ? '소리 켜기' : '소리 끄기';
    }
  }

  flashDelegation(on) {
    if (!this.toastEl) return;
    this.toastEl.textContent = on ? '위임 — AI가 분대를 지휘합니다 (수동 명령 시 즉시 복귀)' : '위임 해제 — 수동 조작';
    this.toastEl.style.opacity = '1';
    this.toastTimer = 2.2;
  }

  flashCapture(point, team) {
    if (!this.toastEl) return;
    this.toastEl.textContent = team === 'player' ? `거점 ${point.id} 점령` : `거점 ${point.id} 상실`;
    this.toastEl.style.opacity = '1';
    this.toastTimer = 2.0;
  }

  flashStart() {
    if (!this.toastEl) return;
    this.toastEl.textContent = `거점 A·B·C를 확보해 점수 ${VICTORY.scoreToWin}을 먼저 채우세요`;
    this.toastEl.style.opacity = '1';
    this.toastTimer = 3.5;
  }

  update(dt, stats = {}) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.style.opacity = '0';
    }
    this.fpsAvg = this.fpsAvg * 0.92 + (1 / Math.max(dt, 0.0001)) * 0.08;
    const alive = this.world.units.filter((u) => u.alive);
    const playerUnits = alive.filter((u) => u.team === 'player');
    // squad wiped: tell the player, the selection panel alone is easy to miss
    const aliveSquads = this.world.squads.filter((sq) => sq.team === 'player' && sq.alive.length).length;
    if (this.lastSquadCount !== undefined && aliveSquads < this.lastSquadCount && aliveSquads > 0) {
      const lost = this.lastSquadCount - aliveSquads;
      this.showToast(`${lost > 1 ? `분대 ${lost}개 전멸` : '분대 전멸'} · 남은 분대 ${aliveSquads}`, 1.8);
    }
    this.lastSquadCount = aliveSquads;
    if (!this.debug) {
      this.renderSelection();
      return;
    }
    this.statsEl.innerHTML = `
      <b>${this.fpsAvg.toFixed(0)}</b> fps<br>
      units <b>${alive.length}</b> / ${this.world.units.length}<br>
      player <b>${playerUnits.length}</b><br>
      draws <b>${stats.calls ?? '-'}</b><br>
      tris <b>${stats.triangles ? (stats.triangles / 1000).toFixed(0) + 'k' : '-'}</b>
      ${this.mutedFlag ? '<br><span style="color:#e08a6a">소리 꺼짐 (M)</span>' : ''}`;
    this.renderSelection();
  }

  isTouch() {
    return this.forceTouch || window.matchMedia?.('(pointer: coarse)')?.matches === true || 'ontouchstart' in window;
  }

  startTutorial() {
    this.tutSteps = this.isTouch() ? this.tutStepsTouch : this.tutStepsMouse;
    this.tutEl.querySelector('.skip').textContent = this.isTouch()
      ? '실제 조작으로 자동 진행'
      : '실제 조작으로 자동 진행 · Esc 로 닫기';
    this.tutIndex = 0;
    this.tutActive = true;
    this.tutEl.classList.add('on');
    this.layoutTut();
    this.renderTutorial();
  }

  // the panel sits under the title/credit card, whatever height that card has at this width
  layoutTut() {
    if (!this.tutEl) return;
    const titleEl = this.root?.querySelector('#title');
    const shown = titleEl && getComputedStyle(titleEl).display !== 'none';
    const r = shown ? titleEl.getBoundingClientRect() : null;
    const top = r && r.height > 0 ? Math.round(r.bottom + 10) : 58;
    this.tutEl.style.top = `${top}px`;
    this.layoutNarrowToast();
  }

  // phones stack the tutorial and the toast in the left column; the toast drops under the card so
  // neither covers the other
  layoutNarrowToast() {
    if (!this.toastEl) return;
    // short landscape phones have no room under the tutorial card; the toast takes the help line's
    // place there instead (the static touch hint is hidden at that height)
    if (window.innerHeight <= 560) { this.toastEl.style.top = '46px'; return; }
    const narrow = window.innerWidth <= 1000 || window.innerHeight <= 560;
    if (!narrow) { this.toastEl.style.top = ''; return; }
    const tutOn = this.tutActive && this.tutEl && this.tutEl.classList.contains('on');
    const r = tutOn ? this.tutEl.getBoundingClientRect() : null;
    this.toastEl.style.top = `${r && r.height > 0 ? Math.round(r.bottom + 8) : 56}px`;
  }

  tutStep() {
    return this.tutActive ? (this.tutSteps[this.tutIndex]?.id ?? null) : null;
  }

  tutorialEvent(id) {
    if (!this.tutActive) return;
    const cur = this.tutSteps[this.tutIndex];
    if (!cur || cur.id !== id) return;
    this.tutIndex++;
    if (this.tutIndex >= this.tutSteps.length) {
      this.tutActive = false;
      this.tutEl.classList.remove('on');
      this.layoutNarrowToast();
      try { localStorage.setItem('dustline.tutdone', '1'); } catch {}
      this.toastEl.textContent = '튜토리얼 완료 — 이제 자유롭게 지휘하세요';
      return;
    }
    this.renderTutorial();
  }

  renderTutorial() {
    const cur = this.tutSteps[this.tutIndex];
    if (!cur) return;
    this.tutEl.querySelector('.step').textContent = `튜토리얼 ${this.tutIndex + 1} / ${this.tutSteps.length}`;
    this.tutEl.querySelector('.txt').textContent = cur.text;
    this.tutEl.querySelector('.bar i').style.width = `${(this.tutIndex / this.tutSteps.length) * 100}%`;
    this.layoutNarrowToast();
  }

  renderSelection() {
    const selected = this.world.squads.filter((s) => s.selected && s.alive.length);
    // the card carries a live health bar, so the key has to include health, not just headcount
    // narrow windows: fewer cards so the row never runs under the minimap
    // how many cards fit before the row would run under the minimap or wrap into a second row:
    // the row is capped at (viewport - minimap column) and each card is roughly 132px
    const vw = window.innerWidth;
    const avail = vw - (vw < 1100 ? 128 : 28);
    const cap = Math.max(1, Math.min(8, Math.floor((avail + 8) / 132)));  // upper bound; trimmed to fit below
    const rows = selected.slice(0, cap).map((s) => {
      const men = s.alive.length;
      const hp = s.alive.reduce((a, u) => a + u.hp, 0) / Math.max(1, s.alive.reduce((a, u) => a + u.maxHp, 0));
      const cover = s.alive.reduce((a, u) => a + (u.coverNow ?? 0), 0) / Math.max(1, men);
      const entrenched = s.alive.some((u) => u.entrenched);
      const coverTxt = entrenched ? '진지' : cover > 1.4 ? '완전 엄폐' : cover > 0.6 ? '부분 엄폐' : '엄폐 없음';
      const coverCls = entrenched || cover > 1.4 ? 'cov3' : cover > 0.6 ? 'cov2' : 'cov0';
      const moving = s.alive.some((u) => u.moving);
      const firing = s.alive.some((u) => u.firing);
      // a squad in contact reads as 교전 even while delegated, so the player can see who is fighting
      const ordTxt = firing ? '교전' : s.delegated ? '' : moving ? '이동' : '정지';
      let grp = '';
      const groups = this.groupsFn ? this.groupsFn() : {};
      for (const [n, list] of Object.entries(groups)) if (Array.isArray(list) && list.includes(s)) grp = n;
      // one glance per card: which unit type it is, and how close the squad is to breaking
      const hpPct = Math.round(hp * 100);
      const hpBand = hpPct <= 30 ? 'low' : hpPct <= 60 ? 'mid' : '';
      return { s, men, total: s.type.men, hpPct, hpBand, coverTxt, coverCls, ordTxt, grp };
    });
    const key = rows.map((r) => `${r.s.id}:${r.men}:${r.hpPct}:${r.coverCls}:${r.s.delegated ? 1 : 0}:${r.ordTxt}:${r.grp}`).join(',');
    if (key === this.lastSelKey) return;
    this.lastSelKey = key;
    if (!rows.length) {
      this.selEl.innerHTML = '';
      return;
    }
    const html = (list) => list.map((r) => `<div class="card" data-squad="${r.s.id}">
        <div class="t">${r.grp ? `<span class="grp">${r.grp}</span>` : ''}<span class="tchip ${r.s.type.id}">${TYPE_GLYPH[r.s.type.id] || '?'}</span>${r.s.type.name}${r.s.delegated ? '<span class="deleg">위임</span>' : ''}${r.ordTxt ? `<span class="ord${r.ordTxt === '교전' ? ' fight' : ''}">${r.ordTxt}</span>` : ''}</div>
        <div class="s">${r.men}/${r.total} · <span class="${r.coverCls}">${r.coverTxt}</span></div>
        <div class="bar ${r.hpBand}"><i style="width:${r.hpPct}%"></i></div>
      </div>`).join('');
    let shown = rows;
    this.selEl.innerHTML = html(shown);
    // the card row must stop short of the minimap column; trim until it does instead of trusting
    // a fixed card width (labels change with 위임/교전/그룹 badges)
    const mm = this.root?.querySelector('#minimap');
    const limit = mm ? mm.getBoundingClientRect().left - 8 : window.innerWidth;
    let guard = 0;
    while (shown.length > 1 && guard++ < 8 && this.selEl.getBoundingClientRect().right > limit) {
      shown = shown.slice(0, shown.length - 1);
      this.selEl.innerHTML = html(shown);
    }
  }
}
