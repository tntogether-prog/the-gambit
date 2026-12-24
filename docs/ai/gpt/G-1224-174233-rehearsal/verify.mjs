import assert from 'node:assert/strict';
import { rehearsal, levels, modes, standard, roster } from './session.js';
import { report, comparisons, benchmark, fmt, clock } from './report.js';

const games=new Set();
let runs=0, matches=0, actions=0;
function test(options) {
 const s=rehearsal(options);
 runs++;
 assert.equal(s.players.length, s.plan.n);
 assert.deepEqual(s.matches.at(-1).alive,[s.champion]);
 assert.equal(s.revived.length,s.plan.count);
 assert.equal(s.events.filter(e=>e.kind==='enroll').length,Number(s.plan.count>0));
 assert.equal(s.matches.at(-1).players.length,2);
 const first=s.matches.find(m=>m.removed.length);
 if(s.plan.n>=6)assert.ok(first.removed.length>=2);
 else assert.ok(s.matches.every(m=>m.removed.length<=1));
 assert.equal(s.events[0].start,0);
 for(const [index,e] of s.events.entries()){
  assert.equal(e.end,e.start+e.ms);assert.ok(e.ms>0);
  if(index)assert.equal(s.events[index-1].end,e.start);
 }
 assert.equal(s.total,s.events.at(-1).end);
 let ms=s.opening;
 for(const m of s.matches){
  matches++;actions+=m.game.actions;games.add(m.id);
  assert.ok(m.pool.includes(m.id));assert.equal(new Set(m.players).size,m.players.length);
  assert.equal(m.start,ms);
  assert.equal(m.total,m.draw+m.lesson+m.ready+m.cue+m.play+m.result);
  assert.equal(m.play,Object.values(m.game.phases).reduce((a,b)=>a+b,0));
  assert.equal(m.game.frames[0].at,0);
  assert.equal(m.game.frames.at(-1).at,m.play);
  assert.ok(m.game.frames.every((frame,i)=>i===0||frame.at>=m.game.frames[i-1].at));
  assert.ok(m.ready>=0&&m.ready<=s.opts.wait*1000);
  if(s.opts.full)assert.equal(m.ready,m.gate.limit);
  else if(s.opts.ready==='early')assert.equal(m.ready,0);
  else if(s.opts.ready==='late')assert.ok(m.ready>0);
  ms+=m.total;
  assert.equal(m.end,ms);
 }
 assert.equal(ms+s.closing,s.total);
 assert.ok(!/NaN|undefined/.test(report(s)));
 return s;
}
const base=test({});
assert.deepEqual(base.matches.filter(m=>m.kind==='main').map(m=>m.id),['two-thirds','trust-pairs','lone-number','bluff-relay','doubt-bet']);
assert.equal(base.matches.filter(m=>m.kind==='revival')[1].guide.length,1);
assert.equal(test({}).total,base.total);
for(const target of [120,150,240]) {
 const s=test({target}); assert.notEqual(s.total,base.total);
 console.log(target,fmt(s.total));
}
const missed=test({miss:true});assert.equal(missed.players.length,16);assert.equal(missed.events[0].ms,90000);
assert.ok(!missed.matches.some(m=>m.players.includes('Q')));
const slow=test({slow:'A'}); const full=test({full:true,wait:300,ten:true});
assert.equal(full.matches[0].game.frames.filter(f=>f.warning).length,10);
assert.equal(full.matches[0].config.rounds,10);
console.log('기본 / A 지연 / 상의 전부 10판',...[base,slow,full].map(s=>fmt(s.total)));
test({ready:'early'});test({ready:'late',wait:120});
for(const mode of Object.keys(modes))test({n:6,mode});
test({n:6,revive:2});test({n:11,revive:2,after:3,rounds:4});
for(let n=2;n<=20;n++){
 for(const [i,profile] of Object.keys(levels).entries()){
  test({n,profile,seed:100*n+i,target:[150,180,240][i]});
 }
}
for (const n of [17,14,11,8]){
 const row=benchmark('two-thirds',roster(n),standard('two-thirds',true));
 for(const d of row)assert.equal(d.series.length,10);
 assert.ok(row[0].mean>row[1].mean&&row[1].mean>row[2].mean);
 console.log(n,row.map(x=>clock(x.mean)).join(' '));
}
for(const key of ['pair8','pair10','0','1'])assert.ok(!/NaN|undefined/.test(comparisons(base,key)));
console.log({runs,matches,actions,games:games.size});

