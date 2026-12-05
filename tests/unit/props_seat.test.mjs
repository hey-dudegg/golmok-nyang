// 의자·화분 단위 시험 (M25-4b): 모양 상수·지점, seatLayout 결정성·한 장면 하나·기존 배치(차·담·상자·캣타워) 불변
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAIR, POT, PROP_KINDS, layoutFor, slotWorld } from '../../prototype/src/core/props.js';

const pick = (l) => l.map((p) => [p.kind, +p.x.toFixed(3), +p.z.toFixed(3)]);
test('의자·화분 지점: 좌판·흙 높이, 사각형 크기', () => {
  assert.equal(PROP_KINDS.chair.slots[0].y, CHAIR.seatY); assert.equal(PROP_KINDS.pot.slots[0].y, POT.soil);
  assert.equal(PROP_KINDS.chair.hx, 0.23); assert.equal(PROP_KINDS.pot.hz, 0.25);
  for (const k of ['chair', 'pot']) { const s = PROP_KINDS[k].slots[0]; assert.equal(s.action, 'perchSit'); assert.equal(s.cap, 1); assert.ok(slotWorld({ x: 0, z: 0, rot: 0, dir: 1 }, s).az > PROP_KINDS[k].hz); }
});
test('seatLayout: 같은 code → 같은 자리, 한 장면에 하나, 자리 안', () => {
  let chairs = 0, pots = 0;
  for (const theme of ['park', 'alley', 'market']) for (let i = 0; i < 100; i++) {
    const a = layoutFor({ theme, code: 'q' + i, obstacles: [] }), b = layoutFor({ theme, code: 'q' + i, obstacles: [] }), s = a.filter((p) => p.kind === 'chair' || p.kind === 'pot');
    assert.deepEqual(a, b); assert.ok(s.length <= 1);
    for (const p of s) { assert.ok(p.x >= -2.0 - 1e-6 && p.x <= 2.0 + 1e-6 && p.z >= -1.2 - 1e-6 && p.z <= -0.4 + 1e-6, `${theme} q${i}`); if (p.kind === 'chair') chairs++; else pots++; }
  }
  assert.ok(chairs > 40 && pots > 40);
});
test('기존 차·담·상자·캣타워 좌표 불변 (M25-4b 이전 값)', () => {
  const base = (theme, code) => pick(layoutFor({ theme, code, obstacles: [] }).filter((p) => p.kind !== 'chair' && p.kind !== 'pot'));
  assert.deepEqual(base('park', 'q0'), [['lowwall', 0.194, -1.128], ['crate', -0.75, -0.6], ['tower', -1.35, -1.3]]);
  assert.deepEqual(base('alley', 'q0'), [['lowwall', 0.194, -1.128], ['crate', -0.748, -0.418], ['tower', -1.35, -1.1]]);
  assert.deepEqual(base('market', 'q1'), [['crate', 0.2, -0.421], ['crate', 2.1, -0.592], ['crate', 0.9, -0.35]]);
  assert.deepEqual(pick(layoutFor({ theme: 'park', code: 'q0', obstacles: [] }).filter((p) => p.kind === 'chair')), [['chair', 0.65, -0.4]]);
});
test('force.chair·force.pot: 그 자리 그대로', () => {
  assert.deepEqual(pick(layoutFor({ theme: 'park', code: 'a', obstacles: [], force: { chair: { x: 0.5, z: -0.7 } } }).filter((p) => p.kind === 'chair')), [['chair', 0.5, -0.7]]);
  assert.deepEqual(pick(layoutFor({ theme: 'alley', code: 'a', obstacles: [], force: { pot: { x: -1, z: -0.5 } } }).filter((p) => p.kind === 'pot')), [['pot', -1, -0.5]]);
});
