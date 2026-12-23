// Cloudflare Turnstile 캡차 토큰 받기 (D-106). Supabase 대시보드에서 Captcha 를 켜면 익명 로그인에 토큰이 필요하다.
// 외부 스크립트(challenges.cloudflare.com)라 vendor 자체 호스팅(D-13·47)이 불가능하다. 사이트 키는 공개값이다(비밀 키는 Supabase 대시보드에만).
// 토큰은 로그·저장소에 남기지 않는다. 실패·시간 초과는 던진다(호출한 쪽이 연결 실패 경로로 처리).
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function loadScript(win, doc, loadMs) {
  if (win.turnstile) return Promise.resolve(win.turnstile);
  return new Promise((resolve, reject) => {
    // loadMs(의견 보내기 경로만 준다): 응답 없이 멈춘 스크립트 요청을 포기한다. 로그인 경로는 주지 않아 그대로다.
    const lt = loadMs ? setTimeout(() => reject(Object.assign(new Error('turnstile 스크립트 시간 초과'), { loadFailed: true })), loadMs) : null;
    const s = doc.createElement('script');
    s.src = SRC; s.async = true;
    s.onload = () => (clearTimeout(lt), win.turnstile ? resolve(win.turnstile) : reject(Object.assign(new Error('turnstile 없음'), { loadFailed: true })));
    s.onerror = () => (clearTimeout(lt), reject(Object.assign(new Error('turnstile 스크립트 실패'), { loadFailed: true })));
    doc.head.appendChild(s);
  });
}

// 시간 제한은 둘로 나눈다(M26-5): 자동 확인은 45초(멈춤 감지), 사람이 눌러야 하는 동안은 60초(사람이 발견하고 누를 시간).
// 자동 확인이 긴 이유: GPU 가속이 꺼진 브라우저에서는 앱 렌더링과 겹쳐 iframe 작업이 약 4배 느렸다(대용 부하 5초 → 20초, 실제 키는 재지 못함). 시작 화면은 이 대기를 기다리지 않는다.
const AUTO_MS = 45000, INTERACT_MS = 60000;

// 캡차를 기다리는 동안만, 화면이 아주 느린 기기(프레임 간격 250ms 초과가 2번 연속)에서 2초에 한 번만 그려 위젯에 CPU·GPU를 내준다.
// 빠른 기기와 캡차가 없는 때에는 아무것도 하지 않는다. main.js frame 이 hold(now)가 참이면 그 프레임을 건너뛴다.
const SLOW_GAP_MS = 250, PACE_HOLD_MS = 2000;
export const captchaPace = {
  busy: false, slow: false, n: 0, prev: 0, next: 0,
  begin() { Object.assign(this, { busy: true, slow: false, n: 0, prev: 0, next: 0 }); },
  end() { this.busy = false; },
  hold(now) {
    if (!this.busy) return false;
    if (!this.slow) {
      this.n = this.prev && now - this.prev > SLOW_GAP_MS ? this.n + 1 : 0; this.prev = now;
      if (this.n < 2) return false;
      this.slow = true;
    }
    if (now < this.next) return true;
    this.next = now + PACE_HOLD_MS; return false;
  },
};

// 로그인과 의견 보내기의 확인이 겹쳐도 한쪽이 끝났다고 보호가 꺼지지 않게, 도는 수를 세어 처음 시작·마지막 종료에만 captchaPace 를 켜고 끈다.
let captchaRuns = 0;
// opts: { loadMs(스크립트 로드 제한), action(서버가 확인하는 용도 이름), win, doc, timeoutMs, interactMs }(뒤의 셋은 시험용). 키가 비면 undefined(= 캡차 없이 로그인).
export async function getCaptchaToken(siteKey, opts = {}) {
  if (!siteKey) return undefined;
  const win = opts.win || (typeof window !== 'undefined' ? window : null);
  const doc = opts.doc || (typeof document !== 'undefined' ? document : null);
  if (!win || !doc) throw new Error('turnstile 환경 없음');
  const ts = await loadScript(win, doc, opts.loadMs);
  const box = doc.createElement('div');
  box.style.cssText = 'position:fixed;bottom:8px;left:8px;z-index:9999';
  doc.body.appendChild(box);
  let id = null;
  const t0 = Date.now(), took = () => ` ${((Date.now() - t0) / 1000).toFixed(1)}초${captchaPace.slow ? ', 화면 느림' : ''}`; // 걸린 시간·느린 화면 여부만 남긴다
  if (captchaRuns++ === 0) captchaPace.begin();
  let ended = false;
  const done = () => { if (!ended) { ended = true; if (--captchaRuns === 0) captchaPace.end(); } try { if (id !== null) ts.remove(id); } catch (e) {} try { box.remove(); } catch (e) {} };
  try {
    return await new Promise((resolve, reject) => {
      let timer = null, stage = '';
      const fin = (f, v) => { clearTimeout(timer); f(v); };
      // 실패 문구에 단계·오류 코드를 남긴다(토큰·키는 남기지 않음). 코드 표: Cloudflare Turnstile 문서 "Error codes"
      const enter = (name, ms) => { stage = name; clearTimeout(timer); timer = setTimeout(() => fin(reject, new Error(`turnstile 시간 초과 (${stage})${took()}`)), ms); };
      enter('자동 확인', opts.timeoutMs || AUTO_MS);
      id = ts.render(box, {
        sitekey: siteKey, ...(opts.action ? { action: opts.action } : {}), appearance: 'interaction-only', // 사람 확인이 필요할 때만 보인다
        callback: (t) => (t ? (console.info(`[turnstile] 통과 (${stage})${took()}`), fin(resolve, t)) : fin(reject, new Error('turnstile 토큰 없음'))),
        'before-interactive-callback': () => enter('사람 확인 대기', opts.interactMs || INTERACT_MS),
        'after-interactive-callback': () => enter('사람 확인 뒤 처리', opts.timeoutMs || AUTO_MS),
        'error-callback': (code) => fin(reject, new Error(`turnstile 오류 ${code || '코드 없음'} (${stage})${took()}`)),
        'timeout-callback': () => fin(reject, new Error(`turnstile 만료 (${stage})${took()}`)),
        'unsupported-callback': () => fin(reject, new Error('turnstile 지원하지 않는 브라우저')),
      });
    });
  } finally { done(); }
}
