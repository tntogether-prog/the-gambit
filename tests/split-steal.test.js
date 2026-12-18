// 나눌까 가질까(부활전 미니게임) 시험.
// - 판정: 2명판 네 경우, 3명판 여덟 경우를 세 안('odd' 추천 / 'mine' / 'first')마다 손으로 적은 표와 비교한다(QUESTIONS 56-가).
// - 진행: 준비 → 이야기(모두 "다 얘기했어요"면 바로 넘어감) → 몰래 고르기(안 고르면 나눠 갖기) → 3초 → 공개. 대신 진행, 자리 비움.
// - 비밀: 공개 전에는 누가 무엇을 골랐는지, 누가 확정했는지가 공용 정보에 없다.
// - 엔진: 탈락 기록 중에는 탈락한 사람만 고를 수 있고, 끝나면 부활한 사람이 탈락 기록에서 빠진다(기록 줄의 rv). 스코어카드는 부활전 줄로.
// - 화면: 모든 단계가 오류 없이 그려지고, 규칙 문구가 인원(2·3)과 안에 맞게 나온다.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as ss from '../games/split-steal.logic.js';
import * as view from '../games/split-steal.view.js';
import { BOTS } from '../core/bots.js';
import { World } from './helpers/world.js';
import { cardOf, computeScorecard } from '../core/scorecard.js';
import { scorecardHtml } from '../ui/scorecard-view.js';
import { rulesOf, detailOf } from '../core/registry.js';

const T0 = 1_800_000_000_000;
const HOST = '@host';
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'P' + (i + 1), name: '사람' + (i + 1) }));

function game(n, config = {}) {
  const st = ss.createState({ players: people(n), config, seed: 1, now: T0 });
  const act = (pid, a, now) => ss.applyAction(st, pid, a, { now });
  const fire = (now) => {
    for (let guard = 0; guard < 20; guard++) {
      const t = (ss.timers(st) || []).sort((a, b) => a.at - b.at)[0];
      if (!t || t.at > now) return;
      ss.onTimer(st, t.id, { now: t.at });
    }
  };
  return { st, act, fire };
}

/** 판정만: 고른 것 문자열(예: 'STT')로 outcome을 불러 { 받는 수 문자열, why }를 돌려준다. 부활 못 하면 '-'. */
function judge(picks, trio) {
  const pids = [...picks].map((_, i) => 'p' + i);
  const r = ss.outcome(pids, Object.fromEntries(pids.map((id, i) => [id, picks[i]])), { trio });
  return [pids.map((id) => (r.gets[id] == null ? '-' : r.gets[id])).join(' '), r.why];
}

test('나눌까 가질까: 2명판은 YS가 정한 대로(둘 다 나눔 5·5, 한 명만 나만 갖기 10, 둘 다 나만 갖기 아무도). 3명판 안과 상관없다', () => {
  for (const trio of ['odd', 'mine', 'first']) {
    assert.deepEqual(judge('SS', trio), ['5 5', 'all-share']);
    assert.deepEqual(judge('ST', trio), ['- 10', 'one-take']);
    assert.deepEqual(judge('TS', trio), ['10 -', 'one-take']);
    assert.deepEqual(judge('TT', trio), ['- -', 'none']);
  }
});

test('나눌까 가질까: 3명판 세 안의 여덟 경우가 QUESTIONS 56-가의 표와 같다', () => {
  // [고른 것, 'odd', 'mine', 'first']
  const table = [
    ['SSS', '5 5 5', '5 5 5', '3 3 3'],
    ['TSS', '10 - -', '10 - -', '10 - -'],
    ['STS', '- 10 -', '- 10 -', '- 10 -'],
    ['SST', '- - 10', '- - 10', '- - 10'],
    ['TTS', '- - 10', '- - 5', '- - -'],     // 둘이 나만 갖기: 'odd'는 나눔 고른 한 명이 10, 'mine'은 5, 출발점은 아무도
    ['TST', '- 10 -', '- 5 -', '- - -'],
    ['STT', '10 - -', '5 - -', '- - -'],
    ['TTT', '- - -', '- - -', '- - -'],
  ];
  for (const [picks, odd, mine, first] of table) {
    assert.equal(judge(picks, 'odd')[0], odd, `${picks} odd`);
    assert.equal(judge(picks, 'mine')[0], mine, `${picks} mine`);
    assert.equal(judge(picks, 'first')[0], first, `${picks} first`);
  }
  // 3명판에서 정확히 2명이 부활하는 경우는 어느 안에도 없다(일정 계산은 0·1·3명을 준비해야 한다, QUESTIONS 56-마)
  for (const trio of ['odd', 'mine', 'first']) {
    for (const picks of table.map((r) => r[0])) assert.notEqual(judge(picks, trio)[0].split(' ').filter((x) => x !== '-').length, 2);
  }
});

test('나눌까 가질까: 진행 — 이야기는 모두 "다 얘기했어요"면 바로, 고르기는 모두 확정하면 3초 뒤 공개, 결과는 부활한 사람이 공동 1위', () => {
  const { st, act, fire } = game(3, { trio: 'odd' });   // "나만 2명이면 나눈 한 명" 칸을 보려고 'odd'로(기본은 YS가 정한 'first')
  assert.equal(st.phase, 'gap');
  assert.equal(act('P1', { t: 'pick', c: 'S' }, T0 + 100).ok, false, '이야기 전에는 고를 수 없다');
  fire(T0 + 3000);
  assert.equal(st.phase, 'talk');
  assert.equal(st.until, T0 + 3000 + 90000, '3명은 90초');
  assert.equal(act('P1', { t: 'pick', c: 'S' }, T0 + 4000).error, '이야기가 끝난 뒤에 고르세요');
  assert.equal(act('P1', { t: 'talked' }, T0 + 5000).ok, true);
  assert.equal(act('P2', { t: 'talked' }, T0 + 6000).ok, true);
  assert.equal(st.phase, 'talk', '한 명이 남았으면 기다린다');
  assert.equal(ss.publicView(st).players.filter((p) => p.talked).length, 2, '이야기 중에는 누가 눌렀는지 보인다');
  assert.equal(act('P3', { t: 'talked' }, T0 + 7000).ok, true);
  assert.equal(st.phase, 'pick');
  assert.equal(st.until, T0 + 7000 + 20000, '고르기 20초');
  assert.equal(act('P1', { t: 'pick', c: 'X' }, T0 + 8000).ok, false);
  assert.equal(act('P1', { t: 'pick', c: 'S' }, T0 + 8000).ok, true);
  assert.equal(act('P1', { t: 'pick', c: 'T' }, T0 + 8100).error, '이미 확정했습니다', '확정하면 못 바꾼다');
  assert.equal(act('P2', { t: 'pick', c: 'T' }, T0 + 9000).ok, true);
  assert.equal(act('P3', { t: 'pick', c: 'T' }, T0 + 9500).ok, true);
  assert.equal(st.phase, 'open');
  assert.equal(ss.isOver(st), false);
  fire(T0 + 9500 + 3000);
  assert.equal(ss.isOver(st), true);
  const res = ss.getResult(st);
  assert.deepEqual(res.revived, ['P1']);
  assert.deepEqual(res.eliminated, [], '이미 탈락한 사람들이라 다시 탈락시키지 않는다');
  assert.deepEqual(res.rankings.map((r) => [r.ids[0], r.rank]), [['P1', 1], ['P2', 2], ['P3', 2]]);
  assert.deepEqual(res.rewards, [{ ids: ['P1'], amount: 10, unit: '갬빗', note: '부활하며 받음' }]);
  assert.match(res.note, /나눠 갖기를 고른 사람1님만 10개/);
});

test('나눌까 가질까: 시간이 끝나면 확정하지 않은 사람은 나눠 갖기(확정 안 함), 아무도 부활 못 하면 순위 없이', () => {
  const { st, act, fire } = game(2);
  fire(T0 + 3000);
  assert.equal(st.until, T0 + 3000 + 60000, '2명은 60초');
  fire(st.until);                                     // 이야기 시간이 끝남
  assert.equal(st.phase, 'pick');
  assert.equal(act('P1', { t: 'pick', c: 'T' }, st.until - 1).ok, true);
  assert.equal(act('P2', { t: 'pick', c: 'T' }, st.until).ok, false, '마감 시각에는 받지 않는다');
  fire(st.until);
  assert.equal(st.phase, 'open');
  assert.deepEqual([st.picks.P2, st.auto.P2], ['S', true]);
  fire(st.until);
  const res = ss.getResult(st);
  assert.deepEqual(res.revived, ['P1'], '혼자 나만 갖기');
  assert.equal(res.rankings.find((r) => r.ids[0] === 'P2').label, '부활 못 함 · 나눠 갖기(확정 안 함)');
  // 둘 다 나만 갖기
  const g2 = game(2);
  g2.fire(T0 + 3000);
  g2.act('P1', { t: 'talked' }, T0 + 3500); g2.act('P2', { t: 'talked' }, T0 + 3600);
  g2.act('P1', { t: 'pick', c: 'T' }, T0 + 4000); g2.act('P2', { t: 'pick', c: 'T' }, T0 + 4100);
  g2.fire(T0 + 10000);
  const r2 = ss.getResult(g2.st);
  assert.deepEqual([r2.revived, r2.rankings, r2.rewards], [[], [], []]);
  assert.equal(r2.unranked.length, 2);
  assert.equal(r2.note, '둘 다 나만 갖기를 골라 아무도 돌아오지 못합니다.');
});

// ChatGPT G-1214-151626 1: 공용 화면의 "지금 공개"로 20초 전에 닫으면 확정하지 않은 사람에게 "시간 초과"가 붙어 본인이 늦었다고 오해할 수 있었다.
// 시간이 끝나 닫힐 때와 일찍 닫힐 때 모두 맞는 "확정 안 함"으로 쓴다.
test('나눌까 가질까: 공용 화면이 일찍 공개해도 확정하지 않은 사람은 "확정 안 함"(시간 초과라고 하지 않는다)', () => {
  for (const n of [2, 3]) {
    const { st, act, fire } = game(n);
    fire(T0 + 3000);
    assert.equal(act(HOST, { t: 'force' }, T0 + 4000).ok, true);     // 이야기 끝내고 고르기
    assert.equal(st.phase, 'pick');
    assert.equal(act('P1', { t: 'pick', c: 'S' }, T0 + 5000).ok, true);
    assert.equal(act(HOST, { t: 'force' }, T0 + 5000).ok, true);     // 19초 남았는데 지금 공개
    assert.equal(st.phase, 'open');
    fire(st.until);
    const res = ss.getResult(st);
    const labels = [...res.rankings, ...res.unranked].map((r) => r.label).join(' / ');
    assert.ok(!labels.includes('시간 초과') && labels.includes('확정 안 함'), `${n}명: ${labels}`);
    const html = view.publicHtml(ss.publicView(st), { me: null, now: st.until || T0 + 9000, name: (id) => id });
    assert.ok(!html.includes('시간 초과') && html.includes('확정 안 함'), `${n}명 공용 화면`);
    const phone = view.phoneHtml(ss.publicView(st), ss.playerView(st, 'P2'), { me: 'P2', now: T0 + 9000, name: (id) => id, local: {} });
    assert.ok(!phone.includes('시간 초과') && phone.includes('확정 안 함'), `${n}명 폰`);
  }
});

test('나눌까 가질까: 대신 진행과 자리 비움', () => {
  const { st, act } = game(3);
  assert.equal(act('P1', { t: 'force' }, T0).ok, false, '참가자는 대신 진행을 못 한다');
  assert.equal(act(HOST, { t: 'force' }, T0 + 100).ok, true);
  assert.equal(st.phase, 'talk');
  // 자리 비움인 사람은 기다리지 않는다: 둘이 누르면 바로 고르기
  assert.equal(act(HOST, { t: 'away', pid: 'P3', on: true }, T0 + 200).ok, true);
  act('P1', { t: 'talked' }, T0 + 300); act('P2', { t: 'talked' }, T0 + 400);
  assert.equal(st.phase, 'pick');
  assert.equal(act(HOST, { t: 'force' }, T0 + 500).ok, true);   // 지금 공개: 아무도 안 골랐으니 모두 나눠 갖기
  assert.equal(st.phase, 'open');
  assert.equal(act('P1', { t: 'pick', c: 'T' }, T0 + 600).ok, false, '고르기가 닫힌 뒤에는 받지 않는다');
  assert.equal(act(HOST, { t: 'force' }, T0 + 700).ok, true);
  assert.equal(ss.isOver(st), true);
  assert.deepEqual(st.res.gets, { P1: 3, P2: 3, P3: 3 }, '기본(YS가 정한 first): 셋이 모두 나누면 3개씩');
  assert.equal(act(HOST, { t: 'force' }, T0 + 800).ok, false);
});

test('나눌까 가질까: 공개 전에는 고른 것과 확정 여부가 공용 정보에 없고, 내 폰에만 내 선택이 있다', () => {
  const { st, act, fire } = game(3);
  fire(T0 + 3000);
  act(HOST, { t: 'force' }, T0 + 3100);
  act('P1', { t: 'pick', c: 'T' }, T0 + 4000);
  const pub = JSON.stringify(ss.publicView(st));
  assert.ok(!/"c":/.test(pub) && !/"got":/.test(pub), '고른 것이 공용 정보에 있으면 안 된다');
  assert.ok(!/"T"/.test(pub));
  assert.deepEqual(ss.publicView(st).players.map((p) => p.talked), [false, false, false], '고르는 동안 확정 여부도 숨긴다');
  assert.equal(ss.playerView(st, 'P1').mine, 'T');
  assert.equal(ss.playerView(st, 'P2').mine, null);
  act('P2', { t: 'pick', c: 'S' }, T0 + 4100); act('P3', { t: 'pick', c: 'S' }, T0 + 4200);
  assert.ok(!/"c":/.test(JSON.stringify(ss.publicView(st))), '3초 기다리는 동안에도 숨긴다');
  fire(st.until);
  const over = ss.publicView(st);
  assert.deepEqual(over.players.map((p) => [p.c, p.got]), [['T', 10], ['S', null], ['S', null]]);
  assert.equal(over.why, 'one-take');
});

test('나눌까 가질까: 화면이 모든 단계에서 오류 없이 그려지고, 표가 판정과 같다', () => {
  for (const trio of ['odd', 'mine', 'first']) {
    for (const n of [2, 3]) {
      const { st, act, fire } = game(n, { trio });
      const x = (me) => ({ now: T0, me, local: {}, busy: false });
      const draw = () => {
        const v = ss.publicView(st);
        assert.ok(view.publicHtml(v, x('P1')).includes('나눌까 가질까'));
        for (const p of st.pids) view.phoneHtml(v, ss.playerView(st, p), x(p));
        view.phoneHtml(v, ss.playerView(st, 'P1'), { ...x('P1'), local: { c: 'T' } });
        view.announce(v); view.forceInfo(v); view.localKey(v);
      };
      draw();
      fire(T0 + 3000); draw();
      act('P1', { t: 'talked' }, T0 + 3100); draw();
      act(HOST, { t: 'force' }, T0 + 3200); draw();
      act('P1', { t: 'pick', c: 'T' }, T0 + 3300); draw();
      act(HOST, { t: 'force' }, T0 + 3400); draw();
      act(HOST, { t: 'force' }, T0 + 3500); draw();
      assert.equal(ss.isOver(st), true);
      // 표: 나만 갖기 k명마다 outcome과 같은 갬빗 수
      const rows = view.tableRows(n, { trio });
      assert.equal(rows.length, n === 3 && trio === 'first' ? 3 : n + 1);
      assert.equal(rows[0].amount, n === 3 && trio === 'first' ? '3개씩' : '5개씩');
      assert.equal(rows[1].amount, '10개');
      assert.ok(view.rulesHtml(n, { trio }).includes('움직이는 예시'));
    }
  }
  // 'odd' 3명판 "나만 2명" 줄: 나눠 갖기를 고른 사람만 10개
  assert.deepEqual(view.tableRows(3, { trio: 'odd' })[2], { k: 2, pick: '나만 갖기 2명', who: '나눠 갖기 고른 사람만', amount: '10개', none: false });
});

test('나눌까 가질까: 규칙 문구가 인원과 3명판 안에 맞게 나오고, 줄마다 80자 안·7줄 안이다', () => {
  const { meta } = ss;
  assert.equal(meta.kind, 'revive');
  for (const trio of ['odd', 'mine', 'first']) {
    for (const n of [2, 3]) {
      const lines = rulesOf(meta, n, { trio });
      assert.ok(lines.length <= 7);
      for (const l of lines) assert.ok(l.length <= 80, `${trio}/${n}: ${l.length}자 ${l}`);
    }
  }
  assert.ok(rulesOf(meta, 2, {}).some((l) => l.includes('둘 다 나눠 갖기면 둘 다 갬빗 5개씩')));
  assert.ok(rulesOf(meta, 3, { trio: 'first' }).some((l) => l.includes('3개씩')));
  assert.ok(rulesOf(meta, 3, { trio: 'mine' }).some((l) => l.includes('한 명만 5개')));
  assert.deepEqual(rulesOf(meta, 0, {}), meta.rules, '인원을 모르면 기본 문구');
});

// ChatGPT G-1214-142945 A: 폰의 "자세한 규칙 보기"가 3명판 안을 바꿔도 처음 안('odd')의 보상을 말하던 것.
// 자세한 규칙도 인원·설정으로 만들어, 판정(outcome)이 주는 갬빗 수와 같은 말을 하는지 본다.
test('나눌까 가질까: 자세한 규칙도 인원과 3명판 안에 맞고, 판정과 같은 갬빗 수를 말한다', () => {
  const { meta } = ss;
  const text = (n, cfg) => detailOf(meta, n, cfg).join('\n');
  // 2명판: 2명 줄만, 3명 줄은 없다
  assert.ok(text(2, {}).includes('2명: 둘 다 나눠 갖기면 둘 다 5개씩'));
  assert.ok(!text(2, {}).includes('3명:'));
  assert.ok(text(2, {}).includes('1분 동안 이야기'));
  // 3명판: 안마다 판정을 그대로 말한다
  const say = {
    odd: ['셋 다 5개씩', '혼자 나만 갖기면 10개', '나눠 갖기를 고른 한 명이 10개', '셋 다 나만 갖기면 아무도'],
    mine: ['셋 다 5개씩', '혼자 나만 갖기면 10개', '나눠 갖기를 고른 한 명이 5개', '셋 다 나만 갖기면 아무도'],
    first: ['셋 다 3개씩', '한 명만 나만 갖기면 그 사람만 10개', '둘 이상이 나만 갖기면 아무도'],
  };
  for (const [trio, parts] of Object.entries(say)) {
    const t = text(3, { trio });
    for (const x of parts) assert.ok(t.includes(x), `${trio}: "${x}"가 자세한 규칙에 있어야 한다\n${t}`);
    assert.ok(!t.includes('2명:'), `${trio}: 3명 게임의 자세한 규칙에는 2명판 줄이 없다`);
    // 판정과 대조: 나만 2명이면 나눈 한 명이 받는 수
    const r = ss.outcome(['a', 'b', 'c'], { a: 'S', b: 'T', c: 'T' }, { trio });
    if (trio === 'first') assert.deepEqual(r.gets, {});
    else assert.ok(t.includes(`나눠 갖기를 고른 한 명이 ${r.gets.a}개`));
    assert.equal(ss.outcome(['a', 'b', 'c'], { a: 'S', b: 'S', c: 'S' }, { trio }).gets.a, trio === 'first' ? 3 : 5);
  }
  assert.ok(!text(3, { trio: 'mine' }).includes('한 명이 10개'), 'mine에서 나눈 한 명이 10개라고 하면 안 된다(검수에서 찾은 것)');
  // 몫을 설정에서 바꾸면 문구도 따라간다(읽는 문구와 자세한 규칙 모두)
  assert.ok(text(3, { trio: 'odd', share: 4, take: 8 }).includes('셋 다 4개씩'));
  assert.ok(rulesOf(meta, 3, { trio: 'odd', share: 4, take: 8 }).some((l) => l.includes('혼자 나만 갖기면 8개')));
  assert.ok(text(3, { firstShare: 2, take: 8 }).includes('셋 다 2개씩') && text(3, { firstShare: 2, take: 8 }).includes('그 사람만 8개'), '기본(first)은 firstShare·take를 따른다');
  // 인원을 모르면 기본 글(2명판·3명판 'odd' 줄 둘 다), 읽는 문구보다 짧지 않다
  assert.deepEqual(detailOf(meta, 0, {}), meta.detail);
  assert.ok(meta.detail.some((l) => l.startsWith('2명:')) && meta.detail.some((l) => l.startsWith('3명:')));
  for (const trio of ['odd', 'mine', 'first']) for (const n of [2, 3]) assert.ok(detailOf(meta, n, { trio }).length >= rulesOf(meta, n, { trio }).length);
  // 다른 게임은 그대로 meta.detail
  assert.equal(detailOf({ detail: ['x'] }, 3, {}).length, 1);
  // ChatGPT G-1214-151626 2: 인원을 모를 때(0)도 설정을 따른다. 움직이는 예시(인원을 모르면 3명판)·읽는 문구·자세한 규칙이 같은 수를 말한다
  for (const trio of ['odd', 'mine', 'first']) {
    const r = rulesOf(meta, 0, { trio }).join('\n'), d = detailOf(meta, 0, { trio }).join('\n'), ex = view.rulesHtml(0, { trio });
    assert.deepEqual(rulesOf(meta, 0, { trio }), rulesOf(meta, 3, { trio }), `${trio}: 인원을 모르면 3명판 읽는 문구(설정대로)`);
    assert.ok(d.includes('2명:') && d.includes('3명:'), `${trio}: 인원을 모르면 자세한 규칙은 두 판 다`);
    if (trio !== 'first') {
      const n = trio === 'mine' ? 5 : 10;
      assert.ok(r.includes(`나눠 갖기를 고른 한 명만 ${n}개`) && d.includes(`나눠 갖기를 고른 한 명이 ${n}개`), `${trio}: 나만 2명일 때 ${n}개`);
      assert.ok(ex.includes(`부활 · ${n}개`), `${trio}: 예시도 ${n}개`);
    }
  }
});

test('나눌까 가질까: 가상 참가자가 이야기·고르기를 하고, 이미 한 것은 다시 하지 않는다', () => {
  const { st, fire } = game(3);
  fire(T0 + 3000);
  const rng = { next: () => 0.1 };
  assert.deepEqual(BOTS['split-steal'](ss.publicView(st), ss.playerView(st, 'P1'), 'P1', rng), { t: 'talked' });
  st.talked.P1 = true;
  assert.equal(BOTS['split-steal'](ss.publicView(st), ss.playerView(st, 'P1'), 'P1', rng), null);
  ss.applyAction(st, HOST, { t: 'force' }, { now: T0 + 4000 });
  assert.deepEqual(BOTS['split-steal'](ss.publicView(st), ss.playerView(st, 'P1'), 'P1', rng), { t: 'pick', c: 'S' });
});

// ───────────────────────── 엔진과 함께: 탈락 기록 중의 부활전 ─────────────────────────

const NAMES = ['민수', '지은', '서준', '하윤', '도윤', '서연'];

async function openRoom(seed) {
  const w = new World({ seed });
  await w.openRoom();
  for (const nm of NAMES) await w.addPhone(nm);
  await w.idle(3000);
  return w;
}

async function playToEnd(w, id, uids, choose) {
  const began = w.sim.now;
  while (w.s.phase === 'play') {
    assert.ok(w.sim.now - began < 3600e3, `${id}: 끝나지 않았습니다`);
    await w.sim.advance(300 + w.rng.int(500));
    for (const uid of uids) {
      const s = w.phone(uid).session;
      if (!s.pub || !s.pub.game || s.pub.phase !== 'play' || !s.priv || !s.priv.view) continue;
      const v = s.pub.game.view, pv = s.priv.view;
      if (id === 'split-steal' && v.phase === 'pick' && !pv.mine && choose) { s.sendGame({ t: 'pick', c: choose(uid) }); continue; }
      const a = BOTS[id](v, pv, uid, w.rng, w.phone(uid).conn.serverNow());
      if (a) s.sendGame(a);
    }
  }
  await w.idle(4000);
  assert.equal(w.s.phase, 'result');
  assert.deepEqual(w.log, [], '엔진 오류 기록');
  return w.s.result.res;
}

test('나눌까 가질까 + 탈락 기록: 탈락한 사람만 고를 수 있고, 끝나면 부활한 사람이 생존으로 돌아가며 스코어카드에 부활전 줄이 생긴다', async () => {
  const w = await openRoom(31);
  assert.equal((await w.readyCommand('eve.start')).ok, true);
  await w.idle(1000);
  // 손으로 셋을 탈락시킨다(게임으로 떨어진 것과 같은 상태)
  const [a, b, c] = ['U01', 'U02', 'U03'];
  for (const uid of [a, b, c]) assert.equal(w.cmd('eve.out', { uid }).ok, true);
  await w.idle(1000);
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'split-steal' }).ok, true);
  assert.deepEqual(w.s.setup.picked.slice().sort(), [a, b, c], '탈락한 3명이 미리 골라진다');
  assert.equal(w.cmd('setup.toggle', { uid: 'U04' }).error, '부활전에는 탈락한 사람만 나올 수 있습니다');
  assert.equal(w.cmd('setup.all').ok, true);
  assert.deepEqual(w.s.setup.picked.slice().sort(), [a, b, c]);
  // 보통 게임에서는 거꾸로 탈락한 사람을 고를 수 없다(전과 같음)
  assert.equal(w.cmd('setup.game', { id: 'black-white' }).ok, true);
  assert.equal(w.cmd('setup.toggle', { uid: a }).ok, false);
  assert.equal(w.cmd('setup.game', { id: 'split-steal' }).ok, true);
  assert.equal((await w.readyCommand('setup.rules')).ok, true);
  assert.equal(w.cmd('rules.start').ok, true);
  assert.equal(w.s.phase, 'play');
  // a만 나만 갖기 → a만 10개 들고 부활
  const res = await playToEnd(w, 'split-steal', [a, b, c], (uid) => (uid === a ? 'T' : 'S'));
  assert.deepEqual(res.revived, [a]);
  assert.deepEqual(res.rewards.map((r) => [r.ids, r.amount, r.unit]), [[[a], 10, '갬빗']]);
  const last = w.s.eve.log[w.s.eve.log.length - 1];
  assert.deepEqual([last.k, last.id, last.rv, last.out], ['game', 'split-steal', [a], []]);
  assert.equal(last.alive, 3, '부활 전 살아 있던 사람 수');
  assert.equal(w.cmd('result.close').ok, true);
  await w.idle(2000);
  assert.deepEqual(w.pub.roster.filter((r) => r.out).map((r) => r.id).sort(), [b, c], '부활한 사람은 탈락 표시가 지워진다');
  assert.ok(w.phone(a).session.pub.roster.find((r) => r.id === a).out == null, '폰의 명단에도 생존으로');
  // 다음 보통 게임에는 부활한 사람이 나갈 수 있다
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'square-count' }).ok, true);
  assert.ok(w.s.setup.picked.includes(a));
  assert.equal(w.cmd('setup.close').ok, true);
  // 스코어카드: 부활전 줄(role 'revive'), 남은 사람 4명, 부활은 1위로 세지 않음
  const sc = computeScorecard(cardOf(w.s.eve, w.s.roster, ['U04', 'U05', 'U06', a]));
  const g = sc.rounds.flatMap((r) => r.side).find((x) => x.id === 'split-steal');
  assert.equal(g.role, 'revive');
  assert.deepEqual(g.rv, [a]);
  assert.equal(sc.rounds[sc.rounds.length - 1].left, 4);
  assert.equal(sc.people.find((p) => p.id === a).wins, 0, '부활은 1위로 세지 않는다');
  assert.equal(sc.people.find((p) => p.id === a).played, 1);
  for (const phone of [false, true]) {
    const html = scorecardHtml(sc, cardOf(w.s.eve, w.s.roster, ['U04', 'U05', 'U06', a]), { phone, page: 0 });
    assert.ok(html.includes('부활전'), '라운드 쪽에 부활전 줄');
  }
  // ChatGPT G-1214-142945 B: 손으로 탈락시킨 뒤 같은 라운드의 부활전에서 돌아온 a는 그 라운드의 손 탈락(manualOut)에서 빠진다.
  // 사람별 표에서 a의 칸은 "부활전"만(붉은 칸·"탈락" 없음), 못 돌아온 b·c는 지운 "부활전"과 "탈락"(붉은 칸)
  assert.deepEqual(sc.rounds[0].manualOut.slice().sort(), [b, c]);
  const people = scorecardHtml(sc, cardOf(w.s.eve, w.s.roster, ['U04', 'U05', 'U06', a]), { phone: false, page: 2 });
  const rowOf = (uid) => people.split('<tr').find((x) => x.includes(`<td class="who">${w.s.roster[uid].name}</td>`));
  assert.ok(rowOf(a).includes('<span class="k ok">부활전</span>'), '돌아온 사람은 초록 "부활전"');
  assert.ok(!rowOf(a).includes('class="cut"') && !rowOf(a).includes('탈락'), `돌아온 사람 칸에 탈락 표시가 없어야 한다: ${rowOf(a)}`);
  assert.ok(rowOf(b).includes('<span class="k no">부활전</span>') && rowOf(b).includes('class="cut"'), '못 돌아온 사람은 지운 "부활전"과 붉은 칸');
  assert.deepEqual(w.mismatches(), []);
});

test('나눌까 가질까 + 탈락 기록: 탈락한 사람이 모자라면 시작할 수 없고, 아무도 부활 못 하면 그대로', async () => {
  const w = await openRoom(32);
  assert.equal((await w.readyCommand('eve.start')).ok, true);
  assert.equal(w.cmd('eve.out', { uid: 'U01' }).ok, true);
  await w.idle(1000);
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'split-steal' }).ok, true);
  assert.deepEqual(w.s.setup.picked, [], '한 명뿐이면 미리 고르지 않는다');
  assert.equal(w.cmd('setup.rules').ok, false);
  assert.equal(w.cmd('setup.close').ok, true);
  assert.equal(w.cmd('eve.out', { uid: 'U02' }).ok, true);
  await w.idle(500);
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'split-steal' }).ok, true);
  assert.equal((await w.readyCommand('setup.rules')).ok, true);
  assert.equal(w.cmd('rules.start').ok, true);
  const res = await playToEnd(w, 'split-steal', ['U01', 'U02'], () => 'T');
  assert.deepEqual(res.revived, []);
  assert.deepEqual(w.s.eve.log[w.s.eve.log.length - 1].rv, []);
  assert.equal(w.cmd('result.close').ok, true);
  await w.idle(1000);
  assert.deepEqual(w.pub.roster.filter((r) => r.out).map((r) => r.id).sort(), ['U01', 'U02']);
});

test('나눌까 가질까: 탈락 기록을 켜지 않으면 누구나 고를 수 있다(연습·시험용)', async () => {
  const w = await openRoom(33);
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'split-steal' }).ok, true);
  assert.deepEqual(w.s.setup.picked, [], '6명은 많아서 미리 고르지 않는다');
  for (const uid of ['U01', 'U02', 'U03']) assert.equal(w.cmd('setup.toggle', { uid }).ok, true);
  assert.equal(w.cmd('setup.toggle', { uid: 'U04' }).ok, true);
  assert.equal(w.cmd('setup.rules').ok, false, '4명은 안 된다');
  assert.equal(w.cmd('setup.toggle', { uid: 'U04' }).ok, true);
  assert.equal((await w.readyCommand('setup.rules')).ok, true);
  assert.equal(w.cmd('rules.start').ok, true);
  const res = await playToEnd(w, 'split-steal', ['U01', 'U02', 'U03']);
  assert.equal(w.s.eve, null);
  assert.ok(Array.isArray(res.revived));
});

// ───────────────────────── 스코어카드: 부활전이 낀 기록(합성) ─────────────────────────
// 엔진의 recordResult와 같은 모양으로 탈락 기록 재료(card)를 직접 만든다. 이름 하나가 uid 하나다.
//   g(players, ranks, out, rv): ranks는 1위부터 이름(같은 순위는 배열로 묶음), rv가 있으면 부활전 기록 줄
function synth(names) {
  let t = 0, n = 0;
  const log = [], out = {};
  const alive = () => names.filter((x) => !out[x]);
  const b = {
    g(players, ranks, outs = [], rv) {
      t += 60000; n++;
      const row = { k: 'game', n, id: rv ? 'split-steal' : 'heavy13', name: rv ? '나눌까 가질까' : '게임', at: t, players, ranks: ranks.map((x, i) => ({ r: i + 1, ids: [].concat(x) })), out: outs, alive: alive().length };
      if (rv) row.rv = rv;
      log.push(row);
      for (const id of outs) out[id] = { at: t, n, by: 'game' };
      for (const id of rv || []) delete out[id];
      return b;
    },
    out(id) { t += 60000; out[id] = { at: t, n, by: 'host' }; log.push({ k: 'out', uid: id, at: t }); return b; },
    sc() { return computeScorecard({ at: 0, names: Object.fromEntries(names.map((x) => [x, x])), alive: alive(), out: { ...out }, log: log.slice() }); },
  };
  return b;
}

test('스코어카드 + 부활전: 부활한 뒤 같은 라운드에서 다시 손으로 탈락시키면 다시 탈락 표시, 앞 라운드의 탈락은 그대로', () => {
  const b = synth(['가', '나', '다', '라', '마']);
  b.g(['가', '나', '다', '라', '마'], ['가', '나', '다', '라', '마'], ['마']);   // 1라운드: 마가 게임에서 탈락
  b.out('라');                                                                // 1라운드 끝에 라를 손으로 탈락
  b.g(['가', '나', '다'], ['가', '나', '다'], ['다']);                          // 2라운드 메인: 다 탈락
  b.g(['라', '마'], [['라', '마']], [], ['라', '마']);                          // 2라운드 부활전: 라·마 돌아옴
  b.out('마');                                                                // 돌아온 마를 같은 라운드에서 다시 손으로 탈락
  const sc = b.sc();
  assert.deepEqual(sc.rounds[0].manualOut, ['라'], '1라운드에 손으로 탈락시킨 기록은 남는다');
  assert.deepEqual(sc.rounds[1].manualOut, ['마'], '2라운드: 라는 부활해서 빠지고, 다시 탈락시킨 마는 다시 들어간다');
  assert.equal(sc.rounds[1].left, 3, '가·나·라');
});

test('스코어카드 + 부활전: 부활전만 있는 라운드는 나가지 않은 생존자의 생활동 지킴이를 끊지 않는다', () => {
  const b = synth(['가', '나', '다', '라']);
  b.out('다').out('라');                                                      // 첫 게임 전에 손으로 둘을 탈락
  b.g(['다', '라'], [['다', '라']], [], ['다', '라']);                          // 첫 게임이 부활전: 둘 다 돌아옴(메인 칸이 빈 라운드)
  b.g(['가', '나', '다', '라'], ['가', '나', '다', '라'], ['다', '라']);         // 메인: 다·라 탈락
  b.g(['가', '나'], ['가', '나'], ['나']);                                     // 결승: 가 우승
  const sc = b.sc();
  assert.deepEqual(sc.rounds.map((r) => [r.main ? r.main.role : null, r.side.map((g) => g.role)]), [[null, ['revive']], ['main', []], ['final', []]]);
  assert.deepEqual(sc.rounds[0].manualOut, [], '둘 다 부활해서 첫 라운드 손 탈락은 없다');
  const clean = Object.fromEntries(sc.people.map((p) => [p.name, p.clean]));
  assert.deepEqual(clean, { 가: 1, 나: 1, 다: 0, 라: 0 }, '부활전에 나가지 않은 가·나는 메인 한 라운드를 버텼다');
  const a = sc.awards.find((x) => x.key === 'clean');
  assert.deepEqual(a && a.ids.slice().sort(), ['가', '나']);
  assert.ok(a.text.includes('내내'), '셀 수 있는 라운드(메인 한 번)를 모두 버텼다');
  assert.equal(sc.finalNo, 3);
});

test('스코어카드 + 부활전: 결승 뒤 부활전에서 아무도 못 돌아오면 결승의 우승 표시를 그대로 둔다', () => {
  const b = synth(['가', '나', '다']);
  b.g(['가', '나', '다'], ['가', '나', '다'], ['다']);
  b.g(['가', '나'], ['가', '나'], ['나']);                                     // 결승: 가 우승
  b.g(['나', '다'], [], [], []);                                              // 결승 뒤 부활전: 아무도 못 돌아옴(순위 없음)
  const sc = b.sc();
  assert.equal(sc.champ, '가');
  assert.equal(sc.rounds.length, 3, '부활전 칸은 남는다');
  assert.equal(sc.finalNo, 2, '아무것도 바뀌지 않았으니 우승을 정한 결승은 그대로');
  // 누가 돌아왔다면(그리고 손으로 다시 뺐다면) 결승 뒤에 고친 것이라 우승 표시를 붙이지 않는다(전과 같음)
  const b2 = synth(['가', '나', '다']);
  b2.g(['가', '나', '다'], ['가', '나', '다'], ['다']);
  b2.g(['가', '나'], ['가', '나'], ['나']);
  b2.g(['나', '다'], ['나', '다'], [], ['나']);
  b2.out('나');
  assert.equal(b2.sc().finalNo, null);
});

// YS 결정(2026-12-14 18:11 KST, QUESTIONS 56-가): 3명판은 처음 생각하신 안(죄수의 딜레마식). 설정 파일과 게임 기본값이 모두 'first'인지,
// 그 규칙대로 판정·글이 나오는지 본다.
test('나눌까 가질까: 3명판 기본은 YS가 정한 안 — 모두 나누면 3개씩, 혼자 나만 갖기면 그 사람만 10개, 둘 이상 나만 갖기면 모두 탈락', async () => {
  const { CONFIG } = await import('../config.js');
  assert.equal(CONFIG.games['split-steal'].trio, 'first');
  const cfg = CONFIG.games['split-steal'];
  const pids = ['a', 'b', 'c'];
  const r = (x) => ss.outcome(pids, Object.fromEntries(pids.map((id, i) => [id, x[i]])), cfg);
  assert.deepEqual(r('SSS').gets, { a: 3, b: 3, c: 3 });
  assert.deepEqual(r('TSS').gets, { a: 10 });
  assert.deepEqual(r('TTS').gets, {}, '둘이 나만 갖기면 나눈 사람도 못 산다');
  assert.deepEqual(r('TTT').gets, {});
  assert.deepEqual(ss.outcome(pids, { a: 'S', b: 'T', c: 'T' }).gets, {}, '설정 없이도 기본은 first');
  const lines = rulesOf(ss.meta, 3, cfg).join('\n');
  assert.ok(lines.includes('셋 다 갬빗 3개씩') && lines.includes('둘 이상이 나만 갖기면 아무도'), lines);
  // 2명판은 그대로(둘 다 나눔 5개씩, 한 명만 나만 갖기면 10개)
  assert.deepEqual(ss.outcome(['a', 'b'], { a: 'S', b: 'S' }, cfg).gets, { a: 5, b: 5 });
  assert.deepEqual(ss.outcome(['a', 'b'], { a: 'T', b: 'S' }, cfg).gets, { a: 10 });
});
