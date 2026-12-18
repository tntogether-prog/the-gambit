// 공개한 직전 시장별 최저가와 자기 폰만 본다. 자리마다 고정된 전략을 배정하지 않는다.
export function bot(pub, priv, me, rng) {
  if (!priv || priv.quit || priv.mine || pub.phase !== 'pick' || priv.phase !== 'pick' || priv.round !== pub.round) return null;
  const self = pub.players.find((p) => p.id === me);
  if (!self || self.quit || self.done) return null;
  const available = priv.remaining.flatMap((left, i) => left ? [i + 1] : []);
  if (!available.length) return null;
  const last = pub.last?.markets;
  let market = rng.int(pub.marketCount);
  const mine = priv.last;
  // 혼자 깎아 이긴 사람이 있으면 일부는 같은 시장에 돌아와 싼 값으로 견제한다.
  const counter = mine && mine.market < pub.marketCount && !mine.earned &&
    last?.[mine.market]?.winners === 1 && rng.next() < 0.42;
  if (counter) market = mine.market;
  else if (last && rng.next() < 0.25) {
    const counts = last.slice(0, pub.marketCount).map((m) => m.n);
    market = rng.pick(counts.flatMap((n, i) => n === Math.min(...counts) ? [i] : []));
  }
  const previous = last?.[market];
  const roll = rng.next();
  let target;
  if (counter || roll < 0.1) target = available[0];
  else if (roll < 0.26) target = rng.pick(available);
  else if (roll < 0.48 || previous?.n === 0) target = 8 + rng.int(5);
  else if (roll < 0.72) target = (previous?.low ?? 8) - 1;
  else target = (previous?.low ?? 8) - rng.int(4);
  // 두 번 쓴 값이면 가장 가까운 값으로 옮긴다. 거리가 같으면 낮은 쪽.
  const price = available.reduce((best, p) => Math.abs(p - target) < Math.abs(best - target) ? p : best);
  return { t: 'pick', r: pub.round, market, price };
}
