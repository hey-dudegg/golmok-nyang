// 시즌 아이템 단위 시험(M26-32 W2): 검증·합치기·만료·쿨다운·끊긴 답·모의판·'wear' 수신·요청 수. 서버 없이. 사용: node --test tests/unit/items.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFake } from '../fakes/supabase_fake.mjs';
globalThis.location = { hostname: 'example.test', search: '' };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const P = '../../prototype/src/';
const { validateWear, validateItemList, mergeWear, itemView } = await import(P + 'core/item_rules.js');
const { createItem, createMockItem, MOCK_ITEM } = await import(P + 'adapters/item.js');
const { createRoom } = await import(P + 'adapters/supabase_room.js');
const { createSupabaseCaps } = await import(P + 'adapters/supabase.js');
const { createItems, ITEM_POLL_MS, ITEM_HOLD_MAX_MS } = await import(P + 'state/items.js');

const ID = '123e4567-e89b-42d3-a456-426614174000', ID2 = '223e4567-e89b-42d3-a456-426614174000';
const T = 1e9;
const W = (o = {}) => ({ code: '11', item: 'santa_hat', id: ID, placed: T, until: T + 3600000, mine: false, ...o });
const LIST = (o = {}) => ({ now: T, open: ['santa_hat'], wait_s: 0, left: 10, wears: [], ...o });
const tick = () => new Promise((r) => setImmediate(r));
// 시간·타이머를 시험이 쥔다. item 은 가짜 어댑터, room 은 가짜 방송
function setup(over = {}) {
  const c = { t: T, q: [], polls: [], lists: 0, data: LIST() };
  const doc = { visibilityState: 'visible', fs: [], addEventListener(t, f) { this.fs.push(f); }, set(v) { this.visibilityState = v; this.fs.forEach((f) => f()); } };
  const room = { live: true, hs: [], cs: [], on(f) { this.hs.push(f); }, onCount(f) { this.cs.push(f); }, send(k, d) { this.hs.forEach((f) => f(k, d)); }, set(v) { this.live = v; this.cs.forEach((f) => f()); } };
  const item = { list: async () => { c.lists++; return validateItemList(c.data); }, try: async () => ({ win: false, now: c.t, wait_s: 180, left: 9, wear: null }), ...over };
  const items = createItems({ doc, now: () => c.t, setTimer: (f, ms) => { const x = { f, ms }; c.q.push(x); return x; }, clearTimer: (x) => { const i = c.q.indexOf(x); if (i >= 0) c.q.splice(i, 1); }, setPoll: (f, ms) => c.polls.push({ f, ms }) });
  return { c, doc, room, item, items, start: () => items.init({ item, room }) };
}
const reject = (code, extra) => async () => { throw Object.assign(new Error(code), { code }, extra); };

test('검증: 착용·목록. 모르는 아이템·나쁜 코드·id·시각은 버린다', () => {
  assert.deepEqual(validateWear(W()), { ...W(), at: null });
  for (const bad of [{ code: '99' }, { item: 'crown' }, { item: 'toString' }, { id: 'x' }, { until: T }, { until: T + 3 * 3600000 }, { placed: 'a' }]) assert.equal(validateWear(W(bad)), null);
  assert.equal(validateItemList({ now: T, open: [] }), null);
  const v = validateItemList(LIST({ open: ['crown', 'santa_hat'], wears: [W(), W({ item: 'crown' })], wait_s: -5, left: 1e9 }));
  assert.deepEqual(v.open, ['santa_hat']); assert.equal(v.wears.length, 1); assert.equal(v.wait_s, 0); assert.equal(v.left, 999);
});

test('합치기·버튼 상태', () => {
  assert.equal(mergeWear(W({ mine: true }), W({ until: T + 5 })).until, T + 5);
  assert.equal(mergeWear(W({ mine: true }), W()).mine, true);
  assert.equal(mergeWear(W(), W({ id: ID2, placed: T + 1 })).id, ID2);
  assert.equal(mergeWear(W({ placed: T + 9 }), W({ id: ID2 })).id, ID);
  const base = { ok: true, item: 'santa_hat', left: 3, waitMs: 0, now: T };
  assert.deepEqual(itemView(base), { phase: 'ready', item: 'santa_hat', text: '산타 모자 씌우기', canTry: true });
  assert.equal(itemView({ ...base, waitMs: 61000 }).text, '아직 삐졌어요 · 2분 뒤');
  assert.equal(itemView({ ...base, wear: W({ until: T + 42 * 60000 }) }).text, '산타 모자 쓰는 중 · 42분 남음');
  assert.equal(itemView({ ...base, left: 0 }).phase, 'limit');
  assert.equal(itemView({ ...base, item: null }).phase, 'hidden');
  assert.equal(itemView({ ...base, ok: false }).phase, 'hidden');
});

test('어댑터: rpc 이름·인자, 거부 코드의 부가 값, 모양 틀린 답은 network', async () => {
  const mk = (rpc) => { const f = makeFake({ rpc }); return { ...f, a: createItem(f.client) }; };
  const ok = mk({ item_try: () => ({ ok: true, win: true, now: T, wait_s: 180, left: 9, wear: W({ mine: true }), sent: true }) });
  assert.equal((await ok.a.try('11', 'santa_hat')).wear.mine, true);
  assert.deepEqual(ok.calls.find((x) => x.rpc === 'item_try').args, { p_code: '11', p_item: 'santa_hat' });
  await assert.rejects(mk({ item_try: () => ({ ok: false, code: 'worn', now: T, wear: W() }) }).a.try('11', 'santa_hat'), (e) => e.code === 'worn' && e.wear.id === ID && e.now === T);
  await assert.rejects(mk({ item_try: () => ({ ok: false, code: 'wait', wait_s: 30, left: 4 }) }).a.try('11', 'santa_hat'), (e) => e.code === 'wait' && e.wait_s === 30 && e.left === 4);
  for (const rpc of [() => { throw new Error('x'); }, () => null, () => ({ ok: true, win: true, now: T })]) await assert.rejects(mk({ item_try: rpc }).a.try('11', 'santa_hat'), (e) => e.code === 'network');
  await assert.rejects(mk({ item_list: () => ({ ok: false, code: 'auth' }) }).a.list(), (e) => e.code === 'auth');
  await assert.rejects(mk({ item_clear: () => ({ ok: false, code: 'forbidden' }) }).a.clear('11'), (e) => e.code === 'forbidden');
  assert.equal(typeof createSupabaseCaps(makeFake({}).client, {}).item.try, 'function');
});

test("room: 'wear' 수신은 검증한 것만 전달", () => {
  const { client, channels } = makeFake({ rpc: { seen_ping: () => ({ here: 1, all: 1 }) } });
  const room = createRoom(client, { id: 'me', doc: null, setTimer: () => 1, clearTimer: () => {} });
  const got = []; room.on((k, p) => got.push([k, p && p.item])); room.join('r:11');
  const emit = (payload) => channels[0].broadcast('wear', payload);
  emit(W()); emit(W({ item: 'crown' })); emit(null);
  assert.deepEqual(got, [['wear', 'santa_hat']]);
});

test('요청 수: 시작 1회, 5분 주기, 다시 보임·채널 복구는 5초 안 중복 생략, 숨김은 건너뜀', async () => {
  const s = setup(); await s.start(); assert.equal(s.c.lists, 1);
  assert.equal(s.c.polls.length, 1); assert.equal(s.c.polls[0].ms, ITEM_POLL_MS);
  s.doc.set('visible'); s.room.set(false); s.room.set(true); await tick(); assert.equal(s.c.lists, 1);
  s.c.t += 6000; s.doc.set('hidden'); s.c.polls[0].f(); await tick(); assert.equal(s.c.lists, 1);
  s.doc.set('visible'); s.room.set(false); s.room.set(true); await tick(); assert.equal(s.c.lists, 2);
  s.c.t += 6000; s.room.set(false); s.room.set(true); await tick(); assert.equal(s.c.lists, 3);
  s.room.set(true); s.c.polls[0].f(); await tick(); assert.equal(s.c.lists, 4);
});

test('수신·만료·소식: 모르는 아이템 무시, 소식은 id 마다 한 번, 해제 방송, 만료 타이머', async () => {
  const s = setup(); const news = [], why = []; s.items.onNews((w) => news.push(w.id)); s.items.on((w) => why.push(w));
  await s.start();
  s.room.send('wear', W({ item: 'crown', at: T })); assert.equal(s.items.wear('11'), null);
  s.room.send('wear', W({ at: T })); s.room.send('wear', W({ at: T }));
  assert.equal(s.items.wear('11110').id, ID); assert.deepEqual(news, [ID]);
  const exp = s.c.q.find((x) => x.ms === 3600200); assert.ok(exp);
  s.c.t = T + 3600000; exp.f(); assert.equal(s.items.wear('11'), null); assert.ok(why.includes('expire'));
  s.room.send('wear', W({ code: '26', id: ID2, placed: T + 3600000, until: T + 7200000 }));
  s.room.send('wear', W({ code: '26', id: ID2, placed: T + 3600000, until: T + 3600001, at: T + 3600002 }));
  assert.equal(s.items.wear('26'), null); assert.deepEqual(news, [ID, ID2]);
});

test('늦게 온 목록은 그 사이 방송을 덮어쓰지 않는다', async () => {
  let done; const s = setup({ list: () => new Promise((r) => { done = r; }) });
  const p = s.start(); s.room.send('wear', W({ at: T })); done(validateItemList(LIST())); await p;
  assert.equal(s.items.wear('11').id, ID);
});

test('목록을 못 읽으면 버튼 숨김, 받은 착용은 남는다', async () => {
  const s = setup(); await s.start(); s.room.send('wear', W({ at: T }));
  s.item.list = reject('network'); assert.equal(await s.items.refresh(), false);
  assert.deepEqual(s.items.open(), []); assert.equal(s.items.view('26').phase, 'hidden'); assert.ok(s.items.wear('11'));
});

test('쿨다운: 실패 답·wait·rate_limit 거부가 대기·남은 횟수에 반영', async () => {
  const s = setup(); await s.start();
  assert.deepEqual(await s.items.try('11', 'santa_hat'), { win: false });
  assert.equal(s.items.view('11').phase, 'wait'); assert.equal(s.items.left(), 9); assert.equal(s.items.waitMs(), 180000);
  s.c.t += 180000; assert.equal(s.items.view('11').phase, 'ready');
  s.item.try = reject('wait', { wait_s: 30, left: 4 }); await assert.rejects(s.items.try('11', 'santa_hat')); assert.equal(s.items.waitMs(), 30000);
  s.item.try = reject('rate_limit', { wait_s: 0, left: 0 }); await assert.rejects(s.items.try('11', 'santa_hat')); assert.equal(s.items.view('11').phase, 'limit');
  await assert.rejects(s.items.try('11', 'crown'), (e) => e.code === 'closed');
});

test('hold: 답보다 방송이 먼저 와도 release 까지 착용·소식을 미룬다', async () => {
  let done; const s = setup({ try: () => new Promise((r) => { done = r; }) }); const news = []; s.items.onNews((w) => news.push([w.code, w.mine])); await s.start();
  const release = s.items.hold('11'); const p = s.items.try('11', 'santa_hat');
  await assert.rejects(s.items.try('26', 'santa_hat'), (e) => e.code === 'pending');
  s.room.send('wear', W({ at: T })); s.room.send('wear', W({ code: '26', id: ID2, at: T }));
  assert.equal(s.items.wear('11'), null); assert.equal(s.items.view('11').phase, 'pending'); assert.deepEqual(news, [['26', false]]);
  done({ win: true, now: T, wait_s: 180, left: 9, wear: W({ mine: true }) });
  assert.equal((await p).win, true); assert.equal(s.items.wear('11'), null);
  release(); release();
  assert.equal(s.items.wear('11').mine, true); assert.deepEqual(news, [['26', false], ['11', true]]);
  s.items.hold('28'); s.c.q.find((x) => x.ms === ITEM_HOLD_MAX_MS).f(); assert.notEqual(s.items.view('28').phase, 'pending'); // 빠뜨려도 풀린다
});

test('끊긴 답: 목록에 내 착용이 있으면 성공, 없거나 남의 것이면 unverified', async () => {
  const s = setup({ try: reject('network') }); await s.start();
  await assert.rejects(s.items.try('11', 'santa_hat'), (e) => e.code === 'unverified');
  s.c.data = LIST({ wears: [W()] }); await assert.rejects(s.items.try('11', 'santa_hat'), (e) => e.code === 'unverified');
  s.c.data = LIST({ wears: [W({ id: ID2, mine: true, placed: T + 1 })] });
  const r = await s.items.try('11', 'santa_hat'); assert.equal(r.win, true); assert.equal(r.recovered, true); assert.equal(r.wear.id, ID2);
});

test('모의판: 결과 지정, 착용·간격·하루 한도·해제, 다른 탭 방송', async () => {
  store.clear();
  const sent = [], room = { send: (k, d) => sent.push([k, d]) }; const m = createMockItem(room);
  m.setOutcome(false); assert.equal((await m.try('11', 'santa_hat')).win, false); assert.equal(sent.length, 0);
  await assert.rejects(m.try('11', 'santa_hat'), (e) => e.code === 'wait' && e.wait_s === MOCK_ITEM.GAP_S && e.left === 9);
  store.delete('gn.itemlog'); m.setOutcome(null); store.set('gn.itemwin', '1');
  const r = await m.try('11', 'santa_hat'); assert.equal(r.win, true); assert.equal(r.wear.mine, true);
  assert.equal(sent[0][0], 'wear'); assert.ok(validateWear(sent[0][1])); assert.ok(!('mine' in sent[0][1]));
  assert.equal((await createMockItem(room).list()).wears[0].mine, false);
  await assert.rejects(m.try('11', 'santa_hat'), (e) => e.code === 'worn' && !!e.wear);
  await m.clear('11'); await new Promise((d) => setTimeout(d, 5)); assert.equal((await m.list()).wears.length, 0);
  store.set('gn.itemlog', JSON.stringify({})); m.setOutcome('drop');
  await assert.rejects(m.try('26', 'santa_hat'), (e) => e.code === 'network'); assert.equal((await m.list()).wears[0].code, '26');
  store.clear(); m.setOutcome(false); const realNow = Date.now; let t = realNow();
  try { Date.now = () => t; for (let i = 0; i < MOCK_ITEM.PER_DAY; i++) { await m.try('11', 'santa_hat'); t += MOCK_ITEM.GAP_S * 1000; } await assert.rejects(m.try('11', 'santa_hat'), (e) => e.code === 'rate_limit'); } finally { Date.now = realNow; }
});
