// 개인정보 안내 문안·익명 번호 (M26-6, D-132)
import test from 'node:test';
import assert from 'node:assert/strict';
import { anonShort, PRIVACY_SECTIONS, PRIVACY_NOTICE } from '../../prototype/src/core/privacy_text.js';

test('anonShort: 앞 8자리만, 없거나 이상하면 빈 문자열', () => {
  assert.equal(anonShort('3f2a9c1e-1111-2222-3333-444455556666'), '3f2a9c1e');
  assert.equal(anonShort(null), '');
  assert.equal(anonShort('ab'), '');
  assert.equal(anonShort(12345678), '');
});
test('문안: 서울·가명·삭제 요청 번호·익명 고지', () => {
  const all = PRIVACY_SECTIONS.flatMap((s) => s.lines).join('\n');
  assert.ok(all.includes('서울 지역 서버'));
  assert.ok(all.includes('직접 알아볼 수 없어요'));
  assert.ok(!all.includes('누구인지 알 수 없어요. ') || !all.includes('날마다 바뀌는 암호'));
  assert.ok(all.includes('익명 번호 8자리'));
  assert.ok(!all.includes('확인 필요'));
  assert.equal(PRIVACY_SECTIONS.filter((s) => s.anon).length, 1);
  assert.ok(PRIVACY_NOTICE.long.includes('익명 계정'));
});
