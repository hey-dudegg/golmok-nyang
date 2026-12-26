// 새 선물 상자 호기심 (M26-33)
import test from 'node:test';
import assert from 'node:assert/strict';
import { CURIOUS, curiousPlan, curiousStart, curiousTick } from '../../prototype/src/core/curious.js';
import { GIFT, PROPS, giftWorld } from '../../prototype/src/core/props.js';
import { makeRng } from '../../prototype/src/core/util.js';

const cats = (n, seed = 'c') => { const r = makeRng(seed); return Array.from({ length: n }, (_, i) => ({ id: 'cat' + i, p: { bold: r(), playful: r() }, kitten: i % 7 === 0, asleep: false })); };
const BOX = { code: '11', id: 'b1', placed: 0, until: 3600000, seed: 7 };

function setup(n = 4, boxId = 'b1') {
  const prop = giftWorld({ ...BOX, id: boxId }, '11'); PROPS.layout = [prop]; PROPS.claims.clear();
  const agents = cats(n).map((c, i) => ({ cat: { id: c.id }, p: c.p, kitten: false, scale: 1, x: -1 + i * 0.6, z: 0.9, yaw: 0, time: 10, action: 'sit', lastAction: 'sit', steps: [], step: null,
    world: { gift: { age: 0 }, blocked: () => false, obstacles: [] }, pm: null, ears: 0, earTwitch() { this.ears++; }, setPose() {}, moveTo() {} }));
  return { prop, agents };
}

test('같은 상자 seed 면 같은 선택, 다른 상자면 달라진다', () => {
  const C = cats(30);
  assert.deepEqual(curiousPlan({ id: 'b1', seed: 7 }, C), curiousPlan({ id: 'b1', seed: 7 }, C));
  assert.deepEqual(curiousPlan({ id: 'b1', seed: 7 }, C), curiousPlan({ id: 'b1', seed: 7 }, [...C].reverse()));
  assert.notDeepEqual(curiousPlan({ id: 'b1', seed: 7 }, C), curiousPlan({ id: 'b2', seed: 8 }, C));
});

test('다가가는 고양이는 2마리까지, 안에 들어가는 것은 첫째만, 자는 고양이는 sleep', () => {
  const C = cats(30); C[3].asleep = true;
  for (let i = 0; i < 100; i++) {
    const v = Object.values(curiousPlan({ id: 'b' + i, seed: i }, C));
    assert.ok(v.filter((q) => q.kind === 'approach').length <= CURIOUS.max);
    assert.ok(v.every((q) => q.then !== 'enter' || q.rank === 0));
    assert.equal(curiousPlan({ id: 'b' + i, seed: i }, C).cat3.kind, 'sleep');
  }
});

test('한 마리 기준 다가감이 다수', () => {
  const n = {};
  const C = cats(400);
  for (const c of C) { const k = curiousPlan(BOX, [c])[c.id].kind; n[k] = (n[k] || 0) + 1; }
  assert.ok(n.approach > 200 && n.wary > 20 && n.ignore > 20, JSON.stringify(n));
});

test('반응 중·외출·직접 조작 고양이는 움직이지 않는다', () => {
  const { prop, agents } = setup();
  agents[0].isReaction = true; agents[1].enc = {}; agents[2].hidden = true; agents[3].manual = true;
  assert.deepEqual(curiousStart(agents, prop), []);
  assert.ok(agents.every((a) => !a.cur && !a.steps.length));
});

test('교감·모자 장면 중인 고양이만 빠지고 나머지 반응은 그대로, 역할은 넘기지 않는다', () => {
  for (let i = 0; i < 20; i++) {
    const all = setup(6, 'b' + i), base = curiousStart(all.agents, all.prop);
    for (let k = 0; k < 6; k++) {
      const { prop, agents } = setup(6, 'b' + i), a = agents[k];
      assert.deepEqual(curiousStart(agents, prop, { busy: a }), base.filter((q) => q.id !== a.cat.id));
      assert.ok(!a.cur && !a.isReaction && !a.steps.length && !a.ears);
    }
  }
  PROPS.layout = [];
});

test('만남 중에는 참여하는 두 마리만 빠진다', () => {
  const all = setup(6), base = curiousStart(all.agents, all.prop);
  const { prop, agents } = setup(6), E = {}, guest = { ...agents[1], cat: { id: 'guest' }, guest: true, enc: E, ext: true, steps: [] };
  agents[0].enc = E; agents[0].ext = true;
  const got = curiousStart([...agents, guest], prop);
  assert.deepEqual(got, base.filter((q) => q.id !== 'cat0'));
  assert.ok(got.length > 0);
  for (const a of [agents[0], guest]) assert.ok(!a.cur && !a.steps.length);
  PROPS.layout = [];
});

test('자는 고양이는 귀만 움직이고 하던 일을 계속한다', () => {
  const { prop, agents } = setup(1); const a = agents[0]; a.action = a.lastAction = 'nap'; const st = a.step = { id: 1 };
  curiousStart(agents, prop);
  assert.equal(a.ears, 2); assert.equal(a.step, st); assert.equal(a.action, 'nap'); assert.ok(!a.cur && !a.isReaction);
});

test('15초 안에 정리, 상자가 사라지면 바로 정리, 다른 반응이 가져가면 손을 뗀다', () => {
  assert.ok(CURIOUS.limit + 2.3 < 15);
  for (const why of ['time', 'gone', 'other']) {
    const { prop, agents } = setup(); curiousStart(agents, prop);
    const on = agents.filter((a) => a.cur); assert.ok(on.length >= 2);
    for (const a of on) { curiousTick(a); assert.ok(a.cur && a.steps.length); }
    if (why === 'time') for (const a of on) a.time += CURIOUS.limit;
    if (why === 'gone') PROPS.layout = [];
    if (why === 'other') for (const a of on) a.lastAction = 'pet';
    for (const a of on) { curiousTick(a); assert.ok(!a.cur); if (why === 'gone') assert.equal(a.steps.length, 0); if (why === 'time') assert.equal(a.steps.length, 1); } // 시간 초과는 상자에서 물러나는 단계만 남는다
  }
  PROPS.layout = [];
});

test('상자 안에 있던 채로 끝나면 먼저 나온다', () => {
  const { prop, agents } = setup(1); const a = agents[0]; curiousStart(agents, prop);
  if (!a.cur) { a.cur = { boxId: prop.boxId, until: 0 }; a.isReaction = true; a.lastAction = CURIOUS.key; a.steps = [{}]; }
  a.slot = { state: 'under', S: { prop: { id: GIFT.id } } }; a.time += 20; curiousTick(a);
  assert.equal(a.steps.length, 2); assert.ok(!a.cur);
  PROPS.layout = [];
});

test('끝낼 때 상자에서 곧장 물러나는 목적지를 잡는다', () => {
  const { prop, agents } = setup(1); const a = agents[0]; let to = null; a.moveTo = (x, z, s, o) => { to = { x, z, ...o }; };
  a.x = prop.x; a.z = prop.z + 0.395; a.yaw = Math.PI; a.cur = { boxId: prop.boxId, until: 0 }; a.isReaction = true; a.lastAction = CURIOUS.key; a.steps = [{}];
  curiousTick(a); a.steps[0].start(a);
  assert.equal(to.x, a.x); assert.ok(to.z > a.z && Number.isFinite(to.z)); assert.equal(to.back, true);
  PROPS.layout = [];
});
