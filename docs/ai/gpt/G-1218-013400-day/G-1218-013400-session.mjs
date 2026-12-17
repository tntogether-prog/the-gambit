// 사설 방 접속 없이 원본 판정기를 호출하는 하루 진행 검증 장치. 시계·명단·통신만 가상이다.
// 실제 엔진은 게임이 끝나는 즉시 기록하므로 이 실험에서는 분류가 끝난 뒤에만 원래 기록 함수를 부른다.
import { HostEngine } from '../../../../core/engine.js';
import { GAMES } from '../../../../core/registry.js';
import { rngOf, makeRng } from '../../../../core/rng.js';
import { PracticeBot } from '../../../../core/practice-bot.js';
import { walletCommand } from '../../../../core/gambit.js';
import { canBuy } from '../../../../core/gambit-play.js';
import { computeScorecard } from '../../../../core/scorecard.js';
import { choices, cut, planFor, remaining, title, goal, mingle, exchange, countReady, same } from './G-1218-013400-rules.mjs';

const check = (condition, why) => { if (!condition) throw new Error(why); };
const ok = res => check(res?.ok, res?.error || '처리하지 못했습니다.');
const copy = x => JSON.parse(JSON.stringify(x));
const defaults = ['YS','다온','하람','윤서','제이','은우','로이','가온','주원','여름','태오','지후','단비','유진','준','세린','선우','진아','지우','해솔'];

export class Trial extends HostEngine {
  constructor(n = 8, opts = {}) {
    super({conn:{},code:'LAB',games:GAMES,cfg:{games:opts.games || {}},sched:{wall:()=>0}});
    const plan = planFor(n,opts);
    this.now = 1000;
    this.s = {code:'LAB',phase:'lobby',roster:{},joinSeq:n,acks:{},hostQ:[],lastAt:0,n:0,rng:opts.seed ?? 17,
      plan,setup:null,game:null,rules:null,result:null,check:null,gb:null,eve:null,paused:null};
    const ids = defaults.slice(0,n).map((name,i)=>{
      const id='P'+(i+1);
      this.s.roster[id]={name:opts.names?.[i] || name,seat:i,ready:false};
      return id;
    });
    ok(super.hostCommand('eve.start',{},this.ctx()));
    this.s.day = {ids,version:0,index:0,rows:plan.rounds,stage:'',left:[],away:[],queue:[],wins:{},finals:[],notes:[],log:[],role:'',ready:[],lastCodes:{},match:null};
    this.step('intro');
  }
  get d() { return this.s.day; }
  get round() { return this.d.rows[this.d.index]; }
  get people() { return this.d.ids.filter(id=>!this.d.left.includes(id)); }
  get gone() { return this.people.filter(id=>this.s.eve.out[id]); }
  aliveIds() {
    return super.aliveIds().filter(id=>!this.s.day?.left?.includes(id));
  }
  get names() { return Object.fromEntries(Object.entries(this.s.roster).map(([id,p])=>[id,p.name])); }
  ctx() { return {now:this.now,at:this.now}; }
  step(stage) { this.d.stage=stage; this.d.version++; this.d.since=this.now; }
  assertStage(...states) { check(states.includes(this.d.stage),'이미 지난 화면입니다.'); }
  note(msg) { if (typeof msg==='string') this.d.notes.push(msg); }
  // 끊김은 포기가 아니다. 경기 도중 자리가 비면 복귀 확인 전까지 가상 시계를 세운다.
  online(id,on) {
    check(this.people.includes(id),'참가 중인 사람이 아닙니다.');
    this.d.away=this.d.away.filter(p=>p!==id);
    if (!on) this.d.away.push(id);
    if (!on && this.d.stage==='play' && this.d.match.players.includes(id)) this.pause(true);
  }
  pause(on) {
    this.assertStage('play');
    if (!on) check(!this.d.match.players.some(id=>this.d.away.includes(id)),'연결이 끊긴 자리가 있습니다. 복귀 또는 중단을 확인하세요.');
    this.s.paused = on ? {at:this.now} : null;
  }
  // 원본과 별도로 두는 검사 장부. 번호를 주고받은 상대와 비밀번호는 공용 화면에 넣지 않는다.
  takeBreak() {
    this.d.match=null;
    this.d.ready=[];
    this.step('mix');
    this.d.mix=mingle(this.people,rngOf(this.s),this.d.version,this.d.lastCodes);
    this.d.lastCodes={};
  }
  input(id,version,value) {
    check(this.d.version===version && this.people.includes(id) && !this.d.away.includes(id),'이전 화면 또는 접속하지 않은 자리입니다.');
    const d=this.d;
    if (d.stage==='mix') {
      const err=exchange(d.mix,id,version,value,this.now);
      check(!err,err);
      if (countReady(d.mix)>=d.mix.quorum) this.closeBreak();
      return;
    }
    if (d.stage==='rules' && value==='ready' && d.match.players.includes(id)) {
      if (!d.ready.includes(id)) d.ready.push(id);
      ok(super.handle(id,'rulesOk',{on:true},this.ctx()));
      if (d.ready.length>=goal(d.match.players.length) && !d.match.players.some(p=>d.away.includes(p))) this.begin();
      return;
    }
    throw new Error('이번 화면에서 할 수 없는 입력입니다.');
  }
  closeBreak(override=false) {
    this.assertStage('mix');
    const m=this.d.mix;
    check(override || countReady(m)>=m.quorum,'준비가 과반에 이르지 않았습니다.');
    if (override) this.note(`휴식 수동 종료 · 준비 ${countReady(m)}/${m.ids.length}명`);
    this.nextRound();
    this.d.lastCodes=Object.fromEntries(m.ids.map(id=>[id,{code:m.codes[id].code}]));
    this.d.mix=null;
  }
  nextRound() {
    const r=this.round, alive=this.aliveIds();
    if (!r) {
      check(alive.length===2,'결승 참가자 수를 확인해 주세요.');
      return this.route('final',alive);
    }
    if (r.revive) {
      const out=this.gone, take=Math.min(out.length, r.count===3 ? 3 : 2);
      check(take>=2,'부활전을 열 수 있는 인원이 부족합니다.');
      const tail=this.d.rows.slice(this.d.index+1);
      for (const n of [0,1,take]) check(remaining(alive.length+n,tail,r.after+1),'부활 인원에 따른 진행안이 없습니다.');
      this.d.take=take;
      return this.route(out.length>take?'heat':'revive',out);
    }
    check(alive.length===r.x,'시작 인원이 달라졌습니다. 재편성을 확인하세요.');
    this.route(r.semi?'semi':'main',alive);
  }
  route(role,players) {
    const d=this.d, r=this.round;
    check(players.length>1 && new Set(players).size===players.length,'중복 또는 부족한 참가자입니다.');
    const played=d.log.map(e=>e.id);
    let options;
    if (role==='heat') {
      // 부활 예선에서는 갬빗과 탈락을 처리하지 않는다. 3~4명은 순위가 나오는 감옥동 게임.
      const x=players.length;
      options=x<5?['piggy-bank','time-auction'].filter(id=>GAMES.get(id).meta.minPlayers<=x):
        choices({x,m:x-d.take,d:0,kind:'prison',e:1},'main',played).filter(id=>id!=='square-count');
    } else options=choices(r,role,played);
    if (role==='main' && d.rows.slice(d.index+1).some(x=>!x.revive && !x.semi && x.x<5)) {
      // 4명 비준결승은 네모 세기만 가능하다. 뒤에서 써야 하면 앞에서는 다른 게임을 다시 허용한다.
      options=options.filter(id=>id!=='square-count');
      if (!options.length) options=choices(r,'main',[...played,'square-count']).filter(id=>id!=='square-count');
    }
    if (role==='final') options=options.filter(id=>!d.finals.includes(id));
    check(options.length,'이 인원으로 진행할 후보가 없습니다.');
    const game=rngOf(this.s).pick(options);
    d.match={role,players:[...players],options,game};
    d.ready=[]; d.problem=null; d.outcome=null;
    this.step('route');
  }
  enterRules(id=this.d.match.game) {
    this.assertStage('route');
    const s=this.s,d=this.d,m=d.match;
    check(m.options.includes(id),'이번 경기에 맞지 않는 게임입니다.');
    const eligible=['revive','heat'].includes(m.role)?this.gone:this.aliveIds();
    check(m.players.every(p=>eligible.includes(p)),'명단이 달라졌습니다.');
    m.game=id;
    const role=({death:'elim',prison:'elim'})[m.role] || m.role;
    d.before=copy(s.gb);
    s.setup={gameId:id,picked:[...m.players],role,...(role==='main' && canBuy(id)?{gbEnabled:true,notice:true}:{})};
    s.phase='rules';
    this.step('rules');
    s.rules={n:d.version,read:false,ok:{}};
  }
  begin(force=false) {
    this.assertStage('rules');
    const {match:m,ready}=this.d;
    check(!m.players.some(p=>this.d.away.includes(p)),'참가자 재연결을 기다려 주세요.');
    check(force || ready.length>=goal(m.players.length),'규칙 확인이 더 필요합니다.');
    if (force) this.note('규칙 확인을 진행자가 대신했습니다.');
    const extra=m.game==='square-count'?{passCount:m.players.length-this.round.m}:undefined;
    this.step('play');
    ok(super.startGame(this.ctx(),extra));
    this.initBots();
  }
  initBots() {
    const g=this.s.game;
    this.bots=g.players.map((uid,i)=>{
      const session={registered:true,online:true,inRoster:true,uid,sendGame:a=>{
        if (this.s.phase==='play') super.gameAction(uid,{gid:g.gid,a},this.ctx());
      }};
      return new PracticeBot({session,rng:makeRng(this.s.rng+i+1),speed:0.4});
    });
  }
  // 실제 게임이 내는 타이머와 연습 상대의 행동을 시각 순서대로 처리한다. 네트워크 지연은 별도 E2E에서 검사한다.
  tick(maxSteps=1) {
    for (let i=0;i<maxSteps && this.d.stage==='play' && !this.s.paused;i++) {
      const timer=this.nextTimer();
      if (timer && timer.at<=this.now+500) {
        this.now=Math.max(this.now,timer.at);
        super.fireTimer(timer);
        check(!this.s.lastError,this.s.lastError);
        continue;
      }
      this.now+=500;
      const g=this.s.game,logic=this.logic();
      for (const b of this.bots) {
        if (this.s.phase!=='play') break;
        b.session.pub={phase:'play',game:{id:g.id,gid:g.gid,players:g.players,view:logic.publicView(g.st)}};
        b.session.priv={gid:g.gid,view:logic.playerView(g.st,b.session.uid)};
        b.tick(this.now);
      }
    }
  }
  recordResult() { this.step('review'); this.classify(); }
  classify(order=null) {
    this.assertStage('review');
    const {match:m}=this.d,s=this.s, res=s.result.res, r=this.round;
    const departures=m.players.filter(p=>this.d.left.includes(p));
    const roster=m.players.filter(p=>!departures.includes(p));
    const judged=departures.length?{...res,unranked:(res.unranked||[]).filter(row=>!row.ids.every(p=>departures.includes(p)))}:res;
    const n=roster.length, role=m.role;
    check(same(s.game.players,m.players),'제출 명단과 경기 명단이 달라졌습니다.');
    const main=role==='main'||role==='semi';
    const sizes=main?[n-r.m-r.d,r.m,r.d]:role==='heat'?[this.d.take,n-this.d.take]:role==='prison'?[n-r.e,r.e]:[1,1];
    let outcome={out:[],side:[],safe:[],back:[]};
    if (role==='revive') {
      const back=res.revived, listed=[...res.rankings,...res.unranked].flatMap(row=>row.ids);
      check(same(listed,m.players)&&Array.isArray(back)&&[0,1,n].includes(back.length)&&same(back,m.players.filter(p=>back.includes(p))),'부활 결과 확인 필요');
      outcome.back=[...back];
    } else {
      const split=cut(roster,judged,sizes,order,m.game==='square-count');
      if (!split.ok) { this.d.problem=split; return false; }
      const [top,lower,last]=split.groups;
      outcome.safe=top;
      if (main) { outcome.side=lower; outcome.out=last; }
      else if (role==='heat') outcome.side=top;
      else if (role==='final') {
        const win=top[0], need=s.plan.final==='bo3'?2:1;
        this.d.wins[win]=(this.d.wins[win]||0)+1;
        this.d.finals.push(m.game);
        if (this.d.wins[win]===need) outcome.out=lower;
      } else outcome.out=lower;
    }
    if (order) this.note('경계에 걸린 동점자만 별도 승부로 구분했습니다. 보상 순위는 원래 공동 순위입니다.');
    this.d.outcome=outcome; this.d.problem=null;
    s.result.res={...res,eliminated:[...outcome.out,...departures]};
    super.recordResult(this.now);
    for(const id of departures) this.s.eve.out[id].by='departure';
    this.d.log.push({departures,id:m.game,role,round:r?.no||r?.after||0,players:m.players,...outcome});
    this.d.before=null;
    this.step('result');
    return true;
  }
  resetMatch() {
    Object.assign(this.s,{game:null,setup:null,result:null,rules:null,paused:null,phase:'lobby'});
    this.d.match=null; this.d.ready=[]; this.d.problem=null; this.d.outcome=null;
    this.bots=[];
  }
  replay() {
    this.assertStage('review','rules','play');
    const m=this.d.match;
    check(!m.players.some(p=>this.d.left.includes(p)),'탈주가 반영된 경기는 재경기 전에 명단을 재검토해 주세요.');
    check(!!this.d.before,'이미 정산한 게임입니다.');
    this.s.gb=this.d.before; this.d.before=null;
    this.resetMatch();
    this.note('기록 확정 전 경기 무효 · 시작 전 잔액 복원');
    this.route(m.role,m.players);
    this.d.match.game=m.game;
  }
  advance() {
    this.assertStage('intro','result');
    if (this.d.stage==='intro') return this.takeBreak();
    const d=this.d, r=this.round, m=d.match, o=d.outcome;
    this.resetMatch();
    if (m.role==='final') {
      if (!o.out.length) return this.nextRound();
      check(this.aliveIds().length===1,'우승자를 확인할 수 없습니다.');
      this.step('finish'); return;
    }
    if (m.role==='heat') return this.route('revive',o.side);
    if (m.role==='revive') {
      d.index++;
      if (o.back.length!==r.count) return this.rebuild(r.after+1);
      return this.takeBreak();
    }
    if (['main','semi'].includes(m.role)) {
      d.queue=rngOf(this.s).shuffle(o.side);
      if (r.kind==='prison') return this.route('prison',d.queue.splice(0));
      return this.route('death',d.queue.splice(0,2));
    }
    if (m.role==='death' && d.queue.length) {
      if (r.semi) d.queue.push(...o.safe);
      return this.route('death',d.queue.splice(0,2));
    }
    const alive=this.aliveIds();
    const departures=d.log.findLast(e=>e.round===r.no&&e.role==='main')?.departures||[];
    check(alive.length===r.x-r.k-departures.length,'예정 인원과 탈락 처리 결과가 다릅니다.');
    if (this.s.gb.pending) ok(walletCommand(this.s,'gb.settle',{round:this.s.gb.round},this.now,alive));
    d.index++;
    if (departures.length) return this.rebuild(r.no+1);
    if (r.semi) return this.nextRound();
    this.takeBreak();
  }
  rebuild(first) {
    const d=this.d, old=d.rows.slice(d.index);
    const tail=remaining(this.aliveIds().length,old.filter(r=>!r.revive),first);
    // 미실시 부활전이 남아 있다면 단순 인원 계산으로 삭제하지 않는다.
    d.change={old,tail:old.some(r=>r.revive)?null:tail,first};
    this.step('confirm');
  }
  confirmChange() {
    this.assertStage('confirm');
    const d=this.d;
    check(d.change.tail,'진행할 수 있는 인원이 부족합니다.');
    d.rows.splice(d.index,Infinity,...d.change.tail);
    this.note('남은 인원으로 재편성 · '+(d.change.tail.map(r=>r.x).concat(2).join(' → ')));
    d.change=null;
    if (!this.round) return this.nextRound();
    this.takeBreak();
  }
  // 본인 요청을 받아도 바로 탈락시키지 않는다. 재접속 및 일시정지로 처리할 수 없는 경우에만 진행자가 확정한다.
  requestHelp(id,version) {
    check(version===this.d.version && this.people.includes(id),'지난 요청이거나 참가 명단에 없습니다.');
    if (this.d.stage==='play' && this.d.match.players.includes(id)) this.pause(true);
    this.d.help={id,version};
  }
  confirmDeparture(id,version) {
    check(version===this.d.version && this.d.help?.id===id && this.d.help.version===version,'본인의 새 요청을 확인해 주세요.');
    const d=this.d;
    if (d.stage==='route' && d.match.role==='final' && d.match.players.includes(id) && this.aliveIds().length===2) {
      // QUESTIONS 48-거. 마지막 둘 가운데 한 명이 모임을 나가기로 확정했다.
      ok(super.hostCommand('eve.out',{uid:id},this.ctx()));
      this.s.eve.out[id].by='departure';
      d.left.push(id);
      d.help=null;
      this.note(this.names[id]+'님 탈주 · 남은 한 사람이 우승, 결승 승수는 추가하지 않음');
      this.resetMatch();
      this.step('finish');
      return;
    }
    if (d.stage==='play' && d.match.role==='main' && d.match.players.includes(id) &&
        this.aliveIds().length-1>this.round.m+this.round.d) {
      // DEALER_PLAN ㄱ단계. 생존자가 있으면 현재 경기는 유지한다. 원래 게임이 중도 이탈을 처리할 수 있어야 한다.
      check(this.logic().meta.drop && this.s.paused && !d.left.includes(id),'지원하지 않는 경기는 그대로 멈추고 진행자가 확인합니다.');
      const paused=this.s.paused;
      this.s.paused=null;
      d.left.push(id);
      const res=super.gameAction('@host',{gid:this.s.game.gid,a:{t:'quit',pid:id}},this.ctx());
      if(!res.ok) {d.left.pop();this.s.paused=paused;ok(res);}
      d.away=d.away.filter(p=>p!==id);
      if(d.stage==='play' && d.match.players.some(p=>d.away.includes(p))) this.pause(true);
      this.note(this.names[id]+'님 탈주 확정 · 현재 경기 유지');
      d.help=null;
      return;
    }
    if (d.stage==='play' && !d.match.players.includes(id)) throw new Error('관전자의 이탈로 현재 경기를 취소하지 않습니다.');
    if (['play','rules','review'].includes(d.stage)) {
      check(['main','semi'].includes(d.match.role) && this.aliveIds().length>3,
        '대진을 이미 배정했습니다. 기권에 따른 승패는 자동으로 정하지 않습니다.');
      this.replay();
    }
    this.withdraw(id);
    d.help=null;
  }
  // 정산 전 경기는 중단해서 복원할 수 있다. 확정한 메인과 남은 탈락전 사이에 임의의 패자를 만들지 않는다.
  withdraw(id) {
    this.assertStage('intro','mix','route','confirm');
    const d=this.d;
    check(this.people.includes(id) && this.people.length>2,'이탈 대상 또는 인원이 맞지 않습니다.');
    check(!this.s.gb.pending && !['death','prison','revive','heat','final'].includes(d.match?.role),'이미 정해진 대진입니다. 현재 경기 결과 또는 별도 판정이 필요합니다.');
    const alreadyOut=!!this.s.eve.out[id];
    check(alreadyOut || this.aliveIds().length>3,'최종 후보를 기권만으로 우승 처리하지 않습니다.');
    if (!alreadyOut) ok(super.hostCommand('eve.out',{uid:id},this.ctx()));
    d.left.push(id); d.away=d.away.filter(p=>p!==id);
    this.note(this.names[id]+'님 중도 종료 · 복귀 대기와 구분');
    const first=this.round?.no || d.change?.first || (this.round?.after||0)+1;
    if (d.mix) {d.lastCodes=Object.fromEntries(d.mix.ids.map(p=>[p,{code:d.mix.codes[p].code}]));d.mix=null;}
    d.match=null;
    if (alreadyOut && d.stage!=='confirm' && !d.rows.slice(d.index).some(r=>r.revive)) return this.takeBreak();
    this.rebuild(first);
  }
  shared() {
    const d=this.d,m=d.match, mix=d.mix;
    return {stage:d.stage,version:d.version,players:this.people,alive:this.aliveIds(),away:[...d.away],role:m?.role,
      match:m && {game:m.game,players:[...m.players]},waiting:[...d.queue],round:this.round,ready:d.ready.length,
      mix:mix ? {ready:countReady(mix),goal:mix.quorum,needed:mix.needed}:null,
      outcome:d.outcome, wins:d.wins, paused:!!this.s.paused, game:this.s.phase==='play'?this.logic().publicView(this.s.game.st):null};
  }
  personal(id) {
    const d=this.d,m=d.match,member=this.people.includes(id);
    const playing=member && !!m?.players.includes(id) && d.stage!=='result';
    const status=d.left.includes(id)?'탈주 · 중도 종료':!member?'초대 관전자':playing?title[m.role]:this.s.eve.out[id]?'탈락 · 관전':d.queue.includes(id)?'데스매치 대기':'생활동 · 생존';
    const statusNow=d.stage==='result' && ['semi','main'].includes(m.role) && d.outcome.side.includes(id)
      ? (this.round.kind==='prison'?'감옥동으로 이동':'데스매치 대기')
      : d.stage==='finish' && this.aliveIds().includes(id)?'오늘의 우승자':status;
    const info={status:statusNow,playing,member,offline:d.away.includes(id)};
    if (member && d.mix) {
      const {code,met,entered,ready}=d.mix.codes[id];
      info.mix={code,met:[...met],waiting:entered.filter(p=>!met.includes(p)),ready};
    }
    if (playing && this.s.phase==='play') info.view=this.logic().playerView(this.s.game.st,id);
    return info;
  }
  scorecard() {
    this.assertStage('finish');
    return computeScorecard(this.buildPublic().eve.card);
  }
}
