// 의견 중계 Pages Function 단위 시험(M2-10): 가짜 Request·env·fetch 로 서버 없이.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { onRequest, MAX_BODY_BYTES } = await import('../../functions/api/feedback.js');

const URL_ = 'https://site.example/api/feedback';
const good = { title: '고양이 좋아요', from: '', body: '털이 포근해요', honey: '' };
const req = (body, over = {}) => new Request(URL_, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(over.headers || {}) },
  body: typeof body === 'string' ? body : JSON.stringify(body), ...(over.init || {}),
});
const mk = (ok = true, success = true) => { const calls = []; const f = async (u, o) => { calls.push({ u, o }); return new Response(JSON.stringify({ success }), { status: ok ? 200 : 500 }); }; f.calls = calls; return f; };
const run = async (r, env = { WEB3FORMS_ACCESS_KEY: 'TESTKEY' }, f = mk(), now = Date.now()) => {
  const res = await onRequest({ request: r, env, fetchImpl: f, now }); return { res, j: await res.json(), f };
};
let ipn = 0; const ip = () => ({ 'CF-Connecting-IP': '10.0.0.' + (++ipn) }); // 시험끼리 빈도 제한이 겹치지 않게

test('정상: Web3Forms 로 키와 함께 전달, 응답에 키 없음', async () => {
  const { res, j, f } = await run(req(good, { headers: ip() }));
  assert.equal(res.status, 200); assert.deepEqual(j, { ok: true });
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].u, 'https://api.web3forms.com/submit');
  const sent = JSON.parse(f.calls[0].o.body);
  assert.equal(sent.access_key, 'TESTKEY'); assert.match(sent.subject, /고양이 좋아요/);
  assert.ok(!JSON.stringify(j).includes('TESTKEY'));
});
test('키 없음: 503, 전달 안 함', async () => {
  for (const env of [{}, null]) { const { res, j, f } = await run(req(good, { headers: ip() }), env); assert.equal(res.status, 503); assert.equal(j.code, 'config'); assert.equal(f.calls.length, 0); }
});
test('GET 등 잘못된 메서드: 405', async () => {
  for (const m of ['GET', 'PUT', 'DELETE']) { const { res } = await run(new Request(URL_, { method: m })); assert.equal(res.status, 405); }
});
test('다른 출처 Origin: 403, 같은 출처는 통과', async () => {
  assert.equal((await run(req(good, { headers: { Origin: 'https://evil.example', ...ip() } }))).res.status, 403);
  assert.equal((await run(req(good, { headers: { Origin: 'https://site.example', ...ip() } }))).res.status, 200);
});
test('JSON 이 아닌 형식: 415, 깨진 JSON·배열: 400', async () => {
  assert.equal((await run(req('a=b', { headers: { 'Content-Type': 'text/plain' } }))).res.status, 415);
  assert.equal((await run(req('{깨짐'))).res.status, 400);
  assert.equal((await run(req('[1]'))).res.status, 400);
});
test('크기 초과: 413 (선언·실제 모두)', async () => {
  const big = JSON.stringify({ ...good, body: 'a'.repeat(MAX_BODY_BYTES) });
  assert.equal((await run(req(big, { headers: ip() }))).res.status, 413);
  assert.equal((await run(req(good, { headers: { 'Content-Length': String(MAX_BODY_BYTES + 1), ...ip() } }))).res.status, 413);
});
test('필드: 모르는 필드·숫자 타입은 400, 빈 내용·긴 글·링크는 400', async () => {
  const bad = [{ ...good, extra: 'x' }, { ...good, title: 5 }, { ...good, body: '' }, { ...good, body: '가'.repeat(501) }, { ...good, body: '여기 https://x.example' }];
  for (const b of bad) { const { res, f } = await run(req(b, { headers: ip() })); assert.equal(res.status, 400); assert.equal(f.calls.length, 0); }
});
test('허니팟: 성공처럼 응답하고 보내지 않음', async () => {
  const { res, j, f } = await run(req({ ...good, honey: 'bot' }, { headers: ip() }));
  assert.equal(res.status, 200); assert.equal(j.ok, true); assert.equal(f.calls.length, 0);
});
test('Web3Forms 실패·예외: 502, 내부 내용 노출 없음', async () => {
  for (const f of [mk(false), mk(true, false), async () => { throw new Error('SECRET-INTERNAL'); }]) {
    const { res, j } = await run(req(good, { headers: ip() }), undefined, f);
    assert.equal(res.status, 502); assert.deepEqual(j, { ok: false, code: 'upstream' });
  }
});
test('같은 IP 빈도 제한: 1분 3건 넘으면 429, 1분 뒤 풀림', async () => {
  const h = { 'CF-Connecting-IP': '203.0.113.9' }; const t = 1_000_000;
  for (let i = 0; i < 3; i++) assert.equal((await run(req(good, { headers: h }), undefined, mk(), t + i)).res.status, 200);
  assert.equal((await run(req(good, { headers: h }), undefined, mk(), t + 10)).res.status, 429);
  assert.equal((await run(req(good, { headers: h }), undefined, mk(), t + 61000)).res.status, 200);
});

// ---- M26-17 Turnstile 확인: siteverify 는 가짜 fetch 로만 ----
const VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const ENVT = { WEB3FORMS_ACCESS_KEY: 'TESTKEY', TURNSTILE_SECRET_KEY: 'SECRETX' };
const mkT = (verify) => { // verify: 객체(JSON 응답) | 함수 | 'throw' | 숫자(HTTP 상태)
  const calls = [];
  const f = async (u, o) => {
    calls.push({ u, o });
    if (u === VERIFY) {
      if (verify === 'throw') throw new Error('net');
      if (typeof verify === 'number') return new Response('x', { status: verify });
      return new Response(JSON.stringify(typeof verify === 'function' ? verify(o) : verify), { status: 200 });
    }
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  };
  f.calls = calls; return f;
};
const okV = { success: true, hostname: 'site.example', action: 'feedback' };
const withTok = { ...good, token: 'TOK123' };

test('Turnstile 변수 없음: 토큰 없어도 기존 동작, siteverify 호출 없음', async () => {
  const f = mkT(okV);
  const { res } = await run(req(good, { headers: ip() }), { WEB3FORMS_ACCESS_KEY: 'K' }, f);
  assert.equal(res.status, 200); assert.ok(!f.calls.some((c) => c.u === VERIFY));
  const r2 = await run(req(withTok, { headers: ip() }), { WEB3FORMS_ACCESS_KEY: 'K' }, mkT(okV)); assert.equal(r2.res.status, 200);
});
test('Turnstile: 토큰 없음·빈 값·너무 긴 값은 403 captcha, siteverify·메일 호출 없음', async () => {
  for (const t of [undefined, '', 'x'.repeat(2049)]) {
    const f = mkT(okV);
    const { res, j } = await run(req(t === undefined ? good : { ...good, token: t }, { headers: ip() }), ENVT, f);
    assert.equal(res.status, 403); assert.equal(j.code, 'captcha'); assert.equal(f.calls.length, 0);
  }
});
test('Turnstile: 토큰 숫자형은 400 field', async () => {
  assert.equal((await run(req({ ...good, token: 5 }, { headers: ip() }), ENVT, mkT(okV))).res.status, 400);
});
test('Turnstile: 성공 시 메일 전달, 토큰·비밀 키·IP 가 siteverify 밖으로 새지 않음', async () => {
  const f = mkT(okV);
  const { res } = await run(req(withTok, { headers: { 'CF-Connecting-IP': '203.0.113.9' } }), ENVT, f);
  assert.equal(res.status, 200); assert.equal(f.calls.length, 2);
  const v = f.calls[0]; assert.equal(v.u, VERIFY);
  const p = new URLSearchParams(v.o.body); assert.equal(p.get('response'), 'TOK123'); assert.equal(p.get('secret'), 'SECRETX');
  assert.deepEqual([...p.keys()].sort(), ['response', 'secret']); assert.ok(!v.o.body.includes('203.0.113.9'));
  const mail = f.calls[1]; assert.equal(mail.u, 'https://api.web3forms.com/submit');
  assert.ok(!mail.o.body.includes('TOK123') && !mail.o.body.includes('SECRETX') && !mail.o.body.includes('203.0.113.9'));
});
test('Turnstile: 거절·hostname 다름·action 다름·action 없음은 403 captcha, 메일 안 감', async () => {
  for (const v of [{ success: false, 'error-codes': ['invalid-input-response'] }, { ...okV, hostname: 'evil.example' }, { ...okV, action: 'login' }, { success: true, hostname: 'site.example' }]) {
    const f = mkT(v); const { res, j } = await run(req(withTok, { headers: ip() }), ENVT, f);
    assert.equal(res.status, 403); assert.equal(j.code, 'captcha'); assert.equal(f.calls.length, 1);
  }
});
test('Turnstile: siteverify 장애(네트워크·5xx·깨진 응답)는 502 captcha_unavailable, 통과시키지 않음', async () => {
  for (const v of ['throw', 500, 'broken']) {
    const f = v === 'broken' ? async (u) => (u === VERIFY ? new Response('<html>', { status: 200 }) : new Response('{}')) : mkT(v);
    const { res, j } = await run(req(withTok, { headers: ip() }), ENVT, f);
    assert.equal(res.status, 502); assert.equal(j.code, 'captcha_unavailable');
  }
});
test('Turnstile: 허니팟·형식 오류는 siteverify 호출 전에 걸리고, 전송 한도(1분 3건)는 캡차 통과 뒤에 센다 (M26-23)', async () => {
  const f = mkT(okV);
  assert.equal((await run(req({ ...withTok, honey: 'x' }, { headers: ip() }), ENVT, f)).res.status, 200);
  assert.equal((await run(req({ ...withTok, body: '' }, { headers: ip() }), ENVT, f)).res.status, 400);
  const same = { 'CF-Connecting-IP': '10.9.9.9' }; const t0 = 1e12;
  for (let i = 0; i < 3; i++) await run(req(withTok, { headers: same }), ENVT, mkT(okV), t0);
  const f2 = mkT(okV); assert.equal((await run(req(withTok, { headers: same }), ENVT, f2, t0)).res.status, 429); assert.equal(f2.calls.filter((c) => c.u === VERIFY).length, 1); assert.equal(f2.calls.length, 1); // 확인은 했고 Web3Forms 는 안 불렀다
  assert.equal(f.calls.length, 0);
});
test('Turnstile: 토큰 길이 상한(2048자) 토큰은 본문 한도에 걸리지 않는다', async () => {
  const { res } = await run(req({ ...good, token: 'a'.repeat(2048) }, { headers: ip() }), ENVT, mkT(okV)); assert.equal(res.status, 200);
});
