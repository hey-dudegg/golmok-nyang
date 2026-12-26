# 사용자 할 일 (2026-11-08 정리, D-110 서울 재생성부터)

> 위에서부터 순서대로 하시면 됩니다. 화면의 메뉴 이름은 조금 다를 수 있습니다.
> 접속 문자열, 비밀번호, secret·service_role 키, User UID는 채팅·저장소에 쓰지 않습니다.
> 채팅으로 알려 주셔도 되는 값은 **Project URL, Publishable key, Turnstile Site Key** 세 가지뿐입니다.

## 1. 기존 도쿄 프로젝트 2개 일시정지
- [x] 각 프로젝트에서 Project Settings → General → **Pause project**를 누릅니다. **삭제는 하지 않습니다.**
- 무료 요금제는 켜 둘 수 있는 프로젝트가 2개까지입니다. 새로 만들 때 개수 제한 안내가 뜨면 팀장에게 알려 주세요.

## 2. 서울 지역에 새 프로젝트 2개 만들기
- [x] New project를 누릅니다. 이름 예: 운영 `golmok-nyang`, 테스트 `golmok-nyang-test` (실명·회사명 금지)
- [x] **Region: Northeast Asia (Seoul)**
- [x] DB 비밀번호는 **영문·숫자만**으로 만들고, 비밀번호 관리자에 보관합니다.

## 3. 새 프로젝트 각각 설정 (두 프로젝트 모두)
- [x] Authentication → Sign In / Providers: **Allow anonymous sign-ins 켬**, Email은 끔. 캡차는 **아직 끈 채로** 둡니다.
- [x] Authentication → URL Configuration: 각 프로젝트에 자기 주소만 넣습니다.
  - 운영: `https://golmok-nyang.pages.dev/`, `https://golmok-nyang.pages.dev/**`
  - 테스트: `https://test.golmok-nyang.pages.dev/`, `https://test.golmok-nyang.pages.dev/**`
- [x] Realtime 설정: **Enable Realtime service 켬**, **Allow public access 끔**

## 4. 팀장에게 공개값 전달 (두 프로젝트 각각, 채팅 가능)
- [x] Project Settings → Data API(또는 API)의 **Project URL** (`https://xxxx.supabase.co`)
- [x] API Keys의 **Publishable key** (`sb_publishable_...`)
- 전달하시면 팀장이 앱 설정(config.js)과 보안 설정(CSP)을 바꿔 `test` 브랜치에 올립니다(승인 후).

## 5. GitHub 환경과 Secret (새 프로젝트 값으로)
저장소 Settings → Environments
- [x] `test` 환경: Deployment branches는 **Selected branches** → `test`
- [x] `production` 환경: **Required reviewers**에 본인을 넣습니다. Prevent self-review는 **체크하지 않습니다**. Deployment branches는 `main`
- [x] 각 환경의 Environment secrets에 두 개를 넣습니다.
  - `SUPABASE_DB_URL`: Connect → Connection String → URI → **Session pooler** 문자열을 넣되, `[YOUR-PASSWORD]`를 대괄호까지 지우고 그 자리에 비밀번호를 넣습니다. 테스트 환경에는 테스트 값, 운영 환경에는 운영 값입니다.
  - `SEED_WORDS_SQL`: 내 컴퓨터의 `supabase/private/seed_words.sql` 내용 전체입니다(두 환경에 같은 값).
- [x] Settings → Actions → General → Workflow permissions: **Read repository contents and packages permissions**

## 6. 자동 적용 결과 확인 (4번 반영을 팀장이 푸시한 뒤)
- [x] (2026-12-20 복구됨) 테스트 DB 주소가 조회되지 않습니다(운영은 정상). Supabase에서 `golmok-nyang-test` 상태를 봅니다.
  - **Paused**면 Restore를 누르고, 켜진 뒤 아래 재실행을 합니다.
  - 프로젝트가 없거나 Project URL이 앱 설정과 다르면 새 **Project URL**과 **Publishable key**를 팀장에게 알려 주세요.
- [x] Actions 탭 → **sql-apply** → 가장 최근 실행을 엽니다. 실패해 있으면 **Re-run all jobs**를 누르고, 기록이 없으면 **Run workflow**(대상 `test`)로 실행합니다.
- [x] (2026-12-20 성공) Summary에 파일별 `N PASS / 0 FAIL`이 나오는지 봅니다. FAIL이 있으면 그 줄을 팀장에게 전달합니다.
  - 특히 `09_cron`(매일 자동 정리 예약)과 `check_09_cron`이 성공했는지 봐 주세요. 실패하면 Database → Extensions에서 **pg_cron**을 켠 뒤 다시 실행합니다.
  - 상자 놓기(M6)의 `10_box`·`check_box`, 로그(M10)의 `11_log`·`check_log`도 함께 성공했는지 봐 주세요.
  - `check_log`에 "11 log_write 시간당 한도(90) 포함" 줄이 PASS인지 봐 주세요(M26 추가). 실패하면 오류 첫 줄을 팀장에게 알려 주세요(로컬에서 SQL을 실행해 보지 못했습니다).
  - 테스트 주소를 두 브라우저로 열어 한쪽에서 "상자 놓아 주기" → 다른 쪽에 2초 안에 보이는지 확인해 주세요.
- [x] (2026-12-23 두 번째 적용도 성공) 같은 실행을 한 번 더 돌려 두 번째도 성공하는지 봅니다(여러 번 실행해도 안전한지 확인).

## 7. 테스트 주소에서 동작 확인
- [ ] `https://test.golmok-nyang.pages.dev/`를 엽니다. 본인 확인(이메일 코드)을 통과합니다.
- [ ] F12 → Console을 엽니다. "서버에 연결되지 않아" 문구가 뜨면 `[supabase] 연결 실패` 뒤의 문구를 팀장에게 전달합니다.
- [ ] 다른 브라우저나 시크릿 창으로 같은 주소를 하나 더 열고, 아래를 확인합니다.
  - 사람 수가 2로 보이는지
  - 한쪽에서 홍보를 누르면 다른 쪽에도 보이는지
  - 이름 짓기와 신고가 되는지
- [ ] (M26-26·27) 휴대폰으로 열어 "고양이를 눌러 쓰다듬어 보세요"가 보이는지, 쓰다듬은 뒤 "이름을 지어 줄까요?"가 한 번 나오는지 봅니다.
- [ ] 휴대폰 공유 창에서 "다른 앱으로 보내기"로 카카오톡에 보내 봅니다. 미리보기 그림은 운영 공개 전에는 안 보일 수 있습니다.
- [ ] 6시간 뒤 다시 열어 내가 지은 이름의 순위나 소식 한 줄이 나오는지 봅니다(소식이 없으면 안 나옵니다).

## 7-0. 재방문 집계 확인 (M26-28, 시험 시작 전 1회)
- [ ] 테스트 프로젝트 SQL Editor에서 `scripts/ops/trial_metrics.sql`을 실행해 오류가 없는지 봅니다. `start_day`는 오늘보다 이전 날짜로 바꿉니다.
- [ ] 테스트 주소에 접속하고 1시간 넘게 지난 뒤 같은 브라우저로 다시 열어, "확인용" 행의 수가 1 늘어나는지 봅니다. 방법은 `docs/design/시험_성공기준_집계.md`에 있습니다. 늘지 않으면 팀장에게 알려 주세요.
- [ ] 시험을 시작하면 매주 같은 요일에 실행해 합계를 같은 문서의 표에 적습니다.

## 7-1. 날씨·자동차 폰 확인 (M3, 테스트 주소 배포 뒤)
- [ ] 주소 끝에 `?wx=rain`, `?wx=snow`를 붙여 비·눈 입자가 보이는지, 눈이 배경에 묻히지 않는지 봅니다.
- [ ] 저사양 폰에서 비·눈 장면이 끊기지 않는지 봅니다.
- [ ] 360 폭 폰에서 날씨 칸·출처 링크(Open-Meteo.com)·이름이 겹치지 않고 링크가 눌리는지 봅니다.
- [ ] 비 올 때 처마가 보이고 고양이가 그 아래로 걸어가 피하는지 봅니다.
- [ ] 로컬 `http://localhost:8000/prototype/?admin&props=1`에서 차 크기·모양을 보고 의견을 줍니다(D-115).

## 8. 어드민 등록 (테스트 → 운영 순)
- [ ] 본인 브라우저로 사이트를 한 번 엽니다.
- [ ] Supabase → Authentication → Users에서 방금 생긴 익명 사용자(만든 시각으로 찾기)의 **User UID**를 복사합니다.
- [ ] SQL Editor에서 `insert into public.admins values ('<복사한 UID>');`를 실행합니다.
- 그 브라우저의 사이트 데이터를 지우면 어드민이 풀립니다. 그때는 다시 등록하고 옛 행을 지웁니다.
- 어드민 기기는 본인만 씁니다.

## 9. 개인정보 안내 확정 (P-44, 채팅으로 답)
- [x] (D-132로 확정) 삭제 요청 때 본인 확인 방법을 정합니다. 제안은 안내 화면에 익명 번호 앞 8자리와 복사 버튼을 두고, 의견 보내기에 그 번호를 붙여 보내는 방식입니다. 좋은지, 다른 방식이 나은지 답해 주세요.

## 10. 캡차 (Turnstile)
- [x] Cloudflare → **Turnstile → Add widget**. 도메인은 `golmok-nyang.pages.dev`, `test.golmok-nyang.pages.dev`, 모드는 **Managed**
- [x] **Site Key**는 팀장에게 전달합니다(공개값). 팀장이 앱에 넣어 배포합니다.
- [x] (2026-12-20 테스트 접속 성공) 테스트 프로젝트: Authentication → Captcha protection에 **Secret Key**를 넣고 켭니다.
- [x] (2026-12-26) **운영 프로젝트**도 같은 방법으로 넣고 켭니다. **12번 병합 전에** 합니다(지금 운영 화면은 새 DB를 쓰지 않아 먼저 켜도 됩니다).
- [ ] 의견 보내기 스팸 방지(M26-17, 화면이 배포된 뒤): Cloudflare Pages → 설정 → 환경 변수에 `TURNSTILE_SECRET_KEY`를 **암호화**로 넣고 다시 배포합니다. 테스트는 Preview, 운영은 Production입니다. 넣은 뒤 의견을 1번 보내 메일이 오는지 봅니다. 안 넣으면 지금처럼 확인 없이 보내집니다.
- [ ] 테스트 주소의 콘솔에 빨간 CSP 오류가 없는지 봅니다.

## 11. 계정 보안 (권장)
- [ ] GitHub, Cloudflare, Supabase에 2단계 인증을 켭니다.
- [ ] Cloudflare에서 Web Analytics를 켜고, 무료 봇 차단(Bot Fight Mode)을 켭니다. 검색 노출 차단(noindex)은 시험 기간 동안 유지합니다(D-133).

## 11-1. 운영 DB가 켜져 있는지 확인 (M26-12, 병합 전)
- [x] (2026-12-26) Supabase에서 `golmok-nyang`(운영)이 **Paused**가 아닌지 봅니다. 멈춰 있으면 Restore를 누릅니다. 정지 방지 예약은 `main`에 올라간 뒤부터 동작합니다.
- [x] (2026-12-26) 운영·테스트 모두 Realtime 설정의 **Allow public access가 꺼져 있는지** 다시 봅니다(3번에서 끔).
- [x] (2026-12-26) 운영 Authentication → Rate Limits에서 익명 로그인 한도 숫자를 봅니다. 숫자는 채팅으로 알려 주셔도 됩니다.

## 12. 운영 공개 (D-137: DB 먼저, 화면 나중. 자세한 순서는 docs/design/운영_병합_PR_초안.md)
### 12-1. DB PR (10번 운영 캡차, 11-1번이 끝난 뒤)
- (2026-12-25) `db-first`를 새 버전(a4a525a)으로 올렸습니다. 10번 운영 캡차와 11-1번을 마친 뒤 진행하시면 됩니다(D-141).
- [x] (2026-12-26) 팀장이 올린 `db-first` 브랜치로 GitHub에서 PR(`db-first` → `main`)을 만들고 병합합니다.
- [x] (2026-12-26) Actions sql-apply의 **production 승인**(Review deployments → Approve)을 누르고, Summary에 "적용" 줄이 12개인지 봅니다.
- [x] (2026-12-26) Actions → sql-apply → Run workflow: 대상 `production`, **run_check 체크**로 1회 실행하고 승인합니다. 성공해야 합니다.
- [x] (2026-12-26) **[테스트]** Supabase `golmok-nyang`(zbbt…) → Authentication → Sign In / Providers에서 **Allow anonymous sign-ins를 켭니다**. 라이브는 `golmok_nyang_live`(lpnv…)입니다.
- [x] (2026-12-26) GitHub에서 `db-first` → `main` PR(keepalive 수정 1개 파일)을 만들고 병합합니다.
- [ ] 병합 뒤 Actions → **keepalive** → Run workflow(`main`)로 실행해, prod·test 두 줄 모두 HTTP 200인지 봅니다. 실패한 옛 실행의 Re-run은 옛 파일로 돌므로 쓰지 않습니다.
### 12-2. 화면 PR (12-1과 7번 확인이 끝난 뒤)
- [ ] `test` → `main` PR을 병합합니다.
- [ ] 카카오톡·스레드에 운영 주소를 보내 미리보기 그림이 뜨는지 봅니다.
- [ ] `https://golmok-nyang.pages.dev/`에서 7번처럼 확인하고, 8번 어드민 등록을 운영에도 합니다.

## 12-3. 백업 (운영 공개 뒤 1주 안, M26-16)
- [ ] `docs/design/운영_백업_삭제요청.md` 3장대로 pg_dump를 설치하고 백업을 1번 만들어 봅니다. 삭제 요청이 오면 같은 문서 2장을 따릅니다.
- [ ] 백업으로 되살리는 연습은 아직 안 해 봤습니다. 첫 백업 뒤 팀장에게 말씀해 주세요.

## 13. 정리 (운영이 잘 동작한 뒤)
- [x] (불필요) 도쿄 프로젝트는 2026-11-28에 이미 삭제함.

## 14. 테스트 사이트 다시 확인 (2026-12-26, M26-30·31, 모두 [테스트])
- [ ] `https://test.golmok-nyang.pages.dev/`를 창 2개(하나는 시크릿)로 열고 한쪽에서 상자를 놓습니다. 고양이와 겹치지 않고 다른 창에도 보이는지 봅니다.
- [ ] 한쪽에서 이름을 짓고 다른 창을 클릭합니다. 이름 목록에 새로고침 없이 나오는지 봅니다.
- [ ] 두 창을 **다른 지역**으로 두고 한쪽에서 홍보합니다. 다른 창에 배너가 보이는지 봅니다. 안 보이면 그 창의 F12 → Console에서 `[realtime]` 줄을 팀장에게 전달합니다.

## 15. 산타 모자·안내 줄·상자 호기심 확인 (2026-12-26, M26-32·33, 모두 [테스트])
- [ ] 휴대폰으로 테스트 주소를 열고 고양이 상태창의 모자 버튼을 누릅니다. 3~5초 뒤 모자를 벗어 던지거나(대부분) 쓰고 있는지 봅니다.
- [ ] 모자를 누른 직후 다른 지역으로 옮겨, 쓰다듬기·츄르 버튼이 바로 눌리는지 봅니다.
- [ ] 상자를 새로 놓고 고양이가 다가가거나 쳐다보는지, 이름판 안의 상자 이름과 신고 버튼이 잘 보이는지 봅니다.
- [ ] 안내 문구가 맨 위에 차례로 나오고(최대 3개) 서서히 사라지는지 봅니다.
