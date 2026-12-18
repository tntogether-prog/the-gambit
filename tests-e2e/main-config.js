import assert from 'node:assert/strict';
import { CONFIG } from '../config.js';

// 메인 여섯 종은 설정 줄 전체를 대조하지 않는다. 로컬 중계가 보내는 사본에서만
// 필요한 값들을 덮어써서 새 옵션과 인원별 기본값이 추가돼도 그대로 쓰게 한다.
export function shortMainConfig(source, showMs) {
  const threeRounds = { rounds: 3, showMs, countMs: 700 };
  const changes = {
    'two-thirds': threeRounds,
    'lone-number': { ...threeRounds, playShowMs: showMs },
    'trust-pairs': { ...threeRounds, pickMs: 90000 },
    'price-market': { pickMs: 15000, showMs: 1000, countMs: 400 },
    'doubt-bet': { declareMs: 7000, betMs: 8000, showMs: 1200, countMs: 400 },
    'bluff-relay': { laps: 1, sendMs: 7000, judgeMs: 6000, relayMs: 5000, finalMs: 5000, showMs: 1000 },
  };
  for (const [id, options] of Object.entries(changes)) {
    assert.ok(CONFIG.games[id]?.talkMs > 0, id + '의 상의 설정을 확인하세요');
    source += `\nObject.assign(CONFIG.games['${id}'], ${JSON.stringify({ ...options, talkMs: 2000 })});\n`;
  }
  return source;
}
