// 저장한 틀과 현재 게임 목록으로 한 판의 후보를 검사한다. 투표·추첨·탈락 처리를 실행하지 않는다.
// 다음 판을 검사할 때는 예정표 대신 실제 끝난 게임 id를 시간순으로 played에 넘긴다.
import { check } from './day-plan.js';
import { GAME_LIST } from './registry.js';
import { problemWith } from './engine.js';
import { roleProblem } from './gambit-play.js';

function preferUnused(ids, played) {
  const last = new Map(played.map((id, i) => [id, i]));
  const fresh = ids.filter(id => !last.has(id));
  if (fresh.length) return fresh;
  // 모두 썼을 때만 가장 오래전에 한 게임부터. 네모 세기는 같은 날 다시 내지 않는다.
  return ids.filter(id => id !== 'square-count').sort((a, b) => last.get(a) - last.get(b));
}

function mainEligible(m, r) {
  if (problemWith(m, r.x)) return false;
  if (r.semi) return !roleProblem(m.id, 'semi', r.x, r.x);
  if (m.id === 'hit-stay') return false;  // 기존 5명판은 자체 탈락이 있어 자동 메인으로 쓰지 않는다
  if (m.id === 'square-count') return !r.d; // 미통과자 사이에서 단독 꼴찌를 고르지 않는다
  if (m.kind !== 'main' && !['time-auction', 'heavy13'].includes(m.id)) return false;
  return !roleProblem(m.id, 'main', r.x, r.x);
}

// 감옥동의 현행 자체 탈락 수와, 순위표를 받아 딜러가 따로 잘라야 하는 경우를 분리한다.
// 러시안 룰렛·그라데이션·저격 홀덤은 일부 공동 순위가 규칙이므로 다른 수를 허용하지 않는다.
function eliminationMode(m, r) {
  if (r.kind === 'death') return m.kind === 'duel' && !problemWith(m, 2) ? 'duel' : null;
  if (m.kind !== 'prison' || problemWith(m, r.m)) return null;
  const fixed = { 'russian-roulette': 2, gradation: r.m - 1, 'sniper-holdem': 1 };
  if (Object.hasOwn(fixed, m.id)) return fixed[m.id] === r.e ? 'native' : null;
  if (!['time-auction', 'heavy13', 'piggy-bank', 'wall-baduk', 'wall-baduk-2', 'formula-tower'].includes(m.id)) return null;
  const drops = m.id === 'heavy13' && r.m === 7 ? 2 : 1;
  return r.e === drops ? 'native' : 'rank';
}

export function roundOptions(round, played = []) {
  const main = [], native = [], rank = [];
  for (const { meta } of GAME_LIST) {
    if (mainEligible(meta, round)) main.push(meta.id);
    const mode = eliminationMode(meta, round);
    if (mode === 'rank') rank.push(meta.id);
    else if (mode) native.push(meta.id);
  }
  // 순위 자르기가 아직 연결되지 않은 후보를 현재 실행 가능한 목록에 섞지 않는다.
  return { main: preferUnused(main, played), native: preferUnused(native, played), rank: preferUnused(rank, played) };
}

export function inspectPlan(saved) {
  const plan = check(saved);
  if (!plan.ok) return { ok: false, reason: plan.reason, rounds: [] };
  const rounds = plan.rounds.map(r => ({ ...r, ...roundOptions(r) }));
  return { ok: rounds.every(r => r.main.length && r.native.length), rounds };
}

// 순위 경계가 분명할 때만 분류한다. 탈주·미입력·인원 변동은 자동으로 패배 처리하지 않는다.
// groups는 앞에서부터 자르는 인원 수다. 메인에서는 [확정 생존, 탈락 후보, 즉시 탈락],
// 탈락 매치에서는 [생존, 탈락]이다. 입력은 게임 결과 그대로 두며 장부나 명단을 바꾸지 않는다.
export function partitionRanks(players, result, groups) {
  const invalid = reason => ({ ok: false, reason });
  if (!Array.isArray(players) || !players.length || new Set(players).size !== players.length ||
      !Array.isArray(groups) || !groups.every(n => Number.isInteger(n) && n >= 0) ||
      groups.reduce((a, b) => a + b, 0) !== players.length) return invalid('계획과 참가 인원이 다릅니다');
  if (!Array.isArray(result?.rankings) || result.unranked?.length) return invalid('순위가 없는 참가자가 있습니다');
  const left = new Set(players), byRank = new Map();
  for (const row of result.rankings) {
    const { rank, ids } = row || {};
    if (!Number.isInteger(rank) || rank < 1 || !Array.isArray(ids) || !ids.length) return invalid('순위가 올바르지 않습니다');
    if (!byRank.has(rank)) byRank.set(rank, []);
    for (const uid of ids) {
      if (!left.delete(uid)) return invalid('명단과 다른 참가자 또는 중복 순위가 있습니다');
      byRank.get(rank).push(uid);
    }
  }
  if (left.size) return invalid('순위가 누락됐습니다');
  const rows = [...byRank].sort(([a], [b]) => a - b);
  let next = 1;
  for (const [rank, ids] of rows) {
    if (rank !== next) return invalid('순위에 빈자리나 겹친 자리가 있습니다');
    next += ids.length;
  }
  const out = [];
  let index = 0;
  for (const count of groups) {
    const ids = [];
    while (ids.length < count) {
      const row = rows[index++][1];
      if (row.length + ids.length > count) return invalid('동점자가 순위 경계에 걸렸습니다');
      ids.push(...row);
    }
    out.push(ids);
  }
  return { ok: true, groups: out };
}
