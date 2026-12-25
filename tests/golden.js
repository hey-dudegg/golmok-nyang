// 고정값 시험 (M26-22, D-19·D-131·D-144): 모든 이웃이 같은 고양이·일정·배치를 본다는 약속을 고정값으로 지킨다.
// 전 활성 지역(16)의 고양이 genome 요약·일정·장면 배치(장애물·오브젝트·선물 자리)를 tests/golden/world.json 과 비교한다.
// 달(8~12월)·시간대를 바꿔도 배치는 같아야 한다. 알고리즘을 일부러 바꿀 때만 --write 로 다시 만든다(core/time.js WORLD_ALGO 도 올릴 것).
// 사용: BASE_URL=http://127.0.0.1:<포트>/prototype/ node tests/golden.js [--write]   (장면 부분은 서버 필요)
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { launch, open, run } = require('./lib/common');
const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(__dirname, 'golden', 'world.json');
const WRITE = process.argv.includes('--write');
const r4 = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
const norm = (o) => JSON.parse(JSON.stringify(o, (k, v) => r4(v)));
const KST = (y, m, d, h = 0) => Date.UTC(y, m - 1, d, h - 9);
const NOW = KST(2026, 12, 23, 12); // 나이 이어 붙임(2026-12-24) 전의 대표 시각

async function nodePart() {
  const imp = (p) => import(pathToFileURL(path.join(ROOT, 'prototype/src', p)).href);
  const { buildRegions } = await imp('core/regions.js'), { dongPopulation } = await imp('core/genome.js');
  const { createClock } = await imp('core/clock.js');
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'prototype/data/regions.json'), 'utf8'));
  const R = buildRegions(raw), out = {};
  const times = [KST(2026, 12, 23, 3), KST(2026, 12, 23, 13), KST(2026, 12, 23, 21), KST(2026, 10, 15, 9)];
  for (const d of R.units) {
    const m = new Map(), Clock = createClock({ get: (k, x) => (m.has(k) ? m.get(k) : x), set: (k, v) => m.set(k, v) });
    const cat = dongPopulation(d, NOW)[0]; cat.geo = { lat: d.lat, lng: d.lng };
    const g = cat.g, sched = times.map((t) => { const e = Clock.entryAt(cat, t); return { key: e.entry.key, t0: e.entry.t0, t1: e.entry.t1, prev: e.prev && e.prev.key, st: Clock.stateAt(cat, t, false) }; });
    out[d.c] = { name: cat.name, born: cat.born, g: { pattern: g.pattern, sex: g.sex, months: g.months, tnr: g.tnr, body: g.body, personality: g.personality, coat: g.coat, eyes: g.eyes }, sched };
  }
  return { unitCount: R.units.length, units: out, codes: R.units.map((u) => u.c) };
}

async function scenePart(codes, errs) {
  const b = await launch(), res = {};
  try {
    for (const month of [12, 8, 9, 10, 11]) {
      // 달·시간대를 바꿔 본다: 기기 시각을 그 달의 다른 시각으로 옮긴다(시계는 계속 흐른다)
      const ts = KST(2026, month, 15, month === 12 ? 13 : 2 + month);
      const p = await open(b, '?admin&props=1&still=2&pr=0.3&shells=2&hour=13#11', { width: 390, height: 800, errs, settle: 1500,
        before: (pg) => pg.evaluateOnNewDocument((ts) => { const R = Date, off = ts - R.now(); const F = function (...a) { return a.length ? new R(...a) : new R(R.now() + off); }; F.prototype = R.prototype; F.now = () => R.now() + off; F.UTC = R.UTC; F.parse = R.parse; window.Date = F; }, ts) });
      const rows = {};
      for (const c of codes) {
        await p.evaluate((c) => { location.hash = '#' + c; }, c);
        await p.waitForFunction((c) => window.__app && window.__app.dong && window.__app.dong.c === c && window.__app.mascot, { timeout: 30000 }, c);
        await p.evaluate(() => { const X = window.__props, n = X.Box.now(); X.Box.set({ code: window.__app.dong.c, id: 'gold', placed: n - 1000, until: n + 3600000, seed: 7, name: null, mine: false }, 'recv'); });
        for (let i = 0; i < 24; i++) { if (await p.evaluate(() => !!window.__props.PROPS.layout.find((q) => q.id === 'gift0' && !q.gone))) break; await new Promise((r) => setTimeout(r, 250)); }
        rows[c] = await p.evaluate(() => {
          const app = window.__app, X = window.__props, leaf = app.s.env.children.find((o) => o.isInstancedMesh);
          const lay = X.PROPS.layout.map((q) => { const o = {}; for (const k of Object.keys(q).sort()) if (typeof q[k] !== 'object' && typeof q[k] !== 'function') o[k] = q[k]; return o; }).filter((q) => q.id !== 'gift0' || true);
          // 선물 상자는 상자 시각(placed/until)이 시험마다 달라 위치만 비교한다
          for (const q of lay) if (q.id === 'gift0') { delete q.placed; delete q.until; delete q.boxId; }
          const obs = app.s.obstacles.map((o) => { const r = {}; for (const k of Object.keys(o).sort()) if (typeof o[k] !== 'object' && typeof o[k] !== 'function') r[k] = o[k]; if (r.id === 'gift0') { delete r.placed; delete r.until; } return r; });
          const lm = leaf ? Array.from(leaf.instanceMatrix.array.slice(0, 20 * 16)).map((v) => Math.round(v * 1e4) / 1e4) : null;
          return { lay, obs, leafN: leaf ? leaf.count : 0, leaf20: lm };
        });
      }
      res[month] = rows; await p.close();
    }
  } finally { await b.close(); }
  return res;
}

run('golden (고정값: 고양이·일정·배치)', async () => {
  const W = await nodePart(), errs = [];
  const S = await scenePart(W.codes, errs);
  const layoutOf = (m) => Object.fromEntries(Object.entries(S[m]).map(([c, v]) => [c, { lay: v.lay, obs: v.obs }]));
  const cur = norm({ algo: 'WORLD_ALGO', units: W.units, layout: layoutOf(12), leaf20Dec: Object.fromEntries(Object.entries(S[12]).map(([c, v]) => [c, v.leaf20])), leafCountDec: Object.fromEntries(Object.entries(S[12]).map(([c, v]) => [c, v.leafN])) });
  const out = []; const ok = (n, c, d = '') => { out.push([n, !!c, d]); };
  ok('지역 16곳', W.unitCount === 16, W.unitCount);
  // 달 불변: 8~11월의 배치(장애물·오브젝트)가 12월과 같다
  for (const m of [8, 9, 10, 11]) {
    const bad = W.codes.filter((c) => JSON.stringify(norm(layoutOf(m)[c])) !== JSON.stringify(cur.layout[c]));
    ok(`${m}월 배치 = 12월 배치`, bad.length === 0, bad.join(','));
    const badLeaf = W.codes.filter((c) => JSON.stringify(norm(S[m][c].leaf20)) !== JSON.stringify(cur.leaf20Dec[c]));
    ok(`${m}월 은행잎 첫 20개 = 12월`, badLeaf.length === 0, badLeaf.join(','));
  }
  ok('잎 수(8월 20·9월 60·10월 260·12월 20)', W.codes.every((c) => S[8][c].leafN === 20 && S[9][c].leafN === 60 && S[10][c].leafN === 260 && S[11][c].leafN === 260 && S[12][c].leafN === 20));
  if (WRITE) { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(cur)); console.log('WROTE ' + FILE); }
  else {
    const G = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const k of ['units', 'layout', 'leaf20Dec']) { const bad = W.codes.filter((c) => JSON.stringify(cur[k][c]) !== JSON.stringify(G[k][c])); ok('고정값 ' + k, bad.length === 0, bad.join(',')); }
  }
  ok('페이지 오류 없음', errs.length === 0, errs.slice(0, 2).join(' | '));
  for (const [n, c, d] of out) console.log((c ? 'PASS ' : 'FAIL ') + n + (d ? ' ' + d : ''));
  return out.every((o) => o[1]);
});
