// 공유 시트 화면 시험(M26-26): 휴대폰 기기 공유 버튼이 있을 때·없을 때·취소·실패, 360px 폭 배치
const { launch, open, run, wait } = require('./lib/common');
const rows = []; const ok = (n, c, x = '') => { rows.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); };
// mode: pc(share 가 있어도 터치 기기가 아님)·none(navigator.share 없음)·ok·cancel·fail·failcopy(복사도 막힘). 시각은 2026-06-15 13시로 고정해 시작
const before = (mode) => (p) => p.evaluateOnNewDocument((mode) => {
  const D = Date, off = new D(2026, 5, 15, 13, 0, 0).getTime() - D.now(), now = D.now.bind(D); D.now = () => now() + off;
  window.Date = new Proxy(D, { construct: (T, a) => (a.length ? new T(...a) : new T(D.now())) });
  window.__sent = []; window.__copied = [];
  const def = (k, value) => Object.defineProperty(navigator, k, { configurable: true, value });
  def('share', mode === 'none' ? undefined : async (d) => { window.__sent.push(d); if (mode !== 'ok') throw new DOMException('x', mode === 'cancel' ? 'AbortError' : 'NotAllowedError'); });
  def('clipboard', { writeText: async (t) => { if (mode === 'failcopy') throw new Error('x'); window.__copied.push(t); } });
  if (mode === 'failcopy') document.execCommand = () => false;
}, mode);

run('share_ui', async () => {
  const b = await launch(), errs = [];
  try {
    for (const mode of ['pc', 'none', 'ok', 'cancel', 'fail', 'failcopy']) {
      const p = await open(b, '?still=2&pr=0.3&shells=2&hour=13&nick=secret#11', { width: 360, height: 740, hasTouch: mode !== 'pc', errs, settle: 800, before: before(mode) });
      await p.evaluate(() => document.querySelector('#share').click()); await wait(200);
      const s = await p.evaluate(() => {
        const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
        const sh = document.querySelector('.sharesheet'), bs = [...sh.querySelectorAll('.sharebtn,.sharedevice,.close')];
        const R = bs.map(box), S = box(sh); let hit = 0;
        R.forEach((a, i) => R.forEach((c, j) => { if (i < j && a[0] < c[2] && c[0] < a[2] && a[1] < c[3] && c[1] < a[3]) hit++; }));
        return { hit, out: R.filter((a) => a[0] < S[0] || a[2] > S[2] || a[1] < S[1] || a[3] > S[3]).length, inView: S[0] >= 0 && S[2] <= innerWidth, dev: (sh.querySelector('.sharedevice') || {}).textContent || null, off: [...sh.querySelectorAll('[aria-disabled=true]')].map((e) => e.dataset.ch).join() };
      });
      const hidden = mode === 'none' || mode === 'pc';
      ok(mode === 'pc' ? 'pc: share 가 있어도 안 보임' : `${mode}: 버튼 ${hidden ? '없음' : '있음'}`, s.dev === (hidden ? null : '다른 앱으로 보내기'), s);
      ok(`${mode}: 360px 겹침·넘침 없음, 카카오·인스타 비활성 유지`, !s.hit && !s.out && s.inView && s.off === 'kakao,insta', s);
      if (hidden) { await p.close(); continue; }
      await p.evaluate(() => { document.querySelectorAll('.toast').forEach((e) => e.remove()); document.querySelector('.sharedevice').click(); }); await wait(200);
      const r = await p.evaluate(() => ({ sent: window.__sent, copied: window.__copied, toast: [...document.querySelectorAll('.toast')].map((e) => e.textContent).join('|'), note: document.querySelector('.sharesheet .note').hidden ? '' : document.querySelector('.sharesheet .note').textContent, x: location.origin + location.pathname + '?r=11' }));
      ok(`${mode}: 링크·문구만 보냄(다른 주소 값 없음)`, r.sent.length === 1 && r.sent[0].url === r.x && Object.keys(r.sent[0]).sort().join() === 'text,title,url' && r.sent[0].text.includes('골목냥'), r);
      if (mode === 'ok' || mode === 'cancel') ok(`${mode}: 조용히 끝남`, !r.toast && !r.note && !r.copied.length, r);
      if (mode === 'fail') ok('fail: 링크 복사로 안내', r.copied.join() === r.x && /링크를 복사했어요/.test(r.toast), r);
      if (mode === 'failcopy') ok('failcopy: 링크를 글로 보여 줌', !r.toast && r.note.includes(r.x), r);
      await p.close();
    }
    ok('콘솔 오류 0', !errs.length, errs);
  } finally { await b.close(); }
  console.log(`share_ui ${rows.filter(Boolean).length}/${rows.length}`);
  return rows.every(Boolean);
});
