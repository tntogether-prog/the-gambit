import sys, re, collections
txt = open(sys.argv[1], encoding='utf-8').read()
# --- 수식 신호등 예비식
seg = txt[txt.index('딜러용 예비식 13개'):]
line = [l for l in seg.split('\n') if '=' in l][0]
eqs = [e.strip() for e in line.split('/') if e.strip()]
# '÷' 를 구분자 '/'와 혼동하지 않도록 전각 공백 분리 재시도
eqs = [e.strip() for e in re.split(r'　/　', line.strip()) if e.strip()]
print('예비식 수:', len(eqs))
def ev(s):
    s2 = s.replace('−','-').replace('×','*').replace('÷','/')
    return eval(s2, {'__builtins__':{}})
for e in eqs:
    L, R = e.split('=')
    okv = ev(L)==ev(R)
    lead0 = bool(re.search(r'(?<!\d)0\d', e))
    divint = all(ev(x)==int(ev(x)) for x in (L,R))
    print(' ', e, '| 글자수', len(e), '| 참' if okv else '| 거짓', '| 선행0' if lead0 else '', '| 정수' if divint else '| 비정수')
print(' 중복:', [k for k,v in collections.Counter(eqs).items() if v>1])
# --- 히든 워드 행렬
a = txt.index('딜러 전용 · 30개 정답별 점수표'); b = txt.index('나인 멘스 모리스 24점 연결도')
seg = txt[a:b]
mat = collections.defaultdict(dict); hints=[]
cur=None
for l in seg.split('\n'):
    if l.startswith('| 정답'):
        cur=[x.strip() for x in l.strip().strip('|').split('|')][1:]; hints+=cur
    elif l.startswith('|') and cur:
        cells=[x.strip() for x in l.strip().strip('|').split('|')]
        if len(cells)==len(cur)+1 and all(c.isdigit() for c in cells[1:]):
            for h,v in zip(cur,cells[1:]): mat[cells[0]][h]=int(v)
print('정답 수', len(mat), '힌트 수', len(hints), '고유 힌트', len(set(hints)))
print('행별 힌트 수 분포', collections.Counter(len(v) for v in mat.values()))
hi = {k:[h for h,v in d.items() if v>=95] for k,d in mat.items()}
print('95 이상 힌트 개수 분포', collections.Counter(len(v) for v in hi.values()))
rev = collections.defaultdict(list)
for k,hs in hi.items():
    for h in hs: rev[h].append(k)
print('한 힌트가 95 이상인 정답 수 분포', collections.Counter(len(v) for v in rev.values()), '/ 95이상 힌트 종류', len(rev))
allv = [v for d in mat.values() for v in d.values()]
print('값 범위', min(allv), max(allv), '값 분포 상위', sorted(collections.Counter(allv).items(), key=lambda x:-x[0])[:8])
# 최고점 동률(96 제외 시 차상위) 확인
for k,d in list(mat.items())[:3]:
    print(' 예:', k, sorted(d.items(), key=lambda x:-x[1])[:7])
# 96 힌트를 뺀 뒤 차상위 유일성
tie2=0
for k,d in mat.items():
    vals=sorted(d.values(), reverse=True)
    if vals[1]==vals[2]: tie2+=1
print('차상위 동률인 정답 수:', tie2)
# 서로 다른 정답이 완전히 같은 점수행을 갖는지
rows = collections.defaultdict(list)
for k,d in mat.items(): rows[tuple(d[h] for h in hints)].append(k)
print('점수행이 완전히 같은 정답 묶음:', [v for v in rows.values() if len(v)>1])
