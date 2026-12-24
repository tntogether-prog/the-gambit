import {esc} from '../../../../ui/dom.js';
import {guide} from './stage.js';
import {bench,standard,roster,levels,readiness,speechMs,beginLine} from './session.js';
export const fmt=ms=>{const s=Math.max(0,Math.round(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60);
 return (h?h+'시간 ':'')+(m?m+'분 ':'')+s%60+'초';};
export const clock=(ms,ceil=false)=>{const s=Math.max(0,Math[ceil?'ceil':'round'](ms/1000)),pad=n=>String(n).padStart(2,'0');return (s>=3600?Math.floor(s/3600)+':':'')+pad(Math.floor(s%3600/60))+':'+pad(s%60)};
const total=(list,f=x=>x)=>list.reduce((acc,x)=>acc+f(x),0);
function grid(head,rows){return '<div class="lab-table"><table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'}
export function report(s){
 const {matches,opts,plan}=s,tot=ms=>ms?clock(ms):'—';
 const list=matches.map(m=>['<button data-jump="'+m.start+'">'+esc(m.name)+'</button><small>'+esc(m.title)+' · '+m.players.length+'명</small>',esc(m.variant||'기본 규칙'),tot(m.draw),tot(m.lesson),tot(m.ready),tot(m.cue),'<button data-jump="'+m.playAt+'">'+tot(m.play)+'</button>',tot(m.result),'<strong>'+tot(m.total)+'</strong>',tot(m.end)]);
 const bundle=[];
 let last='';
 for(const m of matches){
  const k=m.kind==='revival'?'부활전':m.kind==='tie'?last:m.round?m.round+'라운드':m.kind==='final'?'결승':'준결승';
  if(k!==last){bundle.push({k,minutes:0,list:[]});last=k;}
  bundle.at(-1).minutes+=m.total;bundle.at(-1).list.push(m.name);
 }
 const first=matches.find(x=>x.removed.length),rv=matches.find(x=>x.kind==='revival');
 return '<div class="lab-toolbar"><button id="csv">진행 기록 CSV 저장</button><button id="seeBench">종목별 10회</button></div>'+
 '<p>'+plan.n+'명 · 재생 번호 '+opts.seed+' · '+levels[opts.profile]+' · '+matches.length+'경기 ('+new Set(matches.map(x=>x.id)).size+'종) · 가상 경과 <b>'+fmt(s.total)+'</b> / 목표 '+fmt(opts.target*60000)+'</p>'+
 '<p>입장과 개회 안내 '+fmt(s.opening)+' + 전체 경기 '+fmt(total(matches,m=>m.total))+' + 우승 발표 '+fmt(s.closing)+'. '+(rv?'첫 탈락 발표가 끝나고 부활전 신청까지 '+fmt(rv.start-first.end)+'입니다.':'')+'</p>'+
 '<details><summary>라운드별 합계 보기</summary>'+grid(['구분','종목 순서','합계'],bundle.map(r=>[r.k,esc(r.list.join(' → ')),fmt(r.minutes)]))+'</details>'+
 '<h3 style="margin-top:14px">경기별 시간　<small>종목은 추첨으로, 플레이 시간은 경기로 이동합니다.</small></h3>'+
 grid(['종목','적용 조건','추첨·안내','설명','추가 준비','출발','플레이','결과','합계','누적'],list)+
 '<p>설명 중에 준비를 마친 시간은 따로 더하지 않습니다. 출발에는 준비 완료 안내가 들어갑니다. 종목 자체의 카운트다운은 플레이에서 한 번만 셉니다. 부활전 첫 조의 안내에는 신청 1분이 포함됩니다. 동점전은 별도 경기로 표시합니다.</p>'+
 '<details><summary>입력 속도와 시간 가정</summary><p>종목별 연습 상대의 생각 시간을 기준으로 모임별 0.84~1.16배, 참가자별 0.78~1.24배의 차이를 둡니다. 초보 1.55배, 익숙함 1배, 숙련 0.63배로 적용하며 시간 경매는 처음 받은 시간을 경매 수로 나눠 입찰을 계획하고 숙련도에 따라 감각 오차를 둡니다. 실제 잔여 시간은 봇도 확인하지 못합니다. 이전 봇 옵션에서는 손을 뗄 때까지 무작위 지연을 반복합니다. 동시 제출은 서로 겹치며 마지막 제출 또는 마감까지 기다립니다. 1대1의 차례는 순서대로 더합니다.</p>'+
 '<p>일부 동시 제출 종목에 인원수에 따른 대화와 15% 확률의 긴 협의 구간을 더합니다. A가 오래 고민하면 해당 동시 제출에서 한도의 90~99.5%를 씁니다. 상의 시간 다 쓰기를 켜면 준비 한도까지 기다리고, 적용 가능한 동시 제출은 한 사람이 마감 직전까지 씁니다. 숙련도는 응답 시간에 반영합니다. 실제 인간의 발언이나 동맹의 심리는 모델링하지 않았습니다.</p>'+
 '<p>목표를 바꾸면 추첨 후보, 판수, 시간 예산, 준결승 방식이 바뀔 수 있습니다. 실제로 계산한 시간을 강제로 맞추지 않습니다. 실전 앱의 판수·지갑·명단은 그대로입니다. 입장 90초, 설명 도중 준비 허용, 순위전, 일부 단축 종목은 이번 리허설의 설정입니다. 음성 장치나 네트워크 지연은 제외합니다.</p></details>';
}
export function download(s){
 const rows=[['재생 번호',s.opts.seed,'참가',s.plan.n,'숙련도',levels[s.opts.profile],'목표(분)',s.opts.target,'1명 지연',s.opts.slow||'없음','상의 전부',s.opts.full?'예':'아니오'],
 ['개회(초)',s.opening/1000,'마무리(초)',s.closing/1000,'전체(초)',s.total/1000],
 ['순서','구분','종목','조건','참가','추첨 및 안내(초)','설명(초)','추가 준비(초)','출발(초)','플레이(초)','판정(초)','합계(초)','누적(초)','결과','탈락','복귀','생존','입력 수','경기 추첨값']];
 for(const m of s.matches)rows.push([m.index+1,m.title,m.name,m.variant,m.players.join(' '),...[m.draw,m.lesson,m.ready,m.cue,m.play,m.result,m.total,m.end].map(x=>x/1000),m.outcome,m.removed.join(' '),m.returned.join(' '),m.alive.join(' '),m.game.actions,m.gameSeed]);
 rows.push(['우승',s.champion]);saveRows(rows,'Gambit-'+s.plan.n+'p-'+s.opts.seed+'.csv');
}
export function saveRows(rows,name){
 const text=rows.map(r=>r.map(v=>'"'+String(v).replace(/^[+=@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
 const a=document.createElement('a');a.download=name;
 const url=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}));
 a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
const tests=[['첫 모임','novice','',false],['익숙한 모임','regular','',false],['숙련자','expert','',false],['익숙함 + A 지연','regular','A',false],['상의 전부 사용','regular','',true]];
export function benchmark(id,players,config){
 return tests.map(([label,profile,slow,full])=>{
  const series=Array.from({length:10},(_,i)=>bench(id,players,config,profile,slow,full,i+1));
  const sorted=series.slice().sort((a,b)=>a-b);
  return {label,series,min:sorted[0],max:sorted.at(-1),mean:total(series)/10,median:(sorted[4]+sorted[5])/2};
 });
}
export function comparisons(s,which='pair10',howMany=s.plan.n){
 const n=Math.min(20,Math.max(8,howMany)), opts=[['pair10','평균의 3분의 2 10판 + 흑과 백 두 경기'],['pair8','평균의 3분의 2 8판 + 흑과 백 두 경기'],...s.matches.map((m,i)=>[String(i),m.title+' · '+m.name+' ('+m.players.length+'명)'])];
 const m=s.matches[Number(which)],ten=which==='pair10';
 const lines=m?[[m.name,m.id,m.players,m.config]]:[['평균의 3분의 2','two-thirds',roster(n),standard('two-thirds',ten)],['흑과 백','black-white',['A','B'],standard('black-white')],['흑과 백 II','black-white-2',['C','D'],standard('black-white-2')]];
 const data=lines.map(([name,id,p,c])=>benchmark(id,p,c));
 const practice=lines.map(([name,id,players,config],i)=>{
   const lesson=m?m.lesson:total(guide(id,players,config),frame=>frame.ms);
   return tests.map(([,profile,slow,full],t)=>data[i][t].series.map((play,index)=>{
     const gate=readiness({...s.opts,profile,slow,full},players,lesson,'practice-'+i+'-'+(index+1),s.opts.wait*1000);
     const cue=speechMs(beginLine(gate))+(m?m.cue-speechMs(beginLine(m.gate)):id==='two-thirds'?0:3000);
     return {lesson,wait:gate.wait,cue,play};
   }));
 });
 const overall=tests.map(([label],t)=>{
   const avg=k=>total(practice,l=>total(l[t],row=>row[k]))/10;
   const metrics=['lesson','wait','cue','play'].map(avg);
   return [label,...metrics.map(x=>clock(x)),'<strong>'+clock(total(metrics))+'</strong>'];
 });
 const body=tests.map(([label],i)=>{
  const all=Array.from({length:10},(_,j)=>total(data,d=>d[i].series[j])).sort((a,b)=>a-b);
  return [label,...(m?[]:data.map(d=>clock(d[i].mean))),'<strong>'+clock(total(all)/10)+'</strong>',clock((all[4]+all[5])/2),clock(all[0]),clock(all.at(-1))];
 });
 const single=tests.map(([label],i)=>[label,...Array.from({length:10},(_,j)=>clock(total(data,d=>d[i].series[j])))]);
 return '<p>같은 규칙과 인원으로 조건마다 독립적인 10경기를 돌렸습니다. 순수 플레이에 포함되는 제출·차례·마감·공개까지 셉니다. 입장, 딜러 설명, 사전 준비, 최종 발표는 제외합니다.</p>'+
 '<div class="lab-toolbar"><select style="max-width:100%" id="selectTest">'+opts.map(([k,title])=>'<option value="'+k+'" '+(k===which?'selected':'')+'>'+esc(title)+'</option>').join('')+'</select>'+(m?'':'<label>메인 참가 <select id="testN">'+Array.from({length:13},(_,i)=>'<option value="'+(8+i)+'" '+(8+i===n?'selected':'')+'>'+(8+i)+'명</option>').join('')+'</select></label>')+'</div>'+
 '<p>'+(m?esc(m.name)+' · '+m.players.length+'명 · '+esc(m.variant||'기본 규칙'):'평균의 3분의 2는 '+n+'명, '+(ten?10:8)+'판입니다. 1대1 두 경기를 순서대로 치르는 비교입니다. 각 종목은 그 열의 평균을 표시합니다.')+'</p>'+
 grid(['조건',...(m?[]:['평균의 ⅔','흑과 백','흑과 백 II']),'전체 평균','중앙값','최단','최장'],body)+
 '<h3>설명과 준비까지 얼마나 걸릴까?</h3><p>설명을 듣는 동안 누른 준비는 중복해서 더하지 않습니다. 준비 한도는 경기당 '+s.opts.wait/60+'분입니다. 추첨, 참가 신청, 경기 뒤 발표는 제외합니다. '+(m?'선택한 경기의 설명 장면을 적용했습니다.':'각 종목을 처음 설명하는 조건이며 대진별 탈락 공지는 제외했습니다.')+'</p>'+
 grid(['조건','설명','추가 준비','출발','플레이','포함 평균'],overall)+
 '<h3>회차별 플레이 시간</h3>'+grid(['조건',...Array.from({length:10},(_,i)=>i+1+'회')],single)+
 (!m?'<p>느린 A는 A가 출전한 평균의 3분의 2와 흑과 백에만 영향을 줍니다. 평균의 3분의 2 한 경기의 플레이 한도는 '+(ten?'10판 × 150초 + 공개 9회 × 20초 + 카운트다운 3초로 28분 3초':'8판 × 150초 + 공개 7회 × 20초 + 카운트다운 3초로 22분 23초')+'입니다.</p>':'')+
 '<p>종목별 실험은 항상 같은 10가지 조건으로 반복합니다. 입력 속도의 차이를 가정한 모의 결과입니다. 실제 참가자 기록이 쌓이면 이 값과 대조할 수 있습니다.</p>';
}

