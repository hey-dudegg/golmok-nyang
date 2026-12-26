// 이름표 [교감하기] 탭의 [산타 모자 씌우기] 버튼 (M26-32 W4, 설계 시즌아이템_설계.md 1장)
// 이름표를 다시 그리지 않고(입력 중인 글을 지키려고) 버튼만 제자리에서 고친다. 누르면 app.wear(app/wear.js)가 맡는다.
import { ITEM_TEXT, Items } from '../state/items.js';
import { $, h } from './dom.js';

export function itemButton(app) {
  const b = h('button', { class: 'btn itemtry', id: 'itemBtn', type: 'button', onclick: () => app.wear.press() });
  paintItemButton(app, b);
  return b;
}

export function paintItemButton(app, b = $('#itemBtn')) {
  if (!b || !app.dong) return;
  const v = Items.view(app.dong.c);
  let text = v.text, off = !v.canTry;
  if (v.canTry) {
    const c = app.wear.canTry(app.mascot);
    if (!c.ok) { off = true; if (c.why === 'hidden' || c.why === 'away' || c.why === 'enc') text = ITEM_TEXT.hidden; }
  }
  if (b.hidden !== (v.phase === 'hidden')) b.hidden = v.phase === 'hidden';
  if (b.textContent !== text) b.textContent = text;
  if (b.disabled !== off) b.disabled = off;
  b.dataset.phase = v.phase;
}
