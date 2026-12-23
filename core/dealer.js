// 오늘 게임 짜기의 수치와 실제 판정의 연결. 원래 순위와 탈락을 쓰며, 동점이나 빠진 순위를 임의로 메우지 않는다.
import { check } from './day-plan.js';
import { revivalGame } from './revival.js';
import { roleProblem } from './gambit-play.js';

const ranked = new Set(['two-thirds', 'lone-number', 'trust-pairs', 'price-market', 'doubt-bet', 'bluff-relay', 'heavy13', 'time-auction']);
const prison = new Set(['heavy13', 'russian-roulette', 'time-auction', 'piggy-bank', 'sniper-holdem', 'formula-tower', 'wall-baduk', 'wall-baduk-2', 'gradation']);
export const roleOf = kind => ({ main: 'main', semi: 'semi', final: 'final', prison: 'elim', death: 'elim' })[kind];

export function seats(plan, index, alive) {
  const r = plan.rounds[index];
  if (!r) return alive.length === 2
    ? { index, kind: 'final', players: alive, wins: [0, 0], used: [], goal: plan.final === 'bo3' ? 2 : 1 }
    : { issue: '결승에 나갈 두 사람을 확인해 주세요.' };
  if (r.revive) return { index, kind: 'revive', players: [], round: r };
  if (r.x !== alive.length) return { issue: `계획은 ${r.x}명, 현재 참가자는 ${alive.length}명입니다. 오늘 게임 짜기에서 인원을 맞춰 주세요.` };
  return { index, kind: r.semi ? 'semi' : 'main', players: alive, round: r };
}

export function prisonOut(id, n) {
  return id === 'gradation' || id === 'russian-roulette' || (id === 'heavy13' && n === 7) ? 2 : 1;
}

// 오늘의 기록을 그대로 센다. 취소한 추첨, 수동 탈락·복귀는 경기 횟수에 넣지 않는다.
// 사용 횟수가 0인 후보가 있으면 그것만, 모두 해 봤으면 가장 적게 한 것만 남긴다.
function leastPlayed(ids, log) {
  if (ids.length < 2 || !log.length) return ids;
  const counts = new Map(ids.map(id => [id, 0]));
  for (const entry of log) {
    if (entry.k === 'game' && counts.has(entry.id)) counts.set(entry.id, counts.get(entry.id) + 1);
  }
  const min = Math.min(...counts.values());
  return ids.filter(id => counts.get(id) === min);
}

export function candidates(games, step, problemWith, log = []) {
  const { kind, players, left } = step;
  const n = players.length, role = roleOf(kind);
  if (kind === 'revive') return ['heavy13', 'time-auction'].filter(id => games.has(id));
  if (kind === 'tiebreak') return games.has('square-count') && !problemWith(games.get('square-count').meta, n) ? ['square-count'] : [];
  if (kind === 'revivalGroup') {
    const id = revivalGame(n);
    return id && games.has(id) && !problemWith(games.get(id).meta, n) ? [id] : [];
  }
  const choices = [...games.values()].map(g => g.meta).filter(m =>
    !problemWith(m, n) && !roleProblem(m.id, role, n, n));
  if (kind === 'prison') {
    // 인원만 맞는 게임을 뽑았다가 한 명을 더 떨어뜨리거나 다음 판을 못 여는 일이 없도록 끝까지 확인한다.
    if (n < 3 || left < 1 || left >= n) return [];
    const ids = choices.filter(m => prison.has(m.id)).map(m => m.id);
    // 같은 횟수라면 기존처럼 한 번에 끝나는 대진 우선. 이미 한 게임만 한 번에
    // 끝낼 수 있다면, 여러 번에 나눠도 정확히 끝낼 수 있는 새 게임부터 뽑는다.
    const viable = ids.filter(id => {
      const k = prisonOut(id, n);
      return k === left || (k < left && candidates(games, { kind, players: players.slice(k), left: left - k }, problemWith).length > 0);
    });
    const pool = leastPlayed(viable, log);
    const exact = pool.filter(id => prisonOut(id, n) === left);
    return exact.length ? exact : pool;
  }
  const ids = choices.filter(m => {
    if (kind === 'semi') return m.id === 'hit-stay';
    if (kind === 'main') return ranked.has(m.id);
    return (kind === 'death' || kind === 'final') && m.kind === 'duel' && n === 2;
  }).map(m => m.id);
  // 결승은 오늘의 다른 대진과 분리하고 결승에서 이미 쓴 종목만 제외한다.
  if (kind === 'final') return ids.filter(id => !step.used?.includes(id));
  return leastPlayed(ids, log);
}

export const readPlan = saved => check(saved && Array.isArray(saved.picked) && Number.isInteger(saved.R)
  ? { ...saved, picked: saved.picked.slice(0, saved.R) } : saved);

const invalid = () => ({ issue: '순위나 탈락자를 확정할 수 없어 자동 진행을 멈췄습니다. 결과와 명단을 확인해 주세요.' });
const same = (a, b) => a.length === b.length && new Set(a).size === a.length &&
  new Set(b).size === b.length && b.every(id => a.includes(id));

// 반환값 out은 이번 게임에서 실제로 탈락할 사람. 특히 2선승제에서는 1패만으로 탈락 기록이나 지갑을 건드리지 않는다.
export function progression(plan, step, res, alive, gameId, shuffle) {
  const { players, kind, index, round } = step;
  const out = res.eliminated || [];
  const n = players.length;
  if (!players.every(id => alive.includes(id)) || !plan.ok) return invalid();
  if (kind === 'main' || kind === 'semi') {
    // 공동 2위 두 명 다음은 4위. 결과 원본은 그대로 두어 수동 진행과 같은 갬빗 계산을 쓴다.
    const rows = res.rankings || [];
    if (out.length || res.unranked?.length || !same(alive, players) || round.x !== n ||
        rows.some(r => !Array.isArray(r.ids) || !r.ids.length || !Number.isInteger(r.rank))) return invalid();
    const rankedIds = rows.flatMap(r => r.ids.map(id => ({ id, rank: r.rank }))).sort((a, b) => a.rank - b.rank);
    const order = rankedIds.map(r => r.id);
    if (!same(order, players)) return invalid();
    const end = n - round.d, pass = end - round.m;
    if ((kind === 'semi' && pass !== 1) || pass < 1 || end > n || pass >= end) return invalid();
    const ties = [];
    for (let i = 0; i < n;) {
      const rank = rankedIds[i].rank;
      if (rank !== i + 1) return invalid();
      let j = i + 1;
      while (j < n && rankedIds[j].rank === rank) j++;
      const pending = [];
      if (i < pass && pass < j) pending.push(kind === 'semi' ? '결승 직행' : '라운드 통과');
      if (i < end && end < j) pending.push('바로 탈락');
      if (pending.length) ties.push({ rank, ids: order.slice(i, j), pending, slots: Math.max(...[pass, end].filter(c => i < c && c < j)) - i });
      i = j;
    }
    if (ties.length) return { issue: '동점으로 다음 대진을 정하지 못했습니다.', ties };
    const next = { index, kind: round.kind, players: order.slice(pass, end), left: round.e, round };
    if (next.kind === 'death' && next.players.length > 2) {
      // 55번. 메인에서 갈 사람은 순위로 정해졌다. 대진 순서만 한 번 추첨해 저장한다.
      const queue = shuffle(next.players);
      next.players = queue.slice(0, 2);
      next.queue = queue.slice(2);
    }
    return { out: order.slice(end), next };
  }
  const k = kind === 'prison' ? prisonOut(gameId, n) : 1;
  if (out.length !== k || new Set(out).size !== k || out.some(id => !players.includes(id))) return invalid();
  const rest = alive.filter(id => !out.includes(id));
  if (kind === 'final') {
    if (!same(alive, players)) return invalid();
    const wins = step.wins.slice();
    const winner = players.indexOf(rest[0]);
    wins[winner]++;
    return wins[winner] === step.goal ? { out, champion: rest[0], wins }
      : { out: [], wins, next: { ...step, wins, used: [...step.used, gameId] } };
  }
  if (kind === 'death' && step.left > 1) {
    // 일반 데스매치는 한 번씩만. 준결승에서는 앞 대결의 승자를 맨 뒤에 붙여 한 명이 남을 때까지.
    const waiting = (step.queue || []).slice();
    if (round.semi) waiting.push(players.find(id => !out.includes(id)));
    if (waiting.length < 2 || waiting.some(id => !rest.includes(id))) return invalid();
    return { out, next: { ...step, players: waiting.slice(0, 2), queue: waiting.slice(2), left: step.left - 1 } };
  }
  if (step.left > k) return { out, next: { ...step, left: step.left - k, players: players.filter(id => !out.includes(id)) } };
  return { out, next: seats(plan, index + 1, rest) };
}

export function summarize(step) {
  const n = step.players.length;
  if (step.kind === 'revive') return '부활전 · ' + step.round.count + '명이 다시 들어와요';
  if (step.kind === 'tiebreak') return '경계 동점 · 네모 세기 3판 2선승 · ' + n + '명 중 ' + step.groups[step.group].slots + '자리 확정';
  if (step.kind === 'revivalGroup') return '부활전 · ' + (step.group + 1) + '조 ' + n + '명 · 1위가 다시 들어와요';
  const r = step.round;
  if (step.kind === 'final') return step.goal === 1 ? '결승 · 단판' : `결승 · 2선승 · ${step.wins[0]} 대 ${step.wins[1]}`;
  const place = r.kind === 'prison' ? '감옥동' : '데스매치';
  if (step.kind === 'death') return `${r.no}라운드 데스매치 · 1대1 · 이번 대결에서 1명 탈락 · 남은 대결 ${step.left}번`;
  if (step.kind === 'prison') return `${r.no}라운드 ${place} · ${n}명 중 ${step.left}명 탈락`;
  const cut = r.d ? `꼴찌 ${r.d}명 탈락 · 그 위` : '하위';
  return `${r.no}라운드 ${r.semi ? '준결승' : '메인 매치'} · ${n}명 참가 · ${cut} ${r.m}명 ${place}행`;
}
