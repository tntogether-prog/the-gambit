// 지난 방의 결과 읽기(2026-12-13, 질문 47-아). 관리자 화면의 "결과 보기"가 쓴다.
// 공용 화면은 진행 상태 전체를 방의 복구 기록(rooms/{코드}/host/snap)에 남긴다. 관리자는 방 안을 모두 읽을 수 있으므로(서버 규칙의 rooms/.read),
// 그 방을 만든 노트북이 아니어도, 공용 화면의 사용 기간이 끝났어도 이 기록에서 스코어카드 재료를 다시 만들 수 있다.
// 상태를 바꾸지 않는 순수 함수만 둔다. 계산은 공용 화면·폰과 같은 core/scorecard.js를 쓴다.

import { unpack } from './room.js';
import { cardOf } from './scorecard.js';

/**
 * 복구 기록(host/snap 노드 그대로)에서 결과를 뽑는다. 기록이 없거나 깨졌으면 null.
 * 돌려주는 것
 *   names: 명단에 있는 사람 이름(자리 순서). 탈락 기록이 없는 방에서 "누가 왔는지"만이라도 보여 주려고
 *   card:  스코어카드 재료(cardOf 결과). 탈락 기록을 켜지 않았거나 끝난 게임이 없으면 null
 *   phase: 마지막 단계(lobby, play …), n: 기록 번호
 * 살아 있는 사람은 엔진의 aliveIds()와 같은 방법으로 센다: 명단에서 내보내지 않았고(gone 없음) 탈락하지 않은 사람, 자리 순서.
 * 엔진을 띄우지 않고 읽기만 하려고 그 몇 줄을 여기에 옮겼다. 엔진(core/engine.js의 activeIds, aliveIds)을 바꾸면 여기도 맞춘다.
 */
export function resultOf(snapNode) {
  const s = unpack(snapNode);
  if (!s || typeof s !== 'object' || !s.roster || typeof s.roster !== 'object') return null;
  const seatOf = (r) => (r && typeof r.seat === 'number' ? r.seat : 0);
  const active = Object.entries(s.roster).filter(([, r]) => r && !r.gone).sort((a, b) => seatOf(a[1]) - seatOf(b[1])).map(([id]) => id);
  const eve = s.eve && typeof s.eve === 'object' && Array.isArray(s.eve.log) && s.eve.out && typeof s.eve.out === 'object' ? s.eve : null;
  const alive = eve ? active.filter((id) => !eve.out[id]) : active;
  return {
    names: active.map((id) => String(s.roster[id].name || '?')),
    card: eve && eve.games > 0 ? cardOf(eve, s.roster, alive) : null,
    phase: typeof s.phase === 'string' ? s.phase : null,
    n: typeof s.n === 'number' ? s.n : null,
  };
}
