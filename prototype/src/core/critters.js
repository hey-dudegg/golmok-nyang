// 움직이는 대상 경로 (M25-5a, 별행동_M25_설계 4·5.1·6.1장): 낙엽·나비 위치는 (path, 경과 시간 t)만의 함수.
// three·DOM·Date·Math.random 없음 → 같은 일정 seed 면 모든 화면이 같은 움직임 (D-19)
import { BOUNDS } from './behavior.js';
import { clamp, lerp, smooth } from './util.js';

const clX = (x) => clamp(x, BOUNDS.x0, BOUNDS.x1);
const clZ = (z) => clamp(z, BOUNDS.z0, BOUNDS.z1);

// 낙엽: path = { x0, z0, dir(±1), gusts: [[t0, dur, dist], ...] } → { x, y, z, yaw, k }
export function leafAt(path, t) {
  let d = 0, moving = false, kk = 0;
  for (const [t0, dur, dist] of path.gusts) {
    const u = clamp((t - t0) / dur, 0, 1);
    d += dist * smooth(u);
    if (u > 0 && u < 1) { moving = true; kk = (t - t0) * 3; }
  }
  const x = clX(path.x0 + path.dir * d);
  const z = clZ(path.z0 + 0.08 * Math.sin(t * 1.7 + path.x0));
  const y = 0.004 + (moving ? Math.abs(Math.sin(Math.PI * kk)) * 0.025 : 0);
  return { x, y, z, yaw: path.dir * d * 4, k: d * 6 };
}

// 나비: path = { cx, cz, h0, φ1, φ2, tIn, tOut, tDodge, side(±1) }
export function flyAt(path, t) {
  const orb = (s) => ({
    x: path.cx + 0.35 * Math.sin(1.3 * s + path.φ1) + 0.1 * Math.sin(3.1 * s),
    z: path.cz + 0.25 * Math.sin(0.9 * s + path.φ2),
    y: path.h0 + 0.08 * Math.sin(2.2 * s) + 0.04 * Math.sin(7 * s),
  });
  const p = orb(t);
  if (path.tDodge != null && t >= path.tDodge && t < path.tDodge + 0.4) p.y += 0.15 * Math.sin(Math.PI * (t - path.tDodge) / 0.4);
  const out = { x: path.cx + path.side * 3.4, z: path.cz - 0.4, y: path.h0 + 0.3 };
  const q = t < path.tIn ? out : t > path.tOut ? { x: out.x, z: out.z, y: path.h0 + 1.2 } : null;
  if (q) { const u = smooth(t < path.tIn ? 1 - clamp(t / path.tIn, 0, 1) : clamp((t - path.tOut) / 2, 0, 1)); p.x = lerp(p.x, q.x, u); p.y = lerp(p.y, q.y, u); p.z = lerp(p.z, q.z, u); }
  const q2 = orb(t + 0.05);
  return { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(q2.x - orb(t).x, q2.z - orb(t).z), k: t * 8 };
}
