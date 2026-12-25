// 골목 장면의 테마별 빌더(골목·시장·공원)와 캔버스 텍스처 도우미. scene.js(Scene3D)가 부른다. S = Scene3D 인스턴스
// 원경(명소 배경)이 보이도록 뒷집·시장 위층·생울타리 높이는 아래 상수 한 곳에서 정한다 (R-17 후속)
import * as THREE from 'three';
import { TAU, lerp, makeRng } from '../core/util.js';

// 담 뒤 높이 (원경이 보이도록 낮춤, R-17 후속). 골목 뒷집은 예전 3.2~4.6m 난수를 이 범위로 옮긴다(난수 순서는 그대로)
export const SCENE_HEIGHTS = { houseMin: 2.45, houseMax: 2.95, marketUpper: 0.35, hedgeTop: 0.62, alleyWall: 2.1, marketWall: 2.6 };
// 명소 원경을 테마별로 들어 올리는 각(tan). 골목·시장은 담·지붕 위로, 공원은 생울타리 위로 보이게
export const BACKDROP_TILT = { alley: 0.11, market: 0.165, park: -0.045 };
// 시야 방식 (어드민 '명소 미리보기'에서 비교용, 기본은 B, D-42). 높이·원경 기울기·카메라 프리셋을 이 표 한 곳에서 정한다
//  A 현재 / B 담·건물 낮춤 / C 기본 카메라를 위·뒤로 (cam: 처음 위치, 고양이 고를 때 거리 배수·높이 더하기)
export const VIEW_MODES = {
  A: { label: 'A 현재', heights: SCENE_HEIGHTS, tilt: BACKDROP_TILT, cam: null },
  B: { label: 'B 담·건물 낮춤', heights: { houseMin: 1.3, houseMax: 1.5, marketUpper: 0, hedgeTop: 0.5, alleyWall: 1.2, marketWall: 1.3 }, tilt: { alley: -0.01, market: 0, park: -0.05 }, cam: null },
  C: { label: 'C 카메라 위로', heights: SCENE_HEIGHTS, tilt: { alley: 0.04, market: 0.05, park: -0.06 }, cam: { pos: [0, 2.9, 5.6], tgtY: 1.35, selK: 1.7, selUp: 0.5, selTgtUp: 0.3 } },
};
const HV = (S) => (S.view || VIEW_MODES.B).heights;

export function canvasTex(w, hgt, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = hgt;
  const x = c.getContext('2d'); draw(x, w, hgt);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
export function speckle(x, w, hgt, n, colors, rmax, r) {
  for (let i = 0; i < n; i++) { x.fillStyle = colors[i % colors.length]; x.globalAlpha = 0.05 + r() * 0.12; const s = 1 + r() * rmax; x.fillRect(r() * w, r() * hgt, s, s); }
  x.globalAlpha = 1;
}

export function wallTex(S, r, dong, kind) {
  return canvasTex(2048, 512, (x, w, hh) => {
    const ts = w / 12; // 1m 당 픽셀 (벽 12m)
    if (kind === 'alley') {
      const segs = [];
      let px = 0;
      while (px < w) { const sw = ts * r.range(1.6, 3.4); segs.push([px, Math.min(sw, w - px), r.pick(['plaster', 'brick', 'tile', 'plaster'])]); px += sw; }
      for (const [sx, sw, k] of segs) {
        if (k === 'brick') {
          x.fillStyle = '#9b4e37'; x.fillRect(sx, 0, sw, hh);
          const bw = ts * 0.21, bh = ts * 0.065;
          for (let y = 0, row = 0; y < hh; y += bh, row++) for (let bx = sx - (row % 2) * bw / 2; bx < sx + sw; bx += bw) {
            x.fillStyle = `hsl(${12 + r() * 10},${38 + r() * 14}%,${30 + r() * 12}%)`; x.fillRect(Math.max(bx, sx) + 1, y + 1, Math.min(bw - 2, sx + sw - bx), bh - 2);
          }
        } else if (k === 'tile') {
          x.fillStyle = '#d9cdb8'; x.fillRect(sx, 0, sw, hh);
          const tw = ts * 0.1;
          for (let y = 0; y < hh; y += tw * 0.5) for (let bx = sx; bx < sx + sw; bx += tw) { x.fillStyle = `hsl(${30 + r() * 12},${18 + r() * 8}%,${72 + r() * 10}%)`; x.fillRect(bx + 1, y + 1, Math.min(tw - 2, sx + sw - bx - 1), tw * 0.5 - 2); }
        } else {
          x.fillStyle = r.pick(['#d9d1c1', '#e2d8c6', '#cfd3cb', '#e3d2bd', '#d6c9b9']); x.fillRect(sx, 0, sw, hh);
          speckle(x, 0, 0, 0, ['#000'], 1, r);
          for (let i = 0; i < 1800; i++) { x.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)'; x.fillRect(sx + r() * sw, r() * hh, 2, 2); }
        }
        // 빗물 얼룩
        const grd = x.createLinearGradient(0, 0, 0, hh); grd.addColorStop(0, 'rgba(40,40,30,0.18)'); grd.addColorStop(0.25, 'rgba(40,40,30,0)'); grd.addColorStop(0.85, 'rgba(40,50,30,0)'); grd.addColorStop(1, 'rgba(50,60,35,0.35)');
        x.fillStyle = grd; x.fillRect(sx, 0, sw, hh);
        x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(sx + sw - 2, 0, 2, hh);
      }
      // 담장 위 갓돌
      x.fillStyle = '#8f8a82'; x.fillRect(0, 0, w, 10);
    } else if (kind === 'market') {
      x.fillStyle = '#c2b8a6'; x.fillRect(0, 0, w, hh);
      for (let i = 0; i < 2000; i++) { x.fillStyle = 'rgba(0,0,0,0.05)'; x.fillRect(r() * w, r() * hh, 2, 2); }
      // 셔터
      for (let i = 0; i < 5; i++) {
        const sx = i * w / 5 + ts * 0.2, sw = w / 5 - ts * 0.4;
        x.fillStyle = '#3c3a38'; x.fillRect(sx, hh * 0.32, sw, hh * 0.68);
        x.fillStyle = r() < 0.5 ? '#a9aeb2' : '#8f969c'; x.fillRect(sx + 4, hh * 0.32 + 4, sw - 8, hh * 0.68);
        for (let y = hh * 0.32; y < hh; y += 9) { x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(sx + 4, y, sw - 8, 2); }
      }
    } else {
      x.fillStyle = '#4f6a3a'; x.fillRect(0, 0, w, hh);
    }
  });
}
export function addressPlate(S, E, dong, x, y, z) {
  // 파란 도로명주소판 느낌의 동네 표지
  const t = canvasTex(512, 160, (c, w, hh) => {
    c.fillStyle = '#1f3d78'; c.beginPath(); c.roundRect(0, 0, w, hh, 18); c.fill();
    c.strokeStyle = '#e9eef7'; c.lineWidth = 5; c.beginPath(); c.roundRect(10, 10, w - 20, hh - 20, 12); c.stroke();
    c.fillStyle = '#fff'; c.font = '600 64px "Noto Sans KR","Apple SD Gothic Neo",sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center';
    c.fillText(dong.n, w / 2, hh * 0.44);
    c.font = '400 26px "Noto Sans KR",sans-serif'; c.fillStyle = '#c9d6ee'; c.fillText((dong.sgg || dong.sido) + ' · ' + dong.c, w / 2, hh * 0.8);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.194), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }));
  m.position.set(x, y, z); E.add(m);
}
export function buildAlley(S, E, r, dong, std, box, cyl) {
  const W = HV(S).alleyWall, k = W / 2.1; // 담 높이(시야 방식 B에서 낮춤), 대문·주소판·가스관을 같은 비율로
  const wall = box(12, W, 0.25, std({ map: wallTex(S, r, dong, 'alley') }), 0, W / 2, -2.0);
  S.obstacles.push({ x: 0, z: -2.0, wall: true });
  // 집 (담 뒤로 보이는 2층 다세대 느낌)
  const houseCols = ['#d7c3a8', '#c7b39b', '#cfc9bf', '#b9a58e'];
  for (let i = -2; i <= 2; i++) {
    const hw = r.range(2.2, 2.8), H0 = HV(S), hh = H0.houseMin + (r.range(3.2, 4.6) - 3.2) / 1.4 * (H0.houseMax - H0.houseMin);
    const hc = r.pick(houseCols), hx = i * 2.6 + r.range(-0.3, 0.3);
    box(hw, hh, 2.5, std({ color: hc }), hx, hh / 2, -3.6);
    box(hw + 0.12, 0.08, 2.62, std({ color: '#8f8a82' }), hx, hh + 0.04, -3.6); // 옥상 난간 턱
    // 창문
    for (let k = 0; k < 2; k++) box(0.7, 0.42, 0.05, std({ color: '#2b3540', roughness: 0.3, metalness: 0.2 }), i * 2.6 + (k ? 0.55 : -0.55), hh - 0.42, -2.33);
  }
  // 파란 철대문
  const gx = r.pick([-1.6, 1.2, 2.2]);
  const gateTex = canvasTex(256, 400, (x, w, hh) => {
    x.fillStyle = '#2d5d9a'; x.fillRect(0, 0, w, hh);
    x.strokeStyle = '#1f4677'; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, hh - 12); x.beginPath(); x.moveTo(w / 2, 6); x.lineTo(w / 2, hh - 6); x.stroke();
    for (const px of [16, w / 2 + 10]) { x.strokeStyle = '#3a6fb0'; x.lineWidth = 3; x.strokeRect(px, 22, w / 2 - 26, hh * 0.32); x.strokeRect(px, hh * 0.42, w / 2 - 26, hh * 0.5); }
    x.fillStyle = '#c9a54a'; x.fillRect(w / 2 - 22, hh * 0.5, 8, 26);
    const rr = makeRng('alley-gate-rust'); // 별도 고정 난수: 기기마다 다른 얼룩이 없게, 장면 난수 r 은 쓰지 않는다
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${120 + rr() * 60},${60 + rr() * 30},30,${0.12 + rr() * 0.2})`; x.fillRect(rr() * w, hh * (0.75 + rr() * 0.25), 2 + rr() * 4, 2 + rr() * 3); }
  });
  box(1.15, 1.85 * k, 0.06, std({ map: gateTex, roughness: 0.55, metalness: 0.25 }), gx, 0.93 * k, -1.86);
  box(1.32, 0.12, 0.2, std({ color: '#7a756e' }), gx, 1.92 * k, -1.87);
  box(0.08, 1.95 * k, 0.18, std({ color: '#7a756e' }), gx - 0.62, 0.97 * k, -1.87); box(0.08, 1.95 * k, 0.18, std({ color: '#7a756e' }), gx + 0.62, 0.97 * k, -1.87);
  addressPlate(S, E, dong, gx - 1.05, 1.45 * k, -1.865);
  // 노란 가스관 + 계량기, 주차금지 표지
  const gasY = 1.62 * k, gasM = std({ color: '#e2b322', roughness: 0.5, metalness: 0.2 });
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 7.5, 10), gasM); pipe.rotation.z = Math.PI / 2; pipe.position.set(-1.6, gasY, -1.84); pipe.castShadow = true; E.add(pipe);
  const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.75, 10), gasM); drop.position.set(-0.3, gasY - 0.37, -1.84); E.add(drop);
  box(0.2, 0.26, 0.13, std({ color: '#d8d6d0', roughness: 0.6 }), -0.3, gasY - 0.85, -1.81);
  const signT = canvasTex(256, 192, (x, w, hh) => { x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, w, hh); x.strokeStyle = '#c3302a'; x.lineWidth = 10; x.strokeRect(8, 8, w - 16, hh - 16); x.fillStyle = '#c3302a'; x.font = '700 64px "Noto Sans KR",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('주차금지', w / 2, hh * 0.42); x.font = '500 22px "Noto Sans KR",sans-serif'; x.fillStyle = '#333'; x.fillText('차고 앞 · 고양이 낮잠 구역', w / 2, hh * 0.76); });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.345), std({ map: signT, roughness: 0.7 })); sign.position.set(gx > 0 ? 0.55 : -0.2, 1.05 * Math.min(1, k * 1.1), -1.865); E.add(sign);
  // 스티로폼 화분들 (파·고추)
  const sx0 = gx > 0 ? -2.4 : 0.6;
  for (let i = 0; i < 4; i++) {
    const bx = sx0 + i * 0.5 + r.range(-0.05, 0.05);
    box(0.44, 0.26, 0.34, std({ color: '#eceae4', roughness: 1 }), bx, 0.13, -1.66);
    const green = std({ color: r.pick(['#4f7a32', '#5d8a3a', '#3f6a2a']) });
    for (let k = 0; k < 7; k++) { const lf = new THREE.Mesh(new THREE.ConeGeometry(0.02, r.range(0.18, 0.38), 5), green); lf.position.set(bx + r.range(-0.15, 0.15), 0.3 + 0.09, -1.66 + r.range(-0.1, 0.1)); lf.rotation.set(r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3)); lf.castShadow = true; E.add(lf); }
    if (r.chance(0.5)) for (let k = 0; k < 4; k++) { const pp = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), std({ color: '#c62a1e', roughness: 0.4 })); pp.position.set(bx + r.range(-0.12, 0.12), 0.36, -1.62 + r.range(-0.08, 0.08)); E.add(pp); }
    S.obstacles.push({ x: bx, z: -1.66, r: 0.3 });
  }
  // 빨간 고무대야
  const tx = sx0 + 2.3;
  const tub = cyl(0.36, 0.28, 0.24, std({ color: '#c8322b', roughness: 0.6 }), tx, 0.12, -1.45, 28);
  S.obstacles.push({ x: tx, z: -1.45, r: 0.45 });
  // 전봇대 + 가로등
  const px = -3.3;
  cyl(0.13, 0.15, 6.5, std({ color: '#9a978f' }), px, 3.25, -1.55);
  box(0.06, 0.06, 1.0, std({ color: '#5d5b57', metalness: 0.4 }), px, 3.0, -1.1);
  const lampHead = box(0.28, 0.07, 0.18, std({ color: '#3d3c3a', metalness: 0.3 }), px, 2.95, -0.62);
  S.lampBulb = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), new THREE.MeshBasicMaterial({ color: 0xfff0d0 }));
  S.lampBulb.rotation.x = Math.PI / 2; S.lampBulb.position.set(px, 2.91, -0.62); E.add(S.lampBulb);
  S.lampAt = new THREE.Vector3(px, 2.85, -0.62);
  // 전선
  const wires = new THREE.BufferGeometry();
  const wp = []; for (let k = 0; k < 3; k++) { const y = 5.8 - k * 0.25; for (let i = 0; i < 20; i++) { const t0 = i / 20, t1 = (i + 1) / 20; const xx = (t) => lerp(px, 6, t), yy = (t) => y - Math.sin(t * Math.PI) * 0.5; wp.push(xx(t0), yy(t0), -1.55 - k * 0.1, xx(t1), yy(t1), -1.55 - k * 0.1); } }
  wires.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  E.add(new THREE.LineSegments(wires, new THREE.LineBasicMaterial({ color: 0x222222 })));
  S.obstacles.push({ x: px, z: -1.55, r: 0.3 });
  // 파란 플라스틱 의자
  const chx = gx > 0 ? -1.0 : 2.6;
  const chm = std({ color: '#2d7fc1', roughness: 0.5 });
  box(0.42, 0.04, 0.42, chm, chx, 0.44, -1.35, 0.3);
  for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) { const lg = box(0.035, 0.44, 0.035, chm, chx + dx * Math.cos(0.3) + dz * Math.sin(0.3), 0.22, -1.35 - dx * Math.sin(0.3) + dz * Math.cos(0.3)); }
  const bk = box(0.42, 0.4, 0.04, chm, chx - 0.2 * Math.sin(0.3), 0.66, -1.35 - 0.2 * Math.cos(0.3), 0.3);
  S.obstacles.push({ x: chx, z: -1.35, r: 0.35 });
  // 종이 상자
  const cbx = r.range(1.6, 2.6) * (gx > 0 ? -1 : 1) * 0.5 + 2.2;
  box(0.5, 0.32, 0.4, std({ color: '#b98d5c' }), 2.75, 0.16, -0.95, 0.4);
  S.obstacles.push({ x: 2.75, z: -0.95, r: 0.38 });
}
export function buildMarket(S, E, r, dong, std, box, cyl) {
  const MW = HV(S).marketWall, mk = MW / 2.6, MU = HV(S).marketUpper;
  box(12, MW, 0.25, std({ map: wallTex(S, r, dong, 'market') }), 0, MW / 2, -2.0);
  S.obstacles.push({ x: 0, z: -2.0, wall: true });
  if (MU > 0) box(12, MU, 2.5, std({ color: '#cbbfae' }), 0, MW + MU / 2, -3.2); // 위층(낮춤: 원경이 보이게)
  // 줄무늬 차양 + 간판
  const stripes = (c1, c2) => canvasTex(256, 64, (x, w, hh) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? c1 : c2; x.fillRect(i * w / 8, 0, w / 8, hh); } });
  const names = ['상회', '수산', '청과', '방앗간', '떡집', '건어물'];
  for (let i = 0; i < 5; i++) {
    const sx = -4.8 + i * 2.4;
    const [c1, c2] = r.pick([['#d23c34', '#f2ede4'], ['#2f6db3', '#f2ede4'], ['#2f8a55', '#f2ede4'], ['#e0a12a', '#f2ede4']]);
    const aw = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 0.9), std({ map: stripes(c1, c2) }));
    aw.position.set(sx, 2.15 * mk, -1.5); aw.rotation.x = 0.28; aw.castShadow = true; E.add(aw);
    const sign = canvasTex(512, 96, (x, w, hh) => { x.fillStyle = '#f4efe2'; x.fillRect(0, 0, w, hh); x.fillStyle = c1; x.font = '700 58px "Noto Sans KR",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(dong.n.replace(/[0-9]+.*$/, '').slice(0, 3) + ' ' + names[i % names.length], w / 2, hh / 2 + 2); });
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.38), std({ map: sign }));
    sg.position.set(sx, 2.45 * mk, -1.86); E.add(sg);
    // 좌판 + 바구니
    if (i % 2 === 0) {
      box(1.4, 0.5, 0.6, std({ color: '#7a5a3a' }), sx, 0.25, -1.45);
      for (let k = 0; k < 5; k++) {
        const bc = r.pick(['#d94a2a', '#e8a12a', '#6aa13a', '#a83a5a', '#e6c84a']);
        const bk = cyl(0.12, 0.09, 0.08, std({ color: '#c8a46a' }), sx - 0.55 + k * 0.28, 0.54, -1.45, 14);
        for (let m = 0; m < 4; m++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), std({ color: bc, roughness: 0.5 })); f.position.set(sx - 0.55 + k * 0.28 + r.range(-0.05, 0.05), 0.6, -1.45 + r.range(-0.05, 0.05)); f.castShadow = true; E.add(f); }
      }
      S.obstacles.push({ x: sx - 0.4, z: -1.45, r: 0.45 }, { x: sx + 0.4, z: -1.45, r: 0.45 });
    } else {
      for (let k = 0; k < 3; k++) { const st = cyl(0.15, 0.15, 0.42, std({ color: r.pick(['#d23c34', '#2f6db3', '#e0a12a']), roughness: 0.5 }), sx - 0.4 + k * 0.4, 0.21, -1.3 + r.range(-0.1, 0.1), 16); S.obstacles.push({ x: sx - 0.4 + k * 0.4, z: -1.3, r: 0.22 }); }
    }
  }
  addressPlate(S, E, dong, 3.6, 1.0 * mk, -1.86);
  const px = -3.3;
  cyl(0.07, 0.08, 3.2, std({ color: '#55534f', metalness: 0.4 }), px, 1.6, -1.2);
  box(0.3, 0.08, 0.2, std({ color: '#3d3c3a' }), px, 3.2, -1.05);
  S.lampBulb = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.14), new THREE.MeshBasicMaterial({ color: 0xfff0d0 }));
  S.lampBulb.rotation.x = Math.PI / 2; S.lampBulb.position.set(px, 3.15, -1.05); E.add(S.lampBulb);
  S.lampAt = new THREE.Vector3(px, 3.0, -1.0);
  S.obstacles.push({ x: px, z: -1.2, r: 0.2 });
}
export function buildPark(S, E, r, dong, std, box, cyl) {
  // 생울타리 + 나무
  for (let i = -6; i <= 6; i++) { const hm = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 10), std({ color: r.pick(['#3f5a2e', '#4a6634', '#36502a']) })); const ht = HV(S).hedgeTop, sy = ht / 1.16; hm.scale.set(1.2, sy, 0.8); hm.position.set(i * 0.95, ht - 0.6 * sy, -2.1); hm.castShadow = hm.receiveShadow = true; E.add(hm); }
  S.obstacles.push({ x: 0, z: -2.0, wall: true });
  for (let i = 0; i < 6; i++) {
    const tx = -5 + i * 2 + r.range(-0.4, 0.4), tz = -3.2 + r.range(-0.5, 0.5);
    cyl(0.12, 0.17, 2.4, std({ color: '#5a4636' }), tx, 1.2, tz, 10);
    const fc = r.pick(['#e2b33a', '#d9822f', '#c9572c', '#e8c24e', '#8a9a3a']);
    for (let k = 0; k < 4; k++) { const fo = new THREE.Mesh(new THREE.IcosahedronGeometry(r.range(0.7, 1.0), 1), std({ color: fc, flatShading: true })); fo.position.set(tx + r.range(-0.5, 0.5), 2.7 + r.range(-0.3, 0.5), tz + r.range(-0.4, 0.4)); fo.castShadow = true; E.add(fo); }
  }
  // 벤치
  const wood = std({ color: '#8a5d3a' }), iron = std({ color: '#2e2e2e', metalness: 0.5, roughness: 0.5 });
  const bx = r.pick([-1.8, 1.6]);
  for (let k = 0; k < 4; k++) box(1.6, 0.03, 0.09, wood, bx, 0.45, -1.35 + k * 0.1);
  for (let k = 0; k < 3; k++) box(1.6, 0.09, 0.03, wood, bx, 0.62 + k * 0.12, -1.55);
  for (const dx of [-0.7, 0.7]) box(0.05, 0.45, 0.45, iron, bx + dx, 0.22, -1.3);
  S.obstacles.push({ x: bx - 0.5, z: -1.3, r: 0.35 }, { x: bx + 0.5, z: -1.3, r: 0.35 });
  addressPlate(S, E, dong, -bx * 0.8, 0.95, -1.62);
  box(0.06, 0.95, 0.06, std({ color: '#55534f' }), -bx * 0.8, 0.47, -1.68);
  // 가로등
  const px = -3.2;
  cyl(0.06, 0.08, 3.4, iron, px, 1.7, -1.0);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff0d0 }));
  globe.position.set(px, 3.5, -1.0); E.add(globe); S.lampBulb = globe;
  S.lampAt = new THREE.Vector3(px, 3.4, -1.0);
  S.obstacles.push({ x: px, z: -1.0, r: 0.2 });
}
