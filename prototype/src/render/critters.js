// 낙엽·나비 메시 (M25-5a, 별행동_M25_설계 4장): a.critter { kind, x, y, z, yaw, k, fade, seed } 를 읽어 위치·회전만 맞춘다(계산 없음)
// 종류별 풀 최대 4개, 처음 쓸 때 만들어 재사용. 그림자 없음
import * as THREE from 'three';

const POOL = 4;
const LEAF_COLORS = [0xd0762a, 0x8a5a2b];

export function createCritterFx(scene) {
  const g = new THREE.Group(); scene.add(g);
  const pools = { leaf: [], fly: [] };
  const geos = [];
  const mk = (kind, i) => {
    let m;
    if (kind === 'leaf') {
      const geo = new THREE.PlaneGeometry(0.06, 0.045); geo.rotateX(-Math.PI / 2); geos.push(geo);
      m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: LEAF_COLORS[i % 2], side: THREE.DoubleSide, transparent: true }));
    } else {
      m = new THREE.Group();
      const geo = new THREE.PlaneGeometry(0.035, 0.03); geo.translate(0.0175, 0, 0); geos.push(geo);
      const mat = new THREE.MeshLambertMaterial({ color: i % 2 ? 0xf3e27a : 0xffffff, side: THREE.DoubleSide, transparent: true });
      const l = new THREE.Mesh(geo, mat), r = new THREE.Mesh(geo, mat); r.scale.x = -1; m.add(l, r); m.userData = { l, r, mat };
    }
    m.castShadow = false; m.visible = false; g.add(m); pools[kind].push(m); return m;
  };
  return {
    tick(agents) {
      const used = { leaf: 0, fly: 0 };
      for (const a of agents) {
        const c = a.critter; if (!c || used[c.kind] === undefined || used[c.kind] >= POOL) continue;
        const i = used[c.kind]++; const m = pools[c.kind][i] || mk(c.kind, i);
        m.visible = true; m.position.set(c.x, c.y, c.z);
        const fade = c.fade == null ? 1 : c.fade;
        if (c.kind === 'leaf') { m.rotation.set(0, c.yaw, Math.sin(c.k) * 0.5); m.material.opacity = fade; }
        else { m.rotation.set(0, c.yaw, 0); const w = Math.sin(c.k) * 0.9; m.userData.l.rotation.z = w; m.userData.r.rotation.z = -w; m.userData.mat.opacity = fade; }
      }
      for (const k of ['leaf', 'fly']) for (let i = used[k]; i < pools[k].length; i++) pools[k][i].visible = false;
    },
    dispose() { scene.remove(g); geos.forEach((x) => x.dispose()); g.traverse((o) => { if (o.material) o.material.dispose(); }); },
  };
}
