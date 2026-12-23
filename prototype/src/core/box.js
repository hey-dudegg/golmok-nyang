// core/box.js: 선물 상자 순수 규칙 (M6-2, 설계 docs/design/상자_놓기_설계.md 2·3장). three·DOM·네트워크 없음.
import { NAME_RULE } from './name_rules.js';
import { checkText } from './text_filter.js';

export const BOX_SIDO_CODES = ['11', '12', '26', '27', '28', '30', '31', '36', '41', '43', '44', '47', '48', '50', '51', '52']; // 시/도 16곳 (weather_data 와 같은 목록)
export const BOX_MAX_MS = 2 * 3600 * 1000; // 받을 때 until - placed 상한(2시간)
export const BOX_FALLBACK_NAME = '이웃님';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 서버 시각 추정: offset = 응답.now - Date.now()
export const serverNow = (offset, localNowMs) => localNowMs + (Number(offset) || 0);
// 만료 판정: until <= 서버시각이면 만료 (서버 box_list 의 until > now() 와 같다)
export const boxActive = (box, serverNowMs) => !!box && Number.isFinite(box.until) && box.until > serverNowMs;
export const boxRemainMs = (box, serverNowMs) => (box && Number.isFinite(box.until) ? Math.max(0, box.until - serverNowMs) : 0);
// 남은 시간 문구: 1분 단위 내림, 1분 미만은 "곧 사라져요"
export function boxRemainText(ms) {
  const m = Math.floor(Math.max(0, ms) / 60000);
  return m < 1 ? '곧 사라져요' : '약 ' + m + '분 남음';
}
// 이름 글자 검사: 1~10자, 이름 짓기와 같은 글자(한글·영문·숫자·띄어쓰기)·연락처/URL 정규식
export function boxNameOk(name) {
  if (typeof name !== 'string') return false;
  const n = [...name].length;
  return n >= 1 && n <= NAME_RULE.SHOW && checkText('name', name) === null;
}
// 표시 문구: 이름이 있으면 "○○님의 상자", 없으면(null·숨김) "이웃님의 상자" (D-119). 화면에는 textContent 로만 넣는다
export const boxLabel = (name) => (boxNameOk(name) ? name.trim() : BOX_FALLBACK_NAME) + '의 상자';
// 받은 방송/응답 검사. 올바르면 정리한 { code, id, placed, until, seed, name, at }, 아니면 null (버린다)
export function validateBoxPayload(p) {
  if (!p || typeof p !== 'object') return null;
  const { code, id, placed, until, seed, name, at } = p;
  if (!BOX_SIDO_CODES.includes(code) || typeof id !== 'string' || !UUID_RE.test(id)) return null;
  if (!Number.isFinite(placed) || !Number.isFinite(until) || until <= placed || until - placed > BOX_MAX_MS) return null;
  if (!Number.isInteger(seed)) return null;
  if (name !== null && name !== undefined && !boxNameOk(name)) return null;
  return { code, id, placed, until, seed, name: name == null ? null : name.trim(), at: Number.isFinite(at) ? at : null };
}

// 세계 시계용 보정 (M26-18): 기기 시각과 서버 시각 차이가 60초 미만이면 0(정상 기기는 그대로), 그 이상이면 서버 보정을 쓴다
export const WORLD_SKEW_MS = 60000;
export const worldOffset = (offset) => { const o = Number(offset); return Number.isFinite(o) && Math.abs(o) >= WORLD_SKEW_MS ? o : 0; };
// 이력 폭: 60초 이상이면 켜고, 켜진 뒤에는 50초 미만이 되어야 끈다 (경계에서 깜빡이지 않게)
export const WORLD_SKEW_OFF_MS = 50000;
export const worldSkewOn = (offset, wasOn) => { const o = Number(offset); return Number.isFinite(o) && Math.abs(o) >= (wasOn ? WORLD_SKEW_OFF_MS : WORLD_SKEW_MS); };
// 왕복 측정: 왕복 5초 이하, 단조 시계(perf)와 기기 시각 왕복 차이 2초 이하일 때만 채택. 기준은 왕복의 중간 시각. 아니면 null
export const WORLD_RTT_MAX_MS = 5000, WORLD_CLOCK_JUMP_MS = 2000;
export const measureSkew = (serverMs, t0, t1, p0, p1) => {
  const rtt = p1 - p0;
  if (![serverMs, t0, t1, p0, p1].every(Number.isFinite) || rtt < 0 || rtt > WORLD_RTT_MAX_MS || Math.abs((t1 - t0) - rtt) > WORLD_CLOCK_JUMP_MS) return null;
  return serverMs - (t0 + t1) / 2;
};
