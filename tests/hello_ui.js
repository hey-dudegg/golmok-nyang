// 첫 안내·이름 권유·다시 온 한 줄 화면 시험(M26-27, 모의 모드, 360x640). 시각은 페이지 시각으로 고정한다
// 사용: node tests/hello_ui.js   (스크린샷: tests/out/hello_*.png)
const path = require('path');
const { launch, open, run, wait, OUT, ensureDir } = require('./lib/common');
const rows = []; const ok = (n, c, x = '') => { rows.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); };
const AT = Date.parse('2026-12-25T12:30:00+09:00'), AT_AWAY = Date.parse('2026-12-25T12:25:00+09:00'); // find_cat.js 와 같은 서울 외출 없음·외출 중
const H = 3600000;
const before = (o) => (p) => p.evaluateOnNewDocument((o) => {
  const D = Date, off = o.now - D.now(), now = D.now.bind(D); D.now = () => now() + off;
  window.Date = new Proxy(D, { construct: (T, a) => (a.length ? new T(...a) : new T(D.now())) });
  if (o.blocked) { const x = () => { throw new DOMException('x', 'SecurityError'); }; Storage.prototype.getItem = x; Storage.prototype.setItem = x; return; }
  if (sessionStorage.getItem('seeded')) return; // 새로고침 때는 다시 심지 않는다
  sessionStorage.setItem('seeded', '1'); localStorage.clear();
  if (!o.banner) localStorage.setItem('golmok_nobanner', '1');
  if (o.ago) localStorage.setItem('golmok:hello', JSON.stringify({ at: o.now - o.ago, pet: true }));
  if (o.names) localStorage.setItem('golmok:names2:11', JSON.stringify(o.names));
}, o);
const nameRow = (id, name, uid, likes) => ({ id, name, uid, createdAt: AT - 5 * H, up: Object.fromEntries(Array.from({ length: likes }, (_, i) => ['u' + i, true])), down: {}, rep: {} });

run('hello_ui', async () => {
  ensureDir(OUT);
  const b = await launch(), errs = [];
  const go = (o, size = { width: 360, height: 640 }) => open(b, '?still=2&pr=0.3&shells=2#11', { ...size, errs, settle: 1500, before: before({ now: AT, ...o }) });
  const hello = (p) => p.evaluate(() => { const e = document.querySelector('#hello'); return { kind: e.className, text: e.querySelector('[role=status]').textContent, btns: [...e.querySelectorAll('button')].map((x) => x.textContent || x.getAttribute('aria-label')).join() }; });
  // #hello 가 다른 것과 겹치는 목록. 토스트와 홍보 띠는 띄워 놓고 잰다
  const hits = (p) => p.evaluate(async () => {
    const { toast } = await import('./src/ui/dom.js'); document.querySelectorAll('.toast').forEach((e) => e.remove()); toast('링크를 복사했어요');
    const promo = document.createElement('button'); promo.id = 'promoBanner'; promo.innerHTML = '<img alt=""><div><div class="t1">구경 오세요</div><div class="t2">서울특별시 골목냥이 기다려요</div></div>'; document.body.append(promo);
    await new Promise((r) => setTimeout(r, 500));
    const R = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; }, a = R('#hello'), out = {};
    const hit = ['#plate', '#tools', '.toast', '#promoBanner', '.pv-banner', '#findCat', '#boxBar', '#roster', '#capture', '#promo', '#share'].filter((s) => { const r = R(s); if (!r || !r.width) return false; out[s] = [Math.round(r.top), Math.round(r.bottom)]; return a.left < r.right && r.left < a.right && a.top < r.bottom && r.top < a.bottom; });
    promo.remove(); return { hit, hello: [Math.round(a.left), Math.round(a.top), Math.round(a.right), Math.round(a.bottom)], out };
  });
  // 좁은 화면 배치: 좌우 16px, 띠(없으면 버튼 줄) 바로 위 8~12px, 고양이 몸과 겹치지 않음
  const layout = async (p, name, under) => {
    const g = await p.evaluate((under) => {
      const a = window.__app, m = a.mascot, V = a.s.camera.position.constructor, W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
      const pts = [0, 0.34].flatMap((y) => [-0.14, 0.14].map((dx) => { const v = new V(m.x + dx * m.scale, y * m.scale, m.z).project(a.s.camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; }));
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), r = document.querySelector('#hello').getBoundingClientRect();
      const tops = under.map((s) => document.querySelector(s)).filter(Boolean).map((e) => e.getBoundingClientRect()).filter((q) => q.height).map((q) => q.top);
      return { left: r.left, right: W - r.right, gap: Math.min(...tops) - r.bottom, hello: [Math.round(r.top), Math.round(r.bottom)], cat: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round), hitCat: r.left < Math.max(...xs) && Math.min(...xs) < r.right && r.top < Math.max(...ys) && Math.min(...ys) < r.bottom };
    }, under);
    console.log('# 배치', name, JSON.stringify(g));
    ok(name + ': 좌우 여백 16px', Math.abs(g.left - 16) < 1 && Math.abs(g.right - 16) < 1, g);
    ok(name + ': 바로 위 8~12px', g.gap >= 8 && g.gap <= 12, g);
    ok(name + ': 고양이를 가리지 않음', !g.hitCat && g.cat[3] > 0 && g.cat[1] < 640, g);
  };
  const BUTTONS = ['#capture', '#promo', '#share', '#roster', '#findCat', '#boxBar'];
  const petOnce = async (p) => { await p.evaluate(() => { const a = window.__app; if (a.selected !== a.mascot) a.select(a.mascot, false); a.interact({ kind: 'pet', part: 'head' }); }); await p.waitForFunction(() => !window.__app.busy && !!document.querySelector('#card .thought'), { timeout: 15000 }); await wait(200); };
  const ask = (p) => p.evaluate(() => (document.querySelector('#card .nameask') || {}).textContent || null);
  try {
    let p = await go({ banner: true });
    let s = await hello(p);
    ok('처음: 쓰다듬기 안내, 버튼 없음', s.kind === 'pet' && s.text === '고양이를 눌러 쓰다듬어 보세요' && !s.btns, s);
    ok('안내는 누르기를 막지 않는다', await p.evaluate(() => getComputedStyle(document.querySelector('#hello')).pointerEvents === 'none'));
    ok('개인정보 띠가 떠 있다', await p.evaluate(() => /알겠어요/.test(document.body.innerText)));
    let h = await hits(p); ok('처음 안내: 겹침 없음', !h.hit.length, h); console.log('# 위치', JSON.stringify(h));
    await p.evaluate(() => document.querySelectorAll('.toast').forEach((e) => e.remove()));
    await p.screenshot({ path: path.join(OUT, 'hello_first.png') });
    await p.evaluate(() => window.__app.select(window.__app.mascot, false)); ok('이름표를 열면 숨음', !(await hello(p)).text);
    await p.evaluate(() => window.__app.select(null)); ok('고르기만 하고 닫으면 다시 뜸', (await hello(p)).kind === 'pet');
    const box = () => p.evaluate(() => { const i = document.querySelector('#boxName'); i.blur(); i.focus(); const o = { vis: getComputedStyle(document.querySelector('#boxBar')).visibility, value: i.value, focus: document.activeElement === i }; i.blur(); return o; });
    await p.evaluate(() => { document.querySelector('#boxBtn').click(); document.querySelector('#boxName').value = '콩이'; });
    await p.evaluate(() => window.__app.select(window.__app.mascot, false));
    let bx = await box(); ok('이름표가 열리면 상자 버튼이 숨고 초점이 안 간다', bx.vis === 'hidden' && !bx.focus, bx);
    await p.evaluate(() => window.__app.select(null));
    bx = await box(); ok('닫으면 상자 버튼이 보이고 입력하던 이름이 남는다', bx.vis === 'visible' && bx.focus && bx.value === '콩이', bx);
    await p.evaluate(() => document.querySelector('#boxCancel').click());
    await petOnce(p);
    ok('첫 교감 뒤 이름 권유', (await ask(p)) === '이름을 지어 줄까요?');
    const covered = await p.evaluate(() => { document.querySelectorAll('.toast').forEach((e) => e.remove()); const e = document.querySelector('#card .nameask'), r = e.getBoundingClientRect();
      return [r.left + 8, r.x + r.width / 2, r.right - 8].flatMap((x) => [r.top + 4, r.y + r.height / 2, r.bottom - 4].map((y) => [x, y])).filter(([x, y]) => document.elementFromPoint(x, y) !== e).map(([x, y]) => { const t = document.elementFromPoint(x, y); return [Math.round(x), Math.round(y), t && (t.id || t.className)]; }); });
    ok('이름 권유 버튼 전체가 가려지지 않는다', !covered.length, covered);
    await p.screenshot({ path: path.join(OUT, 'hello_card.png') });
    await p.click('#card .nameask'); await wait(200); // 띠가 떠 있어도 실제로 눌린다
    ok('권유를 누르면 이름 탭, 초점은 탭 버튼', await p.evaluate(() => !!document.querySelector('#nameDraft') && document.activeElement.textContent === '이름 짓기 · 랭킹' && !document.querySelector('#card .nameask')));
    await p.evaluate(() => { window.__app.cardTab = 'care'; }); await petOnce(p);
    ok('권유는 한 번만', !(await ask(p)));
    await p.evaluate(() => window.__app.select(null)); ok('교감 뒤 안내 끝', !(await hello(p)).text);
    ok('이름표를 닫으면 띠가 다시 위에', await p.evaluate(() => { const e = document.querySelector('.pv-ok'), r = e && e.getBoundingClientRect(); return !!e && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e && !localStorage.getItem('golmok:privacy_seen'); }));
    await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.__app && window.__app.mascot, { timeout: 30000 }); await wait(1500);
    s = await hello(p); ok('새로고침: 안내도 다시 온 줄도 없음', !s.text, s);
    const ms = await p.evaluate(async () => { const { Trips } = await import('./src/sim/trips.js'); Trips.cache.clear(); const t = performance.now(), n = Date.now(); Trips.between(n - 6 * 3600000, n); return performance.now() - t; });
    console.log('# Trips.between 6시간 계산', ms.toFixed(1) + 'ms'); ok('Trips.between 50ms 이하', ms <= 50, ms);
    await p.close();

    p = await go({ ago: 7 * H, banner: true, names: [nameRow('a', '치즈', 'local', 3)] });
    s = await hello(p); ok('다시 옴: 1위 줄과 버튼', s.kind === 'return' && s.text === "지어 주신 이름 '치즈', 지금 1위예요. 모두가 이 이름으로 불러요." && s.btns === '순위 보기,닫기', s);
    h = await hits(p); ok('다시 온 줄: 겹침 없음', !h.hit.length, h); console.log('# 위치', JSON.stringify(h));
    await p.evaluate(() => document.querySelectorAll('.toast').forEach((e) => e.remove()));
    await p.click('.pv-ok'); await wait(200);
    await p.evaluate(() => document.querySelectorAll('.toast').forEach((e) => e.remove()));
    await p.screenshot({ path: path.join(OUT, 'hello_return.png') });
    console.log('# 다시 온 줄 줄 수', await p.evaluate(() => { const e = document.querySelector('#hello span'); return Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)); }));
    await p.click('#hello .hello-rank'); await wait(300);
    ok('순위 보기: 이름 탭, 줄 사라짐', !(await hello(p)).text && await p.evaluate(() => !!document.querySelector('#rankList')));
    await p.close();

    p = await go({ ago: 7 * H, names: [nameRow('b', '나비', 'x', 4), nameRow('a', '치즈', 'local', 2)] });
    s = await hello(p); ok('N위 줄', s.text === "지어 주신 이름 '치즈', 지금 2위예요.", s);
    await p.evaluate(() => window.__app.select(window.__app.mascot, false)); ok('휴대폰: 이름표를 열면 사라짐', !(await hello(p)).text);
    await p.evaluate(() => window.__app.select(null)); ok('닫아도 다시 뜨지 않음', !(await hello(p)).text);
    await p.close();

    // 줄이 떠 있는 동안 순위가 바뀌면 문구도 바뀌고, 자격을 잃으면 지운다
    const vote = (p, rows) => p.evaluate(async (rows) => { const { Names } = await import('./src/state/names.js'); Names.list = rows; Names.emit(); }, rows).then(() => wait(1200));
    const mine = nameRow('a', '치즈', 'local', 3), over = (n) => Array.from({ length: n }, (_, i) => nameRow('o' + i, '나비' + i, 'x', 5));
    for (const [why, lost] of [['10위 밖', [mine, ...over(10)]], ['내려간 이름', [{ ...mine, down: { d1: true, d2: true, d3: true, d4: true } }, ...over(1)]]]) {
      p = await go({ ago: 7 * H, names: [mine] });
      ok(why + ' 전: 1위 줄', (await hello(p)).text.includes('지금 1위예요'), await hello(p));
      await vote(p, [mine, ...over(1)]); s = await hello(p);
      ok('떠 있는 동안 2위: 문구가 바뀜', s.text === "지어 주신 이름 '치즈', 지금 2위예요." && s.btns === '순위 보기,닫기', s);
      await p.evaluate(async () => { const { Names } = await import('./src/state/names.js'); Names.ready = false; Names.list = []; }); await wait(1200);
      ok('다시 읽는 중: 줄 그대로', (await hello(p)).text === s.text, await hello(p));
      await p.evaluate(async () => { (await import('./src/state/names.js')).Names.ready = true; });
      await vote(p, lost); s = await hello(p);
      ok(why + ': 줄이 사라짐', !s.text && !s.btns && !s.kind, s);
      await p.close();
    }

    p = await go({ ago: 7 * H });
    const want = await p.evaluate(async () => { const { lastNews } = await import('./src/core/hello_rules.js'); const { Trips } = await import('./src/sim/trips.js'); const n = Date.now(); return lastNews(Trips.between(n - 6 * 3600000, n), '11', n); });
    s = await hello(p); ok(`소식 줄(${want}), 순위 버튼 없음`, want && s.btns === '닫기' && (want === 'out' ? /^그사이 .+ 인근 지역에 놀러 갔다 왔어요\.$/ : /티격태격했어요\.$/).test(s.text), s);
    console.log('# 소식 줄', s.text);
    await p.click('#hello .close'); await wait(1200); ok('닫기: 사라지고 안 돌아옴', !(await hello(p)).text);
    await p.close();

    p = await go({ ago: 5 * H, names: [nameRow('a', '치즈', 'local', 3)] });
    ok('5시간 전: 아무것도 없음', !(await hello(p)).text); await p.close();

    p = await go({ now: AT_AWAY });
    ok('외출 중: 쓰다듬기 안내 숨음', await p.evaluate(() => !!window.__app.away) && !(await hello(p)).text); await p.close();
    p = await go({ now: AT_AWAY, ago: 7 * H, names: [nameRow('a', '치즈', 'local', 3)] });
    await p.click('#hello .hello-rank'); await wait(200);
    ok('외출 중 순위 보기: 토스트만, 줄 유지', (await hello(p)).kind === 'return' && await p.evaluate(() => [...document.querySelectorAll('.toast')].some((e) => e.textContent === '고양이가 돌아오면 순위를 볼 수 있어요')));
    await p.close();

    p = await go({ blocked: true });
    ok('저장 막힘: 안내는 뜸', (await hello(p)).kind === 'pet');
    await petOnce(p); await p.evaluate(() => window.__app.select(null));
    ok('저장 막힘: 교감 뒤 안내 끝', !(await hello(p)).text); await p.close();

    // 화면 크기를 바꾸면 멈춘 장면(still)이 비므로 배치는 따로 연 쪽에서 잰다
    p = await go({ banner: true });
    let g;
    for (const [w, ht] of [[390, 844], [360, 640]]) {
      await p.setViewport({ width: w, height: ht }); await wait(1500);
      await layout(p, `첫 안내+띠 ${w}x${ht}`, ['.pv-banner']);
      g = await hits(p); ok(`첫 안내 ${w}: 겹침 없음`, !g.hit.length, g);
    }
    await p.close();

    p = await go({ ago: 7 * H, banner: true, names: [nameRow('a', '치즈', 'local', 3)] });
    for (const [w, ht] of [[390, 844], [360, 640]]) {
      await p.setViewport({ width: w, height: ht }); await wait(1500);
      await layout(p, `다시 온 줄+띠 ${w}x${ht}`, ['.pv-banner']);
      await p.click('.pv-ok'); await wait(200);
      await layout(p, `다시 온 줄, 띠 닫음 ${w}x${ht}`, BUTTONS);
      g = await hits(p); ok(`띠 닫은 뒤 ${w}: 겹침 없음`, !g.hit.length, g);
      if (w === 390) { await p.evaluate(async () => { localStorage.removeItem('golmok:privacy_seen'); (await import('./src/ui/privacy.js')).showPrivacyBanner(window.__app); }); }
    }
    await p.close();
    // 넓은 화면(M26-29): 이름표가 열려도 상자 버튼·입력은 이름표를 덮지 않고 왼쪽으로 비켜 남는다
    for (const width of [1100, 721]) {
      p = await go({}, { width, height: 800 });
      await p.evaluate(() => { document.querySelector('#boxBtn').click(); document.querySelector('#boxName').value = '콩이'; document.querySelector('#boxName').focus(); window.__app.select(window.__app.mascot, false); });
      await wait(500);
      const g2 = await p.evaluate(() => { const bar = document.querySelector('#boxBar'), c = document.querySelector('#card').getBoundingClientRect(), r = bar.getBoundingClientRect(), i = document.querySelector('#boxName'), rr = (q) => [q.left, q.top, q.right, q.bottom].map(Math.round);
        return { card: rr(c), bar: rr(r), over: r.left < c.right && c.left < r.right && r.top < c.bottom && c.top < r.bottom, vis: getComputedStyle(bar).visibility, value: i.value, focus: document.activeElement === i }; });
      ok(`넓은 화면 ${width}: 상자 버튼이 이름표를 덮지 않고 화면 안에 남음`, g2.card[2] > g2.card[0] && !g2.over && g2.vis === 'visible' && g2.bar[0] >= 0 && g2.bar[2] > g2.bar[0], g2);
      ok(`넓은 화면 ${width}: 입력하던 상자 이름·초점 유지`, g2.value === '콩이' && g2.focus, g2);
      await p.close();
    }
    ok('콘솔 오류 0', !errs.length, errs);
  } finally { await b.close(); }
  console.log(`hello_ui ${rows.filter(Boolean).length}/${rows.length}`);
  return rows.every(Boolean);
});
