// The shared screen's own scorecard, adapted to the rehearsal's extra formats.
import { planHtml } from '../../../../ui/plan-view.js';
import { esc } from '../../../../ui/dom.js';
import { customPlan, distribution, getPlan, schedules } from './draw.js';
import { modes } from './session.js';

const actual=o=>o.n-Number(o.miss&&o.n>2);
const layout=o=>getPlan({...o,n:actual(o)});
const unique=a=>[...new Set(a)].sort((x,y)=>x-y);
function changeDrops(p,entry,delta){
  const next=p.drops.slice();
  if(entry<2||entry>p.r)return null;
  next[entry-2]-=delta;
  next[entry-1]+=delta;
  return customPlan(p,next)?.drops;
}
function canSwap(r) {return r.no>1&&!r.semi&&r.x>=6;}
function rowModel(o){
  const p=layout(o),rounds=[];
  for(const [i,{at,drop}] of p.rounds.entries()){
    rounds.push({no:i+1,x:at,k:drop,...distribution(at,i+1,drop,o.prisons)});
    if(i+1===p.after)rounds.push({revive:true,p:p.p,count:p.count,after:p.after});
  }
  if(p.semi>2)rounds.push({no:p.r+1,x:p.semi,k:p.semi-2,kind:'semi',semi:true,m:0,d:0,e:0});
  const regular=rounds.filter(r=>!r.revive);
  return {p,data:{ok:true,n:p.n,R:regular.length,rounds,entries:regular.map(r=>r.x),
    kinds:regular.map(r=>r.kind),final:o.final,revive:p.count?{after:p.after,count:p.count}:null,
    time:[0,0,0],fixedR:true}};
}
function setPlan(draft,patch){
  for(const k of ['first','after','rounds','drops','prisons'])delete draft[k];
  Object.assign(draft,patch);
}
export function boardClick(o,button){
  const {p,data}=rowModel(o), {act,r,d,after}=button.dataset,delta=+d;
  switch(act) {
    case 'plan-players':
      o.n+=delta;if(o.n===2)o.miss=false;
      delete o.revive;setPlan(o,{});break;
    case 'plan-rounds':
      setPlan(o,{rounds:p.r+delta,revive:p.count,after:p.after});break;
    case 'plan-revive-count':
      setPlan(o,{rounds:p.r,revive:p.count+delta,after:p.after});break;
    case 'plan-revive':
      setPlan(o,{rounds:p.r,revive:+after?p.count||1:0,after:+after});break;
    case 'plan-drop':case 'plan-entry':{
      const drops=changeDrops(p,act==='plan-drop'?+r+1:+r,act==='plan-drop'?-delta:delta);
      if(drops)o.drops=drops;
      break;
    }
    case 'plan-kind':{
      const prisons=new Set(o.prisons||[]);
      if(canSwap(data.rounds.find(x=>x.no===+r))){
        if(prisons.has(+r))prisons.delete(+r);else prisons.add(+r);
        o.prisons=[...prisons];
      }
      break;
    }
    case 'plan-final':o.final=o.final==='bo3'?'one':'bo3';break;
    default:return false;
  }
  return true;
}

export function drawBoard(root,o,estimate){
  const {p,data}=rowModel(o);
  const oldScroll=root.querySelector('.pl-card')?.scrollLeft||0;
  root.innerHTML=planHtml(data,{actions:false});
  const one=q=>root.querySelector(q),all=q=>[...root.querySelectorAll(q)];
  one('.sc-head .brand').textContent='THE GAMBIT';
  one('.sc-head .meta').textContent='리허설 · '+p.n+'명 확정 · '+(p.r?'일반 '+p.r+'회 + ':'')+(p.semi>2?'준결승 + ':'')+'결승';
  one('.pl-time').innerHTML='<small>예상 소요 시간</small><span id="estimate">'+esc(estimate)+'</span>';
  one('.pl-rot').remove();
  one('.sc-foot').remove();
  one('.sc-legend').innerHTML='<span>인원과 탈락 수는 ＋와 −로 조절합니다.</span><span>바꿀 수 있는 탈락 매치는 이름을 누르세요.</span><span class="pl-semi-dot">결승 칸에서 단판과 3판 2선승을 바꿀 수 있습니다.</span>';
  one('.pl-ctl .pl-val').textContent=o.n;
  const ctl=all('.pl-ctl');
  ctl[1].querySelector('.pl-lbl').textContent='결승 전 라운드';
  ctl[2].innerHTML='<span class="pl-lbl">패자부활전</span>';
  const available=schedules(p.n,p.count||1);
  const spots=unique(available.filter(q=>q.r===p.r).map(q=>q.after));
  if(!spots.length&&available.length)spots.push(layout({...o,revive:1,drops:undefined}).after);
  for(const a of [0,...spots]){
    const active=a===p.after;
    const label=a?(a===p.r?a+'R 뒤':a+'·'+(a+1)+' 사이'):'없음';
    ctl[2].insertAdjacentHTML('beforeend','<button class="btn pl-spot '+(a?'red ':'')+(active?'on':'')+'" data-act="plan-revive" data-after="'+a+'" aria-pressed="'+active+'" '+(active?'disabled':'')+'>'+label+'</button>');
  }
  const main=all('.pl-main'),side=all('.pl-side');
  for(const [i,r] of data.rounds.filter(r=>!r.revive).entries()){
    if(r.semi){
      main[i].innerHTML='<b class="pl-semi-dot">결승 진출 방식</b><span>'+esc(p.semi===3?'3인전':modes[p.mode])+'</span>';
      side[i].className='pl-side lab-semi';
      side[i].innerHTML='<b>'+r.x+'명 중 2명 진출</b><span>탈락 '+r.k+'명</span>';
    }else if(r.kind==='solo'){
      side[i].innerHTML='<span>별도 경기 없음</span>';
    }
  }
  if(p.n===2)one('.pl-card').innerHTML='<div class="lab-intro"><h2>두 사람이 바로 결승에서 만납니다.</h2><button class="btn" data-act="plan-final">'+(o.final==='bo3'?'3판 2선승':'단판')+'</button></div>';
  for(const b of all('button[data-act]')){
    const {act,r,d}=b.dataset,delta=+d;
    if(act==='plan-players')b.disabled=o.n+delta<2||o.n+delta>20;
    if(act==='plan-rounds')b.disabled=!schedules(p.n,p.count).some(t=>t.r===p.r+delta);
    if(act==='plan-revive-count')b.disabled=p.count+delta<1||!schedules(p.n,p.count+delta).length;
    if(act==='plan-entry')b.disabled=!changeDrops(p,+r,delta);
    if(act==='plan-drop')b.disabled=!changeDrops(p,+r+1,-delta);
    if(act==='plan-kind')b.disabled=!canSwap(data.rounds.find(q=>q.no===+r));
  }
  one('.pl-card').scrollLeft=oldScroll;
  return p;
}
