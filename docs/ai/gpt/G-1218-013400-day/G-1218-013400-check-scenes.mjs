// 일곱 시나리오를 원본 판정기로 다시 돌려 파일에 넣어 둔 경기 기록과 대조한다.
import { Trial } from './G-1218-013400-session.mjs';
import { goal } from './G-1218-013400-rules.mjs';
import { CONFIG } from '../../../../config.js';
import { GAMES } from '../../../../core/registry.js';
import { readFileSync } from 'node:fs';

function record({n,seed,bo3,revive,quit},reports) {
  const t=new Trial(n,{seed,games:CONFIG.games,bo3,revive}),d=t.d, events=[],names=t.names;
  let first=0;
  for(let i=0;i<220;i++){
  const stage=d.stage, match=d.match, role=match?.role,r=t.round;
  const round=r?.no||r?.after||0;
  const alive=t.aliveIds();
  if(stage==='intro'){t.advance();continue}
  if(stage==='mix'){
   const m=d.mix; events.push({type:'mix',alive,round}); const ids=m.ids;
   for(let j=0;j<ids.length;j++)for(const k of new Set([(j+1)%ids.length,(j+ids.length-1)%ids.length]))t.input(ids[j],m.key,m.codes[ids[k]].code);
   for(const uid of ids.slice(0,m.quorum))t.input(uid,m.key,'ready');continue;
  }
  if(stage==='route'){
   if(quit==='final' && role==='final'){
     if(!match.players.includes('P4')) throw Error('가상 결승 참가자 확인');
     const count=t.s.eve.games;
     t.requestHelp('P4',d.version);
     t.confirmDeparture('P4',d.version);
     const card=t.scorecard();
     if(t.s.eve.games!==count || card.champ!=='P1' || card.finalNo!=null) throw Error('미실시 결승 기록');
     events.push({type:'quit',round,alive:t.aliveIds()});
     continue;
   }
   const preferred=[...(quit===true&&first===0?['price-market']:[]),...(role==='death'||role==='final'?['indian-poker']:[]),...(role==='prison'?['time-auction']:[])];
   const g=preferred.find(id=>match.options.includes(id))||match.game;const {meta}=GAMES.get(g);
   events.push({type:'route',alive,round,role,id:g,game:meta.name,summary:meta.summary, players:match.players,wait:d.queue.slice(),wins:{...d.wins},kind:r?.kind,immediate:r?.d,m:r?.m,e:r?.e});
   t.enterRules(g);continue;
  }
  if(stage==='rules'){const ver=d.version; for(const uid of match.players.slice(0,goal(match.players.length)))t.input(uid,ver,'ready');continue}
  if(stage==='play'){
   if(quit===true&&first++===0){
   t.tick(5);t.requestHelp('P4',d.version);t.confirmDeparture('P4',d.version);events.push({type:'quit',round,alive:t.aliveIds()}); continue;}
   t.tick(70000);if(d.stage==='play') throw Error('경기 시간 초과');continue;
  }
  if(stage==='confirm'){events.push({type:'change',round,alive,was:d.change.old.map(r=>r.x||'부활'),will:d.change.tail.map(r=>r.x)});t.confirmChange();continue}
  if(stage==='review'){events.push({type:'review',alive,round,role,reason:d.problem.reason});t.replay();continue}
  if(stage==='result'){
   events.push({type:'result',round,alive,role,game:GAMES.get(match.game).meta.name,players:match.players,...d.outcome,wins:{...d.wins}});t.advance();continue;}
  if(stage==='finish'){
   const sc=t.scorecard();events.push({type:'finish',alive,round,champ:sc.champ,standings:sc.people.map(({place,id,wins,played})=>[id,place,wins,played])});
   const counted=sc.rounds.flatMap(x=>[x.main,...x.side]).filter(Boolean);
   const heat=d.log.findIndex(g=>g.role==='heat');
   if (heat>=0||bo3) reports.push({n,heat:heat<0?null:counted[heat]?.role,finalRounds:sc.rounds.filter(x=>x.final).length,finalGames:d.finals.length});
   return {n,seed,bo3,revive,quit,names,events,shape:t.s.plan.rounds.map(r=>r.x||'부활'),champ:sc.champ};}
  throw Error(stage);
  }
  throw Error('진행 한도 초과');
}

export function inspect(days) {
  const reports=[];
  for(const d of days){
    const row=record(d,reports);
    if(JSON.stringify(row)!==JSON.stringify(d)) throw new Error('기록 불일치 · '+d.n+'명 · '+d.seed);
  }
  return {cases:days.length,scenes:days.reduce((a,d)=>a+d.events.length+1,0),reports};
}
const html=readFileSync(new URL('./G-1218-013400-Gambit-Day-Rehearsal.html',import.meta.url),'utf8');
const line=html.split('\n').find(s=>s.startsWith('const days='));
console.log(inspect(JSON.parse(line.slice('const days='.length,-1))));
