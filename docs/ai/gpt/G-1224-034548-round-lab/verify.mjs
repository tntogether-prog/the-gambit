// Offline only. Run with node verify.mjs next to the review copy.
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

const html = readFileSync(new URL('./Gambit-Round-Lab.html', import.meta.url),'utf8');
assert.equal(html.split('<script>').length, 2);
assert.equal(html.split('</script>').length, 2);
assert.ok(html.includes("connect-src 'none'"));
const code = html.split('<script>')[1].split('</script>')[0];
const model = code.split('// Screen and local CSV')[0];
assert.ok(model.length < code.length);
assert.ok(!/\b(?:fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|https?:\/\/)/.test(code));
const check = String.raw`const stats={plans:0,draws:0,matches:0,ties:0,parallelComparisons:0},modes=Object.keys(formats).slice(1);
function ok(flag,message){if(!flag)throw Error(message);}
for(let n=2;n<=20;n++){
 ok(pick(n),'default '+n);
 for(let c=0;c<=3;c++){
  const candidates=schedules(n,c);
  for(const p of candidates)for(const f of n<=5?['ladder']:modes){
   const e=estimate(p,f,profiles.normal),parts=e.parts;
   stats.plans++;
   const e2=estimate(p,f,{...profiles.normal,parallel:true});
   ok(e2.total<=e.total&&e2.parts.at(-1).next===1&&sum(e2.parts.map(x=>x.sec))===e2.total,'parallel estimate');
   ok(p.n===n&&p.count===c&&parts.filter(x=>x.type==='revival').length===Number(c>0),'revival');
   ok(sum(p.size)===p.p&&p.size.every(x=>x>=2&&x<=7)&&p.size.length===c,'group sizes');
   ok(n<=5?parts.every(x=>x.out<=1):parts.find(x=>x.out).out>=2,'first and small');
   ok(parts.every((x,i)=>x.at===(i?parts[i-1].next:n)&&x.next===x.at+x.back-x.out&&x.next>0&&x.end===x.start+x.sec&&x.sec>=0),'transition');
   ok(parts.at(-1).next===1&&sum(parts.map(x=>x.out))===n+c-1&&sum(parts.map(x=>x.sec))===e.total,'winner and time');
  }
 }
}
function run(p,f,seed){
 const s=simulate(p,f,seed,profiles.normal),a=s.parts;
 ok(s.revived.length===p.count&&a.at(-1).alive[0]===s.champion,'final');
 ok(a.every(x=>x.alive.length===x.next&&x.alive.every(y=>s.players.includes(y))),'player ids');
 ok(a.filter(x=>x.type==='revival').every(x=>x.events.filter(ev=>ev.name!=='네모 세기').flatMap(ev=>ev.ids).length>=p.p),'entrant count');
 if(f==='bye'&&p.n>5){
  const b=a.find(x=>x.type==='bye'),w=a.find(x=>x.type==='wild');
  ok(b.alive.length===4&&w.alive.length===2&&w.events[0].ids.length===3&&w.alive.some(x=>!w.events[0].ids.includes(x)),'bye');
 }
 if(f==='pairs'&&p.n>5)ok(new Set(a.filter(x=>x.type.startsWith('pair')).flatMap(x=>x.events[0].ids)).size===4,'pairs');
 stats.draws++;stats.matches+=s.gamesPlayed;stats.ties+=s.tieGames;
 return s;
}
for(let n=2;n<=20;n++)for(let c=0;c<=3;c++){
 const p=pick(n,c);if(!p)continue;
 for(const f of n<=5?['ladder']:modes)run(p,f,731);
 for(const seed of [12,19])run(p,decide(p,'auto',seed,profiles.normal,180),seed);
}
for(let seed=1;seed<=50;seed++)run(pick(6),modes[seed%5],seed);
const sample=simulate(pick(6),'ladder',12,profiles.normal);
ok(sample.wait===750&&sample.total===6362&&sample.rt.seconds===602&&sample.stages===5,'time reference');
ok(sample.champion==='A'&&sample.revived[0]==='A'&&sample.parts.find(x=>x.out).removed.includes('A'),'return to victory');
ok(!pick(6,3)&&pick(6,2).size.join()==='2,2'&&pick(5).drops.join()==='1,1'&&pick(4).semi===3&&!pick(3,1),'edge cases');
for(const size of [6,8,13,17,20])for(const f of modes){
 const a=simulate(pick(size),f,12,profiles.fast),b=simulate(pick(size),f,12,{...profiles.fast,parallel:true});
 ok(a.total>=b.total&&a.champion===b.champion&&a.gamesPlayed===b.gamesPlayed&&JSON.stringify(a.parts.flatMap(x=>x.events))===JSON.stringify(b.parts.flatMap(x=>x.events)),'parallel results '+size+' '+f);
 stats.parallelComparisons++;
}
return stats;`;
const controls = String.raw`const elements=new Map(), tabs=['flow','players','compare'].map(tab=>({dataset:{tab},setAttribute(){}}));
const document={
 getElementById(key){
  if(!elements.has(key))elements.set(key,{value:'',innerHTML:'',textContent:'',hidden:true,disabled:false,dataset:{}});
  return elements.get(key);
 },
 querySelectorAll(){return tabs;}
};
function ensure(v,msg){if(!v)throw Error(msg);}
const click=(id,dataset={})=>document.onclick({target:{closest:()=>({id,dataset})}});
const change=(id,value,dataset={},min=0)=>document.onchange({target:{id,value:String(value),dataset,min}});
function checkScreen(){
 ensure($('error').hidden,$('error').textContent);
 ensure($('content').innerHTML&&!$('content').innerHTML.includes('undefined')&&!$('content').innerHTML.includes('NaN'),'empty or undefined content');
 ensure($('summary').innerHTML.includes('추첨 '+seed+'번'),'summary');
}
`;
const uiCheck = String.raw`checkScreen();
ensure(result.champion==='A'&&$('content').innerHTML.includes('A 우승'),'sample');
click('restart');ensure(!$('content').innerHTML.includes('A 우승'),'reveal');
click('step');ensure($('content').innerHTML.includes('C · A 탈락'),'step');
click('finish');ensure($('content').innerHTML.includes('A 우승'),'finish');
click('',{tab:'players'});checkScreen();ensure($('content').innerHTML.includes('복귀'),'ledger');
click('',{tab:'compare'});checkScreen();ensure($('content').innerHTML.includes('20명'),'by size');
click('',{format:'team'});checkScreen();ensure(f==='team'&&result.stages===4,'teams');
click('reset');click('reroll');checkScreen();ensure(seed===13,'next seed');
change('seed','12');checkScreen();ensure(result.champion==='A','reset seed');
change('seats',2);checkScreen();ensure(p.size.join()==='2,2'&&result.revived.length===2,'2 returns');
change('seats',1);change('after',1);checkScreen();ensure(result.wait===0,'immediate return');
change('rounds',1);checkScreen();ensure(p.first===3,'rounds');
change('people',17);change('first',3);change('after',2);checkScreen();ensure(p.p===6,'after 2');
change('mode','bye');checkScreen();ensure(f==='bye','single finalist');
click('',{n:'20'});click('',{pace:'fast'});change('target',180);checkScreen();ensure(result.total===10815,'target miss');
change('cost-prep',0.5,{cost:'prep'});checkScreen();ensure(result.total<10800,'target hit');
const tuned=result.total;
click('',{pace:'fast'});
document.onchange({target:{id:'parallel',value:'on',checked:true,dataset:{}}});checkScreen();
ensure(t.parallel&&result.total===8870&&f==='pairs','parallel');
click('',{pace:'normal'});checkScreen();ensure(t.parallel,'parallel remains');
change('mode','pairs');checkScreen();ensure(result.parts.some(x=>x.type==='bracket'),'semi bracket');
for(let n=2;n<=20;n++){
 change('people',n);checkScreen();ensure(p.n===n,'n');
 for (const key of ['players','compare','flow']){click('',{tab:key});checkScreen();}
 ensure(csv().includes(result.champion+' 우승')&&csv().charCodeAt(0)===65279,'csv winner');
}
click('reset');checkScreen();ensure(p.n===6&&seed===12&&result.total===6362,'reset');
return {tuned, sizes:19, tabs:3, example:result.champion, total:result.total, csvLines:csv().split('\n').length};`;
const stats = new Function(model + '\n' + check)();
console.log(stats);
assert.deepEqual(stats, {plans:25486,draws:474,matches:6129,ties:55,parallelComparisons:25});
const screen = new Function('"use strict";\n' + controls + '\n' + code + '\n' + uiCheck)();
console.log(screen);
assert.equal(screen.sizes, 19);
assert.equal(screen.example, 'A');
assert.equal(screen.total, 6362);
