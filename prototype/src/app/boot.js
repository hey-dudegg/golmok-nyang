// 시작 단계 실행기 (M26-14): initCaps 뒤 단계를 정상일 때와 같은 순서로 하나씩 부르고, 한 단계가 던지거나 거절돼도 다음 단계로 넘어간다.
// 실패는 onErr(단계 이름, 오류)로 넘긴다. 기록 내용(메시지 마스킹)은 부르는 쪽 logger 가 맡는다. 이 모듈은 아무것도 가져오지 않는다.
export const bootErrText = (e) => String((e && e.message) || e || '').slice(0, 80);

export async function runSteps(steps, onErr) {
  for (const [name, fn] of steps) {
    try { await fn(); } catch (e) { try { onErr(name, e); } catch (_) {} }
  }
}

// capsReady: initCaps() 약속. 거절돼도 onCapsFail 을 부른 뒤 단계를 그대로 실행한다
export function bootAfterCaps(capsReady, steps, onErr, onCapsFail) {
  return Promise.resolve(capsReady)
    .catch((e) => { try { if (onCapsFail) onCapsFail(e); } catch (_) {} try { onErr('initCaps', e); } catch (_) {} })
    .then(() => runSteps(steps, onErr));
}
