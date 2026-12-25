// 시험 공통 설정. 개인 경로·계정 값은 두지 않는다. 환경 변수로 바꾼다 (tests/README.md).
//   BASE_URL     시험할 페이지 주소 (기본 http://localhost:8000/prototype/)
//   CHROME_PATH  Chrome/Chromium 실행 파일 (없으면 흔한 설치 위치를 찾아 본다)
//   TEST_SLOW    느린 환경 배수 (기본 1). 대기 시간과 시험 제한 시간에 곱한다
//   TEST_TIMEOUT 시험 하나의 제한 시간(ms, 기본 200000 x TEST_SLOW)
//   HEADLESS     0이면 창을 띄운다
const fs = require('fs');
const path = require('path');

let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch (e) {
  console.log('puppeteer-core가 없습니다. 저장소 루트에서 "npm install"을 먼저 실행하세요.'); process.exit(2);
}

const SLOW = Math.max(0.2, +process.env.TEST_SLOW || 1);
const BASE_URL = (process.env.BASE_URL || 'http://localhost:8000/prototype/').replace(/[?#].*$/, '');
const TIMEOUT = +process.env.TEST_TIMEOUT || 200000 * SLOW;
const OUT = path.join(__dirname, '..', 'out');
const BASELINE = path.join(__dirname, '..', 'baseline');

const wait = (ms) => new Promise((r) => setTimeout(r, ms * SLOW));
// 페이지 주소: url('?admin&pr=0.4#11') -> BASE_URL + 그 뒤
const url = (rest = '') => BASE_URL + rest;

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const pf = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const cands = [
    ...pf.map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    ...pf.map((d) => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ];
  const hit = cands.find((p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
  if (!hit) { console.log('Chrome을 찾지 못했습니다. CHROME_PATH 환경 변수에 실행 파일 경로를 넣어 주세요.'); process.exit(2); }
  return hit;
}

// 시험이 close 를 못 한 채 끝나도 브라우저를 남기지 않는다 (M8-4)
const opened = new Set();
process.on('exit', () => { for (const b of opened) { try { b.process() && b.process().kill('SIGKILL'); } catch (e) { /* 무시 */ } } });
async function launch() {
  const b = await puppeteer.launch({
    executablePath: chromePath(),
    headless: process.env.HEADLESS === '0' ? false : 'new',
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    protocolTimeout: 180000 * SLOW,
  });
  opened.add(b); b.on('disconnected', () => opened.delete(b));
  return b;
}

// 콘솔 오류·페이지 오류 모으기. 404(파비콘 등)는 뺀다.
function collectErrors(page, errs, tag = '') {
  page.on('pageerror', (e) => errs.push(tag + 'PE ' + String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(tag + 'CE ' + m.text().slice(0, 200)); });
  // 같은 서버의 파일(style.css, data/*.json 등)을 못 받으면 오류로 센다. 바깥 CDN·글꼴은 망 상태에 따라 달라 빼 둔다.
  const origin = new URL(BASE_URL).origin;
  page.on('requestfailed', (r) => { if (r.url().startsWith(origin) && !/favicon/.test(r.url())) errs.push(tag + 'RF ' + r.url().slice(-80) + ' ' + ((r.failure() && r.failure().errorText) || '')); });
  return errs;
}

// before(page): 주소를 열기 전에 할 일(대화상자 처리, evaluateOnNewDocument 등)
async function open(browser, rest, { width = 1100, height = 800, hasTouch = false, errs, settle = 3000, before } = {}) {
  const p = await browser.newPage();
  await p.setViewport({ width, height, hasTouch });
  if (errs) collectErrors(p, errs);
  await p.evaluateOnNewDocument(() => { try { localStorage.setItem('golmok_nobanner', '1'); } catch (e) {} }); // 첫 방문 알림줄이 화면을 가리지 않게(M1-4)
  if (before) await before(p);
  // 첫 화면은 CDN(three.js)·경계 자료를 받느라 가끔 60초 넘게 걸리거나 멈춘다. 한 번만 다시 열어 본다(합격 기준과 무관한 로딩 대기).
  const pending = new Set(); // 응답이 안 온 요청(원인 파악용: 재시도 때 알려 준다)
  p.on('request', (r) => pending.add(r.url()));
  p.on('requestfinished', (r) => pending.delete(r.url()));
  p.on('requestfailed', (r) => pending.delete(r.url()));
  const msgs = [];
  p.on('response', (r) => { if (r.status() >= 400) msgs.push(r.status() + ' ' + r.url().slice(-60)); });
  p.on('requestfailed', (r) => msgs.push('FAILED ' + r.url().slice(-60)));
  p.on('console', (m) => msgs.push(m.type() + ': ' + m.text().slice(0, 150)));
  p.on('pageerror', (e) => msgs.push('PE ' + String(e).slice(0, 150)));
  for (let tryN = 0; ; tryN++) {
    try {
      await p.goto(url(rest), { waitUntil: 'load', timeout: 60000 * SLOW });
      // 앱이 뜨거나, 로더가 "불러오지 못했어요" 안내(role=alert)를 띄우면 바로 끝낸다(안내면 아래서 재시도)
      await p.waitForFunction(() => (window.__app && window.__app.mascot) || document.querySelector('#loading[role=alert]'), { timeout: 60000 * SLOW });
      if (await p.evaluate(() => !(window.__app && window.__app.mascot))) throw new Error('LOADER_ALERT');
      break;
    } catch (e) {
      if (tryN >= 3 || !/Timeout|net::ERR|LOADER_ALERT/i.test(String(e))) throw e;
      const st = await p.evaluate(() => { const l = document.getElementById('loading'); return { loading: l ? l.textContent.slice(0, 40) : null, app: !!window.__app }; }).catch(() => null);
      console.log(`open: 첫 화면 못 받음(${String(e).slice(0, 70)}), 다시 연다 ${tryN + 1}/3 상태 ${JSON.stringify(st)} 응답 없는 요청 ${[...pending].map((u) => u.slice(-50)).join(',') || '없음'} 콘솔 ${JSON.stringify(msgs.slice(-3))}`);
      pending.clear(); msgs.length = 0;
      await new Promise((r) => setTimeout(r, 2000 * SLOW));
    }
  }
  if (settle) await wait(settle);
  return p;
}

// 시험 하나를 제한 시간 안에서 실행하고 종료 코드를 정한다. fn이 true를 돌려주면 통과.
function run(name, fn) {
  const t0 = Date.now();
  const guard = setTimeout(() => { console.log(`RESULT FAIL ${name}: 제한 시간 ${Math.round(TIMEOUT / 1000)}초 초과`); process.exit(1); }, TIMEOUT);
  console.log(`# ${name}  BASE_URL=${BASE_URL}  TEST_SLOW=${SLOW}`);
  Promise.resolve().then(fn).then((ok) => {
    clearTimeout(guard);
    console.log(`RESULT ${ok ? 'PASS' : 'FAIL'} ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    process.exit(ok ? 0 : 1);
  }, (e) => { clearTimeout(guard); console.log(`RESULT FAIL ${name}: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`); process.exit(1); });
}

// 누수 측정 전 마스코트를 화면 가운데에 세운다(M26-3b): renderer.info.memory.geometries 는 처음 그려질 때 세므로
// 화면 가장자리를 걷다 들어오면 누수 없이도 +8 까지 오른다. 마스코트 x 를 돌려준다.
// 측정 중 놀러온 고양이(손님 모델 지오메트리 +5, 끝나면 dispose)가 오면 일시적으로 오르므로(M26-3d) 방문·외출 일정도
// 1시간 멈춘다(어드민 returnNow 와 같은 forced 'none'). goDong(propsSet)이 resetVisit 로 풀므로 다시 지은 뒤 다시 부른다.
function pinMascot(p, x = 0, z = 0.3) {
  return p.evaluate(([x, z]) => { const app = window.__app, a = app.mascot; if (app.enc) app.abortEnc(); if (app.away) app.returnNow();
    app.forced = { type: 'none', trip: { t1: Date.now() + 3600000 } };
    a.steps = []; a.step = null; a.move = null; a.arrived = true; a.manual = true; a.pm = null; a.x = x; a.z = z; return a.x; }, [x, z]);
}

// 선물 상자(gift0)가 놓이거나(want=true) 치워질 때까지 기다린다. 고양이가 상자 자리에 서 있으면 앱이 최대 4초 다시 시도해(props_app giftTry)
// 느린 환경에서는 더 걸리므로 횟수가 아니라 조건을 기다린다(M26-29).
// 상자가 있는데 다시 시도 타이머(_giftT)가 없으면 앱이 놓기를 끝낸 것이라 바로 돌아온다. 30초는 멈춤 방지용. 마지막 상태(있음 여부)를 돌려준다.
async function waitGift(p, want = true) {
  const has = () => !!window.__props.PROPS.layout.find((q) => q.id === 'gift0' && !q.gone);
  await p.waitForFunction(`(${has})() === ${!!want} || (${!!want} && !!window.__props.Box.get() && !window.__app._giftT)`, { timeout: 30000 * SLOW, polling: 100 }).catch((e) => { if (!/Timeout|timeout|exceeded/.test(String(e))) throw e; });
  return p.evaluate(has);
}

function ensureDir(d) { fs.mkdirSync(d, { recursive: true }); return d; }

module.exports = { puppeteer, SLOW, BASE_URL, TIMEOUT, OUT, BASELINE, wait, url, launch, collectErrors, open, run, ensureDir, chromePath, pinMascot, waitGift };
