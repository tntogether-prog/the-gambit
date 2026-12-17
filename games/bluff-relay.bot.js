// 연습 상대. 공개된 벌점·표식과 자기 폰에 온 정보만 사용한다.
// 확정 뒤 공개 화면이 먼저 바뀌어도 이전 개인 자료로 엉뚱한 선택을 하지 않는다.
import { MARKS } from './bluff-relay.logic.js';

export function bot(pub, priv, me, rng) {
  const { actor, players, phase, round, seq } = pub;
  if (!priv || priv.quit || actor == null || players[actor]?.id !== me || priv.turn !== seq) return null;
  const action = { r: round, phase, seq };
  const mine = players[actor];

  if (phase === 'judge' || phase === 'final') {
    const claim = pub.claims.at(-1);
    // 많이 쌓인 표식을 받았다고 들으면 넘기기를 아껴 두기보다 먼저 쓴다.
    if (phase === 'judge' && priv.mayPeek && rng.next() < (mine.marks[claim] ? 0.68 : 0.34)) {
      return { ...action, t: 'peek' };
    }
    // 직전 발신자가 지난 차례에도 속였다면 이번에도 조금 더 의심한다.
    const prev = pub.last;
    const lied = prev?.card != null && prev.path.at(-2) === pub.path.at(-2) && prev.claims.at(-1) !== prev.card;
    return { ...action, t: 'judge', truth: rng.next() < (lied ? 0.38 : 0.51) };
  }

  if ((phase !== 'send' && phase !== 'relay') || !priv.targets?.length) return null;
  const hand = phase === 'send' ? priv.hand : [priv.card];
  if (!hand?.length || hand.some((m) => m == null)) return null;
  // 상대에게는 큰 벌점, 내가 떠안으면 작은 벌점인 조합을 선호한다. 일부는 자유롭게 고른다.
  const choices = priv.targets.flatMap((to) => hand.map((m, slot) => ({
    to, slot, m, value: players[to].marks[m] - mine.marks[m] * 0.8,
  })));
  const best = Math.max(...choices.map((c) => c.value));
  const { to, slot, m } = rng.pick(rng.next() < 0.72 ? choices.filter((c) => c.value === best) : choices);
  const claim = rng.next() < 0.5 ? m : rng.pick(MARKS.map((_, i) => i).filter((i) => i !== m));
  return { ...action, t: phase, to, claim, ...(phase === 'send' ? { slot } : {}) };
}
