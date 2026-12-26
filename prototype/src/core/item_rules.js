// core/item_rules.js: 시즌 아이템 순수 규칙 (M26-32, 설계 시즌아이템_설계.md 2·4장). three·DOM·네트워크 없음.
// 착용(wear): { code(시/도 두 자리), item, id, placed(ms), until(ms), mine, at(보낸 서버 시각|null) }
import { ITEMS } from './items.js';
import { BOX_SIDO_CODES } from './box.js';

export const ITEM_MAX_MS = 2 * 3600 * 1000; // 받을 때 until - placed 상한(서버 hold_s 상한과 같다)
const WAIT_MAX_S = 86400, LEFT_MAX = 999;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const knownItem = (k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(ITEMS, k);
export const clampWaitS = (v) => (Number.isFinite(v) ? Math.min(WAIT_MAX_S, Math.max(0, Math.ceil(v))) : 0);
export const clampLeft = (v) => (Number.isFinite(v) ? Math.min(LEFT_MAX, Math.max(0, Math.floor(v))) : 0);

// 받은 착용 1건 검사(방송·응답). 올바르면 정리한 값, 아니면 null(버린다). 모르는 아이템도 null
export function validateWear(p) {
  if (!p || typeof p !== 'object') return null;
  const { code, item, id, placed, until, mine, at } = p;
  if (!BOX_SIDO_CODES.includes(code) || !knownItem(item) || typeof id !== 'string' || !UUID_RE.test(id)) return null;
  if (!Number.isFinite(placed) || !Number.isFinite(until) || until <= placed || until - placed > ITEM_MAX_MS) return null;
  return { code, item, id, placed, until, mine: mine === true, at: Number.isFinite(at) ? at : null };
}
// item_list 응답 검사. 모양이 틀리면 null, 나쁜 착용·모르는 아이템은 빼고 돌려준다
export function validateItemList(d) {
  if (!d || typeof d !== 'object' || !Number.isFinite(d.now) || !Array.isArray(d.open) || !Array.isArray(d.wears)) return null;
  return { now: d.now, open: d.open.filter(knownItem), wait_s: clampWaitS(d.wait_s), left: clampLeft(d.left), wears: d.wears.map(validateWear).filter(Boolean) };
}
// 같은 지역의 지금 값에 새 값을 합친다: 같은 id 는 더 이른 until(어드민 해제), 다른 id 는 더 늦게 씌운 것이 이긴다
export function mergeWear(cur, inc) {
  if (!inc) return cur || null;
  if (!cur) return inc;
  if (cur.id === inc.id) return { ...cur, until: Math.min(cur.until, inc.until), mine: cur.mine || inc.mine };
  return inc.placed >= cur.placed ? inc : cur;
}
export const wearActive = (w, serverNowMs) => !!w && Number.isFinite(w.until) && w.until > serverNowMs;

const mins = (ms) => Math.max(1, Math.ceil(ms / 60000));
export const wearRemainText = (ms) => mins(ms) + '분 남음';
export const waitText = (ms) => mins(ms) + '분 뒤';
export const itemLabel = (key) => (knownItem(key) ? ITEMS[key].name : '');

// 버튼 상태 한 줄: { phase, item, text, canTry }. phase: hidden·pending·worn·limit·wait·ready
// o: { ok(목록을 읽었다), pending, wear(지금 보이는 착용|null), item(열린 아이템|null), left, waitMs, now }
export function itemView(o) {
  const out = (phase, item, text) => ({ phase, item, text, canTry: phase === 'ready' });
  if (!o.ok) return out('hidden', null, '');
  if (o.pending) return out('pending', o.item || null, itemLabel(o.item) + ' 씌우는 중…');
  if (o.wear && wearActive(o.wear, o.now)) return out('worn', o.wear.item, itemLabel(o.wear.item) + ' 쓰는 중 · ' + wearRemainText(o.wear.until - o.now));
  if (!knownItem(o.item)) return out('hidden', null, '');
  if (o.left <= 0) return out('limit', o.item, '오늘은 그만 씌워요');
  if (o.waitMs > 0) return out('wait', o.item, '아직 삐졌어요 · ' + waitText(o.waitMs));
  return out('ready', o.item, ITEMS[o.item].name + ' ' + ITEMS[o.item].verb);
}
