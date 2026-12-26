// 산타 모자 버튼·장면·안내 줄 화면 시험(M26-32 W4, 모의 모드). 360x740 과 PC 에서 본다
// 사용: node tests/item_ui.js   (스크린샷: tests/out/item_*.png, SHOT_DIR 로 바꿈)
const path = require('path');
const { launch, open, run, wait, OUT, ensureDir } = require('./lib/common');
const rows = []; const ok = (n, c, x = '') => { rows.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); };
const AT = Date.parse('2026-12-25T12:30:00+09:00'); // hello_ui.js 와 같은, 고양이가 외출하지 않는 시각
const before = (fresh) => (p) => p.evaluateOnNewDocument((at, fresh) => {
  const D = Date, off = at - D.now(), now = D.now.bind(D); D.now = () => now() + off;
  window.Date = new Proxy(D, { construct: (T, a) => (a.length ? new T(...a) : new T(D.now())) });
  if (fresh) localStorage.clear(); localStorage.setItem('golmok_nobanner', '1');
}, AT, fresh);
const Q = '?pr=0.25&shells=2&dt=0.1'; // dt 고정: 느린 그리기에서도 장면이 30초 대기 안에 끝난다
const lines = (p) => p.evaluate(() => [...document.querySelectorAll('#notices .toast:not(.out) .nt-text')].map((e) => e.textContent));
const btn = (p) => p.evaluate(() => { const b = document.querySelector('#itemBtn'); return b ? { text: b.textContent, off: b.disabled, hidden: b.hidden } : null; });
const fits = (p) => p.evaluate(() => { const c = document.querySelector('#card'), b = document.querySelector('#itemBtn'), r = b.getBoundingClientRect(), k = c.getBoundingClientRect(); return { ok: r.width > 0 && r.left >= k.left && r.right <= k.right && c.scrollWidth <= c.clientWidth && b.scrollWidth <= b.clientWidth, r: [r.left, r.right], k: [k.left, k.right] }; });
const set = (p, k, v) => p.evaluate((k, v) => (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)), k, v);
const refresh = (p) => p.evaluate(async () => { await (await import('./src/state/items.js')).Items.refresh(); });
const scene = (p) => p.evaluate(() => { const a = window.__app, v = a.wear.scene.view; return { run: a.wear.scene.running(), busy: a.busy, worn: v.wearing(a.mascot), loose: v.looseCount() }; });
const until = (p, f, arg) => p.waitForFunction(f, { timeout: 30000, polling: 100 }, arg);
const sceneDone = (p) => until(p, () => !window.__app.wear.scene.running() && !window.__app.busy);
const clearNotices = (p) => until(p, () => !document.querySelector('#notices .toast'));
const show = async (p) => { await p.bringToFront(); await p.evaluate(() => window.__app.select(window.__app.mascot, true)); await wait(1500); };
const click = async (p) => { await p.bringToFront(); await p.$eval('#itemBtn', (e) => { e.scrollIntoView({ block: 'nearest' }); e.click(); }); };
const ready = (p) => until(p, () => { const b = document.querySelector('#itemBtn'); return b && !b.hidden && !b.disabled; });

run('item_ui', async () => {
  const dir = process.env.SHOT_DIR || OUT; ensureDir(dir);
  const shot = (p, n) => p.screenshot({ path: path.join(dir, n + '.png') });
  const b = await launch(), errs = [];
  try {
    const p = await open(b, Q + '#11', { width: 360, height: 740, errs, settle: 2000, before: before(true) });
    await show(p); await ready(p);
    const first = await btn(p), f = await fits(p);
    ok('360: [츄르 주기] 옆에 [산타 모자 씌우기]', first.text === '산타 모자 씌우기' && await p.evaluate(() => /츄르/.test(document.querySelector('#itemBtn').previousElementSibling.textContent)), first);
    ok('360: 버튼 넘침 없음', f.ok, f);
    await shot(p, 'dev_hat_1_card360');

    // 기간 밖·연결 안 됨 → 숨김
    await p.evaluate(async () => { const { Caps } = await import('./src/adapters/caps.js'); window.__list = Caps.item.list; Caps.item.list = async () => ({ ...(await window.__list()), open: [] }); });
    await refresh(p); await wait(500);
    ok('기간 밖이면 버튼 숨김', (await btn(p)).hidden && await p.evaluate(() => getComputedStyle(document.querySelector('#itemBtn')).display === 'none'), await btn(p));
    await p.evaluate(async () => { const { Caps } = await import('./src/adapters/caps.js'); Caps.item.list = async () => { throw Object.assign(new Error('network'), { code: 'network' }); }; });
    await refresh(p); await wait(500);
    ok('연결 안 됨이면 버튼 숨김', (await btn(p)).hidden, await btn(p));
    await p.evaluate(async () => { const { Caps } = await import('./src/adapters/caps.js'); Caps.item.list = window.__list; });
    await refresh(p); await ready(p);
    await p.evaluate(() => { window.__app.mascot.hidden = true; }); await wait(600);
    ok('숨어 있으면 누를 수 없고 안내 글', await btn(p).then((x) => x.off && x.text === '지금은 숨어 있어요'), await btn(p));
    await p.evaluate(() => { window.__app.mascot.hidden = false; }); await ready(p);

    // 실패 장면
    await set(p, 'gn.itemwin', '0'); await click(p);
    await until(p, () => window.__app.wear.scene.running());
    const mid = await btn(p);
    ok('시도 중: 버튼 잠김, 몸에 모자', mid.off && /씌우는 중/.test(mid.text) && (await scene(p)).worn === 'santa_hat', { mid, s: await scene(p) });
    await p.$eval('#itemBtn', (e) => e.click());
    await wait(900); await shot(p, 'dev_hat_2_grumpy360');
    ok('결과는 장면보다 먼저 보이지 않음', (await scene(p)).run && !(await lines(p)).some((t) => /벗어|성공/.test(t)), await lines(p));
    await until(p, () => window.__app.wear.scene.view.looseCount() > 0);
    await wait(700); await shot(p, 'dev_hat_3_fling360');
    await sceneDone(p); await wait(500);
    ok('실패: 벗어 던진 안내와 다시 할 때', (await lines(p)).includes('벗어 던졌어요. 3분 뒤에 다시 해 볼 수 있어요'), await lines(p));
    const w = await btn(p);
    ok('대기: 아직 삐졌어요', w.off && /^아직 삐졌어요 · [23]분 뒤$/.test(w.text), w);
    ok('두 번 눌리지 않음(시도 1번)', await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('gn.itemlog')))[0].length === 1));

    // 하루 한도
    await p.evaluate(() => { const all = JSON.parse(localStorage.getItem('gn.itemlog')), k = Object.keys(all)[0]; all[k] = Array(10).fill(Date.now() - 600000); localStorage.setItem('gn.itemlog', JSON.stringify(all)); });
    await refresh(p); await wait(500);
    ok('하루 한도', await btn(p).then((x) => x.off && x.text === '오늘은 그만 씌워요'), await btn(p));
    await set(p, 'gn.itemlog', null); await refresh(p); await ready(p); await clearNotices(p);

    // 끊긴 답: 확인 못 함
    await p.evaluate(async () => { const { Caps } = await import('./src/adapters/caps.js'); window.__try = Caps.item.try; Caps.item.try = async () => { throw Object.assign(new Error('network'), { code: 'network' }); }; });
    await click(p); await wait(800);
    ok('끊긴 답(확인 불가): 안내만, 모자 없음', (await lines(p)).includes('확인하지 못했어요') && !(await scene(p)).worn && !(await scene(p)).busy, { l: await lines(p), s: await scene(p) });
    await p.evaluate(async () => { const { Caps } = await import('./src/adapters/caps.js'); Caps.item.try = window.__try; });
    await ready(p); await clearNotices(p);

    // 성공(끊긴 답에서 되살림) + 같은 지역 PC 창 + 다른 지역 창
    const same = await open(b, Q + '#11', { width: 1280, height: 800, errs, settle: 1500, before: before(false) });
    const far = await open(b, Q + '#26', { width: 360, height: 740, errs, settle: 1500, before: before(false) });
    await show(same); await ready(same);
    const pc = await fits(same);
    ok('PC: 버튼 넘침 없음', pc.ok, pc);
    await set(p, 'gn.itemwin', 'drop'); await click(p);
    await until(p, () => window.__app.wear.scene.running());
    ok('성공도 장면 전에는 알리지 않음', !(await lines(p)).some((t) => /성공|받아/.test(t)) && (await btn(p)).off, await lines(p));
    await sceneDone(p); await wait(500);
    const name = await p.evaluate(() => window.__app.mascot.cat.name);
    const mine = await lines(p);
    ok('성공 안내(내 것)', mine.some((t) => new RegExp(`^성공! ${name}(이|가) 산타 모자를 받아 줬어요$`).test(t)) && !mine.some((t) => /썼어요/.test(t)), mine);
    const worn = await btn(p);
    ok('착용 중: 남은 시간', worn.off && /^산타 모자 쓰는 중 · (59|60)분 남음$/.test(worn.text) && (await scene(p)).worn === 'santa_hat', worn);
    await same.bringToFront(); await wait(800);
    const other = await lines(same);
    ok('같은 지역 창: 모자가 함께 보임', (await scene(same)).worn === 'santa_hat', await scene(same));
    ok('같은 지역 창: 1시간 안내, 버튼 없음', other.some((t) => /산타 모자를 썼어요! 1시간 동안 볼 수 있어요$/.test(t)) && !(await same.$('#notices .nt-go')), other);
    await shot(same, 'dev_hat_4_successPC');
    await far.bringToFront(); await wait(800);
    ok('다른 지역 창: 소식과 [가 보기], 모자 없음', (await lines(far)).includes('서울 고양이가 산타 모자를 썼어요') && !!(await far.$('#notices .nt-go')) && !(await scene(far)).worn, await lines(far));
    await far.$eval('#notices .nt-go', (e) => e.click()); await wait(1500);
    ok('[가 보기]로 그 지역에 가면 모자가 보임', (await far.evaluate(() => window.__app.dong.c)) === '11' && (await scene(far)).worn === 'santa_hat', await scene(far));
    await same.close(); await far.close();

    // 지역 이동 중 취소
    await p.bringToFront();
    await p.evaluate(async () => { await (await import('./src/state/items.js')).Items.clear('11'); });
    await set(p, 'gn.itemlog', null); await set(p, 'gn.itemwin', '0'); await refresh(p); await show(p); await ready(p);
    await click(p); await until(p, () => window.__app.wear.scene.running());
    await p.evaluate(() => window.__app.visit('26')); await wait(800);
    const moved = await scene(p);
    ok('지역 이동: 장면 취소, 모자·바쁨 남지 않음', !moved.run && !moved.busy && !moved.worn && !moved.loose, moved);

    // 답을 기다리는 동안 지역 이동: 새 지역은 잠기지 않고, 늦게 온 옛 답이 새 지역의 busy 를 풀지 않는다
    // (gn.wear 는 지운다: 새로 여는 창의 시계는 AT 부터라 지난 착용이 아직 남은 것으로 보인다)
    const back = async () => { await p.evaluate(async () => { window.__app.visit('11'); }); await set(p, 'gn.wear', null); await set(p, 'gn.itemlog', null); await refresh(p); await show(p); await ready(p); await clearNotices(p); };
    await back();
    await p.evaluate(async () => { const { Caps } = await import('./src/adapters/caps.js'); window.__try = Caps.item.try; Caps.item.try = async (c, i) => { await new Promise((r) => { window.__go = r; }); return window.__try.call(Caps.item, c, i); }; });
    await click(p); await until(p, () => !!window.__go);
    await p.evaluate(() => window.__app.visit('26')); await wait(800);
    const waiting = await scene(p);
    ok('답 대기 중 지역 이동: 새 지역은 busy 아님', !waiting.run && !waiting.busy && !waiting.worn, waiting);
    await p.evaluate(() => { window.__app.busy = true; window.__go(); }); await wait(1000); // 새 지역에서 교감 중인 셈
    const late = await scene(p);
    ok('늦게 온 옛 답: 새 지역의 busy 를 풀지 않고 장면도 없음', late.busy && !late.run && !late.worn, late);
    await p.evaluate(async () => { window.__app.busy = false; const { Caps } = await import('./src/adapters/caps.js'); Caps.item.try = window.__try; });

    // 정상 답 성공
    await back(); await set(p, 'gn.itemwin', '1'); await click(p);
    await until(p, () => window.__app.wear.scene.running()); await sceneDone(p); await wait(500);
    ok('정상 답 성공: 안내와 착용', (await lines(p)).some((t) => /^성공! .+ 산타 모자를 받아 줬어요$/.test(t)) && (await scene(p)).worn === 'santa_hat', { l: await lines(p), s: await scene(p) });

    // 실패는 누른 창에만
    await back(); await set(p, 'gn.itemwin', '0');
    const two = await open(b, Q + '#11', { width: 360, height: 740, errs, settle: 1500, before: before(false) });
    await p.bringToFront(); await click(p);
    await until(p, () => window.__app.wear.scene.running()); await sceneDone(p); await wait(500);
    const failed = await lines(p);
    await two.bringToFront(); await wait(800);
    ok('둘째 창에는 실패가 안 보임', failed.some((t) => /^벗어 던졌어요/.test(t)) && !(await lines(two)).some((t) => /벗어|성공|썼어요/.test(t)) && !(await scene(two)).worn && !(await scene(two)).loose, { failed, l: await lines(two), s: await scene(two) });
    await two.close(); await p.close();

    // 어드민 미리보기
    const a = await open(b, '?admin&pr=0.3&shells=2&dt=0.1#11', { width: 1280, height: 800, errs, settle: 2500, before: before(true) });
    const react = await a.evaluate(() => [...document.querySelectorAll('#admin .adbtn')].map((e) => e.title));
    ok('교감 반응 목록에 모자 반응 없음', react.length > 5 && !react.includes('item_on') && !react.includes('shake_off'), react.filter((t) => /item|shake/.test(t)));
    const press = (t) => a.evaluate((t) => [...document.querySelectorAll('#admin button')].find((e) => e.textContent === t).click(), t);
    await press('모자 성공 미리보기'); await until(a, () => window.__app.wear.scene.running()); await sceneDone(a); await wait(1200);
    ok('성공 미리보기: 계속 씌워져 있고 서버에 없음', (await scene(a)).worn === 'santa_hat' && await a.evaluate(() => !localStorage.getItem('gn.wear') && !localStorage.getItem('gn.itemlog')), await scene(a));
    await press('미리보기 끄기'); await wait(1500);
    ok('끄면 벗겨짐', !(await scene(a)).worn, await scene(a));
    await press('모자 실패 미리보기'); await until(a, () => window.__app.wear.scene.view.looseCount() > 0); await sceneDone(a); await wait(500);
    ok('실패 미리보기: 벗어 던지고 서버에 없음', !(await scene(a)).worn && await a.evaluate(() => !localStorage.getItem('gn.wear') && !localStorage.getItem('gn.itemlog')), await scene(a));
    await a.close();
    ok('콘솔 오류 0', !errs.length, errs);
  } finally { await b.close(); }
  console.log(`item_ui ${rows.filter(Boolean).length}/${rows.length}`);
  return rows.every(Boolean);
});
