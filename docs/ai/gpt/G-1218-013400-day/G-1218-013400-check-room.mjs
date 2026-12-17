// 원본 HostEngine의 규칙 확인, 늦은 입장, 스코어카드 동작을 통신 없이 재현한다.
// 고친 뒤에는 각 관찰값이 아래 기록과 달라져야 한다. 실서비스 접속은 없다.
import { HostEngine } from '../../../../core/engine.js';
import { GAMES } from '../../../../core/registry.js';
import { CONFIG } from '../../../../config.js';
import { computeScorecard } from '../../../../core/scorecard.js';
import { Trial } from './G-1218-013400-session.mjs';

function room() {
  const h=new HostEngine({conn:{serverNow:()=>1000},code:'TEST',games:GAMES,cfg:{games:CONFIG.games},sched:{wall:()=>0}});
  h.s={...new Trial(5).s,recent:[]};
  delete h.s.day;
  h.pump=()=>{}; // 통신과 예약 실행은 생략. 명령과 입력 처리 함수는 원본을 사용한다.
  return h;
}
export function observe() {
  const h=room();
  let time=1000;
  const cmd=(type,p={})=>{
    const res=h.hostCommand(type,p,{now:time++});
    if(!res.ok) throw new Error(res.error);
  };
  function setup(id) {
    cmd('setup.game',{id});
    for (const uid of ['P1','P2']) cmd('setup.toggle',{uid});
    cmd('setup.rules');
    return h.s.rules.n;
  }
  cmd('setup.open');
  const first=setup('black-white');
  const delayed={key:'late',type:'rulesOk',uid:'P2',at:time++,j:JSON.stringify({on:true})};
  cmd('rules.back');
  const next=setup('indian-poker');
  cmd('rules.read',{n:next});
  h.applyEntry({...delayed,key:'new',uid:'P1',at:time++});
  const before=h.s.phase;
  h.applyEntry(delayed);
  const staleReady={first,next,before,after:h.s.phase,id:h.s.game?.id};

  const b=room();
  // 세 명 수동 탈락 뒤 마지막 두 명의 실제 흑과 백 타이머를 끝까지 진행한다.
  const run=(type,p={})=>{
    const res=b.hostCommand(type,p,{now:++time}); if (!res.ok) throw new Error(res.error);
  };
  for(const uid of ['P3','P4','P5']) run('eve.out',{uid});
  run('setup.open');run('setup.game',{id:'black-white',role:'final'});run('setup.rules');run('rules.start');
  for(let i=0;i<1000 && b.s.phase==='play';i++) {
    const timer=b.nextTimer(); time=timer.at; b.fireTimer(timer);
  }
  run('result.close');
  const finishedBefore=b.finished(), prior=b.aliveIds().length, cardBefore=!!b.buildPublic().eve.card;
  b.onPlayers({late:{name:'늦은 친구',joinedAt:++time}});
  const newcomer={prior,after:b.aliveIds().length,finishedBefore,finishedAfter:b.finished(),cardBefore,cardAfter:!!b.buildPublic().eve.card,wallet:b.s.gb.bal.late??null};
  // 3명 중 2명이 흑과 백, 생존자 두 명 중 한 명이 결승을 치르기 전에 대기실에서 나가는 사례.
  const c=room();
  const host=(type,p={})=>{
    const r=c.hostCommand(type,p,{now:++time});
    if (!r.ok) throw new Error(type+' '+r.error);
  };
  for(const uid of ['P4','P5'])host('eve.out',{uid});
  host('setup.open'); host('setup.game',{id:'black-white',role:'elim'});
  for(const uid of ['P1','P2'])host('setup.toggle',{uid});
  host('setup.rules'); host('rules.start');
  for(let i=0;i<1000&&c.s.phase==='play';i++){
    const timer=c.nextTimer();time=timer.at;c.fireTimer(timer);
  }
  host('result.close');
  const survivors=c.aliveIds(), leave=c.handle('P3','leave',{}, {now:++time,at:time});
  const exit={survivors,leave:leave.ok,finished:c.finished(),finals:c.s.eve.log.filter(x=>x.role==='final').length,
    live:c.aliveIds(),hasCard:!!c.buildPublic().eve?.card};
  const stamp=c.buildPublic().eve.card;
  exit.champ=stamp?computeScorecard(stamp).champ:null;
  exit.finalNo=stamp?computeScorecard(stamp).finalNo:null;
  c.onPlayers({P3:{name:'하람',joinedAt:++time}});
  exit.rejoined=c.aliveIds();exit.cardAfterReturn=!!c.buildPublic().eve.card;
  return {staleReady,newcomer,exit};
}
console.log(observe());
