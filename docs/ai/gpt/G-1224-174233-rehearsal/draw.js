// Offline rehearsal. Derive who actually plays from the previous game's result.
// Durations and presentation belong to the caller; changing the budget only
// changes the draw and the published game options.
import { CONFIG } from '../../../../config.js';
import { makeRng } from '../../../../core/rng.js';
import { GAMES } from '../../../../core/registry.js';
import { candidates } from '../../../../core/dealer.js';
import { revivalGame, revivalConfig, revivalGroups, revivalWinner } from '../../../../core/revival.js';

// Same valid brackets as G-1224-034548. Never create a one-person return group.
const baseSeats=n=>n<4?0:n<=12?1:2;
const ids=n=>Array.from({length:n},(_,i)=>i);
const sum=arr=>arr.reduce((a,b)=>a+b,0);
const memoPlans=new Map();
export function schedules(n,count){
 if(!Number.isInteger(n)||n<2||n>20||!Number.isInteger(count)||count<0||count>3)return [];
 const key=n+'-'+count;
 if(memoPlans.has(key))return memoPlans.get(key);
 const plans=[];
 function add(drops,after){
  const p=sum(drops.slice(0,after));
  const size=ids(count).map(i=>Math.floor(p/count)+Number(i<p%count));
  if(count&&(n-p<2||size.some(x=>!revivalGame(x))))return;
  let live=n;
  const rounds=drops.map((drop,i)=>{const at=live;live+=Number(i+1===after)*count-drop;return {at,drop};});
  if(rounds.some(x=>x.at<3||x.at-x.drop<2))return;
  plans.push({n,count,after,rounds,drops,first:drops[0]||1,size,p,semi:live,r:drops.length});
 }
 if(n<=5){
  if(!count)add(n===5?[1]:[],0);
  else if(count===1&&n>=4)add([1,1],2);
 }else{
  const total=n-4+count;
  function distribute(k,t,first){
   if(!k)return t===0?[]:null;
   if(t<k+Number(first)||t>3*k)return null;
   return ids(k).map(i=>Math.floor(t/k)+Number(i<t%k));
  }
  for(let r=1;r<total;r++){
   if(!count){const a=distribute(r,total,true);if(a)add(a,0);continue;}
   for(let after=1;after<=r;after++)for(let p=2*count;p<=Math.min(total,n-2,7*count);p++){
    const a=distribute(after,p,true),b=distribute(r-after,total-p,false);
    if(a&&b)add([...a,...b],after);
   }
  }
 }
 memoPlans.set(key,plans);return plans;
}
function pick(n,count=baseSeats(n),opts={}){
 const r=n<=6?2:Math.max(3,Math.ceil((n-4+count)/3));
 let best=null,cost=Infinity;
 for(const p of schedules(n,count)){
  if(Object.keys(opts).some(k=>opts[k]!=null&&opts[k]!==p[k]))continue;
  const s=1000*Math.abs(p.r-r)+100*Math.abs(p.after-(n>=13?3:2))+(n===6&&p.first!==2?40:0)+sum(p.drops.map((v,i)=>2*v*v+i*v/100));
  if(s<cost){cost=s;best=p;}
 }
 return best;
}

// An entry +/- moves one elimination between two adjacent rounds.
// Keep the return groups and final four valid after each edit.
export function customPlan(plan, drops) {
  if(plan.n<6 || !Array.isArray(drops) || drops.length!==plan.r || drops[0]<2 ||
     drops.some(k=>!Number.isInteger(k)||k<1||k>3))return null;
  const p=sum(drops.slice(0,plan.after));
  const size=ids(plan.count).map(i=>Math.floor(p/plan.count)+Number(i<p%plan.count));
  if(size.some(x=>!revivalGame(x)))return null;
  let live=plan.n;
  const rounds=drops.map((drop,i)=>{const at=live;live+=Number(i+1===plan.after)*plan.count-drop;return {at,drop};});
  if(live!==4||rounds.some(x=>x.at-x.drop<2))return null;
  return {...plan,rounds,drops,p,size,first:drops[0]};
}

export function distribution(n,round,k,prisons=[]) {
  if(n<5 || n===5&&k===3)return {kind:'solo',m:0,d:k,e:0};
  const prison=round===1&&n>=6 || n>=6&&prisons.includes(round);
  const d=Number(!prison&&k>1);
  const m=prison?(k===2&&n===6?3:Math.min(6,n-1)):2*(k-d);
  return {kind:prison?'prison':'death',m,d,e:k-d};
}

const modes = ['top','ladder','bye','team','pairs'];
export function getPlan(opts) {
  const { n, seed=12, target=180, mode='auto', revive, rounds:r, after, first } = opts;
  const count = revive ?? baseSeats(n);
  const base = pick(n,count,{r,first,after}) || pick(n,count,{r,first}) ||
    pick(n,count,{r}) || pick(n,count) || pick(n);
  const p = base && (customPlan(base,opts.drops)||base);
  if (!p) throw Error('참가 인원은 2~20명입니다.');
  // Keep the special 2 vs 2 heavy13 format opt-in if the return heats use it already.
  const choices = target<=150 ? ['top','pairs'] : p.size.some(n=>revivalGame(n)==='heavy13') ? modes.filter(m=>m!=='team') : modes;
  const style = n<=5 ? 'ladder' : modes.includes(mode) ? mode :
    n===6 ? (target<150?'top':'ladder') : makeRng('format-'+seed).pick(choices);
  return {...p,mode:style};
}

const tieRules = {tieBreak:true, passCount:1, need:2, attempts:1, qMs:60000, gapMs:8000, countMs:3000,
  mainCount:30, source:'gen', order:'easy', easy:['num3','num4','ones','sparse'], hard:false, units:null};
const fastDuels = ['black-white','black-white-2','monorail','twelve-janggi','formula-signal','gyeol-hap','laser-janggi'];
const duels = [...fastDuels,'point-omok','indian-poker','double-sided-poker','hexagon'];
const problem = (m,n) => n<m.minPlayers || n>m.maxPlayers || m.parity==='even'&&n%2 || m.parity==='odd'&&!(n%2);
const list = players => players.join(' · ');
const same = (a,b) => a.length===b.length && new Set(a).size===a.length && a.every(x=>b.includes(x));

function settings(id,kind,n,opts,repeat,rankOnly) {
  const role = rankOnly||kind==='revival' ? 'revival' :
    id==='hit-stay' ? 'semi' : kind==='main' && !['piggy-bank','sniper-holdem','formula-tower'].includes(id) ? 'main' : kind==='final' ? 'final' : 'elim';
  const cfg = {...CONFIG.games[id],stageKind:kind,role,gbEnabled:false};
  const {target=180}=opts;
  if(id==='time-auction')cfg.legacyBid=!!opts.legacyBid;
  const short=target<=150, tight=target<=120;
  // Budgets control rule parameters, never the time already spent on a match.
  const tier=(two,twoHalf,three,threeHalf,four,five)=>target<=120?two:target<=150?twoHalf:
    target<=180?three:target<=210?threeHalf:target<=240?four:five;
  if (role==='revival') Object.assign(cfg,revivalConfig(id));
  if (id==='square-count') Object.assign(cfg,tieRules);
  if (id==='hit-stay') Object.assign(cfg,{maxHands:tier(2,3,4,6,8,10),anteEvery:3});
  if (id==='sniper-holdem') cfg.maxHands = tier(2,3,4,5,6,8);
  if (id==='piggy-bank') cfg.maxTurns = tier(8,10,14,16,20,24);
  if (id==='formula-tower') cfg.maxProblems=tier(3,4,5,6,8,10);
  if (id==='time-auction' && (kind==='main'||kind==='prison') && n>=5) Object.assign(cfg,{role:'main',rounds:19,budgetMs:tier(90000,120000,180000,240000,300000,300000)});
  if (id==='trust-pairs') {
    const base=GAMES.get(id).pace(n);
    cfg.rounds = Math.min(base.rounds,tier(4,6,8,12,12,12));
    cfg.pickMs = short ? (tight?60000:90000) : base.pickMs;
  }
  if (id==='two-thirds' && opts.ten) cfg.rounds=10;
  if (short) {
    if (id==='lone-number') cfg.rounds=tight?5:7;
    if (id==='bluff-relay') cfg.laps=tight?1:2;
    if (id==='price-market') cfg.pickMs=tight?50000:75000;
    if (id==='two-thirds' && !opts.ten) cfg.rounds=tight?4:6;
  }
  if (['gyeol-hap','hexagon'].includes(id)) Object.assign(cfg,{mainBoards:tier(2,2,3,4,5,6),extBoards:1});
  if (['indian-poker','double-sided-poker'].includes(id)) cfg.maxHands=tier(4,6,8,12,16,20);

  if (id==='formula-signal' && short) cfg.maxRounds=6;
  if (id==='laser-janggi') cfg.maxPlies=short?30:60;
  if (id==='twelve-janggi') cfg.maxMoves=short?40:80;
  if (repeat && kind==='main' && role==='main') {
    // Four successive 11+ player rounds can exhaust all three large main games.
    if (['trust-pairs','lone-number','two-thirds'].includes(id) && !(id==='two-thirds'&&opts.ten)) {
      cfg.rounds=Math.max(3,cfg.rounds-2);
    } else if (id==='bluff-relay') cfg.laps=(cfg.laps||3)===1?2:1;
    else if (id==='doubt-bet') Object.assign(cfg,{declareMs:12000,betMs:30000});
    else if (cfg.pickMs) cfg.pickMs=Math.round(cfg.pickMs*.8);
  }
  return cfg;
}
function variant(cfg) {
  return [
    cfg.rounds && cfg.rounds+'판', cfg.pickMs && cfg.pickMs/1000+'초씩',
    cfg.laps && cfg.laps+'바퀴', cfg.maxHands && '최대 '+cfg.maxHands+'판',
    cfg.mainBoards && '본판 '+cfg.mainBoards+'개', cfg.maxTurns && '최대 '+cfg.maxTurns+'차례',
    cfg.maxPlies && '최대 '+cfg.maxPlies+'수',cfg.maxMoves && '최대 '+cfg.maxMoves+'수',
    cfg.maxProblems && '최대 '+cfg.maxProblems+'문제',cfg.maxRounds && '최대 '+cfg.maxRounds+'회',cfg.betMs && cfg.declareMs && '베팅 '+cfg.betMs/1000+'초'
  ].filter(Boolean).join(' · ');
}

export function tournament(opts,run) {
  const {n,seed=12,target=180} = opts;
  const plan = getPlan(opts);
  const rng = makeRng('pick-'+seed), seats = makeRng('seats-'+seed);
  const roster = ids(n).map(i=>String.fromCharCode(65+i));
  const log = [], revived=[];
  let live=roster.slice(), round=0, last, previousMain;
  const counts=new Map();
  const fresh = pool => {
    const min=Math.min(...pool.map(id=>counts.get(id)||0));
    return pool.filter(id=>(counts.get(id)||0)===min);
  };
  function start(kind,title,players,rule,ids,extra={}) {
    const pool=fresh(ids);
    if (!pool.length || !same(players,players)) throw Error(title+' 배정 오류');
    const id=rng.pick(pool), repeat=counts.get(id)||0;
    if (problem(GAMES.get(id).meta,players.length)) throw Error(title+' 지원 인원 오류');
    const config=settings(id,kind,players.length,opts,repeat,extra.rankOnly);
    const step={kind,title,round,players:players.slice(),pool,id,config,rule,
      variant:variant(config),repeat:repeat+1,removed:[],returned:[],outcome:'',...extra};
    log.push({id,k:'game'}); counts.set(id,repeat+1);
    const game=run(step);
    last=step;
    return game;
  }
  function change(removed=[],returned=[],label='') {
    if (removed.some(x=>!live.includes(x)) || returned.some(x=>live.includes(x)||!roster.includes(x)))
      throw Error('탈락 또는 복귀 명단 오류');
    live=live.filter(x=>!removed.includes(x)).concat(returned);
    if (!same(live,live)) throw Error('중복 참가자');
    last.removed=removed.slice(); last.returned=returned.slice();
    last.outcome=[label,removed.length?list(removed)+' 탈락':'',returned.length?list(returned)+' 복귀':''].filter(Boolean).join('  /  ');
  }
  function tie(people,context=last.title,reason='진출자를 정해야 합니다.') {
    const why=context+'에서 '+list(people)+' 님이 동점입니다. '+reason;
    last.outcome+=(last.outcome?'  /  ':'')+list(people)+' 동점 · 네모 세기로 결정';
    for(let retry=0;retry<3;retry++) {
      const g=start('tie','동점 판정',people,why+' 네모 세기에서 먼저 두 번 맞힌 사람이 앞섭니다.',['square-count'],{context,why});
      const winner=g.res.rankings[0]?.ids[0];
      if (people.includes(winner)) {last.outcome=winner+' 동점전 승리';return winner;}
      last.outcome='두 번 맞힌 사람이 없어 다시 겨룹니다.';
    }
    throw Error('동점전 미확정');
  }
  function rank(g,players,cuts) {
    const source=last.title;
    const rows=g.res.rankings.flatMap(row=>row.ids.map(id=>({rank:row.rank,id}))).sort((a,b)=>a.rank-b.rank);
    if(!same(rows.map(x=>x.id),players)) throw Error(last.title+' 순위 미확정');
    const order=[];
    for (let i=0;i<rows.length;) {
      let j=i+1;
      while(j<rows.length && rows[j].rank===rows[i].rank)j++;
      const group=rows.slice(i,j).map(x=>x.id);
      const slots=Math.max(0,...cuts.filter(b=>i<b&&b<j).map(b=>b-i));
      for(let k=0;k<slots;k++) {
        const w=tie(group.slice(),source,'통과와 탈락 또는 재대결을 가르는 순위를 정합니다.'); order.push(w); group.splice(group.indexOf(w),1);
      }
      order.push(...group); i=j;
    }
    return order;
  }
  function duel(people,kind,title,series=null) {
    let pool=fresh(duels.filter(id=>!series?.seen.includes(id)));
    if (target<=150) {
      const preference = pool.filter(id=>fastDuels.includes(id));
      if(preference.length) pool=preference;
      else if(pool.length>1) pool=pool.filter(id=>id!=='point-omok');
    }
    const prev=log.at(-1)?.id;
    if (prev?.startsWith('black-white') && pool.some(id=>!id.startsWith('black-white'))) pool=pool.filter(id=>!id.startsWith('black-white'));
    const label=kind==='final'?'우승':kind==='semi'?'결승 진출':'통과';
    const {res}=start(kind,title,people,series?list(people)+' 두 분 중 두 경기를 먼저 이긴 사람이 우승합니다.':list(people)+' 중 승자는 '+label+'합니다.',pool);
    const lost=res.eliminated;
    if (lost?.length!==1 || !people.includes(lost[0])) throw Error(title+' 승자 미확정');
    const winner=people.find(x=>x!==lost[0]);
    if(series){
      series.seen.push(last.id);
      series.wins[winner]++;
      const score=people.map(id=>id+' '+series.wins[id]+'승').join(' · ');
      if(series.wins[winner]<2){change([],[],winner+' 승리 / '+score);return;}
      change(lost,[],winner+' 우승');last.outcome=winner+' 우승 · '+lost[0]+' 준우승 / '+score;return;
    }
    change(lost,[],winner+' '+label);
    if(kind==='final') last.outcome=winner+' 우승 · '+lost[0]+' 준우승';
  }

  function small(people,k,kind,title,extra='') {
    const size=people.length;
    const native=k===1 ? (size===4?['piggy-bank','sniper-holdem']:['sniper-holdem','formula-tower']) : [];
    const byRank=size===3?['time-auction']:['heavy13'];
    const choices=fresh([...native,...byRank]);
    const rule=extra+'하위 '+k+'명이 탈락합니다.';
    const rankOnly=!choices.some(x=>native.includes(x));
    const g=start(kind,title,people,rule,choices.filter(x=>byRank.includes(x)===rankOnly),{rankOnly});
    const removed=rankOnly?rank(g,people,[size-k]).slice(-k):g.res.eliminated;
    if (removed.length!==k) throw Error('소인원 순위가 확정되지 않았습니다.');
    change(removed,[],kind==='semi'?list(people.filter(x=>!removed.includes(x)))+' 결승 진출':'');
  }

  function ordinary(drop) {
    const n=live.length, title=round+'라운드';
    if(n<5 || (n===5 && drop===3)) return small(live,drop,'main',title+' · 소인원 순위전');
    let pool = candidates(GAMES,{kind:'main',players:live},problem,log);
    const reserve=new Set(plan.size.map(revivalGame));
    if (round===1 && plan.first>=3) reserve.add('time-auction');
    if (pool.some(id=>!reserve.has(id))) pool=pool.filter(id=>!reserve.has(id));
    if (pool.length>1 && previousMain) pool=pool.filter(id=>id!==previousMain);
    const {kind,d:direct,m:group}=distribution(n,round,drop,opts.prisons);
    const prison=kind==='prison';
    const place=prison?'감옥동':'1대1 데스매치';
    const pass=n-direct-group;
    const rule='상위 '+pass+'명은 통과합니다. '+(direct?'최하위 한 명은 바로 탈락합니다. ':'')+
      '나머지 '+group+'명은 '+place+'에서 겨룹니다. 이 라운드에서는 총 '+drop+'명이 탈락합니다.';
    const g=start('main',title+' · 메인 매치',live,rule,pool);
    previousMain=last.id;
    const order=rank(g,live,[pass,n-direct]), players=order.slice(pass,n-direct);
    change(order.slice(n-direct),[],list(order.slice(0,pass))+' 통과 · '+list(players)+' '+place+'행');
    if (prison) {
      const ids=group===3?['gradation']:group===6&&drop===2?['russian-roulette','time-auction']:['time-auction'];
      const match=start('prison',title+' · 감옥동',players,
         group+'명이 겨뤄 하위 '+drop+'명이 함께 탈락합니다.',ids);
      const removed=last.id==='time-auction'?rank(match,players,[group-drop]).slice(-drop):match.res.eliminated;
      if(removed.length!==drop)throw Error('첫 동시 탈락 인원 불일치');
      change(removed,[],list(players.filter(x=>!removed.includes(x)))+' 생존');
    } else {
      const queue=seats.shuffle(players);
      for(let i=0;queue.length;i++) duel(queue.splice(0,2),'death',title+' · 데스매치 '+(i+1));
    }
  }

  function revive() {
    const applicants=roster.filter(x=>!live.includes(x)),groups=revivalGroups(applicants,plan.count,seats.shuffle);
    if(!groups||groups.length!==plan.count) throw Error('패자부활전 조 편성 오류');
    for(let i=0;i<groups.length;i++) {
      const {id,players}=groups[i];
      const g=start('revival','패자부활전 · '+(i+1)+'조',players,
        players.length+'명 가운데 조 1위 한 명만 복귀합니다.',[id],
        {series:'revival',group:i+1,groups:groups.length});
      const first=revivalWinner(players,g.res);
      if(!first) throw Error('부활전 순위 오류');
      const winner=first.winner||tie(first.ties,last.title,'복귀할 한 명을 정합니다.');
      revived.push(winner);
      change([],[winner]);
    }
  }

  function semis() {
    if(live.length===2) return;
    if(live.length===3) return small(live,1,'semi','3강');
    const mode=plan.mode, four=seats.shuffle(live);
    if(mode==='pairs') {
      duel(four.slice(0,2),'semi','준결승 A');
      duel(four.slice(2),'semi','준결승 B');
    } else if(mode==='team') {
      const a=four.slice(0,2), b=four.slice(2), teams=[a,b];
      const g=start('semi','준결승 · 팀전',four,list(a)+' 팀과 '+list(b)+' 팀이 겨룹니다. 합산 벌점이 낮은 팀의 두 명이 결승에 갑니다. 같으면 팀별 첫 주자가 네모 세기로 겨룹니다.',['heavy13'],{rankOnly:true,teams});
      const totals=teams.map(team=>sum(team.map(x=>g.state.pen[x])));
      const score=teams.map((team,i)=>list(team)+' 팀 '+totals[i]+'점').join(' / ');
      last.outcome=score;
      const w=totals[0]===totals[1]?Number(tie([a[0],b[0]])===b[0]):Number(totals[1]<totals[0]);
      change(teams[1-w],[],score+' · '+list(teams[w])+' 결승 진출');
    } else {
      const k=mode==='top'?2:mode==='bye'?1:3;
      const rules={top:'상위 두 명만 결승에 갑니다.',bye:'1위는 결승 직행, 남은 세 명은 다시 겨룹니다.',ladder:'4위가 탈락하고 세 명이 다시 겨룹니다.'};
      const g=start('semi','준결승 · 4강',live,rules[mode],['hit-stay']);
      const order=rank(g,live,[k]);
      if(mode==='bye') {
        change([],[],order[0]+' 결승 직행');
        const players=order.slice(1);
        const sub=start('semi','준결승 · 마지막 한 자리',players,'이 경기의 1위가 '+order[0]+' 님과 결승에서 만납니다.',['gradation']);
        change(sub.res.eliminated,[],sub.res.rankings[0].ids[0]+' 결승 진출');
      } else {
        change(order.slice(k),[],list(order.slice(0,k))+(k===2?' 결승 진출':' 3강 진출'));
        if(k===3) small(live,1,'semi','3강');
      }
    }
  }

  for(const {at,drop} of plan.rounds) {
    if(live.length!==at) throw Error('라운드 시작 인원 불일치');
    round++;
    ordinary(drop);
    if(live.length!==at-drop) throw Error('라운드 종료 인원 불일치');
    if(plan.count && plan.after===round) revive();
  }
  round=0;
  semis();
  if(live.length!==2) throw Error('결승 참가 인원 오류');
  if(opts.final==='bo3'){
    const series={seen:[],wins:Object.fromEntries(live.map(id=>[id,0]))};
    for(let i=1;i<=3&&live.length>1;i++)duel(live,'final','결승 '+i+'경기',series);
  }else duel(live,'final','결승');
  if(live.length!==1 || revived.length!==plan.count) throw Error('최종 인원 오류');
  return {champion:live[0],plan,revived};
}
