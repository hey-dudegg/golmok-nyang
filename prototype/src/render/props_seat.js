// render/props_seat.js: 의자·화분 그리기 (M25-4b, 별행동_M25_설계 3.1). 코드 도형만(D-01·13), 오브젝트당 메시 ≤8·재질 공유, 투명 없음
// 앞(+z)이 카메라 쪽, 의자 등받이는 뒤(-z). 그룹은 env(E)에 들어가 clearEnv 가 dispose 한다.
import * as THREE from 'three';
import { CHAIR, POT } from '../core/props_seat.js';
import { makeRng } from '../core/util.js';

export function buildChair(p, std) {
  const g = new THREE.Group(), { l, w, seatY, back, leg } = CHAIR, t = 0.04;
  const wood = std({ color: 0x9b6a3c, roughness: 0.85 }), iron = std({ color: 0x2f3338, roughness: 0.6, metalness: 0.4 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  add(new THREE.BoxGeometry(l, t, w), wood, 0, seatY - t / 2, 0); // 좌판 (윗면 seatY)
  const lg = new THREE.BoxGeometry(leg, seatY - t, leg), tg = new THREE.BoxGeometry(leg, seatY + back - 0.02, leg); // 앞다리 2개(공유)·뒷다리 2개는 등받이까지 올라가 등받이를 받친다
  for (const sx of [-1, 1]) { add(lg, iron, sx * (l / 2 - leg / 2 - 0.02), (seatY - t) / 2, w / 2 - leg / 2 - 0.02); add(tg, iron, sx * (l / 2 - leg / 2 - 0.02), (seatY + back - 0.02) / 2, -w / 2 + leg / 2 + 0.02); }
  add(new THREE.BoxGeometry(l, back, t), wood, 0, seatY + back / 2, -w / 2 + t / 2 + 0.01); // 등받이 (좌판 위 back)
  g.position.set(p.x, 0, p.z); g.rotation.y = p.rot || 0;
  return g;
}
export function buildPot(p, std, ctx = {}) {
  const g = new THREE.Group(), { r, h: ph, soil } = POT, seg = 12, rr = makeRng('pot:' + p.id + ':' + Math.round(p.x * 100) + ':' + Math.round(p.z * 100));
  const clay = std({ color: 0xb8683f, roughness: 0.9, side: THREE.DoubleSide }), dirt = std({ color: 0x4a3322, roughness: 1 }), leaf = std({ color: 0x4f8f3a, roughness: 0.9 });
  const add = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(r * 0.99, r * 0.72, soil, seg), clay, 0, soil / 2, 0); // 몸통 (위가 넓음, 흙 높이까지)
  add(new THREE.CylinderGeometry(r, r * 0.99, ph - soil, seg, 1, true), clay, 0, (ph + soil) / 2, 0, false); // 테두리 (흙보다 0.03 위, 속이 비어 흙이 보임)
  add(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.004, seg), dirt, 0, soil - 0.002, 0, false); // 흙 (윗면 soil)
  const n = 3 + rr.int(0, 1), gg = new THREE.ConeGeometry(0.035, 0.16, 5); // 가장자리 풀 3~4포기 (고양이가 앉는 가운데·앞은 비우고 뒤쪽 −z 호에만)
  for (let i = 0; i < n; i++) { const a = Math.PI * 1.15 + i * (Math.PI * 0.7 / (n - 1)) + rr.range(-0.08, 0.08), m = add(gg, leaf, Math.cos(a) * (r - 0.06), soil + 0.07, Math.sin(a) * (r - 0.06), false); m.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25); }
  g.position.set(p.x, 0, p.z);
  return g;
}
