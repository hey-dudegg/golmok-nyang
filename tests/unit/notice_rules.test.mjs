// M26-32 안내 문구 줄 규칙. 시각은 인자로 고정한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { NOTICE, createNotices, noticeMs, pushNotice, retextNotice, stepNotices } = await import('../../prototype/src/core/notice_rules.js');

// run(t, env): 100ms 걸음으로 t 까지 흘린다
function rig() {
  const s = createNotices(); let now = 0;
  stepNotices(s, 0);
  return {
    s,
    push: (text, o = {}) => { pushNotice(s, { text, ...o }); stepNotices(s, now, o.env); },
    run: (t, env) => { while (now < t) { now = Math.min(t, now + 100); stepNotices(s, now, env); } },
    texts: () => s.shown.map((n) => n.text),
  };
}

test('시간: 기본 5초, 30자 넘으면 6초, 버튼 8초', () => {
  assert.equal(noticeMs('가'.repeat(30), null), 5000);
  assert.equal(noticeMs('가'.repeat(31), null), 6000);
  assert.equal(noticeMs('가', { label: '가 보기' }), 8000);
  const r = rig(); r.push('a'); r.run(4900); assert.deepEqual(r.texts(), ['a']); r.run(5000); assert.deepEqual(r.texts(), []);
});
test('순서: 새 줄이 맨 위, 간격 1.2초', () => {
  const r = rig(); r.push('a'); r.push('b'); r.push('c');
  assert.deepEqual(r.texts(), ['a']);
  r.run(1100); assert.deepEqual(r.texts(), ['a']);
  r.run(1200); assert.deepEqual(r.texts(), ['b', 'a']);
  r.run(2400); assert.deepEqual(r.texts(), ['c', 'b', 'a']);
});
test('me 는 기다리는 news 보다 먼저, 보이는 줄의 순서는 그대로', () => {
  const r = rig(); r.push('a'); r.push('n', { kind: 'news' }); r.push('m');
  r.run(1200); assert.deepEqual(r.texts(), ['m', 'a']);
  r.run(2400); assert.deepEqual(r.texts(), ['n', 'm', 'a']);
});
test('3개 초과: 가장 오래된 줄부터 사라진다. 최소 2초는 보인다', () => {
  const r = rig(); for (const t of ['a', 'b', 'c', 'd']) r.push(t);
  r.run(3600); assert.deepEqual(r.texts(), ['d', 'c', 'b']);
  const one = rig(); one.push('a', { env: { max: 1 } }); one.push('b', { env: { max: 1 } });
  one.run(1900, { max: 1 }); assert.deepEqual(one.texts(), ['a']);
  one.run(2000, { max: 1 }); assert.deepEqual(one.texts(), ['b']);
});
test('최대가 2로 줄면 오래된 줄을 뺀다', () => {
  const r = rig(); r.push('a'); r.push('b'); r.push('c'); r.run(2400);
  r.run(2500, { max: NOTICE.maxSmall }); assert.deepEqual(r.texts(), ['c', 'b']);
});
test('합치기: 같은 글은 시간만 늘린다', () => {
  const r = rig(); r.push('a'); r.run(4000); r.push('a');
  assert.equal(r.s.shown.length, 1); assert.equal(r.s.queue.length, 0);
  r.run(8900); assert.deepEqual(r.texts(), ['a']); r.run(9000); assert.deepEqual(r.texts(), []);
});
test('합치기: 같은 종류 소식이 3건 넘게 기다리면 한 줄로 묶는다. 대기는 5건까지', () => {
  const s = createNotices(); const add = (i, group) => pushNotice(s, { text: 'n' + i, kind: 'news', group });
  for (const i of [1, 2, 3]) add(i, '산타 모자 성공 소식');
  assert.equal(s.queue.length, 3);
  add(4, '산타 모자 성공 소식'); assert.deepEqual(s.queue.map((n) => n.text), ['산타 모자 성공 소식 4건']);
  add(5, '산타 모자 성공 소식'); assert.deepEqual(s.queue.map((n) => n.text), ['산타 모자 성공 소식 5건']);
  for (let i = 6; i < 12; i++) add(i);
  assert.deepEqual(s.queue.map((n) => n.text), ['n7', 'n8', 'n9', 'n10', 'n11']);
});
test('시트·게시판이 열리면 news 는 기다리고 me 만, 30초 지나면 버린다', () => {
  const hold = { holdNews: true };
  const r = rig(); r.push('n', { kind: 'news', env: hold }); r.push('m', { env: hold });
  assert.deepEqual(r.texts(), ['m']);
  r.run(30000, hold); assert.equal(r.s.queue.length, 1);
  r.run(30100, hold); assert.equal(r.s.queue.length, 0);
  r.run(32000); assert.deepEqual(r.texts(), []);
});
test('멈춤: 남은 시간·대기·새 줄이 함께 멈춘다', () => {
  const r = rig(); r.push('a'); r.run(1000); r.run(1100, { paused: true }); r.push('b', { env: { paused: true } });
  r.run(60000, { paused: true }); assert.deepEqual(r.texts(), ['a']); assert.equal(r.s.queue.length, 1);
  r.run(60300); assert.deepEqual(r.texts(), ['b', 'a']);
  r.run(63700); assert.deepEqual(r.texts(), ['b', 'a']); r.run(64300); assert.deepEqual(r.texts(), ['b']);
});

test('key 가 같은 줄은 글만 바뀌고 시간·순서는 그대로', () => {
  const s = createNotices();
  pushNotice(s, { text: '콩이님이 상자를 놓아 줬어요', kind: 'news', key: 'box:1' });
  stepNotices(s, 0); const left = s.shown[0].left;
  pushNotice(s, { text: '다른 줄' });
  retextNotice(s, 'box:1', '이웃님이 상자를 놓아 줬어요'); retextNotice(s, 'box:2', '없는 줄');
  assert.deepEqual([...s.shown, ...s.queue].map((n) => n.text), ['이웃님이 상자를 놓아 줬어요', '다른 줄']);
  assert.equal(s.shown[0].left, left);
});
