// core/critters.js 경로 함수 단위 시험 (M25-5a): 같은 path·t → 같은 위치, BOUNDS 안
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leafAt, flyAt } from '../../prototype/src/core/critters.js';
import { BOUNDS } from '../../prototype/src/core/behavior.js';

const leaf = { x0: 2.3, z0: 0.2, dir: 1, gusts: [[0.5, 1.4, 0.9], [3.2, 1.0, 0.8], [5, 1.8, 1.0]] };
const fly = { cx: 0.5, cz: 0.3, h0: 0.45, φ1: 1.1, φ2: 2.3, tIn: 2, tOut: 10, tDodge: null, side: -1 };

test('낙엽: 같은 path·t 는 같은 위치, 경계 안', () => {
  for (let t = 0; t < 9; t += 0.13) {
    const a = leafAt(leaf, t), b = leafAt(JSON.parse(JSON.stringify(leaf)), t);
    assert.deepEqual(a, b);
    assert.ok(a.x >= BOUNDS.x0 && a.x <= BOUNDS.x1 && a.z >= BOUNDS.z0 && a.z <= BOUNDS.z1);
    assert.ok(a.y >= 0.004 && a.y <= 0.03);
  }
});
test('낙엽: 바람 사이엔 멈춘다', () => {
  assert.equal(leafAt(leaf, 2.2).x, leafAt(leaf, 3.0).x);
});
test('나비: 결정성·높이 범위·점프 회피 뒤 복귀', () => {
  for (let t = 0; t < 14; t += 0.1) {
    assert.deepEqual(flyAt(fly, t), flyAt({ ...fly }, t));
    const p = flyAt(fly, t); assert.ok(p.y > 0.2 && p.y < 1.8, `y ${p.y}`);
  }
  const d = { ...fly, tDodge: 5 };
  assert.ok(flyAt(d, 5.2).y > flyAt(fly, 5.2).y + 0.1);
  assert.equal(flyAt(d, 5.5).y, flyAt(fly, 5.5).y);
});
test('나비: 등장 시작은 화면 옆 바깥', () => {
  assert.ok(Math.abs(flyAt(fly, 0).x - fly.cx) > 3);
});
// M25-5d 보강: 다른 seed 경로·blocked 바람·나비 높이 범위
import { makeRng } from '../../prototype/src/core/util.js';
import { LEAF_ACTIONS } from '../../prototype/src/core/explore_actions_more.js';

const mkA = (blocked) => ({ x: 0.2, z: 0.3, scale: 1, kitten: false, p: { playful: 0.5 }, B: 0, world: { blocked, day: 1 }, critter: null, lookAt: null });
const leafPath = (seed, blocked) => { const a = mkA(blocked), st = LEAF_ACTIONS.leafChase.steps(a, makeRng('t:' + seed)); st[0].start(a); return a.critter.path; };

test('낙엽: 같은 seed 는 같은 경로, 다른 seed 는 다른 경로', () => {
  assert.deepEqual(leafPath(1), leafPath(1));
  assert.notDeepEqual(leafPath(1), leafPath(2));
});
test('낙엽: 막힌 점이 있으면 바람이 그 앞에서 끝남', () => {
  const free = leafPath(3), blockX = free.x0 + free.dir * 0.3;
  const bl = leafPath(3, (x) => free.dir > 0 ? x > blockX : x < blockX);
  const end = (p) => p.x0 + p.dir * p.gusts.reduce((s, g) => s + g[2], 0);
  assert.ok(Math.abs(end(bl) - free.x0) < Math.abs(end(free) - free.x0));
  assert.ok(free.dir > 0 ? end(bl) <= blockX + 0.1 : end(bl) >= blockX - 0.1 || bl.gusts.length === 1);
});
test('나비: 여러 seed·시간에서 높이·값 유한', () => {
  for (let s = 1; s <= 5; s++) {
    const a = mkA(), r = makeRng('f:' + s); a.r = r; a.yaw = s; LEAF_ACTIONS.butterflyLeap.steps(a, r)[0].start(a);
    const path = a.critter.path;
    for (let t = 0; t < 14; t += 0.2) { const p = flyAt(path, t); assert.ok(Number.isFinite(p.x + p.z) && p.y > 0.15 && p.y < 2.0, `seed ${s} t ${t} y ${p.y}`); }
  }
});
