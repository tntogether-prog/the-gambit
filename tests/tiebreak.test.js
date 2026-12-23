import test from 'node:test';
import assert from 'node:assert/strict';
import * as sq from '../games/square-count.logic.js';
import { publicHtml, phoneHtml, dropList } from '../games/square-count.view.js';
import { progression, seats } from '../core/dealer.js';
import { defaultPlan } from '../core/day-plan.js';

const players = [...'ABCD'].map(id=>({id,name:id}));
const state = (slots=2, mainCount=30) => sq.createState({players,config:{tieBreak:true,passCount:slots,need:2,attempts:1,qMs:60000,mainCount,hard:false,easy:['num3','num4']},now:0});
function next(st){const t=sq.timers(st)[0]; sq.onTimer(st,t.id,{now:t.at});}
function answer(st,id,n=st.q.answer){return sq.applyAction(st,id,{t:'answer',q:st.qi,n},{now:st.q.openAt+1,gb:10});}
test('3인 이상 1-1-1 무승부는 점수 초기화, 무득점 문제 제외, 두 자리 순서대로 2승',()=>{
  const st=state();
  for(const id of ['A','B','C']) { next(st); assert.ok(answer(st,id).ok); }
  assert.equal(st.seriesRounds,0);
  assert.ok(Object.values(st.score).every(n=>n===0));
  next(st);next(st); // timeout
  assert.equal(st.seriesRounds,0);
  next(st);
  for(const id of ['A','B','C','D']) assert.ok(answer(st,id,st.q.answer+1).ok);
  assert.equal(st.seriesRounds,0);
  for(const id of ['B','B','D','C','D']) { next(st); assert.ok(answer(st,id).ok); }
  assert.ok(sq.isOver(st));
  assert.deepEqual(sq.getResult(st).rankings.map(r=>r.ids),[['B'],['D']]);
  assert.deepEqual(sq.getResult(st).eliminated,[]);
  assert.deepEqual(sq.getResult(st).rewards,[]);
});
test('문제 소진·이탈·예비답은 자리 임의 채움 없음, 정답·개인정보 비공개',()=>{
  const st=state(1,2);next(st);
  const q=st.q;
  assert.equal(sq.publicView(st).q.answer,undefined);
  assert.equal(sq.publicView(st).q.rects,undefined);
  assert.equal(sq.applyAction(st,'A',{t:'answer',q:st.qi,n:q.answer,backup:q.answer+1},{now:q.openAt+1,gb:10}).ok,false);
  assert.equal(sq.applyAction(st,'A',{t:'quit'},{now:q.openAt+1}).ok,false);
  assert.equal(sq.applyAction(st,'@host',{t:'quit',pid:'A'},{now:q.openAt+1}).ok,false);
  assert.deepEqual(dropList(sq.publicView(st)),[]);
  assert.ok(sq.applyAction(st,'@host',{t:'away',pid:'A',on:true},{now:q.openAt+1}).ok);
  assert.ok(sq.applyAction(st,'@host',{t:'away',pid:'A',on:false},{now:q.openAt+2}).ok);
  answer(st,'A');next(st);next(st);next(st);
  assert.ok(sq.isOver(st));assert.deepEqual(sq.getResult(st).rankings,[]);
  assert.deepEqual(st.fills,[]);
});
test('같은 동점 묶음에 두 경계가 걸리면 필요한 위쪽 자리만 정한다',()=>{
  const ids=[...'ABCDEF'],plan=defaultPlan(8),step=seats(plan,1,ids);
  const res={rankings:[{rank:1,ids:['A']},{rank:2,ids:['B','C','D','E','F']}]};
  const move=progression(plan,step,res,ids);
  assert.equal(move.ties[0].slots,4);
  assert.equal(move.ties[0].pending.length,2);
});

test('연속 5문제 무득점에서만 쉬고 새 득점은 연속 횟수를 초기화한다',()=>{
  const st=state(1,30);
  for(let i=0;i<4;i++){next(st);next(st);assert.equal(st.noScoreStreak,i+1);}
  next(st);assert.ok(answer(st,'A').ok);assert.equal(st.noScoreStreak,0);
  for(let i=0;i<5;i++){next(st);next(st);assert.equal(st.noScoreStreak,i+1);}
  assert.equal(st.phase,'gap');next(st);
  assert.ok(sq.isOver(st));assert.equal(st.q,null);
  assert.deepEqual(sq.getResult(st).rankings,[]);assert.deepEqual(st.fills,[]);
  assert.ok(sq.getResult(st).unranked.every(u=>u.label==='아직 순서 미확정'));
  const normal=sq.createState({players,config:{passCount:1,need:2,attempts:1,qMs:60000,mainCount:30},now:0});
  for(let i=0;i<6;i++){next(normal);next(normal);}
  assert.equal(normal.phase,'gap');assert.equal(normal.noScoreStreak,undefined);
});
test('동점 판정 화면은 전체 문제 수를 숨기고, 판정 완료 여부에 따라 결과 말을 구분한다',()=>{
  const st=state(1,150), x={now:0,me:'A',local:{n:''},gb:0,busy:false};
  let v=sq.publicView(st);
  assert.doesNotMatch(publicHtml(v,x),/150개|\/ 150/);
  assert.doesNotMatch(phoneHtml(v,sq.playerView(st,'A'),x),/150개|\/ 150/);
  next(st);v=sq.publicView(st);
  assert.match(publicHtml(v,x),/아무도 못 맞힌 문제는 세지 않아요/);
  assert.doesNotMatch(phoneHtml(v,sq.playerView(st,'A'),x),/\/ 150/);
  answer(st,'A');next(st);answer(st,'A');
  assert.ok(sq.getResult(st).unranked.every(u=>u.label==='두 번 못 맞힘'));
});
