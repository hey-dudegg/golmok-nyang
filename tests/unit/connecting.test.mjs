// 접속 중(캡차로 수십 초 걸릴 수 있음)에는 체험 모드처럼 동작하지 않는다 (M26-4). 가짜 client 와 풀리지 않은 캡차로 시험한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFake } from '../fakes/supabase_fake.mjs';
globalThis.location = { hostname: 'site.example', search: '' };
globalThis.addEventListener = () => {};
const mem = new Map(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
const { Caps, initCaps, capsConnecting } = await import('../../prototype/src/adapters/caps.js');
const { Names } = await import('../../prototype/src/state/names.js');
const cfg = { test: { hosts: ['site.example'], url: 'https://x.invalid', key: 'k', turnstileSiteKey: 'SK' } };
const start = () => {
  const { client } = makeFake(); let session = null, settle;
  client.auth = { getSession: async () => ({ data: { session } }), signInAnonymously: async () => { session = { user: { id: 'me', is_anonymous: true } }; return { data: { session } }; } };
  const captcha = new Promise((ok, no) => { settle = { ok, no }; });
  return { done: initCaps({ win: {}, hostname: 'site.example', cfg, loadClient: async () => client, getCaptcha: () => captcha }), settle };
};
const reset = () => { mem.clear(); Object.assign(Caps, { mode: 'static', ready: false, db: null, room: null, lock: null, box: null, uid: null, notice: '' }); };

test('접속 중에는 이름 제안·투표·신고를 이 기기에 저장하지 않고 connecting 으로 거절한다', async () => {
  reset(); assert.equal(capsConnecting(), false);
  const s = start(); assert.equal(capsConnecting(), true);
  Names.watch('11', true);
  const item = { id: 'n1', name: '이웃냥', up: { a: true }, down: {}, rep: {} }; Names.list = [item];
  await assert.rejects(Names.propose('새냥이'), { code: 'connecting' });
  await assert.rejects(Names.vote(item, 'up'), { code: 'connecting' });
  await assert.rejects(Names.report(item), { code: 'connecting' });
  assert.deepEqual(item.rep, {}); assert.equal([...mem.keys()].some((k) => k.includes('names2')), false);
  s.settle.ok('tok'); await s.done;
  assert.equal(capsConnecting(), false); assert.ok(Caps.db && Caps.room && Caps.lock && Caps.box);
});
test('접속에 실패하면 접속 중이 풀리고 예전처럼 이 기기에 저장한다', async () => {
  reset(); const s = start(); s.settle.no(new Error('turnstile')); await s.done;
  assert.equal(capsConnecting(), false); assert.ok(Caps.notice);
  Names.watch('11', true); Names.confirmAge(); await Names.propose('새냥이');
  assert.equal([...mem.keys()].some((k) => k.includes('names2')), true);
});
