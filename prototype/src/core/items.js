// core/items.js: 시즌 아이템 등록표 (M26-32, 설계 docs/design/시즌아이템_설계.md 2장). 자료만(함수 없음).
// 기간·확률·착용 시간은 서버만 갖는다. 여기 없는 아이템은 서버가 보내도 무시한다.
export const ITEMS = Object.freeze({
  santa_hat: Object.freeze({ name: '산타 모자', verb: '씌우기', anchor: 'head', shape: 'santaHat', react: 'shake_off' }),
});
