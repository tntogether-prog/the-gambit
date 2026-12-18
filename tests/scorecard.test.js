// 오늘의 스코어카드 계산 시험(core/scorecard.js). 엔진 없이 탈락 기록(s.eve)과 같은 모양의 기록을 만들어 넣는다.
// - 라운드 짐작: 살아 있는 사람 전원이 한 게임 = 메인 매치, 일부 3명 이상 = 감옥동, 2명 = 데스매치, 둘 남아 둘이 한 게임 = 결승
// - 최종 순위: 살아 있는 사람이 1위, 늦게 떨어진 사람이 위, 같은 게임에서 함께 떨어지면 같은 순위
// - 특별상: 기록이 가장 큰 사람, 동점이면 함께, 모두 같거나 0이면 내지 않음
// - 손으로 고친 탈락·되살리기, 예전 기록(alive 없음), 내보낸 사람, 아직 우승자가 없을 때

import test from 'node:test';
import assert from 'node:assert/strict';
import { cardOf, computeScorecard, cardKey, soleWinner } from '../core/scorecard.js';
import { scorecardHtml } from '../ui/scorecard-view.js';
import { World } from './helpers/world.js';
import { BOTS } from '../core/bots.js';

/**
 * 기록 만들기. 엔진의 recordResult와 같은 모양으로 log를 쌓는다.
 *   b.game(id, name, rows, out): rows = [[이름, 순위(null = 순위 없음), 꼬리표]], out = 탈락자 이름들
 *   b.out(이름) / b.in(이름): 공용 화면에서 손으로 탈락 처리 / 되살리기
 *   b.kick(이름): 명단에서 내보냄(살아 있는 사람에서 빠지지만 탈락 기록에는 없다)
 *   b.eve(): s.eve, b.roster(): s.roster, b.alive(): aliveIds()
 * withAlive가 false면 게임 기록에 alive를 남기지 않는다(12.12-8 전 기록).
 */
function builder(names, { withAlive = true } = {}) {
  const ID = Object.fromEntries(names.map((n, i) => [n, 'u' + i]));
  const T0 = Date.parse('2026-12-12T19:00:00+09:00');
  let t = T0, n = 0;
  const log = [], out = {}, gone = new Set();
  const aliveIds = () => names.map((nm) => ID[nm]).filter((id) => !out[id] && !gone.has(id));
  const b = {
    ID,
    game(id, name, rows, outs = []) {
      t += 10 * 60000; n++;
      const row = {
        k: 'game', n, id, name, at: t,
        players: rows.map((r) => ID[r[0]]),
        ranks: rows.map(([who, r, l]) => ({ r, ids: [ID[who]], name: who, ...(l ? { l } : {}) })),
        out: outs.map((w) => ID[w]),
      };
      if (withAlive) row.alive = aliveIds().length;
      log.push(row);
      for (const id of row.out) if (!out[id]) out[id] = { n, at: t, by: 'game' };
      return b;
    },
    out(who) { t += 60000; out[ID[who]] = { n, at: t, by: 'host' }; log.push({ k: 'out', uid: ID[who], n, at: t }); return b; },
    in(who) { t += 60000; delete out[ID[who]]; log.push({ k: 'in', uid: ID[who], n, at: t }); return b; },
    kick(who) { gone.add(ID[who]); return b; },
    eve: () => ({ at: T0, games: n, out: { ...out }, log: log.slice() }),
    roster: () => Object.fromEntries(names.filter((nm) => !gone.has(ID[nm])).map((nm) => [ID[nm], { name: nm }])),
    alive: aliveIds,
    card() { return cardOf(b.eve(), b.roster(), b.alive()); },
    sc() { return computeScorecard(b.card()); },
  };
  return b;
}

// 시안에 쓴 10명 저녁(게임 12개). 1~5라운드와 결승.
const TEN = ['서연', '도윤', '지훈', '하늘', '수아', '예준', '민수', '지우', '현우', '채원'];
function sampleEvening(opts) {
  const b = builder(TEN, opts);
  const pass = (list) => list.map((nm, i) => [nm, i + 1, `${i + 1}번째 통과`]);
  const fail = (list) => list.map((nm) => [nm, null, '미통과']);
  b.game('square-count', '네모 세기', [...pass(['서연', '도윤', '지훈', '하늘', '수아']), ...fail(['예준', '민수', '지우', '현우', '채원'])]);
  b.game('time-auction', '시간 경매', [['예준', 1], ['민수', 2], ['지우', 3], ['현우', 4], ['채원', 5]], ['채원']);
  b.game('square-count', '네모 세기', [...pass(['지훈', '서연', '예준', '도윤', '민수']), ...fail(['하늘', '수아', '지우', '현우'])]);
  b.game('black-white', '흑과 백', [['하늘', 1], ['수아', 2]], ['수아']);
  b.game('indian-poker', '인디언 포커', [['지우', 1], ['현우', 2]], ['현우']);
  b.game('square-count', '네모 세기', [...pass(['서연', '하늘', '도윤', '지훈']), ...fail(['예준', '민수', '지우'])]);
  b.game('wall-baduk', '벽바둑', [['예준', 1], ['민수', 2], ['지우', 3]], ['지우']);
  b.game('time-auction', '시간 경매', [['도윤', 1], ['하늘', 2], ['서연', 3], ['예준', 4], ['지훈', 5], ['민수', 6]], ['민수']);
  b.game('laser-janggi', '레이저 장기', [['예준', 1], ['지훈', 2]], ['지훈']);
  b.game('piggy-bank', '돼지 저금통', [['서연', 1], ['하늘', 2], ['도윤', 3], ['예준', 4]], ['예준']);
  b.game('monorail', '모노레일', [['하늘', 1], ['도윤', 2]], ['도윤']);
  b.game('point-omok', '포인트 오목', [['서연', 1], ['하늘', 2]], ['하늘']);
  return b;
}

const shape = (sc) => sc.rounds.map((r) => ({
  no: r.no, final: r.final, alive: r.alive, left: r.left,
  main: r.main ? `${r.main.role}:${r.main.name}` : null,
  side: r.side.map((g) => `${g.role}:${g.name}`),
}));
const award = (sc, key) => { const a = sc.awards.find((x) => x.key === key); return a ? { names: a.ids.map(sc.nameOf), text: a.text } : null; };

test('스코어카드: 10명 저녁을 라운드 다섯 개와 결승으로 나누고, 게임마다 메인 매치·감옥동·데스매치·결승을 붙인다', () => {
  const sc = sampleEvening().sc();
  assert.deepEqual(shape(sc), [
    { no: 1, final: false, alive: 10, left: 9, main: 'main:네모 세기', side: ['prison:시간 경매'] },
    { no: 2, final: false, alive: 9, left: 7, main: 'main:네모 세기', side: ['death:흑과 백', 'death:인디언 포커'] },
    { no: 3, final: false, alive: 7, left: 6, main: 'main:네모 세기', side: ['prison:벽바둑'] },
    { no: 4, final: false, alive: 6, left: 4, main: 'main:시간 경매', side: ['death:레이저 장기'] },
    { no: 5, final: false, alive: 4, left: 2, main: 'main:돼지 저금통', side: ['death:모노레일'] },
    { no: 6, final: true, alive: 2, left: 1, main: 'final:포인트 오목', side: [] },
  ]);
  assert.equal(sc.games, 12);
  assert.equal(sc.minutes, 120, '탈락 기록을 켠 때부터 마지막 게임까지(게임마다 10분)');
  assert.equal(sc.nameOf(sc.champ), '서연');
});

test('스코어카드: 최종 순위는 살아 있는 사람이 1위이고, 늦게 떨어진 사람일수록 위다', () => {
  const sc = sampleEvening().sc();
  const order = sc.people.map((p) => `${p.place}${p.name}`);
  assert.deepEqual(order, ['1서연', '2하늘', '3도윤', '4예준', '5지훈', '6민수', '7지우', '8현우', '9수아', '10채원']);
});

test('스코어카드: 특별상 열한 개가 기록대로 나간다', () => {
  const sc = sampleEvening().sc();
  assert.deepEqual(sc.awards.map((a) => a.key), ['champ', 'second', 'wins', 'seconds', 'podium', 'clean', 'sideLive', 'duelWins', 'close', 'played', 'comeback']);
  assert.deepEqual(award(sc, 'champ'), { names: ['서연'], text: '최종 1위' });
  assert.deepEqual(award(sc, 'second'), { names: ['하늘'], text: '최종 2위' });
  assert.deepEqual(award(sc, 'wins'), { names: ['서연'], text: '1위 4번' });
  assert.deepEqual(award(sc, 'seconds'), { names: ['하늘'], text: '2위 3번' });
  assert.deepEqual(award(sc, 'podium'), { names: ['서연'], text: '5번 입상' });
  assert.deepEqual(award(sc, 'clean'), { names: ['서연'], text: '5라운드 내내 한 번도 안 감' });
  assert.deepEqual(award(sc, 'sideLive'), { names: ['예준'], text: '3번 살아 돌아옴' });
  assert.deepEqual(award(sc, 'duelWins'), { names: ['하늘'], text: '1:1 2승' });
  assert.deepEqual(award(sc, 'close'), { names: ['지훈', '민수'], text: '2번 턱걸이' }, '동점이면 함께 받는다');
  assert.deepEqual(award(sc, 'played'), { names: ['하늘', '예준'], text: '8게임 출전' });
  assert.deepEqual(award(sc, 'comeback'), { names: ['하늘'], text: '2라운드에 다녀와서 최종 2위' });
});

test('스코어카드: 예전 기록(게임마다 살아 있는 사람 수가 없음)도 처음부터 따라가며 같은 라운드로 나눈다', () => {
  const a = sampleEvening().sc();
  const b = sampleEvening({ withAlive: false }).sc();
  assert.deepEqual(shape(b), shape(a));
  assert.deepEqual(b.awards, a.awards);
});

test('스코어카드: 같은 게임에서 함께 떨어진 사람은 같은 순위이고, 그 다음 순위는 그 인원만큼 건너뛴다', () => {
  const b = builder(['가', '나', '다', '라', '마']);
  b.game('russian-roulette', '러시안 룰렛', [['가', 1], ['나', 2], ['다', 3], ['라', 4], ['마', 5]], ['라', '마']);
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['다', 3]], ['다']);
  const sc = b.sc();
  assert.deepEqual(sc.people.map((p) => `${p.place}${p.name}`), ['1가', '1나', '3다', '4라', '4마']);
  assert.equal(sc.champ, null, '두 명이 살아 있으면 우승자가 없다');
  assert.equal(award(sc, 'champ'), null);
  assert.equal(award(sc, 'second'), null, '우승자가 없으면 준우승도 없다');
  assert.equal(award(sc, 'comeback'), null, '감옥동·데스매치에 간 사람이 없으면 역전의 명수도 없다');
  assert.equal(sc.rounds.length, 2);
  assert.equal(sc.rounds[1].main.role, 'main', '살아 있는 세 명이 모두 한 게임은 메인 매치(새 라운드)');
});

test('스코어카드: 모두 같은 기록이면 그 상은 내지 않는다(1:1 한 판이면 철인이 없다)', () => {
  const b = builder(['가', '나']);
  b.game('black-white', '흑과 백', [['가', 1], ['나', 2]], ['나']);
  const sc = b.sc();
  assert.equal(sc.rounds.length, 1);
  assert.equal(sc.rounds[0].final, true);
  assert.equal(award(sc, 'played'), null);
  assert.deepEqual(award(sc, 'champ'), { names: ['가'], text: '최종 1위' });
  assert.deepEqual(award(sc, 'duelWins'), { names: ['가'], text: '1:1 1승' });
  assert.equal(award(sc, 'seconds'), null, '1:1의 2위는 은메달로 세지 않는다');
});

test('스코어카드: 손으로 탈락시킨 사람은 그 시각으로 줄 서고, 되살린 사람은 마지막 탈락만 센다', () => {
  const b = builder(['가', '나', '다', '라']);
  b.game('square-count', '네모 세기', [['가', 1], ['나', 2], ['다', null], ['라', null]]);
  b.game('black-white', '흑과 백', [['다', 1], ['라', 2]], ['라']);
  b.in('라');                    // 되살림
  b.out('다');                   // 손으로 탈락(예: 집에 감)
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['라', 3]], ['라']);
  const sc = b.sc();
  assert.deepEqual(sc.people.map((p) => `${p.place}${p.name}`), ['1가', '1나', '3라', '4다'], '라는 두 번째 탈락이 마지막이라 다보다 위');
  assert.deepEqual(sc.rounds.map((r) => ({ main: r.main && r.main.name, side: r.side.map((g) => g.name), manual: r.manual.map((m) => `${m.k}:${sc.nameOf(m.uid)}`) })), [
    { main: '네모 세기', side: ['흑과 백'], manual: ['in:라', 'out:다'] },
    { main: '무거운 13', side: [], manual: [] },
  ]);
});

test('스코어카드: 첫 게임 전에 손으로 탈락시킨 것은 첫 라운드에 붙고, 첫 라운드 인원은 첫 게임 때 살아 있던 수다', () => {
  const b = builder(['가', '나', '다', '라']);
  b.out('라');
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['다', 3]], ['다']);
  const sc = b.sc();
  assert.equal(sc.rounds.length, 1);
  assert.equal(sc.rounds[0].alive, 3);
  assert.equal(sc.rounds[0].main.role, 'main');
  assert.deepEqual(sc.rounds[0].manual, [{ k: 'out', uid: b.ID['라'] }]);
});

test('스코어카드: 명단에서 내보낸 사람이 있어도 게임 기록의 인원으로 메인 매치를 알아보고, 이름은 순위표에서 찾는다', () => {
  const b = builder(['가', '나', '다', '라', '마']);
  b.game('square-count', '네모 세기', [['가', 1], ['나', 2], ['다', 3], ['라', null], ['마', null]]);
  b.kick('마');                  // 게임 사이에 집에 가서 명단에서 내보냄(탈락 기록에는 없음)
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['다', 3], ['라', 4]], ['라']);
  const card = b.card();
  assert.equal(card.names[b.ID['마']], '마', '명단에 없는 사람의 이름은 순위표에서');
  const sc = computeScorecard(card);
  assert.equal(sc.rounds.length, 2, '살아 있는 네 명이 모두 한 게임이라 메인 매치(새 라운드)');
  assert.equal(sc.rounds[1].main.name, '무거운 13');
  const ma = sc.people.find((p) => p.name === '마');
  assert.equal(ma.place, null, '내보낸 사람은 순위가 없다');
  assert.equal(sc.people[sc.people.length - 1].name, '마', '순위가 없는 사람은 맨 뒤');
});

test('스코어카드: 폰에 보낼 재료에는 꼬리표(점수 글)와 순위표의 이름을 빼고 필요한 것만 담는다', () => {
  const b = sampleEvening();
  const card = b.card();
  assert.deepEqual(Object.keys(card).sort(), ['alive', 'at', 'log', 'names', 'out']);
  assert.equal(Object.keys(card.names).length, 10);
  const g = card.log[0];
  assert.deepEqual(Object.keys(g).sort(), ['alive', 'at', 'id', 'k', 'n', 'name', 'out', 'players', 'ranks']);
  assert.deepEqual(Object.keys(g.ranks[0]).sort(), ['ids', 'r']);
  assert.deepEqual(card.alive, [b.ID['서연']]);
  assert.deepEqual(Object.keys(card.out[b.ID['하늘']]).sort(), ['at', 'by', 'n'], '같은 순위로 묶을지 가르려고 몇 번째 게임 뒤인지와 누가 탈락시켰는지를 함께 보낸다(C3)');
  assert.ok(JSON.stringify(card).length < 4000, '10명 12게임이 4KB 안쪽');
});

test('스코어카드: 메인 매치 없이 일부만 한 게임으로 시작해도 라운드를 연다', () => {
  const b = builder(['가', '나', '다', '라']);
  b.game('black-white', '흑과 백', [['가', 1], ['나', 2]], ['나']);
  const sc = b.sc();
  assert.equal(sc.rounds.length, 1);
  assert.equal(sc.rounds[0].main, null);
  assert.equal(sc.rounds[0].side[0].role, 'death');
});

// ----- 2026-12-13 ChatGPT 검수(C1~C5)로 고친 것 -----

test('스코어카드(C1): 열쇠는 저녁 시작 시각과 기록 줄 수라, 되살렸다가 게임 없이 다시 탈락시키거나 새 저녁이면 바뀐다', () => {
  const b = builder(['가', '나']);
  b.game('black-white', '흑과 백', [['가', 1], ['나', 2]], ['나']);
  const k1 = cardKey(b.card());
  b.in('나');
  b.out('나');                   // 게임을 더 하지 않고 다시 한 명만 남김: 게임 수는 같다
  const k2 = cardKey(b.card());
  assert.notEqual(k2, k1, '게임 수가 같아도 열쇠가 바뀌어 다시 저절로 뜬다');
  const other = builder(['가', '나']);
  other.game('black-white', '흑과 백', [['가', 1], ['나', 2]], ['나']);
  const card = other.card();
  assert.notEqual(cardKey({ ...card, at: card.at + 1 }), cardKey(card), '새 저녁(시작 시각이 다름)은 같은 게임 수라도 다른 열쇠');
  assert.equal(cardKey(null), null);
});

test('스코어카드(C2): 게임 사이나 마지막 게임 뒤에 명단에서 내보낸 사람은 라운드의 남은 사람 수에 반영된다', () => {
  const b = builder(['가', '나', '다', '라']);
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['다', 3], ['라', 4]]);   // 4명 모두, 탈락 없음
  b.kick('라');                   // 게임 사이에 내보냄
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['다', 3]]);
  b.kick('다');                   // 마지막 게임 뒤에 내보냄
  const sc = b.sc();
  assert.deepEqual(sc.rounds.map((r) => [r.alive, r.left]), [[4, 3], [3, 2]], '앞 라운드는 다음 게임의 인원으로, 마지막 라운드는 지금 살아 있는 수로');
});

test('스코어카드(C3): 시각이 같아도 게임 탈락과 손 탈락은 같은 순위로 묶지 않는다(같은 게임에서 함께 떨어진 사람만 묶음)', () => {
  const b = builder(['가', '나', '다']);
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['다', 3]], ['다']);
  const card = b.card();
  // 같은 밀리초에 나를 손으로 탈락시킨 기록을 만든다(드물지만 검수에서 짚은 경우)
  const at = card.out[b.ID['다']].at;
  card.out[b.ID['나']] = { at, n: 1, by: 'host' };
  card.alive = [b.ID['가']];
  card.log.push({ k: 'out', uid: b.ID['나'], at });
  const sc = computeScorecard(card);
  assert.deepEqual(sc.people.map((p) => `${p.place}${p.name}`), ['1가', '2나', '3다'], '손 탈락이 더 늦은 것으로 본다');
  // 예전 재료(by 없음)는 전처럼 시각으로 묶는다
  const old = JSON.parse(JSON.stringify(card));
  for (const o of Object.values(old.out)) { delete o.by; delete o.n; }
  assert.deepEqual(computeScorecard(old).people.map((p) => `${p.place}${p.name}`), ['1가', '2나', '2다']);
  // 같은 게임에서 함께 떨어진 사람은 지금도 같은 순위
  const r = builder(['가', '나', '다', '라', '마', '바']);
  r.game('russian-roulette', '러시안 룰렛', [['가', 1], ['나', 1], ['다', 1], ['라', 1], ['마', 5], ['바', 5]], ['마', '바']);
  assert.deepEqual(r.sc().people.slice(4).map((p) => `${p.place}${p.name}`), ['5마', '5바']);
});

test('스코어카드(C4): 1:1에서 공동 1위(무승부)는 결투왕 승리로 세지 않고, 단독 1위만 이긴 사람이다', () => {
  const b = builder(['가', '나', '다']);
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['다', 3]], ['다']);
  const card = b.card();
  card.log.push({ k: 'game', n: 2, id: 'point-omok', name: '포인트 오목', at: card.log[0].at + 60000, players: [b.ID['가'], b.ID['나']], ranks: [{ r: 1, ids: [b.ID['가'], b.ID['나']] }], out: [], alive: 2 });
  const sc = computeScorecard(card);
  const fin = sc.rounds[sc.rounds.length - 1];
  assert.equal(fin.final, true);
  assert.equal(soleWinner(fin.main), null, '공동 1위는 단독 승자가 없다');
  assert.equal(sc.people.find((p) => p.name === '가').duelWins, 0);
  assert.equal(sc.people.find((p) => p.name === '나').duelWins, 0);
  assert.equal(sc.champ, null, '둘 다 살아 있으면 우승자도 없다');
  assert.equal(soleWinner({ ranks: [{ r: 1, ids: ['a'] }, { r: 2, ids: ['b'] }] }), 'a');
  assert.equal(soleWinner({ ranks: [{ r: null, ids: ['a'] }] }), null, '1위 줄이 없으면 없음');
});

test('스코어카드(C5): 라운드 안에서 손으로 탈락시킨 사람은 그 라운드의 manualOut에 들어가고 생활동 지킴이가 그 라운드를 세지 않는다', () => {
  const b = builder(['가', '나', '다', '라']);
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['다', 3], ['라', 4]]);   // 탈락 없음
  b.out('다');                   // 같은 라운드 끝에 손으로 탈락
  b.out('라');
  b.in('라');                    // 같은 라운드 안에서 되살림 → manualOut에 없음
  b.game('heavy13', '무거운 13', [['가', 1], ['나', 2], ['라', 3]], ['라']);
  const sc = b.sc();
  assert.deepEqual(sc.rounds[0].manualOut, [b.ID['다']]);
  assert.deepEqual(sc.rounds[1].manualOut, []);
  assert.equal(sc.people.find((p) => p.name === '다').clean, 0, '첫 라운드에서 떨어졌으니 버틴 라운드는 0');
  assert.equal(sc.people.find((p) => p.name === '가').clean, 2);
});

// ----- 엔진과 함께: 우승자가 정해져 대기실로 돌아오면 폰에도 스코어카드 재료가 간다 -----
async function playGame(w, id, uids) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id }).ok, true);
  w.cmd('setup.none');
  for (const uid of uids) assert.equal(w.cmd('setup.toggle', { uid }).ok, true);
  assert.equal((await w.readyCommand('setup.rules')).ok, true);
  assert.equal(w.cmd('rules.start').ok, true);
  const began = w.sim.now;
  while (w.s.phase === 'play') {
    assert.ok(w.sim.now - began < 3 * 3600e3, `${id}: 가상 시간 안에 끝나지 않았습니다`);
    await w.sim.advance(150 + w.rng.int(600));
    for (const uid of uids) {
      const s = w.phone(uid).session;
      if (!s.pub || !s.pub.game || s.pub.game.id !== id || s.pub.phase !== 'play' || w.rng.next() < 0.4) continue;
      const action = BOTS[id](s.pub.game.view, s.priv && s.priv.view, uid, w.rng, w.phone(uid).conn.serverNow());
      if (action) s.sendGame(action);
    }
  }
  await w.idle(5000);
  assert.equal(w.s.phase, 'result');
  return w.s.result.res;
}

test('스코어카드(C6): 저녁 도중에는 살아 있는 사람을 "생존"으로 쓰고, 최종 순위로 주는 역전의 명수는 내지 않는다', () => {
  // 4명: 메인 매치에서 D 탈락, 데스매치에서 B가 살아 돌아옴, C 탈락 → A·B가 살아 있음(아직 우승자 없음)
  const b = builder(['A', 'B', 'C', 'D']);
  b.game('heavy13', '무거운 13', [['A', 1], ['B', 2], ['C', 3], ['D', 4]], ['D']);
  b.game('black-white', '흑과 백', [['B', 1], ['C', 2]], ['C']);
  const mid = b.sc();
  assert.equal(mid.champ, null);
  const live = Object.fromEntries(mid.people.map((s) => [s.name, s.live]));
  assert.deepEqual(live, { A: true, B: true, C: false, D: false });
  assert.equal(award(mid, 'comeback'), null, '저녁 도중에는 역전의 명수를 내지 않습니다');
  const html = scorecardHtml(mid, b.card(), { page: 2 });
  assert.equal((html.match(/class="live">생존</g) || []).length, 2);
  // 결승까지 끝나면 생존 표시는 사라지고 역전의 명수가 나온다(B가 데스매치에 다녀와서 우승)
  b.game('point-omok', '포인트 오목', [['B', 1], ['A', 2]], ['A']);
  const end = b.sc();
  assert.equal(end.champ, b.ID.B);
  assert.ok(end.people.every((s) => !s.live));
  assert.deepEqual(award(end, 'comeback').names, ['B']);
});

// ----- ChatGPT 화면 검수(G-1213-195921-2)의 S1·S2: 그리기(ui/scorecard-view.js) -----

test('스코어카드 화면(S1): 라운드가 많아 두 줄로 나눌 때, 라운드가 적은 아래 줄은 그 수만큼만 열을 만들고 너비를 줄인다', () => {
  // 12명이 메인 매치마다 한 명씩 떨어져 10라운드 뒤 둘이 결승 = 11칸(위 6 + 아래 5)
  const names = Array.from({ length: 12 }, (_, i) => `p${i}`);
  const b = builder(names);
  for (let k = 0; k < 10; k++) {
    const live = names.slice(0, 12 - k);
    b.game('heavy13', '무거운 13', live.map((nm, i) => [nm, i + 1]), [live[live.length - 1]]);
  }
  b.game('black-white', '흑과 백', [['p0', 1], ['p1', 2]], ['p1']);
  const sc = b.sc();
  assert.equal(sc.rounds.length, 11);
  assert.equal(sc.rounds.at(-1).final, true);
  const html = scorecardHtml(sc, b.card(), { page: 0 });
  const grids = [...html.matchAll(/class="sc-grid[^"]*" style="--cols:(\d+);--fill:([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(grids, [[6, 1], [5, 5 / 6]]);
  // 아래 줄: 머리 칸(라운드 5개, 그 가운데 마지막이 결승) 다음 바로 "메인 매치" 행 이름이 온다(전에는 열이 6개라 행 이름이 윗줄로 밀림)
  const second = html.slice(html.lastIndexOf('class="sc-grid'));
  const heads = second.slice(0, second.indexOf('rh main')).match(/class="ch( fin)?"/g) || [];
  assert.equal(heads.length, 5);
});

test('스코어카드 화면(S2): 결승을 이긴 사람을 손으로 탈락시키면 결승 칸에 트로피·우승 대신 "승리"와 손으로 고친 것이 나온다', () => {
  // 둘이 결승: B가 1위, A가 2위인데 게임이 탈락을 붙이지 않음 → 공용 화면에서 B를 손으로 탈락 → 우승자는 A
  const b = builder(['A', 'B']);
  b.game('hit-stay', '힛스테이', [['B', 1], ['A', 2]], []);
  b.out('B');
  const sc = b.sc();
  assert.equal(sc.champ, b.ID.A);
  const host = scorecardHtml(sc, b.card(), { page: 0 });
  const fin = host.slice(host.indexOf('class="sc-final"'));
  const cell = fin.slice(0, fin.indexOf('</div>'));
  assert.ok(!cell.includes('🏆'), '우승자가 아닌 결승 1위에게 트로피를 붙이면 안 됩니다');
  assert.ok(cell.includes('B 승리'));
  assert.ok(cell.includes('직접 탈락 B'), '결승 칸에도 손으로 고친 것이 보여야 합니다');
  const phone = scorecardHtml(sc, b.card(), { phone: true, page: 0, me: b.ID.A });
  const card = phone.slice(phone.indexOf('sc-rcard final'));
  assert.ok(!card.slice(0, card.indexOf('직접')).includes('🏆'));
});

// ----- ChatGPT 재검수 2차(G-1213-203556-2)의 C1a·C4a·C5a -----

test('스코어카드(C1a): 혼자 남은 사람이 바뀌면(명단 들고 나기로) 시각과 기록 줄 수가 같아도 열쇠가 바뀐다', () => {
  // A·B가 흑과 백 → A 혼자 남아 카드를 닫음 → C가 들어오고 A를 내보내 C 혼자 남음(들고 나기는 탈락 기록에 없다)
  const b = builder(['A', 'B', 'C']);
  b.kick('C');                                   // C는 아직 안 들어온 것으로
  b.game('black-white', '흑과 백', [['A', 1], ['B', 2]], ['B']);
  const k1 = cardKey(b.card());
  const later = { ...b.card(), alive: [b.ID.C] }; // 기록은 그대로, 살아 있는 사람만 C
  assert.equal(later.log.length, b.card().log.length);
  assert.notEqual(cardKey(later), k1, '혼자 남은 사람이 바뀌면 다시 저절로 떠야 합니다');
  assert.equal(cardKey(b.card()), k1, '같은 우승자를 다시 그릴 때는 열쇠가 그대로(닫은 화면이 다시 뜨지 않음)');
});

test('스코어카드 화면(C4a·C5a): 결승 뒤 되살려 다른 사람이 우승하면 결승 칸은 우승·준우승이 아니라 경기 결과, 손 탈락은 탈락 표시', () => {
  // A가 결승(흑과 백)에서 B를 이김 → B 되살림 → A 손 탈락 → 최종 우승은 B
  const b = builder(['A', 'B']);
  b.game('black-white', '흑과 백', [['A', 1], ['B', 2]], ['B']);
  b.in('B');
  b.out('A');
  const sc = b.sc();
  assert.equal(sc.champ, b.ID.B);
  const html = scorecardHtml(sc, b.card(), { page: 2 });
  const row = (who) => (html.match(new RegExp(`<td class="who">${who}</td>(.*?)</tr>`)) || [])[1] || '';
  assert.ok(row('B'), 'B의 줄이 있어야 합니다');
  assert.ok(!row('B').includes('준우승'), '최종 우승자의 결승 칸에 준우승을 쓰면 안 됩니다(C4a)');
  assert.ok(row('A').includes('탈락'), '결승 라운드에서 손으로 탈락시킨 사람은 탈락 표시(C5a)');
  // 결승이 우승을 정한 보통의 경우는 그대로: 이긴 사람 우승, 진 사람 준우승
  const n = builder(['A', 'B']);
  n.game('black-white', '흑과 백', [['A', 1], ['B', 2]], ['B']);
  const h2 = scorecardHtml(n.sc(), n.card(), { page: 2 });
  const row2 = (who) => (h2.match(new RegExp(`<td class="who">${who}</td>(.*?)</tr>`)) || [])[1] || '';
  assert.ok(row2('A').includes('우승') && !row2('A').includes('준우승'));
  assert.ok(row2('B').includes('준우승'));
});

// ----- ChatGPT 재검수 3차(G-1213-222929-2)의 C4b -----

test('스코어카드 화면(C4b): 같은 사람이 결승을 두 번 이기면(되살린 뒤 다시 결승) 우승은 마지막 결승에만, 준우승은 최종 2위에게만', () => {
  // A·B·C 메인에서 C 탈락 → 결승 A가 B를 이김(B 탈락) → C 되살림 → 다시 결승 A가 C를 이김(C 탈락). 최종 A 1위, C 2위, B 3위.
  const b = builder(['A', 'B', 'C']);
  b.game('hit-stay', '힛스테이', [['A', 1], ['B', 2], ['C', 3]], ['C']);
  b.game('black-white', '흑과 백', [['A', 1], ['B', 2]], ['B']);
  b.in('C');
  b.game('black-white', '흑과 백', [['A', 1], ['C', 2]], ['C']);
  const sc = b.sc();
  assert.equal(sc.champ, b.ID.A);
  assert.deepEqual([sc.place[b.ID.A], sc.place[b.ID.C], sc.place[b.ID.B]], [1, 2, 3], '순위 계산은 그대로');
  assert.deepEqual(sc.rounds.map((r) => r.final), [false, true, true]);
  assert.equal(sc.finalNo, 3, '우승을 정한 결승은 마지막 라운드');
  const count = (str, sub) => str.split(sub).length - 1;
  const host = scorecardHtml(sc, b.card(), { page: 0 });
  assert.equal(count(host, 'class="trophy"'), 1, '공용 1쪽 트로피는 하나');
  assert.ok(host.includes('A 승리'), '첫 결승은 경기 결과만');
  const phone = scorecardHtml(sc, b.card(), { phone: true, page: 0, me: b.ID.A });
  assert.equal(count(phone, '<span class="lb">우승</span>'), 1, '폰 1쪽 우승 줄은 하나');
  const table = scorecardHtml(sc, b.card(), { page: 2 });
  const row = (who) => (table.match(new RegExp(`<td class="who">${who}</td>(.*?)</tr>`)) || [])[1] || '';
  assert.equal(count(row('A'), '>우승<'), 1, 'A의 우승 칸은 하나');
  assert.ok(!row('B').includes('준우승'), '첫 결승에서 진 최종 3위는 준우승이 아니다');
  assert.ok(row('C').includes('준우승'), '마지막 결승에서 진 최종 2위가 준우승');
});

test('스코어카드(엔진): 한 명이 남아 대기실로 돌아오면 공용 화면과 폰에 재료가 가고, 되살리면 사라진다', async () => {
  const w = new World({ seed: 48 });
  await w.openRoom();
  for (const nm of ['민수', '지은', '서준']) await w.addPhone(nm);
  await w.idle(3000);
  assert.equal((await w.readyCommand('eve.start')).ok, true);
  assert.equal(w.cmd('eve.out', { uid: 'U03' }).ok, true);     // 한 명은 손으로 탈락(집에 감)
  await w.idle(1000);
  assert.equal(w.pub.eve.card, undefined, '살아 있는 사람이 둘이면 아직 없다');
  const res = await playGame(w, 'black-white', ['U01', 'U02']);
  const row = w.s.eve.log.find((e) => e.k === 'game');
  assert.equal(row.alive, 2, '게임 기록에 그때 살아 있던 사람 수가 남는다');
  assert.equal(w.pub.eve.card, undefined, '결과 화면에서는 아직 보내지 않는다(결과를 먼저 본다)');
  assert.equal(w.cmd('result.close').ok, true);
  await w.idle(2000);
  const card = w.pub.eve.card;
  assert.ok(card, '대기실로 돌아오면 보낸다');
  const phoneCard = w.phone('U01').session.pub.eve.card;
  assert.deepEqual(phoneCard, card, '폰도 같은 재료를 받는다');
  const sc = computeScorecard(phoneCard);
  const winner = res.rankings.find((r) => r.rank === 1).ids[0];
  assert.equal(sc.champ, winner);
  assert.equal(sc.rounds.length, 1);
  assert.equal(sc.rounds[0].main.role, 'final', '둘이 남아 둘이 한 게임은 결승');
  assert.deepEqual(sc.people.map((p) => p.place), [1, 2, 3], '손으로 먼저 탈락한 사람이 3위');
  assert.equal(w.cmd('eve.in', { uid: res.eliminated[0] }).ok, true);   // 되살리면 다시 둘이 살아 있다
  await w.idle(1000);
  assert.equal(w.pub.eve.card, undefined, '되살려서 둘이 되면 다시 없다');
  assert.deepEqual(w.log, [], '엔진 오류 기록');
  assert.deepEqual(w.mismatches(), []);
});
