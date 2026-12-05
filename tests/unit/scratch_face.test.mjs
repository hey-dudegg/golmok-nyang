// M25-7b: 긁기 서는 자리(facePoint) 순수 계산 — 자동차 바퀴(캣타워는 제외)
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { facePoint } from '../../prototype/src/core/explore_actions.js';
import { footOf, CAR } from '../../prototype/src/core/props.js';

const car = { kind: 'car', x: 0, z: -0.6, rot: 0 };
const WX = CAR.l / 2 - 0.62;

test('캣타워는 nearScratch 대상 아님(SCRATCH_KINDS 에서 제외)', () => {
  assert.ok(!/SCRATCH_KINDS = new Set\([^)]*tower/.test(readFileSync('prototype/src/core/explore_actions.js', 'utf8')));
});
test('자동차: 가장 가까운 바퀴 옆, 바퀴 바깥 면(풋프린트) 밖', () => {
  const hz = footOf('car').hz;
  for (const [x, z, sx, sz] of [[1, 0.5, 1, 1], [-1, -2, -1, -1], [0.9, -2, 1, -1]]) {
    const p = facePoint(car, { x, z }, 0.15), q = facePoint(car, { x, z }, 0);
    assert.ok(Math.abs(p.x - sx * WX) < 1e-6 && Math.abs(q.x - sx * WX) < 1e-6);
    assert.ok(Math.abs(Math.abs(p.z + 0.6) - (hz + 0.15)) < 1e-6 && Math.sign(p.z + 0.6) === sz);
    assert.ok(Math.abs(Math.abs(q.z + 0.6) - hz) < 1e-6);
  }
});
