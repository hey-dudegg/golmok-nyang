// D-132 개인정보 안내 ④ "내 익명 번호 + 번호 복사" 행 시험: 8자리 표시·전체 id 비노출·세션 없음·복사 성공/실패·360 폭 넘침.
// 사용: node tests/privacy_anon_ui.js   (앱 코드는 고치지 않고, 같은 모듈 인스턴스의 Caps.uid 를 page.evaluate 로 바꾼 뒤 안내를 다시 연다)
const { launch, open, run, wait, BASE_URL } = require('./lib/common');

const FULL = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const SHORT = '1a2b3c4d';

run('privacy_anon_ui (익명 번호 행)', async () => {
  const b = await launch();
  const errs = [];
  const res = [];
  const t = (name, ok, info = '') => { res.push(ok); console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
  const origin = new URL(BASE_URL).origin;
  await b.defaultBrowserContext().overridePermissions(origin, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  const p = await open(b, '?still=30&pr=0.3&shells=2#11', { errs, settle: 1500, width: 360, height: 800 });
  const setUid = (v) => p.evaluate(async (u) => { const m = await import('/prototype/src/adapters/caps.js'); m.Caps.uid = u; return m.Caps.uid === u; }, v);
  const openPv = async () => { await p.evaluate(() => window.__app.openPrivacy()); await p.waitForSelector('#pvAnon', { timeout: 5000 }); await wait(150); };
  const closePv = async () => { await p.evaluate(() => document.querySelector('.pv-close').click()); await wait(200); };
  const num = () => p.$eval('#pvAnon', (e) => e.textContent);

  // 1) uid 있음
  t('Caps.uid 를 바꿀 수 있다(같은 모듈)', await setUid(FULL));
  await openPv();
  const shown = await num();
  t('번호 행이 있고 8자리다', shown === SHORT, JSON.stringify(shown));
  t('전체 uid·뒤쪽 조각이 DOM 에 없다', await p.evaluate((f) => { const h = document.body.innerHTML; return !h.includes(f) && !h.includes('5e6f') && !h.includes('0e1f2a3b4c5d'); }, FULL));
  t('버튼이 활성이다', await p.$eval('.pv-copy', (e) => !e.disabled));
  t('번호 칸 user-select:all', await p.$eval('#pvAnon', (e) => getComputedStyle(e).userSelect === 'all'));

  // 3) 복사 성공(실제 클릭: 클립보드는 페이지가 포커스를 가져야 쓸 수 있다)
  await p.bringToFront();
  await p.click('.pv-copy');
  await wait(400);
  const clip = await p.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e.message));
  t('복사: 클립보드 = 8자리', clip === SHORT, JSON.stringify(clip));
  const cm = await p.$eval('.pv-anon-msg', (e) => e.textContent); t('복사: 안내 "복사했어요"', cm === '복사했어요', cm);

  // 4) 360 폭 넘침
  const ov = await p.evaluate(() => { const r = document.querySelector('.pv-anon'); const s = document.querySelector('.pvsheet'); return [r.scrollWidth, r.clientWidth, s.scrollWidth, s.clientWidth, innerWidth]; });
  t('360 폭: 번호 행 가로 넘침 없음', ov[0] <= ov[1] && ov[2] <= ov[3], JSON.stringify(ov));
  await closePv();

  // 3b) 복사 실패(클립보드 쓰기를 거부하도록 바꿈)
  await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } }); });
  await openPv();
  await p.evaluate(() => document.querySelector('.pv-copy').click());
  await wait(400);
  const f = await p.evaluate(() => ({ msg: document.querySelector('.pv-anon-msg').textContent, sel: String(getSelection()) }));
  t('복사 실패: 안내 문구', /복사가 안 돼요/.test(f.msg), f.msg);
  t('복사 실패: 선택 영역 = 8자리', f.sel === SHORT, JSON.stringify(f.sel));
  await closePv();

  // 2) uid 없음
  await setUid(null);
  await openPv();
  t('세션 없음: "연결되면 표시돼요"', (await num()) === '연결되면 표시돼요');
  t('세션 없음: 버튼 disabled', await p.$eval('.pv-copy', (e) => e.disabled));
  const ov2 = await p.evaluate(() => { const r = document.querySelector('.pv-anon'); return [r.scrollWidth, r.clientWidth]; });
  t('세션 없음 360 폭 넘침 없음', ov2[0] <= ov2[1], JSON.stringify(ov2));
  // 이상한 uid 는 빈 값 처리
  await closePv(); await setUid('zz'); await openPv();
  t('이상한 uid(짧음): 없음 처리', (await num()) === '연결되면 표시돼요');

  t('콘솔·페이지 오류 없음', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
  return res.every(Boolean);
});
