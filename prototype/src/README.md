# prototype/src 모듈 지도 (D-33, 리팩토링 단계 3)
> 코드 작업 전에만 읽는다. CLAUDE.md에서 옮김(2026-10-24, R-18).

`prototype/index.html`은 HTML 뼈대·import map(인라인 script는 이것 하나, CSP 해시)만. 진입 안내·로더(모듈 못 받으면 안내)는 `src/boot.js`(일반 script). 코드는 `prototype/src/` ES 모듈, 시작은 `src/main.js`.
import 방향은 한쪽만: core ← adapters ← state ← render·sim ← ui ← app·main (순환 금지, `npm run test:imports`가 검사).
- `src/core/` 순수 계산(three·DOM 없음, node 단위 시험): util·time·color·genome·regions·behavior(행동표·BOUNDS)·clock·trips· · curious(새 선물 상자 호기심: 누가·무엇을·정리, M26-33)·items(시즌 아이템 등록표)·item_rules(받은 값 검증·합치기·버튼 상태)·item_actions(아이템 반응 item_on·shake_off 등록)
  prop_common(지점 행동 공용: 도약·PS·접근, M23)·prop_actions·prop_actions_more(지점 행동 표)·touch_rules(교감 규칙)·recipe_rules(레시피 검증)·recipe_action(레시피→행동)·notice_rules(안내 문구 줄 순서·시간·합치기, M26-32)·name_rules·format(표기)·sido_map(시/도 지도)·
  feedback_rules(의견 글자 정리·링크 차단·쿨다운, R-16)·text_filter(글·이름 필터 정규식, 서버 gn_text_check 와 같은 결과, M2-6b)·landmarks(명소 고르기·주차 순환·상속·자료 검증·시즌/시간대/날씨 변주, R-17)
- `src/adapters/` 바깥 세상: store(localStorage·Local)·caps(Caps·initCaps)·local_mock(모의 room·lock)·regions_data(경계 fetch)·recipe_store·feedback(의견 전송 모의/Web3Forms 자리·쿨다운 기록, R-16)·landmarks_data(명소 자료 fetch·캐시·실패 시 null, R-17)·supabase(client 입구·익명 세션·user·features)·supabase_db(Caps.db 경로 6개를 표로 번역, 60초 다시 읽기)·capture_pack(캡쳐 그림 규격, 화면에서 아직 안 부름) · item(Caps.item 서버·모의: list·try·clear)
- `src/state/` 상태: members(Member·Bonds)·gate(GATE·Admin·SHARE_ENABLED·PROMO)·board(watch: 열 때만 읽음)·world_time(세계 시각, 서버 보정 M26-18)·names·recipes·clock(세계 시계 인스턴스) · items(전 지역 착용 목록·만료·대기·hold)
- `src/render/` three.js: shaders·cat_model(CatView)·poses·scene(Scene3D)·scene_themes(골목·시장·공원 빌더, 담 뒤 높이 상수)·backdrop(명소 원경 병합·재질, R-17)·backdrop_parts(자연 부품)·backdrop_built(구조물 부품)·backdrop_shapes(공통 모양)  / `src/sim/` agent(CatAgent)·encounter·trips·ask_cat · item_shapes(아이템 모양)·wear_view(붙이기·날리기·정리) / `src/sim/` wear_scene(시도 장면 시간표)
- `src/ui/` 화면: dom(h·toast·시트)·notice(안내 문구 줄 그리기, toast 를 받음, M26-32)·signup·picker·card·names_panel·hello(첫 안내·다시 온 한 줄·이름 권유, 규칙은 core/hello_rules.js, M26-27)·board(게시판 쓰기 잠금)·err_text(오류 코드→문구)·mod_admin(어드민 숨김 검토, M2-6b)·together(사람 수·홍보)·share·feedback(의견 팝업)·feedback_admin(어드민 의견함)·landmark_admin(어드민 명소 미리보기, R-17)·recipe_panel·admin_panel
- `src/config.js` 배포 설정 자리(의견 전송 접근 키·live 스위치, 비밀·이메일 금지, 기본은 모의). 층 규칙에서는 adapters 만 import 한다.
- `src/app/` App 의 부분(err_log: 전역 오류 로그, world_rules: 막힘·입력 M26-18, gl_loss: WebGL 손실 안내 M26-18, visit: 놀러가기, interact: 교감·캡쳐, boot: 시작 단계 실행기 M26-14)을 `src/main.js`가 App 에 붙인다. 시험용 `window.__*` 노출도 main.js 끝 한곳(localhost·127.0.0.1에서만, core/test_host.js).
- 화면 함수는 App 인스턴스를 인자로 받는다(전역 `app`은 main.js 만). 파일 하나 400줄·25KB 넘으면 나눈다.
- 빌드 도구 없이 ES 모듈 + CDN import map을 쓴다 (D-13). 의존성 추가는 CDN 버전 고정으로만, 먼저 확인받는다.
- 기획·행동 설계 원문은 claude.ai 문서 링크(docs/PLAN.md 참고 문서)다. 이 링크는 Claude Code에서 열리지 않을 수 있으니, 필요한 내용은 사용자에게 붙여 달라고 요청한다.
- 이관 전 원본 문서는 docs/archive/legacy/에 있다. 평소에는 읽지 않는다.
