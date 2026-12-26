// M26-31: 창·탭으로 돌아오면 이름·게시판을 바로 다시 읽는다, 채널 상태는 콘솔에 남긴다(토큰·uid 없음). 사용: node --test tests/unit/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, WAKE_MS } from '../../prototype/src/adapters/supabase_db.js';
import { createRoom } from '../../prototype/src/adapters/supabase_room.js';

const settle = () => new Promise((r) => setImmediate(r));
const target = () => { const t = new EventTarget(); t.hidden = false; return t; };

test('focus·visibilitychange 에 다시 읽기: 숨김·직전 읽기면 건너뛰고, 해제하면 그만', async () => {
  let reads = 0, t = 0;
  const win = target(), doc = target();
  const client = { auth: { getSession: async () => ({ data: { session: null } }) }, rpc: async () => { reads++; return { data: [] }; } };
  const off = createDb(client, { pollMs: 1e6, win, doc, now: () => t }).collection('names2/11/list').onSnapshot(() => {});
  const fire = async (x, n) => { x.dispatchEvent(new Event(n)); await settle(); return reads; };
  await settle(); assert.equal(reads, 1);
  assert.equal(await fire(win, 'focus'), 1, '방금 읽었으면 건너뜀');
  t += WAKE_MS; assert.equal(await fire(win, 'focus'), 2);
  t += WAKE_MS; assert.equal(await fire(doc, 'visibilitychange'), 3);
  t += WAKE_MS; doc.hidden = true; assert.equal(await fire(doc, 'visibilitychange'), 3, '숨길 때는 읽지 않음');
  doc.hidden = false; off(); assert.equal(await fire(win, 'focus'), 3);
});

test('채널 가입·거절을 콘솔에 남긴다(토큰·uid 는 지움)', () => {
  const lines = [], log = { info: (m) => lines.push(m), warn: (m) => lines.push(m) };
  let status;
  const ch = { on: () => ch, subscribe: (f) => { status = f; return ch; } };
  const client = { channel: () => ch, removeChannel: async () => {}, rpc: async () => ({ data: { here: 1, all: 1 } }) };
  createRoom(client, { doc: null, log, setTimer: () => 0, clearTimer: () => {} }).join('r:11');
  status('SUBSCRIBED');
  status('CHANNEL_ERROR', new Error('Unauthorized eyJhbGci.eyJzdWI.sig 123e4567-e89b-12d3-a456-426614174000'));
  assert.match(lines[0], /가입됨/);
  assert.match(lines[1], /CHANNEL_ERROR - Unauthorized \* \*/);
});
