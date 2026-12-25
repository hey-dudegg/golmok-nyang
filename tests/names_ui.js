// M2-6a 화면 시험(모의 모드): 이름 짓기 안내 팝업 1회·입력칸 아래 안내문, 익명 제안·투표(가입 시트 없이), 게시판 글쓰기 '준비 중' 표시.
// 사용: node tests/names_ui.js   (스크린샷: tests/out/names_*.png)
const fs = require('fs');
const path = require('path');
const { launch, open, run, wait, OUT } = require('./lib/common');

run('names_ui (익명 이름 짓기·게시판 준비 중)', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await launch();
  const errs = [];
  const res = [];
  const t = (name, ok, info = '') => { res.push(ok); console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
  const p = await open(b, '?still=30&pr=0.3&shells=2#11', { errs, settle: 2500, width: 390, height: 800 });
  const has = (sel) => p.evaluate((s) => !!document.querySelector(s), sel);
  const openNames = () => p.evaluate(() => { const a = window.__app; a.cardTab = 'names'; a.select(a.agents[0], false); return !!a.selected; });
  t('고양이를 골라 이름 탭을 열 수 있다', await openNames());
  await p.waitForSelector('#nameDraft', { timeout: 8000 }).catch(() => {});
  await wait(400);
  t('처음 열면 안내 팝업이 한 번 뜬다', await has('#namesNoticePop'));
  t('localStorage gn_names_notice = 1', await p.evaluate(() => localStorage.getItem('gn_names_notice') === '1'));
  t('입력칸 아래 안내문이 보인다', await p.evaluate(() => { const e = document.querySelector('#namesAnonNote'); return !!e && !e.hidden && e.textContent.includes('지금은 로그인 없이 할 수 있어요'); }));
  await p.screenshot({ path: path.join(OUT, 'names_popup.png') });
  await p.evaluate(() => document.querySelector('#namesNoticePop').closest('.scrim').querySelector('button').click());
  await openNames(); // 다시 그려도 팝업은 다시 안 뜬다
  await wait(400);
  t('다시 열어도 팝업은 다시 안 뜬다, 안내문은 남는다', !(await has('#namesNoticePop')) && await has('#namesAnonNote'));
  // 가입 시트 없이 제안
  // 만 14세 확인(D-139): 체크 없이 제안하면 안내만 나오고 목록에 안 생긴다
  await p.evaluate(() => { const i = document.querySelector('#nameDraft'); i.value = '시험냥'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.names form').requestSubmit(); });
  await wait(400);
  t('만 14세 확인 없이는 제안되지 않고 안내가 나온다', await p.evaluate(() => /14세/.test(document.querySelector('#nameErr').textContent) && !/시험냥/.test(document.querySelector('#rankList').textContent) && document.querySelector('label[for=nameAge14]') !== null));
  await p.evaluate(() => document.querySelector('#nameAge14').click());
  await p.evaluate(() => { const i = document.querySelector('#nameDraft'); i.value = '시험냥'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.names form').requestSubmit(); });
  await wait(600);
  t('익명도 가입 시트 없이 이름을 제안한다', !(await has('#nick')) && await p.evaluate(() => /시험냥/.test(document.querySelector('#rankList').textContent)));
  // 게시판: 준비 중
  await p.evaluate(() => window.__app.openBoard());
  await wait(500);
  t('게시판에 준비 중 안내가 있다', await p.evaluate(() => { const e = document.querySelector('#boardLockNote'); return !!e && e.textContent.includes('준비 중'); }));
  await p.screenshot({ path: path.join(OUT, 'names_board.png') });
  // 게시판 입구 숨김(D-143, M26-23): 글쓰기 스위치가 꺼져 있으면 버튼이 숨고, 켜지면 다시 보인다. 어드민은 계속 본다
  const entry = () => p.evaluate(() => { const b = document.querySelector('#btnBoard'); return { hidden: b.hidden, shown: b.getBoundingClientRect().width > 0 }; });
  await p.evaluate(() => { document.querySelector('#board .close').click(); });
  await wait(2300);
  let en = await entry(); t('글쓰기가 꺼져 있으면 게시판 버튼이 숨는다', en.hidden && !en.shown);
  await p.evaluate(async () => { (await import('./src/adapters/caps.js')).Caps.features.board_write = true; });
  await wait(2300); en = await entry(); t('스위치가 늦게 켜져도 버튼이 다시 보인다', !en.hidden && en.shown);
  await p.evaluate(async () => { (await import('./src/adapters/caps.js')).Caps.features.board_write = false; (await import('./src/state/gate.js')).Admin.active = true; });
  await wait(2300); en = await entry(); t('어드민은 꺼져 있어도 버튼이 보인다', !en.hidden && en.shown);
  await p.evaluate(async () => { (await import('./src/state/gate.js')).Admin.active = false; (await import('./src/adapters/caps.js')).Caps.features.board_write = true; });
  // 갱신해도 스크롤 위치와 입력 중 댓글이 그대로이고, 같은 내용이면 다시 그리지 않는다 (M26-23 중2)
  const keep = await p.evaluate(async () => {
    const { Board } = await import('./src/state/board.js'); const { renderBoard } = await import('./src/ui/board.js'); const app = window.__app;
    const mk = (i, likes) => ({ id: 'p' + i, nick: '이웃' + i, text: '글 ' + i + ' '.padEnd(80, '가'), createdAt: Date.now() - i * 1000, likes: likes ? { x: true } : {}, comments: {}, uid: 'zz', dong: null, cat: null });
    app.boardOpen = true; app.boardTab = 'all'; renderBoard(app); Board.posts = Array.from({ length: 14 }, (_, i) => mk(i, false)); app.openComments = 'p2'; renderBoard(app);
    const feed = () => document.querySelector('#board .feed'), inp = () => document.querySelector('#board .say input');
    feed().scrollTop = 300; inp().value = '쓰는 중'; inp().focus();
    const f0 = feed(); renderBoard(app); const same = feed() === f0; // 같은 내용: 그대로
    Board.posts = Board.posts.map((x, i) => (i === 5 ? mk(5, true) : x)); renderBoard(app); // 좋아요 하나 바뀜
    return { same, redrawn: feed() !== f0, top: feed().scrollTop, val: inp().value, focus: document.activeElement === inp() };
  });
  t('같은 내용이면 다시 그리지 않는다', keep.same);
  t('좋아요로 다시 그려도 스크롤 위치·입력 중 댓글·초점이 유지된다', keep.redrawn && keep.top === 300 && keep.val === '쓰는 중' && keep.focus, JSON.stringify(keep));
  // 댓글 전송: 다시 그려진 입력칸에 보낸 글이 되살아나지 않는다(중복 방지), 실패하면 되돌린다 (M26-23)
  const say = await p.evaluate(async () => {
    const { Board } = await import('./src/state/board.js'); const { Admin } = await import('./src/state/gate.js'); const real = Board.comment;
    const inp = () => document.querySelector('#board .say input'), sleep = () => new Promise((r) => setTimeout(r, 60));
    const send = () => document.querySelector('#board .say').requestSubmit();
    let calls = 0, done;
    Board.comment = (post, text) => new Promise((res, rej) => {
      const n = ++calls; done = (ok) => (ok ? res() : rej(new Error('x')));
      if (text === '보낸 글') { Board.posts = Board.posts.map((x) => (x.id === post.id ? { ...x, comments: { ...x.comments, ['c' + n]: { nick: '나', text, at: Date.now() } } } : x)); Board.emit(); res(); } // 성공: 응답 전에 다시 그린다
    });
    Admin.active = true; const out = {};
    try {
      inp().value = '보낸 글'; send(); await sleep();
      out.after = inp().value; send(); await sleep(); out.count = document.querySelectorAll('#board .cmts .c').length;
      calls = 0; inp().value = '실패할 글'; send(); inp().value = '실패할 글'; send(); out.dup = calls; inp().value = '';
      done(false); await sleep(); out.restored = inp().value;
      send(); inp().value = '새로 쓰는 글'; done(false); await sleep(); out.kept = inp().value;
    } finally { Board.comment = real; Admin.active = false; }
    return out;
  });
  t('댓글 전송 뒤 입력칸이 비고 댓글이 1개다', say.after === '' && say.count === 1, JSON.stringify(say));
  t('전송 중 연타는 한 번만 보낸다', say.dup === 1, JSON.stringify(say));
  t('전송 실패면 글을 되돌리고, 그 사이 새로 쓴 글은 덮어쓰지 않는다', say.restored === '실패할 글' && say.kept === '새로 쓰는 글', JSON.stringify(say));
  t('콘솔 오류 없음', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
  return res.every(Boolean);
});
