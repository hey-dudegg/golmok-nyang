// 어드민 '시즌 아이템' 구역 (M26-32 W4): 성공·실패 미리보기(내 화면만, 서버에 보내지 않음)와 이 지역 착용 해제
import { Items } from '../state/items.js';
import { h, toast } from './dom.js';

export function buildItemSection(panel) {
  const app = panel.app;
  const btn = (text, run) => h('button', { type: 'button', class: 'btn ghost adbtn', text, onclick: run });
  const play = (win) => () => { if (!app.wear.preview(win)) toast('지금은 미리 볼 수 없어요 (고양이가 바쁘거나 숨어 있어요)'); };
  return h('div', {},
    h('div', { class: 'note', text: '미리보기는 내 화면에만 보여요. 성공 모습은 30초 뒤에 벗겨져요.' }),
    h('div', { class: 'adrow2' }, btn('모자 성공 미리보기', play(true)), btn('모자 실패 미리보기', play(false)), btn('미리보기 끄기', () => app.wear.previewOff())),
    h('div', { class: 'adrow2' }, btn('이 지역 착용 해제', async () => {
      if (!window.confirm('이 지역의 착용을 모두에게서 벗길까요?')) return;
      try { await Items.clear(app.dong.c); toast('착용을 해제했어요'); } catch (e) { toast('해제하지 못했어요'); }
    })));
}
