// 안내 문구 줄의 순서·시간 규칙 (M26-32, docs/design/안내문구_설계.md 2장). DOM 없음, 시각(ms)은 인자로 받는다.
// kind 'me' 는 내 행동의 결과, 'news' 는 남의 소식. shown[0] 이 가장 새 줄, queue 는 기다리는 줄(생긴 순서).
export const NOTICE = { gap: 1200, min: 2000, base: 5000, long: 6000, action: 8000, longLen: 30, max: 3, maxSmall: 2, newsMax: 5, newsWait: 30000, mergeOver: 3 };

export const createNotices = () => ({ clock: 0, last: null, paused: false, shownAt: -Infinity, seq: 0, shown: [], queue: [] });
export const noticeMs = (text, action) => (action ? NOTICE.action : text.length > NOTICE.longLen ? NOTICE.long : NOTICE.base);

// 새 문구를 대기 줄에 넣는다. 같은 글은 새로 만들지 않고 시간만 늘린다. group 은 묶을 때 쓰는 이름('산타 모자 성공 소식')
export function pushNotice(s, { text, kind = 'me', action = null, group = null, key = null }) {
  text = String(text == null ? '' : text);
  if (!text) return;
  const same = (n) => n.text === text && n.kind === kind;
  const old = s.shown.find(same) || s.queue.find(same);
  if (old) {
    old.action = action; if (key) old.key = key; old.ms = old.left = noticeMs(text, action); old.at = s.clock; old.bump++;
    return;
  }
  const item = { id: ++s.seq, text, kind, action, group, key, count: 1, bump: 0, at: s.clock };
  item.ms = item.left = noticeMs(text, action);
  if (kind === 'news' && group) {
    const peers = s.queue.filter((n) => n.kind === 'news' && n.group === group);
    const total = peers.reduce((a, n) => a + n.count, 1);
    if (total > NOTICE.mergeOver) {
      s.queue = s.queue.filter((n) => !peers.includes(n));
      Object.assign(item, { text: `${group} ${total}건`, count: total, action: null, key: null });
      item.ms = item.left = noticeMs(item.text, null);
    }
  }
  s.queue.push(item);
  const news = s.queue.filter((n) => n.kind === 'news');
  if (news.length > NOTICE.newsMax) s.queue.splice(s.queue.indexOf(news[0]), 1);
}

// key 가 같은 줄의 글만 바꾼다(신고로 숨겨진 상자 이름). 시간·순서는 그대로
export function retextNotice(s, key, text) {
  for (const n of [...s.shown, ...s.queue]) if (n.key === key) n.text = text;
}

export function removeNotice(s, id) {
  s.shown = s.shown.filter((n) => n.id !== id);
  s.queue = s.queue.filter((n) => n.id !== id);
}

// 시간을 now 까지 흘리고, 한 번에 최대 한 줄을 새로 내보낸다.
// 지난 구간은 직전에 정한 paused 로 계산한다(탭 숨김·마우스·초점). holdNews: 시트·게시판이 열림
export function stepNotices(s, now, { paused = false, holdNews = false, max = NOTICE.max } = {}) {
  const dt = s.last == null || s.paused ? 0 : Math.max(0, now - s.last);
  s.last = now; s.paused = paused; s.clock += dt;
  for (const n of s.shown) n.left -= dt;
  s.shown = s.shown.filter((n) => n.left > 0);
  s.queue = s.queue.filter((n) => n.kind !== 'news' || s.clock - n.at <= NOTICE.newsWait);
  if (paused) return s;
  const oldEnough = () => s.clock - s.shown[s.shown.length - 1].since >= NOTICE.min;
  while (s.shown.length > max && oldEnough()) s.shown.pop();
  if (s.clock - s.shownAt < NOTICE.gap) return s;
  const next = s.queue.find((n) => n.kind === 'me') || (holdNews ? null : s.queue[0]);
  if (!next) return s;
  if (s.shown.length >= max) {
    if (!oldEnough()) return s;
    s.shown.pop();
  }
  s.queue.splice(s.queue.indexOf(next), 1);
  next.since = s.shownAt = s.clock;
  s.shown.unshift(next);
  return s;
}
