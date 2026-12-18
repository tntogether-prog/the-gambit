// 하루 화폐 "갬빗"의 장부. 공용 화면 엔진(core/engine.js)만 부른다. 게임 규칙 파일은 이 파일을 모른다.
//
// 근거: YS가 12월 14일에 정한 것(QUESTIONS 6번, docs/ai/TO-GPT.md C-1214-181500, ChatGPT 검토 G-1214-182108).
//  - 세기는 "약": 감옥동·데스매치 배정은 메인 매치 순위로만 정한다. 갬빗은 도움·정보를 사고, 주고받고, 거래하는 데만 쓴다.
//  - 탈락 기록(s.eve)을 켤 때 살아 있는 모두가 start개(1개)를 받는다. 탈락 기록이 꺼져 있으면 갬빗도 없다(s.gb === null).
//  - 받기: 메인 매치가 끝나면 그 자리에서 단독 1등 2개, 상위 3분의 1(올림) 1개. 특수 조건은 없다.
//    공동 1등은 상위 3분의 1 경계와 상관없이 각 1개(단독 1등만 2개). 경계에 걸친 공동 등수(1등 아님)는 받지 않는다(가장 덜 주는 쪽, QUESTIONS 6-다).
//    ChatGPT는 "탈락 매치까지 끝난 뒤 라운드마다 한 번 정산"을 권했지만(G-1214-182108 2번), 메인 매치 결과가 나온 순간 바로 준다.
//    그러면 발표를 빼먹어도 다음 협상 때 돈이 있고, 발표는 장부를 읽기만 하므로 두 번 주는 일이 없다. 그 뒤 탈락하면 바로 사라진다.
//  - 주고받기: 메인 매치 전 협상 시간(메인 매치의 규칙 안내 화면)과 메인 매치의 판 사이에만 보낼 수 있다(gbWindow).
//    보낸 갬빗은 받는 사람의 우체통(mail)에 들어가고, 받는 사람이 폰에서 "○○ 님에게서 받기"를 눌러야 자기 것이 된다.
//    받기는 언제든(살아 있으면) 되고, 받기 전에는 보낸 사람이 거둘 수 있다(거두기는 주고받는 시간에만).
//    받는 수에는 제한이 없다.
//  - 사라짐: 탈락하면(게임으로든 공용 화면에서 손으로든) 가진 갬빗과 그 사람이 보내 놓고 아직 안 받힌 갬빗이 사라진다.
//    그 사람에게 온 우체통은 보낸 사람에게 돌아간다(보낸 사람도 탈락했으면 사라짐). ChatGPT G-1214-182108 ①: 보낸 사람이 탈락하면
//    남은 편지를 소각해야 "탈락 직전에 맡겨 두기"를 막는다 → 그대로 따름.
//  - 부활: 부활전 게임이 되살린 사람은 그 게임의 보상(rewards, 단위 '갬빗')만큼 새로 받는다. 공용 화면에서 손으로 되살리면 0개.
//  - 쓰기: 게임마다 하나씩(config.js gambit.items). 메인 매치로 할 때만, 한 사람이 한 게임에 한 번. 쓰면 공용 화면에 5초 동안
//    소리 없이 "○○ 님이 갬빗을 썼습니다"(기본 켬, 게임별로 끔).
//  - 준결승: 갬빗을 1개 = 1칩으로 바꿔 시작 칩에 더하고 모두 0개가 된다(데블스 플랜 시즌 3과 같은 비율, YS 18:11). 결승은 갬빗이 없다.
//  - 내 개수는 내 폰에만 보인다. 공용 화면에는 라운드가 끝날 때 "갬빗 변동 발표"로만 모두의 개수가 나온다(그때는 모두에게 공개).
//    그래서 장부는 공개 기록(buildPublic, 폰도 읽을 수 있음)에 넣지 않는다. 공용 화면은 엔진 상태(s.gb)를 직접 읽는다.
//
// 장부 s.gb = {
//   at: 켠 시각, bal: { uid: 개수 }, mail: { 받는 uid: { 보낸 uid: 개수 } },
//   prev: { uid: 지난 발표 때의 개수 }, order: [지난 발표의 줄 순서(처음에는 자리 순서)],
//   used: { uid: 마지막으로 갬빗을 쓴 게임의 gid }, note: [{ id, at }] 최근 쓴 알림, show: 마지막 발표 { n, at, rows } | null, shows: 발표 횟수,
//   log: [최근 일 몇 줄] (스코어카드나 검수용. 오래된 것은 버린다)
// }

export const GB_DEFAULTS = {
  on: true,
  start: 1,              // 탈락 기록을 켤 때(하루를 시작할 때) 모두가 받는 개수
  first: 2,              // 메인 매치 단독 1등
  top: 1,                // 메인 매치 상위 3분의 1(단독 1등은 first만)
  sendMax: 20,           // 한 번에 보낼 수 있는 개수의 한도(잘못 누르는 것을 막는 정도. 받는 수에는 제한이 없다)
  notice: true,          // 갬빗을 쓰면 공용 화면에 알리기(게임마다 items[id].notice: false로 끔)
  noticeMs: 5000,        // 그 알림을 띄우는 시간
  semiRate: 1,           // 준결승: 갬빗 1개 = 칩 몇 개
  logKeep: 120,
  // 게임별 쓰는 곳. 값은 YS 12-14 18:11 답. 없는 게임은 갬빗을 쓸 곳이 없다(주고받기는 된다).
  //  square-count: 예비 답(답을 낼 때 예비 답 하나를 함께 내 두면, 첫 답이 틀렸을 때 예비 답을 대신 채점. 첫 답이 맞으면 안 냄)
  //  trust-pairs: 이번 짝이 최근 세 번의 대결 가운데 두 번 이상 협력했는지 보기
  //  time-auction: 10번째 경매가 끝난 뒤, 내 남은 시간이 처음의 절반 이상인지 보기
  items: {
    'square-count': { price: 2, notice: true },
    'trust-pairs': { price: 1, notice: true },
    'time-auction': { price: 2, notice: true },
  },
};

/** config.js의 gambit 설정을 기본값과 합친다. items는 게임별로 합친다(한 게임만 바꿔도 나머지가 남게). */
export function gbConfig(cfg = {}) {
  const items = { ...GB_DEFAULTS.items };
  for (const [id, it] of Object.entries(cfg.items || {})) items[id] = it ? { ...(items[id] || {}), ...it } : null;
  return { ...GB_DEFAULTS, ...cfg, items };
}

const ok = (note) => ({ ok: true, ...(note ? { note } : {}) });
const fail = (error) => ({ ok: false, error });
const int = (v) => (Number.isInteger(v) ? v : NaN);

/**
 * 이 게임을 하루 안에서 무엇으로 쓰는지. 공용 화면의 게임 선택에서 고르거나(setup.role), 고르지 않으면 게임의 원래 쓰임을 따른다.
 *  'main' 메인 매치(갬빗을 받고 씀), 'elim' 탈락 매치(감옥동·데스매치, 갬빗 없음), 'semi' 준결승(갬빗을 칩으로), 'final' 결승(갬빗 없음),
 *  'revive' 부활전(되살아나며 새로 받음). 딜러 진행(오늘 게임 짜기 다음 단계)이 라운드마다 이 값을 채운다.
 */
export function roleOf(meta, picked) {
  if (meta && meta.kind === 'revive') return 'revive';
  if (picked && ROLES.has(picked)) return picked;
  return meta && meta.kind === 'main' ? 'main' : 'elim';
}
export const ROLES = new Set(['main', 'elim', 'semi', 'final']);

/** 하루를 시작할 때(탈락 기록을 켤 때) 장부를 만든다. ids: 지금 명단(자리 순서). */
export function gbStart(s, ids, cfg, now) {
  s.gb = {
    at: now, bal: Object.fromEntries(ids.map((id) => [id, cfg.start])), mail: {},
    prev: Object.fromEntries(ids.map((id) => [id, cfg.start])), order: [...ids],
    used: {}, note: [], show: null, shows: 0, log: [],
  };
}

/** 장부를 연 뒤에 명단에 들어온 사람은 처음 셀 때 start개로 시작한다(하루 도중에 합류한 경우). 탈락해서 0이 된 사람은 그대로 둔다. */
function ensure(s, uid, cfg) {
  if (!(uid in s.gb.bal)) s.gb.bal[uid] = cfg.start;
}

function addLog(s, cfg, e) {
  s.gb.log.push(e);
  while (s.gb.log.length > cfg.logKeep) s.gb.log.shift();
}

/**
 * 지금 주고받을 수 있는가. 메인 매치의 규칙 안내 화면(협상 시간), 또는 메인 매치 도중 게임이 "판 사이"라고 알릴 때(규칙 파일의
 * gbBreak(st)가 true). 일시정지 중에는 닫는다(시간이 멈춘 동안 거래가 오가면 재개 뒤 판이 달라진다).
 * 돌려주는 값: { open, why } why는 닫혀 있을 때 폰에 띄울 까닭.
 */
export function gbWindow(s, logic) {
  if (!s.gb) return { open: false, why: '오늘은 갬빗을 쓰지 않습니다' };
  if (s.phase === 'rules' && s.setup && s.setup.role === 'main') return { open: true, why: null };
  if (s.phase === 'play' && s.game && s.game.role === 'main' && !s.paused && !s.pauseReq && logic && typeof logic.gbBreak === 'function' && logic.gbBreak(s.game.st)) return { open: true, why: null };
  return { open: false, why: '갬빗은 메인 매치 설명 시간과 판 사이에만 주고받을 수 있습니다' };
}

/** 폰에서 온 주고받기 입력 하나. alive(uid)는 탈락하지 않았고 명단에 있는지. 엔진이 입력을 하나씩 차례로 부르므로 여기서 본 값이 곧 처리 순간의 값이다. */
export function gbInput(s, uid, type, p, { cfg, alive, win, nameOf, now }) {
  if (!s.gb) return fail('오늘은 갬빗을 쓰지 않습니다');
  if (!alive(uid)) return fail('탈락한 사람은 갬빗을 주고받을 수 없습니다');
  ensure(s, uid, cfg);
  const g = s.gb;
  p = p || {};
  if (type === 'gb.send') {
    if (!win.open) return fail(win.why);
    const to = p.to, n = int(p.n);
    if (typeof to !== 'string' || to === uid) return fail('받을 사람을 다시 골라 주세요');
    if (!alive(to)) return fail('받을 수 없는 사람입니다(명단에 없거나 탈락)');
    if (!(n >= 1 && n <= cfg.sendMax)) return fail(`1개에서 ${cfg.sendMax}개까지 보낼 수 있습니다`);
    if (g.bal[uid] < n) return fail(`갬빗이 모자랍니다 (가진 것 ${g.bal[uid]}개)`);
    g.bal[uid] -= n;
    const box = g.mail[to] || (g.mail[to] = {});
    box[uid] = (box[uid] || 0) + n;
    addLog(s, cfg, { k: 'send', from: uid, to, n, at: now });
    return ok(`${nameOf(to)} 님에게 ${n}개를 보냈습니다. 받기를 눌러야 그 사람 것이 됩니다`);
  }
  if (type === 'gb.take') {
    // n: 폰이 본 개수. 그사이 더 보냈거나 거둬 개수가 달라졌으면 받지 않고 다시 확인하게 한다(ChatGPT G-1214-182108 1번:
    // 끊겼다 다시 붙은 폰의 옛 받기 버튼으로 새로 온 것까지 받는 일을 막는다).
    const from = p.from, n = int(p.n);
    const box = g.mail[uid] || {};
    if (typeof from !== 'string' || !box[from]) return fail('받을 갬빗이 없습니다(이미 받았거나 보낸 사람이 거뒀습니다)');
    if (box[from] !== n) return fail(`보낸 개수가 바뀌었습니다(지금 ${box[from]}개). 다시 확인하고 받아 주세요`);
    delete box[from];
    if (!Object.keys(box).length) delete g.mail[uid];
    ensure(s, uid, cfg);
    g.bal[uid] += n;
    addLog(s, cfg, { k: 'take', from, to: uid, n, at: now });
    return ok(`${nameOf(from)} 님에게서 ${n}개를 받았습니다`);
  }
  if (type === 'gb.back') {
    if (!win.open) return fail(win.why);
    const to = p.to, n = int(p.n);
    const box = g.mail[to] || {};
    if (typeof to !== 'string' || !box[uid]) return fail('거둘 갬빗이 없습니다(이미 받아 갔습니다)');
    if (box[uid] !== n) return fail(`보낸 개수가 바뀌었습니다(지금 ${box[uid]}개). 다시 확인해 주세요`);
    delete box[uid];
    if (!Object.keys(box).length) delete g.mail[to];
    g.bal[uid] += n;
    addLog(s, cfg, { k: 'back', from: uid, to, n, at: now });
    return ok(`${nameOf(to)} 님에게 보낸 ${n}개를 거뒀습니다`);
  }
  return fail('알 수 없는 입력입니다');
}

/**
 * 메인 매치 결과로 갬빗을 준다. rankings: getResult()의 순위 묶음 [{ rank, ids }]. 순위가 있는 사람 수로 상위 3분의 1을 센다.
 * alive(uid)가 false인 사람(그 게임으로 탈락한 사람)은 주지 않는다. 준 내역 { uid: 개수 }를 돌려준다.
 */
export function gbEarn(s, rankings, { cfg, alive, now, gid }) {
  const got = earnTable(rankings, cfg);
  for (const [id, n] of Object.entries(got)) {
    if (!alive(id)) { delete got[id]; continue; }
    ensure(s, id, cfg);
    s.gb.bal[id] += n;
  }
  if (Object.keys(got).length) addLog(s, cfg, { k: 'earn', gid, got, at: now });
  return got;
}

/** 순위 묶음 → 받을 개수. 순수 계산이라 시험에서 따로 본다. */
export function earnTable(rankings, cfg = GB_DEFAULTS) {
  const groups = (rankings || []).filter((r) => Number.isInteger(r.rank) && r.ids && r.ids.length);
  const n = groups.reduce((t, r) => t + r.ids.length, 0);
  const cut = Math.ceil(n / 3);
  const got = {};
  for (const r of groups) {
    const last = r.rank + r.ids.length - 1;                 // 이 묶음이 차지하는 마지막 자리(같은 등수 k명이면 rank..rank+k−1)
    let each = 0;
    if (r.rank === 1 && r.ids.length === 1) each = cfg.first;
    else if (r.rank === 1) each = cfg.top;                  // 공동 1등은 경계와 상관없이 각 1개(ChatGPT G-1214-182108 ②)
    else if (last <= cut) each = cfg.top;                   // 묶음 전체가 상위 3분의 1 안
    for (const id of r.ids) if (each > 0) got[id] = each;
  }
  return got;
}

/**
 * 탈락(게임으로든 손으로든): 가진 것, 보내 놓은 것이 사라지고, 받을 것은 보낸 사람에게 돌아간다(보낸 사람도 탈락했으면 사라짐).
 * alive(uid)는 이 사람의 탈락을 반영한 뒤의 생존 여부여야 한다(같은 게임에서 둘이 함께 떨어지면 서로의 편지는 모두 사라진다).
 */
export function gbLose(s, uid, { cfg, alive, now }) {
  const g = s.gb;
  const lost = g.bal[uid] || 0;
  g.bal[uid] = 0;
  let sentLost = 0;
  for (const [to, box] of Object.entries(g.mail)) {          // 내가 보내 놓고 아직 안 받힌 것: 사라진다
    if (box[uid]) { sentLost += box[uid]; delete box[uid]; }
    if (!Object.keys(box).length) delete g.mail[to];
  }
  const back = {};
  for (const [from, n] of Object.entries(g.mail[uid] || {})) {   // 나에게 온 것: 보낸 사람이 살아 있으면 돌려준다
    if (alive(from)) { ensure(s, from, cfg); g.bal[from] += n; back[from] = n; }
  }
  delete g.mail[uid];
  if (lost || sentLost || Object.keys(back).length) addLog(s, cfg, { k: 'lose', uid, n: lost, sent: sentLost, back, at: now });
}

/** 되살아남: 새로 n개(부활전 보상, 손으로 되살리면 0). 지난 개수는 잇지 않는다. */
export function gbRevive(s, uid, n, { cfg, now }) {
  s.gb.bal[uid] = Math.max(0, n | 0);
  addLog(s, cfg, { k: 'revive', uid, n: s.gb.bal[uid], at: now });
}

/** 부활전 게임의 결과에서 이 사람이 받는 갬빗(rewards 가운데 단위가 '갬빗'이고 이 사람이 든 것). 없으면 0. */
export function reviveAmount(res, uid) {
  let n = 0;
  for (const r of (res && res.rewards) || []) if (r && r.unit === '갬빗' && Array.isArray(r.ids) && r.ids.includes(uid)) n += r.amount | 0;
  return n;
}

/**
 * 게임 안에서 갬빗을 쓸 수 있는지(규칙 파일에 ctx.gb로 넘긴다). 쓸 곳이 없는 게임이면 null.
 * { price: 값, can: 지금 쓸 수 있는지, why: 못 쓰면 까닭 }. 규칙 파일은 can이 true일 때만 받아들이고, 받아들였으면 결과에 gb: { spend }를 돌려준다.
 */
export function gbItemCtx(s, uid, { cfg, alive }) {
  const g = s.game;
  const item = g && cfg.items[g.id];
  if (!s.gb || !item || !(item.price > 0)) return null;
  const base = { price: item.price };
  if (g.role !== 'main') return { ...base, can: false, why: '갬빗은 메인 매치에서만 쓸 수 있습니다' };
  if (!alive(uid)) return { ...base, can: false, why: '탈락한 사람은 갬빗을 쓸 수 없습니다' };
  if (s.gb.used[uid] === g.gid) return { ...base, can: false, why: '이 게임에서는 이미 갬빗을 썼습니다(한 게임에 한 번)' };
  const bal = s.gb.bal[uid] ?? cfg.start;
  if (bal < item.price) return { ...base, can: false, why: `갬빗이 모자랍니다 (가진 것 ${bal}개, 필요 ${item.price}개)` };
  return { ...base, can: true, why: null };
}

/** 게임 안에서 쓴 갬빗을 뺀다. 한 게임에 한 번으로 표시하고, 켜져 있으면 공용 화면 알림을 넣는다. */
export function gbSpend(s, uid, n, { cfg, now }) {
  const g = s.game;
  ensure(s, uid, cfg);
  s.gb.bal[uid] = Math.max(0, s.gb.bal[uid] - n);
  s.gb.used[uid] = g.gid;
  const item = cfg.items[g.id] || {};
  if (cfg.notice && item.notice !== false) {
    s.gb.note = s.gb.note.filter((x) => now - x.at < cfg.noticeMs);   // 지난 알림은 버린다(서버 시각 기준이라 새로고침해도 늘어나지 않는다)
    s.gb.note.push({ id: uid, at: now });
  }
  addLog(s, cfg, { k: 'use', uid, n, game: g.id, gid: g.gid, at: now });
}

/**
 * 갬빗 변동 발표(공용 화면 버튼, 라운드가 끝날 때). 살아 있는 사람을 지난 발표 때의 개수가 많은 순으로 세우고(같으면 지난 발표의 줄 순서,
 * 처음에는 자리 순서), 지난 개수(a)와 지금 개수(b)를 담는다. 화면은 줄을 다시 세우지 않고 숫자만 바꾼다(YS 18:11, ChatGPT G-1214-182108 6번).
 * 지난 발표 뒤에 되살아나 지난 값이 없는 사람은 0에서 시작한다. 장부는 바꾸지 않는다(읽기만): 다음 발표의 "지난 개수"만 지금 값으로 옮긴다.
 */
export function gbShow(s, aliveIds, { cfg, now }) {
  const g = s.gb;
  const pos = (id) => { const i = g.order.indexOf(id); return i < 0 ? Infinity : i; };
  const seat = (id) => aliveIds.indexOf(id);
  for (const id of aliveIds) ensure(s, id, cfg);
  const rows = aliveIds.map((id) => ({ id, a: g.prev[id] ?? 0, b: g.bal[id] }))
    .sort((x, y) => y.a - x.a || pos(x.id) - pos(y.id) || seat(x.id) - seat(y.id));
  g.shows = (g.shows || 0) + 1;
  g.show = { n: g.shows, at: now, rows };
  g.prev = Object.fromEntries(rows.map((r) => [r.id, r.b]));
  g.order = rows.map((r) => r.id);
  addLog(s, cfg, { k: 'show', n: g.shows, at: now });
  return g.show;
}

/**
 * 준결승을 시작할 때: 아직 안 받은 우체통을 모두 보낸 사람에게 돌려준 뒤(ChatGPT G-1214-182108 3번), 이번 게임 참가자의 갬빗을
 * 칩으로 바꾸고 0개로 만든다. 칩을 받는 게임(meta.gbChips)만 바꾼다. 아니면 아무것도 하지 않는다(QUESTIONS 6-다).
 * 돌려주는 값: 참가자별 더할 칩 { uid: 칩 } (게임 설정 config.bonus로 넘긴다) 또는 null.
 */
export function gbSemi(s, ids, { cfg, alive, now, chips }) {
  if (!s.gb || !chips) return null;
  const g = s.gb;
  for (const [to, box] of Object.entries(g.mail)) {
    for (const [from, n] of Object.entries(box)) if (alive(from)) { ensure(s, from, cfg); g.bal[from] += n; }
    delete g.mail[to];
  }
  const bonus = {};
  for (const id of ids) {
    ensure(s, id, cfg);
    bonus[id] = g.bal[id] * cfg.semiRate;
    g.bal[id] = 0;
  }
  addLog(s, cfg, { k: 'semi', bonus, at: now });
  return bonus;
}

/**
 * 폰 한 대에 보내는 내 갬빗(내 폰에만). 남의 개수는 넣지 않는다.
 * { n: 내 개수, in: [{ from, n }] 나에게 온 것, out: [{ to, n }] 내가 보내고 아직 안 받힌 것, open: 지금 주고받을 수 있는지, why, item: 이 게임에서 쓰는 곳 }
 */
export function gbPrivate(s, uid, { cfg, win, item }) {
  if (!s.gb) return null;
  const g = s.gb;
  const inbox = Object.entries(g.mail[uid] || {}).map(([from, n]) => ({ from, n }));
  const out = [];
  for (const [to, box] of Object.entries(g.mail)) if (box[uid]) out.push({ to, n: box[uid] });
  return { n: g.bal[uid] ?? cfg.start, in: inbox, out, open: !!win.open, why: win.open ? null : win.why, item: item || null, max: cfg.sendMax };
}
