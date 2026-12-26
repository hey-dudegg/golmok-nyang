// render/item_shapes.js: 시즌 아이템 모양(코드로 만든 도형, 그림 파일 없음, M26-32 W3). 도형·재료는 모든 고양이가 나눠 쓴다.
// 좌표는 고양이 머리뼈(rig.head) 기준 m 이라 새끼의 머리 배율을 그대로 따른다. 원점은 테(brim) 가운데.
import * as THREE from 'three';

const BRIM_R = 0.029, TUBE = 0.0095;
let shared = null;

// 고깔: 곡선을 따라 반지름이 줄어드는 관. 위로 솟았다가 +x 쪽으로 꺾여 늘어진다
function coneGeometry(rings = 12, seg = 20) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.002, 0.03, -0.003), V(0.016, 0.052, -0.008), V(0.035, 0.053, -0.012), V(0.048, 0.037, -0.014)]);
  const pos = [], idx = [], frames = curve.computeFrenetFrames(rings, false);
  for (let i = 0; i <= rings; i++) {
    const u = i / rings, c = curve.getPointAt(u), r = BRIM_R * (1 - u) + 0.0035 * u;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, n = frames.normals[i], b = frames.binormals[i], cs = Math.cos(a) * r, sn = Math.sin(a) * r;
      pos.push(c.x + n.x * cs + b.x * sn, c.y + n.y * cs + b.y * sn, c.z + n.z * cs + b.z * sn);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return { geo: g, tip: curve.getPointAt(1) };
}

function santaParts() {
  if (shared) return shared;
  const cone = coneGeometry();
  const brim = new THREE.TorusGeometry(BRIM_R, TUBE, 10, 24); brim.rotateX(Math.PI / 2);
  const pom = new THREE.SphereGeometry(0.012, 14, 10); pom.translate(cone.tip.x, cone.tip.y, cone.tip.z);
  const red = new THREE.MeshLambertMaterial({ color: 0xd3202a, emissive: 0x3a0508, side: THREE.DoubleSide });
  const white = new THREE.MeshLambertMaterial({ color: 0xf6f3ee, emissive: 0x2e2c2a });
  return (shared = [[cone.geo, red], [brim, white], [pom, white]]);
}

// 머리에 얹는 자리(머리뼈 좌표). 정수리 털 두께(털 길이 / 머리 배율)만큼 올리고, 테는 두 귀 안쪽 폭보다 좁게 만든다
export function fitHat({ furLen = 1, fluff = 1, head = 1.34, ear = 1, face = 1 } = {}) {
  const fur = 0.026 * 0.55 * furLen * fluff / head; // 정수리 털 길이(cat_model headFur 0.55, 셰이더 furLen 0.026)
  const r = Math.max(0.024, Math.min(0.031, 0.044 * face - 0.014 * ear)); // 귀 안쪽까지의 반지름
  return { x: 0, y: 0.056 + fur * 0.8, z: 0.004, scale: r / BRIM_R, fur };
}

export const SHAPES = {
  santaHat() {
    const g = new THREE.Group(); g.name = 'santaHat';
    for (const [geo, mat] of santaParts()) { const m = new THREE.Mesh(geo, mat); m.userData.shared = true; g.add(m); } // 공유 재료: CatView.dispose 가 지우지 않는다
    return g;
  },
};
export const FIT = { santaHat: fitHat };
export const TILT = { santaHat: [0.1, 0, -0.1] };
