#!/usr/bin/env bash
# DB 대상 확인: SUPABASE_DB_URL 의 프로젝트 ID가 TARGET(test|production)의 것과 같은지 본다. DB에는 접속하지 않는다.
# 사용: TARGET=test scripts/ci/check-db-target.sh   (종료 코드 0=일치, 1=다름·확인 실패)
# 접속 문자열·비밀번호·알 수 없는 ID는 출력하지 않는다.
set +x
set -u
# 기대 ID(공개값). main 의 config.js 에 기대지 않도록 여기에만 둔다. config.js 와의 일치는 tests/unit/db_target.test.mjs 가 본다.
TEST_REF='zbbtvwbkgyivbjokeehg'
PRODUCTION_REF='lpnvmgmzhokbzecrllkr'

say() {
  echo "대상 ${TARGET:-?}: $1"
  echo "- 대상 ${TARGET:-?}: $1" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
}
die() { say "$1"; exit 1; }

case "${TARGET:-}" in
  test) want="$TEST_REF" ;;
  production) want="$PRODUCTION_REF" ;;
  *) TARGET='?'; die "확인 실패(알 수 없는 대상 환경)" ;;
esac
url="${SUPABASE_DB_URL:-}"
url="${url%"${url##*[![:space:]]}"}" # 끝 공백·개행 무시
[ -n "$url" ] || die "확인 실패(Secret SUPABASE_DB_URL 없음)"

# Session pooler 만 받는다: postgresql://postgres.<ID>:<비밀번호>@<지역>.pooler.supabase.com[:포트][/DB][?sslmode=..]
# 비밀번호의 @ / 는 URL 인코딩돼 있어야 한다. host·user 를 덮어쓸 수 있는 다른 쿼리는 받지 않는다.
re='^postgres(ql)?://postgres\.([a-z0-9]{20}):[^@/[:space:]]+@[a-z0-9-]+\.pooler\.supabase\.com(:[0-9]+)?(/[A-Za-z0-9_]*)?(\?sslmode=[a-z-]+)?$'
[[ "$url" =~ $re ]] || die "확인 실패(Session pooler 접속 문자열 형식이 아님)"
got="${BASH_REMATCH[2]}"

case "$got" in
  "$want") say "일치" ;;
  "$TEST_REF") die "다름(실제는 테스트 프로젝트)" ;;
  "$PRODUCTION_REF") die "다름(실제는 운영 프로젝트)" ;;
  *) die "다름(알 수 없는 프로젝트)" ;;
esac
