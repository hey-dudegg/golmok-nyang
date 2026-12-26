// 상자 놓기 버튼·이름 입력·남은 시간·신고 (M6-4, 설계 상자_놓기_설계.md 4장). 장면 3D 그림·고양이 행동은 M6-5.
// 상자 줄은 지역 이름판 안에, 이름 입력은 시트에 둔다 (M26-32, 안내문구_설계.md 3장).
// 이름은 textContent 로만 넣는다(innerHTML 금지). 상태 판단은 state/box.js boxView.
import { Caps } from '../adapters/caps.js';
import { boxNameOk } from '../core/box.js';
import { Box, BOX_TEXT, boxView, boxErrText } from '../state/box.js';
import { $, h, openScrim, toast } from './dom.js';
import { notify, retext } from './notice.js';

const NAME_KEY = 'gn.box.name', NOTE_MS = 3000, PLACE_TIMEOUT_MS = 20000, TICK_MS = 60000;
const lsGet = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch (e) { return ''; } };
const lsSet = (v) => { try { localStorage.setItem(NAME_KEY, v); } catch (e) {} };

export const BoxUi = {
  el: null, shut: null, editing: false, pending: false, note: '', noteTimer: null, tick: null, reported: new Set(), seen: new Set(), placing: '',
  init(app) {
    if (this.el) return;
    Box.init(Caps);
    if (!Box.enabled()) return; // 상자 어댑터가 없으면 버튼 자체를 만들지 않는다
    this.build();
    Box.on((box, why) => { this.onChange(box, why); });
    if (Caps.room) Caps.room.onCount(() => this.render());
    this.tick = setInterval(() => { if (!document.hidden) this.render(); }, TICK_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.render(); });
    this.setRegion(app.dong.c);
  },
  setRegion(code) { if (this.el) { this.editing = false; Box.setRegion(code); this.render(); } },
  build() {
    this.bname = h('span', { class: 'bx-name' }); this.bof = h('span', { class: 'bx-of' });
    this.label = h('span', { class: 'bx-label' }, this.bname, this.bof);
    this.remain = h('span', { class: 'bx-remain' });
    this.btn = h('button', { id: 'boxBtn', type: 'button', onclick: () => this.press() }, this.label, this.remain);
    this.rep = h('button', { id: 'boxRep', type: 'button', text: '신고', hidden: true, onclick: () => this.report() });
    this.input = h('input', { id: 'boxName', type: 'text', maxlength: '10', autocomplete: 'off', 'aria-label': '상자에 보일 이름', onkeydown: (e) => { if (e.key === 'Enter') this.submit(); } });
    this.noteEl = h('div', { class: 'boxnote', 'aria-live': 'polite' });
    this.form = h('div', { class: 'sheet boxsheet' },
      h('h3', { text: '상자 놓아 주기' }),
      h('div', { class: 'field' }, this.input, h('small', { text: "모두에게 '○○님의 상자'로 보여요. 실명·연락처는 적지 마세요" })),
      this.noteEl,
      h('div', { class: 'foot' }, h('button', { id: 'boxCancel', class: 'btn ghost', type: 'button', text: '취소', onclick: () => { this.editing = false; this.note = ''; this.render(); } }), h('button', { id: 'boxGo', class: 'btn primary', type: 'button', text: '놓기', onclick: () => this.submit() })));
    this.el = h('div', { id: 'boxRow' }, this.btn, this.rep);
    $('#plate .plate').append(this.el);
  },
  // 시트는 editing 상태를 따라 열고 닫는다. 바깥·Esc 로 닫으면 취소와 같다
  sheet(open) {
    if (open === !!this.shut) return;
    if (!open) { const close = this.shut; this.shut = null; close(); return; }
    this.shut = openScrim(this.form, { center: true, onClose: () => { if (!this.shut) return; this.shut = null; this.editing = false; this.note = ''; this.render(); } });
  },
  say(t) { toast(t); }, // 결과는 안내 줄로 (M26-32)
  inputError(t) { this.note = t; clearTimeout(this.noteTimer); this.noteTimer = setTimeout(() => { this.note = ''; this.render(); }, NOTE_MS); this.render(); },
  onChange(box, why) {
    if (box) this.news(box, why);
    this.render();
  },
  // 남의 상자 소식은 상자 id 마다 한 번만. 처음 읽기(sync)로 안 상자는 띄우지 않고, 이름이 바뀌면(신고 숨김) 보이는 줄만 고친다
  news(box, why) {
    const key = 'box:' + box.id, text = (box.name != null ? String(box.name).slice(0, 20) : '이웃') + '님이 상자를 놓아 줬어요';
    if (this.seen.has(box.id)) return retext(key, text);
    this.seen.add(box.id);
    if (why !== 'recv' || box.mine || (this.pending && box.name === this.placing)) return; // 놓는 중에 먼저 온 내 방송
    if (!notify({ text, kind: 'news', group: '상자 소식', key })) toast(text);
  },
  view() { return boxView(Box.get(), Box.now(), { live: Box.live(), pending: this.pending, editing: this.editing }); },
  render() {
    if (!this.el) return;
    const v = this.view(), box = Box.get();
    this.el.dataset.phase = v.phase;
    const at = v.text.lastIndexOf(' · '); // 이름이 길면 이름만 말줄임, '의 상자'와 남은 시간은 남긴다
    const head = at < 0 ? v.text : v.text.slice(0, at), of = head.endsWith('의 상자') ? '의 상자' : '';
    this.bname.textContent = head.slice(0, head.length - of.length); this.bof.textContent = of; // 이름이 들어가므로 textContent
    this.remain.textContent = at < 0 ? '' : v.text.slice(at);
    this.btn.disabled = v.phase !== 'empty';
    if (v.phase === 'offline') this.btn.title = '지금은 상자를 놓을 수 없어요'; else if (at >= 0) this.btn.title = v.text; else this.btn.removeAttribute('title');
    this.rep.hidden = !(v.canReport && box && !this.reported.has(box.id));
    this.noteEl.textContent = this.note;
    this.noteEl.hidden = !this.note;
    // 놓는 중에는 editing 을 남겨 거절되면 시트가 다시 열린다. 그 밖에(끊김·남의 상자) 닫힐 때는 입력도 끝낸다
    if (v.phase !== 'editing' && v.phase !== 'pending') this.editing = false;
    this.sheet(v.phase === 'editing');
  },
  press() {
    if (this.view().phase !== 'empty') return;
    this.editing = true; this.note = ''; this.input.value = lsGet(); this.render(); this.input.focus();
  },
  async submit() {
    if (this.pending) return;
    const name = this.input.value.trim();
    if (!boxNameOk(name)) return this.inputError('쓸 수 없는 이름이에요');
    this.pending = true; this.placing = name; this.note = ''; this.render();
    const region = Box.region;
    let to; const timeout = new Promise((_, rej) => { to = setTimeout(() => { const e = new Error('timeout'); e.code = 'timeout'; rej(e); }, PLACE_TIMEOUT_MS); });
    try {
      await Promise.race([Box.place(name), timeout]);
      lsSet(name); this.editing = false; this.pending = false; this.say('상자를 놓았어요! 1시간 뒤에 사라져요');
    } catch (ex) {
      if (ex && (ex.code === 'timeout' || ex.code === 'network')) return this.recheck(ex, region); // 놓였는지 모른다: 실패로 단정하지 않고 바로 다시 읽는다
      this.pending = false;
      const badName = !!ex && (ex.code === 'bad_name' || String(ex.code).startsWith('filter_'));
      if (badName) this.inputError(boxErrText(ex)); else this.say(boxErrText(ex));
      if (ex && ex.code === 'busy') { this.editing = false; Box.refresh(); }
      else if (ex && ex.code !== 'network') this.editing = badName;
    } finally { clearTimeout(to); this.render(); }
  },
  // 응답이 늦거나 끊겼을 때: 서버에서는 놓였을 수 있어 다시 읽어 실제 결과를 보여 준다 (M26-23)
  async recheck(ex, region) {
    this.say(BOX_TEXT.checking);
    const ok = await Box.refresh(), box = Box.get();
    this.pending = false;
    if (ok && box && box.mine) { this.editing = false; this.say(BOX_TEXT.placed); }
    else if (region !== Box.region) this.say(BOX_TEXT.unverified); // 확인 중 시/도를 옮겼다: 새 지역 결과로는 알 수 없다
    else this.say(ok ? BOX_TEXT.notPlaced : (ex && ex.code === 'timeout' ? BOX_TEXT.timeout : boxErrText(ex)));
    this.render();
  },
  async report() {
    const box = Box.get(); if (!box || this.reported.has(box.id)) return;
    if (!window.confirm('이 상자 이름을 신고할까요?')) return;
    this.reported.add(box.id); this.render();
    try { await Box.report(box.id); } catch (e) { /* 같은 상자 다시 신고·실패는 조용히 */ }
    toast('신고했어요');
  },
};
