// 함께 보기 (M0-2): 보는 사람 수(Live)·홍보하기(Promo) (R-12, R-08)
import { fmtCount } from '../core/util.js';
import { Caps, capsConnecting } from '../adapters/caps.js';
import { REGIONS } from '../adapters/regions_data.js';
import { store } from '../adapters/store.js';
import { PROMO, adminPowers } from '../state/gate.js';
import { $, toast } from './dom.js';
import { notify } from './notice.js';
import { PROMO_TEXT, CONNECTING_TEXT } from './err_text.js';

// ───────────────────────── 함께 보기 (M0-2): 보는 사람 수 · 홍보하기 · 공유하기 (R-12, R-08, R-11) ─────────────────────────
// 사람 수와 홍보는 Caps.room / Caps.lock 위에서만 동작한다. 로컬에서는 모의 어댑터(D-21), 배포 후에는 Supabase Presence·Broadcast·RPC가 같은 자리에 들어온다.
export const Live = {
  app: null, region: null, fake: null, shown: 1,
  init(app) {
    this.app = app;
    if (Caps.room) { Caps.room.onCount(() => this.render()); Caps.room.on((kind, data) => { if (kind === 'promo') Promo.receive(data); }); }
    this.setRegion(app.dong.c);
  },
  setRegion(code) { this.region = code; if (Caps.room) Caps.room.join('r:' + code); this.render(); },
  real() { return Caps.room ? Caps.room.count('r:' + this.region) : 1; }, // 이 지역을 지금 보고 있는 사람(나 포함)
  value() { return this.fake != null ? this.fake : this.real(); },
  render() {
    const n = this.value(), el = $('#viewers'); if (!el) return;
    const wait = capsConnecting(), rm = Caps.room;
    const noCount = wait || (!!rm && (rm.countOk === undefined ? rm.live === false : rm.countOk === false)); // 사람 수 값이 없는 동안(연결 전·3분 넘게 못 받음, 8-6): 칸 숨김. 방송 채널이 잠깐 끊긴 것과는 별개. 어드민 가짜 값은 그대로
    const noPromo = wait || (!!rm && rm.live === false && Caps.mode !== 'supabase'); // 서버 모드의 홍보는 서버가 내보내므로 내 채널 상태와 무관. 모의 모드만 채널(BroadcastChannel)이 필요
    el.hidden = noCount && this.fake == null;
    const pb = $('#promo'); if (pb) { pb.disabled = noPromo; if (noPromo) pb.title = wait ? CONNECTING_TEXT : '지금은 홍보를 보낼 수 없어요'; else pb.removeAttribute('title'); }
    $('#viewersN').textContent = fmtCount(n);
    el.setAttribute('aria-label', `지금 보고 있는 사람 ${n.toLocaleString('ko-KR')}명`);
    el.title = `이 지역을 지금 보고 있는 사람 ${n.toLocaleString('ko-KR')}명`;
    if (n > this.shown) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    this.shown = n;
  },
};

export const Promo = {
  lastAt: +store.get('promoAt', 0) || 0,
  mine: null, // 내가 누른 홍보 { code, at }: 10초 안에 돌아온 같은 홍보는 안내 줄에 띄우지 않는다
  left() { return PROMO.cooldownMs - (Date.now() - this.lastAt); },
  async press(app) {
    if (app.away) return toast('고양이가 인근 지역에 놀러 가서 지금은 홍보할 수 없어요');
    if (!adminPowers() && this.left() > 0) return toast(`홍보는 1분에 한 번만 할 수 있어요 (${Math.ceil(this.left() / 1000)}초 뒤)`);
    if (capsConnecting()) return toast(CONNECTING_TEXT);
    if (!Caps.room || !Caps.lock) return toast(Caps.notice ? '서버에 연결되지 않아 홍보를 보낼 수 없어요. 새로고침해 주세요' : '이 화면에서는 홍보를 내보낼 수 없어요');
    const m = app.selected && !app.selected.guest ? app.selected : app.mascot; if (!m) return;
    // 서버(Supabase) 모드: 서버가 code·name 만 받아 보낸다. where 는 받는 쪽이 code 로 찾는다(8-3)
    const data = Caps.mode === 'supabase' ? { code: app.dong.c, name: m.cat.name } : { code: app.dong.c, name: m.cat.name, where: app.dong.n, at: Date.now() };
    let ok = false;
    const prev = this.mine; this.mine = { code: app.dong.c, at: Date.now() }; // 방송이 응답보다 먼저 올 수 있어 누른 순간에 적는다
    try { ok = await Caps.lock.acquire('promo', { holder: Caps.room.id, ttlMs: PROMO.lockMs, data }); }
    catch (e) { this.mine = prev; return toast(PROMO_TEXT[e && e.code] || PROMO_TEXT.network, 3600); }
    if (!ok) { this.mine = prev; return toast(PROMO_TEXT.busy, 3600); }
    this.lastAt = Date.now(); store.set('promoAt', this.lastAt);
    Caps.room.send('promo', data);
    const b = $('#promo'); b.classList.add('blast'); setTimeout(() => b.classList.remove('blast'), 900);
    toast('구경 오세요! 사이트 전체에 홍보를 내보냈어요');
  },
  // 다른 사람의 홍보가 도착. 안내 줄 한 줄로 알린다 (M26-32, 안내문구_설계.md)
  receive(d) {
    const app = Live.app;
    const u = d && typeof d.code === 'string' ? REGIONS.unitOf(d.code) : null;
    if (!app || !u) return;
    if (this.mine && d.code === this.mine.code && Date.now() - this.mine.at < PROMO.lockMs) return console.info('[promo] 내가 보낸 홍보라 안내 줄은 생략해요');
    if (d.code === app.dong.c) return notify({ text: '지금 이 골목이 홍보되고 있어요', kind: 'news' });
    this.show({ ...d, where: u.n }); // 지역 이름은 보낸 값이 아니라 내 지도에서 찾는다(위조 불가)
  },
  show(d) {
    const app = Live.app; if (!app) return;
    const name = String(d.name || '').slice(0, 20), where = String(d.where || '').slice(0, 20);
    notify({ text: `${name} 구경 오세요! · ${where}`, kind: 'news', group: '구경 홍보', action: { label: '가 보기', run: () => app.visit(d.code) } });
  },
};
