// render/wear_view.js: 아이템 붙이기·떼기·날리기·흐려지기·정리 (M26-32 W3). 장면 시간표는 sim/wear_scene.js.
// sync(agents, want): 0.25초마다 불러 "있어야 할 모습"(want(agent) → 아이템 키|null)과 지금 모습을 맞춘다. update(dt): 매 프레임.
import * as THREE from 'three';
import { ITEMS } from '../core/items.js';
import { FIT, SHAPES, TILT } from './item_shapes.js';

export const WEAR_LIE_S = 3, WEAR_FADE_S = 1;
const GRAV = 3.2; // 날아가는 모자의 중력(작은 천 조각이라 조금 느리게)

export function createWearView({ scene }) {
  const worn = new Map();  // agent → { item, obj, fade: null|{t, mats} }
  const loose = new Set(); // 머리에서 떨어진 것: { obj, t, T, p0, v, floor, e0, e1, landed, mats }

  const build = (agent, key) => {
    const it = ITEMS[key], make = it && SHAPES[it.shape], head = agent.v && agent.v.rig && agent.v.rig.head;
    if (!make || !head) return null;
    const obj = make(), d = agent.v.dim, g = agent.cat.g;
    const f = FIT[it.shape]({ furLen: g.furLen, fluff: d.fluff, head: d.head, ear: d.ear, face: d.face });
    obj.position.set(f.x, f.y, f.z); obj.scale.setScalar(f.scale); obj.rotation.set(...TILT[it.shape]);
    head.add(obj);
    return obj;
  };
  // 흐리게 하려면 재료를 따로 가져야 한다(공유 재료는 그대로). 다 흐려지면 drop 이 지운다
  const ownMats = (obj) => {
    const by = new Map();
    obj.traverse((o) => {
      if (!o.material) return;
      if (!by.has(o.material)) { const m = o.material.clone(); m.transparent = true; by.set(o.material, m); }
      o.material = by.get(o.material);
    });
    return [...by.values()];
  };
  const drop = (rec) => { if (rec.obj.parent) rec.obj.parent.remove(rec.obj); if (rec.mats) rec.mats.forEach((m) => m.dispose()); if (rec.fade) rec.fade.mats.forEach((m) => m.dispose()); };
  const detach = (agent) => { const r = worn.get(agent); if (r) { drop(r); worn.delete(agent); } };
  const attach = (agent, key) => {
    const cur = worn.get(agent);
    if (cur && cur.item === key && !cur.fade) return true;
    detach(agent);
    const obj = build(agent, key); if (!obj) return false;
    worn.set(agent, { item: key, obj, fade: null }); return true;
  };

  const V = {
    attach, detach,
    wearing: (agent) => { const r = worn.get(agent); return r && !r.fade ? r.item : null; },
    looseCount: () => loose.size,
    // 조용히 흐려지며 벗겨진다(착용 시간 끝)
    fadeOff(agent) { const r = worn.get(agent); if (r && !r.fade) r.fade = { t: 0, mats: ownMats(r.obj) }; },
    // 머리에서 떼어 포물선으로 날린다. 바닥(고양이가 있는 높이)에 WEAR_LIE_S 초 남았다가 WEAR_FADE_S 초 흐려져 사라진다
    fling(agent, rand = Math.random) {
      const r = worn.get(agent); if (!r) return false;
      worn.delete(agent);
      const obj = r.obj; scene.updateMatrixWorld(true); scene.attach(obj);
      const s = agent.v.dim.scale, floor = agent.v.root.position.y || 0, high = floor > 0.05;
      const side = (rand() < 0.5 ? -1 : 1), a = (agent.yaw || 0) + side * (1.1 + rand() * 0.5), sp = (high ? 0.14 : 0.42 + rand() * 0.14) * (0.5 + 0.5 * s);
      const p0 = obj.position.clone(), v = new THREE.Vector3(Math.sin(a) * sp, 0.85, Math.cos(a) * sp);
      const e0 = new THREE.Euler().setFromQuaternion(obj.quaternion, 'YXZ'), e1 = new THREE.Euler(0.1, e0.y + side * 1.2, -side * (1.85 + Math.PI * 2), 'YXZ'); // 한 바퀴 돌고 옆으로 눕는다
      // 눕은 모양에서 가장 낮은 점이 원점 아래 얼마인지 재서 착지 높이를 정한다
      const q = obj.quaternion.clone(); obj.rotation.copy(e1); obj.position.set(0, 0, 0); obj.updateMatrixWorld(true);
      const low = -new THREE.Box3().setFromObject(obj, true).min.y;
      obj.quaternion.copy(q); obj.position.copy(p0);
      const h = Math.max(0, p0.y - (floor + low)), T = (v.y + Math.sqrt(v.y * v.y + 2 * GRAV * h)) / GRAV;
      loose.add({ obj, t: 0, T, p0, v, floor: floor + low, e0, e1, landed: false, mats: null });
      return true;
    },
    sync(agents, want, skip) {
      const live = new Set(agents);
      for (const a of [...worn.keys()]) if (!live.has(a)) detach(a); // 지역 이동·손님 퇴장
      for (const a of agents) {
        if (a === skip) continue;
        const key = want(a) || null, cur = worn.get(a);
        if (key) attach(a, key);
        else if (cur && !cur.fade) V.fadeOff(a);
      }
    },
    update(dt) {
      for (const [a, r] of [...worn]) {
        if (!r.fade) continue;
        r.fade.t += dt; const o = Math.max(0, 1 - r.fade.t / WEAR_FADE_S);
        r.fade.mats.forEach((m) => { m.opacity = o; });
        if (o <= 0) detach(a);
      }
      for (const f of [...loose]) {
        f.t += dt;
        const u = Math.min(f.t, f.T);
        f.obj.position.set(f.p0.x + f.v.x * u, f.p0.y + f.v.y * u - GRAV * u * u / 2, f.p0.z + f.v.z * u);
        const k = f.T > 0 ? u / f.T : 1;
        f.obj.rotation.set(f.e0.x + (f.e1.x - f.e0.x) * k, f.e0.y + (f.e1.y - f.e0.y) * k, f.e0.z + (f.e1.z - f.e0.z) * k, 'YXZ');
        if (f.t >= f.T) { f.landed = true; f.obj.position.y = f.floor; }
        const over = f.t - f.T - WEAR_LIE_S;
        if (over > 0) {
          if (!f.mats) f.mats = ownMats(f.obj);
          f.mats.forEach((m) => { m.opacity = Math.max(0, 1 - over / WEAR_FADE_S); });
          if (over >= WEAR_FADE_S) { drop(f); loose.delete(f); }
        }
      }
    },
    clearLoose() { for (const f of loose) drop(f); loose.clear(); },
    dispose() { for (const a of [...worn.keys()]) detach(a); V.clearLoose(); },
  };
  return V;
}
