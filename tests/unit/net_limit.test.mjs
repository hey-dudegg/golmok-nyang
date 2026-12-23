// 서버 무응답 시간 제한 (M26-19): 무응답·정상·호출자 취소·업로드·auth·Realtime, 시간 초과 뒤 화면 상태.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimitedFetch, netLimitFor, NET_LIMIT_MS, NET_UPLOAD_MS } from '../../prototype/src/adapters/net_limit.js';
import { createDb } from '../../prototype/src/adapters/supabase_db.js';

// 응답이 없다가 signal 이 abort 되면 그 이유로 reject 하는 가짜 fetch
const hang = () => (u, init) => new Promise((ok, no) => { if (init.signal.aborted) return no(init.signal.reason); init.signal.addEventListener('abort', () => no(init.signal.reason), { once: true }); });
const SB = 'https://x.invalid';

test('제한 시간 고르기: 읽기·쓰기 15초, 올리기 60초, Realtime 없음', () => {
  assert.equal(netLimitFor(SB + '/rest/v1/posts', 'GET'), NET_LIMIT_MS);
  assert.equal(netLimitFor(SB + '/rest/v1/rpc/x', 'POST'), NET_LIMIT_MS);
  assert.equal(netLimitFor(SB + '/auth/v1/signup', 'POST'), NET_LIMIT_MS);
  assert.equal(netLimitFor(SB + '/storage/v1/object/captures/p/1.png', 'POST'), NET_UPLOAD_MS);
  assert.equal(netLimitFor(SB + '/storage/v1/object/captures/p/1.png', 'DELETE'), NET_LIMIT_MS);
  assert.equal(netLimitFor('wss://x.invalid/realtime/v1/websocket', 'GET'), 0);
});

test('무응답이면 시간 뒤 TimeoutError 로 끝난다', async () => {
  const f = createLimitedFetch(hang(), { ms: 20 });
  await assert.rejects(f(SB + '/rest/v1/posts', { method: 'GET' }), { name: 'TimeoutError' });
});

test('정상 응답은 그대로 주고 타이머를 치운다', async () => {
  let cleared = 0; const ok = { ok: true };
  const f = createLimitedFetch(async () => ok, { clearT: (t) => { cleared++; clearTimeout(t); } });
  assert.equal(await f(SB + '/rest/v1/posts'), ok); assert.equal(cleared, 1);
});

test('호출자 signal 취소를 따른다(이미 취소됨 포함)', async () => {
  const f = createLimitedFetch(hang(), { ms: 5000 });
  const c = new AbortController(); const p = f(SB + '/rest/v1/posts', { signal: c.signal });
  c.abort(new DOMException('user', 'AbortError'));
  await assert.rejects(p, { name: 'AbortError' });
  const c2 = new AbortController(); c2.abort(new DOMException('user', 'AbortError'));
  await assert.rejects(f(SB + '/rest/v1/posts', { signal: c2.signal }), { name: 'AbortError' });
});

test('올리기는 60초 쪽 값, auth 는 15초 쪽 값을 쓴다', async () => {
  const seen = [];
  const f = createLimitedFetch(hang(), { ms: 10, uploadMs: 120, setT: (fn, ms) => { seen.push(ms); return setTimeout(fn, ms); } });
  await assert.rejects(f(SB + '/auth/v1/token?grant_type=refresh_token', { method: 'POST' }), { name: 'TimeoutError' });
  await assert.rejects(f(SB + '/storage/v1/object/captures/p/1.png', { method: 'POST' }), { name: 'TimeoutError' });
  assert.deepEqual(seen, [10, 120]);
});

test('Realtime 은 감싸지 않고 base 를 그대로 부른다', async () => {
  let got; const f = createLimitedFetch(async (u, i) => { got = i; return 1; });
  await f('https://x.invalid/realtime/v1/api/broadcast', { method: 'POST' });
  assert.equal(got.signal, undefined);
});

test('base 가 동기로 던져도 타이머를 치운다', async () => {
  let cleared = 0;
  const f = createLimitedFetch(() => { throw new Error('boom'); }, { clearT: () => { cleared++; } });
  assert.throws(() => f(SB + '/rest/v1/posts'), /boom/); assert.equal(cleared, 1);
});

test('쓰기가 시간 초과되면 오류로 끝나 화면이 멈추지 않고, 자동 재시도는 없다', async () => {
  let calls = 0;
  const lim = createLimitedFetch(hang(), { ms: 10 });
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    from: () => ({ insert: () => ({ select: () => ({ single: async () => { calls++; try { await lim(SB + '/rest/v1/posts', { method: 'POST' }); } catch (e) { return { data: null, error: { message: e.message } }; } return {}; } }) }) }),
  };
  const db = createDb(client, {});
  await assert.rejects(db.collection('posts').add({ text: 'hi' })); // 기존 오류 경로로 던진다
  assert.equal(calls, 1);
});
