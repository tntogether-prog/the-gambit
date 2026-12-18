// 59-다. 오늘 자격은 방마다 한 번 정한다. 이번 게임 선발·탈락 기록과 따로 둬야
// 설명을 취소하거나 기록을 꺼도, 또 공용 화면을 새로 열어도 자격이 바뀌지 않는다.
export function isActive(s, uid) {
  const r = s.roster[uid];
  return !!r && !r.gone && !r.departure && (!s.rosterLock || s.rosterLock.members.includes(uid));
}

// 관리자도 같은 순서로 읽는다. 준비하지 않은 사람은 탈락자로도 세지 않는다.
export function activeIds(s) {
  return Object.keys(s.roster).filter((id) => isActive(s, id))
    .sort((a, b) => (s.roster[a].seat || 0) - (s.roster[b].seat || 0));
}

export function leaveRoster(s, uid, at, reason) {
  const r = s.roster[uid];
  r.gone = true;
  r.ready = false;
  if (!s.rosterLock) return;                 // 확정 전 등록 취소, 또는 구판 방
  r.departure = { at, reason };
  const e = s.eve;
  // 탈락한 사람이 집에 가도 순위를 바꾸지 않는다. 이미 끝난 저녁의 우승자도 그대로 둔다.
  if (!e || e.out[uid] || e.won?.uid === uid) return;
  e.out[uid] = { n: e.games, at, by: 'leave' };
  e.log.push({ k: 'out', uid, n: e.games, at, by: 'leave' });
}

// 대기실 표시용. 선발·부활·접속 점검에 쓰는 roster에는 탈주자를 다시 넣지 않는다.
// 구판 방은 내보낸 뒤 재참가할 수 있어 원래처럼 현재 명단만 센다.
export function lobbyOutIds(pub) {
  if (!pub.eve) return [];
  return pub.rosterLocked ? Object.keys(pub.eve.out) : pub.roster.filter((r) => r.out).map((r) => r.id);
}

// 폰에는 본인이 나간 사실만 개인 경로로 보낸다. 남의 탈주 사유나 미준비자 명단은 필요 없다.
export function admissionMessage(pub, priv, uid) {
  if (!pub?.rosterLocked || pub.roster.some((r) => r.id === uid)) return '';
  if (priv?.departed) return '오늘 모임에서 나갔어요. 다시 참가할 수 없어요.';
  const reason = priv?.unready ? '준비를 누르지 않아 오늘 게임에는 참가할 수 없어요.' : '이미 시작한 모임이에요. 오늘 게임에는 참가할 수 없어요.';
  return reason + ' 공용 화면으로 함께 봐 주세요.';
}
