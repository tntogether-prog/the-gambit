"""저장소 루트에서 실행한다. 원본을 읽고 임시 디렉터리에서만 실험한다."""
import argparse
import csv
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

here=Path(__file__).resolve().parent
src=Path.cwd()
def prepare(tmp):
 for item in ['config.js','package.json']:
  shutil.copyfile(src/item,tmp/item)
 for item in ['core','games','ui','tests/helpers']:
  shutil.copytree(src/item,tmp/item)
 shutil.copyfile(here/'measure.mjs',tmp/'measure.mjs')
 def rep(text,a,b):
  assert text.count(a)==1,a
  return text.replace(a,b)
 def edit(path,pairs):
  s=(src/path).read_text(encoding='utf8')
  for a,b in pairs:s=rep(s,a,b)
  (tmp/path).write_text(s,encoding='utf8')
 edit('games/hit-stay.logic.js',[('    hand: 0, dealer:', '    limitAt: now + (config.cutSec || 86400)*1000, began: now, hand: 0, dealer:'),('function advance(st, now) {','''function advance(st, now) {
   if(st.semi && now>=st.limitAt) st.cfg.maxHands=st.hand;'''),('function startHand(st, now) {','''function startHand(st, now) {
   if (st.semi && now>=st.limitAt) throw Error('new hand after closing');
   st.lastStart=now;''')])
 edit('core/dealer.js',[('const choices = [...games.values()].map(g => g.meta).filter(m =>', '''const choices = [...games.values()].map(g => g.meta).filter(m =>
     (!globalThis.fieldInclude || globalThis.fieldInclude(kind,m.id,n)) &&''')])
 edit('core/engine.js',[('      this.recordResult(now);','''      this.recordResult(now);
       if(s.dealer?.next?.issue?.startsWith('패자부활전') && globalThis.reentry) globalThis.reentry(this,now);'''),('      return this.startDraw(d.next, now);','''      if(d.testRv) {
         if(!s.eve.out[d.testRv])throw Error('not out');
         delete s.eve.out[d.testRv];
         reviveWallet(s,d.testRv,[],now);
         s.eve.log.push({k:'in',uid:d.testRv,n:s.eve.games,at:now});
       }
       return this.startDraw(d.next, now);''')])

def settings(mode,n):
 if mode=='base':
  return dict(slim=True,pace=75,cutSec=900)
 r={6:3,8:4,12:5,15:5,17:5,20:5}[n]
 entries={6:[6,5,4],8:[8,6,5,3]}.get(n)
 if n==6 and mode in ('margin','marginslow','six4','six4slow'):
  r,entries=4,[6,5,5,4]
 if mode.startswith('extend'):
  r,entries=(4,None) if n==6 else (7,None)
 if mode in ('more','twenty'): r=6
 o=dict(slim=True,pace=75,trim=True,rounds=r,kinds=['prison']+['death']*(r-1),
        fullFinal=True,cutSec=720 if n>=15 else 900)
 if entries:o['entries']=entries
 if mode!='off':o['rev']=dict(after=max(2,r//2),count=1)
 if n>=15:o['quick']=True
 if n>=17 and r==5:o['simple']=True
 if mode.endswith('slow'):o['speed']=1.6
 if mode=='twenty':o['cutSec']=1200
 if mode=='ten':o['tt10']=True
 if mode.startswith('margin'):
  o.update(sniper=3,cutSec=600 if n>=15 else 720)
 return o

def replay(row):
 mode,n,seed=row['mode'],int(row['people']),row['seed']
 with TemporaryDirectory(prefix='gambit-timing-') as folder:
  tmp=Path(folder)
  prepare(tmp)
  out=tmp/'one.json'
  env=dict(os.environ,OPTIONS=json.dumps(settings(mode,n)))
  subprocess.run(['node','measure.mjs',str(n),seed,'one',str(out)],cwd=tmp,env=env,check=True)
  data=json.loads(out.read_text(encoding='utf8'))
  assert len(data['games'])==int(row['games'])
  if data.get('stopped'):
   assert row['status']!='ok'
   assert ('동점' in data['stopped'])==(row['status']=='rank_tie')
   return
  assert row['status']=='ok'
  games=data['games']
  times=[(games[i+1]['drawAt'] if i+1<len(games) else data['totalSec'])-g['drawAt']-(480 if 'restore' in g else 0)
         for i,g in enumerate(games)]
  assert max(times)==int(row['maxgame'])
  assert data['totalSec']+900==int(row['whole'])
  for role in ['main','prison','death','semi','final']:
   assert sum(t for g,t in zip(games,times) if g['kind']==role)==int(row[role])
  print('verified',mode,n,seed,'total',row['whole'],'max',row['maxgame'])

if __name__=='__main__':
 parser=argparse.ArgumentParser()
 parser.add_argument('mode')
 parser.add_argument('people',type=int)
 parser.add_argument('seed',nargs='?',default='1',help='1~20 또는 all')
 args=parser.parse_args()
 with (here/'runs.csv').open(encoding='utf8') as f:
  rows=[row for row in csv.DictReader(f) if row['mode']==args.mode and int(row['people'])==args.people
        and args.seed in ('all',row['seed'])]
 if not rows:parser.error('runs.csv에 없는 조합')
 for row in rows:replay(row)
