# 운영 병합 PR 초안 (M26-8, D-137, 2026-12-23)

> 두 단계로 나눕니다. 1단계 DB(SQL·자동화) -> 확인 -> 2단계 화면. 병합과 운영 승인은 사용자가 합니다(D-22, D-38).
> 공개 저장소이므로 PR 본문에 취약점 상세·비밀값을 쓰지 않습니다.

## 1단계: DB PR (브랜치 db-first -> main)
**포함(35개):** `supabase/sql/**`, `supabase/off/**`(적용 안 됨), `supabase/tests/**`, `scripts/ci/run-checks.sh`, `.github/workflows/sql-apply.yml`, `keepalive.yml`. 화면·tests/·docs는 넣지 않습니다.
**영향:** Cloudflare가 main을 다시 배포해도 `prototype/`이 같아 운영 화면은 그대로입니다. main의 `test.yml`은 화면 시험만 보므로 영향 없습니다.

만들기 전 조건
- [x] 테스트 DB에서 `sql-apply`(check 포함) 성공
- [ ] 운영 Supabase Captcha protection 켜기 (USER_TODO 10번)
- [x] GitHub `production` 환경: Required reviewers, Secret 입력 (USER_TODO 5번)
- [x] 14515e8의 `sql-apply`(test) 성공 확인, db-first의 SQL이 이와 같음 (2026-12-25)

**제목:** 운영 DB 준비: SQL 자동 적용과 DB 정지 방지
**본문:** 서버 표·함수(익명 이름, 투표, 신고, 상자, 로그, 90일 익명 기록 정리, 접속 사람 수 seen_now·seen_ping)를 운영 DB에 적용하는 SQL과 자동화만 담았습니다. 사진 저장소(06)는 이번 공개에서 빼 `supabase/off/`로 옮겼고, 투표·게시물 uid 인덱스와 투표 삭제 시 집계 재계산 트리거를 더했습니다. 클라이언트 Presence 쓰기 정책은 없앴습니다. 화면은 바뀌지 않습니다. 병합 후 production 승인으로 SQL이 적용됩니다. 화면은 별도 PR로 올립니다.

사용자가 누를 순서
1. GitHub에서 PR 만들기 -> test 시험 통과 확인 -> 병합.
2. Actions > sql-apply(main) 실행에서 production **Review deployments > Approve** (SQL 적용).
3. Summary에 파일별 "적용" 줄이 12개(01~05·07~13) 모두 있는지 봅니다.
4. Actions > sql-apply > Run workflow: target=production, **run_check 체크** 1회. 성공해야 합니다(가짜 계정을 만들었다 되돌림. production 승인 한 번 더).
5. Actions > keepalive > Run workflow: 두 줄 모두 HTTP 200 확인.

되돌리기: SQL은 되돌리는 파일(`99_rollback.sql`)이 표·데이터를 지우므로 자동 실행하지 않습니다. 실패하면 중단하고 상의합니다. 적용 전이면 승인을 누르지 않고 Reject 합니다.

## 2단계: 화면 PR (test -> main)
만들기 전 조건
- [ ] 1단계 4번(운영 check) 성공, 5번 keepalive 200
- [ ] Turnstile Site Key 반영, 테스트 주소 콘솔에 CSP 오류 없음 (M26-5)
- [ ] 두 브라우저 실시간 확인 (R-12)
- [x] 보안 최종 판정: 조건부 공개 가능 (D-38)

**제목:** 2차 공개: Supabase 연결, 날씨·상자·캣타워, 새 행동, 개인정보 보완
**본문:** 화면과 서버 연결(익명 이름·투표·신고·실시간), 날씨, 소품·새 행동, 개인정보 안내와 90일 정리, CSP 갱신. 전체 회귀·SQL 확인 결과는 만들 때 최신 값으로 적습니다(시험 결과: 팀장 기입).

화면에서 달라지는 점
- 보는 사람 수는 서버가 세어 1~2분 늦게 바뀝니다(실시간이 아닙니다).
- 게시판 입구는 시험 기간에 숨깁니다(기능은 남겨 둠).
- 같은 지역의 이웃 배치가 기기마다 일치합니다.
- 고양이는 다 자란 모습으로 두고 나이만 천천히 듭니다.
- "이웃 등록" 버튼을 숨기고(로그인 보류), 첫 안내·이름 권유·다시 온 사람 한 줄을 넣었습니다(D-147).
- 링크 미리보기 카드가 생기고, 휴대폰에서 "다른 앱으로 보내기"로 공유할 수 있습니다. 개인정보 안내 띠가 한 번 다시 뜹니다.

사용자가 누를 순서
1. PR 만들기 -> 병합. Cloudflare가 새 화면을 배포합니다(DB는 이미 준비됨).
2. test 병합이 SQL(supabase/**) 경로를 바꾸지 않으면 sql-apply는 다시 돌지 않습니다. 돌아도 파일이 같고 재실행 가능해(멱등) 안전하며, production 승인 때 내용이 같은지만 봅니다.
3. 운영 주소에서 이름 짓기·접속 사람 수 확인, 콘솔 CSP 오류 없음.
4. keepalive.yml의 `ref: test` 두 줄 삭제는 후속 작은 PR로 합니다(안 해도 동작).

되돌리기: Cloudflare Pages > Deployments > 이전 배포 Rollback. noindex는 시험 기간 유지(D-133).
