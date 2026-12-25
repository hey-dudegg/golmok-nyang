// 지역 이동 정리 시험 (M26-22): 옛 지역의 선물 상자 제거 타이머·콜백이 새 지역의 선물 상자를 지우지 않는다. 서버 필요.
// 사용: BASE_URL=http://127.0.0.1:<포트>/prototype/ node tests/region_switch.js
const { launch, open, run, waitGift: waitPlaced } = require('./lib/common');
run('region_switch (지역 이동 정리·goDong 격리)', async () => {
  const b = await launch(), errs = [], out = []; const ok = (n, c, d = '') => out.push([n, !!c, d]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const p = await open(b, '?admin&props=1&still=2&pr=0.3&shells=2&hour=13#11', { width: 390, height: 800, errs, settle: 1500 });
    const put = (code, id) => p.evaluate(([code, id]) => { const X = window.__props, n = X.Box.now(); X.Box.set({ code, id, placed: n - 1000, until: n + 3600000, seed: 7, name: null, mine: false }, 'recv'); }, [code, id]);
    const gift = () => p.evaluate(() => { const app = window.__app, X = window.__props, q = X.PROPS.layout.find((o) => o.id === 'gift0' && !o.gone); return { code: app.dong.c, has: !!q, boxId: q && q.boxId, obs: app.s.obstacles.some((o) => o.id === 'gift0'), grp: !!app.s.env.children.find((c) => c.userData.propId === 'gift0'), pend: (app._propsPend || []).length, timer: !!app._propsTimer, giftT: !!app._giftT }; });
    const waitGift = async () => { await waitPlaced(p); return await gift(); }; // 조건 대기(M26-29, lib/common). 시간 초과면 아래 '등장' 항목이 마지막 상태(has·grp·giftT)를 출력한다
    await put('11', 'old1'); const g0 = await waitGift(); ok('0 서울 선물 상자 등장', g0.has && g0.grp && g0.obs, JSON.stringify(g0));
    // 지우는 중에 지역을 옮긴다. goDong 을 한 번만 감싸, 직전에 상자를 바꿔 옛 제거 타이머·놓기 재시도 타이머를 둘 다 켜고 goDong 이 그 둘을 끊었는지 본다.
    // 새 상자를 놓은 뒤의 _giftT 는 보지 않는다: 새 지역 고양이가 상자 자리에 서 있으면 새 지역이 정상으로 켜는 재시도(최대 4초)다.
    const sw = await p.evaluate(() => new Promise((res) => {
      const app = window.__app, X = window.__props, r = {};
      const box = (code, id) => { const n = X.Box.now(); X.Box.set({ code, id, placed: n - 1000, until: n + 3600000, seed: 7, name: null, mine: false }, 'recv'); };
      app.goDong = function (...args) {
        delete app.goDong; box('11', 'old2');
        const old = { rm: app._propsTimer, gift: app._giftT }, cut = new Set(), CT = window.clearTimeout, CI = window.clearInterval;
        r.mid = { code: app.dong.c, pend: (app._propsPend || []).length, rm: !!old.rm, gift: !!old.gift };
        window.clearTimeout = (id) => { cut.add(id); CT.call(window, id); }; window.clearInterval = (id) => { cut.add(id); CI.call(window, id); };
        try { app.goDong(...args); } finally { window.clearTimeout = CT; window.clearInterval = CI; }
        r.after = { code: app.dong.c, pend: (app._propsPend || []).length, rmCut: cut.has(old.rm), giftCut: cut.has(old.gift), rm: !!app._propsTimer, gift: !!app._giftT };
        setTimeout(() => { box('26', 'new1'); res(r); }, 2); // 옛 타이머(100ms)가 돌기 전에 새 상자를 놓는다 (정리가 없으면 옛 콜백이 새 상자를 지운다)
      };
      location.hash = '#26';
    }));
    const m = sw.mid, r0 = sw.after;
    ok('1 이동 직전 옛 목록·타이머 둘 다 켜짐', m.code === '11' && m.pend === 1 && m.rm && m.gift, JSON.stringify(m));
    ok('2 이동 직후 옛 목록·타이머 정리', r0.code === '26' && r0.pend === 0 && r0.rmCut && r0.giftCut && !r0.rm && !r0.gift, JSON.stringify(r0));
    const g1 = await waitGift(); ok('3 부산 선물 상자 등장', g1.has && g1.grp && g1.obs && g1.code === '26', JSON.stringify(g1));
    await sleep(1500);
    const g2 = await gift(); ok('4 1.5초 뒤에도 새 상자가 남음(옛 콜백이 안 지움)', g2.has && g2.grp && g2.obs && g2.boxId === g1.boxId, JSON.stringify(g2));
    // goDong 격리: BoxUi.setRegion 이 던져도 장면은 새 지역으로 바뀐다 (Live.app 이 켜져 있을 때만 해당)
    await p.evaluate(() => { location.hash = '#11'; });
    await p.waitForFunction(() => window.__app.dong.c === '11', { timeout: 20000 });
    ok('5 되돌아오기', true);
    // 6) goDong 격리: Live.setRegion 이 던져도 장면(지역 이름·게임 지역)은 새 지역으로 바뀐다
    const iso = await p.evaluate(async () => {
      const L = window.__live, app = window.__app, orig = L.setRegion, hadApp = !!L.app; L.setRegion = () => { throw new Error('boom'); };
      location.hash = '#26'; for (let i = 0; i < 100 && app.dong.c !== '26'; i++) await new Promise((r) => setTimeout(r, 100));
      L.setRegion = orig; return { hadApp, code: app.dong.c, name: document.querySelector('#pDong').textContent, cats: app.cats.length && app.cats[0].dong };
    });
    ok('6 Live.setRegion 이 던져도 새 지역으로 바뀜', iso.hadApp && iso.code === '26' && iso.cats === '26', JSON.stringify(iso));
  } finally { await b.close(); }
  ok('페이지 오류 없음', errs.length === 0, errs.slice(0, 2).join(' | '));
  for (const [n, c, d] of out) console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + d));
  return out.every((o) => o[1]);
});
