# 더스트라인 (Dustline)

아이소메트릭 쿼터뷰 소규모 현대전 RTS. 맵 1개, 60~120명 규모, 한 판 8~10분.
three.js + Vite, 정적 배포.

**플레이:** https://sigco3111.github.io/dustline/

## 조작
| 입력 | 동작 |
|---|---|
| 좌클릭 / 드래그 | 분대 선택 / 박스 선택 (Shift 추가) |
| 우클릭 | 이동 |
| WASD / 방향키 | 카메라 이동 |
| 휠 | 줌 |
| Z / X | 카메라 회전 |
| Space | 선택 분대(없으면 아군 본부)로 복귀 |
| Esc | 선택 해제 |

## 현재 상태
- **M0 완료** — 아이소 카메라, 분대 선택, A* 이동·충돌, 120유닛 렌더(2단 LOD), 드로우콜 99~126
- **M1 진행 중** — 사격·피해·사망, 엄폐 3등급, 사선 차단, 측면 우회, 머즐·트레이서·피격 이펙트
- 예정 — M2 자원·생산·거점 + 분대 위임, M3 병종 5종 상성·진지, M4 승패·AI·전체 위임, M5 사운드·폴리시·모바일

## 개발
```bash
npm install
npx vite          # 개발 서버 http://127.0.0.1:5173
npm run build     # dist/ 정적 빌드
```

## 구조
`src/sim` 유닛·이동·내비·전투, `src/world` 지형·도시·이펙트, `src/render` 렌더러·카메라·빌보드,
`src/units` 유닛 렌더(LOD), `src/input` 입력, `src/ui` HUD. 문서는 `docs/`.

## 크레딧 (필수 표기)
3D building and vehicle models by **Polyfork** (polyfork.dev), licensed under **CC BY 4.0**.
Modified for this project (scaled, re-tinted, placed in scene).
Character models by **Quaternius** (CC0). Tank by **32kda**, vehicle by **artie31**, both CC0 via OpenGameArt.
지형·연기·잔해·소품은 코드 생성(자체 제작).
