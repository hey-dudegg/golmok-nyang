// M26-18: 세계 시각 보정, 게시판 열 때만 읽기, WebGL 손실 안내 단위 시험
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { worldOffset } from '../../prototype/src/core/box.js';

test('세계 보정: 60초 미만은 0, 이상은 그대로, 비정상은 0', () => {
  assert.equal(worldOffset(0), 0);
  assert.equal(worldOffset(59999), 0);
  assert.equal(worldOffset(-59999), 0);
  assert.equal(worldOffset(60000), 60000);
  assert.equal(worldOffset(-3600000), -3600000);
  assert.equal(worldOffset(NaN), 0);
  assert.equal(worldOffset(undefined), 0);
});

test('worldNow: 서버 연결 없으면 기기 시각, 큰 차이는 보정', async () => {
  const { worldNow } = await import('../../prototype/src/state/world_time.js');
  const { Box } = await import('../../prototype/src/state/box.js');
  const keep = Box.skew;
  try {
    Box.skew = null; assert.ok(Math.abs(worldNow() - Date.now()) < 50);
    Box.skew = 30000; assert.ok(Math.abs(worldNow() - Date.now()) < 50);
    Box.skew = 7200000; assert.ok(Math.abs(worldNow() - Date.now() - 7200000) < 50);
  } finally { Box.skew = keep; }
});

test('게시판: 시작은 읽지 않고, 열 때 1회 구독, 닫으면 해제', async () => {
  globalThis.addEventListener = () => {}; 
  const { Caps } = await import('../../prototype/src/adapters/caps.js');
  const { Board } = await import('../../prototype/src/state/board.js');
  let subs = 0, unsubs = 0;
  const q = { orderBy: () => q, limit: () => q, onSnapshot: (f) => { subs++; f({ docs: [{ id: 'a', data: () => ({ text: 'x' }) }] }); return () => { unsubs++; }; } };
  const keep = Caps.db; Caps.db = { collection: () => q };
  try {
    Board.start(); assert.equal(subs, 0);
    Board.watch(false); assert.equal(subs, 0);
    Board.watch(true); Board.watch(true); assert.equal(subs, 1); assert.equal(Board.posts.length, 1);
    Board.watch(false); assert.equal(unsubs, 1);
    Board.watch(true); assert.equal(subs, 2);
    Board.watch(false);
  } finally { Caps.db = keep; }
});

function fakeEnv() {
  const ls = {}; const canvas = { addEventListener: (n, f) => { ls[n] = f; } };
  const body = { kids: [], append(e) { this.kids.push(e); } };
  const q = []; let healthy = true, reloaded = 0, renders = 0;
  globalThis.document = { createElement: (t) => { const e = { tag: t, children: [], attrs: {}, style: {}, append(...k) { this.children.push(...k); }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, remove() { const i = body.kids.indexOf(e); if (i >= 0) body.kids.splice(i, 1); }, classList: { add() {} } }; return e; }, createTextNode: (x) => ({ text: x }) };
  const gl = { isContextLost: () => !healthy, getError: () => 0, NO_ERROR: 0 };
  const app = { s: { renderer: { render() { renders++; } }, scene: {}, camera: {} } };
  return { ls, canvas, body, q, app, gl, set healthy(v) { healthy = v; }, reloads: () => reloaded, renders: () => renders, env: { canvas, doc: { body }, gl: () => gl, raf: (f) => q.push(f), reload: () => { reloaded++; } } };
}

test('WebGL 손실: 멈추고 안내, 복구 확인되면 닫고 계속, 저절로 새로고침 안 함', async () => {
  const { setupGlLoss } = await import('../../prototype/src/app/gl_loss.js');
  const f = fakeEnv(); const gl = setupGlLoss(f.app, f.env);
  let prevented = 0; f.ls.webglcontextlost({ preventDefault: () => { prevented++; } });
  assert.equal(prevented, 1); assert.equal(f.app.glLost, true); assert.equal(f.body.kids.length, 1);
  f.ls.webglcontextlost({ preventDefault() {} }); assert.equal(f.body.kids.length, 1, '중복 안내 없음');
  f.ls.webglcontextrestored(); f.q.shift()(); f.q.shift()();
  assert.equal(f.app.glLost, false); assert.equal(f.body.kids.length, 0); assert.equal(f.reloads(), 0); assert.ok(f.renders() >= 1);
  assert.equal(gl.lost(), false);
});

test('WebGL 손실: 복구 확인 실패면 안내 유지, 복구 중 다시 잃으면 확인 취소', async () => {
  const { setupGlLoss } = await import('../../prototype/src/app/gl_loss.js');
  const f = fakeEnv(); setupGlLoss(f.app, f.env);
  f.ls.webglcontextlost({ preventDefault() {} });
  f.healthy = false; f.ls.webglcontextrestored(); f.q.shift()(); f.q.shift()();
  assert.equal(f.app.glLost, true); assert.equal(f.body.kids.length, 1);
  f.healthy = true; f.ls.webglcontextrestored(); f.ls.webglcontextlost({ preventDefault() {} }); f.q.shift()(); f.q.shift()();
  assert.equal(f.app.glLost, true, '다시 잃은 뒤에는 이전 확인이 닫지 못함');
  assert.equal(f.reloads(), 0);
});

// ── 후속: 세계 보정은 RPC 왕복만, 이력 폭, 게시판 첫 읽기 ──
import { measureSkew, worldSkewOn } from '../../prototype/src/core/box.js';

test('왕복 측정: 중간 시각 기준, 느린 응답·시계 변경은 버림', () => {
  assert.equal(measureSkew(10_000_000, 1000, 1400, 50, 450), 10_000_000 - 1200);
  assert.equal(measureSkew(1, 1000, 7000, 0, 6000), null, '왕복 5초 초과');
  assert.equal(measureSkew(1, 1000, 6000, 0, 5000) != null, true, '왕복 5초 경계는 채택');
  assert.equal(measureSkew(1, 1000, 4500, 0, 400), null, '기기 시계가 요청 중 바뀜');
  assert.equal(measureSkew(NaN, 1, 2, 0, 1), null);
  assert.equal(measureSkew(1, 1000, 1400, 450, 50), null, '음수 왕복');
});

test('이력 폭: 60초 이상에서 켜고 50초 미만에서 끈다', () => {
  assert.equal(worldSkewOn(59000, false), false);
  assert.equal(worldSkewOn(60000, false), true);
  assert.equal(worldSkewOn(55000, true), true);
  assert.equal(worldSkewOn(49999, true), false);
  assert.equal(worldSkewOn(-55000, true), true);
});

test('Box: 늦은 방송은 세계 보정(skew)을 바꾸지 않고 응답 왕복만 쓴다', async () => {
  const { Box } = await import('../../prototype/src/state/box.js');
  const { worldNow, worldReset } = await import('../../prototype/src/state/world_time.js');
  const keep = { c: Box.caps, r: Box.region, o: Box.offset, s: Box.skew };
  try {
    worldReset(); Box.skew = null; Box.region = '11';
    Box.caps = { box: { list: async () => ({ now: Date.now() + 3600000, boxes: [] }) } };
    Box.receive({ code: '11', id: '123e4567-e89b-42d3-a456-426614174000', placed: 1, until: Date.now() + 1000000, seed: 1, name: '민지', at: Date.now() - 300000 });
    assert.equal(Box.skew, null, '방송은 skew 미사용');
    assert.ok(Math.abs(worldNow() - Date.now()) < 50);
    await Box.refresh();
    assert.ok(Math.abs(Box.skew - 3600000) < 500);
    assert.ok(Math.abs(worldNow() - Date.now() - 3600000) < 500);
  } finally { Box.caps = keep.c; Box.region = keep.r; Box.offset = keep.o; Box.skew = keep.s; worldReset(); }
});

test('게시판: 첫 읽기 전 loading, 실패는 error, 읽은 뒤 재열기는 이전 글 유지', async () => {
  globalThis.addEventListener = () => {};
  const { Caps } = await import('../../prototype/src/adapters/caps.js');
  const { Board } = await import('../../prototype/src/state/board.js');
  let cb = null, eb = null;
  const q = { orderBy: () => q, limit: () => q, onSnapshot: (f, e) => { cb = f; eb = e; return () => {}; } };
  const keep = Caps.db; Caps.db = { collection: () => q };
  try {
    Board.posts = []; Board.status = 'idle'; Board.unsub = null;
    Board.watch(true); assert.equal(Board.status, 'loading');
    eb(new Error('x')); assert.equal(Board.status, 'error'); assert.equal(Board.posts.length, 0);
    Board.watch(false); Board.watch(true); assert.equal(Board.status, 'loading');
    cb({ docs: [{ id: 'a', data: () => ({}) }] }); assert.equal(Board.status, 'ready');
    Board.watch(false); Board.watch(true); assert.equal(Board.status, 'ready', '재열기: 이전 글 유지');
    eb(new Error('y')); assert.equal(Board.status, 'ready'); assert.equal(Board.posts.length, 1, '갱신 실패해도 이전 글 유지');
    Board.watch(false);
  } finally { Caps.db = keep; }
});

test('게시판: 듣는 쪽이 다시 watch를 불러도(renderBoard처럼) 반복 없음, 실패 뒤 재열기 재시도, 즉시 닫기는 구독 안 남김', async () => {
  globalThis.addEventListener = () => {};
  if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
  const { Caps } = await import('../../prototype/src/adapters/caps.js');
  const { Board } = await import('../../prototype/src/state/board.js');
  let open = false, renders = 0, subs = 0, unsubs = 0, mode = 'ok';
  const render = () => { if (++renders > 50) throw new Error('반복'); Board.watch(open); };
  Board.on(render);
  const q = { orderBy: () => q, limit: () => q, onSnapshot: (f, e) => {
    subs++;
    if (mode === 'throw') throw new Error('동기 예외');
    if (mode === 'sync') f({ docs: [{ id: 's', data: () => ({}) }] });
    if (mode === 'syncClose') { open = false; Board.watch(false); }
    return () => { unsubs++; };
  } };
  const keep = Caps.db;
  try {
    for (const m of ['local', 'ok', 'sync', 'throw']) {
      Caps.db = m === 'local' ? null : { collection: () => q }; mode = m; renders = 0;
      open = true; render(); render();
      assert.ok(renders <= 3, m + ': 다시 그리기 횟수 유한 ' + renders);
      open = false; render(); assert.equal(Board.unsub, null, m + ': 닫으면 구독 없음');
    }
    subs = 0; mode = 'throw'; open = true; render(); open = false; render(); mode = 'ok'; open = true; render();
    assert.equal(subs, 2, '실패 뒤 닫았다 열면 재시도'); assert.ok(Board.unsub);
    open = false; render();
    unsubs = 0; mode = 'syncClose'; open = true; render();
    assert.equal(Board.unsub, null); assert.equal(unsubs, 1, '구독 중 닫히면 바로 해제');
    mode = 'ok'; unsubs = 0; open = true; render(); open = false; render(); assert.equal(unsubs, 1, '열자마자 닫아도 해제');
  } finally { Caps.db = keep; Board.listeners = Board.listeners.filter((f) => f !== render); open = false; Board.watch(false); }
});
