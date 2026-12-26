// 안내 문구 줄 화면 시험(M26-32, 모의 모드). 360x740 과 PC 에서 겹침·쌓임·사라짐을 본다
// 사용: node tests/notice_ui.js   (스크린샷: tests/out/notice_*.png, SHOT_DIR 로 바꿈)
const path = require('path');
const { launch, open, run, wait, OUT, ensureDir } = require('./lib/common');
const rows = []; const ok = (n, c, x = '') => { rows.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); };
const AT = Date.parse('2026-12-25T12:30:00+09:00'); // hello_ui.js 와 같은, 고양이가 외출하지 않는 시각
// PC 의 첫 안내는 '다시 온 한 줄'뿐이라 7시간 전 방문과 지은 이름을 심는다
const before = (back) => (p) => p.evaluateOnNewDocument((at, back) => {
  const D = Date, off = at - D.now(), now = D.now.bind(D); D.now = () => now() + off;
  window.Date = new Proxy(D, { construct: (T, a) => (a.length ? new T(...a) : new T(D.now())) });
  localStorage.clear(); localStorage.setItem('golmok_nobanner', '1');
  if (!back) return;
  localStorage.setItem('golmok:hello', JSON.stringify({ at: at - 7 * 3600000, pet: true }));
  localStorage.setItem('golmok:names2:11', JSON.stringify([{ id: 'a', name: '치즈', uid: 'local', createdAt: at - 5 * 3600000, up: { u0: true }, down: {}, rep: {} }]));
}, AT, back);
const toast = (p, text) => p.evaluate(async (t) => (await import('./src/ui/dom.js')).toast(t), text);
const lines = (p) => p.evaluate(() => [...document.querySelectorAll('#notices .toast:not(.out) .nt-text')].map((e) => e.textContent));
const geo = (p) => p.evaluate(() => {
  const R = (e) => e.getBoundingClientRect(), W = document.documentElement.clientWidth;
  const ls = [...document.querySelectorAll('#notices .toast:not(.out)')].map(R);
  const others = ['#plate', '#tools', '#hello'].map((s) => [s, document.querySelector(s)]).filter(([, e]) => e && R(e).height);
  const hit = []; for (const a of ls) for (const [s, e] of others) { const r = R(e); if (a.left < r.right && r.left < a.right && a.top < r.bottom && r.top < a.bottom) hit.push(s); }
  return { hit, seen: others.map(([s]) => s), inView: ls.every((a) => a.left >= 0 && a.right <= W), stacked: ls.every((a, i) => !i || a.top >= ls[i - 1].bottom), width: R(document.querySelector('#notices')).width };
});

run('notice_ui', async () => {
  const dir = process.env.SHOT_DIR || OUT; ensureDir(dir);
  const b = await launch(), errs = [];
  try {
    for (const [name, size] of [['360', { width: 360, height: 740 }], ['pc', { width: 1280, height: 800 }]]) {
      const p = await open(b, '?still=2&pr=0.3&shells=2#11', { ...size, errs, settle: 1500, before: before(name === 'pc') });
      await p.evaluate(() => window.__app.select(null)); await wait(1200); // 이름표를 닫아야 첫 안내가 보인다(PC 는 열린 채 시작)
      const texts = ['링크를 복사했어요', '"시험냥" 이름을 제안했어요. 내일 순위를 보러 오세요', '아직 준비 중인 기능이에요'];
      for (const t of texts) { await toast(p, t); await wait(1300); }
      const got = await lines(p);
      ok(`${name}: 3개가 쌓이고 새 줄이 맨 위`, got.join('|') === [...texts].reverse().join('|'), got);
      const g = await geo(p);
      ok(`${name}: 이름판·도구 줄·첫 안내와 겹침 없음`, !g.hit.length && g.seen.length === 3 && g.inView && g.stacked && g.width <= 340, g);
      await p.screenshot({ path: path.join(dir, `notice_${name}.png`) });
      await toast(p, '네 번째'); await wait(1500);
      const four = await lines(p);
      ok(`${name}: 3개를 넘지 않고 가장 오래된 줄이 빠진다`, four.length === 3 && four[0] === '네 번째' && !four.includes(texts[0]), four);
      ok(`${name}: 상자 하나에 aria-live, 줄은 눌러도 뒤가 눌림`, await p.evaluate(() => document.querySelectorAll('#notices[aria-live=polite]').length === 1 && getComputedStyle(document.querySelector('#notices .toast')).pointerEvents === 'none'));
      await wait(5600);
      ok(`${name}: 5초 뒤 모두 사라짐`, !(await p.evaluate(() => document.querySelectorAll('.toast').length)), await lines(p));
      // 버튼 있는 줄: 누르면 실행하고 사라진다. 시트가 열리면 남의 소식은 기다린다
      await p.evaluate(async () => {
        const { notify } = await import('./src/ui/notice.js'); window.__went = 0;
        notify({ text: '<b>부산</b> 고양이 소식', kind: 'news', action: { label: '가 보기', run: () => window.__went++ } });
      });
      ok(`${name}: 사용자 글은 글자 그대로`, (await lines(p)).join() === '<b>부산</b> 고양이 소식');
      await p.click('#notices .nt-go'); await wait(900);
      ok(`${name}: [가 보기]가 실행되고 줄이 사라짐`, (await p.evaluate(() => window.__went)) === 1 && !(await lines(p)).length);
      await wait(500);
      await p.evaluate(async () => {
        const { openScrim, h, toast } = await import('./src/ui/dom.js'); const { notify } = await import('./src/ui/notice.js');
        window.__close = openScrim(h('div', { class: 'sheet', text: '시트' }));
        notify({ text: '남의 소식', kind: 'news' }); toast('내 결과');
      });
      await wait(1500); const held = await lines(p);
      await p.evaluate(() => window.__close()); await wait(600);
      const freed = await lines(p);
      ok(`${name}: 시트가 열려 있으면 내 결과만, 닫으면 소식`, held.join() === '내 결과' && freed.join('|') === '남의 소식|내 결과', { held, freed });
      await p.close();
    }
    // M26-32 N2: 홍보·상자 소식이 안내 줄로 (360폭)
    {
      const p = await open(b, '?still=2&pr=0.3&shells=2#11', { width: 360, height: 740, errs, settle: 1500, before: before(false) });
      await p.evaluate(async () => {
        window.__P = (await import('./src/ui/together.js')).Promo; window.__B = (await import('./src/state/box.js')).Box;
        window.__went = []; window.__app.visit = (c) => window.__went.push(c);
      });
      ok('처음 접속: 소식 줄 없음', !(await lines(p)).length, await lines(p));
      await p.evaluate(() => window.__P.receive({ code: '26', name: '<b>치즈</b>' })); await wait(300);
      const far = await lines(p);
      ok('다른 지역 홍보: 한 줄·글자 그대로·배너 없음', far.length === 1 && far[0].startsWith('<b>치즈</b> 구경 오세요! · 부산') && !(await p.$('#promoBanner')), far);
      await p.click('#notices .nt-go'); await p.mouse.move(5, 700); await wait(1300); // 마우스가 줄 위에 있으면 시간이 멈춘다
      ok('[가 보기]는 그 지역으로 이동', (await p.evaluate(() => window.__went.join())) === '26' && !(await lines(p)).length);
      await p.evaluate(() => window.__P.receive({ code: window.__app.dong.c, name: '치즈' })); await wait(300);
      ok('같은 지역 홍보: 한 줄, 버튼 없음', (await lines(p)).join() === '지금 이 골목이 홍보되고 있어요' && !(await p.$('#notices .nt-go')), await lines(p));
      await wait(5600);
      await p.evaluate(async () => { await window.__P.press(window.__app); window.__P.receive({ code: window.__app.dong.c, name: '치즈' }); }); await wait(2600);
      const own = await lines(p);
      ok('내 홍보: 결과 문구만', own.length === 1 && own[0].includes('내보냈'), own);
      await wait(4000);
      const uid = (n) => '00000000-0000-4000-8000-000000000' + n;
      const box = (id, name) => p.evaluate((id, name) => { const now = window.__B.now(); window.__B.receive({ code: window.__B.region, id, placed: now - 1000, until: now + 3600000, seed: 1, name }); }, uid(id), name);
      await p.evaluate(() => { const B = window.__B, now = B.now(); B.set({ code: B.region, id: '00000000-0000-4000-8000-000000000101', placed: now - 5000, until: now + 3000000, seed: 1, name: '먼저', mine: false }, 'sync'); });
      await box(101, null); await wait(300);
      ok('처음 읽기로 안 상자는 다시 방송돼도 안 뜸', !(await lines(p)).length, await lines(p));
      await box(102, '콩이'); await box(102, '콩이'); await wait(1500);
      ok('새 상자 소식은 한 번만', (await lines(p)).join() === '콩이님이 상자를 놓아 줬어요', await lines(p));
      await box(102, null); await wait(300);
      ok('숨겨지면 보이는 줄의 이름이 이웃님', (await lines(p)).join() === '이웃님이 상자를 놓아 줬어요', await lines(p));
      await p.screenshot({ path: path.join(dir, 'notice_news.png') });
      await p.close();
    }
    ok('콘솔 오류 0', !errs.length, errs);
  } finally { await b.close(); }
  console.log(`notice_ui ${rows.filter(Boolean).length}/${rows.length}`);
  return rows.every(Boolean);
});
