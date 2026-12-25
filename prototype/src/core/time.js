// core/time.js: 서비스 시간 상수와 해의 위치 (원래 30_genome·50_scene 구역, D-33 단계 2)
// core 규칙: three·DOM·window·전역 app 에 닿지 않는다. 다른 core 모듈만 import 한다(순환 금지).
export const DAY = 86400000;
export const EPOCH = Date.UTC(2026, 8, 1, -9); // 2026-09-01 00:00 KST
export const TIME_SCALE = 7; // 서비스 시간 = 실제의 7배 (2026-12-24 이전 나이 계산에만 쓴다, D-144)
// WORLD_ALGO: 고양이·일정·배치 알고리즘 버전. 바꾸면 모든 지역의 모든 고양이·배치·행동이 바뀐다. 고정값 시험(tests/golden.js)이 깨지는 변경은 반드시 사용자 결정(D-19·D-131).
export const WORLD_ALGO = 1;
export const AGE_REAL_FROM = Date.UTC(2026, 11, 23, 15); // 2026-12-24 00:00 KST: 이 시각부터 나이는 실제 속도(1배)로 흐른다 (D-144)
export const AGE_MAX_MONTHS = 144; // 12살에서 멈춘다 (D-144)
// 나이(개월): 기준일(EPOCH)의 나이에서 시작. AGE_REAL_FROM 까지는 7배, 그 뒤는 1배로 이어 붙인다(뒤로 가거나 튀지 않음).
export function ageMonthsAt(ageAtEpoch, now) {
  const t1 = Math.min(now, AGE_REAL_FROM);
  let m = ageAtEpoch + ((t1 - EPOCH) / DAY) * TIME_SCALE / 30.4;
  if (now > AGE_REAL_FROM) m += ((now - AGE_REAL_FROM) / DAY) / 30.4;
  return Math.min(m, AGE_MAX_MONTHS);
}
export function sunPosition(date, lat, lng) {
  const rad = Math.PI / 180;
  const d = (date.getTime() / DAY) - 10957.5; // days since J2000
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const RA = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const GMST = (18.697374558 + 24.06570982441908 * d) % 24;
  const LST = (GMST * 15 + lng) * rad;
  const HA = LST - RA;
  const alt = Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(HA));
  const az = Math.atan2(-Math.sin(HA), Math.tan(dec) * Math.cos(lat * rad) - Math.sin(lat * rad) * Math.cos(HA));
  return { alt, az };
}
