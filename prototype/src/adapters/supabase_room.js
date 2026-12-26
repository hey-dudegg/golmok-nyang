// Supabase 실시간 room·lock (D-79·D-142, 설계 2차_연결_실시간.md 8-5). LocalMock 의 room·lock 과 같은 모양.
// room: 사람 수는 서버가 센다(Presence 안 씀). 보이는 동안 60초마다 rpc seen_ping 으로 {here, all}을 받아 마지막 값을 보여 준다(지역 코드만 보냄 - uid·닉네임 없음).
//       홍보·상자·아이템 수신은 비공개 채널 gn:site 의 broadcast 'promo'·'box'·'wear'. 채널이 끊겨도 사람 수는 계속 오고, 채널은 무작위 지연 뒤 스스로 다시 만든다.
// lock: 클라이언트는 broadcast 를 보낼 수 없다. rpc promo_claim 이 서버에서 판정하고 이긴 경우에만 서버가 내보낸다.
// client 는 인자로 받아 시험에서 가짜를 넣는다. 보이는 동안만 접속한다(60초 넘게 숨겨지면 채널 해제, 다시 보이면 재가입).
import { validateBoxPayload } from '../core/box.js';
import { validateWear } from '../core/item_rules.js';
const TOPIC = 'gn:site';
export const SEEN_PING_MS = 60000, SEEN_JITTER_MS = 10000, SEEN_MOVE_MS = 2000, SEEN_STALE_MS = 180000, ROOM_ISSUE_MS = 300000;
export const CH_RETRY_MIN_MS = 2000, CH_RETRY_MAX_MS = 20000, CH_RETRY_CAP_MS = 120000;

// 채널 다시 만들기 지연: 2초 ~ (20초, 연속 실패마다 두 배, 최대 120초) 사이 무작위
export const channelRetryMs = (fails, rand = Math.random) => {
  const hi = Math.min(CH_RETRY_CAP_MS, CH_RETRY_MAX_MS * 2 ** Math.max(0, Math.min(fails, 10) - 1));
  return Math.round(CH_RETRY_MIN_MS + rand() * (hi - CH_RETRY_MIN_MS));
};
// 소켓 재연결 간격(supabase-js realtime.reconnectAfterMs): 서버가 되살아날 때 한꺼번에 몰리지 않게 ±50% 무작위
export const socketReconnectMs = (n, rand = Math.random) => Math.round(([1000, 2000, 5000, 10000][n - 1] || 30000) * (0.5 + rand()));

// opts(시험용): { doc, hideMs, id, setTimer, clearTimer, now, rand, log }
export function createRoom(client, opts = {}) {
  const doc = 'doc' in opts ? opts.doc : (typeof document !== 'undefined' ? document : null);
  const hideMs = opts.hideMs == null ? 60000 : opts.hideMs;
  const setT = opts.setTimer || ((f, ms) => { const t = setTimeout(f, ms); if (t && t.unref) t.unref(); return t; }), // unref: Node 시험 프로세스가 타이머 때문에 안 끝나는 일 방지(브라우저는 숫자라 무관)
     clearT = opts.clearTimer || ((t) => clearTimeout(t));
  const log = opts.log || console; // 콘솔에 채널 상태만 남긴다(M26-31). 토큰·uid 는 지운다
  const clean = (s) => String(s).replace(/eyJ[\w.-]+|[0-9a-f]{8}-[0-9a-f-]{27}/gi, '*').slice(0, 120);
  const now = opts.now || (() => Date.now()), rand = opts.rand || Math.random;
  const id = opts.id || 'p' + Math.random().toString(36).slice(2, 9);
  const handlers = [], countFns = [], issueFns = [];
  let ch = null, region = null, live = false, hideTimer = null, wanted = false, connecting = false;
  let retryTimer = null, fails = 0, gone = null;                   // 채널 다시 만들기
  let pingTimer = null, moveTimer = null, staleTimer = null, inflight = false, reqSeq = 0, appliedSeq = 0, pinged = false;
  let seen = null;                                                   // { r, here, all, at }: 마지막 집계(요청한 지역 r)
  let lastIssueAt = -Infinity;

  const visible = () => !doc || doc.visibilityState !== 'hidden';
  const notify = () => { for (const f of countFns) { try { f(R.count()); } catch (e) {} } };
  const issue = (msg, ctx) => { // 끊김·거부·ping 실패를 5분에 1회만 알린다(개인 정보 없음: 상태 이름만)
    const t = now(); if (t - lastIssueAt < ROOM_ISSUE_MS) return; lastIssueAt = t;
    for (const f of issueFns) { try { f(msg, ctx); } catch (e) {} }
  };
  const fresh = () => !!seen && now() - seen.at <= SEEN_STALE_MS;

  // ── 사람 수: seen_ping ──
  const armStale = () => { if (staleTimer) clearT(staleTimer); staleTimer = setT(() => { staleTimer = null; notify(); }, SEEN_STALE_MS + 500); };
  const armPing = () => { if (pingTimer) clearT(pingTimer); pingTimer = null; if (!wanted || !visible()) return; pingTimer = setT(() => { pingTimer = null; ping(false); }, SEEN_PING_MS + Math.round((rand() * 2 - 1) * SEEN_JITTER_MS)); };
  async function ping(force) {
    if (!wanted || !region || !visible()) return;
    if (inflight && !force) { armPing(); return; }
    const r = region, my = ++reqSeq; inflight = true; pinged = true;
    try {
      const res = await client.rpc('seen_ping', { p_r: r });
      const d = res && !res.error && res.data;
      if (d && typeof d === 'object' && Number.isFinite(d.here) && Number.isFinite(d.all)) {
        if (r === region && my > appliedSeq) { appliedSeq = my; seen = { r, here: Math.max(1, d.here | 0), all: Math.max(1, d.all | 0), at: now() }; armStale(); notify(); } // 늦은 응답·다른 지역 값은 버린다
      } else issue('seen_ping fail', { ev: 'seen_ping', status: res && res.error && res.error.code ? String(res.error.code).slice(0, 12) : 'bad' });
    } catch (e) { issue('seen_ping fail', { ev: 'seen_ping', status: 'throw' }); }
    if (my === reqSeq) inflight = false;
    armPing();
  }
  const stopPing = () => { if (pingTimer) clearT(pingTimer); if (moveTimer) clearT(moveTimer); pingTimer = moveTimer = null; };

  // ── 방송 채널 (홍보·상자 수신) ──
  const drop = (c) => { const g = gone = Promise.resolve().then(() => client.removeChannel(c)).catch(() => {}).then(() => { if (gone === g) gone = null; }); }; // supabase-js 는 같은 이름 채널이 남아 있으면 그것을 돌려주므로 지워진 뒤에 새로 만든다
  const connect = () => {
    if (ch || connecting) return;
    if (!gone) return make();
    connecting = true; gone.then(() => { connecting = false; if (!ch && wanted && visible()) make(); });
  };
  const make = () => {
    if (ch) return;
    const c = client.channel(TOPIC, { config: { private: true } });
    ch = c;
    c.on('broadcast', { event: 'promo' }, (m) => { if (ch === c) log.info('[realtime] 홍보 도착'); if (ch === c) for (const f of handlers) { try { f('promo', m && m.payload, null); } catch (e) {} } });
    c.on('broadcast', { event: 'box' }, (m) => { // 나쁜 페이로드는 버린다(설계 3장)
      const p = validateBoxPayload(m && m.payload); if (!p || ch !== c) return;
      for (const f of handlers) { try { f('box', p, null); } catch (e) {} }
    });
    c.on('broadcast', { event: 'wear' }, (m) => { // 시즌 아이템(M26-32). 모르는 아이템·나쁜 값은 버린다
      const p = validateWear(m && m.payload); if (!p || ch !== c) return;
      for (const f of handlers) { try { f('wear', p, null); } catch (e) {} }
    });
    c.subscribe((status, err) => {
      if (ch !== c) return;
      if (status === 'SUBSCRIBED') { const was = live; live = true; fails = 0; if (!was) { log.info('[realtime] 홍보·상자 수신 채널 가입됨'); notify(); } return; }
      if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') down(c, status, err);
    });
  };
  // 채널이 끊기면 정리하고 무작위 지연 뒤 새로 만든다. supabase-js 자체 재가입은 removeChannel 이 멈추므로 중복 채널이 없다.
  const down = (c, status, err) => {
    if (ch !== c) return;
    ch = null; const was = live; live = false; fails++;
    drop(c);
    const m = err && err.message ? String(err.message) : '';
    log.warn('[realtime] 수신 채널 끊김: ' + status + (m ? ' - ' + clean(m) : '') + ' (자동 재시도 ' + fails + '회째)');
    issue('rt_channel ' + status, { ev: /limit|too many|rate|quota/i.test(m) ? 'rt_over_limit' : 'rt_channel', n: fails });
    if (was) notify();
    schedRetry();
  };
  const schedRetry = () => {
    if (retryTimer) { clearT(retryTimer); retryTimer = null; }
    if (!wanted || !visible()) return; // 숨김 중이면 다시 보일 때 만든다
    retryTimer = setT(() => { retryTimer = null; if (wanted && visible()) connect(); }, channelRetryMs(fails, rand));
  };
  const disconnect = () => { // 의도한 해제(숨김): 다시 만들기 없음
    if (retryTimer) { clearT(retryTimer); retryTimer = null; }
    const c = ch; ch = null; const was = live; live = false;
    if (c) drop(c);
    if (was) notify();
  };

  const R = {
    id,
    get live() { return live; },                 // 방송 채널 상태(홍보·상자 수신용)
    get countOk() { return fresh(); }, // 사람 수 값이 있다(마지막 확인 3분 안). 없으면 화면은 "연결 전"
    join(name) {
      const moved = name !== region; region = name; wanted = true;
      if (!ch && !retryTimer && visible()) connect();
      if (!pinged) { if (visible()) ping(true); }
      else if (moved) { if (moveTimer) clearT(moveTimer); moveTimer = setT(() => { moveTimer = null; ping(true); }, SEEN_MOVE_MS); } // 연속 이동은 마지막만
      notify();
    },
    // n 의 사람 수(나 포함). '*' = 사이트 전체. 값이 없으면 내 지역은 나 한 명
    count(n = region) {
      if (!fresh()) return n === region ? 1 : 0;
      if (n === '*') return Math.max(seen.all, 1);
      return n === region ? (seen.r === region ? Math.max(seen.here, 1) : 1) : 0;
    },
    onCount(f) { countFns.push(f); },
    onIssue(f) { issueFns.push(f); },            // (msg, ctx): 끊김·ping 실패(5분에 1회)
    send() {}, // Supabase 모드에서는 서버만 보낸다
    on(f) { handlers.push(f); },
  };
  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', () => {
      if (doc.visibilityState === 'hidden') {
        stopPing();
        if (wanted && !hideTimer) hideTimer = setT(() => { hideTimer = null; disconnect(); }, hideMs);
      } else {
        if (hideTimer) { clearT(hideTimer); hideTimer = null; }
        if (wanted) { if (!ch && !retryTimer) connect(); ping(true); }
      }
    });
  }
  return R;
}

// 오류 객체: new Error(code) 에 .code. 코드: rate_limit·blocked·bad_text·auth·network
const fail = (code) => { const e = new Error(code); e.code = code; return e; };
export function createLock(client) {
  return {
    async acquire(key, { data } = {}) {
      let r; try { r = await client.rpc('promo_claim', { p_code: data && data.code, p_name: data && data.name }); } catch (e) { throw fail('network'); }
      if (!r || r.error || !r.data || typeof r.data !== 'object') throw fail('network');
      if (r.data.ok === true) { if (r.data.sent === false) throw fail('not_sent'); return true; } // 잠금은 잡혔지만 서버가 못 내보냄(D-93)
      if (r.data.code === 'busy') return false;
      throw fail(typeof r.data.code === 'string' ? r.data.code : 'network');
    },
    peek: () => null,
    async clear() { try { await client.rpc('promo_clear'); } catch (e) {} },
  };
}
