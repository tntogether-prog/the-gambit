// 지난 방의 결과 읽기(2026-12-13, 질문 47-아). 관리자 화면의 "결과 보기"가 쓴다.
// 공용 화면은 진행 상태 전체를 방의 복구 기록(rooms/{코드}/host/snap)에 남긴다. 관리자는 방 안을 모두 읽을 수 있으므로(서버 규칙의 rooms/.read),
// 그 방을 만든 노트북이 아니어도, 공용 화면의 사용 기간이 끝났어도 이 기록에서 스코어카드 재료를 다시 만들 수 있다.
// 상태를 바꾸지 않는 순수 함수만 둔다. 계산은 공용 화면·폰과 같은 core/scorecard.js를 쓴다.

import { activeIds } from './roster.js';
import { unpack } from './room.js';
import { finalCardOf } from './scorecard.js';

/**
 * 복구 기록(host/snap 노드 그대로)에서 결과를 뽑는다. 기록이 없거나 명단이 깨졌으면 null.
 * 돌려주는 것
 *   names: 명단에 있는 사람 이름(자리 순서). 탈락 기록이 없는 방에서 "누가 왔는지"만이라도 보여 주려고
 *   card:  스코어카드 재료(finalCardOf 결과). 탈락 기록을 켜지 않았거나 끝난 게임이 없거나 기록이 깨졌으면 null
 *   broken: 탈락 기록은 있는데 모양이 깨져서(빈 줄, 순위표가 빠진 게임 등) 스코어카드를 만들 수 없으면 true
 *   phase: 마지막 단계(lobby, play …), n: 기록 번호
 * 살아 있는 사람은 엔진의 aliveIds()와 같은 방법으로 센다: 명단에서 내보내지 않았고(gone 없음) 탈락하지 않은 사람, 자리 순서.
 * 다만 엔진이 붙잡아 둔 우승자(eve.won, scorecard.js wonOf)가 맞으면 우승이 정해진 때의 기록으로 만든다(scorecard.js finalCardOf, 엔진과 같게).
 * 확정 명단과 탈주자는 공용 화면과 같은 함수로 거른다(core/roster.js).
 *
 * 2026-12-14 ChatGPT 검수(G-1213-205027-2의 R2): 명단과 게임 수는 있는데 log에 빈 줄(null)이 있거나 게임 줄에 순위표(ranks)가 빠진 기록이면
 * cardOf가 예외를 던져 "결과 보기"가 아무것도 열지 못했다. 이제 기록 줄의 모양을 먼저 보고, 깨졌으면 card 없이 broken: true와 명단을 돌려준다
 * (관리자 화면은 "기록이 불완전합니다" 안내와 참가자 이름을 보인다). 그래도 계산 중에 예외가 나면 같은 방법으로 돌려준다.
 */
export function resultOf(snapNode) {
  const s = unpack(snapNode);
  if (!s || typeof s !== 'object' || !s.roster || typeof s.roster !== 'object') return null;
  const active = activeIds(s);
  // 첫 게임 전에는 카드 없이 명단만 보인다. 이번 기록에 남은 탈주자도 원래 자리 순으로 센다.
  const present = s.rosterLock && s.eve
    ? s.rosterLock.members.filter((id) => active.includes(id) || (s.roster[id]?.departure && s.eve.out?.[id]))
    : active;
  const base = {
    names: present.map((id) => String(s.roster[id].name || '?')),
    phase: typeof s.phase === 'string' ? s.phase : null,
    n: typeof s.n === 'number' ? s.n : null,
  };
  // 탈락 기록을 켜지 않았거나(eve 없음) 끝난 게임이 없으면 스코어카드가 없을 뿐 깨진 것이 아니다
  const eve = s.eve && typeof s.eve === 'object' ? s.eve : null;
  if (!eve || !(eve.games > 0)) return { ...base, card: null, broken: false };
  // 끝난 게임이 있다고 적혀 있는데 log·out이 통째로 없거나, 게임 줄 수가 적힌 게임 수와 다르면 깨진 기록이다
  // (재검수 G-1214-024738: 예전에는 log나 out이 통째로 없으면 "탈락 기록을 켜지 않았다"로, log가 비면 빈 스코어카드로 보였다).
  // 엔진은 게임이 끝날 때마다 games를 하나 올리고 게임 줄을 하나 남기므로(core/engine.js의 recordResult) 둘은 늘 같다.
  if (!eveOk(eve) || eve.log.filter((e) => e.k === 'game').length !== eve.games) return { ...base, card: null, broken: true };
  // 붙잡아 둔 우승이 맞으면 우승이 정해진 때의 기록으로, 아니면 지금 살아 있는 사람으로 센다(엔진 buildPublic과 같은 finalCardOf.
  // 우승 뒤 새로 들어온 사람이 "생존"으로 보이거나(G-1218-013400 B·C) 손으로 탈락시킨 새 사람이 준우승이 되지 않게(G-1218-110745 1))
  try {
    return { ...base, card: finalCardOf(eve, s.roster, active.filter((id) => !eve.out[id])), broken: false };
  } catch {
    return { ...base, card: null, broken: true };   // 모양 검사를 지나도 계산이 실패하면 깨진 기록으로 본다(결과 보기가 멈추지 않게)
  }
}

const isIds = (a) => Array.isArray(a) && a.every((id) => typeof id === 'string');

/**
 * 탈락 기록이 cardOf·computeScorecard가 읽을 수 있는 모양인지. 엔진이 쓰는 모양(core/engine.js의 eve.log.push 두 곳)과 같다.
 *   게임 줄: { k: 'game', n, id, name, at, players: [uid], ranks: [{ r, ids: [uid] }], out: [uid], alive? }
 *     ranks의 r은 순위 숫자이거나, 순위가 없는 사람(네모 세기 미통과, 여럿이 하는 게임에서 내지 않음·그만둠)이면 null이다
 *     (엔진이 결과의 unranked를 r: null로 남긴다). 12.14-8은 null을 깨진 것으로 보는 실수가 있어 그런 저녁이 "기록 불완전"으로 보였다.
 *   손으로 고친 줄: { k: 'out' | 'in', uid, n, at }
 *   out(지금 탈락한 사람): { uid: { at, n?, by? } }
 */
export function eveOk(eve) {
  if (!eve || typeof eve !== 'object' || !Array.isArray(eve.log) || !eve.out || typeof eve.out !== 'object') return false;
  if (!Object.values(eve.out).every((o) => o && typeof o === 'object')) return false;
  return eve.log.every((e) => {
    if (!e || typeof e !== 'object') return false;
    if (e.k === 'game') {
      return isIds(e.players) && isIds(e.out) &&
        Array.isArray(e.ranks) && e.ranks.every((r) => r && typeof r === 'object' && (typeof r.r === 'number' || r.r === null) && isIds(r.ids));
    }
    if (e.k === 'out' || e.k === 'in') return typeof e.uid === 'string';
    return false;
  });
}
