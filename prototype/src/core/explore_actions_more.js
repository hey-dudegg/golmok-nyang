// core/explore_actions_more.js: 낙엽 쫓기 leafChase (M25-5b, 별행동_M25_설계 5장). 낙엽 위치는 core/critters.js leafAt(path, 경과 t)만의 함수(D-19).
// 대상은 행동이 시작될 때만 생기고(a.critter), 모든 단계를 lcWrap 으로 감싸 tick 마다 t 를 올려 갱신한다. 점수 편향은 clock.js EMO_BIAS.
import { ACTIONS, BOUNDS, STEP } from './behavior.js';
import { leafAt, flyAt } from './critters.js';

const lcBlocked = (a, x, z) => !!(a.world.blocked && a.world.blocked(x, z, 0.1));
const lcUpd = (a, dt) => { // 낙엽·나비 시간·위치·사라짐 갱신 (행동이 끝나거나 끊기면 critter 는 render 가 fade 로 숨김)
  const c = a.critter; if (!c || (c.kind !== 'leaf' && c.kind !== 'fly')) return;
  c.t += dt; Object.assign(c, c.kind === 'fly' ? flyAt(c.path, c.t) : leafAt(c.path, c.t));
  if (c.fading != null) { c.fading += dt; c.fade = Math.max(0, 1 - c.fading / 1.5); if (c.fading >= 1.5) a.critter = null; }
};
const lcWrap = (s) => ({ start(a) { s.start(a); }, tick(a, dt) { lcUpd(a, dt); return s.tick(a, dt); } });
function lcPath(a, r) { // 시작점·바람 2~3번(막히면 그 자리에서 끝냄)
  const dir0 = r.chance(0.5) ? 1 : -1, d = r.range(1.6, 2.2);
  let dir = dir0; if (a.x - dir * d < BOUNDS.x0 + 0.1 || a.x - dir * d > BOUNDS.x1 - 0.1) dir = -dir;
  const x0 = Math.min(BOUNDS.x1, Math.max(BOUNDS.x0, a.x - dir * d)), z0 = Math.min(BOUNDS.z1, Math.max(BOUNDS.z0, a.z + r.range(0.3, 0.7)));
  const gusts = []; let t = r.range(0.6, 1.0), x = x0, n = r.int(2, 3);
  for (let i = 0; i < n; i++) {
    const dur = r.range(1.0, 1.8); let dist = r.range(0.5, 1.0);
    while (dist > 0.05 && (lcBlocked(a, x + dir * dist, z0) || x + dir * dist < BOUNDS.x0 || x + dir * dist > BOUNDS.x1)) dist -= 0.1;
    if (dist <= 0.05) break;
    gusts.push([t, dur, dist]); x += dir * dist; t += dur + r.range(0.8, 2.5);
  }
  if (!gusts.length) gusts.push([t, 1.0, 0.05]);
  return { x0, z0, dir, gusts };
}
const lcSpawn = (path) => STEP.call((a) => { const c = { kind: 'leaf', path, t: 0, fade: 1, fading: null, headPt: () => ({ x: c.x, y: c.y, z: c.z }) }; Object.assign(c, leafAt(path, 0)); a.critter = c; a.lookAt = c; });
const lcDrop = () => STEP.call((a) => { if (a.critter) a.critter.fading = 0; a.lookAt = null; });
const lcStalk = (endT, minDur) => ({ // 바람이 멈출 때까지(endT) 웅크려 엉덩이 흔들기
  start(a) { a.setPose('crouch', { eL: 0, eR: 0 }); this.t = 0; },
  tick(a, dt) { this.t += dt; if (this.t > 0.5) { a.ov.hr = Math.sin(this.t * 15) * 0.09; a.ov.hy = Math.sin(this.t * 15) * 0.06; } return this.t >= minDur && a.critter && a.critter.t >= endT; } });
const lcChase = (timeout, near) => ({ // 낙엽 쪽으로 다가가기: 낙엽이 0.05 이상 움직이면 목표 갱신, 가까워지거나 timeout 이면 끝(detour 안 씀)
  start(a) { this.t = 0; const c = a.critter; this.n = near * (a.scale || 1); this.tx = c.x; this.tz = c.z; a.moveTo(c.x, c.z, 1.3 * (0.7 + 0.3 * (a.scale || 1))); },
  tick(a, dt) { this.t += dt; const c = a.critter; if (!c) return true;
    if (Math.hypot(c.x - this.tx, c.z - this.tz) > 0.05) { this.tx = c.x; this.tz = c.z; a.moveTo(c.x, c.z, 1.3 * (0.7 + 0.3 * (a.scale || 1))); }
    return Math.hypot(c.x - a.x, c.z - a.z) <= this.n || a.arrived || this.t > timeout; } });
const lcSwat = (right) => { const f = [[0, 0], [0.12, -0.9], [0.25, 0]], e = [[0, 0], [0.12, 0.4], [0.25, 0]]; return right ? { frs: f, fre: e } : { fls: f, fle: e }; };

// 나비 뛰어오르기 butterflyLeap (M25-5c, 설계 6.4): 낮에만. 나비 경로는 flyAt(path, t) 만의 함수. 점프는 나비 y 가 낮은 때, 뛰는 순간 tDodge 를 적어 나비가 위로 피한다
const flySpawn = () => STEP.call((a) => { const r = a.r, d = r.range(0.5, 0.8), cx = Math.min(BOUNDS.x1 - 0.4, Math.max(BOUNDS.x0 + 0.4, a.x + Math.sin(a.yaw) * d)), cz = Math.min(BOUNDS.z1 - 0.2, Math.max(BOUNDS.z0 + 0.2, a.z + Math.cos(a.yaw) * d));
  const path = { cx, cz, h0: r.range(0.35, 0.55), φ1: r.range(0, 6.28), φ2: r.range(0, 6.28), tIn: 2, tOut: Infinity, tDodge: null, side: r.chance(0.5) ? 1 : -1 };
  const c = { kind: 'fly', path, t: 0, fade: 1, fading: null, headPt: () => ({ x: c.x, y: c.y, z: c.z }) }; Object.assign(c, flyAt(path, 0)); a.critter = c; a.lookAt = c; });
const flyChatter = (a, t) => { a.ov.mouth = 0.15 * (0.5 + 0.5 * Math.sin(t * 20)); a.ov.tw = 0.1 + Math.sin(t * 5) * 0.1; }; // 입 떨기·꼬리 끝 흔들기
const flyLow = (maxT) => ({ start() { this.t = 0; }, tick(a, dt) { this.t += dt; const c = a.critter; return !c || this.t >= maxT || (this.t > 0.2 && Math.sin(2.2 * c.t) < -0.5); } }); // 나비가 낮아질 때까지
const flyJump = () => STEP.call((a) => { if (a.critter && a.critter.path) a.critter.path.tDodge = a.critter.t; a.pounce(0.05, { h: 0.28, dur: 0.6 }); });
const flyExit = () => STEP.call((a) => { if (a.critter && a.critter.path) a.critter.path.tOut = a.critter.t; });
const flyEnd = () => STEP.call((a) => { a.critter = null; a.lookAt = null; });

export const LEAF_ACTIONS = {
  leafChase: { label: '낙엽 쫓는 중', score: (a) => 0.04 + a.p.playful * 0.10 + (a.kitten ? 0.10 : 0) + a.B * 0.05,
    steps: (a, r) => { const path = lcPath(a, r), seq = [lcSpawn(path), STEP.pose('sit', 0.6, { eL: 0, eR: 0 })];
      path.gusts.forEach(([t0, dur], i) => {
        seq.push(lcStalk(t0 + dur, i ? 0.6 : 1.0 + r() * 0.6), lcChase(6, 0.32), STEP.call((a) => { if (a.critter) a.yawTarget = a.yawTo(a.critter); }), STEP.wait(0.25),
          STEP.call((a) => { const c = a.critter; a.pounce(c ? Math.min(0.22, Math.max(0.05, Math.hypot(c.x - a.x, c.z - a.z) - 0.08)) : 0.22); }), STEP.wait(0.6), STEP.track('crouch', 0.9, null, lcSwat(r.chance(0.5)), { period: 0.45 }));
      });
      seq.push(lcDrop(), STEP.pose('sit', r.range(1.5, 3)));
      if (r.chance(0.3)) seq.push(...ACTIONS.groom.steps(a, r));
      return seq.map(lcWrap); } },
  butterflyLeap: { label: '나비 잡으려 뛰는 중', score: (a) => (a.world.day > 0.5 ? 0.03 + a.p.playful * 0.08 + (a.kitten ? 0.08 : 0) : 0),
    steps: (a, r) => { const seq = [flySpawn(), STEP.pose('sit', 2.0), STEP.pose('sit', r.range(1.5, 3), null, flyChatter)];
      for (let n = r.chance(0.5) ? 2 : 1, i = 0; i < n; i++) {
        const up = r.chance(0.6);
        if (up) seq.push(STEP.pose('stand', 0.4), STEP.track('rearUp', r.range(1.2, 2.0), null, { fls: [[0, 0], [0.25, -0.35], [0.5, 0]], frs: [[0, -0.35], [0.25, 0], [0.5, -0.35]] }, { period: 0.5 }));
        if (!up || r.chance(0.5)) seq.push(...(up ? [STEP.pose('stand', 0.3)] : []), STEP.pose('crouch', 0.5), flyLow(3), flyJump(), STEP.wait(0.7), STEP.pose('sit', 1.0));
        else seq.push(STEP.pose('stand', 0.4), STEP.pose('sit', 0.6)); // 뒷발로 선 뒤에도 stand 를 거쳐 앉는다
      }
      seq.push(flyExit(), STEP.pose('sit', 2.5), flyEnd());
      return seq.map(lcWrap); } },
};
Object.assign(ACTIONS, LEAF_ACTIONS);
