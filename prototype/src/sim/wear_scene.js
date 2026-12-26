// sim/wear_scene.js: 시즌 아이템 시도 장면의 시간표 (M26-32 W3, 설계 시즌아이템_설계.md 1·3·7장)
// 몸 동작(agent.react)과 모자(wear_view)를 따로 움직인다. 일정·행동 점수·배치는 바꾸지 않는다.
// W4: const scene = createWearScene(app, { view: createWearView({ scene: app.s.scene }), onBusy });
//   매 프레임 scene.tick(dt), 0.25초마다 scene.sync(itemWant(app, Items)).
//   const c = scene.canTry(); const a = app.mascot; release = Items.hold(code); r = await Items.try(code, item); await scene.start({ agent: a, item, win: r.win }); release();
import '../core/item_actions.js';

export const SCENE = { REVEAL_MIN: 3, REVEAL_MAX: 5, FLING: 0.5, END_FAIL: 2.5, END_WIN: 0.6, MAX_MS: 12000, CHECK_MS: 250 };

// 지금 모자를 씌울 수 있는 고양이 상태인지. 착용 중·대기 시간은 Items.view 가 따로 본다
// { ok: true } | { ok: false, why: 'gl'|'guest'|'away'|'enc'|'hidden'|'busy' }
export function canTryWear(app, a = app.mascot) {
  const no = (why) => ({ ok: false, why });
  if (app.glLost) return no('gl');
  if (!a) return no('hidden');
  if (a.guest) return no('guest');
  if (app.away || a.hidden) return no('away');
  if (app.enc || a.enc) return no('enc');
  const sl = a.slot; // 도약 중, 차 밑, 캣타워 굴 안은 안 된다. 상자 안·지점 위는 된다
  if (a.jump || a.hop || (sl && (sl.state === 'rising' || sl.state === 'entering' || (sl.S && sl.S.slot && (sl.S.slot.mode === 'under' || sl.S.slot.id === 'den'))))) return no('hidden');
  if (app.busy) return no('busy');
  return { ok: true };
}

// wear_view.sync 에 넘길 "있어야 할 모습": 마스코트는 보고 있는 지역, 손님은 온 지역의 착용
export function itemWant(app, items) {
  return (a) => {
    const code = a.guest ? (app.enc && app.enc.guest === a ? app.enc.trip.from : a.wearCode) : (a === app.mascot && app.dong ? app.dong.c : null);
    if (a.guest && code) a.wearCode = code; // 만남이 끝나 떠나는 동안에도 쓰고 간다
    const w = code ? items.wear(code) : null;
    return w ? w.item : null;
  };
}

export function createWearScene(app, opts) {
  const view = opts.view, onBusy = opts.onBusy || (() => {});
  const setT = opts.setTimer || ((f, ms) => setTimeout(f, ms)), clearT = opts.clearTimer || ((t) => clearTimeout(t));
  let run = null;

  // 장면 도중에 끊어야 하는 까닭(없으면 null). 반응 자체가 만드는 도약(지점에서 내려오기)은 보지 않는다
  const broken = (a) => (app.mascot !== a ? 'region' : app.glLost ? 'gl' : app.away || a.hidden ? 'away' : app.enc || a.enc ? 'enc' : null);
  const finish = (result) => {
    const r = run; if (!r) return;
    run = null;
    clearT(r.max); clearT(r.check);
    if (result.cancelled) { view.detach(r.a); view.clearLoose(); }
    app.busy = false;
    try { onBusy(false); } catch (e) {}
    r.done(result);
  };
  const cancel = (why = 'cancel') => finish({ done: false, win: run ? run.win : false, cancelled: why });
  // 장면 시간(r.t)은 낮은 fps 에서 실제 시간보다 느리다(dt 상한). 그래서 총 시간이 아니라 MAX_MS 동안 진행이 없을 때만 푼다
  const stall = () => {
    if (!run) return;
    if (run.t === run.mark) return cancel('timeout');
    run.mark = run.t; run.max = setT(stall, SCENE.MAX_MS);
  };
  const check = () => { // 프레임이 멈춰도(화면 손실·숨은 탭) 따로 돈다
    if (!run) return;
    const why = broken(run.a);
    if (why) cancel(why); else run.check = setT(check, SCENE.CHECK_MS);
  };

  const S = {
    view,
    running: () => !!run,
    canTry: (a) => canTryWear(app, a),
    cancel,
    // 항상 끝나는 Promise: { done: true, win } 또는 { done: false, win, cancelled: 까닭 }
    start({ agent = app.mascot, item = 'santa_hat', win = false } = {}) {
      const a = agent;
      const why = run ? 'busy' : !a ? 'hidden' : broken(a);
      if (why) { if (!run) { app.busy = false; try { onBusy(false); } catch (e) {} } return Promise.resolve({ done: false, win, cancelled: why }); }
      if (!view.attach(a, item)) { app.busy = false; try { onBusy(false); } catch (e) {} return Promise.resolve({ done: false, win, cancelled: 'item' }); }
      app.busy = true; try { onBusy(true); } catch (e) {}
      return new Promise((done) => {
        const reveal = a.rm ? a.rm.range(SCENE.REVEAL_MIN, SCENE.REVEAL_MAX) : 4; // 결과를 보기 전에 정한다(성공·실패가 같은 길이)
        run = { a, item, win: !!win, t: 0, mark: 0, reveal, shown: false, flung: false, done };
        run.max = setT(stall, SCENE.MAX_MS);
        run.check = setT(check, SCENE.CHECK_MS);
        a.react('item_on');
      });
    },
    tick(dt) {
      view.update(dt);
      const r = run; if (!r) return;
      const why = broken(r.a); if (why) return cancel(why);
      r.t += dt;
      if (!r.shown && r.t >= r.reveal) {
        r.shown = true;
        if (!r.win) { r.a.react('shake_off'); r.a.say('냐앙!!'); }
      }
      if (!r.win && r.shown && !r.flung && r.t >= r.reveal + SCENE.FLING) { r.flung = true; view.fling(r.a); }
      if (r.t >= r.reveal + (r.win ? SCENE.END_WIN : SCENE.END_FAIL)) finish({ done: true, win: r.win });
    },
    // 0.25초마다. 장면 중인 고양이는 시간표가 맡으므로 건너뛴다
    sync(want) { view.sync(app.agents, want, run ? run.a : null); },
    dispose() { cancel('dispose'); view.dispose(); },
  };
  return S;
}
