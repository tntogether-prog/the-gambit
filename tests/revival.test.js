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

test('6명 1조 공동 1위만 네모 2승으로 부활, 원 경기 기록과 5갬빗 1회 유지',async()=>{
  const w=await atRevival(1);
  await join(w,6);await brief(w);
  assert.equal(w.s.game.players.length,6);
  const winner=await finishGroup(w,true);
  const tied=w.s.dealer.next.players.slice();
  assert.equal(w.s.dealer.next.kind,'tiebreak');
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive').length,0);
  assert.deepEqual(w.s.result.res.revived,[]);
  assert.equal(w.s.dealer.rest,undefined);
  const n=w.s.eve.games;
  await w.idle(25000);
  assert.equal(w.s.game.role,'tiebreak');
  assert.deepEqual(w.s.game.players,tied);
  for(let i=0;i<2;i++){
    const st=w.s.game.st;
    assert.equal(st.phase,'q');
    w.phone(winner).session.sendGame({t:'answer',q:st.qi,n:st.q.answer});
    await w.idle(1000);
    if(i===0) await w.idle(8500);
  }
  assert.equal(w.s.phase,'result');
  assert.deepEqual(w.s.result.res.revived,[winner]);
  assert.deepEqual(w.s.eve.log.at(-1).rv,[winner]);
  assert.equal(w.s.eve.games,n);
  assert.equal(w.s.gb.bal[winner],5);
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive').length,1);
  assert.equal(w.s.eve.out[winner],undefined);
  assert.equal(w.s.eve.revivalDone.winners.length,1);
  await w.bootHost({freshConn:true});
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive').length,1);
  assert.deepEqual(w.log,[]);
});

async function finalRest() {
  const w = await atRevival(2);
  await join(w,9); await brief(w);
  await finishGroup(w); await w.idle(25000);
  assert.equal(w.s.phase,'play');
  await finishGroup(w);
  assert.equal(w.s.phase,'result');
  assert.ok(w.s.dealer.rest);
  assert.ok(w.s.eve.revivalRest.until > w.sim.now);
  return w;
}

test('부활 결과 휴식: 기존 연습 상대 breakReady 전원으로 즉시 다음 경기', async () => {
  const w = await finalRest(), d = w.s.dealer;
  for (const uid of d.rest.players) w.phone(uid).session.send('breakReady',{serial:d.serial,on:true});
  await w.idle(1000);
  assert.equal(w.s.phase,'setup');
  assert.equal(w.s.dealer.step.kind,'main');
  assert.equal(w.s.dealer.step.players.length,10);
  assert.equal(w.s.eve.revivalRest,undefined);
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive').length,2);
});

test('부활 결과 휴식: 혼합 신호·취소·오래된 번호·공용 재시작 후 하나의 준비 기록', async () => {
  const w = await finalRest(), d = w.s.dealer, rest=w.s.eve.revivalRest;
  const [first,second,...others]=rest.players;
  w.phone(first).session.send('breakReady',{serial:d.serial,on:true});
  w.phone(second).session.send('revivalRestReady',{at:rest.at,on:true});
  await w.idle(1000);
  assert.deepEqual(w.s.eve.revivalRest.ok.slice().sort(),[first,second].sort());
  await w.bootHost({freshConn:true});
  w.phone(first).session.send('revivalRestReady',{at:rest.at,on:false});
  w.phone(first).session.send('breakReady',{serial:d.serial-1,on:true});
  w.phone(first).session.send('revivalRestReady',{at:rest.at-1,on:true});
  await w.idle(1000);
  assert.deepEqual(w.s.eve.revivalRest.ok,[second]);
  assert.deepEqual(w.s.dealer.rest.ok,[second]);
  for(const uid of others) w.phone(uid).session.send('breakReady',{serial:d.serial,on:true});
  await w.idle(1000);
  assert.equal(w.s.phase,'result');
  w.phone(first).session.send('revivalRestReady',{at:rest.at,on:true});
  await w.idle(1000);
  assert.equal(w.s.dealer.step.kind,'main');
  assert.equal(w.s.phase,'setup');
});

test('부활 결과 휴식: 준비 미완료 강제 진행 거부 시 마감·휴식 보존, 만료로 자동 진행', async () => {
  const w=await finalRest(), d=w.s.dealer;
  const until=d.until, rest=structuredClone(d.rest);
  assert.equal(w.engine.advanceDealer(w.sim.now).ok,false);
  assert.deepEqual(w.s.dealer.rest,rest);
  assert.equal(w.s.dealer.until,until);
  await w.idle(until-w.sim.now+1000);
  assert.equal(w.s.phase,'setup');
  assert.equal(w.s.dealer.step.kind,'main');
});

test('결과 화면에 유효한 마감·정지 시간 없으면 hold는 거부하고 NaN을 저장하지 않음', async()=>{
  const w=await finalRest(), d=w.s.dealer;
  delete d.rest;delete d.until;delete d.left;
  assert.equal(w.engine.hostCommand('dealer.hold',{serial:d.serial},{now:w.sim.now}).ok,false);
  assert.equal(d.until,undefined);
});

test('부활 안내와 보상 문구: 자동 동점 처리 안내, 복귀·휴식·5갬빗 표현', async()=>{
  const {revivalHtml,revivalRestHtml,resultBanner}=await import('../ui/dealer-view.js');
  const {resultHtml}=await import('../ui/dom.js');
  const w=await atRevival(2); await join(w,9);
  const x={now:w.sim.now,name:id=>id,me:null};
  const html=revivalHtml(w.s.dealer,x);
  assert.match(html,/2명이 다시 들어와요/);
  assert.match(html,/공동 1위끼리 네모 세기 3판 2선승으로 부활자를 정해요/);
  assert.doesNotMatch(html,/공동 설명|복귀 예정|진행자가 확인/);
  await brief(w);
  const rest=w.engine.buildPublic().revivalRest;
  assert.match(revivalRestHtml({revivalRest:rest}, {...x,now:w.sim.now}),/<span>남은 사람 쉬는 시간/);
  const winner=await finishGroup(w);
  assert.match(resultHtml(w.s.result,id=>id),new RegExp(winner+' 님 갬빗 5개'));
  assert.doesNotMatch(resultHtml(w.s.result,id=>id),/보상:/);
  await w.idle(25000);await finishGroup(w,true);
  assert.equal(w.s.dealer.next.kind,'tiebreak');
  assert.match(resultBanner(w.engine.buildPublic(),x),/네모 세기 3판 2선승/);
});

test('부활 공동 1위의 동점전이 미완료로 끝나면 임의로 복귀·5갬빗 지급하지 않는다',async()=>{
  const w=await atRevival(1);
  await join(w,3);await brief(w);
  await finishGroup(w,true);await w.idle(25000);
  assert.equal(w.s.game.role,'tiebreak');
  // 시험에서만 문제 한도로 당겨 실제 종료 타이머·판정 경로를 확인.
  w.s.game.st.cfg.mainCount=1;
  const st=w.s.game.st;
  w.phone(w.s.game.players[0]).session.sendGame({t:'answer',q:st.qi,n:st.q.answer});
  await w.idle(11000);
  assert.equal(w.s.phase,'result');
  assert.match(w.s.dealer.issue,/동점이 아직 가려지지/);
  assert.equal(w.s.eve.revivalDone,undefined);
  assert.deepEqual(w.s.eve.log.at(-1).rv,[]);
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive').length,0);
  const people=w.s.game.players.slice(), oldGid=w.s.game.gid, n=w.s.eve.games;
  const oldRng=w.s.game.st.rng, oldOut=structuredClone(w.s.eve.out), oldLog=structuredClone(w.s.eve.log);
  assert.equal(w.engine.dealerResume().step.kind,'tiebreak');
  assert.ok(w.cmd('result.close').ok);
  await w.idle(1200);await w.bootHost({freshConn:true});
  const saved=w.engine.dealerResume();assert.equal(saved.issue,undefined);
  assert.ok(w.cmd('dealer.resume',{serial:saved.serial}).ok);await w.idle(5000);
  assert.equal(w.s.phase,'play');assert.deepEqual(w.s.game.players,people);
  assert.notEqual(w.s.game.gid,oldGid);assert.notEqual(w.s.game.st.rng,oldRng);
  assert.ok(Object.values(w.s.game.st.score).every(x=>x===0));
  assert.equal(w.s.eve.games,n);assert.deepEqual(w.s.eve.out,oldOut);assert.deepEqual(w.s.eve.log,oldLog);
  assert.equal(w.s.gb.log.filter(e=>e.k==='revive').length,0);
  assert.deepEqual(w.log,[]);
});
