import assert from 'node:assert/strict';
import {rehearsal} from './session.js';
import {boardClick} from './board.js';
import {summary} from './evening.js';
import {defaults} from './session.js';
import {clock} from './report.js';
import {customPlan,distribution,getPlan} from './draw.js';

const fresh=rehearsal({});
const auction=run=>run.matches.find(m=>m.id==='time-auction').game.frames.at(-1).view.final;
const old=auction(rehearsal({legacyBid:true}));
assert.equal(old.log[0].top,1435);
assert.equal(old.log[0].winner,'A');
assert.ok(Object.values(old.bal).every(v=>v===0));
assert.ok(Object.values(auction(fresh).bal).some(v=>v>0));
assert.deepEqual(distribution(17,1,3),{kind:'prison',d:0,m:6,e:3});
assert.deepEqual(distribution(14,2,3),{kind:'death',d:1,m:4,e:2});
assert.deepEqual(distribution(14,2,2,[2]),{kind:'prison',d:0,m:6,e:2});

const o={...defaults};
const click=(act,extra={})=>assert.ok(boardClick(o,{dataset:{act:'plan-'+act,...extra}}));
click('rounds',{d:1});
assert.equal(getPlan(o).r,6);
assert.equal(customPlan(getPlan(o),[1,2,3,3,3,3]),null);
click('entry',{r:4,d:1});
assert.deepEqual(getPlan(o).drops,[3,3,2,3,2,2]);
click('kind',{r:2}); click('final');
assert.equal(o.final,'bo3');
const custom=rehearsal(o,false);
assert.ok(custom.matches.some(m=>m.kind==='prison'&&m.round===2));
const finals=custom.matches.filter(m=>m.kind==='final');
assert.ok([2,3].includes(finals.length));
assert.equal(new Set(finals.map(m=>m.id)).size,finals.length);
assert.ok(finals.slice(0,-1).every(m=>!m.removed.length));
assert.deepEqual(finals.at(-1).alive,[custom.champion]);
assert.match(finals.at(-1).outcome,/2승/);
const big=rehearsal({n:20},false);
assert.ok(big.events.some(e=>e.kind==='chosen'&&e.line.includes('새 종목이 없어')));
assert.ok(big.events.every(e=>!e.line?.includes(' ,')));
for(const target of [180,150]){
  const trials=[];
  for(let seed=12;seed<22;seed++){
    const r=rehearsal({seed,target},false);
    const s=summary(r);
    assert.equal(s.total,s.main+s.side+s.revival+s.finals+s.tiebreak+s.briefing+s.wait+s.other);
    if(seed===12){
      assert.equal(r.matches[0].config.rounds,target===180?8:6);
      if(target===180)assert.equal(s.total,fresh.total);
      else {
        const extra=r.matches.find(m=>m.kind==='tie');
        assert.equal(extra.context,'1라운드 · 감옥동');
        assert.match(extra.why,/B · P 님이 동점/);
      }
    }
    trials.push(s.total);
  }
  const avg=clock(trials.reduce((a,b)=>a+b,0)/trials.length);
  assert.equal(avg,target===180?'3:02:54':'2:31:04');
  console.log(target+'분 목표 · 10회 평균 '+avg+' · 3시간 초과 '+trials.filter(t=>t>10800000).length+'회');
}
console.log('재생·시간 경매·대진판 변경·결승 연전·재편성·동점 사유·합계 검증 통과');
