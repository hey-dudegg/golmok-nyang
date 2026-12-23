# vendor 원본 대조 (M26-19, 2026-12-23)

외부 라이브러리·글꼴을 저장소에 직접 둔 폴더입니다(빌드 없음). 공식 배포본을 새 폴더에 내려받아 SHA-256 으로 대조했고, 내려받은 코드는 실행하지 않았습니다.

| 파일 | 버전 | 출처 | SHA-256 | 결과 |
|---|---|---|---|---|
| three-0.160.0/build/three.module.js | three 0.160.0 | https://registry.npmjs.org/three/-/three-0.160.0.tgz (package/build/) | 76dea8151bc9352aef3528b4262e249b2604f62543828328db978d060d61a495 | 일치 |
| three-0.160.0/examples/jsm/controls/OrbitControls.js | three 0.160.0 | 같은 tarball (package/examples/jsm/controls/) | 5a44a9e86a2a0fb11933eed69bc2cd33c76a496854c1aed6ed776efa87d7b064 | 일치 |
| three-0.160.0/LICENSE | three 0.160.0 | 같은 tarball (package/LICENSE) | 852e0e8699169bf9f6fdc6bda3e682d078dcbc738b5d33e74df594721bff271d | 일치 |
| supabase-js-2.118.0/LICENSE | supabase-js 2.118.0 | https://registry.npmjs.org/@supabase/supabase-js/-/supabase-js-2.118.0.tgz (package/LICENSE) | 334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936 | 일치 |
| supabase-js-2.118.0/supabase.mjs | supabase-js 2.118.0 | 위 tarball 의 패키지들을 esbuild 로 한 파일에 묶고 압축한 것 | f145c9f088a5400619a9092f6b841e7d7d80d6089cb446b6b591711f1be5b706 | 대조 불가: 공식 배포본이 아니라 묶음 가공본이라 파일 해시가 다를 수밖에 없음 |
| supabase-js-2.118.0/LICENSE-* (auth-js 등 8개) | 각 하위 패키지 | 하위 패키지 라이선스 사본 | - | 대조 불가: 하위 패키지 tarball 은 내려받지 않음 |
| fonts/*.woff2 (295개), fonts.css | Gowun Batang·Gowun Dodum·IBM Plex Mono | Google Fonts 조각(unicode-range) | - | 대조 불가: 조각 파일 이름이 주소 해시라 원래 주소·버전을 알 수 없고, 현재 Google Fonts 가 주는 파일(5종 확인)과 해시가 달랐음 |
| fonts/OFL-*.txt (3개) | - | 각 글꼴의 OFL 1.1 전문 | - | 대조 불가: 공식 사본과 대조하지 않음 |

다시 대조하려면 같은 tarball 을 내려받아(설치·실행 없이) `sha256sum` 으로 비교하세요. 이 폴더 파일은 직접 고치지 않습니다.
