# 더스트라인 (Dustline)

아이소메트릭 쿼터뷰 소규모 현대전 RTS. 맵 1개, 60~120명 규모, 한 판 8~10분.
three.js + Vite, 정적 배포. 데스크톱 우선, 좁은 화면용 컴팩트 HUD와 터치 입력 지원.

**플레이:** https://sigco3111.github.io/dustline/

![게임플레이](docs/screenshots/gameplay.jpg)

## 게임 내용
- 아군 81명(21분대) 대 적 81명, 거점 A·B·C를 차지해 초당 보급을 늘리고 **점수 1400**을 먼저 채우면 승리. 적 지휘소를 부수면 즉시 승리.
- 병종 5종: 소총분대 · 기관총분대 · 대전차분대 · 박격포분대 · 전차. 상성은 전차 > 기관총 > 소총 > 대전차 > 전차로 순환.
- 엄폐 3등급, 사선 차단, 참호 진지, 지휘관 능력 3종(Q 지상 지원 / W 연막 / E 정찰 드론).
- 난이도 3단계: 쉬움(적 전차 1분대) · 보통 · 어려움(적 보급 1.4배, 증원 3). 위임만으로는 보통까지 이기고 어려움은 직접 지휘가 필요합니다.

## 조작
| 입력 | 동작 |
|---|---|
| 좌클릭 / 드래그 | 분대 선택 / 박스 선택 (Shift 추가) |
| 우클릭 | 이동 (클릭 지점에 오더 링 표시) |
| WASD / 방향키 | 카메라 이동 |
| 휠 | 줌 |
| Z / X | 카메라 회전 |
| Space | 선택 분대(없으면 아군 본부)로 복귀 |
| Tab / Shift+Tab | 다음 / 이전 분대로 선택 이동 (카메라도 따라감) |
| F | 선택 분대 위임 — AI가 알아서 교전·점령, 직접 명령하면 즉시 해제 |
| G | 전체 위임 — 생산까지 AI가 지휘 |
| Q / W / E | 지상 지원 / 연막 / 정찰 드론 |
| P / R / M | 일시정지 / 재시작 / 소리 끄기 |
| Esc | 선택 해제 |

터치: 한 손가락 탭 = 선택, 길게 누르기 = 이동, 두 손가락 = 이동·핀치 줌.

![위임 모드 진행](docs/screenshots/easy.jpg)

## 현재 상태
- **M0 완료** — 아이소 카메라, 분대 선택, A* 이동·충돌, 120유닛 렌더(2단 LOD), 드로우콜 99~126
- **M1 완료** — 사격·피해·사망, 엄폐 3등급, 사선 차단, 측면 우회, 머즐·트레이서·피격 이펙트
- **M2 완료** — 자원·생산 큐·거점 점령·점수·경기 종료, 분대 위임과 전체 위임
- **M3 진행 중** — 병종 5종 상성, 진지·대전차 매복, 난이도 3단계, 지휘관 능력 3종
- **M4 진행 중** — 튜토리얼 5단계(실제 입력으로 진행), 터치 입력, 컴팩트 HUD, 일시정지·재시작
- **M5 진행 중** — 절차 생성 사운드(발소리·전차 엔진·원거리 포성), 미니맵 클릭 이동, 종료 화면(난이도·지휘 방식·격파/손실/거점)

![승리 화면](docs/screenshots/victory.jpg)

## 개발
```bash
npm install
npx vite          # 개발 서버 http://127.0.0.1:5173
npm run build     # dist/ 정적 빌드
```

URL 파라미터: `?seed=N` 고정 시드, `?diff=easy|normal|hard` 난이도, `?skipintro=1` 인트로 생략,
`?tutorial=1` 튜토리얼 시작, `?hud=0` HUD 숨김, `?freeze=1` 시뮬 정지(테스트용).

## 구조
`src/sim` 유닛·이동·내비·전투·매치·위임 AI, `src/world` 지형·도시·이펙트, `src/render` 렌더러·카메라·빌보드,
`src/units` 유닛 렌더(LOD), `src/input` 입력, `src/ui` HUD, `src/audio` 절차 생성 사운드. 문서는 `docs/`.

## 크레딧 (필수 표기)
3D building and vehicle models by **Polyfork** (polyfork.dev), licensed under **CC BY 4.0**.
Modified for this project (scaled, re-tinted, placed in scene).
Character models by **Quaternius** (CC0). Tank by **32kda**, vehicle by **artie31**, both CC0 via OpenGameArt.
지형·연기·잔해·소품은 코드 생성(자체 제작).
