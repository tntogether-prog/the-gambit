// 오늘의 스코어카드: 탈락 기록(s.eve)만으로 저녁 결과를 계산한다. 공용 화면과 폰이 같은 함수를 쓴다.
//
// 왜 따로 두나
//  - 공용 화면 엔진은 탈락 기록(게임마다 참가자·순위·탈락)을 이미 남긴다(QUESTIONS 46). 스코어카드는 그 기록을 읽기만 한다.
//    그래서 엔진이 판정하는 방식은 바뀌지 않고, 계산이 틀려도 게임 진행에는 영향이 없다.
//  - 화면(ui/scorecard-view.js)은 이 결과를 그리기만 한다. 계산과 그리기를 나눠서 계산만 따로 시험한다(tests/scorecard.test.js).
//
// 기록에 없는 것을 어떻게 메우나 (QUESTIONS 48. 2026-12-12 YS가 "추천대로 만들기"로 정함)
//  - 라운드와 매치 종류는 기록에 없다. 그 게임에 누가 나왔는지로 짐작한다.
//      · 그때 살아 있는 사람이 모두 나온 게임 = 메인 매치. 새 라운드를 연다.
//      · 일부만 나온 게임: 3명 이상이면 감옥동, 2명이면 데스매치. 바로 앞 메인 매치의 라운드에 붙는다.
//      · 살아 있는 사람이 2명이고 둘이 함께 한 게임 = 결승.
//    약점: 메인 매치에 살아 있는 사람이 한 명이라도 빠지면 그 게임은 감옥동으로 붙는다.
//    진행 2단계(순서표)가 생기면 순서표가 정한 구분으로 바꾼다.
//  - "그때 살아 있는 사람 수"는 엔진이 게임 기록에 함께 남긴다(log의 alive, 12.12-8부터). 그 전 판의 기록에는 없어서,
//    없으면 기록을 처음부터 따라가며 센다(도중에 내보낸 사람이 있으면 틀릴 수 있다).
//  - 최종 순위: 지금 살아 있는 사람이 1위, 그 뒤로는 늦게 탈락한 사람이 위다. 같은 게임에서 함께 떨어지면 같은 순위다.
//    손으로 탈락시킨 사람은 그 시각으로 줄 세운다. 되살렸다가 다시 떨어진 사람은 마지막 탈락만 센다.
//
// 2026-12-13 ChatGPT 검수(docs/ai/gpt/G-1213-164010-독립검수.md의 C1~C5)로 고친 것
//  - C1: 스코어카드가 저절로 뜨는지 가르는 열쇠를 게임 수가 아니라 cardKey(저녁 시작 시각 + 기록 줄 수)로 한다.
//        되살렸다가 게임 없이 다시 한 명만 남기거나, 새 저녁을 같은 게임 수로 끝내도 다시 뜬다.
//  - C2: 게임 사이에 명단에서 내보낸(또는 새로 들어온) 사람은 탈락 기록에 없다. 다음 게임 기록의 alive로 앞 라운드의
//        "남은 사람"을 맞추고, 마지막 라운드는 지금 살아 있는 사람 수로 맞춘다.
//  - C3: 같은 순위로 묶는 것은 "같은 게임에서 함께 떨어진 사람"뿐이다. 시각이 우연히 같아도 손으로 탈락시킨 사람은 따로 센다
//        (재료의 out에 n(몇 번째 게임 뒤)과 by(game | host)를 함께 보낸다. 예전 재료처럼 by가 없으면 시각으로만 묶는다).
//  - C4: 1:1 게임의 승리(결투왕)와 결승의 우승 표시는 1위가 한 사람뿐일 때만 센다(공동 1위 = 무승부로 본다).
//  - C5: 라운드 안에서 손으로 탈락시킨 사람(그 라운드가 끝날 때까지 되살리지 않음)은 라운드의 manualOut에 넣어,
//        사람별 표의 탈락 칸과 생활동 지킴이 계산에 반영한다.
//  - C6(YS 12-13 20:19 "살아 있는 건 생존 확정일 뿐"): 저녁 도중(우승자가 없을 때) 공용 화면의 "오늘 결과 보기"로 연
//        스코어카드에서는 살아 있는 사람을 "1위"가 아니라 "생존"으로 쓴다(people의 live). 최종 순위로 주는 상(역전의 명수)은
//        우승자가 정해진 뒤에만 낸다. 줄 세우기용 place는 그대로 1(살아 있는 사람이 맨 위)이다.

/**
 * 공용 화면이 폰에 보낼 스코어카드 재료. 탈락 기록에서 필요한 것만 추린다(이름은 지금 명단에서).
 *   eve: 엔진의 s.eve, roster: s.roster, alive: 지금 살아 있는 사람의 uid 목록(엔진의 aliveIds())
 */
export function cardOf(eve, roster, alive) {
  const ids = new Set(alive);
  for (const e of eve.log) {
    if (e.k === 'game') { e.players.forEach((id) => ids.add(id)); e.ranks.forEach((r) => r.ids.forEach((id) => ids.add(id))); }
    else if (e.uid) ids.add(e.uid);
  }
  Object.keys(eve.out).forEach((id) => ids.add(id));
  const names = {};
  for (const id of ids) names[id] = (roster[id] && roster[id].name) || nameInLog(eve, id) || '?';
  return {
    at: eve.at,
    names,
    alive: [...alive],
    // n: 몇 번째 게임 뒤에 떨어졌나, by: 'game'(게임 결과) | 'host'(공용 화면에서 손으로). 같은 순위로 묶을지 가르는 데 쓴다(C3).
    out: Object.fromEntries(Object.entries(eve.out).map(([id, o]) => [id, { at: o.at, ...(o.n != null ? { n: o.n } : {}), ...(o.by ? { by: o.by } : {}) }])),
    log: eve.log.map((e) => (e.k === 'game'
      ? { k: 'game', n: e.n, id: e.id, name: e.name, at: e.at, players: e.players, ranks: e.ranks.map((r) => ({ r: r.r, ids: r.ids })), out: e.out, ...(e.alive != null ? { alive: e.alive } : {}), ...(Array.isArray(e.rv) ? { rv: e.rv } : {}) }   // rv: 부활전 게임이 되살린 사람
      : { k: e.k, uid: e.uid, at: e.at })),
  };
}

/**
 * 붙잡아 둔 우승자(엔진 noteWinner가 남긴 eve.won)가 지금도 맞으면 그 uid, 아니면 null(ChatGPT 검수 G-1218-013400 B·C, 12-18).
 * 맞지 않는 것으로 보는 때(그때는 지금 살아 있는 사람으로 다시 센다):
 *  - 우승이 정해진 뒤 게임을 더 했다(games가 다름).
 *  - 그 뒤 공용 화면에서 우승 전에 탈락한 사람을 손으로 되살렸다(won.log 뒤의 'in'. 48-거의 "다시 할 길은 되살리기로").
 *    우승 뒤에 손으로 탈락시킨 사람을 다시 되살린 것은 무효로 보지 않는다(12.18-6).
 *  - 우승자가 명단에서 빠졌거나 탈락으로 바뀌었다.
 * 새 사람이 들어오거나 내보낸 사람이 다시 들어온 것, 우승자가 아닌 사람을 손으로 탈락시킨 것으로는 바뀌지 않는다.
 * (12.18-2에서는 기록 줄 수가 달라지면 무효로 보아, 우승 뒤 새로 온 두 사람 중 한 명만 손으로 탈락시키면 남은 새 사람과
 *  우승자가 "생존 2명"이 되어 우승이 사라졌다. ChatGPT 검수 G-1218-102409 넷째)
 */
export function wonOf(eve, roster) {
  const w = eve && eve.won;
  if (!w || typeof w !== 'object' || typeof w.uid !== 'string' || !Number.isInteger(w.log)) return null;
  if (w.games !== eve.games || !Array.isArray(eve.log) || w.log > eve.log.length) return null;
  // 되살리기('in')는 우승이 정해질 때 이미 탈락해 있던 사람일 때만 우승을 푼다. 우승 뒤 손으로 탈락시킨 사람(늦게 온 구경꾼 등)을
  // 잘못 눌러 다시 되살린 것은 우승 뒤의 대기실 조작이라 우승을 그대로 둔다(12.18-6, ChatGPT 재검수 G-1218-110745 1 "대기실 조작은 따로").
  const later = new Set();
  for (const e of eve.log.slice(w.log)) {
    if (!e) continue;
    if (e.k === 'out') later.add(e.uid);
    else if (e.k === 'in') { if (!later.has(e.uid)) return null; later.delete(e.uid); }
  }
  const r = roster && roster[w.uid];
  // 새 방에서 우승을 확정한 뒤 퇴장해도 사진으로 남길 결과는 보존한다. 구판의 내보내기는 예전대로다.
  if (!r || (r.gone && !r.departure) || (eve.out && eve.out[w.uid])) return null;
  return w.uid;
}

/**
 * 스코어카드에 쓸 재료(ChatGPT 재검수 G-1218-110745 1, 12.18-6). 붙잡아 둔 우승(wonOf)이 맞는 동안은 우승이 정해진 때의 기록으로
 * 만든다: 그 뒤의 기록 줄(대기실에서 손으로 탈락시킨 것)과 그 탈락 표시는 뺀다. 전에는 우승 뒤 들어온 관전객을 손으로 탈락시키면
 * 그 사람이 게임 한 번 안 하고 "준우승"이 되고 실제 2위가 3위로 밀렸다(늦게 떨어진 사람이 위라서). 대기실 명단의 탈락 표시는 그대로다.
 * 되살리기·새 게임·우승자 제외로 붙잡은 우승이 무효가 되면 지금 기록으로 다시 센다(전과 같음).
 *   aliveNow: 붙잡은 우승이 없을 때 쓸 지금 살아 있는 사람(엔진의 aliveIds())
 */
export function finalCardOf(eve, roster, aliveNow) {
  const w = wonOf(eve, roster);
  if (!w) return cardOf(eve, roster, aliveNow);
  const later = new Set(eve.log.slice(eve.won.log).filter((e) => e && e.k === 'out').map((e) => e.uid));
  const atWin = { ...eve, log: eve.log.slice(0, eve.won.log), out: Object.fromEntries(Object.entries(eve.out || {}).filter(([id]) => !later.has(id))) };
  return cardOf(atWin, roster, [w]);
}

/**
 * 스코어카드 재료 하나를 가리키는 열쇠(C1). 저녁 시작 시각, 기록 줄 수, 지금 살아 있는 사람(uid)으로 만든다.
 *  - 공용 화면과 폰이 "이 결과를 이미 띄웠다(닫았다)"를 기억할 때 쓴다.
 *  - 게임을 더 하거나, 손으로 탈락·되살리기를 하면 기록 줄이 늘어 열쇠가 바뀐다. 새 저녁은 시작 시각이 달라 열쇠가 바뀐다.
 *  - 명단에서 내보내기·새로 들어오기는 탈락 기록에 남지 않는다. 그래서 A가 혼자 남아 닫은 뒤 C가 들어오고 A를 내보내
 *    C가 혼자 남으면, 시각과 줄 수가 같아 다시 뜨지 않았다(ChatGPT 재검수 C1a). 살아 있는 사람을 열쇠에 넣어 막는다.
 *    같은 우승자의 화면을 다시 그릴 때는 열쇠가 그대로라 닫은 화면이 다시 뜨지 않는다.
 */
export const cardKey = (card) => (card ? `${card.at}:${card.log.length}:${(card.alive || []).join(',')}` : null);

/** 게임의 단독 1위(uid). 1위 줄이 없거나 공동 1위면 null(무승부로 본다, C4). */
export function soleWinner(g) {
  const w = g.ranks.filter((x) => x.r === 1);
  return w.length === 1 && w[0].ids.length === 1 ? w[0].ids[0] : null;
}

/** 명단에서 빠진(내보낸) 사람의 이름은 그 사람이 나온 게임의 순위표에서 찾는다. */
function nameInLog(eve, id) {
  for (const e of eve.log) if (e.k === 'game') for (const r of e.ranks) if (r.ids.length === 1 && r.ids[0] === id && r.name) return r.name;
  return null;
}

/** 순위가 있는 줄(r이 숫자)과 없는 줄(네모 세기 미통과 등)을 나눈다. */
const rankedOf = (g) => g.ranks.filter((x) => x.r != null);

/**
 * 스코어카드 계산. card는 cardOf()가 만든 것.
 * 돌려주는 것
 *   rounds: [{ no, final, alive, left, main, side: [게임], manual: [{ k: 'out'|'in', uid }], manualOut: [uid] }]
 *           manualOut: 그 라운드에서 손으로 탈락시키고 라운드가 끝날 때까지 되살리지 않은 사람(C5).
 *           게임마다 role('main' | 'prison' | 'death' | 'final' | 'revive')이 붙는다.
 *           'revive'(부활전, 예: 나눌까 가질까)는 게임 기록 줄에 rv(되살린 사람)가 있는 게임이다. 지금 라운드의 곁 게임(side)으로 붙고,
 *           되살린 사람만큼 살아 있는 사람 수가 늘어난다(core/engine.js recordResult, QUESTIONS 56-바).
 *   people: 사람마다 쌓은 숫자(최종 순위 순). place가 없으면(내보낸 사람) 맨 뒤.
 *   awards: 특별상 [{ key, title, what, text, ids }]
 *   champ: 우승자 uid(한 명이 남았을 때만), finalNo: 우승을 정한 결승의 라운드 번호(없으면 null), games: 게임 수, minutes: 탈락 기록을 켠 때부터 마지막 게임까지 분
 */
export function computeScorecard(card) {
  const names = card.names || {};
  const nameOf = (id) => names[id] || '?';
  const games = card.log.filter((e) => e.k === 'game');

  // ----- 라운드 나누기 -----
  // 살아 있는 사람 수를 따라간다. 게임 기록에 alive가 있으면 그것을 믿고, 없으면 처음 사람 수에서 탈락을 빼 가며 센다.
  const everyone = Object.keys(names);
  // 첫 게임 전에 손으로 고친 것(탈락 처리·되살리기)은 첫 라운드에 붙인다. 그 전에는 라운드가 없으므로 모아 둔다.
  const before = [];
  for (const e of card.log) { if (e.k === 'game') break; before.push({ k: e.k, uid: e.uid }); }
  const firstAlive = games.length && games[0].alive != null ? games[0].alive : null;
  // 처음 사람 수: 첫 게임 기록에 alive가 있으면 거기서 첫 게임 전의 손 고침을 되돌려 센다. 없으면 기록에 나온 사람 전원.
  let count = firstAlive != null ? firstAlive + before.filter((m) => m.k === 'out').length - before.filter((m) => m.k === 'in').length : everyone.length;
  const rounds = [];
  let cur = null;
  // handOut: 이 라운드에서 지금 손으로 탈락시킨 상태인 사람(시간순으로 따라간다). 끝에서 manualOut으로 바꾼다.
  const openRound = (final) => { cur = { no: rounds.length + 1, final, alive: count, left: count, main: null, side: [], manual: [], handOut: new Set() }; rounds.push(cur); };
  // 손으로 고친 것(탈락 처리 'out'·되살리기 'in')을 지금 라운드에 붙이고, 손 탈락 상태를 따라간다
  const addManual = (list) => { for (const m of list) { cur.manual.push(m); if (m.k === 'out') cur.handOut.add(m.uid); else cur.handOut.delete(m.uid); } };
  for (const e of card.log) {
    if (e.k === 'game') {
      // 게임 기록의 alive가 센 값과 다르면 그 사이에 명단에서 내보내거나 새로 들어온 사람이 있었다(탈락 기록에는 없음).
      // 앞 라운드의 "남은 사람"도 그 값으로 맞춘다(C2). 이 게임이 새 라운드를 열면 앞 라운드가, 아니면 지금 라운드가 맞춰진다.
      if (e.alive != null) { count = e.alive; if (cur) cur.left = count; }
      // 부활전: 탈락한 사람끼리 하는 게임이라 인원으로 역할을 짐작하면 안 된다(2명이면 결승으로 잘못 읽힌다). 라운드를 새로 열지 않고
      // 지금 라운드에 붙인다(첫 게임이 부활전이면 메인 칸이 빈 라운드를 연다). 되살린 사람만큼 사람 수를 늘린다.
      if (Array.isArray(e.rv)) {
        const g = { ...e, role: 'revive' };
        if (!cur || cur.final) { openRound(false); if (rounds.length === 1) addManual(before); }
        cur.side.push(g);
        // 부활한 사람은 이 라운드의 손 탈락 상태에서 뺀다(ChatGPT G-1214-142945 B). 전에는 손 기록끼리만 마지막 상태를 봐서,
        // 손으로 탈락시킨 뒤 같은 라운드의 부활전에서 돌아온 사람도 사람별 표에 "부활전" 다음 "탈락"(붉은 칸)이 나와,
        // 부활한 뒤 다시 탈락한 사람과 구별할 수 없었다. 이 뒤에 다시 손으로 탈락시키면 addManual이 다시 넣는다.
        // 앞 라운드의 탈락 기록(그 라운드의 manualOut)은 그대로 둔다(그때는 정말 탈락했다).
        for (const id of e.rv) cur.handOut.delete(id);
        count += e.rv.length - e.out.length;
        cur.left = count;
        continue;
      }
      const role = count === 2 && e.players.length === 2 ? 'final'
        : e.players.length >= count ? 'main'
          : e.players.length === 2 ? 'death' : 'prison';
      const g = { ...e, role };
      if (role === 'main' || role === 'final' || !cur || cur.final) {
        // 새 라운드. 메인 매치 없이 감옥동·데스매치가 먼저 오면(첫 게임이 일부만 한 게임 등) 메인 칸을 비운 라운드가 된다.
        openRound(role === 'final');
        if (rounds.length === 1) addManual(before);
        if (role === 'prison' || role === 'death') cur.side.push(g); else cur.main = g;
      } else cur.side.push(g);
      count -= e.out.length;
    } else {
      count += e.k === 'in' ? 1 : -1;
      if (cur) addManual([{ k: e.k, uid: e.uid }]);   // 첫 게임 전의 것은 위에서 모아 두었다가 첫 라운드에 붙인다
    }
    if (cur) cur.left = count;
  }
  if (!rounds.length && before.length) { openRound(false); addManual(before); cur.left = count; }   // 게임 없이 손으로 고친 것만 있을 때
  // 마지막 라운드의 "남은 사람"은 지금 살아 있는 사람 수로 맞춘다(마지막 게임 뒤에 명단에서 내보낸 사람, C2)
  if (cur && Array.isArray(card.alive)) cur.left = card.alive.length;
  // 라운드마다 손으로 탈락시킨 채 끝난 사람(같은 라운드 안에서 되살렸거나 부활전에서 돌아왔으면 빠진다, C5·G-1214-142945 B)
  for (const r of rounds) { r.manualOut = [...r.handOut]; delete r.handOut; }

  // ----- 최종 순위 -----
  const place = {};
  const alive = card.alive || [];
  alive.forEach((id) => { place[id] = 1; });
  // 늦게 떨어진 사람이 위. 시각이 같으면 손으로 탈락시킨 쪽이 위다(손 탈락은 게임이 끝난 뒤 대기실에서만 하므로 더 늦다).
  const outs = Object.entries(card.out || {}).filter(([id]) => !alive.includes(id))
    .sort((a, b) => b[1].at - a[1].at || (a[1].by === 'host' ? 0 : 1) - (b[1].by === 'host' ? 0 : 1));
  // 같은 순위로 묶을 수 있나(C3): 같은 게임 결과로 함께 떨어진 사람만. 예전 재료(by 없음)는 시각이 같으면 묶는다.
  const together = (x, y) => x.at === y.at && (x.by == null && y.by == null ? true : x.by === 'game' && y.by === 'game' && x.n === y.n);
  let p = alive.length + 1;
  for (let i = 0; i < outs.length;) {
    place[outs[i][0]] = p;
    let j = i + 1;   // 자기 자신은 늘 들어간다(손 탈락은 누구와도 묶이지 않으므로 together(x, x)가 거짓일 수 있다)
    while (j < outs.length && together(outs[j][1], outs[i][1])) { place[outs[j][0]] = p; j++; }
    p += j - i; i = j;
  }
  const champ = alive.length === 1 ? alive[0] : null;
  // 저녁의 우승을 정한 결승(ChatGPT 재검수 3차 C4b): 마지막 라운드가 결승이고 그 결승의 단독 1위가 우승자일 때만 그 라운드 번호.
  // 전에는 화면이 결승마다 "이 결승의 1위 = 우승자인가"만 봐서, 같은 사람이 결승을 두 번 이기면(결승 뒤 되살려 다시 결승)
  // 두 결승 모두 트로피가 붙고, 첫 결승에서 진 사람(최종 3위)도 준우승으로 보였다. 공용 1쪽·폰 1쪽·사람별 표가 이 번호 하나를 함께 본다.
  // 결승 뒤에 손으로 고쳐 우승자가 바뀌었거나, 결승이 아닌 게임으로 끝났으면 null(어느 결승에도 우승을 붙이지 않음).
  // 결승 뒤에 부활전을 했지만 아무도 돌아오지 못했고 손으로 고친 것도 없으면, 그 부활전 칸은 아무것도 바꾸지 않았다.
  // 그런 칸은 건너뛰고 그 앞 라운드(결승)를 마지막으로 본다(ChatGPT G-1214-142945: 전에는 이때 우승 표시가 사라졌다).
  const nothing = (r) => !r.main && r.side.length && r.side.every((g) => g.role === 'revive' && !g.rv.length) && !r.manual.length;
  let li = rounds.length - 1;
  while (li > 0 && nothing(rounds[li])) li--;
  const lastRound = rounds[li];
  const finalNo = champ && lastRound && lastRound.final && lastRound.main && soleWinner(lastRound.main) === champ ? lastRound.no : null;

  // ----- 사람마다 쌓는 숫자 -----
  const st = {};
  for (const id of everyone) st[id] = { id, name: nameOf(id), place: place[id] || null, live: !champ && alive.includes(id), played: 0, wins: 0, seconds: 0, podium: 0, sideGo: 0, sideLive: 0, duelWins: 0, close: 0, clean: 0, firstSide: null };
  const normal = rounds.filter((r) => !r.final);
  for (const r of rounds) {
    for (const g of [r.main, ...r.side].filter(Boolean)) {
      // 부활전은 나간 게임 수(철인)만 센다. 부활한 사람의 "1위"는 이긴 게임이 아니므로 1위·2위·결투·턱걸이·탈옥에 넣지 않는다.
      if (g.role === 'revive') { for (const id of g.players) if (st[id]) st[id].played++; continue; }
      const ranked = rankedOf(g);
      const many = g.players.length >= 3;
      for (const id of g.players) if (st[id]) st[id].played++;
      for (const x of ranked) for (const id of x.ids) {
        if (!st[id]) continue;
        if (x.r === 1) st[id].wins++;                                   // 1등 제조기: 모든 게임의 1위(공동 1위 포함)
        if (x.r === 2 && many) st[id].seconds++;                        // 은메달 수집가: 3명 이상 게임의 2위(1:1의 2위는 그냥 패배라 세지 않음)
        if (x.r <= 3 && many && g.role === 'main') st[id].podium++;     // 시상대 단골: 메인 매치의 1·2·3위
        if (x.r === 1 && g.players.length === 2 && soleWinner(g) === id) st[id].duelWins++;   // 결투왕: 1:1 게임의 단독 승리(결승 포함. 공동 1위 = 무승부는 세지 않음, C4)
      }
      // 간당간당: 3명 이상 게임에서 떨어지는 쪽(탈락 또는 순위 없음 = 네모 세기 미통과) 바로 위로 살아남은 사람
      if (many) {
        const live = ranked.filter((x) => !x.ids.some((id) => g.out.includes(id)));
        const below = g.out.length > 0 || ranked.length < g.ranks.length;
        if (live.length && below) {
          const worst = Math.max(...live.map((x) => x.r));
          for (const x of live) if (x.r === worst) x.ids.forEach((id) => { if (st[id]) st[id].close++; });
        }
      }
      // 탈옥왕: 감옥동·데스매치에 가서 살아 돌아온 횟수
      if (g.role === 'prison' || g.role === 'death') {
        for (const id of g.players) {
          if (!st[id]) continue;
          st[id].sideGo++;
          if (!g.out.includes(id)) st[id].sideLive++;
          if (st[id].firstSide == null) st[id].firstSide = r.no;
        }
      }
    }
  }
  // 생활동 지킴이: 1라운드부터 감옥동·데스매치에 한 번도 안 가고 메인 매치를 이어서 버틴 라운드 수(결승 라운드는 세지 않음)
  // 부활전만 있는 라운드(메인 매치 없이 부활전만. 예: 첫 게임이 부활전)는 거기 나가지 않고 손으로 탈락시키지도 않은 사람에게는
  // 없는 라운드로 친다(세지도 끊지도 않음). 전에는 메인 칸이 비었다고 모두의 기록이 끊겨, 출전하지도 않은 생존자의 상이 사라졌다
  // (ChatGPT G-1214-142945, QUESTIONS 48-아·56-차). 부활전에 나간 사람은 이미 탈락했던 사람이라 거기서 끊는다.
  const reviveOnly = (r) => !r.main && r.side.length > 0 && r.side.every((g) => g.role === 'revive');
  for (const s of Object.values(st)) {
    let c = 0;
    for (const r of normal) {
      if (reviveOnly(r)) {
        if (r.side.some((g) => g.players.includes(s.id)) || r.manualOut.includes(s.id)) break;
        continue;
      }
      if (!r.main || !r.main.players.includes(s.id)) break;
      if (r.side.some((g) => g.players.includes(s.id))) break;
      if (r.main.out.includes(s.id)) break;
      if (r.manualOut.includes(s.id)) break;   // 그 라운드에서 손으로 탈락시킨 사람은 그 라운드를 버틴 것이 아니다(C5)
      c++;
    }
    s.clean = c;
  }

  // ----- 특별상 -----
  // 기록이 가장 큰 사람에게 준다. 동점이면 함께 받는다(QUESTIONS 48). 기록이 0이거나, 모두가 같은 기록이면 상을 내지 않는다.
  const people = Object.values(st);
  const playedPeople = people.filter((s) => s.played > 0);
  const best = (key) => {
    const v = Math.max(0, ...playedPeople.map((s) => s[key]));
    if (v < 1) return null;
    const ids = playedPeople.filter((s) => s[key] === v).map((s) => s.id);
    if (playedPeople.length > 1 && ids.length === playedPeople.length) return null;   // 모두 같으면 자랑거리가 아니다
    return { v, ids };
  };
  const awards = [];
  const add = (key, title, what, text) => { const b = best(key); if (b) awards.push({ key, title, what, text: text(b.v), ids: b.ids }); };
  if (champ) awards.push({ key: 'champ', title: '우승', what: '마지막까지 살아남은 사람', text: '최종 1위', ids: [champ] });
  const second = people.filter((s) => s.place === 2).map((s) => s.id);
  if (champ && second.length) awards.push({ key: 'second', title: '준우승', what: '마지막에 아깝게 떨어진 사람', text: '최종 2위', ids: second });
  add('wins', '1등 제조기', '1위를 가장 많이 한 사람', (v) => `1위 ${v}번`);
  add('seconds', '은메달 수집가', '3명 이상 게임에서 2위를 가장 많이 한 사람', (v) => `2위 ${v}번`);
  add('podium', '시상대 단골', '메인 매치 1·2·3위에 가장 많이 든 사람', (v) => `${v}번 입상`);
  // "내내"는 셀 수 있는 라운드를 모두 버텼을 때(부활전만 있는 라운드는 위에서 세지 않았으므로 여기서도 뺀다)
  const cleanRounds = normal.filter((r) => !reviveOnly(r)).length;
  add('clean', '생활동 지킴이', '감옥동·데스매치에 안 가고 가장 오래 버틴 사람', (v) => (v >= cleanRounds ? `${v}라운드 내내 한 번도 안 감` : `${v}라운드 연속 무사`));
  add('sideLive', '탈옥왕', '감옥동·데스매치에서 살아 돌아온 횟수가 가장 많은 사람', (v) => `${v}번 살아 돌아옴`);
  add('duelWins', '결투왕', '1:1 게임을 가장 많이 이긴 사람', (v) => `1:1 ${v}승`);
  add('close', '간당간당', '떨어지는 자리 바로 위로 살아남은 횟수가 가장 많은 사람', (v) => `${v}번 턱걸이`);
  add('played', '철인', '가장 많은 게임에 나간 사람', (v) => `${v}게임 출전`);
  // 역전의 명수: 감옥동·데스매치에 다녀온 사람 가운데 최종 순위가 가장 높은 사람(순위가 있는 사람만)
  //   저녁 도중(우승자 없음)에는 내지 않는다: 살아 있는 사람의 "최종 1위"는 아직 정해진 순위가 아니다(C6)
  const back = champ ? people.filter((s) => s.sideGo > 0 && s.place).sort((a, b) => a.place - b.place) : [];
  if (back.length) {
    const top = back[0].place;
    const ids = back.filter((s) => s.place === top).map((s) => s.id);
    awards.push({ key: 'comeback', title: '역전의 명수', what: '감옥동·데스매치를 다녀와서 가장 높이 올라간 사람', text: ids.length === 1 ? `${back[0].firstSide}라운드에 다녀와서 최종 ${top}위` : `다녀와서 최종 ${top}위`, ids });
  }

  const lastAt = games.length ? games[games.length - 1].at : card.at;
  const sorted = people.slice().sort((a, b) => (a.place || 1e9) - (b.place || 1e9) || b.played - a.played);
  return { rounds, people: sorted, awards, champ, finalNo, place, games: games.length, minutes: Math.max(0, Math.round((lastAt - card.at) / 60000)), nameOf };
}
