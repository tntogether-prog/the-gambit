// 경계에 동점이 걸리면 해당 인원만 별도 단판. 응답 순서는 시뮬레이션용이며 운영 판정에 쓰지 않는다.
import { Trial } from './G-1218-013400-session.mjs';
import { CONFIG } from '../../../../config.js';
import assert from 'node:assert/strict';
import { GAMES } from '../../../../core/registry.js';
import { recommendedRounds, reviveSpots } from '../../../../core/day-plan.js';
import { goal } from './G-1218-013400-rules.mjs';

export function run(n, options, preferred=[]) {
  const t=new Trial(n,{games:CONFIG.games,...options});
  const matches=[], issues=[];
  try {
    for(let i=0;i<450;i++) {
      const d=t.d,m=d.match;
      switch (d.stage) {
        case 'intro': case 'result': t.advance(); break;
        case 'mix': {
          const v=d.version, ids=d.mix.ids, need=goal(ids.length);
          for (let i=0;i<ids.length;i++) {
            for (const j of new Set([(i+1)%ids.length,(i+ids.length-1)%ids.length])) t.input(ids[i],v,d.mix.codes[ids[j]].code);
          }
          for (const id of ids.slice(0,need)) t.input(id,v,'ready');
          assert.notEqual(d.stage,'mix');
          break;
        }
        case 'route': {
          const game=preferred.find(id=>m.options.includes(id)) || m.game;
          matches.push(game);
          t.enterRules(game); break;
        }
        case 'rules': {
          const v=d.version;
          for (const id of m.players.slice(0,goal(m.players.length))) t.input(id,v,'ready');
          break;
        }
        case 'play': t.tick(70000); assert.notEqual(d.stage,'play','가상 35,000초 내 미종료'); break;
        case 'review': {
          issues.push(m.game+' '+d.problem.reason);
          if(!d.problem.need?.length) throw new Error('명단 또는 순위 확인 필요');
          // 쉬운 앵콜 문제(7+5)에 모두 정답을 내되, 앞에서 나온 순서와 반대로 응답한 경우를 시험한다.
          const order=d.problem.need.map(ids=>ids.map((uid,j)=>({uid,answer:12,ms:500+100*(ids.length-j)}))
            .filter(x=>x.answer===7+5).sort((a,b)=>a.ms-b.ms).map(x=>x.uid));
          const original=JSON.stringify(t.s.result.res.rankings);
          assert.equal(t.classify(order),true);
          assert.equal(JSON.stringify(t.s.result.res.rankings),original);
          break;
        }
        case 'confirm': t.confirmChange(); break;
        case 'finish': {
          const sc=t.scorecard();
          assert.equal(t.aliveIds().length,1);
          assert.equal(t.aliveIds()[0],sc.champ);
          assert.equal(t.s.gb.pending,false);
          assert.equal(t.s.eve.games,d.log.length);
          assert.equal(new Set(d.finals).size,d.finals.length);
          assert.equal(t.s.gb.log.filter(e=>e.k==='settle').length,d.log.filter(e=>e.role==='main').length);
          assert.equal(d.wins[sc.champ],options.bo3?2:1);
          return {n,rounds:t.s.plan.R,matches,issues,champ:sc.champ,seconds:(t.now-1000)/1000};
        }
        default: throw new Error(d.stage);
      }
    }
    throw new Error('단계 한도');
  } catch (err) {
    console.error(n,t.d.stage,t.d.match?.game,matches,issues,err.stack);
    throw err;
  }
}
const summary = new Map(), flags={};
const range=process.argv.slice(2).map(Number);
const low=range[0] || 5, high=range[1] || 20;
let played=0, count=0, failed=0, revivals=0;
for(let i=0;i<(range[2]||1);i++) for(let n=low;n<=high;n++) {
  const seed=10_000*i+n;
  const qty=n>=9?3:1;
  const spot=reviveSpots(recommendedRounds(n,{count:qty}))[0];
  const opts={seed,bo3:i%2===1,revive:i%3===2 ? {after:spot,count:qty} : null};
  try {
    const r=run(n,opts);
    for(const id of r.matches) summary.set(id,(summary.get(id)||0)+1);
    for(const msg of r.issues) flags[msg]=(flags[msg]||0)+1;
    played+=r.matches.length;count++; if(opts.revive) revivals++;
    console.log(n,seed,r.champ,r.matches.length,r.issues.join(','),r.seconds);
  } catch (e) { console.error(n,seed,e.message); failed++; }
}
console.log(JSON.stringify({count,failed,revivals,played,coverage:summary.size,flags,missing:[...GAMES.keys()].filter(x=>!summary.has(x))}));
if (failed) process.exitCode=1;
