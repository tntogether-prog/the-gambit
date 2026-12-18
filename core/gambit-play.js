// 진행자가 고르는 역할과 각 게임의 기본 용도를 구분한다.
const costs = { 'square-count': 2, 'trust-pairs': 1, 'time-auction': 2 };
export function roleProblem(id, role, count, alive) {
  if (role === 'semi') {
    if (id !== 'hit-stay' || count < 3 || count > 5) return '준결승 힛스테이는 3~5명이 합니다';
    if (count !== alive) return '준결승에는 생존자 전원을 선택해 주세요';
  }
  if (role !== 'main') return null;
  if (id === 'time-auction' && (count < 5 || count > 6)) return '시간 경매 메인 매치는 5~6명이 합니다';
  if (id === 'heavy13' && count !== 7) return '무거운 13 메인 매치는 7명이 합니다';
  return null;
}

export function canBuy(id) { return Object.hasOwn(costs, id); }

// 구매 여부와 현재 잔액은 자기 화면과 엔진에서만 확인한다.
export function spendable(s, uid) {
  const g = s.game;
  if (!s.gb || s.phase !== 'play' || !g || g.role !== 'main' || !canBuy(g.id) ||
      !g.players.includes(uid) || s.eve.out[uid] || s.roster[uid]?.gone || g.spent?.[uid]) return undefined;
  return s.gb.bal[uid] || 0;
}

// 논리 모듈이 입력을 모두 검증한 경우에만 호출한다. 결제와 게임 입력은 같은 저장본으로 나간다.
export function charge(s, uid, n, now) {
  const g = s.game;
  if (n !== costs[g.id] || !(spendable(s, uid) >= n)) return false;
  s.gb.bal[uid] -= n;
  (g.spent ??= {})[uid] = n;
  s.gb.log.push({ k: 'use', gid: g.gid, uid, at: now, n });
  if (s.setup.notice !== false) {
    // 첫 오답 직후에 이름이 뜨면 채점 결과를 미리 알 수 있다.
    if (g.id === 'square-count') (g.hiddenUses ??= []).push(uid);
    else announceUse(s.gb, uid, now);
  }
  return true;
}

function announceUse(gb, uid, now) {
  gb.notices = (gb.notices || []).filter(row => now < row.at + 5000);
  gb.notices.push({ uid, at: now });
}

export function revealUses(s, now) {
  const g = s.game;
  if (!g?.hiddenUses || g.st.phase === 'q') return;
  for (const uid of g.hiddenUses) announceUse(s.gb, uid, now);
  delete g.hiddenUses;
}

// 미수령 우편은 수신자가 수락한 적이 없으므로 원래 주인의 몫으로 둔다.
// 중단 시 원상 복원할 수 있도록 칩 교환 직전의 잔액과 우편을 게임이 끝날 때까지 둔다.
export function chipBonus(s, players) {
  const ids = new Set(players.map(p => p.id));
  const bonuses = Object.fromEntries([...ids].map(id => [id, s.gb.bal[id] || 0]));
  for (const box of Object.values(s.gb.mail)) {
    for (const [id, row] of Object.entries(box)) if (ids.has(id)) bonuses[id] += row.n;
  }
  return bonuses;
}

export function convert(s, bonuses, at) {
  const g = s.gb;
  s.game.exchange = { bal: g.bal, mail: g.mail };
  g.bal = Object.fromEntries(Object.keys(g.bal).map(id => [id, 0]));
  g.mail = {};
  g.log.push({ k: 'convert', gid: s.game.gid, at, bonuses });
}

export function undoExchange(s, at) {
  const saved = s.game?.exchange;
  if (!s.gb || !saved) return;
  s.gb.bal = saved.bal;
  s.gb.mail = saved.mail;
  s.gb.log.push({ k: 'cancel-convert', gid: s.game.gid, at });
  delete s.game.exchange;
}
