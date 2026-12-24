import { rehearsal, levels } from './session.js';
import { clock, fmt } from './report.js';

// Only aggregate elapsed times. Each match belongs to exactly one play column.
export function summary(run) {
  const r={seed:run.opts.seed, count:run.matches.length, total:run.total,
    main:0, side:0, revival:0, finals:0, ties:0, tiebreak:0, briefing:0, wait:0, other:run.opening+run.closing};
  for(const m of run.matches){
    if(m.kind==='tie'){r.ties++;r.tiebreak+=m.play;}
    else if(m.kind==='main')r.main+=m.play;
    else if(m.kind==='revival')r.revival+=m.play;
    else if(m.kind==='semi'||m.kind==='final')r.finals+=m.play;
    else r.side+=m.play;
    r.briefing+=m.lesson;
    r.wait+=m.ready;
    r.other+=m.draw+m.cue+m.result;
  }
  return r;
}

function render(rows,s){
  const {target,profile,slow,full,wait,ready}=s.opts;
  const limit=target*60000;
  const sorted=rows.map(r=>r.total).sort((a,b)=>a-b);
  const mean=key=>rows.reduce((n,r)=>n+r[key],0)/rows.length;
  const over=rows.filter(r=>r.total>limit).length;
  const tieDays=rows.filter(r=>r.ties).length;
  const conditions=[s.plan.n+'명',levels[profile],slow?'A 지연':'',full?'상의 시간 전부 사용':
    ready==='early'?'설명 중 전원 준비':ready==='late'?'늦게 준비하는 사람 포함':'준비 속도 무작위','준비 한도 '+wait/60+'분'].filter(Boolean);
  const reservation=sorted.filter(ms=>ms>180*60000).length;
  const columns=['재생 번호','총시간','경기 수','메인','탈락전','부활전','준결승·결승','동점전','설명·준비','기타'];
  const time=ms=>ms?clock(ms):'—';
  return '<p>'+conditions.join(' · ')+'</p>'+
    '<h3>평균 '+fmt(mean('total'))+'　·　목표 '+target+'분 초과 '+over+'회 / 10회</h3>'+
    '<p>중앙값 '+clock((sorted[4]+sorted[5])/2)+'　·　최단 '+clock(sorted[0])+'　·　최장 '+clock(sorted[9])+'</p>'+
    (target===180?'':'<p>모임 시간을 3시간으로 잡으면 이번 10회 중 '+(10-reservation)+'회가 그 안에 끝났습니다. 별도 휴식은 제외했습니다.</p>')+
    '<p>메인 매치에 평균 <strong>'+fmt(mean('main'))+'</strong>, 감옥동과 데스매치에 평균 <strong>'+fmt(mean('side'))+'</strong> 걸렸습니다.</p>'+
    '<p>한 모임에서 규칙 설명은 평균 '+fmt(mean('briefing'))+', 설명이 끝난 뒤 추가 준비는 평균 '+fmt(mean('wait'))+' 걸렸습니다. '+
      (tieDays?'동점전이 열린 '+tieDays+'회에는 동점전 플레이만 평균 '+fmt(mean('tiebreak')*rows.length/tieDays)+' 걸렸습니다.':'동점전이 열린 모임은 없었습니다.')+'</p>'+
    '<p>첫 줄이 현재 대진입니다. 번호를 누르면 해당 대진을 다시 볼 수 있습니다.</p>'+
    '<div class="lab-table"><table><thead><tr>'+columns.map(c=>'<th scope="col">'+c+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(r=>'<tr><td><button type="button" data-replay-seed="'+r.seed+'" aria-label="'+r.seed+'번 대진 다시 보기">'+r.seed+'번</button></td>'+
      '<td><strong>'+clock(r.total)+'</strong>'+(r.total>limit?' <small>목표 초과</small>':'')+'</td><td>'+r.count+'</td>'+
      [r.main,r.side,r.revival,r.finals].map(ms=>'<td>'+time(ms)+'</td>').join('')+
      '<td>'+(r.ties?r.ties+'경기 · '+clock(r.tiebreak):'—')+'</td><td>'+clock(r.briefing+r.wait)+'</td><td>'+clock(r.other)+'</td></tr>').join('')+
    '</tbody><tfoot><tr><th>평균</th><th>'+clock(mean('total'))+'</th><th>'+mean('count').toFixed(1)+'</th>'+
      [mean('main'),mean('side'),mean('revival'),mean('finals'),mean('tiebreak'),mean('briefing')+mean('wait'),mean('other')].map(v=>'<th>'+time(v)+'</th>').join('')+
      '</tr></tfoot></table></div>'+
    '<p>메인부터 동점전까지는 순수 플레이 시간입니다. 탈락전은 감옥동과 데스매치를 합쳤습니다. 기타에는 입장, 개회, 참가 신청, 추첨, 출발 안내와 결과 발표가 들어갑니다.</p>'+
    '<p>입장부터 우승 발표까지 같은 설정에서 번호만 바꿨습니다. 종목, 가상 참가자의 선택과 준비 속도가 달라질 수 있습니다. 실제 참가자의 소요 시간은 다를 수 있고 별도 휴식과 현장 질의응답은 포함하지 않습니다.</p>';
}

export async function showEvening(s,element){
  element.innerHTML='<p role="status"></p>';
  const progress=element.firstElementChild, dialog=element.closest('dialog');
  const rows=[summary(s)];
  for(let i=1;i<10;i++){
    progress.textContent='입장부터 우승까지 모의 진행 중　'+i+' / 10회 완료';
    await new Promise(resolve=>setTimeout(resolve,0));
    // Closing the dialog, reusing this panel, or starting another batch cancels this one.
    if(!progress.isConnected||element.firstElementChild!==progress||(dialog&&!dialog.open))return;
    const seed=(s.opts.seed-1+i)%999999+1;
    try {
      rows.push(summary(rehearsal({...s.opts,seed},false)));
    }catch(error){
      progress.textContent=seed+'번 모임을 마치지 못해 평균을 계산하지 않았습니다. '+error.message;
      return;
    }
  }
  element.innerHTML=render(rows,s);
}
