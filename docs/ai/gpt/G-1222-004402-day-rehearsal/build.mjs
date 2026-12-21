// 12.21-4 리허설 기록에서 하나로 열리는 오프라인 파일을 만든다.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const [dir,output]=process.argv.slice(2);
assert.ok(dir&&output,'node build.mjs <기록 폴더> <HTML 파일>');
const read=p=>readFileSync(p,'utf8');
const cases = [
  ...Array.from({length:16},(_,i)=>[i+5,1,'one']),
  ...Array.from({length:9},(_,i)=>[17,i+2,'one']),
  [8,3,'one'],[8,1,'bo3']
];
const reports=cases.map(([n,seed,final])=>{
  const r=JSON.parse(read(join(dir,[n,seed,final].join('-')+'.json')));
  assert.deepEqual([r.n,r.seed,r.final],[n,seed,final]);
  return r;
});
reports.sort((a,b)=>a.n-b.n||a.seed-b.seed||b.final.localeCompare(a.final));
assert.equal(new Set(reports.map(r=>r.build)).size,1);
assert.ok(Array.from({length:16},(_,i)=>i+5).every(n=>reports.some(r=>r.n===n&&r.seed===1&&r.final==='one'&&r.score)));
for(const n of [8,17])assert.ok(reports.some(r=>r.n===n&&r.stopped));
for(const r of reports){
  const tie=(r.n===17&&r.seed===7)||(r.n===8&&r.seed===3);
  assert.equal(!!r.stopped,tie);
  assert.equal(!!r.score,!tie);
  if(tie){
    const last=r.games.at(-1);
    assert.equal(last.id,'time-auction');
    assert.equal(last.before.length,6);
    assert.deepEqual(last.out,[]);
    assert.equal(last.no,r.n===17?6:2);
  }
  assert.equal(r.build,'12.21-4','이 리허설은 12.21-4 기록용입니다. 다른 판은 진행 규칙과 안내 문구를 확인해 주세요.');
  assert.ok(Object.keys(r.names).every(id=>/^U\d\d$/.test(id)));
  for(const g of r.games){
    assert.ok(g.ranks.every(row=>row.ids.length===1));
    assert.deepEqual(new Set(g.ranks.flatMap(row=>row.ids)),new Set(g.players));
    assert.ok(g.before.every(id=>Object.hasOwn(r.names,id)));
    assert.ok(g.endAt>=g.playAt && g.playAt>=g.drawAt);
  }
}
const data=JSON.stringify(reports).replaceAll('<','\\u003c');
const template=read(new URL('./replay.html.in',import.meta.url));
writeFileSync(output,template.replace('__REHEARSAL_DATA__',()=>data),{flag:'wx'});
console.log(reports.length,'records',reports.filter(r=>r.score).length,'complete',reports.reduce((n,r)=>n+r.games.length,0),'games');
