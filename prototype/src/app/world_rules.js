// app/world_rules.js: 세계 규칙(막힘·밀어내기·내 위치)과 화면 입력(끌기·누르기·고양이 고르기). App 의 부분으로 main.js 가 붙인다 (M26-18)
import * as THREE from 'three';
import { BOUNDS } from '../core/behavior.js';
import { CLEAR, HOME_R } from '../core/gift_yield.js';
import { GIFT, rectHit, rectPush } from '../core/props.js';
import { clamp } from '../core/util.js';
import { $ } from '../ui/dom.js';

export class AppWorld {
  blocked(x, z, r) {
    if (x < BOUNDS.x0 || x > BOUNDS.x1 || z < BOUNDS.z0 || z > BOUNDS.z1) return true;
    for (const o of this.s.obstacles) { if (o.wall) { if (z < o.z + 0.3 + r) return true; } else if (o.hx !== undefined) { if (rectHit(o, x, z, o.id === GIFT.id && r >= HOME_R ? CLEAR : r * 0.5)) return true; } else if (Math.hypot(x - o.x, z - o.z) < o.r + r * 0.5) return true; }
    return false;
  }
  resolve(a, x, z) {
    let stuck = false;
    for (const o of this.s.obstacles) {
      if (o.wall) { if (z < o.z + 0.32) z = o.z + 0.32; continue; }
      if (o.hx !== undefined) { if (o.id === a.layer) continue; const q = rectPush(o, x, z, 0.08); if (q) { x = q.x; z = q.z; stuck = true; } continue; } // 오브젝트 사각형 (M3-6). 차 밑에 든 고양이(layer)는 통과
      const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = o.r + 0.08;
      if (d < m) { x = o.x + (dx / (d || 1)) * m; z = o.z + (dz / (d || 1)) * m; stuck = true; }
    }
    for (const o of this.agents) {
      if (o === a || o.hidden || Math.abs(o.y - a.y) >= 0.2) continue; // 높이가 다르면(차 위·아래) 겹침 밀기 없음
      const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = 0.17 * (a.scale + o.scale);
      if (d < m && d > 1e-4) { x += (dx / d) * (m - d) * 0.5; z += (dz / d) * (m - d) * 0.5; }
    }
    x = clamp(x, BOUNDS.x0, BOUNDS.x1); z = clamp(z, BOUNDS.z0, BOUNDS.z1);
    return { x, z, stuck };
  }
  youPoint() {
    const c = this.s.camera.position, t = this.s.controls.target;
    const dx = t.x - c.x, dz = t.z - c.z, L = Math.hypot(dx, dz) || 1;
    const k = clamp(L * 0.42, 0.3, 1.4);
    return { x: clamp(c.x + dx / L * k, BOUNDS.x0, BOUNDS.x1), z: clamp(c.z + dz / L * k, BOUNDS.z0, BOUNDS.z1), y: 0 };
  }
  // ── 입력 ──
  bindInput() {
    let down = null;
    this.canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved < 7 && performance.now() - down.t < 500) this.pick(e.clientX, e.clientY);
      down = null;
    });
    this.s.controls.addEventListener('start', () => { this.camAnim = null; });
  }
  pick(px, py) {
    let best = null, bd = 1e9;
    const v = new THREE.Vector3();
    for (const a of this.agents) {
      if (a.hidden) continue;
      a.v.rig.chest.getWorldPosition(v); v.project(this.s.camera);
      if (v.z > 1) continue;
      const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
      const dist = this.s.camera.position.distanceTo(a.v.root.position);
      const rad = 70 * a.scale / Math.max(dist, 0.4) * 2.2 + 18;
      const d = Math.hypot(sx - px, sy - py);
      if (d < rad && d < bd) { bd = d; best = a; }
    }
    if (best) this.select(best, true);
  }
}
