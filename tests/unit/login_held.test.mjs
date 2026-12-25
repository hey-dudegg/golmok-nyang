// 이웃 등록 보류 판단(D-147): 모드 4개 × 로그인 켜짐·꺼짐. 아티팩트만 늘 받는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { hostname: 'site.example', search: '' };
globalThis.addEventListener = () => {};
const { loginHeld } = await import('../../prototype/src/state/gate.js');
const { Caps } = await import('../../prototype/src/adapters/caps.js');

for (const mode of ['artifact', 'supabase', 'mock', 'static']) {
  for (const login of [false, true]) {
    test(`${mode}, login ${login ? '켜짐' : '꺼짐'}`, () => {
      Caps.mode = mode; Caps.features = { ...Caps.features, login };
      assert.equal(loginHeld(), mode !== 'artifact' && !login);
    });
  }
}
