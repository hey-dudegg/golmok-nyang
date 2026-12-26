// 시즌 아이템 상태 (M26-32, 설계 시즌아이템_설계.md 3·4장). 전 지역 착용 목록, 만료 타이머, 다시 시도 대기. DOM 화면·three 없음.
// 목록은 시작·다시 보임·채널 복구 때와 5분마다만 읽는다(만료는 기기가 계산). 다시 보임·채널 복구는 마지막 읽기가 WAKE_MS 안이면 건너뛴다.
// 구독: Items.on(f) → f(why: sync·recv·try·expire·release). Items.onNews(f) → f(wear): 방송으로 새로 알게 된 착용(id 마다 한 번).
// hold(code): 장면 동안 그 지역의 착용·소식을 미룬다. 돌려주는 release() 를 부르면 최신 값이 보이고 밀린 소식이 나간다.
import { validateWear, mergeWear, wearActive, itemView, knownItem } from '../core/item_rules.js';
import { WAKE_MS } from '../adapters/supabase_db.js';

export const ITEM_POLL_MS = 5 * 60000;
export const ITEM_HOLD_MAX_MS = 45000; // release 를 빠뜨려도 풀린다(시도 답 15초 + 목록 다시 읽기 15초보다 길게)
export const ITEM_TEXT = {
  worn: '방금 다른 이웃이 먼저 씌웠어요', wait: '고양이가 아직 삐졌어요', rate_limit: '오늘은 더 씌울 수 없어요', closed: '지금은 씌울 수 없어요',
  bad_code: '지금은 씌울 수 없어요', auth: '지금은 씌울 수 없어요', network: '연결이 끊겨 씌우지 못했어요', unverified: '확인하지 못했어요',
  hidden: '지금은 숨어 있어요',
};
export const itemErrText = (ex) => (ex && ex.code && ITEM_TEXT[ex.code]) || ITEM_TEXT.network;
const fail = (code, extra) => Object.assign(new Error(code), { code }, extra);

// opts(시험용): { doc, now, setTimer, clearTimer, setPoll, clearPoll }
export function createItems(opts = {}) {
  const now = opts.now || (() => Date.now());
  const setT = opts.setTimer || ((f, ms) => { const t = setTimeout(f, ms); if (t && t.unref) t.unref(); return t; }), clearT = opts.clearTimer || ((t) => clearTimeout(t));
  const setP = opts.setPoll || ((f, ms) => { const t = setInterval(f, ms); if (t && t.unref) t.unref(); return t; });
  let caps = null, offset = 0, listOk = false, openList = [], left = 0, waitUntil = 0, pending = null;
  let wears = new Map(), rev = 0, seq = 0, applied = 0, readAt = -Infinity, timer = null, wasLive = true;
  const touched = new Map(); // code → 마지막으로 방송·시도 답이 바꾼 순번(그 전에 보낸 목록이 덮어쓰지 않게)
  const held = new Map(), queued = new Map(), told = new Set(), subs = new Set(), newsSubs = new Set();
  const call = (set, v) => { for (const f of [...set]) { try { f(v); } catch (e) {} } };
  const serverNow = () => now() + offset;
  const hidden = () => { const d = 'doc' in opts ? opts.doc : (typeof document !== 'undefined' ? document : null); return !!(d && d.visibilityState === 'hidden'); };
  const chan = () => !(caps && caps.room && caps.room.live === false);

  const arm = () => { // 가장 이른 만료 순간에 한 번 알린다
    if (timer) clearT(timer); timer = null;
    const t = serverNow(), next = Math.min(...[...wears.values()].filter((w) => wearActive(w, t)).map((w) => w.until));
    if (Number.isFinite(next)) timer = setT(() => { timer = null; call(subs, 'expire'); arm(); }, Math.min(next - t + 200, 2147000000));
  };
  const emit = (why) => { arm(); call(subs, why); };
  const put = (w) => { wears.set(w.code, mergeWear(wears.get(w.code), w)); touched.set(w.code, ++rev); };
  const news = (w) => { const cur = wears.get(w.code); if (told.has(w.id) || !wearActive(w, serverNow())) return; told.add(w.id); call(newsSubs, cur && cur.id === w.id ? cur : w); };

  async function read() { // 읽었으면 true. 늦게 온 옛 응답은 버린다
    if (!caps || !caps.item) return false;
    const my = ++seq, rev0 = rev; readAt = now();
    let r; try { r = await caps.item.list(); } catch (e) {
      if (my > applied) { applied = my; listOk = false; emit('sync'); } // 버튼은 숨기고 받아 둔 착용은 until 까지 둔다
      return false;
    }
    if (my <= applied) return true;
    applied = my; listOk = true; offset = r.now - now(); openList = r.open.slice(); left = r.left; waitUntil = r.wait_s > 0 ? r.now + r.wait_s * 1000 : 0;
    const next = new Map(r.wears.map((w) => [w.code, mergeWear(wears.get(w.code) && wears.get(w.code).id === w.id ? wears.get(w.code) : null, w)]));
    for (const [code, at] of touched) if (at > rev0 && wears.has(code)) next.set(code, mergeWear(next.get(code), wears.get(code)));
    wears = next; emit('sync'); return true;
  }
  const wake = () => { if (hidden() || now() - readAt < WAKE_MS) return; read(); };

  const release = (code) => {
    const h = held.get(code); if (!h) return;
    held.delete(code); clearT(h.timer);
    const q = queued.get(code) || []; queued.delete(code);
    emit('release'); q.forEach(news);
  };

  const I = {
    init(c) {
      if (caps) return Promise.resolve(false); caps = c;
      if (!c.item) return Promise.resolve(false);
      if (c.room) {
        c.room.on((kind, p) => { if (kind === 'wear') I.receive(p); });
        c.room.onCount(() => { const l = chan(); if (l && wasLive === false) wake(); wasLive = l; }); // 방송 채널이 되살아나면 다시 읽기
      }
      wasLive = chan();
      setP(() => { if (!hidden()) read(); }, ITEM_POLL_MS);
      const d = 'doc' in opts ? opts.doc : (typeof document !== 'undefined' ? document : null);
      if (d && d.addEventListener) d.addEventListener('visibilitychange', wake);
      return read();
    },
    refresh: read,
    enabled: () => !!(caps && caps.item),
    now: serverNow,
    on(f) { subs.add(f); return () => subs.delete(f); },
    onNews(f) { newsSubs.add(f); return () => newsSubs.delete(f); },
    // 지금 화면에 보여야 하는 착용(미루는 중이면 hold 때의 값). code 는 시/도 두 자리(긴 코드는 앞 두 자리)
    wear(code) {
      const c = String(code || '').slice(0, 2), h = held.get(c), w = h ? h.snap : wears.get(c);
      return wearActive(w, serverNow()) ? w : null;
    },
    wears() { return [...new Set([...wears.keys(), ...held.keys()])].map((c) => I.wear(c)).filter(Boolean); },
    open: () => (listOk ? openList.slice() : []),
    left: () => left,
    waitMs: () => Math.max(0, waitUntil - serverNow()),
    view(code) { // { phase, item, text, canTry }
      const c = String(code || '').slice(0, 2);
      return itemView({ ok: listOk, pending: held.has(c) || pending !== null, wear: I.wear(c), item: pending || openList[0] || null, left, waitMs: I.waitMs(), now: serverNow() });
    },
    hold(code) {
      const c = String(code || '').slice(0, 2);
      let h = held.get(c);
      if (!h) { h = { snap: wears.get(c) || null, n: 0, timer: setT(() => release(c), ITEM_HOLD_MAX_MS) }; held.set(c, h); }
      h.n++;
      let done = false;
      return () => { if (done) return; done = true; if (held.get(c) === h && --h.n <= 0) release(c); };
    },
    receive(payload) { // 방송 'wear'
      const v = validateWear(payload); if (!v) return;
      if (v.at != null) offset = v.at - now();
      const w = { ...v, mine: false };
      put(w);
      if (held.has(w.code)) queued.set(w.code, [...(queued.get(w.code) || []), w]); else news(w);
      emit('recv');
    },
    // 성공 {win:true, wear, recovered?} / 실패 {win:false}. 거부는 Error(code): worn·wait·rate_limit·closed·bad_code·auth·network·pending, 답이 끊겨 확인 못 하면 unverified
    async try(code, item) {
      const c = String(code || '').slice(0, 2);
      if (pending !== null) throw fail('pending');
      if (!I.enabled()) throw fail('network');
      if (!knownItem(item)) throw fail('closed');
      const before = wears.get(c); pending = item; emit('try');
      try {
        const r = await caps.item.try(c, item);
        offset = r.now - now(); left = r.left; waitUntil = r.wait_s > 0 ? r.now + r.wait_s * 1000 : 0;
        if (r.wear) put({ ...r.wear, mine: true });
        return r.win ? { win: true, wear: r.wear } : { win: false };
      } catch (e) {
        if (e.code === 'network') { // 답이 끊겼다: 목록을 다시 읽어 판단
          const ok = await read(), w = wears.get(c);
          if (ok && w && w.mine && w.item === item && (!before || before.id !== w.id) && wearActive(w, serverNow())) return { win: true, wear: w, recovered: true };
          throw fail('unverified');
        }
        if (e.code === 'worn') { if (e.now != null) offset = e.now - now(); if (e.wear) put(e.wear); }
        if (e.code === 'wait' || e.code === 'rate_limit') { left = e.left; waitUntil = e.wait_s > 0 ? serverNow() + e.wait_s * 1000 : 0; }
        if (e.code === 'closed') openList = openList.filter((k) => k !== item);
        throw e;
      } finally { pending = null; emit('try'); }
    },
    async clear(code) { if (!I.enabled()) return; await caps.item.clear(String(code || '').slice(0, 2)); await read(); }, // 어드민
  };
  return I;
}
export const Items = createItems();
