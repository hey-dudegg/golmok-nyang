// app/err_log.js: 전역 오류 → 로그(L-3) 연결. main.js 에서 옮김 (M26-18, 동작 그대로)
import { isTestHost } from '../core/test_host.js';
import { Caps } from '../adapters/caps.js';

export function installErrLog() {
  // 전역 오류 → 로그(L-3). 이 경로가 다시 던져도 앱은 멈추지 않는다. 메시지·파일명은 logger가 마스킹, 글·id는 싣지 않는다
  const logErr = (code, msg, ctx) => { try { Caps.log.error('client', code, msg, ctx); } catch (e) {} };
  window.addEventListener('error', (e) => logErr('js_error', e && e.message, { file: e && e.filename ? String(e.filename).split('/').pop().split('?')[0] : undefined }));
  window.addEventListener('unhandledrejection', (e) => logErr('js_error', 'unhandled: ' + ((e && e.reason && e.reason.message) || (e && e.reason) || '')));
  if (isTestHost(location.hostname)) window.__log = { buffer: () => Caps.log.buffer(), clear: () => Caps.log.clear(), error: logErr }; // 시험용 모의 버퍼 읽기
  return logErr;
}
