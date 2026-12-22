// Node에서 실제 딜러와 가상 폰으로 모임을 진행해 기록을 남긴다.
// 실행 위치는 저장소 루트. 사용법은 README.md에 있다.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const mod = p => import(pathToFileURL(resolve(p)).href);
const { World } = await mod('tests/helpers/world.js');
const { PracticeBot } = await mod('core/practice-bot.js');
const { makeRng } = await mod('core/rng.js');
const { CONFIG } = await mod('config.js');
const { GAMES } = await mod('core/registry.js');
const { defaultPlan, savedOf, check } = await mod('core/day-plan.js');
const { computeScorecard } = await mod('core/scorecard.js');
const { BUILD } = await mod('ui/dom.js');
const { guideFrames, dwell } = await mod('ui/lesson.js');
const { VIEWS } = await mod('ui/views.js');

// 저장소 루트에서 실행. 새 파일만 만들고 이전 리허설 기록은 덮어쓰지 않는다.
const [count = '17', key = '1', final = 'one', out] = process.argv.slice(2);
const n = Number(count), seed = Number(key);
const names = '다온 서우 가람 라온 나래 지안 우주 유나 시온 하늘 이든 도윤 은호 수현 민재 보라 윤슬 해솔 다희 주원'.split(' ');
assert.ok(Number.isInteger(n) && n >= 5 && n <= names.length);
assert.ok(['one','bo3'].includes(final));
const {seats}=await mod('core/dealer.js');
const options = JSON.parse(process.env.OPTIONS || '{}');
const {rev,rounds,kinds,entries,cutSec=900,slim=false,pace=75,speed=1,trim=false}=options;
const plan=entries ? check({n,R:entries.length,revive:rev||null,picked:kinds||null,final,fixedR:true,entries})
                   : defaultPlan(n,rounds||null,rev||null,kinds||null,final);
const pool=['black-white','black-white-2','twelve-janggi','laser-janggi','monorail','indian-poker','double-sided-poker','gyeol-hap','hexagon','color-link'];
const quick=pool.slice(0,5);
const prison=['russian-roulette','sniper-holdem','time-auction','piggy-bank','heavy13','formula-tower','gradation'];
globalThis.fieldInclude=(kind,id,n0)=>{
  if(kind==='prison'&&options.simple)return n0===6?id==='russian-roulette':id==='heavy13';
  if(kind==='prison' && slim)return prison.includes(id);
  if(kind==='death' && slim)return (options.quick?quick:pool).includes(id);
  if(kind==='final' && slim)return (options.fullFinal?pool.slice(5):pool).includes(id);
  if(kind==='main' && trim && id==='time-auction')return false;
  return true;
};
globalThis.reentry=(engine,now)=>{
  const s=engine.s,d=s.dealer;
  const eligible=Object.keys(s.eve.out).sort();
  const who=makeRng(3130000+seed*47+n).pick(eligible);
  const nextIndex=d.step.index+2;
  assert(plan.rounds[nextIndex-1].revive && plan.rounds[nextIndex-1].p===eligible.length);
  const field=engine.activeIds().filter(u=>u===who||!s.eve.out[u]);
  const next=seats(plan,nextIndex,field);
  assert(!next.issue,next.issue);
  d.next=next;
  delete d.issue;
  d.testRv=who;d.testOut=eligible;d.until=Math.max(now,engine.conn.serverNow())+20000+480000;
};
const configs={
  'time-auction':{budgetMs:120000,rounds:12},heavy13:{rounds:7},
  'piggy-bank':{maxTurns:12}, 'sniper-holdem':{maxHands:options.sniper||4},'formula-tower':{maxProblems:6},'gradation':{maxMatches:3},
  'twelve-janggi':{maxMoves:50,drawLimit:1},'laser-janggi':{maxPlies:60,rematches:0},'color-link':{need:1},
  'gyeol-hap':{mainBoards:4,extBoards:1},hexagon:{mainBoards:4,extBoards:1},'indian-poker':{maxHands:12},'double-sided-poker':{maxHands:10},
};
const orig=structuredClone(CONFIG.games);
const setCfg=(kind,id,players)=>{
 const cfg=structuredClone(orig[id]);
 if(kind==='semi')cfg.cutSec=cutSec;
 if(slim && ['prison','death','final'].includes(kind))Object.assign(cfg,configs[id]||{});
 if(trim && kind==='main'){
    if(id==='two-thirds'){cfg.rounds=options.tt10?10:8;cfg.pickMs=options.tt10?150000:75000}
    if(id==='trust-pairs'){cfg.rounds=Math.min(players%2?players:players-1,10);cfg.pickMs=75000;}
    if(id==='lone-number')cfg.pickMs=75000;
    if(n>=15){
     if(id==='lone-number')cfg.rounds=8;
     if(id==='trust-pairs')cfg.rounds=Math.min(8,cfg.rounds);
    }
    if(id==='price-market')cfg.pickMs=75000;
    if(id==='bluff-relay')cfg.laps=2;
    if(id==='heavy13')cfg.rounds=7;
 }
 CONFIG.games[id]=cfg;
 return cfg;
};
assert.ok(plan.ok,plan.reason);
assert.ok(Number.isSafeInteger(seed) && seed > 0);
const w=new World({seed,cfg:CONFIG});
await w.openRoom();
for (let i = 0; i < n; i++) await w.addPhone(names[i]);
const name = uid => w.phone(uid).name;
const bots = w.phones.map((p, i) => new PracticeBot({session:p.session, rng:makeRng(seed * 100+i+1), name:p.name}));

// 기본 속도에서 아래 조건에 따라 생각 시간을 조정한다. 꺼진 실기기나 운영 서버에 명령을 보내지 않는다.
const tick=async(ms=250)=>{
  await w.idle(ms);
  for(const b of bots)b.tick(b.session.conn.serverNow());
  assert.notEqual(w.s.phase,'error',w.s.lastError);
  if(w.s.dealer?.issue && w.s.phase!=='result')throw Error(w.s.dealer.issue);
};
const concurrent=['two-thirds','lone-number','trust-pairs','price-market'];
for(const b of bots){
 const due=b.due.bind(b);
 b.due=(key,now,pl,deadline=null)=>{
   const game=w.s.game, role=game?.role, id=game?.id,st=game?.st;
   if(!!pace && w.s.phase==='rules' && key.startsWith('rules') && w.s.rules?.talkUntil && w.s.rules.talkAllReady) {
     if(!b.session.pub.rules?.talkMs&&now<w.s.rules.talkUntil-4000) return false;
   }
   if(!!pace && w.s.phase==='play'){
    let val=0;
    if(role==='main' && concurrent.includes(id) && st.phase==='pick'){
      const max=st.cfg.pickMs/1000;
      val=Math.min(pace,max);
      pl={...pl,range:[(val-3)*1000,(val-1.25)*1000]};
    } else if(role==='main' && id==='doubt-bet'){
      const limit=st.phase==='bet'?st.cfg.betMs:st.cfg.declareMs;
      const sec=(st.phase==='bet'?Math.min(limit/1000*.72,pace-10):Math.min(limit/1000*.6,12))*1000;
      pl={...pl,range:[sec*.8,sec]};
    } else if(role==='main' && id==='bluff-relay'){
      pl={...pl,range:pl.range.map(v=>v*1.4)};
    } else if(role==='main' && id==='heavy13' && st.phase==='submit'){
      pl={...pl,range:[45000,60000]};
    } else if(role!=='main' && speed!==1){
      pl={...pl,range:pl.range.map(v=>v*speed)};
    }
   }
   return due(key,now,pl,deadline);
 };
}
const run = async ms => { for (let t=0; t<ms; t+=250) await tick(Math.min(250, ms-t)); };
const until = async (done, cap) => {
  const start = w.sim.now;
  while (!done()) {
    if (w.sim.now-start > cap) throw Error([w.s.phase,w.s.setup?.gameId,w.s.game?.st.phase,JSON.stringify(w.s.rules),JSON.stringify(w.log)].join(' '));
    await tick();
  }
};
const cmd = (action, obj) => { const r=w.cmd(action,obj); assert.ok(r.ok,r.error||action); };
const list = a => a.map(name).join(' ');
const objective = id => GAMES.get(id).meta.name;
const report = { options, build:BUILD, n, seed, final, names:Object.fromEntries(w.phones.map(p=>[p.uid,p.name])), plan, games:[] };

// 소리·진동에 대한 봇의 응답만 본다. 진동 모터나 스피커 시험은 별도다.
await run(5000);
assert.equal(w.pub.roster.filter(p=>p.ready).length,n);
cmd('check.open');
cmd('check.sense');
await run(7500);
assert.equal(Object.keys(w.s.check.sense.got).length,n);
cmd('check.close');
await run(1500);
cmd('plan.save',{plan:savedOf(plan)});
assert.ok((await w.readyCommand('dealer.start')).ok);
assert.equal(w.s.rosterLock.members.length,n);
const t0=w.s.eve.at;
const secs=t=>Math.round((t-t0)/1000);
let champ, stopped;
const checkPhones=()=>{
  assert.ok(w.phones.every(p=>p.session.registered&&p.conn.online));
  assert.deepEqual(w.mismatches(),[]);
};

// 설명 읽기 완료는 공용 화면이 보내는 명령. 나머지 게임 전환은 딜러 타이머만 쓴다.
for (let i=1; i<=80; ++i) {
  assert.equal(w.s.phase,'setup');
  const {step,order,at,until:drawEnd} = w.s.dealer;
  const {gameId:id,picked} = w.s.setup;
  const kind=step.kind, no=step.round?.no??plan.R+1;
  const before=w.engine.aliveIds();
  const custom=setCfg(kind,id,picked.length); w.engine.gameCfg[id]=custom;
  const match={i,no,kind,id,game:objective(id),options:order.map(objective),players:picked,before,
    drawAt:secs(at),drawSec:(drawEnd-at)/1000,priorWins:step.wins};
  assert.equal(id,order.at(-1));
  assert.deepEqual(new Set(step.players),new Set(picked));
  if (kind==='main'||kind==='semi') assert.equal(before.length,plan.entries[no-1]);
  if (i>1) {
    const prev=report.games.at(-1);
    assert.equal(prev.next.kind,kind);
    assert.deepEqual(new Set(prev.next.players),new Set(picked));
    assert.deepEqual(new Set([...prev.after,...(prev.restore?[prev.restore]:[])]),new Set(before));
    assert.ok(Math.abs(match.drawAt-prev.endAt-20-(prev.restore?480:0))<=1);
  }
  await until(()=>w.s.phase==='rules',12000);
  const r=w.s.rules, cfg={...CONFIG.games[id],role:w.s.setup.role,gbEnabled:w.s.setup.gbEnabled};
  // 자막과 규칙 예시의 설정된 시간을 따른다. 브라우저의 음성 재생 길이는 모른다.
  const html=VIEWS[id].rulesHtml(picked.length,cfg);
  const caps=[...html.matchAll(/class="demo-scene" style="([^"]*)"[\s\S]*?class="demo-cap"><b>[^<]*<\/b> (.*?)<\/p>/g)]
    .map(m=>[m[2].replaceAll('&quot;','"').replace(/<[^>]*>/g,''),parseFloat(m[1].split('--page-sec:')[1])||0]);
  assert.ok(caps.length>0,id);
  const frames=guideFrames(GAMES.get(id).meta,picked.length,cfg,caps,r);
  match.explainSec=Math.round(frames.reduce((t,f)=>t+dwell(f),0)/1000);
  match.talkSec=(r.talkMs||0)/1000;
  match.startWhenAll=!!r.talkAllReady;
  match.bal={...w.s.gb.bal};
  for (let j=0;j<frames.length;j++){
    cmd('rules.scene',{n:r.n,scene:j,held:false});
    await run(dwell(frames[j]));
  }
  const readAt=w.sim.now;
  cmd('rules.read',{n:r.n});
  await until(()=>w.s.phase==='play',400000);
  match.playAt=secs(w.sim.now);
  match.readySec=Math.round((w.sim.now-readAt)/1000);
  if (kind==='semi') {
    match.bonuses=w.s.gb.log.findLast(l=>l.k==='convert')?.bonuses;
    assert.deepEqual(new Set(Object.keys(match.bonuses)),new Set(picked));
    for(const k of picked) assert.equal(match.bonuses[k],match.bal[k]);
  }
  const scfg=w.s.game.st.cfg||{};
  match.cfg={rounds:scfg.rounds,pickMs:scfg.pickMs,limit:scfg.maxHands,ls:scfg.laps};
  await until(()=>w.s.phase!=='play',6*3600000);
  assert.equal(w.s.phase,'result');
  const d=w.s.dealer,rec=w.s.eve.log.at(-1);
  assert.equal(rec.n,i);
  assert.equal(rec.id,id);
  match.endAt=secs(w.s.result.at);
  match.ranks=rec.ranks;
  match.out=rec.out;
  match.after=w.engine.aliveIds();
  match.next=d.next;
  match.wins=d.wins;
  match.champion=d.champion;
  match.holdSec=d.until?Math.round((d.until-w.sim.now)/1000):0;
  if(kind==='semi'){const st=w.s.game.st;match.reason=st.how;match.lastBegin=(st.lastStart-st.began)/1000;match.timedPlay=(w.s.result.at-st.began)/1000;assert(match.lastBegin<cutSec);assert(match.timedPlay>=cutSec||match.reason==='last');}
  if(d.testRv){match.restore=d.testRv;match.cameFrom=d.testOut}
  match.actual=w.s.game.st.hist?.length??w.s.game.st.round??w.s.game.st.hand;
  match.how=w.s.game.st.how;
  match.hands=id==='hit-stay'?w.s.game.st.hand:undefined;
  // 동점 등으로 진행할 수 없으면 임의 판정 없이 기록을 멈춘다.
  if (d.issue) {
    console.log("STOP",i,match.game,d.issue);
    match.issue=stopped=d.issue;
    report.games.push(match);
    break;
  }
  match.count=id==='two-thirds'?w.s.game.st.hist.length:undefined;
  if(id==='two-thirds') assert.equal(match.count,custom.rounds);
  assert.ok(match.holdSec===(match.restore?500:20));
  assert.deepEqual(new Set(match.after),new Set(before.filter(x=>!rec.out.includes(x))));
  assert.ok(match.out.every(x=>picked.includes(x)));
  if (kind==='main'||kind==='semi') {
    const rank=rec.ranks.flatMap(r=>r.ids);
    assert.equal(rank.length,before.length);
    const {x,m,d:direct}=step.round;
    assert.deepEqual(match.out,rank.slice(x-direct));
    assert.deepEqual(new Set([...d.next.players,...(d.next.queue||[])]),new Set(rank.slice(x-direct-m,x-direct)));
  }
  if(d.next) assert.ok(d.next.players.every(x=>match.after.includes(x)||x===match.restore));
  report.games.push(match);
  await run(2000);
  checkPhones();
  console.log(i,no,kind,match.game,picked.length,'out',list(match.out),'alive',match.after.length,'t',match.endAt);
  await until(()=>w.s.phase!=='result',match.restore?510000:23000);
  if (d.champion) {champ=d.champion; break;}
}
assert.deepEqual(w.log,[]);
report.inputs=bots.reduce((n,b)=>n+b.sent,0);
if(stopped){
  report.stopped=stopped;
  report.totalSec=report.games.at(-1).endAt;
} else {
  await run(2500);
  assert.equal(w.s.phase,'lobby');
  assert.deepEqual(w.engine.aliveIds(),[champ]);
  checkPhones();
  const sc=computeScorecard(w.pub.eve.card);
  assert.equal(sc.champ,champ);
  assert.equal(sc.games,report.games.length);
  assert.equal(sc.people.length,n);
  const finalGames=report.games.filter(g=>g.kind==='final');
  assert.equal(sc.rounds.length,plan.R+finalGames.length);
  assert.equal(finalGames.at(-1).wins[finalGames.at(-1).players.indexOf(champ)],final==='bo3'?2:1);
  assert.ok(finalGames.slice(0,-1).every(g=>!g.out.length));
  assert.equal(report.games.flatMap(x=>x.out).length,n-1+(rev?1:0));
  assert.ok(w.phones.every(p=>p.session.pub.eve.card && computeScorecard(p.session.pub.eve.card).champ===champ));
  report.score={champ,people:sc.people,awards:sc.awards,minutes:sc.minutes};
  report.totalSec=secs(w.sim.now-2500);
  console.log('OK',list([champ]),sc.minutes,'minutes',sc.games,'matches',report.inputs,'inputs');
}
if (out) writeFileSync(out, JSON.stringify(report), {flag:'wx'});
