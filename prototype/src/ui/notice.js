// 안내 문구 줄 그리기 (M26-32). 순서·시간 규칙은 core/notice_rules.js.
// #notices(aria-live 상자 하나)에 새 줄을 위에 쌓는다. ui/dom.js 의 toast 는 initNotice 가 등록한 뒤 이리로 온다.
import { NOTICE, createNotices, pushNotice, removeNotice, retextNotice, stepNotices } from '../core/notice_rules.js';
import { $, h, onToast } from './dom.js';

const state = createNotices();
const els = new Map(); // id → { el, bump }
let noticeBox = null, timer = null, mouse = null;

const smallScreen = () => matchMedia('(max-width: 720px)').matches;
const hovering = () => !!mouse && [...els.values()].some(({ el }) => {
  const r = el.getBoundingClientRect();
  return r.width && mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
});
function env() {
  const card = $('#card');
  return {
    paused: document.hidden || noticeBox.contains(document.activeElement) || hovering(),
    holdNews: !!$('.scrim, #board'),
    max: smallScreen() && card && !card.hidden ? NOTICE.maxSmall : NOTICE.max,
  };
}

// 위 여백: 이름판·도구 줄 중 가로로 겹치는 것의 아래 + 8px. PC 의 첫 안내는 --notice-bottom 아래로 내려간다(css)
function placeNoticeBox() {
  const w = noticeBox.offsetWidth, left = (document.documentElement.clientWidth - w) / 2;
  let under = 0;
  for (const s of ['#plate', '#tools']) {
    const e = $(s), r = e && e.getBoundingClientRect();
    if (r && r.width && r.left < left + w && r.right > left) under = Math.max(under, r.bottom);
  }
  noticeBox.style.top = under ? Math.round(under + 8) + 'px' : '';
  const root = document.documentElement.style;
  if (noticeBox.offsetHeight) root.setProperty('--notice-bottom', Math.round(noticeBox.offsetTop + noticeBox.offsetHeight + 8) + 'px');
  else root.removeProperty('--notice-bottom');
}

function line(n) {
  const el = h('div', { class: 'toast' }, h('span', { class: 'nt-text', text: n.text }));
  if (n.action) el.append(h('button', { type: 'button', class: 'nt-go', text: n.action.label, onclick: () => {
    const run = n.action && n.action.run;
    removeNotice(state, n.id); refreshNotices();
    if (run) run();
  } }));
  return el;
}

function draw() {
  const live = new Set(state.shown.map((n) => n.id));
  for (const [id, { el }] of els) {
    if (live.has(id)) continue;
    els.delete(id);
    if (el.contains(document.activeElement)) document.activeElement.blur();
    el.classList.add('out');
    setTimeout(() => el.remove(), 600);
  }
  // 오래된 것부터 앞에 끼워 새 줄이 맨 위에 온다. 이미 있는 줄은 옮기지 않는다(화면 읽기가 다시 읽지 않게)
  for (let i = state.shown.length - 1; i >= 0; i--) {
    const n = state.shown[i];
    let rec = els.get(n.id);
    if (!rec) { rec = { el: line(n), bump: n.bump }; els.set(n.id, rec); noticeBox.prepend(rec.el); }
    const t = rec.el.firstChild; if (t.textContent !== n.text) t.textContent = n.text;
    if (rec.bump !== n.bump) { rec.bump = n.bump; if (!rec.el.isConnected) noticeBox.prepend(rec.el); }
    rec.el.dataset.rank = i;
  }
}

function refreshNotices() {
  stepNotices(state, performance.now(), env());
  draw(); placeNoticeBox();
  const busy = state.shown.length || state.queue.length;
  if (busy && !timer) timer = setInterval(refreshNotices, 200);
  else if (!busy && timer) { clearInterval(timer); timer = null; }
}

// 이미 낸 줄(key)의 글을 바꾼다. 그 줄이 없으면 아무 일도 없다
export function retext(key, text) {
  if (!noticeBox) return;
  retextNotice(state, key, text);
  refreshNotices();
}

// 버튼 있는 줄·남의 소식도 이 함수로 낸다: { text, kind: 'me'|'news', action: { label, run }, group, key }
export function notify(o) {
  if (!noticeBox) return false;
  stepNotices(state, performance.now(), env()); // 지난 시간을 먼저 흘린 뒤 넣는다
  pushNotice(state, o);
  refreshNotices();
  return true;
}

export function initNotice() {
  if (noticeBox) return;
  noticeBox = $('#notices');
  if (!noticeBox) { noticeBox = h('div', { id: 'notices', 'aria-live': 'polite' }); document.body.append(noticeBox); }
  document.addEventListener('visibilitychange', refreshNotices);
  noticeBox.addEventListener('focusin', refreshNotices);
  noticeBox.addEventListener('focusout', () => setTimeout(refreshNotices));
  document.addEventListener('pointermove', (e) => { mouse = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null; if (timer) refreshNotices(); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse = null; });
  addEventListener('resize', placeNoticeBox);
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(placeNoticeBox);
    for (const s of ['#notices', '#plate', '#tools']) { const e = $(s); if (e) ro.observe(e); }
  }
  onToast((text) => notify({ text }));
}
