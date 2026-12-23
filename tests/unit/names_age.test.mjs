// 만 14세 이상 확인(D-139): 익명이 이름을 처음 지을 때 1회. 확인 전 거절, 확인 뒤 통과, 회원·어드민은 묻지 않음.
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { hostname: 'site.example', search: '' };
globalThis.addEventListener = () => {};
const mem = new Map(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } } });
const { Names } = await import('../../prototype/src/state/names.js');
const { Member } = await import('../../prototype/src/state/members.js');
const { Admin } = await import('../../prototype/src/state/gate.js');
const fresh = () => { mem.clear(); Member.me = null; Admin.active = false; Names.watch('11', true); Names.list = []; };

test('확인 전 익명 제안은 age14 로 거절되고 저장되지 않는다', async () => {
  fresh(); assert.equal(Names.ageOk(), false);
  await assert.rejects(Names.propose('새냥이'), { code: 'age14' });
  assert.equal(Names.list.length, 0); assert.equal([...mem.keys()].some((k) => k.includes('names2')), false);
});
test('확인하면 통과하고 확인 여부만(true) 이 기기에 저장한다', async () => {
  fresh(); Names.confirmAge();
  assert.equal(Names.ageOk(), true);
  const r = await Names.propose('새냥이'); assert.equal(r.item.name, '새냥이');
  assert.equal(mem.get('golmok:age14'), 'true');
});
test('회원은 묻지 않는다', async () => {
  fresh(); Member.me = { nick: '이웃냥' };
  assert.equal(Names.ageOk(), true); await Names.propose('회원냥');
});
test('어드민은 묻지 않는다', () => {
  fresh(); Admin.active = true; Admin.view = 'admin';
  assert.equal(Names.ageOk(), true);
});
