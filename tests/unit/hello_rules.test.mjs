// M26-27 첫 안내·다시 온 한 줄 규칙. 시각은 인자로 고정한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { HELLO, lastNews, pickHello, readVisit, returnLine } = await import('../../prototype/src/core/hello_rules.js');

const NOW = Date.parse('2026-12-25T12:30:00+09:00'), H = 3600000, D = 24 * H;
const line = (o) => returnLine({ gap: 7 * H, rank: null, news: null, catName: '보리', ...o });

test('readVisit: 차이·90일·음수·깨진 값', () => {
  const v = (gap) => readVisit({ at: NOW - gap, pet: true, name: true }, NOW);
  assert.equal(v(6 * H - 60000).gap, 6 * H - 60000); assert.equal(v(90 * D).pet, true);
  assert.deepEqual(v(90 * D + 1), { at: null, pet: false, name: false, gap: null });
  assert.equal(v(-H).gap, -H); assert.equal(v(-H).pet, true);
  for (const bad of [null, undefined, 7, 'x', [], {}, { at: 'x', pet: true }, { at: NaN }]) assert.deepEqual(readVisit(bad, NOW), { at: null, pet: false, name: false, gap: null }, String(bad));
  assert.equal(readVisit({ at: NOW, pet: 'yes' }, NOW).pet, false);
});
test('returnLine: 시간 경계', () => {
  const at = (gap) => line({ gap, news: 'out' });
  assert.equal(at(null), null); assert.equal(at(-H), null); assert.equal(at(6 * H - 60000), null);
  assert.ok(at(HELLO.back)); assert.ok(at(90 * D)); assert.equal(at(90 * D + 1), null);
});
test('returnLine: 순위 1위·N위·10위 밖·없음', () => {
  const rank = (n) => ({ id: 'a', name: '치즈', rank: n, top: n === 1 });
  assert.deepEqual(line({ rank: rank(1), news: 'fight' }), { text: "지어 주신 이름 '치즈', 지금 1위예요. 모두가 이 이름으로 불러요.", rankBtn: true });
  assert.deepEqual(line({ rank: rank(3) }), { text: "지어 주신 이름 '치즈', 지금 3위예요.", rankBtn: true });
  assert.equal(line({ rank: rank(11), news: 'out' }).rankBtn, false);
  assert.equal(line({}), null);
});
test('returnLine: 받침에 맞는 조사, 한글이 아닌 이름', () => {
  const t = (catName, news) => line({ catName, news }).text;
  assert.equal(t('보리', 'out'), '그사이 보리는 인근 지역에 놀러 갔다 왔어요.');
  assert.equal(t('점순', 'out'), '그사이 점순이는 인근 지역에 놀러 갔다 왔어요.');
  assert.equal(t('복길이', 'out'), '그사이 복길이는 인근 지역에 놀러 갔다 왔어요.');
  assert.equal(t('보리', 'fight'), '그사이 손님 고양이가 다녀갔어요. 보리랑 조금 티격태격했어요.');
  assert.equal(t('점순', 'fight'), '그사이 손님 고양이가 다녀갔어요. 점순이랑 조금 티격태격했어요.');
  assert.equal(t('Mimi', 'out'), '그사이 Mimi 고양이는 인근 지역에 놀러 갔다 왔어요.');
  assert.equal(t('냥7', 'fight'), '그사이 손님 고양이가 다녀갔어요. 냥7 고양이랑 조금 티격태격했어요.');
});
test('lastNews: 싸움·외출·같이 놀기·끝나지 않음·6시간 경계·제주', () => {
  const tr = (from, to, ago, kind = 'fight', dur = 90000) => ({ from, to, t0: NOW - ago, t1: NOW - ago + dur, kind });
  assert.equal(lastNews([tr('41', '11', H)], '11', NOW), 'fight');
  assert.equal(lastNews([tr('11', '41', H, 'play')], '11', NOW), 'out');
  assert.equal(lastNews([tr('41', '11', H, 'play')], '11', NOW), null);
  assert.equal(lastNews([tr('11', '41', 30000)], '11', NOW), null);
  assert.equal(lastNews([tr('11', '41', 6 * H)], '11', NOW), 'out');
  assert.equal(lastNews([tr('11', '41', 6 * H + 1)], '11', NOW), null);
  assert.equal(lastNews([tr('41', '11', H), tr('11', '28', 2 * H)], '11', NOW), 'fight');
  assert.equal(lastNews([tr('41', '11', 2 * H), tr('11', '28', H)], '11', NOW), 'out');
  assert.equal(lastNews([tr('41', '11', H), tr('11', '41', H)], '50', NOW), null);
});
test('pickHello: 한 번에 하나, 첫 안내가 숨는 때', () => {
  const s = { loaded: true, line: null, pet: false, bond: false, narrow: true, cardOpen: false, away: false, findCat: false };
  assert.equal(pickHello(s), 'pet'); assert.equal(pickHello({ ...s, line: {} }), 'return'); assert.equal(pickHello({ ...s, loaded: false, line: {} }), null);
  for (const k of ['pet', 'bond', 'cardOpen', 'away', 'findCat']) assert.equal(pickHello({ ...s, [k]: true }), null, k);
  assert.equal(pickHello({ ...s, narrow: false }), null);
});
