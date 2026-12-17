import { Trial } from './G-1218-013400-session.mjs';
import { exchange, countReady, cut, remaining, spectatorPoker } from './G-1218-013400-rules.mjs';
import { GAMES } from '../../../../core/registry.js';
import { CONFIG } from '../../../../config.js';
const cases=[];
const expect=(ok,label)=>{if (!ok) throw new Error(label); cases.push(label);};
function blocked(fn) {try{fn();return false;} catch{return true;}}
const players=[{id:'A',name:'가온'},{id:'B',name:'예은'}];
const start=id=>GAMES.get(id).createState({players,now:0,seed:29,config:CONFIG.games[id]});
export function audit() {
  const t=new Trial(6,{games:CONFIG.games});
  t.advance();
  const m=t.d.mix,k=m.key;
  const code=id=>m.codes[id].code;
  expect(!('codes' in t.shared().mix) && !t.personal('guest').mix,'공개·늦은 입장에 개인 번호 없음');
  expect(t.personal('guest').status==='초대 관전자','늦은 참가자의 자리 고정');
  expect(blocked(()=>t.input('P1',k-1,code('P2'))) && blocked(()=>t.input('P1',k,code('P1'))),'지난 화면과 자기 번호 거절');
  t.input('P1',k,code('P2'));
  expect(!t.personal('P1').mix.met.length && blocked(()=>t.input('P1',k,code('P2'))),'단방향 및 중복 입력 미인정');
  expect(blocked(()=>t.input('P1',k,'ready')),'만남 전 준비 차단');
  t.input('P2',k,code('P1'));
  expect(t.personal('P2').mix.met.length===1 && blocked(()=>t.input('P2',k,'ready')),'한 명만 만난 경우');
  for(let j=0;j<5;j++) exchange(m,'P5',k,'0000',0);
  expect(exchange(m,'P5',k,code('P4'),1000).includes('잠시') && !exchange(m,'P5',k,code('P4'),31000),'잘못된 번호 연속 5회 제한과 복원');
  for(const a of m.ids.slice(0,4)) for(const b of m.ids.slice(0,4)) if (a!==b && !m.codes[a].entered.includes(b)) t.input(a,k,code(b));
  for(const id of ['P1','P2','P3','P3']) t.input(id,k,'ready');
  expect(t.d.stage==='mix' && countReady(m)===3,'6명 중 3명 및 준비 중복은 과반 미달');
  t.input('P4',k,'ready');
  expect(t.d.stage==='route' && !t.personal('P4').mix && blocked(()=>t.input('P1',k,'ready')),'4명 과반 후 만료');
  t.enterRules('price-market'); t.begin(true); t.tick(4);
  const before=JSON.stringify(t.s.game.st);
  t.online('P1',false); t.tick(40);
  expect(before===JSON.stringify(t.s.game.st) && t.aliveIds().length===6 && blocked(()=>t.pause(false)),'연결 끊김으로 승패를 정하지 않음');
  t.online('P1',true);t.pause(false);t.tick(3);
  expect(t.d.stage==='play' && !t.s.paused,'같은 자리에서 재개');
  t.requestHelp('P1',t.d.version);
  expect(t.s.paused && blocked(()=>t.confirmDeparture('P2',t.d.version)),'도움 요청과 다른 사람 퇴장 차단');
  t.confirmDeparture('P1',t.d.version);
  expect(t.personal('P1').status.includes('탈주') && !t.personal('P1').view && t.aliveIds().length===5 && !t.s.eve.games && t.d.stage==='play','탈주 확정 후 원래 경기 유지');
  t.tick(30000);
  expect(t.s.eve.out.P1.by==='departure' && !t.d.outcome.side.includes('P1') && !t.d.outcome.out.includes('P1'),'탈주와 승부 탈락 분리');
  expect(t.d.outcome.side.length===4 && t.d.outcome.side.every(id=>t.personal(id).status==='감옥동으로 이동'),'감옥동 명단별 이동 안내');
  t.advance();
  expect(t.d.match.role==='prison' && t.s.gb.pending,'메인 뒤 미정산');
  t.enterRules();t.begin(true);
  const uid=t.d.match.players[0],observer=t.aliveIds().find(id=>!t.d.match.players.includes(id));
  t.requestHelp(uid,t.d.version);
  expect(blocked(()=>t.confirmDeparture(uid,t.d.version)) && t.s.paused && !t.s.eve.out[uid],'탈락전 도중 기권 요청에 자동 탈락 금지');
  expect(!t.personal(observer).view && !t.personal('P1').view,'생활동 및 중도 종료자의 개인 패 없음');
  t.pause(false);t.tick(30000);
  expect(t.d.outcome.out.length===2 && t.s.eve.games===2,'순위에서 실제 두 명 탈락');
  t.advance();
  expect(t.s.gb.log.filter(x=>x.k==='settle').length===1 && t.aliveIds().length===3 && blocked(()=>t.advance()),'정산 한 번, 다음 단계 중복 거절');
  expect(t.d.stage==='confirm' && t.d.change.tail[0].x===3 && t.s.eve.games===2,'두 경기 뒤 다음 라운드부터만 재편성');
  t.confirmChange();
  expect(!t.personal('P1').mix && t.d.mix.quorum===3 && !t.people.some(id=>Object.values(m.codes).map(x=>x.code).includes(t.personal(id).mix.code)),'새 인원 과반 및 코드 재발급');
  const group=['A','B','C','D'], r={rankings:[{rank:1,ids:['A']},{rank:2,ids:['B','C']},{rank:4,ids:['D']}]};
  expect(!cut(group,r,[2,2]).ok && !cut(group,r,[2,2],[['A','C']]).ok && !cut(group,r,[2,2],[['B','B']]).ok,'동점 자동 분리·엉뚱한 참가자·중복 거절');
  expect(cut(group,r,[2,2],[['C','B']]).groups[0].join('')==='AC' && r.rankings[1].ids.join('')==='BC','동점 당사자만 외부 재대결 순서 반영, 원래 공동 순위 보존');
  expect(!cut(group,{rankings:[{rank:1,ids:['A']}]},[2,2]).ok,'누락 순위 거절');
  for (const n of [0,1,3]) {
    const tail=remaining(5+n,[{kind:'death'},{kind:'prison'}],3);
    expect(tail && tail[0].x===5+n && tail.reduce((a,b)=>a-b.k,5+n)===2,'부활 '+n+'명 재편성');
  }
  const poker=GAMES.get('indian-poker'), st=start('indian-poker');
  const act=(s,a,now)=>poker.applyAction(s,s.cur,{h:s.hand,k:s.k,...a},{now});
  expect(spectatorPoker(poker.publicView(st)).length===0 && poker.playerView(st,'A').see===st.card.B && !poker.playerView(st,'guest').see,'베팅 중 상대 패만 보임');
  act(st,{t:'fold'},1000);
  expect(poker.publicView(st).show.cards===null && !spectatorPoker(poker.publicView(st)).length,'포기 판 패 비공개');
  const show=start('indian-poker');
  act(show,{t:'raise',n:1},1000);act(show,{t:'call'},2000);
  expect(spectatorPoker(poker.publicView(show)).length===2,'공개 승부에서만 양쪽 패');
  const mo=GAMES.get('nine-mens-morris'), b=Array(mo.POINTS.length).fill(null);
  for (const i of mo.LINES[0]) b[i]=1;
  expect(!mo.removable(b,0).length,'모리스 상대 말이 모두 밀 안이면 포획 생략');
  const h=GAMES.get('hexagon'), hx=start('hexagon');
  h.onTimer(hx,h.timers(hx)[0].id,{now:hx.memoUntil});
  // 무응답 90초를 넘기지 않게 중간에 틀린 답을 3회 낸다.
  const end=hx.boardEnd;
  for (const now of [end-220000,end-140000,end-60000]) {
    h.applyAction(hx,'B',{t:'buzz',b:hx.bi},{now});
    h.applyAction(hx,'B',{t:'name',cells:[0,1,18],b:hx.bi},{now:now+500});
  }
  h.applyAction(hx,'A',{t:'buzz',b:hx.bi},{now:end-1});
  const ans=h.applyAction(hx,'A',{t:'name',b:hx.bi,cells:hx.lines[0].split('-').map(Number)},{now:end+9000});
  expect(ans.ok && hx.score.A===1,'헥사곤 5분 1ms 전 버저 후 9초 뒤 정답 인정');
  const hp=GAMES.get('hit-stay'), hs=hp.createState({players:[...players,{id:'C',name:'다온'}],seed:1,config:{role:'semi',chipBonus:{A:3,B:2,C:1}},now:0});
  expect(hs.semi && hs.cfg.maxHands===80 && hs.cfg.anteEvery===10,'힛스테이 기본 상한과 판돈 주기 유지');
  const po=GAMES.get('point-omok'), times=[];
  for(let seed=1;seed<=6;seed++) {
    const z=po.createState({players,seed,config:CONFIG.games['point-omok'],now:0});
    let at=0,c=0;
    while(!po.isOver(z) && ++c<=10000) {
      const timer=po.timers(z)[0];at=timer.at;po.onTimer(z,timer.id,{now:at});
    }
    times.push(at);
  }
  expect(times.every(at=>at===27024000),'포인트 오목 양쪽 무입력 6회 모두 7시간 30분 24초');
  return cases;
}
console.log(audit());
