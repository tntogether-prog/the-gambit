// C-1223-211000. 부활전은 기존 감옥동 종목의 순위판만 사용한다.
export const REVIVAL_ENROLL_MS = 60000;
export const REVIVAL_READ_MS = 60000;
export const revivalGame = n => n >= 4 && n <= 7 ? 'heavy13' : n >= 2 && n <= 3 ? 'time-auction' : null;
export const revivalConfig = id => id === 'heavy13' ? { rounds: 7 } : id === 'time-auction' ? { rounds: 12, budgetMs: 120000 } : {};

export function revivalGroups(ids, count, shuffle) {
  if (!Number.isInteger(count) || count < 1 || new Set(ids).size !== ids.length) return null;
  if (ids.length <= count) return [];
  // 한 사람짜리 조는 경기를 할 필요 없이 그 사람을 1위로 확정할 수 있는지 정해지지 않았다.
  // 임의로 출전자·정원을 바꾸지 말고 확인을 요청한다.
  const small = Math.floor(ids.length / count), extra = ids.length % count;
  if (small < 2 || Math.ceil(ids.length / count) > 7) return null;
  const order = shuffle(ids.slice());
  if (order.length !== ids.length || new Set(order).size !== ids.length || order.some(id => !ids.includes(id))) return null;
  let at = 0;
  return Array.from({ length: count }, (_, i) => {
    const n = small + (i < extra ? 1 : 0);
    const players = order.slice(at, at += n);
    return { players, id: revivalGame(n) };
  });
}

export function revivalWinner(players, res) {
  const rows = res.rankings || [];
  if (res.eliminated?.length || res.unranked?.length || rows.some(r => !Array.isArray(r.ids) || !r.ids.length || !Number.isInteger(r.rank))) return null;
  const ranked = rows.flatMap(r => r.ids.map(id => ({ id, rank: r.rank }))).sort((a,b) => a.rank - b.rank);
  if (ranked.length !== players.length || new Set(ranked.map(r => r.id)).size !== players.length ||
      ranked.some(r => !players.includes(r.id))) return null;
  for (let i=0; i<ranked.length;) {
    if (ranked[i].rank !== i+1) return null;
    const rank = ranked[i].rank;
    do { i++; } while (ranked[i]?.rank === rank);
  }
  const top = ranked.filter(r => r.rank === 1).map(r => r.id);
  return top.length === 1 ? { winner: top[0] } : { ties: top };
}

// G-1222-155408의 명시된 17명 분기만 자동화한다. 다른 일정은 예정 정원이 맞을 때 그대로 진행.
export function revivalPlanInput(plan, actual, alive) {
  const rv = plan.revive;
  if (!rv || actual < 0 || actual > rv.count || alive !== plan.entries[rv.after] - rv.count + actual) return null;
  if (actual === rv.count) return plan;
  if (plan.n !== 17 || plan.R !== 6 || rv.after !== 3 || plan.entries.slice(0,3).join() !== '17,14,11' ||
      plan.entries[3] - rv.count !== 8 || plan.kinds.slice(3).some(k => k !== 'death')) return null;
  const tail = [[8,6,4],[9,6,4],[10,7,4],[11,8,5]][actual];
  return { ...plan, entries: [...plan.entries.slice(0,3), ...tail], revive: actual ? { ...rv, count: actual } : null,
    picked: plan.kinds.slice() };
}
