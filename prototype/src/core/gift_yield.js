// 선물 상자 비켜 주기 (M26-30): 상자 자리는 code·seed 로 고정(D-131)이라 고양이가 비킨다. 순수 함수 (three·DOM 없음)
// 문제 겹침 = 서기·걷기·앉기·눕기 중 몸통(꼬리 제외)이 상자를 뚫는 것. 의도한 접촉 = 상자 지점 점유·안/위·뛰어넘기·상자 접근점에서 그 행동 중
import { detour } from './detour.js';
import { BOUNDS } from './behavior.js';
import { GIFT, rectPush } from './props.js';
import { clamp } from './util.js';

// 몸통 실측(어른, 코~엉덩이): 앞 0.27 · 뒤 0.20 · 반폭 0.106. 몸 크기(scale)에 비례
export const BODY = { back: -0.10, front: 0.165, r: 0.105, lieR: 0.2 };
export const CLEAR = 0.29;   // 몸 중심이 상자 면에서 이만큼 떨어지면 어느 방향을 봐도 닿지 않는다
export const HOME_R = 0.25;  // blocked(r) 의 r 이 이 이상이면(일정의 자리 고르기) 선물 상자는 CLEAR 만큼 띄운다. 접근점 검사(0.2)는 그대로
const WALK_M = 0.14;         // 걸어서 지나갈 때 우회 사각형을 넓히는 폭(성묘)
const NUDGE = 0.2;           // 걷는 중 남은 겹침을 밀어내는 속도(m/s)
const AP_R = 0.2;            // 접근점에서 이 안이면 의도한 접촉

// 상자 면까지 몸통이 파고든 깊이(m, 0 이하면 안 닿음)와 빠져나갈 방향
export function giftOverlap(a, o) {
  const s = a.scale, lie = Math.abs((a.pq && a.pq.goal && a.pq.goal.hr) || 0) > 0.6, r = (lie ? BODY.lieR : BODY.r) * s;
  let depth = -1, nx = 0, nz = 0;
  for (let i = 0; i <= 4; i++) {
    const k = (BODY.back + (BODY.front - BODY.back) * i / 4) * s, px = a.x + Math.sin(a.yaw) * k, pz = a.z + Math.cos(a.yaw) * k;
    const q = rectPush(o, px, pz, r); if (!q) continue;
    const d = Math.hypot(q.x - px, q.z - pz); if (d > depth) { depth = d; nx = (q.x - px) / (d || 1); nz = (q.z - pz) / (d || 1); }
  }
  return { depth, nx, nz };
}

// 접근점을 기억해 둔다 (prop_common.approach 가 선물 상자일 때 부른다)
export const giftMark = (a, S) => { a.giftAp = S.prop.id === GIFT.id ? { x: S.ax, z: S.az, act: a.action } : null; };
export function giftContact(a) {
  if (a.hidden || a.y >= 0.2 || a.hop || a.layer === GIFT.id || (a.slot && a.slot.S.prop.id === GIFT.id)) return true;
  const p = a.giftAp; return !!p && p.act === a.action && Math.hypot(a.x - p.x, a.z - p.z) < AP_R;
}

// 상자에서 벗어난 가장 가까운 자리 (4면 중 막히지 않은 곳). 없으면 null
export function clearSpot(a, o) {
  const m = CLEAR * a.scale + 0.01, w = a.world, out = [];
  for (const [x, z] of [[o.x - o.hx - m, a.z], [o.x + o.hx + m, a.z], [a.x, o.z - o.hz - m], [a.x, o.z + o.hz + m]]) {
    const q = rectPush(o, x, z, m - 0.01) || { x, z };
    if (q.x < BOUNDS.x0 || q.x > BOUNDS.x1 || q.z < BOUNDS.z0 || q.z > BOUNDS.z1 || (w.blocked && w.blocked(q.x, q.z, 0.2))) continue;
    out.push({ x: q.x, z: q.z, d: Math.hypot(q.x - a.x, q.z - a.z) });
  }
  return out.sort((p, q) => p.d - q.d)[0] || null;
}

// 멈춰 있는 고양이를 걸어서 비키게 한다. 하던 단계는 걸어간 뒤 자세를 되찾아 이어 간다
export function stepAside(a, o) {
  if (a.enc || (a._aside && (a.step === a._aside || a.steps.includes(a._aside)))) return;
  const q = clearSpot(a, o); if (!q) return;
  const cur = a.step, goal = a.pq.goal;
  const walk = { start(c) { c.moveTo(q.x, q.z, 1); this.t = 0; }, tick(c, dt) { this.t += dt; if (!c.arrived && this.t <= 6) return false; c.move = null; c.arrived = true; c.setTarget(goal); return true; } };
  a._aside = walk;
  a.steps = [walk, ...(cur ? [{ start() {}, tick: (c, dt) => cur.tick(c, dt) }] : []), ...a.steps]; a.step = null;
}

// 놓기 전: 상자가 놓일 자리에 걸친 고양이를 비키게 하고, 아직 남아 있으면 true
export function giftClearFor(agents, o) {
  let busy = false;
  for (const a of agents) {
    if (a.hidden || a.y >= 0.2 || giftOverlap(a, o).depth <= 0) continue;
    busy = true; if (!a.move || a.arrived) stepAside(a, o);
  }
  return busy;
}

const boxOf = (a) => (a.world && a.world.obstacles ? a.world.obstacles.find((o) => o.id === GIFT.id) : null);

// 매 프레임: 멈춘 고양이는 걸어서 비키고, 걷는 고양이의 남은 겹침은 천천히 밀어낸다
export function giftYieldTick(a, dt) {
  const o = boxOf(a); if (!o || giftContact(a)) return;
  const h = giftOverlap(a, o); if (h.depth <= 0.02) return;
  const moving = a.move && !a.arrived;
  if (!moving && !a.enc) return stepAside(a, o);
  const k = Math.min(h.depth, NUDGE * dt); a.x = clamp(a.x + h.nx * k, BOUNDS.x0, BOUNDS.x1); a.z = clamp(a.z + h.nz * k, BOUNDS.z0, BOUNDS.z1);
}

// 걷는 목표: 상자 안·가까이의 목적지는 바깥으로 옮기고, 상자를 지나야 하면 돌아가는 다음 점을 돌려준다
export function giftSteer(a, M) {
  const o = boxOf(a); if (!o || a.layer === GIFT.id || a.y >= 0.2) return M;
  const ap = a.giftAp, toAp = !!ap && ap.act === a.action && Math.hypot(M.x - ap.x, M.z - ap.z) < 0.05;
  if (!toAp) { const q = rectPush(o, M.x, M.z, CLEAR * a.scale); if (q) { M.x = clamp(q.x, BOUNDS.x0, BOUNDS.x1); M.z = clamp(q.z, BOUNDS.z0, BOUNDS.z1); } }
  const e = WALK_M * a.scale, via = detour([{ ...o, hx: o.hx + e, hz: o.hz + e }], a, M, { scale: a.scale });
  return (via && via.find((p) => Math.hypot(p.x - a.x, p.z - a.z) > 0.04)) || M;
}
