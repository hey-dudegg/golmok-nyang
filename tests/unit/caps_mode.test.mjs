// Caps 모드 선택(설계 5-1·5-2) 단위 시험: 가짜 client·가짜 window 로 서버 없이. 사용: node --test tests/unit/
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { hostname: 'example.test' };
const { Caps, initCaps, SUPABASE_FAIL_NOTICE } = await import('../../prototype/src/adapters/caps.js');
const { LocalMock } = await import('../../prototype/src/adapters/local_mock.js');
LocalMock.room = () => ({ fake: 'room' }); LocalMock.lock = () => ({ fake: 'lock' }); // 진짜 모의 room 은 타이머·채널이 남아 시험이 끝나지 않는다
const { pickSupabaseConfig, ensureSession, loadFeatures, createUser } = await import('../../prototype/src/adapters/supabase.js');
const { SUPABASE_CONFIG, FEATURES_DEFAULT } = await import('../../prototype/src/config.js');

const CFG = { prod: { hosts: ['site.example'], url: 'https://x.invalid', key: 'k' }, test: { hosts: ['stg.example'], url: 'https://y.invalid', key: 'k2' } };
const fakeClient = (over = {}) => ({ auth: { getSession: async () => ({ data: { session: null } }), signInAnonymously: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }), ...over } });
const reset = () => Object.assign(Caps, { user: null, db: null, sample: null, downloads: null, uid: null, ready: false, shared: false, sampleOff: false, writeOff: false, mock: false, room: null, lock: null, mode: 'static', notice: '' });
beforeEach(reset);

test('config.js: 운영·테스트 호스트(D-81)와 공개 값만, 기능 스위치 기본값(D-82~84)', () => {
  assert.deepEqual(Object.keys(SUPABASE_CONFIG), ['prod', 'test']);
  assert.deepEqual(SUPABASE_CONFIG.prod.hosts, ['golmok-nyang.pages.dev']);
  assert.deepEqual(SUPABASE_CONFIG.test.hosts, ['test.golmok-nyang.pages.dev']);
  for (const c of Object.values(SUPABASE_CONFIG)) { assert.match(c.url, /^https:\/\/[a-z0-9]+\.supabase\.co$/); assert.match(c.key, /^sb_publishable_/); }
  assert.equal(pickSupabaseConfig(SUPABASE_CONFIG, 'localhost'), null); // 로컬 주소는 연결하지 않는다
  assert.deepEqual(FEATURES_DEFAULT, { login: false, board_write: false, names_anon: true });
});
test('주소로 운영/스테이징을 고르고 url·key 하나라도 비면 null', () => {
  assert.equal(pickSupabaseConfig(CFG, 'site.example').name, 'prod');
  assert.equal(pickSupabaseConfig(CFG, 'stg.example').url, 'https://y.invalid');
  assert.equal(pickSupabaseConfig(CFG, 'other.example'), null);
  assert.equal(pickSupabaseConfig({ a: { hosts: ['h'], url: 'u', key: '' } }, 'h'), null);
  assert.equal(pickSupabaseConfig({ a: { hosts: ['h'], url: '', key: 'k' } }, 'h'), null);
  assert.equal(pickSupabaseConfig(null, 'h'), null);
});
test('1순위: window.claude 가 있으면 아티팩트 (Supabase 설정이 맞아도)', async () => {
  const use = async (n) => (n === 'user' ? { id: async () => 'a1', can: async () => true } : null);
  let loaded = false;
  await initCaps({ win: { claude: { use } }, hostname: 'site.example', cfg: CFG, loadClient: async () => { loaded = true; } });
  assert.equal(Caps.mode, 'artifact'); assert.equal(Caps.uid, 'a1'); assert.equal(loaded, false);
});
test('2순위: 주소·키가 맞으면 supabase (익명 로그인 id)', async () => {
  await initCaps({ win: {}, hostname: 'site.example', cfg: CFG, loadClient: async () => fakeClient() });
  assert.equal(Caps.mode, 'supabase'); assert.equal(Caps.uid, 'u1'); assert.equal(Caps.ready, true); assert.ok(Caps.room && Caps.lock); assert.equal(Caps.notice, '');
});
test('기존 세션이 있으면 익명 로그인을 다시 하지 않는다', async () => {
  let called = 0;
  const c = fakeClient({ getSession: async () => ({ data: { session: { user: { id: 'old' } } } }), signInAnonymously: async () => { called++; } });
  assert.equal(await ensureSession(c), 'old'); assert.equal(called, 0);
});
test('3순위: 키가 비었으면 로컬 주소는 mock, 그 밖은 static (loadClient 호출 없음)', async () => {
  let loaded = false; const loadClient = async () => { loaded = true; };
  globalThis.location = { hostname: 'localhost' };
  await initCaps({ win: {}, hostname: 'localhost', cfg: SUPABASE_CONFIG, loadClient });
  assert.equal(Caps.mode, 'mock'); assert.equal(Caps.mock, true); assert.ok(Caps.room && Caps.lock);
  reset(); globalThis.location = { hostname: 'site.example' };
  await initCaps({ win: {}, hostname: 'site.example', cfg: SUPABASE_CONFIG, loadClient });
  assert.equal(Caps.mode, 'static'); assert.equal(Caps.mock, false); assert.equal(Caps.room, null); assert.equal(loaded, false);
  globalThis.location = { hostname: 'example.test' };
});
test('연결 실패(받기 실패·로그인 오류·세션 없음)는 체험 모드로 떨어지고 안내가 남는다', async () => {
  globalThis.location = { hostname: 'site.example' };
  const bad = [
    async () => { throw new Error('import'); },
    async () => fakeClient({ signInAnonymously: async () => ({ data: null, error: new Error('anon off') }) }),
    async () => fakeClient({ signInAnonymously: async () => ({ data: { session: null }, error: null }) }),
  ];
  for (const loadClient of bad) {
    reset();
    await initCaps({ win: {}, hostname: 'site.example', cfg: CFG, loadClient });
    assert.equal(Caps.mode, 'static'); assert.equal(Caps.db, null); assert.equal(Caps.uid, null); assert.equal(Caps.shared, false);
    assert.equal(Caps.notice, SUPABASE_FAIL_NOTICE); assert.equal(Caps.ready, true);
  }
  globalThis.location = { hostname: 'example.test' };
});

const fq = (res) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => res }) }) }) });
test('features: 읽으면 덮어쓰고, 오류·예외·이상한 모양이면 기본값', async () => {
  assert.deepEqual(await loadFeatures(fq({ data: { value: { login: true, board_write: true, names_anon: false } }, error: null })), { login: true, board_write: true, names_anon: false });
  assert.deepEqual(await loadFeatures(fq({ data: { value: { board_write: true, names_anon: 'x' } }, error: null })), { login: false, board_write: true, names_anon: true });
  assert.deepEqual(await loadFeatures(fq({ data: null, error: new Error('x') })), FEATURES_DEFAULT);
  assert.deepEqual(await loadFeatures({ from: () => { throw new Error('net'); } }), FEATURES_DEFAULT);
});
test('Caps.features: supabase 모드에서 읽은 값, 실패 시 기본값', async () => {
  const c = { ...fakeClient({ getSession: async () => ({ data: { session: { user: { id: 'u1', is_anonymous: true } } } }) }), ...fq({ data: { value: { names_anon: false } }, error: null }) };
  await initCaps({ win: {}, hostname: 'site.example', cfg: CFG, loadClient: async () => c });
  assert.equal(Caps.features.names_anon, false); assert.equal(Caps.user.constructor, Object); assert.equal(await Caps.user.id(), 'u1');
});
const userClient = (u, over = {}) => ({ auth: { getSession: async () => ({ data: { session: u ? { user: u } : null } }) }, rpc: async (n) => ({ data: n === 'is_admin' ? false : false, error: null }), ...over });
test('user.can: 익명은 글 불가·이름 허용(기본), names_anon=false 면 이름도 불가, 익명 판정', async () => {
  const u = createUser(userClient({ id: 'a', is_anonymous: true }), { ...FEATURES_DEFAULT });
  assert.equal(await u.id(), 'a'); assert.equal(await u.isAnonymous(), true);
  assert.equal(await u.can('post'), false); assert.equal(await u.can('name'), true);
  assert.equal(await u.isOwner(), false);
  const off = createUser(userClient({ id: 'a', is_anonymous: true }), { login: true, board_write: true, names_anon: false });
  assert.equal(await off.can('post'), false); assert.equal(await off.can('name'), false);
  const none = createUser(userClient(null), { ...FEATURES_DEFAULT });
  assert.equal(await none.id(), null); assert.equal(await none.isAnonymous(), true);
});
test('user.can: 회원(로그인 재개 값)은 글 가능, 스위치가 꺼져 있으면 불가. isOwner 는 rpc 결과', async () => {
  const mem = userClient({ id: 'm', is_anonymous: false }, { rpc: async (n) => ({ data: true, error: null }) });
  assert.equal(await createUser(mem, { login: true, board_write: true, names_anon: false }).can('post'), true);
  assert.equal(await createUser(mem, { ...FEATURES_DEFAULT }).can('post'), false);
  assert.equal(await createUser(mem, { ...FEATURES_DEFAULT }).isOwner(), true);
  assert.equal(await createUser(userClient({ id: 'm', is_anonymous: false }, { rpc: async () => ({ data: null, error: new Error('x') }) }), { ...FEATURES_DEFAULT }).isOwner(), false);
});
test('user.onChange: 세션 변경을 알리고 해제할 수 있다', async () => {
  let cb, unsub = 0;
  const c = userClient(null, { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: (f) => { cb = f; return { data: { subscription: { unsubscribe: () => { unsub++; } } } }; } } });
  const got = []; const off = createUser(c, FEATURES_DEFAULT).onChange((x) => got.push(x));
  cb('SIGNED_IN', { user: { id: 'z', is_anonymous: true } }); off();
  assert.deepEqual(got, [{ id: 'z', anonymous: true }]); assert.equal(unsub, 1);
});
test('LocalMock.user: 익명·이름 허용·글쓰기 잠김', async () => {
  const u = LocalMock.user();
  assert.equal(await u.isAnonymous(), true); assert.equal(await u.can('post'), false); assert.equal(await u.can('name'), true); assert.equal(typeof u.onChange(() => {}), 'function');
});
test('D-106 캡차: 사이트 키가 없으면 캡차 없이 로그인', async () => {
  let arg = 'x', asked = 0;
  const c = fakeClient({ signInAnonymously: async (a) => { arg = a; return { data: { session: { user: { id: 'u1' } } }, error: null }; } });
  await initCaps({ win: {}, hostname: 'site.example', cfg: CFG, loadClient: async () => c, getCaptcha: async () => { asked++; return 'T'; } });
  assert.equal(Caps.mode, 'supabase'); assert.equal(arg, undefined); assert.equal(asked, 0);
});
test('D-106 캡차: 사이트 키가 있으면 가짜 turnstile 토큰을 captchaToken 으로 전달', async () => {
  const { getCaptchaToken } = await import('../../prototype/src/adapters/turnstile.js');
  const doc = { createElement: () => ({ style: {}, remove() {} }), body: { appendChild() {} }, head: { appendChild() {} } };
  const win = { turnstile: { render: (el, o) => { assert.equal(o.sitekey, 'SK'); setTimeout(() => o.callback('tok1'), 0); return 7; }, remove() {} } };
  assert.equal(await getCaptchaToken('SK', { win, doc }), 'tok1');
  assert.equal(await getCaptchaToken('', { win, doc }), undefined);
  let arg = null;
  const c = fakeClient({ signInAnonymously: async (a) => { arg = a; return { data: { session: { user: { id: 'u2' } } }, error: null }; } });
  const cfg = { prod: { ...CFG.prod, turnstileSiteKey: 'SK' } };
  await initCaps({ win: {}, hostname: 'site.example', cfg, loadClient: async () => c, getCaptcha: (k) => getCaptchaToken(k, { win, doc }) });
  assert.equal(Caps.uid, 'u2'); assert.deepEqual(arg, { options: { captchaToken: 'tok1' } });
  reset(); // 실패는 연결 실패 경로
  await initCaps({ win: {}, hostname: 'site.example', cfg, loadClient: async () => c, getCaptcha: async () => { throw new Error('turnstile 오류'); } });
  assert.notEqual(Caps.mode, 'supabase'); assert.equal(Caps.notice, SUPABASE_FAIL_NOTICE);
});
test('M26-5 캡차: 자동 확인 제한과 사람 확인 제한을 나누고, 실패 문구에 단계·코드를 남긴다', async () => {
  const { getCaptchaToken } = await import('../../prototype/src/adapters/turnstile.js');
  const doc = { createElement: () => ({ style: {}, remove() {} }), body: { appendChild() {} }, head: { appendChild() {} } };
  const run = (play, opts) => { let removed = 0; const win = { turnstile: { render: (el, o) => { play(o); return 1; }, remove() { removed++; } } }; return getCaptchaToken('SK', { win, doc, ...opts }).finally(() => assert.equal(removed, 1)); };
  // 사람이 자동 확인 제한(20ms)보다 늦게(80ms) 눌러도 통과
  assert.equal(await run((o) => { setTimeout(() => o['before-interactive-callback'](), 0); setTimeout(() => { o['after-interactive-callback'](); o.callback('tok'); }, 80); }, { timeoutMs: 20, interactMs: 2000 }), 'tok');
  await assert.rejects(run(() => {}, { timeoutMs: 20 }), /시간 초과 \(자동 확인\)/);
  await assert.rejects(run((o) => setTimeout(() => o['before-interactive-callback'](), 0), { timeoutMs: 500, interactMs: 20 }), /시간 초과 \(사람 확인 대기\)/);
  await assert.rejects(run((o) => setTimeout(() => o['error-callback']('110200'), 0), {}), /오류 110200 \(자동 확인\)/);
  await assert.rejects(run((o) => setTimeout(() => o['unsupported-callback'](), 0), {}), /지원하지 않는/);
});
test('M26-5 캡차 대기 중 그리기 줄이기: 느린 화면에서만 2초에 한 번, 끝나면 바로 원래대로', async () => {
  const { captchaPace: p, getCaptchaToken } = await import('../../prototype/src/adapters/turnstile.js');
  const drawn = (step, until) => { let n = 0; for (let t = 1000; t <= until; t += step) if (!p.hold(t)) n++; return n; };
  p.end(); assert.equal(drawn(700, 8000), 11); // 캡차가 없으면 느려도 그대로
  p.begin(); assert.equal(drawn(70, 8000), 101); assert.equal(p.slow, false); // 빠른 화면은 그대로
  p.begin(); assert.equal([1000, 2100, 2170, 2240].some((t) => p.hold(t)), false); assert.equal(p.slow, false); // 한 번 튄 것은 무시
  p.begin(); assert.deepEqual([1000, 1700, 2400, 2500, 4300, 4400, 4500].map((t) => p.hold(t)), [false, false, false, true, true, false, true]);
  p.end(); assert.equal(p.hold(4600), false);
  const doc = { createElement: () => ({ style: {}, remove() {} }), body: { appendChild() {} }, head: { appendChild() {} } };
  const win = { turnstile: { render: () => { assert.equal(p.busy, true); return 1; }, remove() {} } };
  await assert.rejects(getCaptchaToken('SK', { win, doc, timeoutMs: 20 }), /시간 초과 \(자동 확인\) \d+\.\d초$/);
  assert.equal(p.busy, false); // 실패해도 풀린다
});
