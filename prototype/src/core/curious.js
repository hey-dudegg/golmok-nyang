// core/curious.js: 새로 놓인 선물 상자에 대한 호기심 (M26-33). 순수 로직 (three·DOM 없음)
// 누가 무엇을 할지는 상자 id·seed, 고양이 id·성격으로만 정해 기기마다 같다. 교감·모자 장면 중인 고양이와 만남에 참여하는 고양이(a.enc)만 그 기기에서 빠진다(남에게 넘기지 않음).
// 일정·행동 점수·배치는 바꾸지 않는다: 반응(isReaction)으로 잠깐 덮고, 끝나면 clockTick 이 일정으로 돌려보낸다.
import { BOUNDS, STEP } from './behavior.js';
import { CRATE_TAIL, PS, approach, pickSlot } from './prop_common.js';
import { CRATE, GIFT, PROPS } from './props.js';
import { angDiff, clamp, hashStr } from './util.js';

export const CURIOUS = { away: 0.42, key: 'boxCurious', label: '새 상자를 살펴보는 중', max: 2, limit: 12.2, freshMs: 30000, reach: 0.25 };
export const SLEEP_KEYS = new Set(['nap', 'sideNap', 'crateNap']);

// cats: [{ id, p: { bold, playful }, kitten, asleep }] -> { id: { kind: 'sleep'|'ignore'|'wary'|'watch'|'approach', rank?, then?: 'sniff'|'paw'|'enter' } }
export function curiousPlan(box, cats) {
  const u = (salt, id) => hashStr(`cur:${box.id}:${box.seed}:${salt}:${id}`) / 4294967296, out = {}, near = [];
  for (const c of cats) {
    if (c.asleep) { out[c.id] = { kind: 'sleep' }; continue; }
    const { bold, playful } = c.p, wa = 0.55 + playful * 0.25 + bold * 0.1, ww = 0.05 + (1 - bold) * 0.45, wi = 0.05 + (1 - playful) * 0.25;
    const k = u('kind', c.id) * (wa + ww + wi);
    out[c.id] = { kind: k < wa ? 'approach' : k < wa + ww ? 'wary' : 'ignore' };
    if (k < wa) near.push(c);
  }
  near.sort((a, b) => u('rank', a.id) - u('rank', b.id) || (a.id < b.id ? -1 : 1)).forEach((c, i) => {
    if (i >= CURIOUS.max) { out[c.id] = { kind: 'watch' }; return; }
    const paw = 0.2 + c.p.playful * 0.25, enter = 0.15 + c.p.playful * 0.15 + (c.kitten ? 0.25 : 0), k = u('then', c.id);
    const then = k < paw ? 'paw' : k < paw + enter ? (i === 0 ? 'enter' : 'paw') : 'sniff'; // 안은 한 자리: 둘째는 앞발까지
    out[c.id] = { kind: 'approach', rank: i, then };
  });
  return out;
}

const free = (a) => !(a.hidden || a.guest || a.ext || a.enc || a.manual || a.override || a.isReaction || a.hop || a.jump);
const liveBox = (boxId) => PROPS.layout.find((p) => p.id === GIFT.id && !p.gone && p.boxId === boxId);
const face = (a, P) => Math.atan2(P.x - a.x, P.z - a.z);

// 고개·귀를 상자로. 몸은 많이 돌아서 있을 때만 튼다
const gaze = (P, delay, dur) => ({
  start(a) { this.t = 0; this.on = false; },
  tick(a, dt) {
    this.t += dt;
    if (!this.on && this.t >= delay) { this.on = true; a.setPose('sit', { eL: 0, eR: 0, pupil: 0.9 }); a.earTwitch(0); a.earTwitch(1);
      if (Math.abs(angDiff(a.yaw, face(a, P))) > 0.8) a.yawTarget = face(a, P); }
    if (this.on) { a.lookPt = P; a.lookAtYou = 0; }
    return this.t >= delay + dur;
  },
});
const watch = (P, pose, dur, extra) => STEP.pose(pose, dur, extra, (a) => { a.lookPt = P; a.lookAtYou = 0; });
const turnTo = (P) => STEP.call((a) => { a.yawTarget = face(a, P); a.lookPt = null; });
const boxSniff = () => STEP.pose('crouch', 2.2, { np: 0.1, hdp: -0.05 }, (a, t) => { a.ov.hdp = Math.sin(t * 16) * 0.025; });
const boxPaw = () => STEP.pose('sit', 1.8, { eL: 0.05, eR: 0.05, pupil: 0.95 }, (a, t) => { const k = t < 1.4 ? Math.max(0, Math.sin(t * 7)) : 0; a.ov.frs = -1.0 * k; a.ov.fre = -0.25 * k; a.ov.hdp = 0.15; });

// 다가갈 때 걸음: 멀수록 빠르게 (약 4.5초 안에 닿게)
const paceTo = (a, x, z) => clamp(Math.hypot(x - a.x, z - a.z) / (0.26 * (0.65 + 0.35 * a.scale) * 4.5), 1.5, 3);
// 자리를 뜨기 전에 상자에서 곧장 물러난다(돌아설 때 몸이 상자를 뚫지 않게). 상자를 보고 있으면 뒷걸음
const leave = (box) => ({
  start(a) {
    this.t = 0;
    const dx = a.x - box.x, dz = a.z - box.z, ex = Math.abs(dx) - CRATE.l / 2, ez = Math.abs(dz) - CRATE.w / 2, side = ex > ez, gap = side ? ex : ez;
    this.skip = gap >= CURIOUS.away; if (this.skip) return;
    const d = CURIOUS.away - gap; let x = clamp(a.x + (side ? Math.sign(dx || 1) * d : 0), BOUNDS.x0, BOUNDS.x1);
    const z = clamp(a.z + (side ? 0 : Math.sign(dz || 1) * d), BOUNDS.z0, BOUNDS.z1), tight = !side && Math.abs(z - a.z) < d - 0.05;
    if (tight) x = a.x + (a.x > 0 ? -0.45 : 0.45); // 앞이 담·화면 끝이라 물러날 자리가 모자라면 상자 면을 따라 옆으로 빠진다
    const back = !tight && Math.abs(angDiff(a.yaw, face(a, box))) < Math.PI / 2;
    if (back) a.yawTarget = face(a, box);
    a.moveTo(x, z, 1.2, { back });
  },
  tick(a, dt) { this.t += dt; return this.skip || a.arrived || this.t > 1.8; },
});
// 옆자리: 가까운 쪽부터, 막히지 않은 곳
function sideSteps(a, box) {
  const off = CRATE.l / 2 + CURIOUS.reach, xs = [box.x - off, box.x + off].sort((p, q) => Math.abs(p - a.x) - Math.abs(q - a.x));
  for (const x of xs) {
    if (x < BOUNDS.x0 || x > BOUNDS.x1) continue;
    const ap = approach(a, { ax: x, az: box.z, key: GIFT.id + ':side' + (x < box.x ? 'L' : 'R'), prop: box }, paceTo(a, x, box.z));
    if (ap) return ap;
  }
  return null;
}
// 상자 앞(지점 접근점) 또는 옆으로 가서 냄새 맡고, 건드리거나 들어간다
function nearSteps(a, box, P, q) {
  // 냄새 맡는 자리는 지점 접근점(면에서 0.17)보다 조금 뒤: 머리가 상자 벽·날개를 뚫지 않게. 들어갈 때는 같은 지점(S)으로 뛰어오른다
  const S = q.rank === 0 ? pickSlot(a, 'crateSit', { gift: true, as: CURIOUS.key }) : null;
  const az = Math.min(box.z + CRATE.w / 2 + CURIOUS.reach, BOUNDS.z1);
  const front = S && approach(a, { ...S, ax: box.x, az }, paceTo(a, box.x, az));
  const ap = front || sideSteps(a, box);
  if (!ap) return [watch(P, 'sit', 4)];
  const out = [...ap, turnTo(P), boxSniff()];
  if (q.then === 'enter' && front) return [...out, PS.enter(S), STEP.pose('sit', 2, CRATE_TAIL), PS.dismount(false), leave(box)];
  if (q.then !== 'sniff') out.push(boxPaw());
  return [...out, watch(P, 'sit', 1), leave(box)];
}
// 조금 물러나 귀를 반쯤 눕히고 지켜본다
function warySteps(a, box, P) {
  const d = Math.hypot(a.x - box.x, a.z - box.z) || 1, s = [turnTo(P)];
  if (d < 1.1) {
    const x = clamp(a.x + (a.x - box.x) / d * 0.3, BOUNDS.x0, BOUNDS.x1), z = clamp(a.z + (a.z - box.z) / d * 0.3, BOUNDS.z0, BOUNDS.z1);
    if (!(a.world.blocked && a.world.blocked(x, z, 0.2))) s.push(STEP.walk(x, z, 0.8, { back: true, timeout: 3 }));
  }
  return [...s, watch(P, 'crouch', 4.5, { eL: 0.55, eR: 0.55, pupil: 0.9, tw: 0.12 }), watch(P, 'sit', 2, { eL: 0.2, eR: 0.2 })];
}

// 상자가 장면에 놓인 직후 한 번. o: { busy: 교감·모자 장면 중인 고양이(agent) }. 만남 참여는 a.enc 로 거른다. 반환: [{ id, kind, rank?, then? }] 실제로 반응한 고양이
export function curiousStart(agents, box, o = {}) {
  const list = agents.filter((a) => !a.guest);
  const plan = curiousPlan({ id: box.boxId, seed: box.seed }, list.map((a) => ({ id: a.cat.id, p: a.p, kitten: a.kitten, asleep: SLEEP_KEYS.has(a.action) })));
  const P = { x: box.x, y: CRATE.h * 0.6, z: box.z }, done = [];
  for (const a of list) {
    const q = plan[a.cat.id];
    if (a === o.busy || !free(a)) continue;
    if (q.kind === 'sleep') { a.earTwitch(0); a.earTwitch(1); done.push({ id: a.cat.id, ...q }); continue; } // 자는 고양이는 귀만
    if (a.slot) continue; // 지점 위·안: 내려오지 않는다
    a.action = a.lastAction = CURIOUS.key; a.label = CURIOUS.label; a.isReaction = true; // action 을 먼저: approach 의 giftMark 가 읽는다
    a.step = null; a.move = null; a.arrived = true; a.lookAtYou = 0; if (a.critter) { a.critter = null; a.lookAt = null; }
    const u = hashStr('cur:' + box.boxId + ':lag:' + a.cat.id) / 4294967296;
    const rest = q.kind === 'approach' ? nearSteps(a, box, P, q) : q.kind === 'wary' ? warySteps(a, box, P) : q.kind === 'watch' ? [watch(P, 'sit', 4 + u * 3)] : [];
    a.steps = [gaze(P, u * 0.4, 1.1 + u * 0.6), ...rest, STEP.call((c) => { c.lookPt = null; })];
    a.cur = { boxId: box.boxId, until: a.time + CURIOUS.limit };
    a.world.onLabel && a.world.onLabel(a);
    done.push({ id: a.cat.id, ...q });
  }
  return done;
}

// 매 프레임: 시간 초과·상자가 사라짐이면 정리. 다른 반응·만남이 가져갔으면 손을 뗀다
export function curiousTick(a) {
  const c = a.cur; if (!c) return;
  if (a.enc || a.hidden || !a.isReaction || a.lastAction !== CURIOUS.key || (!a.step && !a.steps.length)) { a.cur = null; return; }
  const box = liveBox(c.boxId);
  if (a.time < c.until && box) return;
  if (a.slot && a.slot.state === 'entering') return; // 벽을 넘는 중에는 끊지 않는다
  a.steps = [...(a.slot ? [PS.dismount(true)] : []), ...(box ? [leave(box)] : [])]; a.step = null; a.move = null; a.arrived = true; a.lookPt = null; a.cur = null;
}
