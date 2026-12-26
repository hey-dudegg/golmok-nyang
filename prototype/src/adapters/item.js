// 시즌 아이템 어댑터 Caps.item (M26-32, 설계 시즌아이템_설계.md 4장, D-10). Supabase 판과 LocalMock 판이 같은 모양.
// item: { list() → {now, open:[아이템], wait_s, left, wears:[착용]}, try(code,item) → {win, now, wait_s, left, wear|null}, clear(code) → void }
// 오류: Error(code) 에 .code. try: worn(.wear·.now)·wait·rate_limit(.wait_s·.left)·closed·bad_code·auth·network. 방송은 room.on 의 'wear'.
import { ITEMS } from '../core/items.js';
import { validateWear, validateItemList, knownItem, clampWaitS, clampLeft, wearActive } from '../core/item_rules.js';
import { BOX_SIDO_CODES } from '../core/box.js';

const fail = (code, extra) => { const e = new Error(code); e.code = code; if (extra) Object.assign(e, extra); return e; };

async function call(client, fn, args) {
  let r; try { r = await client.rpc(fn, args); } catch (e) { throw fail('network'); }
  if (!r || r.error || !r.data || typeof r.data !== 'object') throw fail('network');
  return r.data;
}
const codeOf = (d) => (typeof d.code === 'string' ? d.code : 'network');

export function createItem(client) {
  return {
    async list() {
      const d = await call(client, 'item_list');
      if (d.ok === false) throw fail(codeOf(d));
      const v = validateItemList(d); if (!v) throw fail('network');
      return v;
    },
    async try(code, item) {
      const d = await call(client, 'item_try', { p_code: code, p_item: item });
      if (d.ok !== true) {
        const c = codeOf(d);
        if (c === 'worn') throw fail(c, { wear: validateWear(d.wear), now: Number.isFinite(d.now) ? d.now : null });
        if (c === 'wait' || c === 'rate_limit') throw fail(c, { wait_s: clampWaitS(d.wait_s), left: clampLeft(d.left) });
        throw fail(c);
      }
      if (typeof d.win !== 'boolean' || !Number.isFinite(d.now)) throw fail('network');
      const wear = d.win ? validateWear(d.wear) : null;
      if (d.win && (!wear || wear.code !== code || wear.item !== item)) throw fail('network');
      return { win: d.win, now: d.now, wait_s: clampWaitS(d.wait_s), left: clampLeft(d.left), wear };
    },
    async clear(code) { // 어드민만
      const d = await call(client, 'item_clear', { p_code: code });
      if (d.ok !== true) throw fail(codeOf(d));
    },
  };
}

// LocalMock: localStorage 'gn.wear' 지역별 {item,id,placed,until,h(씌운 탭)}, 기록 'gn.itemlog'. 방송은 room.send('wear') 가 다른 탭에 전한다.
// 결과 정하기(시험용): setOutcome(true|false|'drop'|null) 또는 localStorage 'gn.itemwin' = '1'|'0'|'drop'. drop 은 성공시키고 답만 끊는다.
export const MOCK_ITEM = { HOLD_MS: 3600 * 1000, GAP_S: 180, PER_DAY: 10, WIN: 0.05 };
export function createMockItem(room) {
  const me = 'h' + Math.random().toString(36).slice(2, 9);
  let forced = null;
  const rd = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const outcome = () => {
    if (forced !== null) return forced;
    let s = null; try { s = localStorage.getItem('gn.itemwin'); } catch (e) {}
    return s === '1' ? true : s === '0' ? false : s === 'drop' ? 'drop' : null;
  };
  const uuid = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12));
  const pub = (c, w) => validateWear({ code: c, item: w.item, id: w.id, placed: w.placed, until: w.until, mine: w.h === me });
  const mineLog = (now) => (rd('gn.itemlog', {})[me] || []).filter((t) => now - t < 86400000);
  const waitOf = (log, now) => (log.length ? clampWaitS(MOCK_ITEM.GAP_S - (now - log[log.length - 1]) / 1000) : 0);
  const send = (c, w, now) => { if (room && room.send) room.send('wear', { code: c, item: w.item, id: w.id, placed: w.placed, until: w.until, at: now }); };
  return {
    setOutcome(v) { forced = v === undefined ? null : v; },
    async list() {
      const now = Date.now(), s = rd('gn.wear', {}), log = mineLog(now);
      return { now, open: Object.keys(ITEMS), wait_s: waitOf(log, now), left: Math.max(0, MOCK_ITEM.PER_DAY - log.length), wears: Object.keys(s).map((c) => pub(c, s[c])).filter((w) => wearActive(w, now)) };
    },
    async try(code, item) {
      const now = Date.now(), s = rd('gn.wear', {}), log = mineLog(now), left = Math.max(0, MOCK_ITEM.PER_DAY - log.length), waitS = waitOf(log, now);
      if (!BOX_SIDO_CODES.includes(code)) throw fail('bad_code');
      if (!knownItem(item)) throw fail('closed');
      if (s[code] && s[code].until > now) throw fail('worn', { wear: pub(code, s[code]), now });
      if (left <= 0) throw fail('rate_limit', { wait_s: waitS, left: 0 });
      if (waitS > 0) throw fail('wait', { wait_s: waitS, left });
      const o = outcome(), win = o === null ? Math.random() < MOCK_ITEM.WIN : o !== false;
      const all = rd('gn.itemlog', {}); all[me] = [...log, now]; wr('gn.itemlog', all);
      let wear = null;
      if (win) {
        const w = { item, id: uuid(), placed: now, until: now + MOCK_ITEM.HOLD_MS, h: me };
        s[code] = w; wr('gn.wear', s); send(code, w, now); wear = pub(code, w);
      }
      if (o === 'drop') throw fail('network');
      return { win, now, wait_s: MOCK_ITEM.GAP_S, left: left - 1, wear };
    },
    async clear(code) {
      const now = Date.now(), s = rd('gn.wear', {}), w = s[code];
      if (!w || w.until <= now) return;
      w.until = Math.max(now, w.placed + 1); wr('gn.wear', s); send(code, w, now);
    },
  };
}
