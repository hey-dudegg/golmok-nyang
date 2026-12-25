# 시험 (tests/)

브라우저(puppeteer-core + 설치된 Chrome)로 `prototype/` 페이지를 열어 확인하는 회귀 시험과, 동작이 그대로인지 보는 기준값 비교다.
리팩토링(구조 분리) 단계마다 "분리 전후 동작 동일"을 확인하는 안전망으로 쓴다 (docs/design/구조_리팩토링_제안.md 5장).


## 로컬 확인 (CLAUDE.md에서 옮김, T7)
- 저장소 루트에서 `node tests/lib/static_server.js` → http://127.0.0.1:8000/prototype/ (포트는 인자로 지정, 기본 8000, Ctrl+C로 종료. Node만 있으면 되고 별도 설치는 없다.)
  (`file://`로 직접 열면 fetch가 막혀 안내 문구만 뜬다. `window.claude`가 없으면 로그인·DB만 빠진다.)
- 촬영 도구(M15-1): `tests/lib/capture.js`의 `fixCamera(page,{target,dist,yaw,pitch})`(앱 루프가 덮어쓰지 못하게 controls.update를 갈아 끼움, target 생략 시 마스코트 따라가기)·`hidePanels(page)`(어드민·명단 숨김)·`shoot(page,경로)`(직접 그려 저장; `?still=N`이어도 됨). `app.s.controls`만 바꾸면 앱 루프가 덮어쓰고 still이면 다시 그려지지도 않는다.
- 촬영 때 고양이는 `a.update()` 후 `a.v.root.position`을 기준으로 잡는다(a.x와 어긋날 수 있음). 자동차 등 정적 소품이 시야를 막으면 yaw·pitch를 바꾼다.
- 행동 판정 촬영(M20-2): `node tests/lib/shoot_action.js --action loaf --at 0.5,2 --view side|front|back|top|3q --dist 2.4 [--props car@0,-1.1,gift@0.5,-0.8,crate@-0.6,-0.9 (소품 car·gift·crate·wall·tower, gift 자리는 앱이 정함)] [--cat 0.6,0.2] [--kitten] [--you 0,1.16] [--other x,z] [--bolt 0|1 (상자 뛰쳐나오기 고정)] [--skipwalk] [--port 8789] [--measure]`. `--poses 시작,끝 --measure` 는 자세 전환의 minPart·엉덩이 범위·최대되내림·보정되내림(최대되내림 − max(0, H시작 − H끝), 합격 ≤0.02)을 출력(M21-3).
  행동 시작=0초, 시각마다 1장. 사진은 저장소 밖(기본 OS 임시 폴더/golmok_shots, `--out`이 저장소 안이면 거부), 파일명 `<행동>_<시각>_<view>.png`. 소품이 필요한 행동(cheekRub 등)에 `--props`가 없으면 오류로 끝난다. `--measure`는 컷마다 한 줄.
- 명소 자료는 `prototype/data/landmarks.json`(약 22KB, 시/도 16곳 후보·부품, R-17). 못 받으면 배경 없이 기본 테마.
- 행정구역 경계 `prototype/data/regions.json`(약 1.3MB, 한 줄)은 모듈이 최상위 await `fetch`로 읽는다. 통째로 읽거나 출력하지 않는다. 스타일은 `prototype/style*.css`(style·sheets·share-admin·feedback, index.html link 순서가 캐스케이드).
- 자세 전환 확인판(M4-6): `prototype/pose_check.html`(localhost만). 모든 전환을 격자로 반복 재생, 칸마다 몸 회전 최대 속도(도/초) 표시.
  `?from=belly&to=side` 로 좁히고 `?page=n`·`?cols=&rows=` 로 넘김. `?still` 이면 시간을 멈추고 `__posecheck.advance(초)`로 진행(캡쳐용).
  자동 검사: `npm run test:unit`의 `pose_motion.test.mjs` (모든 자세 쌍의 회전 속도·프레임 변화 한계).
- `npm install` 뒤 `npm test`는 서버 없이 된다(빈 포트에 자체 서버). 개별 `npm run test:<이름>`·`compare`는 서버 필요: 위 `node tests/lib/static_server.js`를 켜 둔 채 실행한다. 시험이 띄우는 서버는 `--test` 인자로 표시하고, `cleanup`은 그 표시가 있는 서버(와 puppeteer chrome)만 끈다. 표시 없이 직접 띄운 서버는 남는다.

## 준비

1. Node.js 18 이상, Chrome(또는 Chromium/Edge) 설치
2. 저장소 루트에서 의존성 설치 (개발용 `puppeteer-core` 하나. 브라우저는 내려받지 않는다)
   ```
   npm install
   ```
3. `npm test`는 서버를 따로 켤 필요 없다. `run_all`이 node 내장 정적 서버(`tests/lib/static_server.js`, D-61)를 빈 포트에 띄우고 끝나면 닫는다. `BASE_URL`을 주면 그 외부 서버를 쓴다. 개별 `npm run test:<이름>`은 아래 서버가 필요하다. 화면을 직접 볼 때도 저장소 루트를 정적 서버로 연다 (`file://`로 열면 모듈·데이터 fetch가 막힌다)
   ```
   node tests/lib/static_server.js 8000
   ```
   페이지: http://localhost:8000/prototype/

## 환경 변수

| 이름 | 기본값 | 뜻 |
|---|---|---|
| `BASE_URL` | `http://localhost:8000/prototype/` | 시험할 페이지 주소. 포트를 바꿨으면 여기에 |
| `CHROME_PATH` | 흔한 설치 위치를 찾아 봄 | Chrome 실행 파일. 못 찾으면 직접 지정 |
| `TEST_SLOW` | `1` | 느린 환경 배수. 대기 시간과 시험 제한 시간(200초)에 곱한다. 예: `2` |
| `TEST_TIMEOUT` | `200000 x TEST_SLOW` | 시험 하나의 제한 시간(ms) |
| `TEST_VERBOSE` | (끔) | `1`이면 `npm test`가 시험 출력을 전부 낸다(`--verbose`와 같음) |
| `HEADLESS` | (headless) | `0`이면 창을 띄워 본다 |

예 (PowerShell): `$env:BASE_URL='http://localhost:8765/prototype/'; npm test`
예 (bash): `BASE_URL=http://localhost:8765/prototype/ TEST_SLOW=2 npm test`

**출력 모양 (`npm test`, run_all.js)**: 기본은 요약이다. 통과한 시험은 통과표 한 줄(약 1KB), 실패한 시험은 그 시험 출력의 끝 30줄만 낸다. 전체 출력은 `npm test -- --verbose` 또는 `TEST_VERBOSE=1`. 일부만: `node tests/run_all.js reg pose`. check_imports의 모듈 그래프는 문제가 있을 때만 나오고, 늘 보려면 `node tests/check_imports.js --graph`. 실패한 시험이 있으면 맨 끝 통과표 아래 "실패 항목" 절에 그 시험 출력 중 `FAIL`·`✗`가 든 줄을 자르지 않고 모두 낸다(tests/lib/fail_lines.js).
첫 화면 열기(`open`)는 60초 안에 안 뜨거나 서버가 연결을 거부하면 최대 3번 다시 연다(자료 받기 지연·연결 거부 대비, 합격 기준과 무관). load_fail의 정상 열기는 로딩 화면이 사라질 때까지 기다린다.

## 시험 목록 (하나씩 단독으로 돌린다. 동시에 돌리지 않는다)

| 명령 | 파일 | 확인 내용 | 통과 조건 |
|---|---|---|---|
| `npm run test:syntax` | check_syntax.js | 모든 모듈 문법(`node --check`: index.html 로더·src/**), import map·data JSON 파싱 | 실패 0 (브라우저·서버 불필요) |
| `npm run test:imports` | check_imports.js | import 그래프(로더의 동적 import 포함) 순환, 층 규칙(아래), export 안 된 이름, import 없이 쓴 다른 모듈 이름, core 규칙(three·DOM 금지) | 문제 0, 순환 0 (브라우저·서버 불필요) |
| `npm run test:unit` | unit/*.test.mjs | core 모듈 node 단위 시험: 결정성·경계값·기준값(core_ref.json, state.json), 표기·레시피 행동·시/도 지도, 의견 규칙(feedback.test.mjs: 악의 입력 20종+·링크·길이·쿨다운), 명소(landmarks.test.mjs: 주차 경계·순환·상속·폴백·예비 제외·자료 스키마) | fail 0 (브라우저·서버 불필요) |
| `npm run test:reg` | reg.js | 어드민 행동 버튼 전수 클릭(약 60초) | 멈춤 0, 오류 0 |
| `npm run test:pose` | pose_check.js | 자세 x 체형 바닥 뚫림 | 뚫린 칸 0, 기준값 동일 |
| `npm run test:polarity` | b2_polarity.js | 교감 반응 극성(D-30) 14만 건 모의 | 불일치 0 |
| `npm run test:recipe` | m04_unit.js | 레시피 검증 35건 + 저장·켜기·격리 | 실패 0 |
| `npm run test:promo` | m02c.js | 홍보 잠금 두 탭 12회 + 만료 + 저장 지역(약 70초) | 12/12, 오류 0 |
| `npm run compare` | snapshot.js + compare.js | 상태 기준값 비교 | `tests/baseline/state.json`과 동일 |
| `npm run compare:core` | core_ref.js | 페이지의 시험용 노출로 core 계산(unit/ref_cases.js) 기준값 비교 | `tests/baseline/core_ref.json`과 동일 |
| `npm run test:feedback` | feedback_ui.js | R-16 의견 보내기 실제 화면 경로: 팝업 열고 닫기·포커스·전송·쿨다운·500자·빈 값·허니팟·링크·XSS·실패 유지·어드민 의견함, 390x800 겹침 확인. 그림은 `tests/out/fb_*.png` | 전부 ok, 오류 0 (약 50초) |
| `npm run test:namesui` | names_ui.js | M2-6a 모의 모드 화면: 안내 팝업 없이 입력칸 아래 안내문, 이웃 등록 숨김(D-147), 익명이 가입 시트 없이 이름 제안, 게시판 '준비 중' 안내. 그림은 `tests/out/names_*.png` | 전부 ok, 오류 0 |
| `npm run test:share` | share_ui.js | M26-26 공유 시트: 기기 공유 버튼 있음·없음·취소·실패(링크 복사)·복사도 실패, 360px 겹침 없음 | 전부 PASS, 오류 0 |
| `npm run test:hello` | hello_ui.js (규칙은 unit/hello_rules.test.mjs) | M26-27 첫 안내·이름 권유 1회·다시 온 한 줄(순위·소식·닫기·외출 중·저장 막힘), 360x640 겹침, Trips 6시간 계산 시간. 그림은 `tests/out/hello_*.png` | 전부 PASS, 오류 0 |
| `npm run test:backdrop` | backdrop.js | R-17 명소 배경: 16곳 모두 생성·이름 표시, 후보 2~3곳 모두 생성, 구성 시간(최대 50ms), 지역 전환 10회 뒤 지오메트리·텍스처·셰이더 수 그대로(누수 0), 시각 변화 때 메시 재생성 없음·밤 창불빛, landmarks.json 404 때 기본 테마로 정상 | 전부 PASS, 오류 0 (약 30초) |
| `npm run test:props` | props.js | M3-6 오브젝트 O1(기능 스위치 켠 상태 ?props=1): 본네트 y 0.42 유지·차 밑 layer·점유 대체 + 자연스러움 T1~T8(위치 점프·5분 mount<=2·그 자리 반응·츄르·경로 포기·사슬 반복·복원 예외·제거 지연) + 자세 높이·누수 | 전부 PASS |
| `npm run test:view -- --size 390x800 --shots` | backdrop_view.js | R-17 시야 방식(A 현재·B 담 낮춤·C 카메라 위로) x 16곳 가시성: 기본·근접 시야 카메라를 한 evaluate 안에서 고정해 배경 메시 켬/끔 픽셀 차이 비율(%). 앱의 선택 타이머·camAnim 이 끼어들 틈이 없다. 결과 tests/out/view/visibility_<크기>.json, --shots 면 대표 6곳 그림 | 오류 0 (판단 자료, 합격선 없음. 약 80~90초라 TEST_SLOW=2 권장, run_all 제외) |
| `npm run shots` | shots.js | 일반·어드민·지역 시트 x 390x800·1100x800 스크린샷 | 화면별 오류 0. 그림은 눈으로 본다 |
| `npm run test:loadfail` | load_fail.js | src 모듈(core·main·ui) 404, 지역 자료 404일 때 로딩 화면에 role=alert 안내 + 정상 열기 | 경우 4개 + 정상 PASS |
| `npm test` | run_all.js | 위 시험을 차례로(syntax·imports·unit·reg·pose·polarity·recipe·promo·loadfail·feedback·backdrop·props·compare·core, shots 제외) | 전부 PASS |

모든 시험은 마지막 줄에 `RESULT PASS|FAIL`을 찍고, 종료 코드도 0/1로 돌려준다.
오류 수에는 페이지 오류, 콘솔 오류(404 제외), 같은 서버 파일(`style*.css`, `data/*.json`) 요청 실패가 들어간다.
시험은 `?admin`일 때만 열리는 `window.__app`, `__inter`, `__recipe`, `__pose`, `__trips`, `__lm`(명소) 등에 기댄다. 이 노출을 지우면 시험이 깨진다.

## 기준값 (tests/baseline/)

| 파일 | 만드는 법 | 내용 |
|---|---|---|
| `state.json` | `node tests/snapshot.js --baseline` | 브라우저 시계를 2026-10-18 12:00:05(KST)에서 시작하게 고정하고 뽑은 값. 레시피를 켜지 않은 상태의 Clock 일정 해시(6시간), 지역 11·26·41 첫 화면 요약(주소판·인구 문구·시계·고양이 성격·욕구·감정·지금 행동·놀러가기 일정·장면 테마), 지역 시트(시/도 목록, 지도 SVG 해시) |
| `core_ref.json` | `node tests/core_ref.js --baseline` | 분리 전 페이지에서 뜬 core 계산값: 난수, 유전체 120개(새끼 눈 색 섞임 포함), 16곳 마스코트, 손길 유형·교감 규칙 1,980건, 16곳 24시간 일정 해시, 48시간 놀러가기, 레시피 검증 결과. node 단위 시험이 core 모듈로 같은 값을 계산해 비교한다 |
| `pose_after.json` | `node tests/pose_check.js after --baseline` | 자세별 부위 최저점·다리 겹침 수치 |

- 세 개를 한 번에: `npm run baseline`
- **기준값은 "동작이 바뀌지 않아야 하는" 리팩토링 전에만 새로 뜬다.** 기능을 일부러 바꾼 경우에만 갱신하고, 갱신한 이유를 docs/history/LOG.md에 남긴다.
- 비교: `npm run compare` (새로 뽑은 값은 `tests/out/state.json`). 두 파일을 직접 비교: `node tests/compare.js A.json B.json`
- 스크린샷은 픽셀 비교를 하지 않는다(WebGL·난수 때문에 매번 조금 다르다). `node tests/shots.js --label before`, 고친 뒤 `--label after`로 떠서 `tests/out/shots/`에서 나란히 본다.

`tests/out/`은 결과물 폴더라 저장소에 올리지 않는다(.gitignore).

## 털 측정 도구 (fur_probe.js, 개별 실행 전용: 느려서 npm test에 없음)

- 명령: `npm run test:fur`(flicker, 변형 roll·d0.8). 직접: `node tests/fur_probe.js --mode shots|flicker --tag 이름 --variants roll,d0.8,d0.85 [--aa 0] [--view 390x800x2] [--seed 문자열]`. 서버가 필요하고 느린 환경은 `TEST_SLOW=4`(약 3분).
- 변형: `roll`=기준 밀도, `d<배율>`=기준 밀도 배율(d0.8 등). 밀도 uniform만 바꾸므로 앱의 기기별 배율에 의존하지 않는다. 다른 것(색·길이)을 비교하려면 `variants` 처리부(`mat.uniforms`)에 uniform 한 줄을 더한다.
- 고양이는 고정 시드(`--seed`, 기본 `fur_probe`)로 직접 만들고 'sit' 자세로 안정시켜 같은 구도로 찍는다. 같은 PC·브라우저면 실행 간 비교도 되지만, 기준은 같은 실행 안의 변형끼리다.
- 출력: `shots`는 `tests/out/fur_probe/<tag>_aa<0|1>_<변형>_<face|mid>.png`(얼굴 0.7m, 옆 2m). 이어 붙이기: `node tests/lib/montage.js 출력.png 입력1.png 입력2.png [--scale 0.5]`.
- `flicker` 수치: 카메라를 0.5화소씩 돌린 인접 프레임에서 털 영역 화소 중 색이 바뀐 비율(%). `face`=근접, `mid`=중간 거리. 낮을수록 지지직이 적다. 해석은 변화율(변형/roll - 1)로 한다. 예: 밀도 0.8배는 근접 약 -12%, 중간 약 -17%.
- 앱 쪽 전제: `?admin` 때 `window.__pose`(CatView·makeGenome·poseTarget 등)가 노출돼 있어야 한다.

## 느린 환경

- 소프트웨어 렌더링(swiftshader)이라 GPU가 없어도 돌지만 느리다. 제한 시간에 걸리면 `TEST_SLOW=2`(또는 3)로 대기와 제한 시간을 늘린다.
- reg.js·m02c.js는 원래 60~70초 걸린다. 다른 시험·브라우저와 동시에 돌리면 시간 초과가 나기 쉽다.
- 시험 주소에는 이미 `pr`(픽셀 배율)·`shells`(털 겹 수)·`still`(N프레임 뒤 멈춤)을 낮게 넣어 두었다.

## 모듈 구조와 층 규칙 (리팩토링 단계 3)

`prototype/index.html`은 HTML 뼈대·import map·로더만 있고, 코드는 `prototype/src/` 아래 ES 모듈이다(시작 `src/main.js`).
로더는 모듈을 하나라도 못 받으면 로딩 화면에 안내(role=alert)를 띄운다(`load_fail.js`로 확인).
import 는 아래 표의 방향으로만 한다(`check_imports.js`의 LAYERS 표). 위 층이 아래 층을 부르고, 아래 층이 위를 불러야 하면 콜백·알림으로 바꾼다.

| 층(폴더) | import 해도 되는 층 | 들어 있는 것 |
|---|---|---|
| core/ | core | 순수 계산(three·DOM 없음). node 단위 시험 대상 |
| adapters/ | core | 바깥 세상: 브라우저 저장, Caps(window.claude), 로컬 모의, 지역 자료 fetch, 레시피 저장 |
| state/ | core, adapters | 회원·유대·게시판·이름·레시피 목록·회원 범위(GATE)·세계 시계 인스턴스 |
| render/ | core | three.js 장면·고양이 모델·자세·셰이더 |
| sim/ | core, adapters, state, render | 고양이 행동 실행(CatAgent)·만남(Encounter)·놀러가기 인스턴스·교감 반응 고르기 |
| ui/ | 위 전부 | 화면(패널·카드·시트·게시판·공유·홍보·이름·어드민·레시피 구역) |
| app/, main.js | 위 전부 | App 조립. app/ 은 App 의 부분(놀러가기·교감)이고 main.js 가 붙인다 |

- `src/config.js`(배포 설정 자리, 아무것도 import 하지 않음)는 adapters 만 불러올 수 있다(검사표의 config 층).
- 화면 함수는 App 인스턴스를 인자(`app`)나 `init(app)`으로 받는다(주입). 전역 `app`을 쓰는 모듈은 main.js 뿐이다.
- 아래 층이 화면을 다시 그려야 할 때는 알림을 쓴다: `Member.onJoined(fn)`(가입 뒤), `Recipes.notify`(레시피 오류), `Board.on`·`Names.on`·`Recipes.on`.
- 시험용 `window.__*` 노출은 main.js 끝 한곳에서만 한다(일반 주소: `__app`·`__advance`, three 가 스스로 `__THREE__`. `?admin`일 때만 나머지).

## node 단위 시험 (tests/unit/, 리팩토링 단계 2·3)

- `prototype/src/core/*.js`(three·DOM을 쓰지 않는 순수 계산)를 node가 직접 import 한다. 브라우저·서버·npm 의존성이 필요 없다(Node.js 18 이상).
- 실행: `npm run test:unit` 또는 `node --test tests/unit/`. 정적 검사: `npm run test:imports`.
- `prototype/src/package.json`(`"type": "module"`)은 node가 src/ 아래 .js를 ES 모듈로 읽게 하는 표시다. 브라우저 동작과는 상관없다.
- `unit/ref_cases.js`의 계산 함수 하나를 브라우저(`core_ref.js`, 시험용 노출 사용)와 node(`core.test.mjs`, core 직접 import)가 같이 쓴다.
  core 모듈을 고친 뒤 `npm run test:unit`이 깨지면 동작이 바뀐 것이다. 일부러 바꾼 경우에만 `node tests/core_ref.js --baseline`으로 갱신하고 LOG에 이유를 남긴다.
- 레시피 글 해석의 JSON 문법 오류 위치 문구는 JS 엔진 버전마다 다를 수 있어, node 시험은 그 항목의 개수만 비교한다(검증 결과는 그대로 비교).
