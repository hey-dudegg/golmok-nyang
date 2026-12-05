// core/clock.js: 세계 시계의 계산 부분 (원래 index.html 62_clock 구역, D-19·D-33 단계 2)
// 브라우저 저장(localStorage)은 직접 쓰지 않는다. createClock(store) 로 store({ get(k, d), set(k, v) })를 넘겨받는다.
// (index.html: const Clock = createClock(store). node 시험은 메모리 store 를 넘긴다)
import { clamp, lerp, smooth, hashStr, makeRng } from './util.js';
import { DAY, sunPosition } from './time.js';
import { ACTIONS } from './behavior.js';
import './explore_actions.js'; // 햇볕·냄새·뺨·꼬리 쫓기를 ACTIONS 에 넣는다 (M12-2)
import { PROPS, PROP_ACTION_KEYS, TOWER_KEYS, propHome, propSlots } from './props.js';
import { SHELTER, WX_EMO, needShelter, pickShelter, shelterChance, underShelterPick, wxBias } from './weather_rules.js';
// ───────────────────────── 세계 시계 (D-19) ─────────────────────────
// 서버 없이 시각만으로 고양이의 하루를 계산한다. 같은 (고양이 id, 시각)이면 누가 언제 들어와도 같은 행동·같은 자리 근처가 나온다.
//  · 시간을 30초 칸으로 나누고, 칸마다 (고양이 id, 칸 번호) 시드로 "무슨 행동을, 몇 칸(30~120초, D-40) 동안, 어디서" 할지 정한다.
//  · 10분(20칸)마다 일정을 새로 이어 붙이는 기준점을 두어, 접속 순간 최근 10~30분만 계산하면 된다.
//  · 욕구·감정은 시각의 함수. 교감으로 생기는 변화(츄르 먹은 시각 등)는 일정에 쓰지 않고 표시용 상태에만 반영한다.
export const CLOCK = { SLOT: 30000, BLOCK_SLOTS: 20, DEPTH: 3 };
CLOCK.BLOCK = CLOCK.SLOT * CLOCK.BLOCK_SLOTS;
export const PASSIVE_KEYS = new Set(['sit', 'loaf', 'nap', 'sideNap', 'belly', 'groom', 'stretch', 'yawn', 'sneeze', 'tailFlick', 'lookUp', 'watch', 'hoodLoaf', 'underHide', 'wallLoaf', 'wallSit', 'crateSit', 'giftPeek', 'giftSniff', 'groomHind', 'earScratch', 'perchSit']);
export const NEED_DEFS = [['sleep', '졸림'], ['hunger', '배고픔'], ['play', '놀고 싶음'], ['social', '관심이 고픔']];
export const EMO_DEFS = [['calm', '편안'], ['happy', '기쁨'], ['playful', '장난'], ['curious', '호기심'], ['wary', '경계'], ['scared', '겁'], ['grumpy', '짜증'], ['lonely', '외로움']];
// 감정이 행동 점수를 얼마나 밀어 주는지 (감정 0.5가 기준)
export const EMO_BIAS = {
  sit: { calm: 0.4 }, loaf: { calm: 0.6 }, nap: { calm: 0.3, scared: -0.5 }, sideNap: { calm: 0.4, wary: -0.8 }, belly: { happy: 0.8, wary: -0.8 },
  groom: { calm: 0.4 }, wander: { curious: 0.7 }, hunt: { playful: 0.9 }, zoom: { playful: 1, scared: -0.6 }, watch: { curious: 0.6, lonely: 0.6, wary: 0.3 },
  hissAt: { grumpy: 0.9, wary: 0.5 }, greet: { happy: 0.4, lonely: 0.5 },
  perchSit: { calm: 0.5, curious: 0.3, scared: -0.6 }, wallLoaf: { curious: 0.6, calm: 0.4, scared: -0.7 }, wallSit: { curious: 0.8, wary: 0.3, scared: -0.7 }, wallWalk: { curious: 0.6, playful: 0.3, scared: -0.7 }, hoodLoaf: { calm: 0.6, happy: 0.3, wary: -0.6, scared: -0.9 }, underHide: { scared: 1.0, wary: 0.8, calm: -0.2, playful: -0.4 }, crateSit: { calm: 0.4, playful: 0.3 }, // 오브젝트 행동 (M3-6)
  shake: { playful: 0.3 }, tailFlick: { grumpy: 0.9, curious: 0.4 }, lookUp: { curious: 1.0, calm: 0.2 }, freeze: { scared: 1.2, grumpy: 0.5 }, sneeze: { calm: 0.2 }, // 작은 동작·탐색·경계 (M11-2)
  sunbathe: { calm: 0.5, happy: 0.3, scared: -0.5 }, sniffProp: { curious: 0.9, scared: -0.5 }, cheekRub: { happy: 0.6, calm: 0.3, wary: -0.5 }, tailChase: { playful: 1.0, happy: 0.3 }, knead: { calm: 0.6, happy: 0.4, scared: -0.5 }, headBump: { happy: 0.5, calm: 0.3, wary: -0.5 }, crateNap: { calm: 0.5, scared: 0.3 }, // M12-2
  leafChase: { playful: 0.8, curious: 0.4, scared: -0.6 }, butterflyLeap: { playful: 0.8, curious: 0.5, scared: -0.6 }, // 낙엽 쫓기·나비 뛰기 (M25-5)
  groomHind: { calm: 0.4 }, earScratch: { calm: 0.2 }, scratch: { playful: 0.3, grumpy: 0.4 }, // 뒷다리 그루밍·귀(목 옆) 긁기 (M24-5a)
  archSide: { wary: 0.8, scared: 0.5, grumpy: 0.4, playful: 0.3, calm: -0.6 }, // 등 세우고 옆걸음 (M23-4b)
  fleeHide: { scared: 1.4, wary: 0.6, calm: -0.5, playful: -0.4 }, // 도망쳐 숨기 (M23-2a)
  giftPeek: { curious: 0.6, playful: 0.3 }, giftSniff: { curious: 0.8 }, // 선물 상자 (M6-5)
  towerLookout: { curious: 0.6, wary: 0.3, calm: 0.2, scared: -0.8 }, towerLie: { calm: 0.5, happy: 0.3, scared: -0.7 }, towerDen: { scared: 0.9, wary: 0.6, calm: 0.2, playful: -0.4 }, // 캣타워 (M8-1)
};
export function vnoise(seed, ms, periodMs) { // 시각에 따라 천천히 변하는 0~1 값 (칸 사이는 부드럽게 이음)
  const c = Math.floor(ms / periodMs), f = ms / periodMs - c;
  const a = hashStr(seed + ':' + c) / 4294967296, b = hashStr(seed + ':' + (c + 1)) / 4294967296;
  return lerp(a, b, smooth(f));
}
export function circadian(hour) { // 한낮·새벽에 졸림이 높고 해질녘·이른 아침에 낮은 하루 곡선
  const g = (x, c, w) => { let d = Math.abs(x - c); d = Math.min(d, 24 - d); return Math.exp(-(d * d) / (2 * w * w)); };
  return 0.2 + 0.5 * g(hour, 14, 3) + 0.45 * g(hour, 2.5, 3);
}
// 시계 객체를 만든다. 예전 index.html 의 const Clock = { ... } 와 같은 객체(안의 코드는 그대로)
export function createClock(store) {
  return {
  cache: new Map(),
  giftSrc: null, // () => { placed, until, spot, id } | null. 지금 장면의 선물 상자(app/props_app 가 넣는다). 없으면 선물 행동 없음 (M6-5, D-19: 입력은 시각뿐)
  wxSrc: null, // (cat, ms) => { wx: { kind, amt }, theme } | null. 날씨 연결(app/weather_ui)이 넣는다. 없으면 날씨 반영 없음 (M3-f)
  state(cat, ms, recent, personal, wx) {
    const p = cat.g.personality, id = cat.id, kitten = cat.g.months < 6;
    const hour = (((ms + 9 * 3600000) % DAY) + DAY) % DAY / 3600000;
    const nz = (k, per) => vnoise(id + ':' + k, ms, per) - 0.5;
    const sleep = clamp(circadian(hour) + (0.5 - p.energy) * 0.3 + nz('sl', 900000) * 0.24 - (kitten ? 0.05 : 0), 0, 1);
    const passive = (recent || []).slice(0, 4).filter((k) => PASSIVE_KEYS.has(k)).length;
    const nAct = Math.min(4, (recent || []).length);
    const play = clamp(0.4 + 0.12 * (passive - nAct / 2) * (nAct ? 1 : 0) + (p.playful - 0.5) * 0.3 + (kitten ? 0.15 : 0) + nz('pl', 600000) * 0.2, 0, 1);
    // 배고픔: 마지막 식사 뒤 시간. 식사 시각은 8시간 주기에 고양이마다 정해진 흔들림을 준 값 (츄르는 personal일 때만 반영)
    const cyc = 8 * 3600000; let cell = Math.floor(ms / cyc);
    const mealAt = (cl) => cl * cyc + (hashStr(id + ':meal:' + cl) / 4294967296) * cyc * 0.5;
    let meal = mealAt(cell); if (meal > ms) meal = mealAt(cell - 1);
    if (personal) { const fed = store.get('fed:' + id, 0); if (fed > meal && fed <= ms) meal = fed; }
    const hunger = clamp(((ms - meal) / (9 * 3600000)) * (0.6 + 0.8 * p.food), 0, 1);
    const touch = personal ? store.get('touch:' + id, 0) : 0;
    const social = clamp(0.25 + (touch ? clamp((ms - touch) / (6 * 3600000), 0, 1) * 0.5 * (0.4 + p.social) : 0.15 * (0.4 + p.social)) + nz('so', 1200000) * 0.2, 0, 1);
    const needs = { sleep, hunger, play, social };
    const e = (k, v) => clamp(v + nz('e' + k, 420000) * 0.2, 0, 1);
    const emo = {
      calm: e('calm', 0.35 + 0.35 * sleep + 0.2 * (1 - p.grumpy) - 0.25 * play + 0.1 * (p.bold - 0.5)),
      happy: e('happy', 0.25 + 0.3 * (1 - hunger) + 0.2 * (1 - social) + 0.2 * (p.social - 0.5)),
      playful: e('playful', 0.2 + 0.5 * play * (1 - sleep) + 0.35 * (p.playful - 0.5) + (kitten ? 0.15 : 0)),
      curious: e('curious', 0.25 + 0.4 * play + 0.25 * (p.bold - 0.5)),
      wary: e('wary', 0.2 + 0.35 * (1 - p.bold) + 0.15 * p.grumpy),
      scared: e('scared', 0.05 + 0.4 * (1 - p.bold)),
      grumpy: e('grumpy', 0.1 + 0.45 * p.grumpy + 0.25 * hunger + 0.15 * sleep),
      lonely: e('lonely', 0.1 + 0.6 * social * (0.4 + p.social)),
    };
    if (wx && WX_EMO[wx.kind]) for (const [ek, d] of Object.entries(WX_EMO[wx.kind])) emo[ek] = clamp(emo[ek] + d * Math.max(0.5, wx.amt || 0), 0, 1); // 날씨 감정 보정 (날씨_설계 4-1)
    return { needs, emo };
  },
  ctx(cat, ms, st) { // 점수 함수(ACTIONS[k].score)가 읽는 모양으로 맞춘 계산용 대역
    const { alt } = sunPosition(new Date(ms), cat.geo.lat, cat.geo.lng), deg = alt * 180 / Math.PI;
    return { clock: true, p: cat.g.personality, kitten: cat.g.months < 6, cat, E: 1 - st.needs.sleep, B: st.needs.play,
      world: { night: deg < -3 ? 1 : 0, day: smooth(clamp((deg + 4) / 14, 0, 1)), gift: this.giftAt(ms) }, nearestCat: () => null, mom: () => null };
  },
  giftAt(ms) { // 그 시각에 상자가 있나(placed <= ms < until, 결정 시점 기준). age: 놓인 뒤 ms, first: 놓인 뒤 이 고양이의 첫 결정
    const g = this.giftSrc && this.giftSrc();
    return g && ms >= g.placed && ms < g.until ? { placed: g.placed, until: g.until, spot: g.spot, id: g.id, age: ms - g.placed, first: !!this._gfirst } : null;
  },
  rainAfter(cat, t0) { // 비 갠 뒤 경과(분 단위 10칸): 이력 없이 wxSrc를 과거 시각으로 다시 읽는다. 지금이 비면 0(해당 없음). 60분 안에 비가 있었으면 가장 가까운 d(10~50)
    const src = this.wxSrc; if (!src) return 0;
    const rainy = (ms) => { const w = src(cat, ms), k = w && w.wx && w.wx.kind; return k === 'rain' || k === 'storm'; };
    if (rainy(t0)) return 0;
    for (let d = 10; d < 60; d += 10) if (rainy(t0 - d * 60000)) return d;
    return 0;
  },
  weights(cat, ms, st, recent, wx, after = 0) { // 행동 후보와 점수 (잡음 전). recent: 최근 행동 키, 최신이 앞
    const c = this.ctx(cat, ms, st), out = [];
    for (const [k, A] of Object.entries(ACTIONS)) {
      if (k === 'followMom' && !cat.mother) continue;
      if (TOWER_KEYS.has(k) && recent.some((x) => TOWER_KEYS.has(x))) continue; // 캣타워 묶음: 최근 3개 중 하나만 (M8-1)
      if (PROP_ACTION_KEYS.has(k) && recent.includes(k)) continue; // 지점 재진입 쿨다운·사슬 반복 금지 (4A-2, 일정도 같은 규칙)
      let s = A.score(c, c.world);
      const ri = recent.indexOf(k);
      s *= ri === 0 ? 0.3 : ri === 1 ? 0.6 : ri > 1 ? 0.85 : 1.3;
      if (c.kitten && (k === 'sideNap' || k === 'hissAt')) s *= 0.3;
      const bias = EMO_BIAS[k];
      if (bias) { let m = 1; for (const [ek, w] of Object.entries(bias)) m += w * (st.emo[ek] - 0.5) * 2; s *= clamp(m, 0.4, 1.8); }
      if (after && (k === 'shake' || k === 'groom')) s *= 1 + 1.5 * (1 - after / 60); // 비 갠 뒤 60분: 몸 털기·그루밍 ×~2.25 → ×1 (M13-1)
      if (wx) s *= wxBias(wx, k, c.kitten); // 날씨 배수 (4-1). wx 없음·clear면 곱하지 않는다
      if (s > 0) out.push({ key: k, label: A.label, w: s });
    }
    return out.sort((a, b) => b.w - a.w);
  },
  top5(cat, ms, st, recent) { // 화면 표시용: 상위 5개와 확률
    const l = this.weights(cat, ms, st, recent).slice(0, 5), sum = l.reduce((s, x) => s + x.w, 0) || 1;
    return l.map((x) => ({ ...x, p: x.w / sum }));
  },
  block(cat, b, depth = CLOCK.DEPTH) { // 10분 구간 b의 일정. depth만큼 앞 구간을 이어 반복 방지에 쓴다
    const gs = this.giftSrc && this.giftSrc(), src = this.wxSrc, ws = src ? src(cat, b * CLOCK.BLOCK) : null, wx = ws && ws.wx && ws.wx.kind !== 'clear' ? ws.wx : null; // 한 구간(10분)은 한 정시 안이라 날씨가 같다
    const ra = this.rainAfter(cat, b * CLOCK.BLOCK), ck = cat.id + '|' + b + '|' + depth + (ra ? '|ra' + ra : '') + (wx ? '|' + wx.kind + wx.amt.toFixed(2) + ws.theme + (PROPS.on && propSlots('underHide').length ? 'u' : '') : '') + (gs ? '|g' + gs.placed + ':' + gs.until + ':' + gs.id : '');
    const hit = this.cache.get(ck); if (hit) return hit;
    if (this.cache.size > 400) this.cache.clear();
    const prev = depth > 0 ? this.block(cat, b - 1, depth - 1) : [];
    const t0 = b * CLOCK.BLOCK, end = t0 + CLOCK.BLOCK, out = [];
    let t = t0;
    const tl = []; for (let u = t0; u < end; ) { const sl = Math.round(u / CLOCK.SLOT); tl.push(sl); u += makeRng('clock:' + cat.id + ':' + sl).pick([1, 2, 3, 4]) * CLOCK.SLOT; } // 칸 나눔은 이력과 무관 -> 이 구간의 행동 수를 미리 안다
    const hb = (k, bb) => hashStr(cat.id + '|' + (TOWER_KEYS.has(k) ? 'tower' : k) + '|' + bb) % 6; // 경계 bb에서 지점 행동 k가 막히는 이 구간 첫 칸 수 h (앞 구간은 끝 5-h칸)
    const bOK = (k) => out.length >= hb(k, b) && tl.length - out.length > 5 - hb(k, b + 1); // 경계 양쪽 거리 합이 6 이상 -> 최근 5개 쿨다운이 앞 구간 실제 일정과 무관하게 지켜진다 (M9-1)
    while (t < end) {
      const slot = Math.round(t / CLOCK.SLOT), rs = makeRng('clock:' + cat.id + ':' + slot);
      const n = rs.pick([1, 2, 3, 4]); // 30~120초 (D-40)
      const recent = [...out.map((e) => e.key).reverse(), ...prev.map((e) => e.key).reverse()].slice(0, 5);
      const st = this.state(cat, t, recent, false, wx);
      const lastE = out.length ? out[out.length - 1] : prev[prev.length - 1]; this._gfirst = !!(gs && lastE && lastE.t0 < gs.placed); // 상자가 놓인 뒤 첫 결정
      const cand = this.weights(cat, t, st, recent, wx, ra).filter((x) => !PROP_ACTION_KEYS.has(x.key) || bOK(x.key)).map((x) => [x.key, x.w * (0.7 + rs() * 0.6)]).sort((a, c) => c[1] - a[1]).slice(0, 5);
      this._gfirst = false; // 위 filter bOK: prev는 depth-1 일정이라 실제 앞 구간과 달라, 경계 너머 지점 쿨다운·tower 묶음을 이력 없이 막는다 (M8-6 -> M9-1)
      const key = cand.length ? rs.weighted(cand) : 'sit';
      const ent = { key, label: ACTIONS[key].label, slot, t0: t, t1: Math.min(t + n * CLOCK.SLOT, end), seed: 'clock:' + cat.id + ':' + slot + ':run' };
      if (wx && needShelter(wx) && SHELTER[ws.theme] && PASSIVE_KEYS.has(key) && !PROP_ACTION_KEYS.has(key) && shelterChance(wx, cat.id, slot)) { // 비 피할 자리 (4-1): 앞 칸과 같은 자리는 피한다
        if (PROPS.on && ACTIONS.underHide && propSlots('underHide').length && bOK('underHide') && !recent.includes('underHide') && underShelterPick(cat.id, slot)) { ent.key = 'underHide'; ent.label = ACTIONS.underHide.label; ent.U = 1; out.push(ent); t += n * CLOCK.SLOT; continue; } // 차 밑이 비 피할 자리 (M4-4): 쿨다운(최근 5개 행동에 없을 때)·점유는 지점 규칙, 처마 자리와 한 칸에 하나만
        const last = out.length ? out[out.length - 1].S : null;
        let av = last && last.th === ws.theme ? last.i : -1;
        if (!out.length) { let sl = Math.round((t0 - CLOCK.BLOCK) / CLOCK.SLOT), sL = sl; while (sl < Math.round(t0 / CLOCK.SLOT)) { sL = sl; sl += makeRng('clock:' + cat.id + ':' + sl).pick([1, 2, 3, 4]); } const q = pickShelter(ws.theme, cat.id, sL); av = [q.i, (q.i + 1) % SHELTER[ws.theme].length]; } // 구간 첫 칸: prev는 depth-1 일정이라 실제 앞 칸과 다를 수 있다 -> 앞 구간 끝 칸(이력 무관)이 가질 수 있는 자리 둘을 모두 피한다
        ent.S = { ...pickShelter(ws.theme, cat.id, slot, av), th: ws.theme };
      }
      out.push(ent);
      t += n * CLOCK.SLOT;
    }
    this.cache.set(ck, out);
    return out;
  },
  entryAt(cat, ms) { // 그 시각의 행동과 바로 앞 행동
    const b = Math.floor(ms / CLOCK.BLOCK), list = this.block(cat, b);
    let i = list.findIndex((e) => ms >= e.t0 && ms < e.t1); if (i < 0) i = list.length - 1;
    const prev = i > 0 ? list[i - 1] : this.block(cat, b - 1).slice(-1)[0];
    return { entry: list[i], prev };
  },
  between(cat, t0, t1) { // [t0, t1) 안의 일정 목록
    const out = [];
    for (let b = Math.floor(t0 / CLOCK.BLOCK); b * CLOCK.BLOCK < t1; b++) for (const e of this.block(cat, b)) if (e.t1 > t0 && e.t0 < t1) out.push(e);
    return out;
  },
  recentAt(cat, ms) { // 그 시각 행동 앞의 최근 행동 키(최신이 앞)
    const b = Math.floor(ms / CLOCK.BLOCK), list = [...this.block(cat, b - 1), ...this.block(cat, b)];
    let i = list.findIndex((e) => ms >= e.t0 && ms < e.t1); if (i < 0) i = list.length - 1;
    return list.slice(Math.max(0, i - 5), i).map((e) => e.key).reverse();
  },
  stateAt(cat, ms, personal = true) { return this.state(cat, ms, this.recentAt(cat, ms), personal); },
  home(entry, world) { // 이 행동을 하는 자리 (장애물을 피한 시드 난수)
    const ph = propHome(entry.key); if (ph) return ph; // 오브젝트 행동은 지점 접근점에서 시작 (스위치 꺼짐이면 null)
    if (entry.H) return entry.H;
    if (entry.S) { // 비 피할 자리: 막혔으면 같은 테마의 다음 자리, 모두 막혔으면 보통 자리
      const L = SHELTER[entry.S.th] || [];
      for (let j = 0; j < L.length; j++) { const q = L[(entry.S.i + j) % L.length]; if (!world.blocked(q[0], q[1], 0.3)) return (entry.H = { x: q[0], z: q[1] }); }
    }
    const r = makeRng(entry.seed + ':home');
    for (let i = 0; i < 30; i++) { const x = r.range(-1.8, 1.8), z = r.range(-1.0, 0.7); if (!world.blocked(x, z, 0.3)) return (entry.H = { x, z }); }
    return (entry.H = { x: 0, z: 0 });
  },
  markFed(cat) { store.set('fed:' + cat.id, Date.now()); },
  markTouch(cat) { store.set('touch:' + cat.id, Date.now()); },
  };
}
