#!/usr/bin/env bash
# check SQL 한 파일을 실행하고 결과(name<TAB>result)를 판정한다. 접속 문자열은 환경 변수 SUPABASE_DB_URL로만 받는다.
# 사용: scripts/ci/run-checks.sh supabase/tests/check_01_base.sql   (종료 코드 0=전부 PASS, 1=실패)
set -u
f="$1"
out="$(mktemp)"
err="$(mktemp)"
PGOPTIONS='-c statement_timeout=60000' psql "$SUPABASE_DB_URL" -X -q -A -t -F $'\t' -v ON_ERROR_STOP=1 -f "$f" >"$out" 2>"$err"
rc=$?
cat "$err" >&2   # 로그에는 전처럼 남긴다
# 합계 줄('== 합계:'로 시작, result 빈 줄)만 제외한다. 그 밖에 PASS가 아닌 줄은 FAIL.
isum='$1 ~ /^== 합계:/ && $2 == ""'
pass=$(awk -F'\t' 'NF>=2 && $2=="PASS"' "$out" | wc -l)
bad=$(awk -F'\t' "NF>=2 && \$2!=\"PASS\" && !($isum)" "$out" | wc -l)
sum="${GITHUB_STEP_SUMMARY:-/dev/null}"
{
  echo "### $(basename "$f"): $pass PASS / $bad FAIL"
  if [ "$bad" -gt 0 ]; then
    echo; echo "| 시험 | 결과 |"; echo "|---|---|"
    awk -F'\t' "NF>=2 && \$2!=\"PASS\" && !($isum) {print \"| \" \$1 \" | \" \$2 \" |\"}" "$out"
  fi
} >>"$sum"
echo "$(basename "$f"): $pass PASS / $bad FAIL (psql 종료 코드 $rc)"
awk -F'\t' "NF>=2 && \$2!=\"PASS\" && !($isum) {print \"FAIL: \" \$1 \" -> \" \$2}" "$out"
# GitHub 오류 주석: 로그인 없이 보이므로 접속 정보가 섞일 수 있는 내용은 싣지 않는다. 파일당 최대 10줄.
left=10
annotate() {
  local m="$1"
  [ "$left" -gt 0 ] || return 0
  left=$((left - 1))
  if printf '%s' "$m" | grep -qiE '://|@|password|host|pooler|supabase\.(co|com|net)|connection to server|user "|port [0-9]|([0-9]{1,3}\.){3}[0-9]{1,3}|([0-9a-f]{1,4}:){3}'; then
    m="(접속 정보가 섞일 수 있어 생략, 로그 확인)"
  fi
  m="${m//'%'/%25}"; m="${m//$'\r'/%0D}"; m="${m//$'\n'/%0A}"
  echo "::error title=$(basename "$f")::$m"
}
if [ "$rc" -ne 0 ]; then
  # SQL 실행 오류 줄만 옮긴다. 접속 실패 등 다른 형식은 고정 문구로 대신한다.
  first="$(grep -m1 -E '^psql:[^ ]+:[0-9]+: (ERROR|FATAL):' "$err")"
  annotate "psql 종료 코드 $rc: ${first:-접속 또는 실행 오류 (로그 확인)}"
fi
while IFS= read -r line; do
  annotate "$line"
done < <(awk -F'\t' "NF>=2 && \$2!=\"PASS\" && !($isum) {print \$1 \" -> \" \$2}" "$out")
if [ "$rc" -eq 0 ] && [ $((pass + bad)) -eq 0 ]; then annotate "결과 없음"; fi
rm -f "$out" "$err"
if [ "$rc" -ne 0 ]; then echo "psql 실패"; exit 1; fi
if [ $((pass + bad)) -eq 0 ]; then echo "결과 없음"; exit 1; fi
[ "$bad" -eq 0 ]
