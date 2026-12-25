// M26-26 링크 미리보기 메타 태그·대표 그림, 휴대폰 기기 공유 결과 처리
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
globalThis.location = { hostname: 'site.example', search: '' };
globalThis.addEventListener = () => {};
const mem = new Map(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } } });
const { canDeviceShare, deviceShare } = await import('../../prototype/src/ui/share.js');
const P = new URL('../../prototype/', import.meta.url), SITE = 'https://golmok-nyang.pages.dev/';
const html = readFileSync(new URL('index.html', P), 'utf8'), head = html.slice(0, html.indexOf('</head>'));
const meta = (k) => { const m = [...head.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)">/g)].filter((q) => q[1] === k); assert.equal(m.length, 1, k + ' 는 하나'); return m[0][2]; };
// JPEG 의 SOF 구역에서 가로·세로를 읽는다
function jpegSize(b) {
  assert.equal(b.readUInt16BE(0), 0xffd8);
  for (let i = 2; i < b.length;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); }
  return null;
}

test('미리보기 메타 태그: 제목·설명·절대 주소·큰 그림 카드', () => {
  assert.equal(meta('og:title'), '골목냥'); assert.equal(meta('og:type'), 'website'); assert.equal(meta('og:site_name'), '골목냥'); assert.equal(meta('og:locale'), 'ko_KR');
  assert.equal(meta('twitter:card'), 'summary_large_image'); assert.ok(!head.includes('og:url'), 'og:url 은 넣지 않는다');
  assert.ok(meta('description').length >= 20 && meta('description').length <= 100); assert.equal(meta('og:description'), meta('description')); assert.ok(meta('og:image:alt'));
  assert.ok(html.includes('<title>골목냥</title>'));
});
test('대표 그림: 배포 폴더에 있고 1200x630, 300KB 이하', () => {
  const u = meta('og:image'); assert.ok(u.startsWith(SITE), '절대 주소');
  const f = new URL(u.slice(SITE.length), P); assert.ok(existsSync(f));
  const b = readFileSync(f); assert.ok(b.length <= 300 * 1024, b.length + ' bytes');
  assert.deepEqual(jpegSize(b), [1200, 630]); assert.deepEqual([+meta('og:image:width'), +meta('og:image:height')], [1200, 630]); assert.equal(meta('og:image:type'), 'image/jpeg');
});
test('importmap 은 CSP 해시와 같다', () => {
  const s = html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
  assert.ok(readFileSync(new URL('_headers', P), 'utf8').includes(`'sha256-${createHash('sha256').update(s).digest('base64')}'`));
});
test('기기 공유: 있을 때만, 보냄·취소·실패(복사)·복사도 실패', async () => {
  const D = { title: '골목냥', text: 't', url: 'https://site.example/?r=11' }, err = (name) => Object.assign(new Error(name), { name });
  const touch = (on) => () => ({ matches: on }), nav = { share() {} };
  assert.equal(canDeviceShare({}, touch(true)), false); assert.equal(canDeviceShare(nav, touch(true)), true); assert.equal(canDeviceShare(nav, touch(false)), false);
  const go = async (e, ok = true) => { const got = [], copied = []; const r = await deviceShare(D, { share: async (d) => { got.push(d); if (e) throw e; } }, async (t) => { copied.push(t); return ok; }); assert.deepEqual(got, [D]); return [r, copied]; };
  assert.deepEqual(await go(null), ['sent', []]);
  assert.deepEqual(await go(err('AbortError')), ['cancel', []]);
  assert.deepEqual(await go(err('NotAllowedError')), ['copied', [D.url]]);
  assert.deepEqual(await go(err('NotAllowedError'), false), ['fail', [D.url]]);
});
