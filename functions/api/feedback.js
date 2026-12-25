// Cloudflare Pages Function: 의견 보내기 중계 (M2-10, D-54·62). 경로 /api/feedback (같은 출처).
// 브라우저 -> 이 함수 -> Web3Forms. 접근 키는 환경 변수 WEB3FORMS_ACCESS_KEY 에만 있고 브라우저·저장소에는 없다.
// 응답은 {ok:true} 또는 {ok:false, code} 뿐이다(내부 오류 내용·키 노출 금지). 검증 규칙은 화면과 같은 core/feedback_rules.js 를 쓴다.
import { validateFeedback, mailPreview } from '../../prototype/src/core/feedback_rules.js';

export const MAX_TOKEN_CHARS = 2048; // Turnstile 토큰 최대 길이(공식 한도)
export const MAX_BODY_BYTES = 4096 + MAX_TOKEN_CHARS + 256; // 의견 글 한도(4096)는 core 규칙이 그대로 지키고, 여기는 토큰·JSON 틀 몫을 더한 입구 한도
const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_MS = 5000;
export const CAPTCHA_ACTION = 'feedback';
export const RATE = { windowMs: 60000, max: 3, keep: 2000 }; // 전송 한도: 같은 IP 1분 3건(이 인스턴스 메모리 안에서만 센다: 보조 수단). 캡차를 통과한 요청만 센다(M26-23)
export const RATE_VERIFY = { windowMs: 60000, max: 10, keep: 2000 }; // 캡차 확인 호출 한도: 같은 IP 1분 10건(전송 한도와 따로)
export const WEB3FORMS_MS = 10000; // Web3Forms 호출 제한(M26-23). 화면은 이보다 길게 기다린다
const WEB3FORMS_URL = 'https://api.web3forms.com/submit';
const hits = new Map(), vhits = new Map(); // ip -> [시각 ms]

const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
});
const fail = (status, code, extra) => json(status, { ok: false, code }, extra);

function limited(ip, now, map = hits, rate = RATE) {
  if (!ip) return false;
  const list = (map.get(ip) || []).filter((t) => now - t < rate.windowMs);
  if (list.length >= rate.max) { map.set(ip, list); return true; }
  list.push(now); map.set(ip, list);
  if (map.size > rate.keep) map.delete(map.keys().next().value); // 메모리 상한
  return false;
}

// Turnstile 확인(M26-17). 비밀 키(env.TURNSTILE_SECRET_KEY)가 없으면 확인하지 않는다(배포 순서 안전).
// 접속 IP 는 보내지 않고, 토큰은 로그·메일에 쓰지 않는다. 반환 null=통과, Response=거절·장애(통과시키지 않음).
async function verifyCaptcha(token, secret, host, fetchImpl) {
  if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_CHARS) return fail(403, 'captcha');
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), VERIFY_MS) : null;
  try {
    const r = await fetchImpl(VERIFY_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }).toString(), ...(ctl ? { signal: ctl.signal } : {}),
    });
    if (!r.ok) return fail(502, 'captcha_unavailable');
    const j = await r.json().catch(() => null);
    if (!j || typeof j !== 'object') return fail(502, 'captcha_unavailable');
    if (j.success !== true || j.hostname !== host || j.action !== CAPTCHA_ACTION) return fail(403, 'captcha');
    return null;
  } catch (e) { return fail(502, 'captcha_unavailable'); } finally { if (timer) clearTimeout(timer); }
}

export async function onRequest({ request, env, now = Date.now(), fetchImpl = fetch }) {
  if (request.method !== 'POST') return fail(405, 'method', { Allow: 'POST' });
  // 같은 출처만: Origin 이 있으면 요청 주소의 출처와 같아야 한다(CORS 허용 헤더는 주지 않는다)
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return fail(403, 'origin');
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) return fail(415, 'type');
  const declared = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return fail(413, 'size');
  let text = '';
  try { text = await request.text(); } catch (e) { return fail(400, 'body'); }
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return fail(413, 'size');
  let data = null;
  try { data = JSON.parse(text); } catch (e) { return fail(400, 'body'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(400, 'body');
  // 필드 화이트리스트: title·from·body·honey·token 만, 모두 문자열
  const allowed = ['title', 'from', 'body', 'honey', 'token'];
  if (Object.keys(data).some((k) => !allowed.includes(k))) return fail(400, 'field');
  for (const k of allowed) if (data[k] != null && typeof data[k] !== 'string') return fail(400, 'field');
  const v = validateFeedback(data); // now 를 안 넘기므로 '너무 빠름' 검사는 화면(클라이언트) 몫
  if (v.silent) return json(200, { ok: true }); // 허니팟: 성공처럼 보이고 보내지 않는다
  if (!v.ok) return fail(400, 'invalid');
  if (!env || !env.WEB3FORMS_ACCESS_KEY) return fail(503, 'config');
  const ip = request.headers.get('CF-Connecting-IP');
  if (env.TURNSTILE_SECRET_KEY) { // 캡차 실패가 전송 한도를 쓰지 않게: 확인 호출은 따로 세고, 통과한 요청만 전송 한도에 넣는다 (M26-23)
    if (limited(ip, now, vhits, RATE_VERIFY)) return fail(429, 'rate', { 'Retry-After': '60' });
    const bad = await verifyCaptcha(data.token, env.TURNSTILE_SECRET_KEY, new URL(request.url).hostname, fetchImpl);
    if (bad) return bad;
  }
  if (limited(ip, now)) return fail(429, 'rate', { 'Retry-After': '60' });
  const m = mailPreview(v.clean);
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), WEB3FORMS_MS) : null;
  try {
    const r = await fetchImpl(WEB3FORMS_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ access_key: env.WEB3FORMS_ACCESS_KEY, subject: m.subject, name: m.name, message: m.message }), ...(ctl ? { signal: ctl.signal } : {}),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) return fail(502, 'upstream');
  } catch (e) { return ctl && ctl.signal.aborted ? fail(504, 'timeout') : fail(502, 'upstream'); } // 시간 초과: 이미 전달됐을 수 있다
  finally { if (timer) clearTimeout(timer); }
  return json(200, { ok: true });
}
