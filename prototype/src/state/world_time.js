// 세계 시각 (M26-18): 상자와 같은 서버 시각 보정(Box.offset)을 세계 시계에도 쓴다. 서버 연결이 없으면(offset 0) 기기 시각
import { worldSkewOn } from '../core/box.js';
import { Box } from './box.js';

let on = false; // 보정 사용 중(이력 폭)
// 세계 시계용 보정값 Box.skew 는 방송을 쓰지 않고 RPC 응답의 왕복 측정만 쓴다. 없으면(null) 기기 시각
export const worldNow = () => { const k = Box.skew; on = k != null && worldSkewOn(k, on); return Date.now() + (on ? k : 0); };
export const worldReset = () => { on = false; };
