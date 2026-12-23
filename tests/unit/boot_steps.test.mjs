// M26-14: 시작 단계 하나가 던지거나 거절돼도 다음 단계(Live·BoxUi 등)는 순서대로 불리고, 실패는 단계 이름과 함께 기록된다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSteps, bootAfterCaps, bootErrText } from '../../prototype/src/app/boot.js';

const mk = (ran) => [
  ['a', () => { ran.push('a'); }],
  ['b', async () => { ran.push('b'); throw new Error('읽기 실패'); }],
  ['c', () => { ran.push('c'); throw new Error('그리기 실패'); }],
  ['live', () => { ran.push('live'); }],
  ['box', async () => { ran.push('box'); }],
];

test('중간 단계가 던지거나 거절돼도 나머지가 순서대로 실행되고 기록이 남는다', async () => {
  const ran = [], errs = [];
  await runSteps(mk(ran), (n, e) => errs.push([n, bootErrText(e)]));
  assert.deepEqual(ran, ['a', 'b', 'c', 'live', 'box']);
  assert.deepEqual(errs, [['b', '읽기 실패'], ['c', '그리기 실패']]);
});

test('정상일 때는 순서 그대로, 기록 없음, 비동기 단계는 끝난 뒤 다음으로', async () => {
  const ran = [], errs = [];
  await runSteps([['x', async () => { await new Promise((r) => setTimeout(r, 5)); ran.push('x'); }], ['y', () => ran.push('y')]], (n) => errs.push(n));
  assert.deepEqual(ran, ['x', 'y']); assert.deepEqual(errs, []);
});

test('initCaps 가 거절돼도 onCapsFail·기록 뒤 모든 단계를 부른다', async () => {
  const ran = [], errs = []; let failed = 0;
  await bootAfterCaps(Promise.reject(new Error('연결 오류')), mk(ran), (n, e) => errs.push([n, bootErrText(e)]), () => { failed++; });
  assert.equal(failed, 1);
  assert.deepEqual(ran, ['a', 'b', 'c', 'live', 'box']);
  assert.deepEqual(errs.map((x) => x[0]), ['initCaps', 'b', 'c']);
});

test('기록 함수나 onCapsFail 이 던져도 단계는 계속된다', async () => {
  const ran = [];
  await bootAfterCaps(Promise.reject(new Error('x')), mk(ran), () => { throw new Error('log'); }, () => { throw new Error('fail'); });
  assert.deepEqual(ran, ['a', 'b', 'c', 'live', 'box']);
});
