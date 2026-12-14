// 나눌까 가질까 (부활전 미니게임, 12월 14일. 새 카테고리 "부활전": 탈락한 사람 2~3명이 다시 살아날 기회를 두고 하는 게임) 규칙.
// 다 같이 이야기한 뒤 폰에서 "나눠 갖기" 또는 "나만 갖기"를 몰래 고른다. 고른 것에 따라 누가 부활하고 갬빗을 몇 개 받는지가 정해진다.
//
// 근거와 결정: docs/QUESTIONS.md 56번, ChatGPT 답 docs/ai/gpt/G-1214-130447-2-부활전-나눠갖기.md(요청 C-1214-124930), 계산 tools/revive-split.mjs.
//   - 2명판(YS 2026-12-14 12:42 정함): 둘 다 나눠 갖기 → 둘 다 부활, 5개씩. 한 명만 나만 갖기 → 그 사람만 부활, 10개. 둘 다 나만 갖기 → 아무도.
//   - 3명판(QUESTIONS 56-가. 설정 trio로 세 안을 고른다. YS가 2026-12-14 18:11 KST에 'first'(처음 생각하신 안, 죄수의 딜레마식)로 정함.
//     "혼자 다르게 고르면 생존"('odd')은 아니라고 하심. 모두 나누면 셋 다 살되 보상은 훨씬 작게, 둘 이상 나만 갖기면 모두 탈락):
//       'odd'   모두 나눔 → 셋 다 5개씩 / 나만 1명 → 그 사람만 10개 / 나만 2명 → 나눔 고른 한 명만 10개 / 나만 3명 → 아무도
//               ("모두 나누면 모두 살고, 한 명만 다르게 고르면 그 사람만 10개, 모두 나만 갖기면 아무도")
//       'mine'  누가 사는지는 'odd'와 같고 받는 수만 고른 쪽대로(나눔 5개, 나만 갖기 10개). 나만 2명이면 나눔 한 명이 5개
//       'first' YS의 출발점: 모두 나눔 → 셋 다 3개씩 / 나만 1명 → 그 사람만 10개 / 나만 2명 이상 → 아무도
//     출발점('first')과 2명판은 "내가 무엇을 고르든 나머지가 모두 나눠야만 산다"는 구조라 나만 갖기를 골라 손해 볼 일이 없다(약하게 지배).
//     'odd'는 "나만 2명" 칸만 바꿔, 남 둘이 욕심내면 나눔을 고른 사람만 사는 경우를 만든다(진짜 고민거리).
//   - 진행(56-다, 제가 정해 넣음): 준비 3초 → 다 같이 이야기(2명 60초, 3명 90초. 모두 폰에서 "다 얘기했어요"를 누르면 바로 넘어감)
//     → 폰으로 몰래 고르기 20초(폰 안에서는 확정 전까지 바꿀 수 있고, 확정하면 못 바꿈) → 모두 확정하거나 20초가 지나면 3초 뒤 동시에 공개.
//     고르는 동안 공용 화면과 다른 폰에는 누가 확정했는지 보이지 않는다(먼저 낸 사람이 보이면 압박하기 쉬워서. ChatGPT 답 2절).
//   - 안 고르면 나눠 갖기로 친다(56-라). ChatGPT는 "남에게는 나눈 것으로, 본인은 부활 못 함"을 제안했지만, 그러면 3명판에도 2명 부활이
//     생기고 설명이 길어져 더 짧은 쪽을 골랐다.
//   - 결과: 부활한 사람은 공동 1위, 못 한 사람은 그다음. eliminated는 비운다(이미 탈락한 사람들이라 다시 탈락시키지 않는다).
//     부활한 사람은 revived로 넘기고, 엔진이 탈락 기록에서 되살린다(core/engine.js recordResult). 받을 갬빗은 rewards(단위 '갬빗')로 결과 화면에 글로.
//     갬빗 장부가 생기면(갬빗 작업) 그 수만큼 주고 시작한다. 탈락 때 잔액은 사라지고 부활 때 한 번만 새로 준다(ChatGPT 답 4절).
//   - 공용 화면의 "참가자 빼기"는 받지 않는다(meta.drop 없음). 집에 가거나 폰이 꺼진 사람은 20초가 지나면 나눠 갖기로 친다.

export const SHARE = 'S';   // 나눠 갖기
export const TAKE = 'T';    // 나만 갖기
export const WORD = { S: '나눠 갖기', T: '나만 갖기' };

// talkMs2·talkMs3: 이야기 시간(2명 60초, 3명 90초). pickMs: 몰래 고르기 20초. gapMs: 시작 전 3, 2, 1. openMs: 모두 고른 뒤 공개까지 3초.
// share·take: 나눠 갖기 몫(5)과 혼자 살아남은 몫(10). firstShare: 3명판 출발점('first')에서 셋이 나눌 때의 몫(3).
// trio: 3명판 규칙('first' YS 결정 / 'odd' / 'mine'. QUESTIONS 56-가). 설정이 없거나 잘못되면 'first'.
// (규칙 문구 rulesText·detailText가 meta를 만들 때 이 값을 쓰므로 meta보다 위에 둔다. 아래에 두면 모듈을 읽을 때 아직 없는 값이 된다)
const DEFAULTS = { talkMs2: 60000, talkMs3: 90000, pickMs: 20000, gapMs: 3000, openMs: 3000, share: 5, take: 10, firstShare: 3, trio: 'first' };
const TRIOS = ['odd', 'mine', 'first'];

/** 문구용 설정: config.js 값에 기본값을 채운다. 옛 호출(두 번째 인자로 trio 글자만)도 받는다. */
function textCfg(cfg) {
  const c = { ...DEFAULTS, ...(typeof cfg === 'string' ? { trio: cfg } : cfg || {}) };
  if (!TRIOS.includes(c.trio)) c.trio = 'first';
  return c;
}

/**
 * 읽는 규칙 문구. 인원(2·3)과 설정(3명판 안 trio, 몫 share·take·firstShare)에 따라 다르다.
 * 공용 화면이 소리 내어 읽는 것은 이것뿐이라 짧게(줄마다 80자 안). 숫자는 설정에서 가져온다(판정 outcome과 같은 값).
 */
export function rulesText(n, cfg = {}) {
  const c = textCfg(cfg);
  const first = '다 같이 이야기한 뒤 폰에서 "나눠 갖기"나 "나만 갖기"를 몰래 고르세요. 시간 안에 확정하지 않으면 나눠 갖기로 칩니다.';
  if (n === 2) {
    return [
      first,
      `둘 다 나눠 갖기면 둘 다 갬빗 ${c.share}개씩 받고 돌아와요.`,
      `한 명만 나만 갖기면 그 사람만 ${c.take}개를 받고 돌아와요. 둘 다 나만 갖기면 아무도 못 돌아와요.`,
    ];
  }
  if (c.trio === 'first') {
    return [
      first,
      `셋 다 나눠 갖기면 셋 다 갬빗 ${c.firstShare}개씩 받고 돌아와요.`,
      `한 명만 나만 갖기면 그 사람만 ${c.take}개를 받고 돌아와요.`,
      '둘 이상이 나만 갖기면 아무도 못 돌아와요.',
    ];
  }
  return [
    first,
    `셋 다 나눠 갖기면 셋 다 갬빗 ${c.share}개씩 받고 돌아와요.`,
    `한 명만 다르게 고르면 그 사람만 돌아와요. 혼자 나만 갖기면 ${c.take}개를 받아요.`,
    `둘이 나만 갖기면, 나눠 갖기를 고른 한 명만 ${c.trio === 'mine' ? c.share : c.take}개를 받고 돌아와요.`,
    '셋 다 나만 갖기면 아무도 못 돌아와요.',
  ];
}

/**
 * 자세한 규칙(폰의 "자세한 규칙 보기"를 눌렀을 때만 보이는 줄). 읽는 문구처럼 인원과 설정으로 만든다.
 * ChatGPT 검수 G-1214-142945 A: 전에는 이 줄이 고정 글(3명판 'odd')이라, 설정을 'mine'·'first'로 바꾸면
 * 위의 읽는 문구·표·판정과 다른 보상(예: 'mine'에서 나눈 한 명이 10개)을 말했다. 이제 같은 값에서 만든다.
 *   n: 이번 참가 인원(2·3). 모르면(0 등) 2명판과 3명판 보상 줄을 둘 다 넣는다.
 */
export function detailText(n, cfg = {}) {
  const c = textCfg(cfg);
  const two = `2명: 둘 다 나눠 갖기면 둘 다 ${c.share}개씩 받고 부활, 한 명만 나만 갖기면 그 사람만 ${c.take}개를 받고 부활, 둘 다 나만 갖기면 아무도 부활하지 못합니다.`;
  const three = c.trio === 'first'
    ? `3명: 셋 다 나눠 갖기면 셋 다 ${c.firstShare}개씩 받고 부활합니다. 한 명만 나만 갖기면 그 사람만 ${c.take}개를 받고 부활합니다. 둘 이상이 나만 갖기면 아무도 부활하지 못합니다.`
    : `3명: 셋 다 나눠 갖기면 셋 다 ${c.share}개씩 받고 부활합니다. 한 명만 다르게 고르면 그 사람만 부활합니다(혼자 나만 갖기면 ${c.take}개, 둘이 나만 갖기면 나눠 갖기를 고른 한 명이 ${c.trio === 'mine' ? c.share : c.take}개). 셋 다 나만 갖기면 아무도 부활하지 못합니다.`;
  const talk = n === 2 ? '먼저 다 같이 1분 동안 이야기합니다.' : n === 3 ? '먼저 다 같이 1분 30초 동안 이야기합니다.' : '먼저 다 같이 이야기합니다(2명 1분, 3명 1분 30초).';
  return [
    '탈락한 사람 가운데 2명이나 3명이 다시 살아날 기회를 두고 하는 부활전입니다.',
    `${talk} 모두 폰에서 "다 얘기했어요"를 누르면 바로 고르기로 넘어갑니다.`,
    '20초 안에 폰에서 "나눠 갖기"나 "나만 갖기"를 고르고 확정하세요. 확정하기 전에는 바꿀 수 있고, 확정하면 못 바꿉니다. 시간 안에 확정하지 않으면 나눠 갖기로 칩니다.',
    '고르는 동안에는 누가 확정했는지 아무에게도 보이지 않습니다. 모두 확정하거나 20초가 지나면 3초 뒤 모두의 선택을 한꺼번에 공개합니다.',
    ...(n === 2 ? [two] : n === 3 ? [three] : [two, three]),
    '갬빗은 부활할 때 새로 받습니다. 약속은 앱이 지켜 주지 않고, 부활하지 못한 사람에게 갬빗을 넘길 수도 없습니다(탈락하면 갬빗은 사라집니다).',
  ];
}

export const meta = {
  id: 'split-steal', name: '나눌까 가질까', kind: 'revive', source: '새 게임 · 부활전',
  minPlayers: 2, maxPlayers: 3, parity: 'any',
  away: true,                 // 자리 비움은 표시만 한다(고르기 마감까지 기다린 뒤 나눠 갖기로 친다)
  summary: '이야기한 뒤 "나눠 갖기"나 "나만 갖기"를 몰래 골라 갬빗을 들고 돌아오세요.',
  // rules: 공용 화면이 읽는 문구. 인원에 따라 다르므로 rulesFor(n, cfg)를 쓰고, rulesFor가 없는 옛 화면을 위해 3명판 문구를 기본으로 둔다.
  rules: rulesText(3),
  rulesFor: (n, cfg) => rulesText(n, cfg),
  // detail: 자세한 규칙. 인원·설정에 따라 다르므로 detailFor(n, cfg)를 쓴다(core/registry.js detailOf). 기본은 2명판·3명판(기본 설정 'first') 모두.
  detail: detailText(0),
  detailFor: (n, cfg) => detailText(n, cfg),
};

const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

/**
 * 모두의 선택으로 누가 부활하고 몇 개를 받는지 정한다. 이 게임의 판정은 이 함수 하나다(화면의 예시와 시험도 이것을 부른다).
 *   pids: 참가자 순서, picks: { pid: 'S' | 'T' }(모두 들어 있어야 한다), cfg: share·take·firstShare·trio
 *   돌려주는 것: { gets: { pid: 받는 갬빗 수 }(부활한 사람만), takers: 나만 갖기를 고른 사람 수, why: 화면에 쓰는 경우 이름 }
 */
export function outcome(pids, picks, cfg = DEFAULTS) {
  const c = { ...DEFAULTS, ...cfg };
  const takers = pids.filter((id) => picks[id] === TAKE);
  const sharers = pids.filter((id) => picks[id] !== TAKE);
  const gets = {};
  const give = (ids, n) => ids.forEach((id) => { gets[id] = n; });
  const t = takers.length;
  let why;
  if (t === 0) {
    give(pids, pids.length === 3 && c.trio === 'first' ? c.firstShare : c.share);
    why = 'all-share';
  } else if (t === 1) {
    give(takers, c.take);
    why = 'one-take';
  } else if (pids.length === 3 && t === 2 && c.trio !== 'first') {
    give(sharers, c.trio === 'mine' ? c.share : c.take);   // 둘이 욕심내 부딪치면 나눔을 고른 한 명이 산다
    why = 'one-share';
  } else {
    why = 'none';
  }
  return { gets, takers: t, why };
}

export function createState({ players, config = {}, now }) {
  const cfg = { ...DEFAULTS, ...config };
  if (!TRIOS.includes(cfg.trio)) cfg.trio = 'first';
  const pids = players.map((p) => p.id);
  return {
    cfg,
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    phase: 'gap',                 // gap → talk → pick → open → over
    until: now + cfg.gapMs,
    talked: {},                   // 이야기 중 "다 얘기했어요"를 누른 사람 {pid: true}
    picks: {},                    // 확정한 선택 {pid: 'S'|'T'}. 공개 전에는 본인 폰 말고는 어디에도 내보내지 않는다
    auto: {},                     // 확정하지 않은 채 고르기가 닫혀 나눠 갖기로 친 사람 {pid: true}(화면에는 "확정 안 함")
    away: {},
    res: null,                    // 공개 뒤: outcome()의 결과
  };
}

/** 이야기 시간(인원에 따라). */
const talkMs = (st) => (st.pids.length >= 3 ? st.cfg.talkMs3 : st.cfg.talkMs2);

function openTalk(st, now) {
  st.phase = 'talk';
  st.talked = {};
  st.until = now + talkMs(st);
}

function openPick(st, now) {
  st.phase = 'pick';
  st.picks = {};
  st.until = now + st.cfg.pickMs;
}

/**
 * 고르기를 닫는다: 확정하지 않은 사람은 나눠 갖기로 치고(auto), 3초 뒤 공개한다(공개 전까지 선택은 숨긴 채).
 * 20초가 지나서 닫히기도 하고, 공용 화면의 "지금 공개"(대신 진행)로 일찍 닫히기도 한다. 그래서 화면에는 "시간 초과"가 아니라
 * 두 경우 모두 맞는 "확정 안 함"으로 쓴다(ChatGPT G-1214-151626 1: 19초가 남았는데 일찍 공개하면 "시간 초과"가 붙어 본인이 늦었다고 오해할 수 있었다).
 */
function closePick(st, now) {
  for (const id of st.pids) if (!(id in st.picks)) { st.picks[id] = SHARE; st.auto[id] = true; }
  st.phase = 'open';
  st.until = now + st.cfg.openMs;
}

function reveal(st) {
  st.res = outcome(st.pids, st.picks, st.cfg);
  st.phase = 'over';
  st.until = null;
}

/** 자리 비움이 아닌 사람이 모두 "다 얘기했어요"를 눌렀으면 바로 고르기로. 모두 자리 비움이면 시간이 끝날 때까지 기다린다. */
function checkTalk(st, now) {
  if (st.phase !== 'talk') return;
  const need = st.pids.filter((id) => !st.away[id]);
  if (need.length && need.every((id) => st.talked[id])) openPick(st, now);
}

function checkPick(st, now) {
  if (st.phase === 'pick' && st.pids.every((id) => id in st.picks)) closePick(st, now);
}

export function applyAction(st, pid, a, ctx) {
  const byHost = pid === '@host';
  if (a.t === 'force') {
    if (!byHost) return fail('공용 화면에서만 할 수 있습니다');
    if (st.phase === 'gap') { openTalk(st, ctx.now); return ok(); }
    if (st.phase === 'talk') { openPick(st, ctx.now); return ok('고르기로 넘어갑니다'); }
    if (st.phase === 'pick') { closePick(st, ctx.now); return ok('안 고른 사람은 나눠 갖기로 칩니다'); }
    if (st.phase === 'open') { reveal(st); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (a.t === 'away') {
    if (!byHost) return fail('공용 화면에서만 할 수 있습니다');
    if (!st.pids.includes(a.pid)) return fail('이 게임의 참가자가 아닙니다');
    if (a.on) st.away[a.pid] = true; else delete st.away[a.pid];
    checkTalk(st, ctx.now);
    return ok();
  }
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (a.t === 'talked') {
    if (st.phase !== 'talk') return fail('지금은 이야기 시간이 아닙니다');
    if (ctx.now >= st.until) return fail('시간이 끝났습니다');
    st.talked[pid] = true;
    delete st.away[pid];
    checkTalk(st, ctx.now);
    return ok();
  }
  if (a.t !== 'pick') return fail('알 수 없는 입력입니다');
  if (st.phase !== 'pick') return fail(st.phase === 'talk' ? '이야기가 끝난 뒤에 고르세요' : '지금은 고를 수 없습니다');
  if (ctx.now >= st.until) return fail('시간이 끝났습니다');
  if (pid in st.picks) return fail('이미 확정했습니다');
  if (a.c !== SHARE && a.c !== TAKE) return fail('나눠 갖기나 나만 갖기를 골라 주세요');
  st.picks[pid] = a.c;
  delete st.away[pid];
  checkPick(st, ctx.now);
  return ok('확정했습니다');
}

export function timers(st) {
  if (st.phase === 'gap') return [{ id: 'go', at: st.until }];
  if (st.phase === 'talk') return [{ id: 'talk', at: st.until }];
  if (st.phase === 'pick') return [{ id: 'pick', at: st.until }];
  if (st.phase === 'open') return [{ id: 'open', at: st.until }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'gap' && id === 'go') openTalk(st, ctx.now);
  else if (st.phase === 'talk' && id === 'talk') openPick(st, ctx.now);
  else if (st.phase === 'pick' && id === 'pick') closePick(st, ctx.now);
  else if (st.phase === 'open' && id === 'open') reveal(st);
}

export function shiftTime(st, ms) {
  if (st.until) st.until += ms;
}

export function publicView(st) {
  const over = st.phase === 'over';
  return {
    phase: st.phase,
    n: st.pids.length,
    trio: st.cfg.trio, share: st.cfg.share, take: st.cfg.take, firstShare: st.cfg.firstShare,
    deadline: st.phase === 'talk' || st.phase === 'pick' ? st.until : null,
    until: st.phase === 'gap' || st.phase === 'open' ? st.until : null,
    countMs: st.cfg.gapMs,
    // 이야기 중에는 "다 얘기했어요"를 누른 사람을 보여 준다(누가 더 이야기하고 싶은지 알 수 있게). 고르는 동안에는 확정 여부를 내보내지 않는다.
    players: st.pids.map((id) => ({
      id, name: st.names[id], away: !!st.away[id],
      talked: st.phase === 'talk' && !!st.talked[id],
      // 공개 뒤에만: 고른 것, 안 골라 나눠 갖기로 쳤는지, 받는 갬빗(부활 못 하면 null)
      ...(over ? { c: st.picks[id], auto: !!st.auto[id], got: st.res.gets[id] != null ? st.res.gets[id] : null } : {}),
    })),
    why: over ? st.res.why : null,
  };
}

export function playerView(st, pid) {
  return {
    // 내가 확정한 선택(공개 전에는 내 폰에만)
    mine: st.picks[pid] || null,
    auto: !!st.auto[pid],
    talked: !!st.talked[pid],
  };
}

export const isOver = (st) => st.phase === 'over';

/** 결과 화면 맨 아래에 쓰는 한 줄. */
export function whyText(st) {
  const g = st.res.gets;
  const ids = Object.keys(g);
  const nm = (id) => st.names[id];
  if (st.res.why === 'all-share') return `모두 나눠 갖기를 골라 ${ids.length === 2 ? '둘' : '셋'} 다 ${g[ids[0]]}개씩 받고 돌아옵니다.`;
  if (st.res.why === 'one-take') return `혼자 나만 갖기를 고른 ${nm(ids[0])}님만 ${g[ids[0]]}개를 받고 돌아옵니다.`;
  if (st.res.why === 'one-share') return `둘이 나만 갖기를 골라, 나눠 갖기를 고른 ${nm(ids[0])}님만 ${g[ids[0]]}개를 받고 돌아옵니다.`;
  return st.pids.length === 2 ? '둘 다 나만 갖기를 골라 아무도 돌아오지 못합니다.' : (st.res.takers === 3 ? '셋 다 나만 갖기를 골라 아무도 돌아오지 못합니다.' : '둘 이상이 나만 갖기를 골라 아무도 돌아오지 못합니다.');
}

export function getResult(st) {
  const g = st.res.gets;
  const back = st.pids.filter((id) => g[id] != null);
  const stay = st.pids.filter((id) => g[id] == null);
  const choice = (id) => `${WORD[st.picks[id]]}${st.auto[id] ? '(확정 안 함)' : ''}`;
  // 받는 수가 같은 사람끼리 보상 한 줄로 묶는다(3명판 'mine'은 한 명만 사니 늘 한 줄)
  const amounts = [...new Set(back.map((id) => g[id]))];
  return {
    rankings: [
      ...back.map((id) => ({ ids: [id], name: st.names[id], rank: 1, label: `부활 · 갬빗 ${g[id]}개 · ${choice(id)}` })),
      ...(back.length ? stay.map((id) => ({ ids: [id], name: st.names[id], rank: back.length + 1, label: `부활 못 함 · ${choice(id)}` })) : []),
    ],
    // 아무도 부활하지 못하면 순위를 매기지 않는다(모두 같은 처지)
    unranked: back.length ? [] : stay.map((id) => ({ ids: [id], name: st.names[id], label: `부활 못 함 · ${choice(id)}` })),
    eliminated: [],               // 이미 탈락한 사람들이라 다시 탈락시키지 않는다. 부활 못 한 사람은 탈락 상태 그대로
    revived: back,                // 엔진이 탈락 기록에서 되살릴 사람(core/engine.js recordResult)
    rewards: amounts.map((n) => ({ ids: back.filter((id) => g[id] === n), amount: n, unit: '갬빗', note: '부활하며 받음' })),
    note: whyText(st),
  };
}
