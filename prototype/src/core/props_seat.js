// core/props_seat.js: 의자(chair)·화분(pot) 크기·지점·배치 (M25-4b, 별행동_M25_설계 3.1~3.2). props.js 25KB 한도라 따로 둔다.
// props.js 를 import 하지 않는다(순환 방지): seatLayout 이 필요한 도구는 props.js 가 인자(env)로 넘긴다.
import { makeRng } from './util.js';

export const CHAIR = { l: 0.46, w: 0.42, seatY: 0.45, back: 0.38, leg: 0.04 }; // 1인 거리 의자: 좌판 두께 0.04, 등받이는 뒤(-z)
export const POT = { r: 0.25, h: 0.42, soil: 0.39 }; // 풀 포기 화분: 흙이 테두리보다 0.03 낮다
export const SEAT_KINDS = {
  chair: { label: '거리 의자', size: { l: CHAIR.l, w: CHAIR.w, h: CHAIR.seatY + CHAIR.back }, hx: CHAIR.l / 2, hz: CHAIR.w / 2, themes: ['park', 'alley', 'market'],
    slots: [{ id: 'seat', mode: 'on', action: 'perchSit', pos: [0, 0.03], y: CHAIR.seatY, poses: ['sit', 'loaf'], cap: 1, inset: 0.06, approach: [0, CHAIR.w / 2 + 0.17], shade: 0, warm: 0.5, tag: 'perch', shadowMax: 0.2 }] },
  pot: { label: '큰 화분', size: { l: POT.r * 2, w: POT.r * 2, h: POT.h }, hx: POT.r, hz: POT.r, themes: ['park', 'alley', 'market'],
    slots: [{ id: 'in', mode: 'on', action: 'perchSit', pos: [0, 0], y: POT.soil, poses: ['sit', 'loaf'], cap: 1, inset: 0.05, approach: [0, POT.r + 0.17], shade: 0, warm: 0.4, tag: 'perch', shadowMax: 0.18 }] },
};
// 테마별 [화분 확률, 의자 확률]. 한 장면에 하나만 (한 번 굴려 구간으로 고름)
const ODDS = { park: { chair: 0.60, pot: 0.15 }, alley: { chair: 0.15, pot: 0.40 }, market: { chair: 0.20, pot: 0.35 } };
export const SEAT_KEEP = 0.2; // 접근점 둘레 비움(m)
export const SEAT_BOX = { x0: -2.0, x1: 2.0, z0: -1.2, z1: -0.4 };
// env: { kinds, slotWorld, isFree, nearestFree, OBJ_GAP, BOUNDS }, existing: 이미 놓인 오브젝트들(접근점 둘레를 비움)
export function seatLayout({ theme, code, obstacles, force, existing }, env) {
  const { kinds, slotWorld, isFree, nearestFree, OBJ_GAP, BOUNDS } = env, r = makeRng('props:seat:' + ((force && force.code) || code));
  const fc = force && force.chair && typeof force.chair === 'object' ? force.chair : null, fp = force && force.pot && typeof force.pot === 'object' ? force.pot : null;
  if (fc || fp) { const f = fc || fp, kind = fc ? 'chair' : 'pot'; return [{ id: kind + '0', kind, x: f.x, z: f.z, rot: 0, dir: 1 }]; }
  if (force && force.x !== undefined && force.z !== undefined) return [];
  if (existing.length >= 4) return []; // 자연 배치 합 4개 한도 (D-131): 이미 4개면 놓지 않는다
  const o = ODDS[theme], u = r(); if (!o) return [];
  const kind = u < o.chair ? 'chair' : u < o.chair + o.pot ? 'pot' : null; if (!kind) return [];
  const K = kinds[kind], x = r.range(SEAT_BOX.x0, SEAT_BOX.x1), z = r.range(SEAT_BOX.z0, SEAT_BOX.z1), keep = { r: SEAT_KEEP - OBJ_GAP }, obs = [...obstacles];
  for (const p of existing) for (const s of kinds[p.kind].slots) { const q = slotWorld(p, s); obs.push({ ...keep, x: q.ax, z: q.az }); }
  const okAp = (px, pz) => { const q = slotWorld({ x: px, z: pz, rot: 0, dir: 1 }, K.slots[0]); return q.ax >= BOUNDS.x0 && q.ax <= BOUNDS.x1 && q.az <= BOUNDS.z1 && isFree({ ...keep, x: q.ax, z: q.az }, obs, OBJ_GAP); };
  const f = nearestFree({ hx: K.hx, hz: K.hz, rot: 0 }, obs, x, z, SEAT_BOX, 0.05, OBJ_GAP, okAp);
  return f ? [{ id: kind + '0', kind, x: f.x, z: f.z, rot: 0, dir: 1 }] : [];
}
