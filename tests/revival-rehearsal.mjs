// 실제 엔진+메모리폰 봇 리허설. 가상 시계; 사람의 시간이 아님.
import { World } from './helpers/world.js';
import { CONFIG } from '../config.js';
import { BOTS } from '../core/bots.js';
import { defaultPlan, savedOf } from '../core/day-plan.js';
import assert from 'node:assert/strict';

async function run(seed) {
  const w = new World({seed,cfg:CONFIG});
  await w.openRoom();
  for(let i=0;i<17;i++) await w.addPhone('봇'+(i+1));
  assert.ok(w.cmd('plan.save',{plan:savedOf(defaultPlan(17,6,{after:3,count:2},null,'one',true))}).ok);
  await w.readyCommand('dealer.start');
  const start=w.sim.now, results=[], memo={};
  let rvAt=null,rvEnd=null, last=null;
  for(let i=0;i<120000 && w.sim.now-start<6*3600000;i++){
    const s=w.s,d=s.dealer;
    if(d?.issue) return {seed,issue:d.issue,results,minutes:(w.sim.now-start)/60000};
    if(s.phase==='lobby') return {seed,champion:w.engine.aliveIds(),minutes:(w.sim.now-start)/60000,revivalMinutes:(rvEnd-rvAt)/60000,results,errors:w.log};
    if(s.phase==='setup'&&d.step.kind==='revive'){
      const st=d.step;
      rvAt??=w.sim.now;
      if(st.stage==='enroll') for(const uid of st.eligible.filter(x=>!st.joined.includes(x))) w.phone(uid).session.send('revivalJoin',{serial:d.serial});
      else if(st.stage==='brief'&&w.sim.now>=st.readUntil) for(const uid of st.joined.filter(x=>!st.ready.includes(x))) w.phone(uid).session.send('revivalReady',{serial:d.serial,on:true});
      await w.idle(1000);continue;
    }
    if(s.phase==='rules'&&d.step.kind!=='revivalGroup'){
      if(!s.rules.read) {w.cmd('rules.read',{n:s.rules.n});await w.idle(900);}
      if(w.s.phase==='rules') for(const uid of s.setup.picked.filter(x=>!s.rules.ok[x])) w.phone(uid).session.send('rulesOk',{g:s.rules.g,on:true});
    }
    if(s.phase==='play'){
      const g=s.game;
      for(const uid of g.players){
        const sess=w.phone(uid).session;
        if(sess.pub?.game?.gid!==g.gid || sess.pub.phase!=='play' || sess.busy || sess.pub.paused || w.rng.next()<0.4) continue;
        const action=BOTS[g.id](sess.pub.game.view,sess.priv?.view,uid,w.rng,w.phone(uid).conn.serverNow(),memo[g.gid+uid]??={});
        if(action) sess.sendGame(action);
      }
    }
    if(s.phase==='result'&&s.result?.gid!==last){
      last=s.result.gid;
      results.push([d.step.kind,d.step.round?.no||0,s.game.id,s.game.players.length,s.result.res.eliminated.length,s.result.res.revived||[]]);
      if(d.step.kind==='revivalGroup'&&d.next?.kind!=='revivalGroup') rvEnd=w.sim.now;
    }
    if(d?.rest && !s.eve.revivalRest) for(const uid of d.rest.players.filter(x=>!d.rest.ok.includes(x))) w.phone(uid).session.send('breakReady',{serial:d.serial,on:true});
    if(s.eve?.revivalRest&&s.eve.revivalRest.until>w.sim.now) for(const uid of s.eve.revivalRest.players.filter(x=>!s.eve.revivalRest.ok.includes(x))) w.phone(uid).session.send('revivalRestReady',{at:s.eve.revivalRest.at,on:true});
    await w.idle(s.phase==='play'?1000:2500);
  }
  return {seed,issue:'time cap',results,errors:w.log};
}
let passed = false;
for (const seed of (process.argv.length > 2 ? process.argv.slice(2).map(Number) : [731])) {
  const result=await run(seed);
  console.log(JSON.stringify(result));
  if(result.champion?.length===1&&!result.errors.length) { passed = true; break; }
}
if (!passed) process.exitCode = 1;
