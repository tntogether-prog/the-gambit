import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from './helpers/world.js';
import { readPlan, seats } from '../core/dealer.js';
import { defaultPlan, savedOf, check } from '../core/day-plan.js';
import { revivalGroups, revivalWinner, revivalPlanInput } from '../core/revival.js';
import { BOTS } from '../core/bots.js';
import * as heavy from '../games/heavy13.logic.js';
import * as auction from '../games/time-auction.logic.js';

const ids = n => Array.from({ length:n }, (_,i)=>'U'+String(i+1).padStart(2,'0'));
const planFor = count => defaultPlan(17,6,{after:3,count},['prison','death','death','death','death','death'],'one',true);
const players = n => ids(n).map(id=>({id,name:id}));

test('부활전 조 편성, 정원 이하, 잘못된 명단·1명 조·8명 조 보류', () => {
  assert.deepEqual(revivalGroups(ids(9),2,a=>a).map(g=>[g.players.length,g.id]), [[5,'heavy13'],[4,'heavy13']]);
  assert.deepEqual(revivalGroups(ids(7),2,a=>a).map(g=>[g.players.length,g.id]), [[4,'heavy13'],[3,'time-auction']]);
  assert.deepEqual(revivalGroups(ids(6),1,a=>a).map(g=>g.players.length),[6]);
  for(const n of [0,1,2]) assert.deepEqual(revivalGroups(ids(n),2,a=>a),[]);
  assert.equal(revivalGroups(ids(8),1,a=>a),null);
  assert.equal(revivalGroups(ids(3),2,a=>a),null);
  assert.equal(revivalGroups(['x','x'],1,a=>a),null);
});

test('부활전 단축 설정은 자동으로 고정되고 공동 1위에는 추첨·보상·탈락 없음', () => {
  for(const n of [4,5,6,7]) {
    const st=heavy.createState({players:players(n),config:{role:'revival',rounds:14},now:0});
    while(!heavy.isOver(st)){const t=heavy.timers(st)[0];heavy.onTimer(st,t.id,{now:t.at});}
    assert.equal(st.round,7);assert.equal(st.lots,null);
    assert.deepEqual(heavy.getResult(st).eliminated,[]);assert.deepEqual(heavy.getResult(st).rewards,[]);
    assert.ok(Object.values(st.hand).every(h=>h.nums.length===0));
  }
  for(const n of [2,3]) {
    const st=auction.createState({players:players(n),config:{role:'revival',rounds:19,budgetMs:600000,gbEnabled:true},now:0});
    while(!auction.isOver(st)){const t=auction.timers(st)[0];auction.onTimer(st,t.id,{now:t.at});}
    assert.equal(st.round,12);assert.equal(st.cfg.budget,1200);assert.equal(st.cfg.gbEnabled,false);assert.equal(st.playoff,null);
    const res=auction.getResult(st);
    assert.deepEqual(res.eliminated,[]);assert.deepEqual(res.rewards,[]);
    assert.deepEqual(revivalWinner(ids(n),res),{ties:ids(n)});
  }
  assert.equal(revivalWinner(ids(2),{rankings:[{ids:['U01'],rank:1}]}),null);
});

test('17명 6R의 승인 분기에서 완료 3라운드를 고정',()=>{
  const p=planFor(2);
  for(const [n,tail] of [[0,[8,6,4]],[1,[9,6,4]],[2,[10,7,4]]]){
    const next=check(revivalPlanInput(p,n,8+n));
    assert.ok(next.ok);
    assert.deepEqual(next.entries,[17,14,11,...tail]);
    assert.deepEqual(next.rounds.slice(0,3),p.rounds.slice(0,3));
  }
});

// 부활전 직전 상태를 엔진에 설정하는 경계 시험. 이전 경기 결과는 시험용으로 대체하지 않고,
// 이 경우에는 대기실에서 손으로 탈락자를 기록한다. 실제 전체 흐름은 dealer.test 및 리허설에서 별도 확인.
async function atRevival(count=2,depart=false){
  const w=new World({seed:321});
  await w.openRoom();
  for(const id of ids(17)) await w.addPhone(id);
  await w.readyCommand('eve.start');
  const plan=planFor(count);
  assert.ok(w.cmd('plan.save',{plan:savedOf(plan)}).ok);
  const before=plan.entries[3]-count;
  for(const id of ids(17).slice(before)) assert.ok(w.cmd('eve.out',{uid:id}).ok);
  if(depart){w.phone('U17').session.send('leave',{});await w.idle(1000);}
  const step=seats(readPlan(w.s.plan),3,w.engine.aliveIds());
  assert.equal(step.kind,'revive');
  w.s.dealerSeq=10;
  assert.ok(w.engine.startDraw(step,w.sim.now).ok);
  w.engine.dirty=true;w.engine.pump();await w.idle(1000);
  return w;
}
async function join(w,n){
  const step=w.s.dealer.step, serial=w.s.dealer.serial;
  for(const uid of step.eligible.slice(0,n)) w.phone(uid).session.send('revivalJoin',{serial});
  const end=w.s.dealer.until;
  await w.idle(end-w.sim.now+1000);
}
async function brief(w){
  const d=w.s.dealer;
  await w.idle(d.step.readUntil-w.sim.now+1000);
  for(const uid of d.step.joined) w.phone(uid).session.send('revivalReady',{serial:d.serial,on:true});
  await w.idle(2500);
  assert.equal(w.s.phase,'play');
}
async function finishGroup(w,tie=false){
  const logic=w.engine.logic(),p=w.s.game.players;
  const ranks=p.map((id,i)=>({ids:[id],rank:tie?1:i+1}));
  w.engine.logic=()=>({...logic,isOver:()=>true,getResult:()=>({rankings:ranks,eliminated:[],unranked:[],rewards:[]})});
  w.engine.afterStep(w.sim.now);delete w.engine.logic;
  w.engine.dirty=true;w.engine.pump();await w.idle(1000);
  return p[0];
}

for(const n of [0,1,2])test('신청 '+n+'명: 경기 없이 복귀 및 남은 틀, 새로고침 후 중복 보상 없음',async()=>{
  const w=await atRevival();
  await join(w,n);
  assert.equal(w.s.dealer.step.stage,'done');
  assert.equal(w.engine.aliveIds().length,8+n);
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive'&&e.n===5).length,n);
  assert.equal(w.s.eve.revivalDone.winners.length,n);
  await w.bootHost({freshConn:true});
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive'&&e.n===5).length,n);
  await w.idle(184000);
  assert.equal(w.s.dealer.step.kind,'main');
  assert.equal(w.s.dealer.step.players.length,8+n);
});

test('7명 신청, 4·3명 조, 첫 조 중 연결 끊김·공용 새로고침·대기실 후 다음 조, 부활자 2명만 5개',async()=>{
  const w=await atRevival(2,true);
  assert.ok(!w.s.dealer.step.eligible.includes('U17'));
  await join(w,7);
  const groups=structuredClone(w.s.dealer.step.groups);
  assert.deepEqual(groups.map(g=>g.players.length),[4,3]);
  const serial=w.s.dealer.serial;
  await w.bootHost({freshConn:true});
  assert.deepEqual(w.s.dealer.step.groups,groups);
  assert.equal(w.s.dealer.serial,serial);
  await brief(w);
  const gone=w.phone(w.s.game.players[0]);
  gone.conn.close();
  await w.idle(3500);
  assert.equal(w.s.paused.by,'connection');
  const until=w.s.paused.until;
  await w.bootHost({freshConn:true});
  assert.equal(w.s.paused.until,until);
  await w.bootPhone(gone);
  await w.idle(5000);
  assert.equal(w.s.paused,null);
  const first=await finishGroup(w);
  assert.equal(w.s.gb.bal[first],5);
  assert.ok(w.cmd('result.close').ok);
  const resume=w.engine.dealerResume();
  assert.ok(!resume.issue,resume.issue);
  assert.equal(resume.step.group,1);
  assert.ok(w.cmd('dealer.resume',{serial:resume.serial}).ok);
  await w.idle(3000);
  assert.equal(w.s.game.id,'time-auction');assert.equal(w.s.game.st.cfg.rounds,12);
  const second=await finishGroup(w);
  assert.equal(w.s.gb.bal[second],5);
  assert.equal(w.engine.aliveIds().length,10);
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive'&&e.n===5).length,2);
  assert.equal(w.s.eve.log.filter(e=>e.role==='revival').length,2);
  assert.equal(w.s.eve.breakTaken,true);
  assert.deepEqual(w.log,[]);
});

test('6명 1조·공동 1위는 정하지 않고 보류',async()=>{
  const w=await atRevival(1);
  await join(w,6);await brief(w);
  assert.equal(w.s.game.players.length,6);
  await finishGroup(w,true);
  assert.match(w.s.dealer.issue,/공동 1위/);
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive').length,0);
  assert.deepEqual(w.s.result.res.revived,[]);
  assert.ok(w.engine.dealerResume().issue);
});
