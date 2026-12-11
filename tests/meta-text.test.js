// 게임 설명 문구(meta.summary, meta.rules, meta.detail)의 꼴을 확인한다.
// 공용 화면이 소리 내어 읽는 것은 summary와 rules뿐이다. 길어지면 듣는 사람이 지치므로 줄 수와 길이를 붙잡아 둔다.
// detail은 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도 등)이고, 폰의 "게임 설명"에서 "자세한 규칙 보기"를 눌렀을 때만 보인다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_LIST } from '../core/registry.js';

test('게임 설명: 모든 게임에 요약 한 줄과 규칙 세 줄 이상이 있다', () => {
  for (const { meta } of GAME_LIST) {
    assert.ok(typeof meta.summary === 'string' && meta.summary.length >= 10, `${meta.name}: 요약`);
    assert.ok(Array.isArray(meta.rules) && meta.rules.length >= 3, `${meta.name}: 규칙 세 줄 이상`);
    for (const r of meta.rules) assert.ok(typeof r === 'string' && r.trim() === r && r.length > 0, `${meta.name}: 규칙 줄`);
  }
});

test('게임 설명: 자세한 규칙을 따로 둔 게임은 읽는 문구가 짧다(일곱 줄, 줄마다 80자, 요약 80자 안)', () => {
  const short = GAME_LIST.filter(({ meta }) => meta.detail);
  assert.ok(short.length >= 24, '자세한 규칙을 따로 둔 게임 수');
  for (const { meta } of short) {
    assert.ok(Array.isArray(meta.detail) && meta.detail.length >= meta.rules.length, `${meta.name}: 자세한 규칙이 읽는 문구보다 짧을 수 없다`);
    assert.ok(meta.rules.length <= 7, `${meta.name}: 규칙 ${meta.rules.length}줄`);
    assert.ok(meta.summary.length <= 80, `${meta.name}: 요약 ${meta.summary.length}자`);
    for (const r of meta.rules) assert.ok(r.length <= 80, `${meta.name}: ${r.length}자 "${r}"`);
  }
});
