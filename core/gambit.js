import { isActive } from './roster.js';

// 탈락 기록 한 번에 장부 하나. 장부 전체는 host/snap에만 남기고 폰에는 privateWallet만 보낸다.
// 시계·입력 순서·저장은 엔진이 맡는다. 여기서는 그 순서의 한 동작을 동기적으로 판정한다.
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const alive = (s, uid) => typeof uid === 'string' && Object.hasOwn(s.roster, uid) && isActive(s, uid) && !s.eve.out[uid];

export function newWallet(ids) {
  const bal = Object.fromEntries(ids.map((uid) => [uid, 1]));
  return {
    bal, mail: {}, versions: {}, receipts: {}, window: null, closing: null,
    round: 0, pend: {}, pending: false, elims: 0, canSettle: false,
    prev: { ...bal }, order: [...ids], sheet: null, show: null, canShow: false, log: [],
  };
}

/** 규칙 안내와 각 판 사이에 서로 다른 번호를 준다. 같은 안내를 다시 읽어도 창 번호는 유지한다. */
export function tradeWindow(s, open, at) {
  if (!s.gb) return;
  if (!open || s.setup?.role !== 'main') { s.gb.window = null; s.gb.closing = null; return; }
  if (s.gb.window) return;
  // 탈락 기록을 같은 방에서 껐다 다시 켜더라도 지난 요청의 번호는 재사용하지 않는다.
  s.gbSeq = (s.gbSeq || 0) + 1;
  s.gb.window = { id: String(s.gbSeq), at };
}

export function privateWallet(s, uid, inPrison) {
  const g = s.gb;
  if (!g || !Object.hasOwn(s.roster, uid)) return null;
  const status = s.roster[uid].gone ? 'gone' : s.eve.out[uid] ? 'out' : inPrison ? 'prison' : 'alive';
  const incoming = { ...g.mail[uid] };
  const outgoing = {};
  for (const [to, box] of Object.entries(g.mail)) if (box[uid]) outgoing[to] = box[uid];
  // 낭독이 끝나도 과반이 준비되지 않으면 협상은 계속된다. 판정 대기 중 폰의 확인 창을 지우지 않는다.
  const leaving = g.closing && g.closing.type !== 'rules.read';
  const window = status === 'alive' && !s.paused && !s.pauseReq && !leaving && g.window ? g.window.id : null;
  return { status, bal: g.bal[uid] || 0, window, incoming, outgoing };
}

/** 같은 칸에 더 보내도 이전 수령·회수 요청으로 새 합계를 가져갈 수 없다. 빈 칸이 됐다 다시 보내도 번호는 새로 붙는다. */
function transfer(s, uid, type, p, at, paused) {
  const g = s.gb;
  if (paused) return fail('일시정지 중입니다');
  if (!g.window || p.window !== g.window.id || at < g.window.at) return fail('주고받을 수 있는 시간이 지났습니다');
  const from = type === 'gb.take' ? p.from : uid;
  const to = type === 'gb.take' ? uid : p.to;
  if (from === to || !alive(s, from) || !alive(s, to)) return fail('다른 생존자를 골라 주세요');
  const cell = g.mail[to]?.[from];
  if (type === 'gb.send') {
    if (!positive(p.n) || p.n > (g.bal[from] || 0)) return fail('보유 개수 안에서 한 개 이상 보내세요');
    g.bal[from] -= p.n;
    const box = g.mail[to] ||= {};
    // 다른 두 사람끼리 보낸 횟수를 번호의 차이로 짐작하지 못하게 각 칸에 따로 번호를 매긴다.
    const versions = g.versions[to] ||= {};
    const v = (versions[from] || 0) + 1;
    versions[from] = v;
    box[from] = { n: (cell?.n || 0) + p.n, v };
    g.log.push({ k: 'send', at, from, to, n: p.n, v });
    return ok('보냈습니다');
  }
  if (!cell || p.v !== cell.v) return fail('받을 갬빗이 바뀌었습니다. 다시 확인해 주세요');
  g.bal[uid] = (g.bal[uid] || 0) + cell.n;
  delete g.mail[to][from];
  g.log.push({ k: type === 'gb.take' ? 'take' : 'back', at, from, to, n: cell.n, v: cell.v });
  return ok(type === 'gb.take' ? '받았습니다' : '거두었습니다');
}

/** 서버가 인증한 uid와 거래 번호로 중복을 가린다. 새 통신 키로 다시 보낸 경우에도 처음 결과만 돌려준다. */
export function walletInput(s, uid, type, p, at, paused) {
  if (!s.gb) return fail('갬빗을 사용하지 않는 방입니다');
  if (!Object.hasOwn(s.roster, uid) || !['gb.send', 'gb.take', 'gb.back'].includes(type)) return fail('잘못된 거래입니다');
  if (typeof p?.tx !== 'string' || !p.tx.length || p.tx.length > 80) return fail('거래 번호가 잘못되었습니다');
  const receipts = s.gb.receipts[uid] ||= {};
  const key = '#' + p.tx;
  if (Object.hasOwn(receipts, key)) return receipts[key];
  const result = transfer(s, uid, type, p, at, paused);
  receipts[key] = result;
  return result;
}

/** 탈락·탈주는 이번 생의 잔액과 미지급분을 지운다. 같은 시각에 함께 탈락한 사람에게 환불하지 않는다. */
export function loseWallet(s, uid, at) {
  const g = s.gb;
  if (!g) return;
  g.log.push({ k: 'lose', uid, at, n: g.bal[uid] || 0, pend: g.pend[uid] || 0 });
  g.bal[uid] = 0;
  delete g.pend[uid];
  for (const [from, cell] of Object.entries(g.mail[uid] || {})) {
    const refund = alive(s, from);
    if (refund) g.bal[from] = (g.bal[from] || 0) + cell.n;
    g.log.push({ k: refund ? 'refund' : 'burn', from, to: uid, at, n: cell.n });
  }
  delete g.mail[uid];
  invalidateSheet(g);
  // 회수 가능한 미수령분도 발신자의 몫으로 취급한다.
  for (const [to, box] of Object.entries(g.mail)) {
    if (!box[uid]) continue;
    g.log.push({ k: 'burn', from: uid, to, at, n: box[uid].n });
    delete box[uid];
  }
}

export function reviveWallet(s, uid, rewards, at) {
  if (!s.gb) return;
  const reward = rewards?.find((r) => r.unit === '갬빗' && r.ids.includes(uid) && positive(r.amount));
  const n = reward?.amount || 0;
  invalidateSheet(s.gb);
  s.gb.bal[uid] = n;
  s.gb.log.push({ k: 'revive', uid, at, n });
}

/** 결과의 같은 순위가 여러 줄이어도 묶어서 판정한다. 단독 1위 총 2개, 공동 1위 각 1개, 그 외 경계 동점은 제외. */
export function mainRewards(players, rankings) {
  const groups = new Map();
  for (const { rank, ids } of rankings) {
    if (!positive(rank)) continue;
    if (!groups.has(rank)) groups.set(rank, new Set());
    for (const id of ids) if (players.includes(id)) groups.get(rank).add(id);
  }
  const rewards = {};
  const cut = Math.ceil(players.length / 3);
  for (const [rank, ids] of groups) {
    if (rank !== 1 && rank + ids.size - 1 > cut) continue;
    for (const uid of ids) rewards[uid] = rank === 1 && ids.size === 1 ? 2 : 1;
  }
  return rewards;
}

/** 실제 종료된 게임만 센다. 발표하는 순간과 정산하는 순간을 분리해 발표를 건너뛰거나 여러 번 해도 지급은 한 번이다. */
export function walletResult(s, at, out, revived) {
  const g = s.gb;
  if (!g) return;
  const res = s.result.res;
  // 전원 무응답·전원 이탈 등으로 순위를 내지 않은 메인은 정산 없이 재경기할 수 있다.
  if (s.game.role === 'main' && res.rankings?.length) {
    g.round++;
    g.pend = mainRewards(s.game.players, res.rankings || []);
    g.pending = true;
    g.elims = 0;
    g.canSettle = false;
  } else if (s.game.role === 'elim' && g.pending && out.length > 0) {
    // 수식의 탑 2인 연습처럼 실제 탈락자가 없는 판은 탈락전 완료로 세지 않는다.
    g.elims++;
    g.canSettle = true;
  }
  for (const uid of out) loseWallet(s, uid, at);
  for (const uid of revived) reviveWallet(s, uid, res.rewards, at);
}

function settle(g, ids, at) {
  const paid = {};
  for (const uid of ids) if (g.pend[uid]) {
    paid[uid] = g.pend[uid];
    g.bal[uid] = (g.bal[uid] || 0) + paid[uid];
  }
  g.log.push({ k: 'settle', at, round: g.round, paid });
  g.pend = {};
  g.pending = false;
  g.canSettle = false;

  // 지난 줄 순서에 새 복귀자를 좌석순으로 덧붙여 안정 정렬한다. 다음 라운드 기준은 발표 여부와 무관하다.
  const order = [...new Set([...g.order.filter((id) => ids.includes(id)), ...ids])];
  const before = Object.fromEntries(ids.map((id) => [id, g.prev[id] || 0]));
  const after = Object.fromEntries(ids.map((id) => [id, g.bal[id] || 0]));
  order.sort((a, b) => before[b] - before[a]);
  g.sheet = { before, after, order };
  g.prev = after;
  g.order = order;
  g.canShow = true;
}

/**
 * 지난 메인 매치의 보상이 아직 지급 전이면 지금 살아 있는 사람에게 지급한다(Claude 검수 12-18 H1).
 * 다음 메인 매치·준결승·결승·기본판의 규칙 안내를 열 때 엔진이 부르고, "갬빗 변동 발표"를 누를 때도 부른다.
 * 처음 초안은 "탈락자가 나온 탈락 매치"를 마친 뒤 공용 화면에서 따로 정산을 눌러야 다음 메인 매치를 열 수 있었다.
 * 그러면 탈락 매치를 손으로 처리한 날(공용 화면의 "탈락" 버튼)이나 정산 누르기를 잊은 날에 하루 진행이 막힌다.
 * 지급이 늦어도 "탈락 매치에서 살아남은 사람에게만"은 지켜진다: 그사이 탈락한 사람의 몫은 loseWallet이 지운다.
 */
export function autoSettle(s, ids, at) {
  const g = s.gb;
  if (!g || !g.pending) return false;
  settle(g, ids, at);
  return true;
}

// 손으로 정정하거나 탈주하면 지난 개수와 줄 순서만 보존한다.
// 다음 발표 때 생존자 장부를 한 번 읽는다. 정산·주고받기를 재실행하지 않는다.
function invalidateSheet(g) {
  if (!g.sheet) return;
  g.show = null;
  g.sheet.after = null;
}

export function walletCommand(s, type, p, at, ids) {
  const g = s.gb;
  if (!g || s.phase !== 'lobby') return fail('탈락 기록 중인 대기실에서만 할 수 있습니다');
  if (type === 'gb.hide') { g.show = null; return ok('발표를 닫았습니다'); }
  if (p.round !== g.round) return fail('지난 라운드입니다');
  if (type === 'gb.settle') {
    if (!g.pending) return fail('지급할 보상이 없습니다');
    settle(g, ids, at);
    return ok('갬빗을 정산했습니다');
  }
  autoSettle(s, ids, at);                                   // 발표 한 번으로 지급과 발표를 함께(공용 화면에서 누를 버튼을 하나로)
  if (!g.canShow || !g.sheet) return fail('발표할 변동이 없습니다');
  if (!g.sheet.after) {
    const { before, order } = g.sheet;
    const rows = [...new Set([...order, ...ids])].filter(id => ids.includes(id));
    const after = Object.fromEntries(rows.map(id => [id, g.bal[id] || 0]));
    g.sheet = { before, order, after };
    g.prev = after;
    g.order = rows;
  }
  if (!g.show) g.show = {
    before: Object.fromEntries(g.order.map(id => [id, g.sheet.before[id] || 0])),
    after: g.sheet.after, order: g.order, at,
  };
  return ok('갬빗 변동을 발표합니다');
}
