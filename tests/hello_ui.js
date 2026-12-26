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
  // #hello 가 다른 것과 겹치는 목록. 토스트와 홍보 안내 줄(버튼 포함)은 띄워 놓고 잰다
  const hits = (p) => p.evaluate(async () => {
    const { toast } = await import('./src/ui/dom.js'); document.querySelectorAll('.toast').forEach((e) => e.remove()); toast('링크를 복사했어요');
    const { notify } = await import('./src/ui/notice.js');
    notify({ text: '골목냥 구경 오세요! · 서울특별시', kind: 'news', action: { label: '가 보기', run() {} } });
    await new Promise((r) => setTimeout(r, 1800)); // 안내 줄 간격 1.2초 뒤에 둘째 줄이 나온다
    const R = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; }, a = R('#hello'), out = {};
    const hit = ['#plate', '#tools', '.toast', '.toast ~ .toast', '.pv-banner', '#findCat', '#roster', '#capture', '#promo', '#share'].filter((s) => { const r = R(s); if (!r || !r.width) return false; out[s] = [Math.round(r.top), Math.round(r.bottom)]; return a.left < r.right && r.left < a.right && a.top < r.bottom && r.top < a.bottom; });
    if (document.querySelectorAll('#notices .toast').length < 2) hit.push('안내 줄 2개가 안 나옴');
    return { hit, hello: [Math.round(a.left), Math.round(a.top), Math.round(a.right), Math.round(a.bottom)], out };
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
  const BUTTONS = ['#capture', '#promo', '#share', '#roster', '#findCat'];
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
    // 상자 줄은 이름판 안(M26-32): 이름표를 열어도 자리가 그대로이고 눌린다. 이름 입력은 시트
    const row = () => p.evaluate(() => { const e = document.querySelector('#plate #boxRow'), b = document.querySelector('#boxBtn'), r = e.getBoundingClientRect(), q = b.getBoundingClientRect();
      return { at: [r.left, r.top, r.width, r.height].map(Math.round), h: q.height, top: document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)?.closest('#boxBtn') === b }; });
    const r0 = await row();
    await p.evaluate(() => window.__app.select(window.__app.mascot, false)); await wait(300);
    const r1 = await row(); ok('이름표를 열어도 상자 줄 자리가 그대로이고 눌린다', String(r1.at) === String(r0.at) && r1.top && r1.h >= 40, { r0, r1 });
    await p.click('#boxBtn');
    ok('누르면 이름 입력 시트, 초점은 입력칸', await p.evaluate(() => !!document.querySelector('.scrim .boxsheet #boxName') && document.activeElement.id === 'boxName'));
    await p.click('#boxCancel');
    ok('취소하면 시트가 닫히고 다시 누를 수 있다', await p.evaluate(() => !document.querySelector('.scrim') && !document.querySelector('#boxBtn').disabled));
    await p.click('#boxBtn'); await p.keyboard.press('Escape');
    ok('Esc 로 닫아도 취소', await p.evaluate(() => !document.querySelector('.scrim') && document.querySelector('#boxRow').dataset.phase === 'empty'));
    await p.evaluate(() => window.__app.select(null));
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
    // 넓은 화면: 상자 줄은 이름판에 있어 이름표와 겹치지 않고, 첫 안내는 이름판을 비킨다
    for (const width of [1100, 721]) {
      p = await go({ ago: 7 * H, names: [nameRow('a', '치즈', 'local', 3)] }, { width, height: 800 }); // PC 의 안내는 다시 온 한 줄뿐이다
      const shown = () => p.waitForFunction(() => document.querySelector('#hello').offsetHeight > 0, { timeout: 30000 });
      await shown(); const g3 = await hits(p); ok(`넓은 화면 ${width}: 이름판·안내 줄·첫 안내 겹침 없음`, !g3.hit.length, g3);
      await p.evaluate(() => window.__app.select(window.__app.mascot, false)); await wait(500);
      const g2 = await p.evaluate(() => { const c = document.querySelector('#card').getBoundingClientRect(), r = document.querySelector('#plate').getBoundingClientRect(), rr = (q) => [q.left, q.top, q.right, q.bottom].map(Math.round);
        return { card: rr(c), plate: rr(r), over: r.left < c.right && c.left < r.right && r.top < c.bottom && c.top < r.bottom }; });
      ok(`넓은 화면 ${width}: 이름판(상자 줄)이 이름표와 겹치지 않음`, g2.card[2] > g2.card[0] && !g2.over && g2.plate[0] >= 0, g2);
      await p.close();
    }

    // 놓기·신고·연결 끊김(360폭, 모의 모드): 이름판 안 한 줄, 긴 이름은 말줄임하고 [신고]는 보인다
    p = await go({});
    const line = () => p.evaluate(() => { const q = (s) => document.querySelector(s), R = (s) => q(s).getBoundingClientRect(), rep = R('#boxRep'), plate = R('#plate'), l = q('#boxBtn .bx-name'), of = R('#boxBtn .bx-of');
      const hit = rep.width && document.elementFromPoint(rep.x + rep.width / 2, rep.y + rep.height / 2) === q('#boxRep');
      return { phase: q('#boxRow').dataset.phase, text: q('#boxBtn').textContent, disabled: q('#boxBtn').disabled, rep: !q('#boxRep').hidden && !!hit, repH: rep.height, cut: l.scrollWidth > l.clientWidth, ofW: of.width > 20 && of.right <= R('#boxBtn .bx-remain').left + 0.5,
        plateR: Math.round(plate.right), plateB: Math.round(plate.bottom), toolsL: Math.round(R('#tools').left), inside: R('#boxRow').right <= plate.right + 0.5, remainW: R('#boxBtn .bx-remain').right <= R('#boxRow').right + 0.5 }; });
    const empty = await line();
    ok('360: 빈 상자 버튼, 이름판이 도구 줄을 덮지 않음', empty.phase === 'empty' && empty.text === '상자 놓아 주기' && !empty.disabled && !empty.rep && empty.plateR <= empty.toolsL, empty);
    await p.click('#boxBtn'); await p.type('#boxName', '콩이'); await p.click('#boxGo');
    await p.waitForFunction(() => document.querySelector('#boxRow').dataset.phase === 'mine', { timeout: 10000 });
    const own = await line();
    ok('놓기: 시트 닫힘, 내 상자 한 줄(신고 없음)', /^콩이님?의 상자 · .*남음$/.test(own.text) && !own.rep && await p.evaluate(() => !document.querySelector('.scrim')), own);
    await p.evaluate(async () => { const { Box } = await import('./src/state/box.js'); const t = Box.now(); Box.set({ code: Box.region, id: 'x1', placed: t, until: t + 42 * 60000, seed: 1, name: '아주아주긴이름의이웃', mine: false }, 'recv'); });
    await wait(1800);
    const other = await line();
    ok('긴 이름: 이름만 말줄임, 의 상자·남은 시간·[신고] 보임, 40px', other.phase === 'other' && other.cut && other.rep && other.repH >= 40 && other.inside && other.remainW && other.ofW && other.plateR <= other.toolsL, other);
    const g4 = await p.evaluate(() => { const R = (e) => e.getBoundingClientRect(), meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const all = ['#plate', '#tools', '#hello'].map((s) => document.querySelector(s)).filter((e) => R(e).height).map((e) => [e.id, R(e)]).concat([...document.querySelectorAll('#notices .toast')].map((e, i) => ['toast' + i, R(e)]));
      return { n: document.querySelectorAll('#notices .toast').length, hit: all.flatMap(([a, r], i) => all.slice(i + 1).filter(([, q]) => meet(r, q)).map(([b]) => a + '/' + b)) }; });
    ok('360 상자 있음: 이름판·도구 줄·안내 줄·첫 안내 겹침 없음', g4.n >= 2 && !g4.hit.length, g4);
    ok('안내 줄은 커진 이름판 아래', await p.evaluate(() => document.querySelector('#notices').getBoundingClientRect().top >= document.querySelector('#plate').getBoundingClientRect().bottom + 7));
    await p.screenshot({ path: path.join(OUT, 'hello_box.png') });
    await p.evaluate(() => { window.confirm = () => true; }); await p.click('#boxRep'); await wait(500);
    const rep = await line(); ok('신고: 버튼 사라지고 상자 줄은 남음', !rep.rep && /상자 · /.test(rep.text), rep);
    await p.evaluate(async () => { const { Box } = await import('./src/state/box.js'); Box.set({ ...Box.box, name: null }, 'recv'); });
    ok('숨김 이름은 이웃', /^이웃님?의 상자/.test((await line()).text), await line());
    await p.evaluate(async () => { const { Box } = await import('./src/state/box.js'); Box.live = () => false; Box.set(null, 'sync'); });
    const off = await line(); ok('연결 끊김: 누를 수 없는 버튼', off.phase === 'offline' && off.text === '상자 놓아 주기' && off.disabled && !off.rep, off);
    await p.close();
    ok('콘솔 오류 0', !errs.length, errs);
  } finally { await b.close(); }
  console.log(`hello_ui ${rows.filter(Boolean).length}/${rows.length}`);
  return rows.every(Boolean);
});
