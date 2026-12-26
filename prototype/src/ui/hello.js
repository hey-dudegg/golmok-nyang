// 첫 안내·다시 온 사람 한 줄(#hello)과 이름 권유 조건(M26-27, D-147). 규칙은 core/hello_rules.js, 저장은 golmok:hello
import { HELLO, lastNews, pickHello, readVisit, returnLine } from '../core/hello_rules.js';
import { Caps } from '../adapters/caps.js';
import { store } from '../adapters/store.js';
import { Box } from '../state/box.js';
import { gateNeedsMember } from '../state/gate.js';
import { Bonds } from '../state/members.js';
import { Names } from '../state/names.js';
import { worldNow } from '../state/world_time.js';
import { Trips } from '../sim/trips.js';
import { $, ICON, h, toast } from './dom.js';

const PET_HINT = '고양이를 눌러 쓰다듬어 보세요';
const WAIT_MS = 10000;
const read = () => readVisit(store.get('hello', null), Date.now());
// 다시 읽어 합쳐 쓴다(탭 두 개)
function saveVisit(patch) {
  const cur = read(), o = { at: patch.at || cur.at || Date.now() };
  for (const k of ['pet', 'name']) if (cur[k] || patch[k]) o[k] = true;
  store.set('hello', o);
}

// 좁은 화면: 개인정보 띠, 없으면 아래 버튼 줄 바로 위에 붙인다. 띠 높이는 글 줄 수마다 달라 재서 맞춘다
const UNDER = ['.pv-banner', '#capture', '#promo', '#share', '#roster', '#findCat'];
function placeHello(el) {
  if (!el.className) return; // 숨어 있으면 재지 않는다. 보일 때는 tick 이 종류를 정한 뒤 바로 부른다
  const H = document.documentElement.clientHeight;
  // 넓은 화면: 위쪽 안내가 지역 이름판과 가로로 겹치면 그 아래로 내린다(css --hello-under)
  const plate = $('#plate'), pr = plate && plate.getBoundingClientRect();
  const hit = innerWidth > 720 && pr && pr.right > (document.documentElement.clientWidth - el.offsetWidth) / 2;
  el.style.setProperty('--hello-under', hit ? Math.round(pr.bottom + 8) + 'px' : '0px');
  let top = H;
  if (innerWidth <= 720) for (const s of UNDER) { const e = $(s), r = e && e.getBoundingClientRect(); if (r && r.height && r.top > H / 2) top = Math.min(top, r.top); }
  el.style.bottom = top < H ? H - top + 10 + 'px' : '';
}

export const Hello = {
  seen: { pet: false, name: false }, line: null, decided: false,
  start(app) {
    const v = read();
    this.seen.pet = this.seen.pet || v.pet; this.seen.name = this.seen.name || v.name;
    const gap = v.gap, code = app.dong.c, t0 = performance.now(), narrow = () => innerWidth <= 720;
    saveVisit({ at: Date.now() });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveVisit({ at: Date.now() }); });
    const text = h('span', { role: 'status' }), el = h('div', { id: 'hello' }, text);
    document.body.append(el);
    // 띠는 나중에 붙고 [알겠어요]로 사라지므로 그때 바로 다시 맞춘다
    new MutationObserver(() => placeHello(el)).observe(document.body, { childList: true });
    addEventListener('resize', () => placeHello(el));
    const close = () => { this.line = null; tick(); };
    const showRank = () => {
      if (app.away) return toast('고양이가 돌아오면 순위를 볼 수 있어요');
      this.line = null; app.cardTab = 'names'; app.select(app.mascot, true); tick();
    };
    const decide = () => {
      this.decided = true;
      if (gap == null || gap < HELLO.back) return;
      const now = worldNow(), skip = (Caps.mode === 'supabase' && Box.skew == null) || app.away || new URLSearchParams(location.search).has('tripdur');
      const news = skip ? null : lastNews(Trips.between(now - HELLO.back, now), code, now);
      const rank = Names.ready && Names.dong === code ? Names.myBest() : null;
      this.line = returnLine({ gap, rank, news, catName: app.mascot.cat.name });
    };
    let shown = '';
    const tick = () => {
      if (app.dong.c !== code) { this.decided = true; this.line = null; } // 지역을 옮기면 지우고 다시 계산하지 않는다
      else if (!this.decided && app.loaded) {
        const ready = Caps.ready && Names.ready && Names.dong === code && (Caps.mode !== 'supabase' || Box.skew != null);
        if (ready || performance.now() - t0 >= WAIT_MS) decide();
      }
      // 떠 있는 순위 줄은 지금 순위로 다시 만든다. 자격을 잃으면 지우고, 다시 읽는 중이면 그대로 둔다
      if (this.line && this.line.rankBtn && Names.ready && Names.dong === code) this.line = returnLine({ gap, rank: Names.myBest(), news: null, catName: app.mascot.cat.name });
      if (this.line && narrow() && app.selected) this.line = null; // 휴대폰은 이름표를 열면 사라진다
      const find = $('#findCat');
      const kind = pickHello({ loaded: !!app.loaded, line: this.line, pet: this.seen.pet, bond: Object.values(Bonds.data).some((b) => b && b.n > 0),
        narrow: narrow(), cardOpen: !!app.selected, away: !!app.away, findCat: !!find && !find.hidden });
      const msg = kind === 'return' ? this.line.text : kind === 'pet' ? PET_HINT : '';
      if (msg === shown) return placeHello(el);
      shown = msg;
      el.className = kind || '';
      text.textContent = msg;
      for (const b of el.querySelectorAll('button')) b.remove();
      if (kind !== 'return') return placeHello(el);
      if (this.line.rankBtn) el.append(h('button', { class: 'btn hello-rank', type: 'button', text: '순위 보기', onclick: showRank }));
      const x = h('button', { class: 'close btn ghost', type: 'button', 'aria-label': '닫기', onclick: close }); x.innerHTML = ICON.close; el.append(x);
      placeHello(el);
    };
    app.helloTick = tick; // 이름표를 다시 그릴 때 바로 맞춘다
    setInterval(tick, 1000); tick();
  },
  // 교감이 끝난 직후: 첫 안내를 끝내고, 조건이 맞으면 이름 권유를 띄운다
  afterInteract(app, a) {
    this.line = null; this.decided = true; this.seen.pet = true; saveVisit({ pet: true });
    if (a !== app.mascot || this.seen.name || read().name) return;
    if (!Names.ready || Names.dong !== app.dong.c || gateNeedsMember('name_suggest') || store.get('age14', false) === true || Names.mine()) return;
    app.nameAsk = a.cat.id;
  },
  nameShown() { if (!this.seen.name) { this.seen.name = true; saveVisit({ name: true }); } },
};
