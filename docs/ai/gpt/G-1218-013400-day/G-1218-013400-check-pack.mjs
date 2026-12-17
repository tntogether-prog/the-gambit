// 32종의 공개·개인 정보와 화면 문자열, 관전자 차단, 자동 진행을 원래 설정으로 확인한다.
import { CONFIG } from '../../../../config.js';
import { GAMES, rulesOf } from '../../../../core/registry.js';
import { VIEWS } from '../../../../ui/views.js';
import { problemWith } from '../../../../core/engine.js';
import { Trial } from './G-1218-013400-session.mjs';
import { same, spectatorPoker } from './G-1218-013400-rules.mjs';

class Pack extends Trial {
  recordResult() { this.step('raw'); } // 이 시험은 게임 자체의 결과를 검사한다.
}
const need = (a,why) => { if (!a) throw new Error(why); };
function exercise(game,index,size) {
  const meta=game.meta, id=meta.id, view=VIEWS[id];
  const n=size || ({'square-count':9,'hit-stay':5,'heavy13':7,'time-auction':6,'piggy-bank':4,'gradation':3,
    'sniper-holdem':5,'formula-tower':3,'wall-baduk':3,'wall-baduk-2':3,'split-steal':3,'two-thirds':9,
    'lone-number':9,'trust-pairs':9,'price-market':8,'doubt-bet':8,'bluff-relay':7})[id] || meta.minPlayers;
  const t=new Pack(Math.min(20,Math.max(n+1,5)),{seed:1200+index,games:CONFIG.games}), s=t.s;
  const players=t.people.slice(0,n), bystander=t.people[n] || 'guest';
  const role=id==='hit-stay'?'classic':meta.kind==='main'?'main':meta.kind==='revive'?'revive':'elim';
  need(rulesOf(meta,n,{...CONFIG.games[id],role}).length>0,id+' 규칙 없음');
  s.setup={gameId:id,picked:players,role};
  s.phase='rules'; t.d.match={players,role,game:id}; t.step('play');
  need(t.startGame(t.ctx()).ok,'시작 실패');
  t.initBots();
  const g=s.game;
  for(const [uid,gid,a] of [[bystander,g.gid,{t:'force'}],[bystander,g.gid,{t:'quit'}],[players[0],g.gid,{t:'force'}],[players[0],'old',{t:'quit'}]]) {
    need(!t.handle(uid,'g',{gid,a},t.ctx()).ok,id+' 권한 또는 지난 입력 오류');
  }
  t.pause(true); const at=t.now, frozen=JSON.stringify(s.game.st);
  t.tick(50);need(t.now===at && frozen===JSON.stringify(s.game.st),id+' 일시정지');t.pause(false);
  const phases=new Set(), issues=new Set();
  let frames=0, ticks=0;
  const markup=(str,k)=>{
    need(typeof str==='string' && str.trim(),id+' 빈 화면 '+k);
    if (/\b(?:undefined|NaN)\b/.test(str)) issues.add(k+' 표시값 확인');
    frames++;
  };
  function snapshot() {
    const pub=t.buildPublic(), v=pub.game.view;
    need(t.buildPrivate(bystander).view===null,id+' 관전자 정보');
    if (id==='indian-poker' && (v.phase==='bet'||v.show?.kind==='fold')) need(!spectatorPoker(v).length && !v.show?.cards && !v.card,'미공개 패 노출');
    const key=(v.phase||'판')+':'+pub.phase;
    if (phases.has(key)) return;
    phases.add(key);
    const x={now:t.now,name:pid=>s.roster[pid]?.name||'?',me:null,local:{},busy:false};
    const board=view.publicHtml(v,x);
    markup(board,key+' 공개');
    if (board.includes('data-urgent=')) issues.add(key+' 관전 경고 표시');
    if (s.phase==='result') return;
    for (const uid of players) {
      const p=t.buildPrivate(uid);
      need(p.gid===g.gid && p.view!=null,id+' 참가자 정보');
      markup(view.phoneHtml(v,p.view,{...x,me:uid,local:{},gb:p.gbAvailable??undefined}),key+' 개인');
    }
  }
  while(s.phase==='play' && ticks++<80000) {
    const v=game.publicView(g.st);
    const key=(v.phase||'판')+':play';
    if (!phases.has(key)) snapshot();
    t.tick(1);
  }
  need(t.d.stage==='raw',id+' 미종료');
  snapshot();
  const res=s.result.res, listed=[...(res.rankings||[]),...(res.unranked||[])].flatMap(r=>r.ids);
  need(same(players,listed),id+' 순위 중복/누락');
  return {id,name:meta.name,n,frames,phases:phases.size,sec:Math.round((t.now-at)/1000),issues:[...issues]};
}
export function audit(all=false,from=0,until=GAMES.size) {
  const rows=[];
  for (const [i,game] of [...GAMES.values()].entries()) {
    if (i<from || i>=until) continue;
    const counts=all ? Array.from({length:20},(_,i)=>i+1).filter(n=>!problemWith(game.meta,n)) : [null];
    for(const n of counts) {
      try { rows.push(exercise(game,i,n)); }
      catch (err) { rows.push({id:game.meta.id,n,error:String(err.message),at:err.stack.split('\n')[1]}); }
    }
  }
  return rows;
}
const rows=audit(process.argv.includes('--all'));
console.log(JSON.stringify(rows));
if (rows.some(row=>row.error||row.issues.length)) throw new Error('실패한 게임이 있습니다.');
