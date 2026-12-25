// 실시간 room·lock 단위 시험(M2-9, 설계 2차_연결_실시간.md 8-5·8-6): 가짜 channel·rpc 로 서버 없이. 사용: node --test tests/unit/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFake } from '../fakes/supabase_fake.mjs';
globalThis.location = { hostname: 'example.test', search: '' };
const { createRoom, createLock, channelRetryMs, socketReconnectMs } = await import('../../prototype/src/adapters/supabase_room.js');
const { createSupabaseCaps } = await import('../../prototype/src/adapters/supabase.js');

const mkDoc = () => { const fs = []; return { visibilityState: 'visible', addEventListener: (t, f) => { if (t === 'visibilitychange') fs.push(f); }, set(v) { this.visibilityState = v; fs.forEach((f) => f()); } }; };
const mkTimers = () => { const q = []; return { setTimer: (f, ms) => { const t = { f, ms }; q.push(t); return t; }, clearTimer: (t) => { const i = q.indexOf(t); if (i >= 0) q.splice(i, 1); }, fire: () => { const t = q.shift(); if (t) t.f(); }, size: () => q.length }; };

const tick = () => new Promise((r) => setImmediate(r));
const seenRpc = (over = {}) => ({ rpc: { seen_ping: (a) => ({ here: a.p_r === 'r:11' ? 3 : 1, all: 7 }), ...over } });
// 시간·무작위를 시험이 쥔다: setTimer 는 {f, ms} 목록, now() 는 직접 올린다
const mkClock = () => { const q = []; const c = { t: 1e6, q, setTimer: (f, ms) => { const x = { f, ms }; q.push(x); return x; }, clearTimer: (x) => { const i = q.indexOf(x); if (i >= 0) q.splice(i, 1); }, now: () => c.t,
  fire(pred) { const i = q.findIndex(pred); if (i < 0) throw new Error('timer 없음'); const [x] = q.splice(i, 1); x.f(); }, has: (pred) => q.some(pred) }; return c; };
const PING = (x) => x.ms >= 50000 && x.ms <= 70000, MOVE = (x) => x.ms === 2000, STALE = (x) => x.ms > 180000, RETRY = (x) => x.ms <= 120000 && !PING(x) && x.ms !== 45000;

test('room: 채널은 비공개 방송 전용(Presence 없음), 첫 접속은 즉시 seen_ping, 지역별·전체 수', async () => {
  const { client, channels, calls } = makeFake(seenRpc()); const clk = mkClock();
  const room = createRoom(client, { id: 'me', doc: null, ...clk });
  let n = 0; room.onCount(() => n++);
  assert.equal(room.live, false); assert.equal(room.countOk, false); room.join('r:11');
  assert.equal(channels.length, 1); assert.equal(channels[0].topic, 'gn:site');
  assert.deepEqual(channels[0].opts.config, { private: true });
  assert.equal(room.count('r:11'), 1); // 값 오기 전: 나 한 명
  await tick();
  assert.deepEqual(calls.filter((c) => c.rpc), [{ rpc: 'seen_ping', args: { p_r: 'r:11' } }]);
  assert.equal(room.countOk, true); assert.equal(room.count('r:11'), 3); assert.equal(room.count('*'), 7); assert.equal(room.count('r:26'), 0);
  assert.equal(room.live, false); // 채널이 아직 안 붙었어도 사람 수는 보인다
  channels[0].status('SUBSCRIBED'); assert.equal(room.live, true);
  assert.ok(n >= 2);
  assert.ok(!calls.some((c) => c.op === 'track' || c.op === 'untrack'));
  assert.ok(!JSON.stringify(calls).match(/uid|nick/));
  assert.ok(clk.has(PING)); // 다음 확인 예약(60초±10초)
});

test('room: 60초(±10초)마다 다시 세고, 3분 넘게 못 받으면 값 무효', async () => {
  const { client, calls } = makeFake(seenRpc()); const clk = mkClock(); let r = 0;
  const room = createRoom(client, { id: 'me', doc: null, ...clk, rand: () => r });
  room.join('r:11'); await tick();
  assert.equal(clk.q.find(PING).ms, 50000); r = 1; clk.fire(PING); await tick(); assert.equal(calls.filter((c) => c.rpc).length, 2);
  assert.equal(clk.q.find(PING).ms, 70000);
  clk.t += 179000; assert.equal(room.countOk, true);
  clk.t += 2000; assert.equal(room.countOk, false); assert.equal(room.count('r:11'), 1); // "연결 전" 표시로
  let notified = 0; room.onCount(() => notified++); clk.fire(STALE); assert.equal(notified, 1);
});

test('room: ping 실패는 조용히 넘기고 마지막 값 유지, 이슈는 5분에 1회만', async () => {
  let fail = false; const { client } = makeFake({ rpc: { seen_ping: () => { if (fail) throw { code: 'PGRST000' }; return { here: 2, all: 2 }; } } }); const clk = mkClock();
  const room = createRoom(client, { id: 'me', doc: null, ...clk }); const issues = []; room.onIssue((m, c) => issues.push([m, c]));
  room.join('r:11'); await tick(); assert.equal(room.count('r:11'), 2);
  fail = true; for (let i = 0; i < 3; i++) { clk.t += 60000; clk.fire(PING); await tick(); }
  assert.equal(room.count('r:11'), 2); assert.equal(issues.length, 1); assert.ok(JSON.stringify(issues).includes('seen_ping'));
  clk.t += 301000; clk.fire(PING); await tick(); assert.equal(issues.length, 2);
  fail = false; clk.fire(PING); await tick(); assert.equal(room.countOk, true);
});

test('room: 늦은 응답이 다른 지역 값을 덮지 않는다', async () => {
  const { client, calls } = makeFake(); const clk = mkClock(); const pending = [];
  client.rpc = (name, args) => { calls.push({ rpc: name, args }); return new Promise((res) => pending.push({ args, res })); };
  const room = createRoom(client, { id: 'me', doc: null, ...clk });
  room.join('r:11'); room.join('r:26'); // 첫 응답 전에 이동
  assert.equal(clk.has(MOVE), true);
  pending[0].res({ data: { here: 9, all: 9 }, error: null }); await tick();
  assert.equal(room.countOk, false); // 11 의 값은 버려짐(지금 지역은 26)
  clk.fire(MOVE); assert.equal(pending[1].args.p_r, 'r:26'); pending[1].res({ data: { here: 4, all: 8 }, error: null }); await tick();
  assert.equal(room.count('r:26'), 4); assert.equal(room.count('*'), 8);
});

test('room: 지역 이동은 2초 머문 뒤 1회(연속 이동은 마지막만)', async () => {
  const { client, calls } = makeFake(seenRpc()); const clk = mkClock();
  const room = createRoom(client, { id: 'me', doc: null, ...clk });
  room.join('r:11'); await tick();
  const before = calls.filter((c) => c.rpc).length;
  room.join('r:26'); room.join('r:30'); room.join('r:31');
  assert.equal(clk.q.filter(MOVE).length, 1); assert.equal(calls.filter((c) => c.rpc).length, before);
  clk.fire(MOVE); await tick();
  const rp = calls.filter((c) => c.rpc); assert.equal(rp.length, before + 1); assert.deepEqual(rp[rp.length - 1].args, { p_r: 'r:31' });
  room.join('r:31'); assert.equal(clk.q.filter(MOVE).length, 0); // 같은 지역이면 아무것도 안 함
});

test('room: 숨으면 멈추고, 돌아오면 즉시 1회, 60초 넘게 숨으면 채널 해제 후 재가입', async () => {
  const { client, channels, calls } = makeFake(seenRpc()); const doc = mkDoc(), clk = mkClock();
  const room = createRoom(client, { id: 'me', doc, ...clk, hideMs: 45000 }); room.join('r:11'); await tick(); channels[0].status('SUBSCRIBED');
  const n0 = calls.filter((c) => c.rpc).length;
  doc.set('hidden'); assert.equal(clk.has(PING), false); assert.equal(clk.q.filter((x) => x.ms === 45000).length, 1); // 숨김 해제 타이머만
  doc.set('visible'); assert.equal(clk.q.filter((x) => x.ms === 45000).length, 0); assert.equal(channels.length, 1); await tick(); assert.equal(calls.filter((c) => c.rpc).length, n0 + 1);
  doc.set('hidden'); clk.fire((x) => x.ms === 45000);
  assert.equal(room.live, false); assert.equal(clk.has(RETRY), false); // 의도한 해제는 다시 만들지 않음
  doc.set('visible'); await tick(); assert.equal(channels.length, 2); channels[1].status('SUBSCRIBED');
  assert.equal(room.live, true); assert.equal(channels[0].removed, true);
  channels[0].status('SUBSCRIBED'); channels[0].broadcast('promo', {}); // 옛 채널 사건은 무시
});

test('room: 채널 CLOSED·CHANNEL_ERROR·TIMED_OUT 이면 정리하고 2~20초 뒤 새로 만든다(연속 실패는 지연 증가)', async () => {
  const { client, channels } = makeFake(seenRpc()); const clk = mkClock(); const r = 0.5;
  const room = createRoom(client, { id: 'me', doc: null, ...clk, rand: () => r }); room.join('r:11'); await tick();
  channels[0].status('SUBSCRIBED'); assert.equal(room.live, true);
  channels[0].status('CHANNEL_ERROR');
  assert.equal(room.live, false);
  const t1 = clk.q.find((x) => x.ms === 11000); assert.ok(t1); // 2000 + 0.5*(20000-2000)
  assert.equal(room.count('r:11'), 3); // 채널이 끊겨도 사람 수는 그대로
  await tick(); assert.equal(channels[0].removed, true); // supabase-js 자체 재가입을 멈추려고 정리
  clk.fire((x) => x === t1); await tick(); assert.equal(channels.length, 2);
  channels[1].status('TIMED_OUT'); // 2번째 연속 실패: 상한 40초
  const t2 = clk.q.find((x) => x.ms === 21000 + 0 || x.ms === Math.round(2000 + 0.5 * 38000)); assert.ok(t2);
  clk.fire((x) => x === t2); await tick(); assert.equal(channels.length, 3);
  channels[2].status('SUBSCRIBED'); assert.equal(room.live, true);
  channels[2].status('CLOSED'); // 성공 뒤 실패는 다시 1회차(2~20초)
  assert.equal(room.live, false); assert.ok(clk.q.find((x) => x.ms === 11000));
  channels[2].status('SUBSCRIBED'); assert.equal(room.live, false); // 이미 정리된 채널의 사건은 무시
});

test('channelRetryMs·socketReconnectMs: 범위와 상한', () => {
  assert.equal(channelRetryMs(1, () => 0), 2000); assert.equal(channelRetryMs(1, () => 1), 20000);
  assert.equal(channelRetryMs(2, () => 1), 40000); assert.equal(channelRetryMs(3, () => 1), 80000);
  assert.equal(channelRetryMs(4, () => 1), 120000); assert.equal(channelRetryMs(40, () => 1), 120000);
  for (let n = 1; n <= 8; n++) { const a = socketReconnectMs(n, () => 0), b = socketReconnectMs(n, () => 1); assert.ok(a >= 500 && b <= 45000 && b > a); }
});

test('room: 끊김 이슈는 상태 이름만 5분에 1회 알린다(거부 문구는 구분)', async () => {
  const { client, channels } = makeFake(seenRpc()); const clk = mkClock();
  const room = createRoom(client, { id: 'me', doc: null, ...clk }); const issues = []; room.onIssue((m, c) => issues.push([m, c]));
  room.join('r:11'); await tick();
  channels[0].status('CHANNEL_ERROR'); await tick(); clk.fire(RETRY); await tick();
  channels[1].status('TIMED_OUT'); assert.equal(issues.length, 1); assert.deepEqual(issues[0], ['rt_channel CHANNEL_ERROR', { ev: 'rt_channel', n: 1 }]);
});

test('room: 홍보 수신 on, send 는 무동작', () => {
  const { client, channels, calls } = makeFake();
  const room = createRoom(client, { id: 'me', doc: null }); room.join('r:11');
  const got = []; room.on((k, d) => got.push([k, d]));
  channels[0].broadcast('promo', { code: '26', name: '냥', at: 1 });
  assert.deepEqual(got, [['promo', { code: '26', name: '냥', at: 1 }]]);
  const before = calls.length; room.send('promo', { code: '11' }); assert.equal(calls.length, before);
});

test('lock: promo_claim 번역(ok·busy·오류 코드·network), ttlMs 무시, peek null', async () => {
  const run = (res) => { const { client, calls } = makeFake({ rpc: { promo_claim: () => res } }); return { l: createLock(client), calls }; };
  let { l, calls } = run({ ok: true });
  assert.equal(await l.acquire('promo', { holder: 'x', ttlMs: 10000, data: { code: '11', name: '냥이' } }), true);
  assert.deepEqual(calls[0], { rpc: 'promo_claim', args: { p_code: '11', p_name: '냥이' } });
  assert.equal(l.peek('promo'), null);
  ({ l } = run({ ok: false, code: 'busy' })); assert.equal(await l.acquire('promo', { data: { code: '11', name: '냥' } }), false);
  for (const code of ['rate_limit', 'blocked', 'bad_text', 'auth']) { ({ l } = run({ ok: false, code })); await assert.rejects(l.acquire('promo', { data: {} }), (e) => e.code === code); }
  const bad = makeFake({}); await assert.rejects(createLock(bad.client).acquire('promo', { data: {} }), (e) => e.code === 'network'); // rpc 없음 = 오류
  ({ l } = run({ ok: true, sent: false })); await assert.rejects(l.acquire('promo', { data: {} }), (e) => e.code === 'not_sent');
  ({ l } = run(null)); await assert.rejects(l.acquire('promo', { data: {} }), (e) => e.code === 'network');
  const c = makeFake({ rpc: { promo_clear: () => null } }); await createLock(c.client).clear('promo'); assert.equal(c.calls[0].rpc, 'promo_clear');
});

test('createSupabaseCaps: room·lock 이 채워진다', () => {
  const { client } = makeFake(); const c = createSupabaseCaps(client, {}, undefined, { pollMs: 1e6 }, { doc: null });
  assert.equal(typeof c.room.join, 'function'); assert.equal(typeof c.lock.acquire, 'function');
});
