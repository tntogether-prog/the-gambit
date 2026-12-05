import random, sys, statistics as st
def game(rule, f, rng, max_turns=60):
    N=4
    score=[0]*N
    nxt=[5]                       # 다음 컵 번호
    lower=[0,1,2,3]; upper=[None]*N
    lead=rng.randrange(N); upper[lead]=4
    cups={i:[1,1] for i in range(5)}          # 실제 내용
    lost={i:set() for i in range(N)}          # 플레이어별로 놓친 컵
    votes=set(); color=0
    resets=0; first=None; track=None
    def fresh(lead_now):
        nonlocal cups, lower, upper
        cups={i:[1,1] for i in range(nxt[0], nxt[0]+5)}
        ids=list(cups); nxt[0]+=5
        lower=ids[:4]; upper=[None]*N; upper[lead_now]=ids[4]
        for p in range(N): lost[p].clear()
    for turn in range(max_turns):
        # 리셋 투표
        low=min(score)
        for p in range(N):
            if p in votes: continue
            pr=0.15*len(lost[p]) + (0.05 if score[p]==low else 0)
            if rng.random()<pr: votes.add(p)
        if len(votes)>=3:
            non=[p for p in range(N) if p not in votes]
            chal=None
            for p in non:
                if len(lost[p])==0: score[p]+=3; chal=p
                elif len(lost[p])==1 and rng.random()<0.1: score[p]-=2; chal=p
            votes.clear(); resets+=1
            if rule=='A': newlead=lead
            elif rule=='B': newlead=chal if chal is not None else lead
            else: newlead=rng.randrange(N)
            if first is None: first=dict(lead=newlead, chal=chal, s0=score[:], t=turn)
            lead=newlead; fresh(lead)
        # 선의 행동: 아래 컵에 1~5개 넣고 전달
        k=rng.randint(1,5); b=rng.randint(0,k)
        c=lower[lead]; cups[c][0]+=b; cups[c][1]+=k-b
        for p in range(N):
            if rng.random()<f: lost[p].add(c)
        recv=rng.choice([p for p in range(N) if p!=lead])
        lower[lead]=upper[lead]; upper[lead]=None; upper[recv]=c
        truth=cups[c][color]
        if c in lost[recv]:
            ans=truth if rng.random()<0.2 else truth+rng.choice([-2,-1,1,2])
        else: ans=truth
        doubters=[]
        for p in range(N):
            if p==recv: continue
            if c in lost[p]:
                if rng.random()<0.05: doubters.append(p)
            elif ans!=truth and rng.random()<0.9: doubters.append(p)
        color^=1
        if doubters:
            d=rng.choice(doubters)
            if ans!=truth: score[d]+=1; score[recv]-=1; loser=recv
            else: score[d]-=1; loser=d
            del cups[c]; upper[recv]=None
            for p in range(N): lost[p].discard(c)
            nid=nxt[0]; nxt[0]+=1; cups[nid]=[1,1]; upper[loser]=nid; lead=loser
        else:
            lead=recv
        if first is not None and track is None and turn-first['t']>=6:
            track=[score[i]-first['s0'][i] for i in range(N)]
        if max(score)>=5 and score.count(min(score))==1:
            return score.index(min(score)), turn+1, resets, first, track
    m=min(score); return rng.choice([i for i in range(N) if score[i]==m]), max_turns, resets, first, track
def run(rule,f,n,seed):
    rng=random.Random(seed); el_lead=0; el_chal=0; nchal=0; nfirst=0; L=[]; R=[]; dl=[]; do=[]
    for _ in range(n):
        out,T,res,first,track=game(rule,f,rng); L.append(T); R.append(res)
        if first:
            nfirst+=1; el_lead+= (out==first['lead'])
            if first['chal'] is not None: nchal+=1; el_chal+=(out==first['chal'])
            if track:
                dl.append(track[first['lead']]); do.append((sum(track)-track[first['lead']])/3)
    return dict(rule=rule,f=f,len=round(st.mean(L),1),resets=round(st.mean(R),2),
                p_reset=round(nfirst/n,3), elim_newlead=round(el_lead/max(nfirst,1),4),
                elim_chal=round(el_chal/max(nchal,1),4),
                d6_lead=round(st.mean(dl),3) if dl else None, d6_others=round(st.mean(do),3) if do else None)
n=int(sys.argv[1])
for f in (0.10,0.20,0.30):
    for rule in 'ABC':
        print(run(rule,f,n,seed=1234))
