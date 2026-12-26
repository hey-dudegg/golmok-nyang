// app/wear.js: 시즌 아이템 이어 붙이기 (M26-32 W4, 설계 시즌아이템_설계.md 1·3장, 안내문구_설계.md 2장)
// 상태(state/items) · 장면(sim/wear_scene, render/wear_view) · 버튼(ui/item_btn) · 안내 줄(ui/notice)을 잇는다.
// 결과는 장면이 끝난 뒤에만 알린다(그동안 Items.hold 가 내 지역의 착용·소식을 미룬다). 사람 이름은 넣지 않는다.
import { itemLabel, waitText } from '../core/item_rules.js';
import { josa } from '../core/util.js';
import { createWearView } from '../render/wear_view.js';
import { createWearScene, itemWant } from '../sim/wear_scene.js';
import { Items, itemErrText } from '../state/items.js';
import { renderCard } from '../ui/card.js';
import { toast } from '../ui/dom.js';
import { paintItemButton } from '../ui/item_btn.js';
import { notify } from '../ui/notice.js';

export const PREVIEW_MS = 30000;
const PREVIEW_ITEM = 'santa_hat';
const SIDO_SHORT = { 11: '서울', 12: '전남광주', 26: '부산', 27: '대구', 28: '인천', 30: '대전', 31: '울산', 36: '세종', 41: '경기', 43: '충북', 44: '충남', 47: '경북', 48: '경남', 50: '제주', 51: '강원', 52: '전북' };
// 착용이 실제로 남은 시간. 방금 씌운 것(55분 이상)은 '1시간'
export const spanText = (ms) => (ms >= 55 * 60000 ? '1시간' : Math.max(1, Math.ceil(ms / 60000)) + '분');

export function setupWear(app) {
  const view = createWearView({ scene: app.s.scene });
  const scene = createWearScene(app, { view, onBusy: () => renderCard(app) });
  const real = itemWant(app, Items);
  let preview = null, previewRun = false, trying = null, syncAt = 0; // trying: 지금 app.busy 를 잡고 있는 시도
  // 어드민 성공 미리보기는 서버에 없으므로 다음 맞추기에 벗겨지지 않게 여기서 덮는다
  const want = (a) => (preview && a === preview.agent ? preview.item : real(a));
  const paint = () => paintItemButton(app);

  const result = (cat, item, win) => {
    const what = josa(itemLabel(item), '을', '를');
    if (win) return notify({ text: `성공! ${josa(cat, '이', '가')} ${what} 받아 줬어요`, kind: 'me' });
    const next = Items.left() <= 0 ? '오늘은 더 씌울 수 없어요' : Items.waitMs() > 0 ? waitText(Items.waitMs()) + '에 다시 해 볼 수 있어요' : '다시 해 볼 수 있어요';
    notify({ text: `벗어 던졌어요. ${next}`, kind: 'me' });
  };
  const news = (w) => {
    if (w.mine || !app.dong) return;
    const key = 'wear:' + w.id, what = josa(itemLabel(w.item), '을', '를');
    if (app.dong.c.slice(0, 2) === w.code) return notify({ text: `${josa(app.mascot.cat.name, '이', '가')} ${what} 썼어요! ${spanText(w.until - Items.now())} 동안 볼 수 있어요`, kind: 'news', key });
    notify({ text: `${SIDO_SHORT[w.code] || '다른 지역'} 고양이가 ${what} 썼어요`, kind: 'news', group: itemLabel(w.item) + ' 성공 소식', key, action: { label: '가 보기', run: () => app.visit(w.code) } });
  };

  return {
    scene,
    init(caps) { Items.on(paint); Items.onNews(news); return Items.init(caps); },
    canTry: (a) => scene.canTry(a),
    tick(dt, now) {
      scene.tick(dt);
      if (now - syncAt < 250) return;
      syncAt = now;
      if (preview && Date.now() >= preview.until) preview = null;
      scene.sync(want);
      paint();
    },
    // 지역 이동: 장면을 끊고 붙은 것·떨어진 것을 모두 치운다
    reset() {
      scene.cancel('region'); view.dispose(); preview = null;
      // 답을 기다리던 시도는 버린다. 새 지역은 잠그지 않고, 늦게 끝나는 옛 시도는 busy 를 건드리지 않는다
      if (trying) { trying = null; app.busy = false; }
    },
    async press() {
      const a = app.mascot, code = app.dong && app.dong.c, v = Items.view(code);
      if (trying || !v.canTry || !scene.canTry(a).ok) return paint();
      const mine = trying = {}; app.busy = true;
      const release = Items.hold(code), cat = a.cat.name;
      let r = null, err = null;
      renderCard(app);
      try {
        r = await Items.try(code, v.item);
        if (trying === mine && app.mascot === a) await scene.start({ agent: a, item: v.item, win: r.win });
      } catch (e) { err = e; } finally {
        release();
        if (trying === mine) { trying = null; if (!scene.running()) app.busy = false; }
        renderCard(app);
      }
      if (r) result(cat, v.item, r.win);
      else if (err && err.code !== 'pending') toast(itemErrText(err));
    },
    // 어드민 미리보기: 횟수와 상관없이 내 화면에서만. 서버에 보내지 않는다
    preview(win) {
      const a = app.mascot;
      if (!a || trying || !scene.canTry(a).ok) return false;
      const p = win ? { agent: a, item: PREVIEW_ITEM, until: Infinity } : null;
      preview = p; previewRun = true;
      scene.start({ agent: a, item: PREVIEW_ITEM, win }).then((end) => {
        previewRun = false;
        if (!p || preview !== p) return;
        if (end.done) p.until = Date.now() + PREVIEW_MS; else preview = null;
      });
      return true;
    },
    previewOff() { if (previewRun) scene.cancel('preview'); preview = null; scene.sync(want); },
  };
}
