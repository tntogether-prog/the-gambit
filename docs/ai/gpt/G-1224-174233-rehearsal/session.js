import { GAMES } from '../../../../core/registry.js';
import { makeRng } from '../../../../core/rng.js';
import { CONFIG } from '../../../../config.js';
import { playGame } from './human.js';
import { getPlan,tournament } from './draw.js';
import { guide } from './stage.js';

export const names=id=>GAMES.get(id).meta.name;
export const roster=n=>Array.from({length:n},(_,i)=>String.fromCharCode(65+i));
export const defaults={ n:17, seed:12, target:180, mode:'auto', profile:'regular', ten:false, slow:'', full:false,
  wait:300, final:'one', legacyBid:false, miss:false, ready:'random' };
export const modes={auto:'딜러 선택',ladder:'4위와 3위 차례로 탈락',bye:'1위 직행 후 3인전',top:'상위 두 명 직행',team:'2 대 2 팀전',pairs:'1 대 1 두 경기'};
export const levels={novice:'첫 모임',regular:'익숙한 모임',expert:'숙련자'};
export const speechMs=text=>Math.max(2800,Math.round(850+text.replace(/\s/g,'').length*190));
const max=a=>Math.max(...a);
export function readiness(o,players,lessonMs,seed,limit) {
  const rng=makeRng('ready-'+seed), pace={expert:.40,regular:.77,novice:1.32}[o.profile];
  const q=rng.next(),chance=q<.22?.999:q<.62?.90:.64;
  const times=players.map(id=>{
    const inLesson=lessonMs && (o.ready==='early'||(o.ready!=='late' && rng.next()<chance && id!==o.slow));
    if(!o.full && inLesson)return Math.floor(lessonMs*(.18+.81*rng.next()));
    const sec=(6+Math.pow(rng.next(),2.1)*90)*pace+(id===o.slow?limit/1000*.55:0);
    return lessonMs+Math.min(Math.round(sec*1000),limit);
  });
  if(o.full) times[rng.int(players.length)]=lessonMs+limit;
  else if(o.ready==='late' && lessonMs)times[rng.int(players.length)]=lessonMs+Math.round(limit*(.66+.31*rng.next()));
  return {times,wait:Math.max(0,max(times)-lessonMs),limit};
}
export const beginLine=gate=>gate.wait===0?'모두 준비를 마쳤습니다. 바로 시작합니다.':gate.wait===gate.limit?'준비 시간이 끝났습니다. 게임을 시작합니다.':'모두 준비되었습니다. 게임을 시작합니다.';
export function rehearsal(options,record=true){
  const o={...defaults,...options}, lobby=roster(o.n);
  const n=o.n-Number(o.miss&&o.n>2);
  const opt={...o,n};
  const plan=getPlan(opt),players=roster(n);
  const events=[],matches=[],random=makeRng('lobby'+o.seed);
  let time=0;
  function add(kind,ms,props={}){
    if(!Number.isFinite(ms)||ms<0)throw Error(kind+' 시간 오류');
    if(!ms)return;
    events.push({kind,start:time,ms,end:time+ms,...props});time+=ms;
  }
  const lobbyMs=90000;
  const ready=lobby.map((id,i)=>i>=n?Infinity:Math.round(1800+random.next()**1.8*(o.profile==='expert'?32000:o.profile==='regular'?71800:86500)));
  const last=Math.min(max(ready),lobbyMs);
  add('lobby',last,{ready,lobby,limit:lobbyMs});
  const say=(headline,line,more={})=>add('intro',speechMs(line),{headline,line,...more});
  say(n===o.n?'전원 준비 완료':n+'명 참가 확정',n===o.n?'모두 준비를 마쳤습니다. 잠시 화면을 봐 주십시오.':'대기 시간이 끝났습니다. 준비하지 않은 '+lobby.at(-1)+' 님은 이번 모임을 관전합니다. 준비한 '+n+'명으로 시작합니다.');
  add('count',3000);
  const open='더 갬빗에 오신 것을 환영합니다. 오늘 이 자리에 모인 '+n+'명 가운데, 끝까지 살아남을 사람은 단 한 명입니다.';
  say('THE GAMBIT',open,{splash:true});
  const layout=[...plan.drops].map((k,i)=>(i+1)+'R −'+k+(plan.after===i+1?' / 부활 +'+plan.count:''));
  const guideLine=(plan.r?'먼저 '+plan.r+'번의 일반 라운드를 진행합니다. ':'')+(plan.count?plan.after+'라운드가 끝나면 패자부활전에서 '+plan.count+'명이 돌아옵니다. ':'')+(plan.semi===4?'네 명이 남으면 준결승을 치릅니다. ':plan.semi===3?'세 명이 남으면 두 명이 결승에 진출합니다. ':'')+(o.final==='bo3'?'결승은 서로 다른 종목으로 두 경기를 먼저 이기면 우승입니다.':'마지막 두 명이 결승에서 맞붙습니다.');
  say('오늘의 대진',guideLine,{layout});
  if(n>=6){
    say('첫 라운드', '첫 메인 매치에서는 아무도 바로 탈락하지 않습니다. 하위권은 감옥동에서 다시 겨룹니다. 그 결과로 '+plan.first+'명이 함께 탈락합니다.');
    if(plan.r>=2)say('탈락과 재대결','이후에는 라운드에 따라 최하위가 바로 탈락할 수 있습니다. 데스매치에 지명된 두 사람 중 이긴 사람만 살아남습니다. 매번 시작 전에 기준을 알려 드리겠습니다.');
  }else if(n>2)say('생존 조건','이번 모임에서는 한 번에 한 명씩 탈락합니다. 경기마다 탈락 기준을 먼저 알려 드리겠습니다.');
  say('동맹과 배신','동맹을 맺어도, 약속을 뒤집어도 좋습니다. 오늘 여러분이 지켜야 할 것은 자신의 생존입니다.');
  say('게임이 끝나면','의심은 게임 안에만 남겨 주세요. 서로의 선택을 존중하고, 게임이 끝나면 웃으며 인사합시다.');
  say('자리 이동','같은 자리에 계속 앉으면 동맹도 굳어지기 쉽습니다. 지금은 자리를 정리하고 일어나서 설명을 들어 주세요. 이동이 불편한 분은 앉아서 들으셔도 됩니다.');
  say('게임 설명과 준비','설명이 끝나면 함께 전략을 짜고 싶은 사람 곁에 앉아 주세요. 규칙을 이해하고 준비를 마쳤다면 설명 도중에도 준비 버튼을 눌러도 좋습니다.');
  const opening=time;
  const result=tournament(opt,step=>{
    const key=matches.length,gameSeed=o.seed+'-'+key+'-'+step.id;
    const game=playGame({...step,seed:gameSeed,profile:o.profile,slow:o.slow,full:o.full,record});
    matches.push({...step,step,game,gameSeed});
    return game;
  });
  let live=players.slice(),pending=[];
  const used=new Set();
  for(const [i,m] of matches.entries()){
    Object.assign(m,m.step);delete m.step;
    const {players:ids,id,kind,game}=m;
    m.index=i;m.before=live.slice();m.start=time;m.name=names(id);m.config.stageRule=m.rule;
    const extra={match:i};
    const repeated=used.has(id);used.add(id);
    const secondGroup=kind==='revival'&&m.group>1&&matches.some((g,j)=>j<i&&g.kind==='revival'&&g.id===id);
    if(kind==='revival'&&m.group===1){
      const wait=pending.slice();
      const rng=makeRng('enroll-'+o.seed);
      const when=wait.map(()=>Math.round(900+56000*rng.next()));
      add('enroll',60000,{...extra,ids:wait,when,line:'지금부터 패자부활전 참가 신청을 받습니다. 탈락하신 분은 1분 안에 신청해 주세요. 조별 1위가 복귀합니다.'});
    }
    const pool=[...new Set(m.pool)];
    const spinning=pool.length>1;
    const preface=i===0?'지금부터 게임을 시작하겠습니다. '+(kind==='main'?'첫 번째 메인 매치를 추첨합니다.':'첫 경기를 시작합니다.'):
      kind==='revival'?('패자부활전 '+m.group+'조입니다.'):kind==='tie'?'앞 경기에서 동점이 발생했습니다. 추가로 한 자리를 가립니다.':m.title.replace(/\s*·\s*/g,', ')+(spinning?' 종목을 추첨합니다.':' 참가자는 화면을 확인해 주세요.');
    add('draw',speechMs(preface)+(spinning?4400:800),{...extra,line:preface,spinAt:speechMs(preface),pool,spinning});
    const endCode=m.name.charCodeAt(m.name.length-1);
    const objectMark=(endCode>=0xac00 && endCode<=0xd7a3 ? (endCode-0xac00)%28!==0 : /[013678]$/.test(m.name))?'을':'를';
    const selected=(repeated&&kind==='main'?'참가 인원에 맞는 새 종목이 없어 '+m.name+objectMark+' 다시 진행합니다. ':repeated&&!secondGroup?'이번에는 '+m.name+objectMark+' 다시 진행합니다. ':'이번 경기는 '+m.name+'입니다. ')+m.rule;
    add('chosen',speechMs(selected),{...extra,line:selected});
    m.draw=time-m.start;m.revealedAt=time-speechMs(selected);
    const frames=secondGroup?[{title:'다음 조',text:'앞 조와 같은 규칙입니다. '+m.group+'조는 준비를 눌러 주세요.',ms:5200}]:guide(id,ids,m.config);
    const lessonMs=frames.reduce((a,x)=>a+x.ms,0);
    const waitLimit=o.wait*1000;
    const gate=readiness(o,ids,lessonMs,m.gameSeed,waitLimit);
    m.lessonAt=time;m.lesson=lessonMs;m.guide=frames;m.gate=gate;
    frames.forEach((frame,j)=>add('lesson',frame.ms,{...extra,scene:j,line:frame.line||frame.text,short:secondGroup}));
    m.readyAt=time;m.ready=gate.wait;
    if(gate.wait>0)add('wait',gate.wait,{...extra});
    const readyLine=beginLine(gate);
    const go=time;
    add('go',speechMs(readyLine),{...extra,line:readyLine});
    const gap=game.phases.gap||0;
    const inGameCount=['two-thirds','trust-pairs','lone-number','price-market'].includes(id)&&gap>=3000;
    if(!inGameCount)add('count',3000,extra);
    m.cue=time-go;m.playAt=time;m.play=game.ms;
    add('game',game.ms,extra);
    m.resultAt=time;
    live=live.filter(x=>!m.removed.includes(x)).concat(m.returned);
    pending=pending.filter(x=>!m.returned.includes(x)).concat(m.removed);
    m.alive=live.slice();
    const outcome=m.outcome||'순위를 확인해 주세요.';
    const summary=outcome.replace(/\s*·\s*/g,', ').replace(/\s*\/\s*/g,'. ');
    const resultMs=Math.max(8000,Math.min(33000,speechMs(summary)+2200));
    add('result',resultMs,{...extra,line:summary});
    m.result=resultMs;m.end=time;m.total=time-m.start;
    delete game.state;
  }
  const close=time;
  add('winner',12000,{line:'오늘의 우승자는 '+result.champion+' 님입니다. 축하합니다. 동맹과 배신은 여기까지입니다. 모두에게 박수 부탁드립니다.'});
  return {events,matches,plan:result.plan,champion:result.champion,revived:result.revived,opening,total:time,closing:time-close,opts:o,lobby,players};
}

// Fixed ten full games per condition. The same seed and game options are paired.
export function bench(id,players,config,profile,slow,full,trial){
  const seed='ten-'+trial;
  return playGame({id,players,config,seed,profile,slow,full,record:false}).ms;
}
export function standard(id,ten=false){
 return {...CONFIG.games[id],gbEnabled:false,role:id==='two-thirds'?'main':'elim',...(ten?{rounds:10}:{})};
}

