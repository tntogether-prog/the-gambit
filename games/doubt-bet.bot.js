// 직접 볼 수 있는 내 세 기호와 공개된 선언만 쓴다. 자리가 경기마다 섞이므로 판단 기준도 돌아간다.
export function bot(pub, priv, me, rng) {
  if (!priv?.canAct || priv.seq !== pub.seq || priv.hand?.length !== 3) return null;
  const player = pub.players[priv.i];
  if (!player || player.id !== me || player.quit || player.done) return null;
  const action = { t: pub.phase, r: pub.round, seq: pub.seq };
  const count = (color) => priv.hand.filter((c) => c === color).length;
  if (pub.phase === 'declare' && pub.caller === priv.i) {
    const color = rng.int(3);
    // 보통은 내 패가 드물면 낮게, 많으면 높게 불러 상대를 헷갈리게 한다. 패를 읽히지 않도록 가끔 반대로 부른다.
    const x = count(color);
    const high = x === 1 || rng.next() < 0.35 ? rng.int(2) : Number(x >= 2);
    return { ...action, color, min: pub.low + high };
  }
  if (pub.phase !== 'bet' || !pub.claim || pub.caller === priv.i) return null;
  const x = count(pub.claim.color);
  const high = pub.claim.min > pub.low;
  // 내 패를 빼면 남은 같은 기호의 기댓값은 n-1개. 문턱만 보거나 내 패를 보수적·적극적으로 반영하는 상대를 섞는다.
  const expected = pub.n - 1 + x;
  const style = priv.i % 5;
  const yes = [!high, expected >= pub.claim.min, x >= 1, x >= 2, expected >= pub.claim.min][style];
  const confident = style === 4 ? expected > pub.claim.min || expected + 1 < pub.claim.min : x !== 1;
  const spend = priv.tickets >= pub.rounds - pub.round + 1 || (style === 1 ? rng.next() < 0.5 : confident);
  return { ...action, yes, stake: priv.tickets > 0 && spend ? 2 : 1 };
}
