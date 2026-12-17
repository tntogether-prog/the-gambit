// QA 시뮬레이터 전용. 원본 게임을 고치거나 방을 열지 않는다.
import { check, defaultPlan, roundOk, split } from '../../../../core/day-plan.js';
import { roundOptions, partitionRanks } from '../../../../core/dealer-options.js';

export const title = { main: '메인 매치', semi: '준결승', prison: '감옥동 매치', death: '데스매치', final: '결승', revive: '패자부활전', heat: '부활 예선' };
export const goal = n => Math.floor(n / 2) + 1;
export const same = (a,b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && new Set(a).size === a.length && new Set(b).size === b.length && a.every(x => b.includes(x));
export function planFor(n, opts = {}) {
  const p = opts.plan ? check(opts.plan) : defaultPlan(n, opts.rounds ?? null, opts.revive, opts.kinds, opts.bo3 ? 'bo3' : 'one');
  if (!p.ok || p.n !== n) throw new Error(p.reason || '계획과 시작 인원이 다릅니다.');
  const issue = conflicts(p)[0];
  if (issue) throw new Error(issue+' · 시작 전 설정을 바꿔 주세요.');
  return p;
}

// 실행할 게임이 없을 때 첫 판을 열지 않는다. 제안은 원래 총원·부활 목표·결승 방식을 바꾸지 않는다.
export function conflicts(plan) {
  if (!plan.ok) return [plan.reason || '설정 오류'];
  const issues=new Set();
  let reserved=0;
  for (const [i,r] of plan.rounds.entries()) {
    if (r.revive) {
      const tail=plan.rounds.slice(i+1), n=tail[0].x-r.count;
      if (![0,1,r.count===3?3:2].every(k=>remaining(n+k,tail,r.after+1))) issues.add('부활 뒤 진행안 없음');
      continue;
    }
    const o=roundOptions(r);
    if (!o.main.length) issues.add(r.semi?'준결승 6명 이상':'메인 후보 없음');
    if (!o.native.length && !o.rank.length) issues.add('탈락전 후보 없음');
    if (o.main.length===1 && o.main[0]==='square-count' && ++reserved>1) issues.add('네모 세기 재사용 필요');
  }
  return [...issues];
}
export function alternative(plan) {
  if (!plan.ok || !conflicts(plan).length) return null;
  const {n,revive,final}=plan;
  const order=(a,b)=>Math.abs(a-plan.R)-Math.abs(b-plan.R);
  const counts=Array.from({length:n-2+(revive?.count||0)},(_,i)=>i+1).sort(order);
  for (const R of counts) {
    const spots=revive?Array.from({length:R-1},(_,i)=>i+1).sort((a,b)=>Math.abs(a-revive.after)-Math.abs(b-revive.after)):[null];
    for (const after of spots) {
      const p=defaultPlan(n,R,revive?{...revive,after}:null,plan.picked,final,true);
      if (p.ok && !conflicts(p).length) return p;
    }
  }
  return null;
}

// 부활 수와 중도 이탈을 실제 인원으로 반영한다. 이미 한 경기의 순위는 바꾸지 않는다.
// 남은 라운드 수와 종류를 먼저 지키고, 안 되면 가까운 대안을 찾는다. 변경안은 확인 전까지 미적용.
export function remaining(n, old, first = 1) {
  if (n === 2) return [];
  if (n < 3 || n > 20) return null;
  const counts = Array.from({length: n-2}, (_,i) => i+1).sort((a,b)=>Math.abs(a-old.length)-Math.abs(b-old.length));
  for (const count of counts) {
    const memo = new Map();
    function path(x,i) {
      if (i === count) return x === 2 ? [] : null;
      const key = x + '/' + i;
      if (memo.has(key)) return memo.get(key);
      memo.set(key, null);
      const semi = i === count-1;
      const want = old[i]?.kind || ((first+i)%2 ? 'prison' : 'death');
      const aim = Math.ceil((x-2)/(count-i));
      const ks = (semi ? [x-2] : [1,2,3]).sort((a,b)=>Math.abs(a-aim)-Math.abs(b-aim));
      for (const k of ks) for (const kind of [want, want === 'prison' ? 'death' : 'prison']) {
        if (k>3 || !roundOk(x,k,kind,semi) || (!semi && x < 5)) continue;
        const r = {no:first+i,x,k,...split(x,k,kind,semi)};
        const options = roundOptions(r);
        if (!options.main.length || !(options.native.length || options.rank.length)) continue;
        const rest = path(x-k,i+1);
        if (rest) { const rows = [r,...rest]; memo.set(key,rows); return rows; }
      }
      return null;
    }
    const rows = path(n,0);
    if (rows) return rows;
  }
  return null;
}

export function choices(r, role, played) {
  if (role === 'revive') return ['split-steal'];
  if (role === 'final' || role === 'death') return roundOptions({x:2,m:2,e:1,d:0,kind:'death'},played).native;
  const o = roundOptions(r,played);
  if (role === 'prison') {
    const all = [...o.native,...o.rank];
    const fresh = all.filter(g=>!played.includes(g));
    return fresh.length ? fresh : all;
  }
  // 미통과자 사이의 등수를 새로 만들지 않는다. 한 번 쓴 네모 세기는 되풀이하지 않는다.
  return o.main.filter(id=> id !== 'square-count' || (!r.d && !played.includes(id)));
}

// 개인 코드는 한 회차용이다. 두 사람이 각각 입력해야 하며, 코드를 공개 상태에 싣지 않는다.
export function mingle(ids, rng, key, previous = {}) {
  const codes = {}, seen = new Set(Object.values(previous).map(v=>v.code));
  for (const uid of ids) {
    let code;
    do { code = String(1000 + rng.int(9000)); } while (seen.has(code));
    codes[uid] = {code, entered:[], met:[], bad:0, wait:0, ready:false};
    seen.add(code);
  }
  return { key, ids:[...ids], codes, needed:Math.min(2,ids.length-1), quorum:goal(ids.length) };
}
export function exchange(m, uid, key, input, now) {
  if (!m || m.key !== key || !m.ids.includes(uid)) return '이번 휴식에 참여할 수 없습니다.';
  const mine = m.codes[uid];
  if (input === 'ready') {
    if (mine.met.length < m.needed) return '서로 번호를 확인한 사람이 부족합니다.';
    mine.ready = true;
    return '';
  }
  if (mine.wait > now) return '잠시 뒤 다시 시도해 주세요.';
  const other = m.ids.find(id=>m.codes[id].code === input);
  if (!other) {
    if (++mine.bad >= 5) { mine.wait = now + 30000; mine.bad = 0; }
    return '이번 휴식의 네 자리 번호를 확인해 주세요.';
  }
  if (uid === other) return '내 번호예요. 상대의 번호를 넣어 주세요.';
  if (mine.entered.includes(other)) return '이미 입력한 번호예요.';
  mine.entered.push(other);
  if (m.codes[other].entered.includes(uid)) {
    mine.met.push(other);
    m.codes[other].met.push(uid);
  }
  return '';
}
export const countReady = m => m.ids.filter(id=>m.codes[id].ready).length;

// 순위가 걸친 경우 같은 등수 안에서만 재대결 결과를 받을 수 있다. 지갑에는 원래 공동순위를 쓴다.
export function cut(players, result, sizes, order = null, allowUnranked = false) {
  const r = {rankings:(result.rankings || []).map(row=>({...row})),unranked:result.unranked || []};
  if (allowUnranked && r.unranked.length) {
    const ids = r.unranked.flatMap(row => row.ids || []);
    if (sizes[2] || ids.length !== sizes[1] || !sizes[0]) return {ok:false, reason:'미통과 인원과 탈락 후보 수가 다릅니다.'};
    r.rankings.push({rank:sizes[0]+1,ids});
    r.unranked = [];
  }
  const normal = partitionRanks(players,r,sizes);
  if (normal.ok || !normal.reason.includes('동점')) return normal;
  const tied = new Map();
  for (const row of r.rankings) tied.set(row.rank,[...(tied.get(row.rank)||[]),...row.ids]);
  const edges = sizes.map((_,i)=>sizes.slice(0,i+1).reduce((a,b)=>a+b,0));
  const groups = [...tied].filter(([a,ids])=>edges.some(n=>a<=n && a+ids.length>n+1));
  const need = groups.map(([,ids])=>ids);
  if (!order || order.length!==need.length || need.some((ids,i)=>!same(ids,order[i]))) return {...normal,need};
  const rows = r.rankings.filter(row=>!groups.some(([rank])=>row.rank===rank));
  groups.forEach(([rank],i)=>order[i].forEach((id,j)=>rows.push({rank:rank+j,ids:[id]})));
  return partitionRanks(players,{rankings:rows},sizes);
}

// 기본값은 경기 도중 양쪽 모두 비공개. 이미 공개된 쇼다운 외에는 카드 값을 읽지 않는다.
export function spectatorPoker(view) {
  const show = view?.show;
  if (!show?.cards || !['show','over'].includes(view.phase) || show.kind==='fold') return [];
  return view.pids.map(id=>[id,show.cards[id]]);
}
