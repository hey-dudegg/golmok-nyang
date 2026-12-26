// 선물 상자 비켜 주기 (M26-30): 놓기 전 비킴, 이동 중 관통 없음, 의도한 접촉 유지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLEAR, giftClearFor, giftContact, giftOverlap, giftSteer, giftYieldTick, stepAside } from '../../prototype/src/core/gift_yield.js';
import { rectPush } from '../../prototype/src/core/props.js';

const BOX = { id: 'gift0', x: 0, z: 0.3, hx: 0.275, hz: 0.225, rot: 0 };
const DT = 1 / 30, SPEED = 0.26;
// 최소 고양이: 이동·단계 처리만 흉내 낸다
function cat(x, z, yaw = 0, obstacles = [BOX]) {
  const a = { x, z, y: 0, yaw, scale: 1, steps: [], step: null, move: null, arrived: true, pq: { goal: { hr: 0 } }, world: { obstacles, blocked: () => false }, pose: null };
  a.moveTo = (tx, tz) => { a.move = { x: tx, z: tz }; a.arrived = false; };
  a.setTarget = (t) => { a.pose = t; };
  return a;
}
function frame(a) {
  if (!a.step && a.steps.length) { a.step = a.steps.shift(); a.step.start(a); }
  if (a.step && a.step.tick(a, DT)) a.step = null;
  giftYieldTick(a, DT);
  if (a.move && !a.arrived) {
    const M = a.move, to = giftSteer(a, M), dx = to.x - a.x, dz = to.z - a.z, d = Math.hypot(dx, dz);
    if (Math.hypot(M.x - a.x, M.z - a.z) < 0.05) a.arrived = true;
    else { a.yaw = Math.atan2(dx, dz); const s = Math.min(d, SPEED * DT); a.x += dx / d * s; a.z += dz / d * s; }
  }
}

test('놓기 전: 상자 자리에 걸친 고양이는 걸어서 비키고, 순간 이동하지 않는다', () => {
  for (const [x, z, yaw] of [[0, 0.3, 0], [0.4, 0.3, -Math.PI / 2], [0, -0.1, 0], [0.1, 0.65, Math.PI]]) {
    const a = cat(x, z, yaw, []);
    assert.ok(giftOverlap(a, BOX).depth > 0);
    let n = 0;
    while (giftClearFor([a], BOX) && n < 120) { const px = a.x, pz = a.z; frame(a); assert.ok(Math.hypot(a.x - px, a.z - pz) <= SPEED * DT + 1e-9); n++; }
    assert.ok(giftOverlap(a, BOX).depth <= 0, `${x},${z}: ${n}프레임`);
  }
});

test('이동 중: 상자 너머로 갈 때 돌아가며 몸통이 뚫지 않는다', () => {
  for (const [from, to] of [[[-1, 0.3], [1, 0.3]], [[0, -0.6], [0, 1.0]], [[-0.8, -0.3], [0.8, 0.8]]]) {
    const a = cat(...from); a.moveTo(...to);
    let worst = 0;
    for (let n = 0; n < 600 && !a.arrived; n++) { frame(a); worst = Math.max(worst, giftOverlap(a, BOX).depth); }
    assert.ok(a.arrived, `${from} -> ${to} 도착`);
    assert.ok(worst <= 0.03, `${from} -> ${to} 깊이 ${worst.toFixed(3)}`);
  }
});

test('목적지가 상자 안이면 바깥에 멈춘다', () => {
  const a = cat(-1, 0.3); a.moveTo(0, 0.3);
  for (let n = 0; n < 600 && !a.arrived; n++) frame(a);
  assert.ok(a.arrived && !rectPush(BOX, a.x, a.z, CLEAR - 0.06));
});

test('의도한 접촉(상자 안·지점·뛰어넘기·접근점)은 비키지 않는다', () => {
  const ap = { giftAp: { x: 0, z: 0.695, act: 'giftSniff' }, action: 'giftSniff' };
  for (const extra of [{ layer: 'gift0' }, { slot: { S: { prop: { id: 'gift0' } } } }, { hop: {} }, ap]) {
    const a = Object.assign(cat(0, ap === extra ? 0.695 : 0.3, Math.PI), extra);
    assert.ok(giftContact(a));
    giftYieldTick(a, DT);
    assert.equal(a.steps.length, 0);
  }
  assert.ok(!giftContact(Object.assign(cat(0, 0.695, Math.PI), { ...ap, action: 'sit' })), '다른 행동이면 접촉 아님');
});

test('비켜난 뒤에는 하던 단계를 이어 간다', () => {
  const a = cat(0, 0.3); let ticks = 0, starts = 0;
  a.step = { start() { starts++; }, tick: () => { ticks++; return false; } };
  stepAside(a, BOX); stepAside(a, BOX);
  assert.equal(a.steps.length, 2);
  for (let n = 0; n < 300; n++) frame(a);
  assert.ok(ticks > 0 && starts === 0 && giftOverlap(a, BOX).depth <= 0);
});
