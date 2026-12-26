// 시즌 아이템 모양·장면 단위 시험 (M26-32 W3): 시간표·중간 취소·12초 강제 해제·REACTION_KEYS 불변·반복 뒤 도형 수. 사용: node --test tests/unit/wear.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('../lib/three_loader.mjs', import.meta.url);
const P = '../../prototype/src/';
const THREE = await import('three');
const { REACTIONS, REACTION_KEYS } = await import(P + 'core/behavior.js');
const before = [...REACTION_KEYS];
const { createWearScene, canTryWear, itemWant, SCENE } = await import(P + 'sim/wear_scene.js');
const { createWearView, WEAR_LIE_S, WEAR_FADE_S } = await import(P + 'render/wear_view.js');
const { SHAPES, fitHat } = await import(P + 'render/item_shapes.js');

function cat(scene, seed = 4) {
  const root = new THREE.Group(), head = new THREE.Object3D(); head.scale.setScalar(1.34); head.position.y = 0.3; root.add(head); scene.add(root);
  const log = [];
  return { log, v: { root, rig: { head }, dim: { head: 1.34, fluff: 1, ear: 1, face: 1, scale: 1 } }, cat: { g: { furLen: 1 } }, yaw: 0, hidden: false, guest: false, slot: null, jump: null, hop: null,
    rm: { range: (lo, hi) => (seed >= lo && seed <= hi ? seed : lo) }, react(k) { log.push(['react', k]); }, say(t) { log.push(['say', t]); } };
}
function setup(seed) {
  const scene = new THREE.Scene(), a = cat(scene, seed), q = [];
  const app = { mascot: a, agents: [a], busy: false, away: null, enc: null, glLost: false, dong: { c: '11' } };
  const view = createWearView({ scene }), busy = [];
  const S = createWearScene(app, { view, onBusy: (b) => busy.push(b), setTimer: (f, ms) => { const x = { f, ms }; q.push(x); return x; }, clearTimer: (x) => { const i = q.indexOf(x); if (i >= 0) q.splice(i, 1); } });
  const run = (sec) => { for (let i = 0; i < Math.round(sec * 10); i++) S.tick(0.1); };
  return { scene, a, app, view, S, q, busy, run };
}
const hats = (o) => { let n = 0; o.traverse((c) => { if (c.name === 'santaHat') n++; }); return n; };
const state = (c) => ({ log: JSON.stringify(c.a.log), hat: c.view.wearing(c.a), loose: c.view.looseCount(), busy: c.app.busy });

test('반응 등록: REACTIONS 에는 있고 REACTION_KEYS(교감·후보)는 그대로', () => {
  assert.ok(REACTIONS.item_on && REACTIONS.shake_off);
  assert.deepEqual(REACTION_KEYS, before);
  assert.ok(!REACTION_KEYS.includes('item_on') && !REACTION_KEYS.includes('shake_off'));
});

test('모양: 삼각형 1,500개 이하, 여러 개가 도형·재료를 나눠 쓴다, 테는 귀 사이에', () => {
  const a = SHAPES.santaHat(), b = SHAPES.santaHat();
  let tri = 0; a.children.forEach((m) => { tri += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; });
  assert.ok(tri <= 1500, 'tri=' + tri);
  a.children.forEach((m, i) => { assert.equal(m.geometry, b.children[i].geometry); assert.equal(m.material, b.children[i].material); assert.ok(m.userData.shared); });
  assert.ok(fitHat({ furLen: 1.18, fluff: 1.3 }).y > fitHat({ furLen: 0.78 }).y);
  for (const ear of [0.85, 1, 1.25]) assert.ok((0.029 + 0.0095) * fitHat({ ear }).scale <= 0.044);
});

test('시간표: 결과 전 3~5초는 성공·실패가 같고, 그 뒤에 갈라진다', async () => {
  for (const reveal of [3, 4.2, 5]) {
    const L = setup(reveal), W = setup(reveal);
    const pl = L.S.start({ win: false }), pw = W.S.start({ win: true });
    assert.ok(L.app.busy && W.app.busy);
    for (let i = 0; i < Math.round(reveal * 10) - 1; i++) { L.run(0.1); W.run(0.1); assert.deepEqual(state(L), state(W)); }
    L.run(0.2); W.run(0.2);
    assert.deepEqual(L.a.log.slice(1), [['react', 'shake_off'], ['say', '냐앙!!']]);
    assert.deepEqual(W.a.log, [['react', 'item_on']]);
    L.run(SCENE.FLING + 0.1);
    assert.equal(L.view.wearing(L.a), null); assert.equal(L.view.looseCount(), 1);
    L.run(3); W.run(1);
    assert.deepEqual(await pl, { done: true, win: false }); assert.deepEqual(await pw, { done: true, win: true });
    assert.ok(!L.app.busy && !W.app.busy); assert.equal(W.view.wearing(W.a), 'santa_hat'); assert.equal(L.q.length, 0);
    assert.equal(L.view.looseCount(), 1); // 장면이 끝나도 바닥에 남아 있다
    L.run(WEAR_LIE_S + WEAR_FADE_S + 1); assert.equal(L.view.looseCount(), 0); assert.equal(hats(L.scene), 0);
  }
});

test('중간 취소: 지역 이동·자리 비움·만남·화면 손실마다 busy 해제와 모자 정리', async () => {
  const causes = { region: (c) => { c.app.mascot = cat(c.scene); }, away: (c) => { c.app.away = {}; }, enc: (c) => { c.app.enc = {}; }, gl: (c) => { c.app.glLost = true; } };
  for (const [why, hit] of Object.entries(causes)) for (const at of [0.5, 4.2, 5]) { // 붙인 직후·결과 뒤·날아가는 중
    for (const byFrame of [true, false]) {
      const c = setup(4), p = c.S.start({ win: false });
      c.run(at); hit(c);
      if (byFrame) c.run(0.1); else c.q.find((x) => x.ms === SCENE.CHECK_MS).f(); // 프레임이 멈춰도 확인 타이머가 끊는다
      const r = await p;
      assert.equal(r.cancelled, why); assert.equal(r.done, false);
      assert.equal(c.app.busy, false); assert.equal(c.busy.at(-1), false); assert.equal(hats(c.scene), 0); assert.equal(c.q.length, 0); assert.equal(c.S.running(), false);
    }
  }
});

test('12초 뒤에는 무조건 푼다 / 시작할 수 없으면 바로 끝난다', async () => {
  const c = setup(4), p = c.S.start({ win: true });
  c.q.find((x) => x.ms === SCENE.MAX_MS).f();
  assert.equal((await p).cancelled, 'timeout'); assert.equal(c.app.busy, false); assert.equal(hats(c.scene), 0);
  c.app.busy = true; c.app.away = {};
  assert.equal((await c.S.start({ win: true })).cancelled, 'away'); assert.equal(c.app.busy, false);
  c.app.away = null; const p1 = c.S.start({}); assert.equal((await c.S.start({})).cancelled, 'busy'); assert.equal(c.app.busy, true);
  c.S.dispose(); assert.equal((await p1).cancelled, 'dispose'); assert.equal(c.app.busy, false);
});

test('낮은 fps: 장면 시간이 실제보다 느려도(3fps, dt 0.05) 끝까지 간다', async () => {
  for (const win of [false, true]) {
    const c = setup(5), p = c.S.start({ win });
    let wall = 0;
    for (let f = 1; c.S.running() && f <= 600; f++) {
      c.S.tick(0.05);
      if ((wall += 1000 / 3) >= SCENE.MAX_MS) { wall = 0; const i = c.q.findIndex((x) => x.ms === SCENE.MAX_MS); c.q.splice(i, 1)[0].f(); }
    }
    assert.deepEqual(await p, { done: true, win }); assert.equal(c.app.busy, false); assert.equal(c.q.length, 0);
    if (!win) assert.equal(c.view.looseCount(), 1);
  }
});

test('진짜 멈춤: 진행이 한 구간(12초) 없으면 정리하고 busy 를 푼다', async () => {
  const c = setup(5), p = c.S.start({ win: false });
  const fire = () => c.q.splice(c.q.findIndex((x) => x.ms === SCENE.MAX_MS), 1)[0].f();
  c.run(1); fire(); assert.equal(c.S.running(), true); // 그동안 진행했으면 한 번 더 기다린다
  fire();
  assert.equal((await p).cancelled, 'timeout'); assert.equal(c.app.busy, false); assert.equal(hats(c.scene), 0); assert.equal(c.q.length, 0);
});

test('canTryWear: 상태별 판정', () => {
  const c = setup(4), a = c.a, why = () => canTryWear(c.app).why;
  assert.equal(canTryWear(c.app).ok, true);
  const sl = (state, mode, id) => ({ state, S: { slot: { mode, id } } });
  a.slot = sl('on', 'on', 'hood'); assert.equal(why(), undefined);
  a.slot = sl('under', 'in', 'in'); assert.equal(why(), undefined);
  a.slot = sl('under', 'under', 'under'); assert.equal(why(), 'hidden');
  a.slot = sl('under', 'in', 'den'); assert.equal(why(), 'hidden');
  a.slot = sl('rising', 'on', 'top'); assert.equal(why(), 'hidden');
  a.slot = null; a.jump = {}; assert.equal(why(), 'hidden'); a.jump = null;
  a.guest = true; assert.equal(why(), 'guest'); a.guest = false;
  c.app.enc = {}; assert.equal(why(), 'enc'); c.app.enc = null;
  c.app.busy = true; assert.equal(why(), 'busy');
});

test('sync: 있어야 할 모습에 맞춘다(손님 모자·조용히 벗기·퇴장 정리)', () => {
  const c = setup(4), g = cat(c.scene); g.guest = true; c.app.agents.push(g); c.app.enc = { guest: g, trip: { from: '26' } };
  const wears = { 26: { item: 'santa_hat' } }, want = itemWant(c.app, { wear: (code) => wears[code] || null });
  c.S.sync(want); assert.equal(c.view.wearing(g), 'santa_hat'); assert.equal(c.view.wearing(c.a), null);
  c.app.enc = null; c.S.sync(want); assert.equal(c.view.wearing(g), 'santa_hat'); // 떠나는 동안에도 쓰고 간다
  wears[11] = { item: 'santa_hat' }; c.S.sync(want); c.S.sync(want); assert.equal(hats(c.scene), 2);
  delete wears[11]; c.S.sync(want); assert.equal(c.view.wearing(c.a), null); assert.equal(hats(c.scene), 2); // 흐려지는 중
  c.run(WEAR_FADE_S + 0.2); assert.equal(hats(c.scene), 1);
  c.app.agents.splice(1, 1); c.S.sync(want); assert.equal(hats(c.scene), 0);
});

test('20회 반복해도 장면의 도형·재료 수가 그대로, 떼어낸 재료는 해제', async () => {
  const c = setup(4), live = new Set();
  const origClone = THREE.Material.prototype.clone, origDispose = THREE.Material.prototype.dispose;
  THREE.Material.prototype.clone = function () { const m = origClone.call(this); live.add(m); return m; };
  THREE.Material.prototype.dispose = function () { live.delete(this); return origDispose.call(this); };
  const count = () => { const g = new Set(), m = new Set(); let n = 0; c.scene.traverse((o) => { n++; if (o.geometry) g.add(o.geometry.uuid); if (o.material) m.add(o.material.uuid); }); return [n, [...g].sort().join(), [...m].sort().join()]; };
  try {
    let first = null;
    for (let i = 0; i < 20; i++) {
      const p = c.S.start({ win: i % 4 === 3 });
      c.run(12); await p;
      c.S.sync(() => null); c.run(WEAR_FADE_S + 0.2); // 성공한 모자도 착용 시간이 끝나 벗는다
      if (i === 0) first = count();
    }
    assert.deepEqual(count(), first); assert.equal(live.size, 0); assert.equal(c.q.length, 0); assert.equal(c.view.looseCount(), 0);
  } finally { THREE.Material.prototype.clone = origClone; THREE.Material.prototype.dispose = origDispose; }
});
