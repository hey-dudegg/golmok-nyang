// core/prop_actions_more.js: prop_actions.js 가 25KB 를 넘어 나눈 새 지점 행동 (M23, 별행동 설계 2장)
// registerPropActions 가 PROP_ACTIONS 와 함께 ACTIONS 에 넣고 뺀다. 순환 import 는 호출 때만 쓰므로 안전하다.
import { BOUNDS, STEP } from './behavior.js';
import { pickSlot, pickApproach, PS, HOP, CRATE_TAIL } from './prop_common.js';
import { WALL, propClaim, propOccupant, propSlots, slotWorld } from './props.js';
import { clamp } from './util.js';
import { detourVia } from './detour.js';

const HIDE_NEAR = 3.0, FLEE_SPEED = 3.2;
const lookFx = (a, t) => { if (Math.floor(t * 0.3) !== a._lk) { a._lk = Math.floor(t * 0.3); a.lookRandom(); } };
const startle = (r) => STEP.pose('crouch', r.range(0.35, 0.6), { eL: 0.85, eR: 0.85, pupil: 1, puff: 0.6, tb: -0.3, tw: 0 });
// 숨을 곳 후보: 차 밑·캣타워 굴 중 접근점이 가까운 순. 시계 문맥(위치 없음)은 존재만 본다
const hideCands = (a) => ['underHide', 'towerDen'].map((act) => ({ act, S: pickSlot(a, act, { as: 'fleeHide' }) })).filter((c) => c.S);

// 상자 뛰쳐나오기 (M23-2b, 설계 3장): 상자 행동 끝맺음. HOP.bolt null=확률대로, 1=항상, 0=안 함
// 달리기 한 구간: 출발 순간 자리에서 소품 모서리 우회점을 잡아 지난다(M26-3b: 직행이면 상자 앞벽을 스치며 목이 벽 면을 지남)
const boltWalk = (p) => ({ start(a) { this.q = [...detourVia(a, p), p]; this.i = 0; this.t = 0; a.moveTo(this.q[0].x, this.q[0].z, FLEE_SPEED); },
  tick(a, dt) { this.t += dt; if (a.arrived && ++this.i < this.q.length) a.moveTo(this.q[this.i].x, this.q[this.i].z, FLEE_SPEED); return (a.arrived && this.i >= this.q.length) || this.t > 14; } });
const boltSteps = (a, r) => { const s = [STEP.track('crouch', r.range(0.4, 0.8), { pupil: 1, eL: 0.1, eR: 0.1, ...CRATE_TAIL }, { hp: [[0, 0], [0.15, -0.06], [0.3, 0]] }, { period: 0.3 }), PS.dismount(true)];
  for (let i = r.int(2, 3); i > 0; i--) { const p = a.randomPoint(r, 2.4); s.push(boltWalk(p)); }
  return [...s, STEP.pose('stand', 0.6), STEP.pose('sit', 2)]; };
export const crateExit = (a, r, pAdd = 0) => { const p = HOP.bolt ?? clamp(0.08 + a.p.playful * 0.3 + (a.kitten ? 0.15 : 0) + pAdd, 0, 0.55);
  return r() < p ? boltSteps(a, r) : [PS.dismount(false)]; };

// 담 위 앉기 (M23-3, 설계 5장): wallLoaf 슬롯 공유. 담 길이 방향으로 앉아 두리번, 가끔 엎드림. 꼬리는 담 밖으로 늘어뜨림
export const WALL_TAIL = { tb: -0.9, tc: 0.08, tcs: 0, ts: 0 };
const POT_TAIL = { tb: 0.6, tc: 0.1 }; // 화분 테두리에 걸친 꼬리
const CHAIR_TAIL = { tb: -0.3, tc: 0.08, tcs: 0, ts: 0 }; // 의자: 좌판 가장자리 위로 살짝 (바닥 안전망이 좌판 아래 꼬리를 몸 들림으로 보정하므로 WALL_TAIL(-0.9)보다 약하게)
const wallLook = (a, t) => { if (Math.floor(t / 8) !== a._lk) { a._lk = Math.floor(t / 8); a.lookRandom(); } if (a.rt(0.004, 'sb')) a.slowBlink(); };
const wallLie = (a, t) => { if (a.rt(0.003, 'sb')) a.slowBlink(); };

// 담 위 걷기 (M25-4a, 설계 2장): 담 위 두 지점(top0·top1)을 한 쌍으로 잡고 담 중심선을 따라 끝에서 끝까지 걷는다
const END_GAP = 0.28;
const wallPair = (a, S0) => { const S = S0 || (a.slot && a.slot.action === 'wallLoaf' && a.slot.state === 'on' ? a.slot.S : pickSlot(a, 'wallLoaf', { as: 'wallWalk' }));
  if (!S) return null; const T = propSlots('wallLoaf').find((q) => q.prop === S.prop && q.key !== S.key);
  const o = T && !a.clock && propOccupant(T.key); return T && (!o || o === a) ? { S, T } : null; };
const wallEnd = (S, sgn) => { const q = slotWorld(S.prop, { pos: [sgn * (WALL.l / 2 - END_GAP), 0], approach: [0, 0], y: WALL.h, id: 'end' }); return { x: clamp(q.x, BOUNDS.x0 + 0.05, BOUNDS.x1 - 0.05), z: clamp(q.z, BOUNDS.z0 + 0.05, BOUNDS.z1 - 0.05) }; };
const switchTop = (a) => { const sl = a.slot; if (!sl || sl.state !== 'on' || !sl.extra || !sl.extra.length) return; // 지금 위치에 가까운 top 으로 a.slot 을 갈아탄다(나머지는 extra)
  const o = propSlots('wallLoaf').find((q) => q.prop === sl.S.prop && q.key === sl.extra[0]); if (!o) return;
  if (Math.hypot(a.x - o.x, a.z - o.z) < Math.hypot(a.x - sl.S.x, a.z - sl.S.z) - 0.02) { const old = sl.key; sl.key = o.key; sl.S = o; sl.extra = [old]; } };
const wallGo = (e) => { const w = STEP.walk(e.x, e.z, 0.5, { timeout: 10 }); return { start(a) { w.start(a); }, tick(a, dt) { switchTop(a); return w.tick(a, dt); } }; }; // 걷는 내내 가까운 쪽으로 갈아타 끊겨도 가까운 접근점으로 내려온다
const claimPass = (a, T) => { if (!propClaim(T.key, a)) return; a.slot.extra = [T.key]; a.layer = a.slot.S.prop.id; };

export const MORE_ACTIONS = {
  fleeHide: { label: '깜짝 놀라 숨는 중',
    score: (a) => (hideCands(a).length ? 0.04 + (1 - a.p.bold) * 0.12 + (a.kitten ? 0.05 : 0) : 0),
    steps: (a, r) => {
      const start = [STEP.call((a) => a.say('!')), startle(r)];
      const cs = hideCands(a).map((c) => ({ ...c, d: Math.hypot(c.S.ax - a.x, c.S.az - a.z) })).filter((c) => c.d <= HIDE_NEAR).sort((p, q) => p.d - q.d);
      for (const c of cs) { // 가까운 쪽부터, 접근점이 막혔으면 다음 후보
        const P = pickApproach(a, c.act, { as: 'fleeHide', speed: FLEE_SPEED }); if (!P) continue;
        const { S, ap } = P, low = c.act === 'underHide';
        return [...start, STEP.face(Math.atan2(S.ax - a.x, S.az - a.z)), ...ap, PS.enter(S), STEP.pose(low ? 'hideLow' : 'loaf', r.range(4, 8), { eL: 0.6, eR: 0.6, puff: 0.3 }),
          STEP.pose('peek', r.range(6, 15), null, lookFx), PS.dismount(false)];
      }
      const p = a.farFrom(a.world.youPoint()); // 숨을 곳이 막혔으면 멀어져 웅크림
      return [...start, STEP.walk(p.x, p.z, FLEE_SPEED), STEP.pose('crouch', 2, { eL: 0.6, eR: 0.6 })];
    } },
  wallSit: { label: '담 위에 앉아 구경하는 중',
    stay: (a) => a.slot.action === 'wallLoaf' && a.slot.state === 'on', // 엎드려 있다가 일어나 앉기 (내려오지 않음, R-24)
    score: (a) => { const S = a.slot && a.slot.action === 'wallLoaf' && a.slot.state === 'on' ? { slot: {} } : pickSlot(a, 'wallLoaf', { as: 'wallSit' }); return S ? 0.15 + a.p.bold * 0.3 + a.p.playful * 0.2 + a.world.day * 0.2 : 0; },
    steps: (a, r) => {
      const tail = [STEP.pose('sit', r.range(10, 25), WALL_TAIL, wallLook)]; if (r() < 0.35) tail.push(STEP.pose('lie', r.range(6, 15), null, wallLie));
      if (a.slot && a.slot.action === 'wallLoaf') return [...tail, PS.dismount(false)]; // 이어서
      const P = pickApproach(a, 'wallLoaf', { as: 'wallSit' });
      if (!P) return [STEP.pose('sit', 2)];
      return [...P.ap, PS.mount(P.S), ...tail, PS.dismount(false)];
    } },
  perchSit: { label: '의자·화분에 올라앉은 중', // 높이 0.45·0.39 < 보닛 0.58 이라 via 없이 한 번에 오른다 (M25-4c, 별행동_M25_설계 3.3)
    score: (a) => (pickSlot(a, 'perchSit') ? 0.20 + a.p.bold * 0.2 + (1 - a.p.energy) * 0.2 + a.world.day * 0.1 : 0),
    steps: (a, r) => {
      const P = pickApproach(a, 'perchSit'); if (!P) return [STEP.pose('sit', 2)];
      const tail = P.S.prop.kind === 'pot' ? POT_TAIL : CHAIR_TAIL, st = [...P.ap, PS.mount(P.S), STEP.pose('sit', r.range(6, 14), tail, wallLook)];
      if (r() < 0.55) st.push(STEP.pose('loaf', r.range(10, 25), null, wallLie));
      return [...st, PS.dismount(false)];
    } },
  wallWalk: { label: '담 위를 걷는 중',
    stay: (a) => a.slot.action === 'wallLoaf' && a.slot.state === 'on',
    score: (a) => (wallPair(a) ? 0.10 + a.p.bold * 0.25 + a.p.energy * 0.15 : 0),
    steps: (a, r) => {
      const on = a.slot && a.slot.action === 'wallLoaf' && a.slot.state === 'on', P = on ? null : pickApproach(a, 'wallLoaf', { as: 'wallWalk' });
      const W = on ? wallPair(a) : P && wallPair(a, P.S); if (!W) return [STEP.pose('sit', 2)];
      const { S, T } = W, sg = S.slot.pos[0] > 0 ? 1 : -1, eT = wallEnd(S, -sg), eS = wallEnd(S, sg); // eT: 반대쪽 끝, eS: 오른 쪽 끝
      const st = [...(on ? [] : [...P.ap, PS.mount(P.S)]), STEP.call((a) => claimPass(a, T)), STEP.call((a) => { a.yawTarget = Math.atan2(eT.x - a.x, eT.z - a.z); }), STEP.pose('stand', 0.5)];
      for (let n = r() < 0.4 ? r.int(2, 4) : 1, e = eT; n > 0; n--, e = e === eT ? eS : eT) st.push(wallGo(e), STEP.pose('stand', r.range(0.8, 2), null, wallLook));
      st.push(STEP.call(switchTop));
      if (r() < 0.5) st.push(STEP.pose('sit', r.range(4, 10), WALL_TAIL, wallLook));
      return [...st, PS.dismount(false)];
    } },
};
