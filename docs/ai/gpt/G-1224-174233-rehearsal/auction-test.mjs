// node docs/ai/gpt/G-1224-174233-rehearsal/auction-test.mjs
import assert from 'node:assert/strict';
import { auctionPanel, auctionDemo } from './auction.js';
import { guide, auctionAudit } from './stage.js';
import { START, playGame } from './human.js';

const id = 'time-auction';
let checked = 0;
for (const [role, n, budgetMs] of [['main', 6, 180000], ['revival', 3, 120000], ['elim', 3, 300000]]) {
  const config = {role, budgetMs, gbEnabled:false};
  const players = [...'ABCDEF'].slice(0, n);
  const opts = {id, players, config, seed:'test-auction-'+role};
  const game = playGame(opts);
  const pure = playGame({...opts, record:false});
  assert.equal(pure.ms, game.ms);
  assert.deepEqual(pure.res, game.res);
  const samples = auctionDemo(config);
  const frames = guide(id, players, config);
  assert.doesNotMatch(samples+JSON.stringify(frames), /\d+\.\d+초|가장 긴 시간만/);
  assert.match(samples,/B 낙찰/);
  assert.match(samples,/유찰/);
  assert.match(samples,role==='revival'?/12번 뒤/:/19번 뒤/);
  const tokens=[...samples.matchAll(/>표식 (\d+)/g)].map(m=>Number(m[1]));
  assert.equal(tokens.length,3);
  assert.ok(tokens.reduce((a,b)=>a+b,0)<(role==='revival'?12:19));
  assert.equal(auctionAudit({id, config, game:{frames:game.frames.slice(0,-1)}}), '');
  const audit = auctionAudit({id, config, game});
  assert.match(audit,/ta-final/);
  assert.equal((audit.match(/<td class="win">/g) || []).length,game.state.log.filter(e=>e.kind==='win').length);
  for (const [i, {at,view}] of game.frames.entries()) {
    if(view.phase === 'over'){
      assert.equal(at, game.ms);
      assert.deepEqual(view.final.log, game.state.log);
      continue;
    }
    const prior=game.frames[i-1]?.view;
    assert.ok(!prior||prior.round!==view.round||prior.phase!==view.phase);
    assert.equal(view.final,null);
    assert.equal(view.startAt,null);
    assert.ok(view.hist.every(e=>!('top' in e)&&!('bids' in e)));
    const {html, line}=auctionPanel(view,START+at);
    assert.doesNotMatch(html+line,/\d+\.\d+초|가장 긴 시간|NaN|undefined/);
    if(view.phase==='run')assert.doesNotMatch(html+line,/data-until|data-since|\d+초/);
    if(view.phase==='gap'&&view.hist.at(-1)?.kind==='win'&&!view.playoff) {
      assert.ok(line.includes(view.hist.at(-1).winner+' 낙찰'));
    }
    checked++;
  }
}
// 이전 버전의 공개 이력이 들어와도 최고 시간은 렌더링하지 않는다.
for (const [kind,winner,status] of [['win','A','A 낙찰'],['tie',null,'유찰'],['none',null,'참여자 없음']]) {
  const v={round:2,rounds:19,phase:'gap',players:[{id:'A',name:'A',tokens:1}],until:6000,
    hist:[{kind,round:1,top:1435,winner}]};
  const {html,line}=auctionPanel(v,0);
  assert.ok(html.includes(status));
  assert.doesNotMatch(html+line,/1435|143\.5|NaN|undefined/);
  assert.ok(!!line);
}
assert.equal(auctionAudit({id:'other'}),'');
console.log('시간 경매 공개 범위 · 3개 역할, 진행 중 '+checked+'개 장면, 낙찰·유찰·불참 및 종료 표 통과');
