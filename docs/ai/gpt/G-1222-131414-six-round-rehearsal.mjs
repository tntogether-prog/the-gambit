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
const { defaultPlan, savedOf } = await mod('core/day-plan.js');
const { computeScorecard } = await mod('core/scorecard.js');
const { resultHtml, BUILD } = await mod('ui/dom.js');
const { resultLine, resultBanner } = await mod('ui/dealer-view.js');
const { guideFrames, dwell } = await mod('ui/lesson.js');
const { VIEWS } = await mod('ui/views.js');

// 저장소 루트에서 실행. 새 파일만 만들고 이전 리허설 기록은 덮어쓰지 않는다.
const [count = '17', key = '1', final = 'one', out] = process.argv.slice(2);
const n = Number(count), seed = Number(key);
const names = '다온 서우 가람 라온 나래 지안 우주 유나 시온 하늘 이든 도윤 은호 수현 민재 보라 윤슬 해솔 다희 주원'.split(' ');
assert.ok(Number.isInteger(n) && n >= 5 && n <= names.length);
assert.ok(['one','bo3'].includes(final));
const plan = defaultPlan(n, null, null, null, final);
assert.ok(plan.ok, plan.reason);
assert.ok(Number.isSafeInteger(seed) && seed > 0);
const w = new World({seed, cfg: CONFIG});
await w.openRoom();
for (let i = 0; i < n; i++) await w.addPhone(names[i]);
const name = uid => w.phone(uid).name;
const bots = w.phones.map((p, i) => new PracticeBot({session:p.session, rng:makeRng(seed * 100+i+1), name:p.name}));

// 생각 시간은 보통 속도다. 꺼진 실기기나 운영 서버에 명령을 보내지 않는다.
const tick = async (ms=250) => {
  await w.idle(ms);
  for (const b of bots) b.tick(b.session.conn.serverNow());
  assert.notEqual(w.s.phase, 'error', w.s.lastError);
  if (w.s.dealer?.issue && w.s.phase!=='result') throw Error(w.s.dealer.issue);
};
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
const report = { build:BUILD, n, seed, final, names:Object.fromEntries(w.phones.map(p=>[p.uid,p.name])), plan, games:[] };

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
let champ, stopped, inputsAtStop;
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
  const match={i,no,kind,id,game:objective(id),options:order.map(objective),players:picked,before,
    drawAt:secs(at),drawSec:(drawEnd-at)/1000,priorWins:step.wins};
  assert.equal(id,order.at(-1));
  assert.deepEqual(new Set(step.players),new Set(picked));
  if (kind==='main'||kind==='semi') assert.equal(before.length,plan.entries[no-1]);
  if (i>1) {
    const prev=report.games.at(-1);
    assert.equal(prev.next.kind,kind);
    assert.deepEqual(new Set(prev.next.players),new Set(picked));
    assert.deepEqual(new Set(prev.after),new Set(before));
    if (prev.break) {
      prev.breakSec = match.drawAt - prev.endAt;
      assert.ok(prev.breakSec > 0 && prev.breakSec < 180, '봇 전원 준비 시 휴식 조기 종료');
    } else assert.ok(Math.abs(match.drawAt-prev.endAt-20)<=1);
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
  match.line=resultLine(w.pub,name);
  const pub=w.pub;
  const htmlResult=resultHtml(pub.result,name);
  assert.equal((htmlResult.match(/class="tag bad">탈락/g)||[]).length,match.out.length);
  // 결과 배너에서 폰에서만 보이는 한 줄을 읽는다. 독립 해설과 분리해 보관한다.
  match.phone=Object.fromEntries(w.phones.map(({uid:me})=> {
    const msg=resultBanner(pub,{name,me,now:w.sim.now});
    return [me, msg.match(/<b>([^<>]+)<\/b>/)?.[1]||''];
  }));
  match.holdSec=d.until?Math.round((d.until-w.sim.now)/1000):0;
  match.hands=id==='hit-stay'?w.s.game.st.hand:undefined;
  // 동점으로 멈춘 뒤 시간을 더 흘려도 임의 탈락과 재추첨이 없음을 확인한다.
  if (d.issue) {
    assert.equal(d.until,undefined);
    assert.equal(match.out.length,0);
    assert.deepEqual(match.after,before);
    match.issue=stopped=d.issue;
    report.games.push(match);
    await run(23000);
    assert.equal(w.s.phase,'result');
    checkPhones();
    inputsAtStop=bots.reduce((v,b)=>v+b.sent,0);
    console.log('STOP',i,match.game,stopped);
    assert.ok(rec.ranks.some((r,j,rows)=>j>0 && r.r===rows[j-1].r) || rec.ranks.some(r=>r.ids.length>1));
    // 보류 뒤 원래 계획을 다시 눌러 본다. 이 점검은 보고서에 담은 시점 다음에 한다.
    assert.equal(w.cmd('dealer.advance',{serial:d.serial}).ok,false);
    cmd('result.close');
    await run(2000);
    assert.equal(w.s.phase,'lobby');
    const retry=await w.readyCommand('dealer.start');
    assert.equal(retry.ok,false);
    assert.ok(retry.error.includes('계획은 '+n+'명'));
    console.log('RETRY',retry.error);
    break;
  }
  match.count=id==='two-thirds'?w.s.game.st.hist.length:undefined;
  if(id==='two-thirds') assert.equal(match.count,8);
  match.break = !!d.rest;
  if (d.rest) {
    assert.equal(no, Math.floor(plan.R/2));
    assert.deepEqual(new Set(d.rest.players), new Set(match.after));
    assert.equal(match.holdSec, 180);
  } else assert.equal(match.holdSec, 20);
  assert.equal(match.talkSec, 300);
  assert.ok(match.startWhenAll && match.readySec < 300);
  assert.deepEqual(new Set(match.after),new Set(before.filter(x=>!rec.out.includes(x))));
  assert.ok(match.out.every(x=>picked.includes(x)));
  if (kind==='main'||kind==='semi') {
    const rank=rec.ranks.flatMap(r=>r.ids);
    assert.equal(rank.length,before.length);
    const {x,m,d:direct}=step.round;
    assert.deepEqual(match.out,rank.slice(x-direct));
    assert.deepEqual(new Set([...d.next.players,...(d.next.queue||[])]),new Set(rank.slice(x-direct-m,x-direct)));
  }
  if(d.next) assert.ok(d.next.players.every(x=>match.after.includes(x)));
  report.games.push(match);
  await run(2000);
  checkPhones();
  console.log(i,no,kind,match.game,picked.length,'out',list(match.out),'alive',match.after.length,'t',match.endAt);
  await until(()=>w.s.phase!=='result', match.break ? 183000 : 23000);
  if (d.champion) {champ=d.champion; break;}
}
assert.deepEqual(w.log,[]);
report.inputs=inputsAtStop??bots.reduce((n,b)=>n+b.sent,0);
if(stopped){
  report.stopped=stopped;
  report.totalSec=report.games.at(-1).endAt;
} else {
  assert.equal(report.games.filter(g=>g.break).length,plan.R > 1 ? 1 : 0);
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
  assert.equal(new Set(report.games.flatMap(x=>x.out)).size,n-1);
  assert.ok(w.phones.every(p=>p.session.pub.eve.card && computeScorecard(p.session.pub.eve.card).champ===champ));
  report.score={champ,people:sc.people,awards:sc.awards,minutes:sc.minutes};
  report.totalSec=secs(w.sim.now-2500);
  console.log('OK',list([champ]),sc.minutes,'minutes',sc.games,'matches',report.inputs,'inputs');
}
if (out) writeFileSync(out, JSON.stringify(report), {flag:'wx'});

