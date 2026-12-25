// M26-23 시험 기간 보강: 읽기 순번·오류 분류·이름 투표 되돌리기·상자 지역·상자 채널·의견 시간 제한·서버 한도 순서
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { hostname: 'site.example', search: '' };
globalThis.addEventListener = () => {};
const mem = new Map(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); }, clear: () => mem.clear(), key: (i) => [...mem.keys()][i] || null, get length() { return mem.size; } } });
const { createDb, toError } = await import('../../prototype/src/adapters/supabase_db.js');
const { Names } = await import('../../prototype/src/state/names.js');
const { Caps } = await import('../../prototype/src/adapters/caps.js');
const { Box, BOX_TEXT } = await import('../../prototype/src/state/box.js');
const { BoxUi } = await import('../../prototype/src/ui/box.js');
const { Board } = await import('../../prototype/src/state/board.js');
const { Feedback, SEND_MS } = await import('../../prototype/src/adapters/feedback.js');
const { onRequest, RATE, RATE_VERIFY } = await import('../../functions/api/feedback.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('하2: 시간 초과(TimeoutError·AbortError)는 network 로 분류', () => {
  assert.equal(toError(Object.assign(new Error('server timeout'), { name: 'TimeoutError' })).code, 'network');
  assert.equal(toError(Object.assign(new Error('x'), { name: 'AbortError' })).code, 'network');
  assert.equal(toError({ message: 'TimeoutError: server timeout' }).code, 'network');
  assert.equal(toError(new Error('뭔가')).code, 'unknown');
});

test('하4: 늦게 도착한 옛 읽기 응답은 버린다', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] }); // 주기는 가짜 시계로 넘긴다: 부하로 실제 시간이 밀려도 결과가 같다 (M26-29)
  const settle = () => new Promise((r) => setImmediate(r)); // 시작된 읽기·응답 처리가 끝날 때까지
  let n = 0; const rel = [];
  const client = { auth: { getSession: async () => ({ data: { session: null } }) }, storage: { from: () => ({ getPublicUrl: () => ({ data: {} }) }) },
    rpc: (fn) => new Promise((res) => { const i = ++n; rel[i] = () => res({ data: [{ id: i === 1 ? 'old' : 'new', body: 'b', created_at: '2026-11-01T00:00:00Z', likes: 0, comments: [] }] }); }) };
  const db = createDb(client, { pollMs: 50 }); const got = [];
  const off = db.collection('posts').orderBy('x').limit(60).onSnapshot((s) => got.push(s.docs.map((d) => d.id).join()), () => {});
  t.after(off); // 검사가 실패해도 타이머가 남지 않게
  await settle(); assert.ok(rel[1], '첫 읽기가 시작됨');
  t.mock.timers.tick(50); await settle(); assert.ok(rel[2], '두 번째 읽기가 시작됨');
  rel[2](); await settle(); rel[1](); await settle();
  assert.deepEqual(got, ['new']);
});

test('하3: 이름 투표가 실패하면 화면 숫자와 내 표를 되돌린다', async () => {
  const saved = Caps.db; let fail = true;
  Caps.db = { doc: () => ({ update: async () => { if (fail) throw new Error('x'); } }), collection: () => ({ limit: () => ({ onSnapshot: () => () => {} }) }) };
  try {
    Names.watch('11', true); Names.list = [{ id: 'a', name: '나비', uid: 'u', up: { u: true }, down: {}, rep: {} }]; Names.ready = true;
    const emits = []; Names.on(() => emits.push(Names.cnt(Names.list[0].up)));
    await assert.rejects(Names.vote(Names.list[0], 'up')); // 내 표('local') 없음 -> 좋아요 시도, 실패
    assert.equal(Names.cnt(Names.list[0].up), 1); assert.equal(!!Names.list[0].up.local, false); assert.equal(emits.at(-1), 1);
    // 연속 누름: 첫 요청이 실패하고 둘째가 이어 성공해도 둘째 값은 지우지 않는다
    let n = 0; Caps.db.doc = () => ({ update: async () => { const my = ++n; await sleep(my === 1 ? 20 : 1); if (my === 1) throw new Error('x'); } });
    const p1 = Names.vote(Names.list[0], 'up'), p2 = Names.vote(Names.list[0], 'up');
    await assert.rejects(p1); await p2;
    assert.equal(Names.list[0].up.local, false); // 둘째(취소)가 마지막 값 — 첫째 실패가 지우지 않았다
    // 실패 뒤 목록이 새로 읽혔으면(다른 객체) 건드리지 않는다
    Names.list = [{ id: 'b', name: '다른', uid: 'u', up: {}, down: {}, rep: {} }]; Caps.db.doc = () => ({ update: async () => { Names.list = [{ id: 'b', name: '새', up: { z: true }, down: {}, rep: {} }]; throw new Error('x'); } });
    await assert.rejects(Names.vote(Names.list[0], 'up')); assert.deepEqual(Names.list[0].up, { z: true });
  } finally { Caps.db = saved; }
});

const mkCaps = (over = {}) => {
  const listeners = []; const room = { live: true, on() {}, onCount: (f) => listeners.push(f) };
  return { mode: 'supabase', room, box: { list: async () => ({ now: Date.now(), boxes: [] }), place: async (c) => ({ now: Date.now(), box: { code: c, id: '123e4567-e89b-42d3-a456-426614174000', placed: Date.now(), until: Date.now() + 3600000, seed: 1, name: '나비' } }) }, listeners, ...over };
};
test('중3: 놓는 도중 지역을 옮기면 옛 지역 상자는 새 지역에 보이지 않는다(시각 보정은 유지)', async () => {
  const caps = mkCaps(); let rel;
  caps.box.place = (c) => new Promise((res) => { rel = () => res({ now: Date.now() + 5000, box: { code: c, id: '123e4567-e89b-42d3-a456-426614174000', placed: Date.now(), until: Date.now() + 3600000, seed: 1, name: '나비' } }); });
  Box.started = false; Box.init(caps); clearInterval(Box.poll); Box.region = '11'; Box.box = null;
  const p = Box.place('나비'); Box.setRegion('26'); rel(); await p;
  assert.equal(Box.get(), null); assert.equal(Box.region, '26'); assert.ok(Math.abs(Box.offset - 5000) < 500);
  caps.box.place = async (c) => ({ now: Date.now(), box: { code: c, id: '223e4567-e89b-42d3-a456-426614174000', placed: Date.now(), until: Date.now() + 3600000, seed: 1, name: '나비' } }); // 같은 지역이면 반영
  await Box.place('나비'); assert.equal(Box.get().mine, true);
});
test('채널: 서버 모드는 방송 채널이 끊겨도 놓기가 열려 있고, 체험 모드는 채널을 따른다. 되살아나면 다시 읽기', async () => {
  const caps = mkCaps(); Box.started = false; Box.init(caps); clearInterval(Box.poll);
  assert.equal(Box.live(), true);
  caps.room.live = false; assert.equal(Box.live(), true); assert.equal(Box.chan(), false);
  let reads = 0; Box.region = '11'; caps.box.list = async () => { reads++; return { now: Date.now(), boxes: [] }; };
  caps.listeners.forEach((f) => f()); caps.room.live = true; caps.listeners.forEach((f) => f()); await sleep(5); assert.equal(reads, 1);
  caps.mode = 'mock'; caps.room.live = false; assert.equal(Box.live(), false);
  const none = mkCaps({ box: null }); Box.caps = none; assert.equal(Box.live(), false);
});

test('중1: 접속 중에 연 게시판은 연결 뒤 start 에서 서버로 다시 구독한다', () => {
  const saved = Caps.db; Caps.db = null; Board.opened = false; Board.unsub = null;
  Board.watch(true); assert.equal(Board.status, 'ready');
  let subs = 0, offs = 0; Caps.db = { collection: () => ({ orderBy: () => ({ limit: () => ({ onSnapshot: (ok) => { subs++; ok({ docs: [{ id: 's1', data: () => ({ text: '서버' }) }] }); return () => { offs++; }; } }) }) }) };
  Board.start();
  assert.equal(subs, 1); assert.deepEqual(Board.posts.map((p) => p.id), ['s1']); Board.watch(false); assert.equal(offs, 1);
  Caps.db = saved;
});

test('하5: 의견 전송 시간 제한 — 시간 초과는 timeout 코드(글은 화면이 유지), 화면 제한이 서버 제한(10초)보다 길다', async () => {
  assert.ok(SEND_MS > 10000);
  const hang = (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
  await assert.rejects(Feedback.sendWeb3Forms({ title: 't', from: '', body: 'b' }, { siteKey: '', fetchImpl: hang, sendMs: 20 }), { code: 'timeout' });
  const bad = async () => new Response(JSON.stringify({ ok: false, code: 'timeout' }), { status: 504 });
  await assert.rejects(Feedback.sendWeb3Forms({ title: 't', from: '', body: 'b' }, { siteKey: '', fetchImpl: bad }), { code: 'timeout' });
  const down = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(Feedback.sendWeb3Forms({ title: 't', from: '', body: 'b' }, { siteKey: '', fetchImpl: down }), (e) => e.code === undefined);
});

const URL_ = 'https://site.example/api/feedback', good = { title: '제목', from: '', body: '내용이에요', honey: '' };
const rq = (b, ip) => new Request(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip }, body: JSON.stringify(b) });
const ENV = { WEB3FORMS_ACCESS_KEY: 'K', TURNSTILE_SECRET_KEY: 'S' };
test('하5: 서버 Web3Forms 호출 시간 초과는 504 timeout', async () => {
  const f = async (u, o) => { if (u.includes('turnstile') || u.includes('challenges')) return new Response(JSON.stringify({ success: true, hostname: 'site.example', action: 'feedback' })); return new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('abort')))); };
  const real = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...a) => real(fn, ms === 10000 ? 20 : ms, ...a);
  try { const r = await onRequest({ request: rq({ ...good, token: 't' }, '10.1.1.1'), env: ENV, fetchImpl: f, now: 5e12 }); assert.equal(r.status, 504); assert.equal((await r.json()).code, 'timeout'); }
  finally { globalThis.setTimeout = real; }
});
test('하6: 캡차 실패는 전송 한도를 쓰지 않고, 확인 호출은 IP당 1분 10건으로 따로 제한', async () => {
  const bad = async () => new Response(JSON.stringify({ success: false }));
  const okc = async (u) => (String(u).includes('challenges') ? new Response(JSON.stringify({ success: true, hostname: 'site.example', action: 'feedback' })) : new Response(JSON.stringify({ success: true })));
  const T = 6e12, ip = '10.2.2.2';
  for (let i = 0; i < 5; i++) assert.equal((await onRequest({ request: rq({ ...good, token: 't' }, ip), env: ENV, fetchImpl: bad, now: T })).status, 403);
  for (let i = 0; i < RATE.max; i++) assert.equal((await onRequest({ request: rq({ ...good, token: 't' }, ip), env: ENV, fetchImpl: okc, now: T })).status, 200); // 실패 5번이 한도를 쓰지 않았다
  assert.equal((await onRequest({ request: rq({ ...good, token: 't' }, ip), env: ENV, fetchImpl: okc, now: T })).status, 429); // 전송 한도 (캡차는 통과)
  // 확인 호출 한도: 총 10건(위 5+3+1=9) 다음 1건까지는 확인, 그 다음은 확인 전에 429
  let calls = 0; const cnt = async (u) => { calls++; return okc(u); };
  await onRequest({ request: rq({ ...good, token: 't' }, ip), env: ENV, fetchImpl: cnt, now: T });
  const r = await onRequest({ request: rq({ ...good, token: 't' }, ip), env: ENV, fetchImpl: cnt, now: T }); assert.equal(r.status, 429); assert.equal(calls, 1);
  assert.equal(RATE_VERIFY.max, 10); assert.equal(RATE.max, 3);
});

test('하3: 이름 투표가 연달아 실패해도 서버에서 확인된 값으로 되돌린다', async () => {
  const saved = Caps.db;
  Caps.db = { doc: () => ({}), collection: () => ({ limit: () => ({ onSnapshot: () => () => {} }) }) };
  // 두 번 누르고(좋아요, 취소) 각 요청의 결과와 끝나는 순서를 정한다
  const run = async (ok1, ok2, secondFirst = false) => {
    Names.watch('11', true); Names.list = [{ id: 'a', name: '나비', uid: 'u', up: { u: true }, down: {}, rep: {} }];
    const ctl = []; Caps.db.doc = () => ({ update: () => new Promise((res, rej) => ctl.push({ res, rej })) });
    const p = [Names.vote(Names.list[0], 'up'), Names.vote(Names.list[0], 'up')].map((x) => x.catch(() => {}));
    for (const i of secondFirst ? [1, 0] : [0, 1]) { if ([ok1, ok2][i]) ctl[i].res(); else ctl[i].rej(new Error('x')); await p[i]; }
    return !!Names.list[0].up.local;
  };
  try {
    for (const rev of [false, true]) {
      assert.equal(await run(false, false, rev), false, '둘 다 실패: 서버에 없는 표가 남지 않는다');
      assert.equal(await run(true, false, rev), true, '첫째만 성공: 첫째 값');
      assert.equal(await run(false, true, rev), false, '둘째만 성공: 둘째 값');
    }
    // 싫어요가 좋아요를 넘겨 숨겨진 것도 실패하면 다시 보인다
    Names.watch('11', true); Names.list = [{ id: 'a', name: '나비', uid: 'u', up: {}, down: {}, rep: {} }];
    Caps.db.doc = () => ({ update: async () => { throw new Error('x'); } });
    await assert.rejects(Names.vote(Names.list[0], 'down')); assert.equal(Names.visible().length, 1);
  } finally { Caps.db = saved; }
});

test('상자 확인 중 시/도를 옮기면 놓이지 않았다고 단정하지 않는다', async () => {
  const caps = mkCaps(); Box.started = false; Box.init(caps); clearInterval(Box.poll); Box.region = '11'; Box.box = null;
  caps.box.place = async () => { Box.setRegion('26'); throw Object.assign(new Error('x'), { code: 'timeout' }); };
  const said = [], { say, render } = BoxUi;
  BoxUi.say = (m) => said.push(m); BoxUi.render = () => {}; BoxUi.input = { value: '나비' }; BoxUi.pending = false;
  try {
    await BoxUi.submit(); await sleep(5);
    assert.ok(BOX_TEXT.unverified); assert.equal(said.at(-1), BOX_TEXT.unverified);
    said.length = 0; Box.region = '11'; caps.box.place = async () => { throw Object.assign(new Error('x'), { code: 'timeout' }); };
    await BoxUi.submit(); await sleep(5);
    assert.equal(said.at(-1), BOX_TEXT.notPlaced, '지역이 그대로면 놓이지 않았다고 안내');
  } finally { BoxUi.say = say; BoxUi.render = render; Box.setRegion(''); }
});
