import {esc, resultHtml} from '../../../../ui/dom.js';
import {boardClick,drawBoard} from './board.js';
import {showEvening} from './evening.js';
import {auctionAudit,drawGame,drawLesson,tick} from './stage.js';
import {START} from './human.js';
import {rehearsal,roster,defaults,levels,names,modes} from './session.js';

import {fmt,clock,comparisons,report,download,saveRows} from './report.js';

const $=id=>document.getElementById(id);
const visual=$('visual'),wheel=$('wheel'),panel=$('detail'),settings=$('settings');
const notes=[];
let options={...defaults},draft,run,position=0,playing=false,speed=1,muted=false,autoSpeed=false,gameSpeed=0,estTicket=0;
let current,frameIndex=-1,active=-2,voiceText='',lastSound,wall=0,clockStamp=0;
const select=(id,items,v,label=x=>x)=>{
 $(id).innerHTML=items.map(x=>'<option value="'+x+'">'+esc(label(x))+'</option>').join('');
 $(id).value=v;$(id).disabled=items.length<2;
};
function simple(){
 select('n',Array.from({length:19},(_,i)=>i+2),options.n,x=>x+'명');
 select('profile',Object.keys(levels),options.profile,x=>levels[x]);
 $('target').value=options.target;$('slow').checked=!!options.slow;$('full').checked=options.full;
}
function edit(){
 const n=draft.n-Number(draft.n>2&&draft.miss);
 const p=drawBoard($('board'),draft,'계산 중');
 select('mode',n>=6?Object.keys(modes):['ladder'],n>=6?draft.mode:'ladder',key=>n>=6?modes[key]:n===2?'바로 결승':'한 명씩 탈락');
 $('seed').value=draft.seed;$('wait').value=draft.wait;$('ready').value=draft.ready;
 $('miss').checked=draft.miss;$('miss').disabled=draft.n<3;$('ten').value=draft.ten?'ten':'auto';
 $('legacyBid').checked=!!draft.legacyBid;

 $('ten').options[0].textContent='목표 시간에 맞춤 · '+(draft.target===120?4:draft.target===150?6:8)+'판 기준';
 $('settingsHint').textContent='목표 '+draft.target+'분 · '+(draft.miss?'입장 마감 후 '+n+'명 · ':'')+(n===2?'결승만 진행':n>=6?'첫 탈락은 '+p.first+'명 동시':'한 명씩 탈락')+(draft.full?' · 준비 시간 전부 사용':'');
 const ticket=++estTicket;
 setTimeout(()=>{
  if(ticket!==estTicket||!settings.open)return;
  try{
   const total=JSON.stringify(draft)===JSON.stringify(options)?run.total:rehearsal(draft,false).total;
   $('estimate').textContent=fmt(total);
  }catch(error){$('estimate').textContent='대진 조건을 다시 확인하세요';}
 },70);
}
function load(){
 stop();simple();
 $('msg').hidden=true;
 try{
  const next=rehearsal(options);
  run=next;
  $('scrub').max=run.total;
  $('duration').textContent=clock(run.total);
  const p=run.plan,d=run.total-options.target*60000;
  $('total').textContent=fmt(run.total);
  $('compare').className=d>0?'long':'';
  $('compare').textContent='목표 '+fmt(options.target*60000).replace(' 0초','')+' · '+fmt(Math.abs(d))+(d>0?' 초과':' 여유');
  $('costs').innerHTML=run.matches.map(m=>'<i class="'+(m.kind==='revival'?'rv':m.kind==='main'?'':m.kind==='final'?'last':'duel')+'" style="flex:'+m.total+'" title="'+esc(m.title)+' '+fmt(m.total)+'"></i>').join('');
  $('seedtag').textContent='재생 번호 '+options.seed;
  $('bracket').textContent=p.n+'명 확정 · 일반 '+p.r+'R'+(p.count?' · '+p.after+'R 뒤 '+p.count+'명 복귀':'')+' · '+run.matches.length+'경기 / '+new Set(run.matches.map(x=>x.id)).size+'종';
  $('tip').textContent='준비·판단 속도는 가정값입니다. '+(options.target<=150?'단축 판수와 짧은 종목을 우선합니다.':'목표별로 후보와 종목 설정이 달라집니다.')+' 스페이스로 재생과 정지, ← →로 장면 이동.';
  $('queue').scrollTop=0;active=-2;seek(0);
 }catch(err){
  $('msg').hidden=false;$('msg').textContent='진행을 계산하지 못했습니다. '+err.message+' 새 대진을 뽑아 주세요.';
  console.error(err);
  if(run){options={...run.opts};simple();}
 }
}
function queue(i){
 const list=$('queue');
 list.innerHTML=[{title:'입장과 개회',start:0,end:run.opening,total:run.opening,index:-1,name:'참가자 준비'},...run.matches].map(m=>{
  const reveal=$('spoiler').checked||m.index<i||position>=(m.revealedAt??0);
  const sub=m.kind==='tie'?m.context+' 동점':reveal?m.name:(m.players.length+'명 · 선정 대기');
  return '<button class="'+(m.index===i?'active':m.index<i?'past':'')+'" data-jump="'+m.start+'"><i>'+(m.index<i?'✓':m.index===-1?'IN':String(m.index+1).padStart(2,'0'))+'</i><span><b>'+esc(m.kind==='tie'?'추가 경기 · 동점 판정':m.title)+'</b><small>'+esc(sub)+'</small></span><time>'+clock(m.total)+'</time></button>';
 }).join('');
 const row=list.querySelector('.active');
 if(row){
  const top=row.getBoundingClientRect().top-list.getBoundingClientRect().top;
  if(top<0||top+row.offsetHeight>list.clientHeight)list.scrollTop+=top-65;
 }
}
function ribbon(e){
 const m=run.matches[e.match]||run.matches[0],intro=run.events.find(x=>x.kind==='intro'&&x.splash);
 const buttons=[['개회',intro?.start],['추첨',m.start],['설명',m.lessonAt],['준비',m.readyAt],['경기',m.playAt],['결과',m.resultAt]];
 if(e.kind==='game'){
  const next=m.game.frames.find(x=>x.at>position-m.playAt&&x.view.round>m.game.frames[frameIndex]?.view.round);
  if(next)buttons.push(['다음 판',m.playAt+next.at]);
 }
 if(run.plan.count)buttons.push(['부활전',run.matches.find(x=>x.kind==='revival').start]);
 buttons.push(['결승',run.matches.find(x=>x.kind==='final').start]);
 $('subnav').innerHTML=buttons.map(([name,at])=>'<button data-jump="'+at+'" class="'+(at===e.start?'active':'')+'">'+name+'</button>').join('');
}
const countLabel=(when,elapsed)=>when.filter(x=>x<=elapsed).length;
const meter=(a,b)=>'<div class="lab-meter"><i style="width:'+100*a/b+'%"></i></div>';
function rosterPanel(ids,times,elapsed,limit,join=false){
 const count=countLabel(times,elapsed),todo=ids.filter((id,i)=>times[i]>elapsed);
 const label=join?'신청':limit===90000?'입장 준비':'경기 준비';
 const cards=ids.map((x,i)=>{
  const ready=times[i]<=elapsed;
  return '<li class="'+(ready?'checked':'')+'"><i class="dot on"></i><span class="who">'+x+'</span><span class="tag '+(ready?'ok':'quiet')+'">'+(ready?(join?'신청':'준비'):'대기')+'</span></li>';
 }).join('');
 return '<section class="lobby"><div class="join-box"><div class="grow"><h2>'+label+'　'+count+' / '+ids.length+'명</h2><p>'+(join?'조별 1위가 본선에 복귀합니다.':limit===90000?'준비 마감 시 미확인 참가자는 이번 모임을 관전합니다.':'모두 준비하면 남은 시간과 관계없이 시작합니다.')+'</p></div><div class="bigclock">'+clock(limit-elapsed,true)+'</div></div>'+meter(count,ids.length)+'<ul class="roster">'+cards+'</ul><div class="lab-muted">'+(todo.length?'대기 중　'+todo.join(' · '):'전원 확인 완료')+'</div></section>';
}
function standing(head,line,extra='',gold=false){
 return '<div class="lab-intro"><div class="lab-kicker">THE GAMBIT</div><h1 class="'+(gold?'gold':'')+'">'+esc(head)+'</h1>'+extra+(line?'<p>'+esc(line)+'</p>':'')+'</div>';
}
function indexAt(values,key,n){
 let lo=0,hi=values.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(values[mid][key]<=n)lo=mid+1;else hi=mid;}
 return Math.max(0,lo-1);
}
const head={lobby:'대기실',intro:'개회 안내',count:'카운트다운',enroll:'참가 신청',draw:'종목 추첨',chosen:'종목 확정',lesson:'규칙 설명',wait:'작전 준비',go:'출발 안내',game:'경기 중',result:'결과 발표',winner:'최종 결과'};
function render(){
 if(!run)return;
 const e=run.events[indexAt(run.events,'start',position)],m=run.matches[e.match],dt=position-e.start;
 const changed=e!==current;
 let line=e.line||'',remaining=e.ms-dt,show=clock(remaining,true),text='';
 if(changed){
  current=e;frameIndex=-1;voiceText='';
  if(e.kind!=='draw')pauseWheel();
  const id=e.kind==='winner'?run.matches.length:e.match??-1;
  if(id!==active||['chosen','draw','enroll'].includes(e.kind)||m&&e.start>=m.revealedAt&&$('queue').querySelector('.active small')?.textContent.includes('선정 대기'))queue(id);
  active=id;
  $('nowstage').textContent=m?.title||head[e.kind];
  $('kind').textContent=m?m.title:head[e.kind];
  const showName=m&&!['draw','enroll'].includes(e.kind);
  $('gameName').textContent=showName?m.name:e.kind==='lobby'?'참가자 확인':m?head[e.kind]:'';
  $('players').textContent=m?m.players.length+'명'+(showName&&m.variant?'　·　'+m.variant:''):'';
  $('footReady').hidden=e.kind!=='lesson';
  if(e.kind!=='game')visual.innerHTML='';
  ribbon(e);
 }
 const set=html=>{if(visual.dataset.last!==html||changed){visual.innerHTML=html;visual.dataset.last=html}};
 if(e.kind==='lobby'||e.kind==='enroll'||e.kind==='wait'){
  const join=e.kind==='enroll',intro=e.kind==='lobby',ids=intro?e.lobby:join?e.ids:m.players;
  const times=intro?e.ready:join?e.when:m.gate.times.map(v=>v-m.lesson);
  const limit=intro?e.limit:join?60000:m.gate.limit;
  remaining=limit-dt;show='';
  const number=countLabel(times,dt);
  if(!join)line=intro?
   (dt<12000?'휴대폰에서 준비를 눌러 주세요. 준비가 끝나는 대로 오늘의 참가자를 확정하겠습니다.':remaining<=30000?'마감까지 30초입니다. 준비를 누르지 않은 분은 제외하고 시작하겠습니다.':'아직 '+(ids.length-number)+'명이 준비하지 않았습니다. 마감 전에 준비 버튼을 눌러 주세요.'):
   (remaining<=30000?'준비 시간이 30초 남았습니다. 이제 자리에 앉아 주세요.':dt<11000?'함께할 분들 가까이에 앉아 주세요. 지금부터 최대 '+limit/60000+'분간 기다리겠습니다.':'아직 '+(ids.length-number)+'명이 준비 중입니다. 준비를 마쳤다면 버튼을 눌러 주세요.');
  set(rosterPanel(ids,times,dt,limit,join));
 }else if(e.kind==='intro'){
  if(changed)set(standing(e.headline,e.splash?run.plan.n+'명의 플레이어 · 단 한 명의 우승자':e.layout?'마지막 두 명은 결승에서 만납니다.':'',e.layout?'<div class="lab-layout">'+e.layout.map(x=>'<b>'+esc(x)+'</b>').join('')+'</div>':'',!!e.splash));
 }else if(e.kind==='count'){
  line='잠시 후 시작합니다.';show='';set('<div class="lab-intro"><div class="lab-count">'+Math.max(1,Math.ceil(remaining/1000))+'</div></div>');
 }else if(e.kind==='draw'){
  const u=Math.max(0,dt-e.spinAt),r=Math.min(1,u/4150),k=Math.floor((2*r-r*r)*32);
  const items=e.pool.map((id,j)=>'<li class="'+(e.spinning&&u>0&&(r>.955?id===m.id:j===k%e.pool.length)?'lit':'')+'"><b>'+esc(names(id))+'</b></li>').join('');
  set('<section class="game deal-draw"><div class="lab-kicker">'+(e.spinning?'추첨 후보　'+e.pool.length+'종':'지정 종목')+'</div><h2>'+(e.spinning?'이번 경기는 무엇일까요?':m.kind==='tie'?'앞 경기 동점으로 추가 대결':m.kind==='revival'?'참가 인원에 맞춘 부활전':'이번 경기의 종목')+'</h2><ul class="deal-cards">'+items+'</ul><p class="hint">출전　'+m.players.join(' · ')+'</p></section>');
  if(e.spinning&&u>0&&playing&&lastSound!==e&&speed<=2&&wheel&&!muted){lastSound=e;wheel.currentTime=u/1000;wheel.playbackRate=speed;wheel.play().catch(()=>{});}
 }else if(e.kind==='chosen'){
  if(changed)set(standing(m.name,(m.kind==='main'&&m.repeat>1?'현재 인원에 맞는 새 종목이 없어 다시 선정했습니다. ':'')+m.rule,'<div class="lab-layout"><b>'+m.players.length+'명</b>'+(m.variant?'<b>'+esc(m.variant)+'</b>':'')+(m.repeat>1?'<b>'+(m.kind==='revival'?'조별 동일 규칙':m.repeat+'번째 편성')+'</b>':'')+'</div>',true));
 }else if(e.kind==='lesson'){
  if(changed)drawLesson(visual,m.id,m.players,m.config,m.guide,e.scene,dt);
  else tick(visual,dt);
  const n=countLabel(m.gate.times,position-m.lessonAt);
  const ready='설명 중 준비　'+n+' / '+m.players.length+'명';
  if($('footReady').dataset.key!==ready){
   $('footReady').dataset.key=ready;
   $('footReady').innerHTML='<div class="lab-row"><b>'+ready+'</b><span class="lab-muted">'+(n===m.players.length?'설명이 끝나면 바로 시작합니다.':'규칙을 이해했다면 미리 준비를 누르세요.')+'</span></div>'+meter(n,m.players.length);
  }
  line=m.rule;show='설명 '+clock(m.readyAt-position,true);
 }else if(e.kind==='go'){
  if(changed)set(standing(m.ready===m.gate.limit?'준비 시간 종료':'전원 준비 완료',m.players.join(' · ')));
 }else if(e.kind==='game'){
  const j=indexAt(m.game.frames,'at',dt),frame=m.game.frames[j];
  if(j!==frameIndex){
   frameIndex=j;
   const note=drawGame(visual,m.id,m.players,m.config,frame.view,START+dt);
   voiceText=frame.warning?frame.note:note||frame.note||m.rule;
   ribbon(e);
  }else tick(visual,START+dt);
  line=voiceText;show=m.id==='time-auction'?'입찰 시간 비공개':'진행 '+clock(dt);
 }else if(e.kind==='result'){
  if(changed){
   const res={unranked:[],rewards:[],...m.game.res,eliminated:m.removed.filter(x=>m.players.includes(x))};
   set('<div class="lab-result"><div class="lab-outcome">'+esc(m.outcome)+'</div><div class="results-line">생존 '+m.alive.length+'명　'+m.alive.join(' · ')+'</div>'+resultHtml({name:m.name,res},id=>id)+auctionAudit(m)+'</div>');
  }
  line=m.kind==='final'?m.outcome+'. 축하드립니다.':m.returned.length?m.returned.join(', ')+' 님이 본선에 복귀합니다.':m.removed.length?'이번 경기 탈락자는 '+m.removed.join(', ')+' 님입니다.':m.outcome;
 }else if(e.kind==='winner'){
  if(changed)set(standing(run.champion+' 우승',run.plan.n+'명 참가 · '+run.matches.length+'경기 · '+fmt(run.total),'<div class="lab-layout"><b>결승　'+run.matches.at(-1).players.join(' vs ')+'</b></div>',true));
  show='';
 }
 if($('caption').textContent!==line)$('caption').textContent=line;
 $('ticker').textContent=show;
 const blind=e.kind==='game'&&m?.id==='time-auction';
 $('scrub').parentElement.hidden=blind;
 $('stamp').textContent=blind?'':clock(position);$('scrub').value=blind?m.playAt:position;
}
function pauseWheel(){if(wheel)wheel.pause();lastSound=null;}
function stop(){
 playing=false;pauseWheel();$('topPlay').textContent=$('play').textContent=position>=run?.total?'▶ 다시 시작':position?'▶ 계속':'▶ 게임 시작';
}
function seek(t){
 pauseWheel();position=Math.max(0,Math.min(run.total,t));wall=performance.now();current=null;
 render();if(!playing)stop();
}
// In review mode preserve dialogue, the draw, and the start count. Skip only
// long stretches of unrevealed choices and waits, stopping at each scene.
function reviewPosition(elapsed){
 const e=current,dt=position-e.start;
 let factor=1;
 if(['lobby','wait','enroll'].includes(e.kind)){
  const threshold=(e.limit||run.matches[e.match]?.gate.limit||0)-30000;
  const warning=e.kind!=='enroll'&&dt>=threshold&&dt<threshold+4200;
  if(dt>5800&&!warning&&e.end-position>1500)factor=24;
 }
 if(e.kind==='game'){
  const m=run.matches[e.match],frame=m.game.frames[frameIndex];
  const v=frame.view;
  const left=(v.deadline||0)-START-dt;
  if(dt>3000&&v.phase!=='gap'&&!(left>26200&&left<=30000&&['pick','submit'].includes(v.phase))){
    factor=['show','reveal','result'].includes(v.phase)?4:24;
  }
 }
 return Math.min(e.end,position+elapsed*factor);
}
function loop(now){
 if(playing&&now-clockStamp>=30){
  clockStamp=now;
  const elapsed=Math.max(0,now-wall);
  if(gameSpeed){
    const dt=position-current.start, match=run.matches[current.match];
    const nativeCount=match&&['two-thirds','lone-number','trust-pairs','price-market'].includes(match.id)&&match.game.phases.gap>=3000;
    const accelerated=current.kind==='game'&&(!nativeCount||dt>=3000);
    position=Math.min(current.end,position+elapsed*(accelerated?gameSpeed:1));
  }else position=autoSpeed?reviewPosition(elapsed):Math.min(run.total,position+elapsed*speed);
  wall=now;
  try{render();}catch(error){stop();$('msg').textContent='표시 오류 · '+error.message;$('msg').hidden=false;console.error(error);}
  if(position>=run.total)stop();
 }
 requestAnimationFrame(loop);
}
function play(){
 if(!run)return;
 if(playing){stop();return;}
 if(position>=run.total)seek(0);
 playing=true;$('topPlay').textContent=$('play').textContent='Ⅱ 일시정지';wall=performance.now();
}
function move(forward){
 const i=run.events.indexOf(current);
 if(current.kind==='game'){
  const m=run.matches[current.match],frames=m.game.frames;
  let j=frameIndex+(forward?1:-1);
  while(frames[j]&&frames[j].at===frames[frameIndex].at)j+=forward?1:-1;
  if(frames[j]&&frames[j].at<m.play&&frames[j].at!==frames[frameIndex].at){seek(m.playAt+frames[j].at);return;}
 }
 seek(run.events[i+(forward?1:-1)]?.start??(forward?run.total:0));
}
function openReport(which,howMany){
 stop();$('detailTitle').textContent=which?'한 경기씩 10회 비교':'경기별 시간';
 $('detailBody').innerHTML=which?comparisons(run,which,howMany):report(run);
 if(!panel.open)panel.showModal();panel.scrollTop=0;
}
function noteEntry(){
 const m=run.matches[current.match];
 const who=run.plan.n+'명 · 재생 번호 '+options.seed+' · 목표 '+options.target+'분 · '+levels[options.profile];
 const where=[m?.title,m?.name,head[current.kind],current.kind==='lesson'?(current.scene+1)+'쪽':''].filter(Boolean).join(' · ');
 const blind=current.kind==='game'&&m?.id==='time-auction';
 const at=blind?m.playAt:position;
 const stamp=blind?'시간 경매 시작':clock(at);
 return {at,stamp,who,where,opts:{...options},line:current.kind==='lesson'?m.guide[current.scene].text:$('caption').textContent};
}
function notePanel(){
 stop();const n=noteEntry();
 $('memoAt').textContent=n.who+' / '+n.stamp+' / '+n.where+'　“'+n.line+'”';
 $('getNotes').disabled=!notes.length;
 $('memo').textContent='장면 메모'+(notes.length?' '+notes.length:'');
 $('myNotes').innerHTML=notes.map((row,i)=>'<article><button data-note="'+i+'">'+row.stamp+'</button> '+esc(row.where)+'<p>'+esc(row.note)+'</p></article>').reverse().join('');
 if(!$('notepad').open)$('notepad').showModal();
 $('note').focus();
}
function navigate(t){if(panel.open)panel.close();seek(t);if(innerWidth<1000)$('theater').scrollIntoView({block:'start'});}
function clearPlan(opt){for(const k of ['revive','after','first','rounds','drops','prisons'])delete opt[k];opt.mode='auto';}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('button');if(!b||b.disabled)return;
 if(b.dataset.replaySeed){
  panel.close();options.seed=Number(b.dataset.replaySeed);load();return;
 }
 if(b.dataset.act&&settings.contains(b)){
  if(boardClick(draft,b))edit();return;
 }
 if(b.hasAttribute('data-close')){b.closest('dialog').close();return;}
 if(b.dataset.note!=null){const row=notes[+b.dataset.note];$('notepad').close();options={...row.opts};load();navigate(row.at);return;}
 if(b.dataset.jump!=null){navigate(+b.dataset.jump);return;}
 switch(b.id){
  case 'memo':notePanel();break;
  case 'saveNote':{
   const note=$('note').value.trim(); if(!note){$('note').focus();break;}
   notes.push({...noteEntry(),note});$('note').value='';notePanel();break;
  }
  case 'getNotes':saveRows([['설정','시각','장면','대사','메모','초','재현 조건'],...notes.map(r=>[r.who,r.stamp,r.where,r.line,r.note,Math.round(r.at)/1000,JSON.stringify(r.opts)])],'Gambit-Notes.csv');break;
  case 'topPlay':case 'play':play();break;
  case 'reroll':options.seed=options.seed%999999+1;load();break;
  case 'openSettings':stop();draft={...options};$('advanced').open=false;edit();settings.showModal();settings.scrollTop=0;break;
  case 'applyPlay':case 'apply':settings.close();options=draft;load();if(b.id==='applyPlay'&&$('msg').hidden)play();break;
  case 'reset':draft={...defaults};edit();break;
  case 'restart':stop();seek(0);break;
  case 'back':move(false);break;
  case 'next':move(true);break;
  case 'jump':seek(run.matches.find(x=>x.start>position)?.start??run.total);break;
  case 'end':stop();seek(run.total);break;
  case 'evening':
   stop();$('detailTitle').textContent='전체 모임 10회 비교';
   $('detailBody').innerHTML='<div id="allTrials"></div>';panel.showModal();panel.scrollTop=0;
   showEvening(run,$('allTrials'));break;
  case 'timeView':openReport();break;
  case 'bench':case 'seeBench':openReport('pair10');break;
  case 'csv':download(run);break;
  case 'audio':muted=!muted;if(muted)pauseWheel();b.textContent=muted?'효과음 끔':'효과음 켬';break;
  case 'big':b.textContent=document.body.classList.toggle('cinema')?'기본 화면':'화면 확대';break;
 }
});
document.addEventListener('change',ev=>{
 const el=ev.target,key=el.id;
 if(key==='selectTest'){openReport(el.value);return;}
 if(key==='testN'){openReport($('selectTest').value,+el.value);return;}
 if(key==='spoiler'){queue(active);return;}
 if(key==='speed'){autoSpeed=el.value==='auto';gameSpeed=el.value.startsWith('game')?Number(el.value.slice(4)):0;speed=(autoSpeed||gameSpeed)?1:Number(el.value);pauseWheel();wall=performance.now();return;}
 if(el.closest('#settings')){
  draft[key]=key==='ten'?el.value==='ten':el.type==='checkbox'?el.checked:['ready','mode'].includes(key)?el.value:+el.value;
  if(key==='seed')draft.seed=Math.max(1,Math.min(999999,Math.round(draft.seed)||1));
  if(key==='miss')clearPlan(draft);

  edit();return;
 }
 if(!['n','profile','target','full','slow'].includes(key))return;
 options[key]=key==='slow'?(el.checked?'A':''):key==='profile'?el.value:key==='full'?el.checked:+el.value;
 if(key==='n'){clearPlan(options);options.miss=false;}
 load();
});
$('scrub').oninput=ev=>seek(+ev.target.value);
document.addEventListener('keydown',e=>{
 if(panel.open||settings.open||$('notepad').open||e.target.matches('input,select,textarea'))return;
 if(e.code==='Space'){e.preventDefault();play();}
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowRight');}
});
if(!wheel)$('audio').hidden=true;
load();requestAnimationFrame(loop);

