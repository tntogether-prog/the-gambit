// 59-다 ②. 접속 목록은 일시적인 관측값이고, 대기 시각과 한도는 판에 속한다.
// 진행 중인 사람만 다룬다. 낸 답·카드·비밀 역할로 끊김 대상을 좁히지 않는다.
// 세거나 외우는 중에는 다른 참가자의 폰 때문에 시계를 멈추지 않는다.
// 2026-12-22 YS 확정(C-1222-124500): 나머지 30종은 기존처럼 합계 최대 1분 기다리고, 못 돌아오면 각 종목의 시간 초과 판정을 적용한다.
// 네모 세기 동점 판정은 탈락·부활이 걸린 맞대결이므로 보통 네모 세기와 다르게 기다린다.
export const continuesOffline = (id, role) => (id === 'square-count' && role !== 'tiebreak') || id === 'hexagon';

export function missingPlayers(game, online) {
  const { id, players, st } = game;
  return players.filter((uid) => {
    if (online[uid] || st.quit?.[uid]) return false;
    if (id === 'bluff-relay' && st.players.find((p) => p.id === uid)?.quit) return false;
    if (id === 'square-count' && st.passed.includes(st.who[uid])) return false;
    if (id === 'hit-stay' && st.outs.includes(uid)) return false;
    if (id === 'gradation' && !(st.phase === 'between' ? st.next.pair : st.pair).includes(uid)) return false;
    if ((id === 'wall-baduk' || id === 'wall-baduk-2') && !st.players.includes(uid)) return false;
    // 생존한 사람도 남은 칩을 나누는 차례에는 아직 결정할 일이 있다.
    if (id === 'sniper-holdem' && st.safe.includes(uid) && st.cur !== uid) return false;
    if (id === 'trust-pairs' && st.phase === 'pick' && st.rest.includes(st.pids.indexOf(uid))) return false;
    if (id === 'lone-number' && st.phase === 'playoff' && !st.po.groups.some((group) => group.includes(uid))) return false;
    if (id === 'time-auction' && st.playoff && !st.playoff.ids.includes(uid)) return false;
    return true;
  });
}

// 전원이 빨리 돌아오면 바로 잇는다. 긴 끊김에서는 재개 예고 도중 한 명만
// 다시 끊겨도 예고만 취소한다. 겹친 대기 및 예고도 판당 하나의 시계로 센다.
export function updateWait(wait, missing, now, countdown = false) {
  const goAt = missing.length ? null : wait.goAt ?? (!countdown && now - wait.at <= 2000 ? now : now + 3000);
  if (now >= wait.until || (goAt !== null && now >= goAt)) return 'end';
  if (wait.goAt === goAt && wait.missing.length === missing.length &&
      wait.missing.every((uid, i) => uid === missing[i])) return 'same';
  wait.missing = missing;
  wait.goAt = goAt;
  return 'changed';
}

export function currentWait(s) {
  if (s.phase === 'rules') return s.rules?.wait;
  if (s.phase === 'play' && s.paused?.by === 'connection') return s.paused;
  return null;
}

// 복구 기록에는 uid를 두되 공개 안내에는 인원과 시각만 보낸다.
export function waitView(s) {
  const w = currentWait(s);
  return w ? { count: w.missing.length, until: w.until, goAt: w.goAt ?? null, ...(w.earlyStrategy ? { earlyStrategy: true } : {}) } : null;
}
