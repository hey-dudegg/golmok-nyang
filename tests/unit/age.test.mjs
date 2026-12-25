// 고양이 나이 (M26-22, D-144): 2026-12-24 00:00 KST 까지 7배, 그 뒤 실제 속도(1배), 12살(144개월)에서 멈춤. 모습·이름은 전후 같다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildRegions } from '../../prototype/src/core/regions.js';
import { dongPopulation, stageOf } from '../../prototype/src/core/genome.js';
import { ageMonthsAt, AGE_REAL_FROM, AGE_MAX_MONTHS, EPOCH, DAY, TIME_SCALE, WORLD_ALGO } from '../../prototype/src/core/time.js';
const R = buildRegions(JSON.parse(fs.readFileSync(new URL('../../prototype/data/regions.json', import.meta.url), 'utf8')));
const KST = (y, m, d, h = 0) => Date.UTC(y, m - 1, d, h - 9);
test('ageMonthsAt: 이어 붙임·뒤로 가지 않음·상한', () => {
  assert.equal(AGE_REAL_FROM, KST(2026, 12, 24));
  assert.equal(WORLD_ALGO, 1);
  assert.equal(ageMonthsAt(10, KST(2026, 10, 1)), 10 + ((KST(2026, 10, 1) - EPOCH) / DAY) * TIME_SCALE / 30.4); // 전: 옛 식 그대로
  const a = ageMonthsAt(10, AGE_REAL_FROM - 1), b = ageMonthsAt(10, AGE_REAL_FROM), c = ageMonthsAt(10, AGE_REAL_FROM + 1);
  assert.ok(Math.abs(b - a) < 1e-6 && c >= b && c - b < 1e-6, '경계에서 튀지 않음');
  assert.ok(Math.abs(ageMonthsAt(10, AGE_REAL_FROM + 30.4 * DAY) - b - 1) < 1e-9, '이후 한 달 = 실제 30.4일');
  let prev = -1; for (let t = KST(2026, 9, 1); t < KST(2030, 1, 1); t += 7 * DAY) { const m = ageMonthsAt(72, t); assert.ok(m >= prev); prev = m; }
  assert.equal(ageMonthsAt(72, KST(2090, 1, 1)), AGE_MAX_MONTHS);
});
test('16개 지역 고양이: 지금 모두 성묘, 2026-12-24 전후로 모습·이름·성격 같음, 상한 12살', () => {
  assert.equal(R.units.length, 16);
  const before = KST(2026, 12, 23, 23), after = KST(2026, 12, 24, 1), far = KST(2040, 1, 1);
  for (const d of R.units) {
    const [x] = dongPopulation(d, before), [y] = dongPopulation(d, after), [z] = dongPopulation(d, far);
    assert.ok(x.g.months >= 24, d.c + ' 성묘');
    assert.ok(y.g.months >= x.g.months - 1e-9, '나이가 뒤로 가지 않음');
    assert.equal(z.g.months, AGE_MAX_MONTHS);
    assert.equal(stageOf(x.g.months).key, stageOf(z.g.months).key);
    const strip = (c) => JSON.stringify({ n: c.name, g: { ...c.g, months: 0 } });
    assert.equal(strip(x), strip(y)); assert.equal(strip(x), strip(z));
  }
});
