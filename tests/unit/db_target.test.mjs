// sql-apply 의 DB 대상 확인(scripts/ci/check-db-target.sh): 기대 ID와 config.js 일치, 가짜 접속 문자열 판정. DB에는 접속하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const script = read('scripts/ci/check-db-target.sh');
const TEST = script.match(/^TEST_REF='([a-z0-9]{20})'/m)[1];
const PROD = script.match(/^PRODUCTION_REF='([a-z0-9]{20})'/m)[1];
const config = read('prototype/src/config.js');
const ref = (name) => config.match(new RegExp(`^\\s*${name}:\\s*\\{.*?url:\\s*'https://([a-z0-9]+)\\.supabase\\.co'`, 'm'))?.[1];
// main 의 config.js 는 화면 병합 전까지 옛 주소다. 이 두 옛 값일 때만 건너뛰고, 그 밖의 불일치는 실패. 병합 뒤에는 지워도 된다.
const OLD = ref('prod') === 'slgvsyhftdfravmxorse' && ref('test') === 'tfaakrfrifduelifditf';

test('기대 프로젝트 ID가 config.js 와 같다', { skip: OLD && 'config.js 가 옛 주소(화면 병합 전)' }, () => {
  assert.equal(ref('test'), TEST);
  assert.equal(ref('prod'), PROD);
});

// Windows 의 'bash' 는 WSL 일 수 있어 Git Bash 를 지정한다.
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
const noBash = process.platform === 'win32' && !existsSync(bash) && 'Git Bash 없음';
const PW = 'FakePw';
const pooler = (id, pw = PW) => `postgresql://postgres.${id}:${pw}@aws-0-fake.pooler.supabase.com:5432/postgres`;
const UNKNOWN = 'abcdefghijklmnopqrst';

const cases = [
  ['test 일치', 'test', pooler(TEST), 0, '일치'],
  ['production 일치', 'production', pooler(PROD), 0, '일치'],
  ['인코딩된 비밀번호(@ :)', 'test', pooler(TEST, `${PW}%40a%3Ab`), 0, '일치'],
  ['끝 개행·sslmode', 'test', `${pooler(TEST)}?sslmode=require\r\n`, 0, '일치'],
  ['서로 바뀜(test 에 운영)', 'test', pooler(PROD), 1, '다름(실제는 운영 프로젝트)'],
  ['서로 바뀜(production 에 테스트)', 'production', pooler(TEST), 1, '다름(실제는 테스트 프로젝트)'],
  ['알 수 없는 ID', 'test', pooler(UNKNOWN), 1, '다름(알 수 없는 프로젝트)'],
  ['빈 값', 'test', '', 1, 'Secret SUPABASE_DB_URL 없음'],
  ['직접 접속 형식', 'test', `postgresql://postgres:${PW}@db.${TEST}.supabase.co:5432/postgres`, 1, '형식이 아님'],
  ['인코딩 안 된 @', 'test', pooler(TEST, `${PW}@x`), 1, '형식이 아님'],
  ['쿼리로 user 덮어쓰기', 'test', `${pooler(TEST)}?user=postgres.${PROD}`, 1, '형식이 아님'],
  ['알 수 없는 대상 환경', 'staging', pooler(TEST), 1, '알 수 없는 대상 환경'],
];

for (const [name, target, url, status, text] of cases) {
  test(`DB 대상 확인: ${name}`, { skip: noBash }, () => {
    const env = { ...process.env, TARGET: target, SUPABASE_DB_URL: url };
    delete env.GITHUB_STEP_SUMMARY;
    const r = spawnSync(bash, ['-x', fileURLToPath(new URL('scripts/ci/check-db-target.sh', root))], { env, encoding: 'utf8' });
    const out = r.stdout + r.stderr;
    assert.equal(r.status, status);
    assert.ok(r.stdout.includes(text), r.stdout);
    for (const secret of [PW, UNKNOWN, 'pooler.supabase.com:5432', `db.${TEST}`]) assert.ok(!out.includes(secret), `출력에 ${secret} 포함`);
  });
}
