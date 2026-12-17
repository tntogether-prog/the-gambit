import { defaultPlan, recommendedRounds, reviveSpots } from '../../../../core/day-plan.js';
import { alternative, conflicts } from './G-1218-013400-rules.mjs';
export function report() {
  let valid=0, ready=0, recommended=0, blocked=0, offered=0, sameLength=0;
  const reasons={}, noPlan=[];
  for(let n=5;n<=20;n++) for(let count=0;count<=3;count++) for(let R=1;R<=n-2+count;R++){
    const spots=count?reviveSpots(R):[0,0];
    if (!spots) continue;
    for (let after=spots[0];after<=spots[1];after++) {
      const p=defaultPlan(n,R,count?{count,after}:null);
      if (!p.ok) continue;
      valid++;
      const issues=conflicts(p);
      if (!issues.length) ready++;
      for (const why of issues) reasons[why]=(reasons[why]||0)+1;
      if(R!==recommendedRounds(n,p.revive)) continue;
      recommended++;
      if (!issues.length) continue;
      blocked++;
      const alt=alternative(p);
      if(alt) {
        offered++;
        if (R===alt.R) sameLength++;
      } else noPlan.push([n,R,after,count]);
    }
  }
  return {valid,ready,reasons,recommended,blocked,offered,sameLength,noPlan};
}
console.log(report());
