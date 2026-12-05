// 소품 접근 우회점 계산 (M24-2b, 설계 소품_접근_우회_설계.md). 순수 함수: 장애물 사각형을 넓혀 모서리로 돌아간다 (three·DOM 없음)
// 여유(margin): 장애물 면에서 우회 경로까지 띄우는 거리(m). 우회 모서리점 = 사각형을 m 만큼 넓힌 모서리. 어른(scale>=adultScale) 기준 m, 그보다 작은 새끼는 scale/adultScale 비례로 줄이되 minM 아래로는 안 줄인다(world.resolve 가 사각형에서 0.08 밀어내서, 그 안쪽 우회점은 걸려 멈춤). 성묘도 성장도로 scale 0.85~1 이라 그 위는 불변
// skipBelow: 끝점이 면에 이만큼 이하로 붙어 있으면 그 장애물은 건너뜀(이미 면에 붙은 채 출발·도착). 고정
export const DETOUR = { m: 0.11, maxPts: 4, maxIter: 6, skipBelow: 0.085, minM: 0.09, adultScale: 0.85 };

const dtBox = (o) => (o.wall ? null : o.hx !== undefined ? { x: o.x, z: o.z, hx: o.hx, hz: o.hz, rot: o.rot || 0, id: o.id } : o.r !== undefined ? { x: o.x, z: o.z, hx: o.r, hz: o.r, rot: 0, id: o.id } : null);
const toLocal = (o, p) => { const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = p.x - o.x, dz = p.z - o.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; };
const toWorld = (o, l) => { const c = Math.cos(o.rot), s = Math.sin(o.rot); return { x: o.x + l.x * c + l.z * s, z: o.z - l.x * s + l.z * c }; };
const faceDist = (o, p) => { const l = toLocal(o, p); return Math.max(Math.abs(l.x) - o.hx, Math.abs(l.z) - o.hz); };

// 다리 a->b 가 넓힌 사각형(여유 m)과 겹치면 진입 t(0~1), 아니면 null
function hit(o, a, b, m) {
  const A = toLocal(o, a), B = toLocal(o, b), hx = o.hx + m - 0.01, hz = o.hz + m - 0.01;
  let t0 = 0, t1 = 1;
  for (const [p, q, h] of [[A.x, B.x, hx], [A.z, B.z, hz]]) {
    const d = q - p;
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) >= h) return null; continue; }
    let u = (-h - p) / d, v = (h - p) / d; if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 >= t1) return null;
  }
  return t0;
}
// 그 다리에서 이 장애물에 쓸 여유: 끝점이 이미 면에 붙어 있으면 줄이고, 너무 붙었으면 0(건너뜀)
function margin(o, a, b, m, sb) {
  let e = m; for (const p of [a, b]) { const d = faceDist(o, p); if (d < m) e = Math.min(e, d - 0.01); }
  return e < sb ? 0 : e;
}
const dtLen = (pts) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0);

// 장애물 하나를 도는 우회 점들(1점 우선, 없으면 같은 변 2점). 못 찾으면 null
function around(o, a, b, m, ok) {
  const cs = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([sx, sz]) => toWorld(o, { x: sx * (o.hx + m), z: sz * (o.hz + m) }));
  const clear = (p, q) => hit(o, p, q, m) === null;
  let best = null, bl = Infinity;
  for (const c of cs) if (ok(c.x, c.z) && clear(a, c) && clear(c, b)) { const l = dtLen([a, c, b]); if (l < bl) { bl = l; best = [c]; } }
  if (best) return best;
  for (let i = 0; i < 4; i++) for (const [c1, c2] of [[cs[i], cs[(i + 1) % 4]], [cs[(i + 1) % 4], cs[i]]]) {
    if (!ok(c1.x, c1.z) || !ok(c2.x, c2.z) || !clear(a, c1) || !clear(c1, c2) || !clear(c2, b)) continue;
    const l = dtLen([a, c1, c2, b]); if (l < bl) { bl = l; best = [c1, c2]; }
  }
  return best;
}

// 반환: [{x,z},...] 우회점(0개=직선 그대로), null=못 찾음(호출부는 직선 유지). opt.skip: 무시할 장애물 id, opt.ok(x,z): 우회점 허용
// opt.scale: 고양이 몸 크기 배율(성묘 0.85 이상 1). 그 아래 새끼면 여유를 비례해 줄인다
export function detour(obstacles, from, to, { skip = null, ok = () => true, scale = 1 } = {}) {
  const M0 = Math.max(DETOUR.minM, DETOUR.m * Math.min(1, (scale || 1) / DETOUR.adultScale)), SB = DETOUR.skipBelow;
  const obs = obstacles.map(dtBox).filter((o) => o && !(skip != null && o.id === skip));
  let pts = [{ x: from.x, z: from.z }, { x: to.x, z: to.z }];
  for (let it = 0; it <= DETOUR.maxIter; it++) {
    let found = null;
    for (let i = 0; i + 1 < pts.length && !found; i++) {
      let bt = Infinity;
      for (const o of obs) { const m = margin(o, pts[i], pts[i + 1], M0, SB); if (!m) continue; const t = hit(o, pts[i], pts[i + 1], m); if (t !== null && t < bt) { bt = t; found = { i, o, m }; } }
    }
    if (!found) return pts.slice(1, -1);
    if (it === DETOUR.maxIter) return null;
    const via = around(found.o, pts[found.i], pts[found.i + 1], found.m, ok);
    if (!via) return null;
    pts = [...pts.slice(0, found.i + 1), ...via, ...pts.slice(found.i + 1)];
    if (pts.length - 2 > DETOUR.maxPts) return null;
  }
  return null;
}

// 고양이 a 가 지금 자리에서 to 로 갈 때의 우회점들(없으면 []). 월드·장애물이 없는 시험용 가짜 world 도 허용. 직행 이동(숨기·비비기·내리기 후 이동)이 approach 와 같게 쓴다
export function detourVia(a, to, extra = {}) {
  const w = a.world || {}, r = 0.2 * Math.max(0.5, Math.min(1, (a.scale || 1) / DETOUR.adultScale)); // 허용 반경도 새끼는 줄인다(blocked 는 사각형에 r/2 를 씀: 0.1 이 우회 모서리 0.09 를 막지 않게)
  return detour(w.obstacles || [], a, to, { skip: a.layer, scale: a.scale, ok: (x, z) => !(w.blocked && w.blocked(x, z, r)), ...extra }) || [];
}
