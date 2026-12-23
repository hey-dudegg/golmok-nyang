// app/gl_loss.js: WebGL 컨텍스트 손실 안내 (M26-18). 잃으면 그리기를 멈추고 새로고침 안내를 보인다.
// 복구 이벤트가 오면 three 가 상태를 다시 만든 뒤 두 프레임 지켜보고, 오류가 없을 때만 안내를 닫는다. 저절로 새로고침하지 않는다.
import { h } from '../ui/dom.js';

export const GL_LOSS_TEXT = { title: '화면이 잠시 멈췄어요', body: '그래픽이 일시적으로 끊겼어요. 새로고침하면 다시 볼 수 있어요.', btn: '새로고침' };

// env: { canvas, gl(), raf(f), reload(), doc } 를 바꿔 끼울 수 있다(시험용). 돌려주는 값: { lost(), notice() }
export function setupGlLoss(app, env) {
  const canvas = env.canvas, doc = env.doc || document, raf = env.raf || ((f) => requestAnimationFrame(f));
  const reload = env.reload || (() => location.reload());
  let box = null, gen = 0;
  const show = () => {
    if (box) return;
    box = h('div', { class: 'scrim', id: 'glLoss', role: 'alertdialog', 'aria-label': GL_LOSS_TEXT.title },
      h('div', { class: 'sheet' }, h('h3', { text: GL_LOSS_TEXT.title }), h('p', { text: GL_LOSS_TEXT.body }),
        h('div', { class: 'foot' }, h('button', { type: 'button', class: 'btn primary', text: GL_LOSS_TEXT.btn, onclick: () => reload() }))));
    doc.body.append(box);
    const b = box.querySelector && box.querySelector('button'); if (b && b.focus) b.focus(); // 새로고침 버튼에 포커스
  };
  const hide = () => { if (box) { box.remove(); box = null; } };
  const healthy = () => { try { const gl = env.gl(); return !!gl && !gl.isContextLost() && gl.getError() === gl.NO_ERROR; } catch (e) { return false; } };
  canvas.addEventListener('webglcontextlost', (e) => { if (e && e.preventDefault) e.preventDefault(); gen++; app.glLost = true; show(); });
  canvas.addEventListener('webglcontextrestored', () => {
    const my = ++gen; // 다시 잃으면 이 확인은 버린다
    raf(() => raf(() => {
      if (my !== gen) return;
      try { app.s.renderer.render(app.s.scene, app.s.camera); } catch (e) { return; }
      if (healthy()) { app.glLost = false; hide(); } // 확인이 안 되면 새로고침 안내를 그대로 둔다
    }));
  });
  return { lost: () => !!app.glLost, notice: () => box };
}
