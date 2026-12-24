// node docs/ai/gpt/G-1224-174233-rehearsal/auction-test.mjs
import assert from 'node:assert/strict';
import { auctionPanel, auctionClosing } from './auction.js';
import { guide, auctionAudit, tick } from './stage.js';
import { START, playGame } from './human.js';
import { rulesHtml } from '../../../../games/time-auction.view.js';

const id = 'time-auction';
const plain = html => html.replace(/<[^>]*>/g,'');
const seconds = value => (value/10).toFixed(1)+'초';
let checked = 0;
for (const [role, n, budgetMs] of [['main', 6, 180000], ['revival', 3, 120000], ['elim', 3, 300000]]) {
  const config = {role, budgetMs, gbEnabled:false};
  const players = [...'ABCDEF'].slice(0, n);
  const opts = {id, players, config, seed:'test-auction-'+role};
  const game = playGame(opts);
  const pure = playGame({...opts, record:false});
  assert.equal(pure.ms, game.ms);
  assert.deepEqual(pure.res, game.res);
  const demo = rulesHtml(n, config);
  const samples = plain(demo);
  const end = demo.split('ta-demo-end')[1]?.split('</ul>')[0] || '';
  const tokens = [...end.matchAll(/표식 <b>(\d+)<\/b>/g)].map(m=>Number(m[1]));
  assert.equal(tokens.length,3);
  assert.ok(tokens.reduce((a,b)=>a+b,0)<(role==='revival'?12:19));
  const frames = guide(id, players, config);
  assert.match(samples,/7\.5초/);
  assert.match(samples,/유찰/);
  assert.doesNotMatch(samples,/3\.2초|4\.0초|1\.5초/);
  assert.match(samples,role==='revival'?/12번 뒤/:/19번 뒤/);
  assert.doesNotMatch(samples+JSON.stringify(frames), /시계가 없습니다|시계는 보이지 않습니다|입찰 시간은 경기 종료 후 공개/);
  assert.equal(auctionAudit({id, config, game:{frames:game.frames.slice(0,-1)}}), '');
  const audit = auctionAudit({id, config, game});
  assert.match(audit,/ta-final/);
  assert.equal((audit.match(/<td class="win">/g) || []).length,game.state.log.filter(e=>e.kind==='win').length);
  for (const [i, {at,view}] of game.frames.entries()) {
    const prior=game.frames[i-1]?.view;
    assert.ok(!prior||prior.round!==view.round||prior.phase!==view.phase);
    const last=view.hist.at(-1);
    if(view.phase === 'over'){
      assert.equal(at, game.ms);
      assert.deepEqual(view.final.log, game.state.log);
      const close = auctionClosing({id,game});
      if(last?.kind==='win'&&!view.playoff){
        assert.ok(close.includes(last.winner));
        assert.ok(close.includes(seconds(last.top)));
      }
      continue;
    }
    assert.equal(view.final,null);
    assert.equal(view.startAt,view.phase==='run'?START+at:null);
    for(const e of view.hist){
      assert.ok(!('bids' in e));
      if(e.kind==='win')assert.equal(e.top,game.state.log[e.round-1].top);
      else assert.ok(!('top' in e));
    }
    const {html,line}=auctionPanel(view,START+at);
    assert.doesNotMatch(html+line,/NaN|undefined/);
    if(view.phase==='run'){
      assert.ok(html.includes('data-since="'+(START+at)+'"'));
      assert.match(html,/>0\.0</);
      assert.match(auctionPanel(view,START+at+1250).html,/>1\.2</);
    }else assert.doesNotMatch(html,/data-since/);
    if(view.phase==='gap'&&last?.kind==='win'&&!view.playoff) {
      assert.ok(line.includes(last.winner)&&line.includes(seconds(last.top)));
      assert.ok(plain(html).includes(seconds(last.top)));
    }
    checked++;
  }
}
// 예전 공개 이력에서 유찰 값이나 불참 값까지 넘어오더라도 공개하지 않는다.
for (const [kind,winner,status] of [['win','A','낙찰'],['tie',null,'유찰'],['none',null,'참여']]) {
  const v={round:2,rounds:19,phase:'gap',players:[{id:'A',name:'A',tokens:1}],until:6000,
    hist:[{kind,round:1,top:1435,winner}]};
  const {html,line}=auctionPanel(v,0);
  assert.ok(plain(html).includes(status));
  assert.equal(html.includes('143.5초'),kind==='win');
  assert.equal(line.includes('143.5초'),kind==='win');
  assert.doesNotMatch(html+line,/NaN|undefined/);
  assert.ok(!!line);
}
// 가상 시각은 모임 전체가 아닌 이번 입찰 시작부터 잰다. 뒤로 이동하면 같은 장면을 복원한다.
const el={dataset:{since:String(START+1000)}};
const root={querySelectorAll:q=>q==='[data-since]'?[el]:[]};
for(const [delta,label] of [[0,'0.0'],[99,'0.0'],[100,'0.1'],[7550,'7.5'],[1000,'1.0']]){
  tick(root, START+1000+delta);
  assert.equal(el.textContent,label);
}
assert.equal(auctionAudit({id:'other'}),'');
assert.equal(auctionClosing({id:'other'}),'');
console.log('시간 경매 · 3개 역할, 진행 중 '+checked+'개 장면, 경과 시계·낙찰·유찰·불참·종료 표 통과');
