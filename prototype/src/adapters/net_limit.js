// 서버 무응답 시간 제한 (M26-19). supabase-js 의 global.fetch 를 감싸 응답이 없으면 끊는다.
// 읽기·쓰기 15초, 그림 올리기 60초, Realtime 은 제한하지 않는다. 호출자가 준 signal 도 따른다.
// 시간이 지나면 fetch 가 오류로 끝난다. 자동 재시도는 하지 않는다(쓰기는 서버에서 처리됐을 수 있음).
// 익명 로그인·토큰 갱신(/auth/v1)은 supabase-js 가 재시도 가능 오류로 다뤄 세션을 지우지 않는다(vendor 2.118.0 확인).
export const NET_LIMIT_MS = 15000, NET_UPLOAD_MS = 60000;

export function netLimitFor(url, method) {
  const u = String(url || ''), m = String(method || 'GET').toUpperCase();
  if (u.includes('/realtime/')) return 0;
  if (u.includes('/storage/v1/object/') && (m === 'POST' || m === 'PUT')) return NET_UPLOAD_MS;
  return NET_LIMIT_MS;
}

// base: 원래 fetch. opts.ms·uploadMs·setT·clearT 는 시험용.
export function createLimitedFetch(base, opts = {}) {
  const setT = opts.setT || setTimeout, clearT = opts.clearT || clearTimeout;
  return function limitedFetch(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    const method = (init && init.method) || (input && input.method) || 'GET';
    let ms = netLimitFor(url, method);
    if (ms === NET_LIMIT_MS && opts.ms) ms = opts.ms;
    else if (ms === NET_UPLOAD_MS && opts.uploadMs) ms = opts.uploadMs;
    if (!ms) return base(input, init);
    const ctl = new AbortController();
    const outer = (init && init.signal) || (input && typeof input === 'object' && input.signal) || null;
    let onOuter = null;
    if (outer) {
      if (outer.aborted) ctl.abort(outer.reason);
      else { onOuter = () => ctl.abort(outer.reason); outer.addEventListener('abort', onOuter, { once: true }); }
    }
    const timer = setT(() => ctl.abort(new DOMException('server timeout', 'TimeoutError')), ms);
    const done = () => { clearT(timer); if (outer && onOuter) outer.removeEventListener('abort', onOuter); };
    let p;
    try { p = base(input, { ...(init || {}), signal: ctl.signal }); } catch (e) { done(); throw e; }
    return Promise.resolve(p).then((r) => { done(); return r; }, (e) => { done(); throw e; });
  };
}
