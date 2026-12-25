// 첫 방문·재방문 한 줄의 규칙(M26-27, D-147). 시각은 모두 인자로 받는다. 화면은 ui/hello.js
import { josa } from './util.js';

export const HELLO = { back: 6 * 3600000, keep: 90 * 86400000 };
const none = () => ({ at: null, pet: false, name: false, gap: null });
// 저장 값 읽기. 모양이 틀리거나 90일이 지났으면 처음 온 사람으로 본다. gap 은 지난 방문과의 차이(ms, 기기 시각이 틀리면 음수)
export function readVisit(raw, nowMs) {
  if (!raw || typeof raw !== 'object' || !Number.isFinite(raw.at)) return none();
  const gap = nowMs - raw.at;
  return gap > HELLO.keep ? none() : { at: raw.at, pet: raw.pet === true, name: raw.name === true, gap };
}
// 최근 6시간 안에 시작해 끝난 일 중 가장 늦은 것: 'fight'(손님과 싸움) · 'out'(외출) · null. 같이 논 손님은 말하지 않는다
export function lastNews(trips, code, nowMs) {
  let best = null, kind = null;
  for (const t of trips) {
    if (t.t0 < nowMs - HELLO.back || t.t1 > nowMs) continue;
    const k = t.from === code ? 'out' : t.to === code && t.kind === 'fight' ? 'fight' : null;
    if (k && (!best || t.t0 > best.t0)) { best = t; kind = k; }
  }
  return kind;
}
// 이름 뒤 조사. 한글로 끝나지 않는 이름은 '고양이'를 붙여 어색함을 피한다
const withJosa = (name, a, b) => (/[가-힣]$/.test(name) ? josa(name, a, b) : josa(name + ' 고양이', a, b));
// 다시 온 사람 한 줄. rank 는 Names.myBest() 결과
export function returnLine({ gap, rank, news, catName }) {
  if (gap == null || gap < HELLO.back || gap > HELLO.keep) return null;
  if (rank && rank.top) return { text: `지어 주신 이름 '${rank.name}', 지금 1위예요. 모두가 이 이름으로 불러요.`, rankBtn: true };
  if (rank && rank.rank <= 10) return { text: `지어 주신 이름 '${rank.name}', 지금 ${rank.rank}위예요.`, rankBtn: true };
  if (news === 'fight') return { text: `그사이 손님 고양이가 다녀갔어요. ${withJosa(catName, '이랑', '랑')} 조금 티격태격했어요.`, rankBtn: false };
  if (news === 'out') return { text: `그사이 ${withJosa(catName, '이는', '는')} 인근 지역에 놀러 갔다 왔어요.`, rankBtn: false };
  return null;
}
// #hello 한 칸에 보일 것: 'return' | 'pet' | null
export function pickHello({ loaded, line, pet, bond, narrow, cardOpen, away, findCat }) {
  if (!loaded) return null;
  if (line) return 'return';
  return narrow && !pet && !bond && !cardOpen && !away && !findCat ? 'pet' : null;
}
