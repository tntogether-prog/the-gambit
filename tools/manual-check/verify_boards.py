import sys, re, itertools
txt = open(sys.argv[1], encoding='utf-8').read()
a = txt.index('네모 세기 문제판과 정답'); b = txt.index('헥사곤 문제판과 정답'); c = txt.index('결! 합! 문제판과 정답'); d = txt.index('히든 워드 봉투와 연상표')
def boards(seg):
    out=[]
    for m in re.finditer(r'\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*문제 띄우기\s*\|\s*\n\[details\] ▸ 딜러 정답\n([^\n]*)\n', seg):
        out.append((int(m.group(1)), m.group(2).strip(), m.group(3).strip()))
    return out
# ---------- 네모 세기
print('=== 네모 세기')
bad=0; nb=boards(txt[a:b]); print('판 수', len(nb))
stats=[]
for n, layout, ans in nb:
    grid_s, tgt = layout.split('· 목표'); tgt=int(tgt)
    grid=[[int(x) for x in row.split()] for row in grid_s.split('/')]
    R=len(grid); C=len(grid[0]); assert all(len(r)==C for r in grid), (n,'ragged')
    found=set()
    for r1 in range(R):
        for r2 in range(r1,R):
            for c1 in range(C):
                for c2 in range(c1,C):
                    s=sum(grid[r][cc] for r in range(r1,r2+1) for cc in range(c1,c2+1))
                    if s==tgt: found.add((chr(65+c1)+str(r1+1), chr(65+c2)+str(r2+1)))
    m=re.match(r'(\d+)개\s*(.*)', ans); cnt=int(m.group(1)); rest=m.group(2)
    listed=set()
    if '없음' not in rest:
        for item in rest.split('/'):
            p,q=[x.strip() for x in item.strip().split('–')]
            listed.add((p,q))
    ok = (cnt==len(found) and listed==found)
    stats.append((n,R,C,tgt,len(found)))
    if not ok:
        bad+=1; print(' 불일치 판',n,'표기',cnt,'실제',len(found),'누락',sorted(found-listed),'초과',sorted(listed-found))
print(' 불일치 수:', bad); print(' (판,행,열,목표,정답수):', stats)
# ---------- 헥사곤
print('=== 헥사곤')
rows=[3,4,5,4,3]; letters='ABCDEFGHIJKLMNOPQRS'
coords={}; i=0
for ri,(n,r) in enumerate(zip(rows,range(-2,3))):
    qstart = max(-2, -2 - r)
    for k in range(n):
        coords[letters[i]]=(qstart+k, r); i+=1
inv={v:k for k,v in coords.items()}
lines=set()
for (q,r),L in inv.items():
    for dq,dr in ((1,0),(0,1),(1,-1)):
        p2=(q+dq,r+dr); p3=(q+2*dq,r+2*dr)
        if p2 in inv and p3 in inv: lines.add(frozenset((L,inv[p2],inv[p3])))
print(' 직선 3칸 수:', len(lines))
hb=boards(txt[b:c]); print(' 판 수', len(hb)); bad=0; hstats=[]
for n, layout, ans in hb:
    grid_s, tgt = layout.split('· 목표'); tgt=int(tgt)
    nums=[int(x) for x in grid_s.replace('/',' ').split()]; assert len(nums)==19,(n,len(nums))
    assert [len(r.split()) for r in grid_s.split('/')]==rows,(n,'row shape')
    val=dict(zip(letters,nums))
    found={l for l in lines if sum(val[x] for x in l)==tgt}
    m=re.match(r'(\d+)개\s*(.*)', ans); cnt=int(m.group(1))
    listed={frozenset(x.strip() for x in item.split('·')) for item in m.group(2).split('/')} if cnt else set()
    hstats.append((n,tgt,len(found)))
    if not (cnt==len(found) and listed==found):
        bad+=1; print(' 불일치 판',n,'표기',cnt,'실제',len(found),'누락',[sorted(x) for x in found-listed],'초과',[sorted(x) for x in listed-found])
print(' 불일치 수:', bad); print(' (판,목표,정답수):', hstats)
# ---------- 결합
print('=== 결! 합!')
gb=boards(txt[c:d]); print(' 판 수', len(gb)); bad=0; gstats=[]
for n, layout, ans in gb:
    codes=layout.replace('/',' ').split(); assert len(codes)==9 and len(set(codes))==9,(n,codes)
    assert all(re.fullmatch('[012]{3}',x) for x in codes)
    found=set()
    for tri in itertools.combinations(range(9),3):
        if all(len({codes[i][k] for i in tri}) in (1,3) for k in range(3)): found.add(frozenset(i+1 for i in tri))
    m=re.match(r'(\d+)개\s*(.*)', ans); cnt=int(m.group(1))
    listed={frozenset(int(x) for x in item.split('·')) for item in m.group(2).split('/')} if cnt else set()
    gstats.append((n,len(found)))
    if not (cnt==len(found) and listed==found):
        bad+=1; print(' 불일치 판',n,'표기',cnt,'실제',len(found),'누락',[sorted(x) for x in found-listed],'초과',[sorted(x) for x in listed-found])
print(' 불일치 수:', bad); print(' (판,정답수):', gstats)
